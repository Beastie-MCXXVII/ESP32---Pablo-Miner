import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Usb,
  Upload,
  Terminal,
  Copy,
  Check,
  Download,
  Trash2,
  Send,
  PlugZap,
  Unplug,
  AlertTriangle,
} from 'lucide-react';
import { ESPLoader, Transport } from 'esptool-js';
import type { IEspLoaderTerminal } from 'esptool-js';
import type { SerialLogEntry } from '../types/firmware';

interface UsbFlasherPanelProps {
  zipFilename: string;
  onDownloadZip: () => void;
  downloading: boolean;
}

interface WebSerialNavigator {
  serial?: {
    requestPort: (options?: { filters?: Array<{ usbVendorId?: number }> }) => Promise<SerialPortLike>;
  };
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo: () => { usbVendorId?: number; usbProductId?: number };
}

function nowTime(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export const UsbFlasherPanel: React.FC<UsbFlasherPanelProps> = ({
  zipFilename,
  onDownloadZip,
  downloading,
}) => {
  const [mode, setMode] = useState<'flash' | 'monitor'>('flash');
  const [binFile, setBinFile] = useState<File | null>(null);
  const [flashOffset, setFlashOffset] = useState<'0x10000' | '0x0'>('0x10000');
  const [baudRate, setBaudRate] = useState<number>(460800);
  const [eraseAll, setEraseAll] = useState<boolean>(false);
  const [flashing, setFlashing] = useState<boolean>(false);
  const [flashProgress, setFlashProgress] = useState<number>(0);
  const [chipName, setChipName] = useState<string | null>(null);
  const [flashStatus, setFlashStatus] = useState<string>('Idle — select a compiled .bin file to flash over USB.');

  // Live USB Serial Monitor state
  const [monitorConnected, setMonitorConnected] = useState<boolean>(false);
  const [commandInput, setCommandInput] = useState<string>('');
  const [logs, setLogs] = useState<SerialLogEntry[]>([
    {
      id: 'init-1',
      timestamp: nowTime(),
      direction: 'sys',
      text: 'Ready. Connect your plugged-in ESP32-4848S040C_I via Web Serial (Chrome / Edge, 115200 baud).',
    },
  ]);

  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  const webSerialSupported =
    typeof navigator !== 'undefined' && 'serial' in navigator;

  const appendLog = useCallback((direction: SerialLogEntry['direction'], text: string) => {
    const clean = text.replace(/\r/g, '');
    if (!clean.trim()) return;
    setLogs((prev) => [
      ...prev.slice(-240),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: nowTime(),
        direction,
        text: clean,
      },
    ]);
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Disconnect monitor cleanly on unmount
  const disconnectMonitor = useCallback(async () => {
    try {
      if (readerRef.current) {
        await readerRef.current.cancel();
        readerRef.current.releaseLock();
        readerRef.current = null;
      }
      if (portRef.current) {
        await portRef.current.close();
        portRef.current = null;
      }
    } catch {
      // Ignore already-closed port errors
    } finally {
      setMonitorConnected(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      void disconnectMonitor();
    };
  }, [disconnectMonitor]);

  const handleCopyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(id);
      window.setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  // Real esptool-js USB Flashing Handler
  const handleFlashBin = async () => {
    if (!webSerialSupported) {
      appendLog('err', 'Web Serial API is not supported in this browser. Use Chrome or Edge.');
      return;
    }
    if (!binFile) {
      appendLog('err', 'Please select a compiled .bin firmware file first.');
      return;
    }

    if (monitorConnected) {
      await disconnectMonitor();
    }

    setFlashing(true);
    setFlashProgress(0);
    setFlashStatus('Requesting USB serial port...');
    appendLog('sys', `Starting ESP32-S3 flash: ${binFile.name} (${binFile.size.toLocaleString()} bytes) @ ${flashOffset}`);

    let transport: Transport | null = null;
    try {
      const nav = navigator as unknown as WebSerialNavigator;
      const selectedPort = await nav.serial!.requestPort();
      transport = new Transport(
        selectedPort as unknown as ConstructorParameters<typeof Transport>[0],
        false
      );

      const terminal: IEspLoaderTerminal = {
        clean: () => {},
        writeLine: (data: string) => appendLog('rx', data),
        write: (data: string) => {
          if (data.trim()) appendLog('rx', data.trim());
        },
      };

      const loader = new ESPLoader({
        transport,
        baudrate: baudRate,
        romBaudrate: 115200,
        terminal,
      });

      setFlashStatus('Connecting to ESP32-S3 ROM bootloader (hold BOOT if needed)...');
      const detected = await loader.main();
      setChipName(detected);
      appendLog('sys', `Detected chip: ${detected}`);

      const arrayBuffer = await binFile.arrayBuffer();
      const imageBytes = new Uint8Array(arrayBuffer);
      const offsetNumber = parseInt(flashOffset, 16);

      setFlashStatus(`Writing ${binFile.name} to ${flashOffset}...`);
      await loader.writeFlash({
        fileArray: [{ data: imageBytes, address: offsetNumber }],
        flashSize: 'keep',
        flashMode: 'keep',
        flashFreq: 'keep',
        eraseAll,
        compress: true,
        reportProgress: (_idx, written, total) => {
          const pct = total > 0 ? Math.round((written / total) * 100) : 0;
          setFlashProgress(pct);
          setFlashStatus(`Flashing ${pct}% (${written.toLocaleString()} / ${total.toLocaleString()} bytes)`);
        },
      });

      await loader.after('hard_reset');
      setFlashProgress(100);
      setFlashStatus('Flash complete! ESP32-4848S040C_I rebooted into new firmware.');
      appendLog('sys', 'Flash succeeded and ESP32-S3 hard-reset executed.');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setFlashStatus(`Flash failed: ${message}`);
      appendLog('err', `Flash error: ${message}`);
      appendLog(
        'sys',
        'Tip: If running inside a preview iframe, open the app URL in its own Chrome/Edge tab to allow Web Serial USB access, or run ./flash.sh / flash.bat locally.'
      );
    } finally {
      if (transport) {
        try {
          await transport.disconnect();
        } catch {
          // ignore disconnect errors
        }
      }
      setFlashing(false);
    }
  };

  // Real Live USB Serial Monitor (115200 baud)
  const handleConnectMonitor = async () => {
    if (!webSerialSupported) {
      appendLog('err', 'Web Serial API requires Chrome or Edge over HTTPS / localhost.');
      return;
    }

    try {
      const nav = navigator as unknown as WebSerialNavigator;
      const port = await nav.serial!.requestPort();
      await port.open({ baudRate: 115200 });
      portRef.current = port;
      setMonitorConnected(true);
      const info = port.getInfo();
      appendLog(
        'sys',
        `Connected USB port (VID: ${info.usbVendorId ? '0x' + info.usbVendorId.toString(16) : 'n/a'}, PID: ${
          info.usbProductId ? '0x' + info.usbProductId.toString(16) : 'n/a'
        }) at 115200 baud.`
      );

      if (port.readable) {
        const reader = port.readable.getReader();
        readerRef.current = reader;
        const decoder = new TextDecoder();
        let buffer = '';

        (async () => {
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              if (value) {
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() ?? '';
                for (const line of lines) {
                  appendLog('rx', line);
                }
              }
            }
          } catch (readErr) {
            if (portRef.current) {
              appendLog('err', `Serial stream closed: ${readErr instanceof Error ? readErr.message : String(readErr)}`);
            }
          } finally {
            setMonitorConnected(false);
          }
        })();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      appendLog('err', `Could not open USB serial port: ${message}`);
    }
  };

  const sendSerialCommand = async (cmd: string) => {
    const trimmed = cmd.trim();
    if (!trimmed) return;
    if (!portRef.current || !portRef.current.writable) {
      appendLog('err', 'Connect USB serial port first before sending commands.');
      return;
    }
    try {
      const writer = portRef.current.writable.getWriter();
      const encoded = new TextEncoder().encode(`${trimmed}\n`);
      await writer.write(encoded);
      writer.releaseLock();
      appendLog('tx', `> ${trimmed}`);
      setCommandInput('');
    } catch (err) {
      appendLog('err', `Write failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const pioCommand = 'pio run -e esp32-4848s040c -t upload && pio device monitor -b 115200';
  const esptoolCommand =
    'esptool.py --chip esp32s3 --baud 460800 write_flash -z 0x10000 .pio/build/esp32-4848s040c/firmware.bin';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-6 items-start">
      {/* Left Column: Direct USB Installation Workflows */}
      <div className="space-y-6">
        {/* Step 1: One-Command Compile & Flash (Fastest for plugged-in board) */}
        <section className="rounded-xl bg-[#12161F] border border-[#232B3A] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1E2636] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                1. Compile &amp; Flash Your Plugged-In ESP32-4848S040C_I
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Browsers cannot run the C++ Xtensa-ESP32-S3 compiler natively — download the bundle and run one command to build &amp; upload over USB.
              </p>
            </div>
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={downloading}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Packaging...' : 'Download Bundle (.zip)'}
            </button>
          </div>

          <div className="p-6 space-y-4">
            <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside">
              <li>
                Unzip <code className="text-amber-300 text-xs">{zipFilename}</code> on the computer where your ESP32-4848S040C_I is plugged in via USB.
              </li>
              <li>
                Run <code className="text-slate-100 text-xs">./flash.sh</code> (macOS/Linux) or double-click <code className="text-slate-100 text-xs">flash.bat</code> (Windows) — or run PlatformIO directly:
              </li>
            </ol>

            <div className="rounded-lg bg-[#0B0E14] border border-[#222B3B] p-3.5 flex items-center justify-between gap-3">
              <code className="text-xs text-amber-300 overflow-x-auto whitespace-nowrap">
                {pioCommand}
              </code>
              <button
                type="button"
                onClick={() => handleCopyCommand('pio', pioCommand)}
                className="px-2.5 py-1.5 rounded bg-[#1A202C] border border-[#2B3548] text-xs text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedCmd === 'pio' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedCmd === 'pio' ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="rounded-lg bg-[#0F131B] border border-[#222B3B] p-3.5 space-y-2 text-xs text-slate-300 leading-relaxed">
              <div className="font-medium text-slate-100">
                Windows note (Python &amp; PlatformIO auto-setup)
              </div>
              <p className="text-slate-400">
                The updated <code className="text-slate-200">flash.bat</code> automatically detects existing PlatformIO/Python installs, skips the Microsoft Store stub, installs Python 3.12 via <code className="text-slate-200">winget</code> if missing, and runs <code className="text-slate-200">python -m platformio</code> so <code className="text-slate-200">pio</code> never fails on PATH.
              </p>
              <p className="text-slate-400">
                No Python required alternative: install <strong className="text-slate-200 font-medium">Arduino IDE 2.x</strong>, open <code className="text-slate-200">arduino/bitaxe_4848s040c/bitaxe_4848s040c.ino</code>, select <strong className="text-slate-200 font-medium">ESP32S3 Dev Module</strong> (<strong className="text-slate-200 font-medium">OPI PSRAM</strong>, <strong className="text-slate-200 font-medium">16MB Flash</strong>), and click Upload.
              </p>
            </div>
          </div>
        </section>

        {/* Step 2: Browser Web Serial Flasher & Serial Monitor */}
        <section className="rounded-xl bg-[#12161F] border border-[#232B3A] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#1E2636] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                2. Direct Browser USB Interface (Web Serial)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Flash compiled <code className="text-slate-300">.bin</code> images via <code className="text-slate-300">esptool-js</code> or monitor live 115200-baud UART output.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#232B3A]">
              <button
                type="button"
                onClick={() => setMode('flash')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  mode === 'flash'
                    ? 'bg-[#1E2534] text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Flash .bin
              </button>
              <button
                type="button"
                onClick={() => setMode('monitor')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  mode === 'monitor'
                    ? 'bg-[#1E2534] text-amber-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Serial Monitor
              </button>
            </div>
          </div>

          {!webSerialSupported && (
            <div className="mx-6 mt-5 rounded-lg bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                Web Serial is unavailable in this browser context. Open this app directly in desktop Chrome or Edge to connect to your USB port, or run the downloaded <code className="text-amber-100">flash.sh</code> / <code className="text-amber-100">flash.bat</code> script locally.
              </span>
            </div>
          )}

          {mode === 'flash' ? (
            <div className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Compiled Firmware Binary (.bin)
                </label>
                <label className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-lg bg-[#0B0E14] border border-dashed border-[#324058] hover:border-amber-500/60 transition cursor-pointer">
                  <div className="flex items-center gap-3 min-w-0">
                    <Upload className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-xs font-mono text-slate-200 truncate">
                      {binFile
                        ? `${binFile.name} (${(binFile.size / 1024).toFixed(1)} KB)`
                        : 'Select firmware.bin (PlatformIO .pio/build or Arduino Export)...'}
                    </span>
                  </div>
                  <span className="text-xs font-medium text-amber-400 shrink-0">Browse</span>
                  <input
                    type="file"
                    accept=".bin"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setBinFile(f);
                      if (f) {
                        setFlashStatus(`Ready to flash ${f.name} at ${flashOffset}.`);
                      }
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="flash-offset" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Flash Memory Offset
                  </label>
                  <select
                    id="flash-offset"
                    value={flashOffset}
                    onChange={(e) => setFlashOffset(e.target.value as '0x10000' | '0x0')}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                  >
                    <option value="0x10000">0x10000 — Application binary (firmware.bin)</option>
                    <option value="0x0">0x0 — Full merged binary (bootloader + app)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="baud-rate" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Upload Baud Rate
                  </label>
                  <select
                    id="baud-rate"
                    value={baudRate}
                    onChange={(e) => setBaudRate(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                  >
                    <option value={921600}>921600 baud (Fastest)</option>
                    <option value={460800}>460800 baud (Recommended for CH340)</option>
                    <option value={115200}>115200 baud (Safe fallback)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={eraseAll}
                  onChange={(e) => setEraseAll(e.target.checked)}
                  className="w-4 h-4 rounded accent-amber-500"
                />
                Erase entire 16MB flash before writing (clears saved NVS data)
              </label>

              {/* Progress bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-slate-300 truncate pr-3">{flashStatus}</span>
                  <span className="text-amber-400 tabular-nums shrink-0">{flashProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#0B0E14] border border-[#222B3B] overflow-hidden">
                  <div
                    className="h-full bg-amber-500 transition-all duration-150"
                    style={{ width: `${flashProgress}%` }}
                  />
                </div>
                {chipName && (
                  <div className="text-[11px] font-mono text-emerald-400">
                    Connected hardware: {chipName}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleFlashBin}
                  disabled={flashing || !binFile}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center gap-2 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                >
                  <Usb className="w-4 h-4" />
                  {flashing ? 'Flashing ESP32-S3...' : 'Connect USB & Flash .bin'}
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyCommand('esptool', esptoolCommand)}
                  className="px-3 py-2 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-mono text-slate-300 hover:text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedCmd === 'esptool' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copy esptool.py CLI
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  Connect to your CH340 USB-UART port at <code className="text-amber-300">115200</code> baud to watch Wi-Fi &amp; Bitaxe responses or trigger firmware commands.
                </div>
                {monitorConnected ? (
                  <button
                    type="button"
                    onClick={disconnectMonitor}
                    className="px-4 py-2 rounded-lg bg-red-600/20 border border-red-500/50 text-xs font-semibold text-red-300 hover:bg-red-600/30 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                    Disconnect USB
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleConnectMonitor}
                    className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <PlugZap className="w-3.5 h-3.5" />
                    Connect USB Port
                  </button>
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">
                  Quick Firmware Serial Commands
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['info', 'scan', 'restart', 'wifi', 'home'] as const).map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => sendSerialCommand(cmd)}
                      disabled={!monitorConnected}
                      className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] font-mono text-xs text-slate-200 hover:bg-[#242D3E] disabled:opacity-40 transition cursor-pointer"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendSerialCommand(commandInput);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  disabled={!monitorConnected}
                  placeholder="Type serial command (info, scan, restart, wifi)..."
                  className="flex-1 h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] font-mono text-xs text-slate-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!monitorConnected || !commandInput.trim()}
                  className="px-4 h-10 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-100 hover:bg-[#232B3B] disabled:opacity-40 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </div>
          )}
        </section>
      </div>

      {/* Right Column: Live USB Bootloader & Serial Output Console */}
      <section className="rounded-xl bg-[#12161F] border border-[#232B3A] overflow-hidden flex flex-col h-[580px]">
        <div className="px-5 py-3.5 border-b border-[#1E2636] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-100">USB Serial Output</h2>
            <span className="text-xs font-mono text-slate-400">
              · {monitorConnected ? 'Connected (115200)' : flashing ? 'Flashing' : 'Standby'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLogs([])}
            className="px-2.5 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs text-slate-300 hover:text-white transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 bg-[#0B0E14] font-mono text-xs space-y-1.5">
          {logs.length === 0 ? (
            <div className="text-slate-500">Console cleared.</div>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="flex items-start gap-3 leading-relaxed">
                <span className="text-slate-600 shrink-0 tabular-nums">{entry.timestamp}</span>
                <span
                  className={`break-all ${
                    entry.direction === 'err'
                      ? 'text-red-400'
                      : entry.direction === 'tx'
                      ? 'text-amber-400'
                      : entry.direction === 'sys'
                      ? 'text-blue-300'
                      : 'text-slate-200'
                  }`}
                >
                  {entry.text}
                </span>
              </div>
            ))
          )}
          <div ref={logEndRef} />
        </div>
      </section>
    </div>
  );
};
