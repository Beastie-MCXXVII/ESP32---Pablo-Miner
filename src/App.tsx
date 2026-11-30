import { useState, useCallback, useEffect } from 'react';
import { Download } from 'lucide-react';
import type { AppTab, FirmwareConfig, ReleaseRecord } from './types/firmware';
import {
  downloadFirmwareZip,
  getZipFilename,
  normalizeRotationDeg,
  normalizeVersion,
} from './lib/firmwareGenerator';
import { LiveStatsDashboard } from './components/LiveStatsDashboard';
import { TouchscreenSimulator } from './components/TouchscreenSimulator';
import { ConfigPanel } from './components/ConfigPanel';
import { FirmwareCodeViewer } from './components/FirmwareCodeViewer';
import { UsbFlasherPanel } from './components/UsbFlasherPanel';
import { PinoutReference } from './components/PinoutReference';

const HISTORY_STORAGE_KEY = 'esp32_4848s040c_release_history_v1';

const DEFAULT_CONFIG: FirmwareConfig = {
  firmwareVersion: '2.0.6',
  releaseNotes:
    'v2.0.6: Added live Rotate 90° Anti-Clockwise and Rotate 90° Clockwise screen rotation controls on ESP32 /setup (rotating display & GT911 touch immediately and saving to flash) and in Studio Config/Simulator',
  wifiSsid: '',
  wifiPassword: '',
  bitaxeHost: '',
  enableNerdqaxe: false,
  nerdqaxeUrl: '',
  nerdqaxeLabel: '',
  pollIntervalSec: 3,
  brightness: 90,
  rotation: 270,
  requireRestartConfirm: true,
  deviceLabel: '',
  enableWebServer: true,
  telemetryBackendUrl: '',
  telemetryIngestToken: '',
  telemetryPushIntervalSec: 10,
};

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'stats', label: 'Live Stats' },
  { id: 'simulator', label: 'Touchscreen' },
  { id: 'code', label: 'Firmware Code' },
  { id: 'flasher', label: 'USB Flasher' },
  { id: 'pinout', label: 'Hardware Pinout' },
];

function loadReleaseHistory(): ReleaseRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('stats');
  const [config, setConfig] = useState<FirmwareConfig>(DEFAULT_CONFIG);
  const [releaseHistory, setReleaseHistory] = useState<ReleaseRecord[]>(() =>
    loadReleaseHistory()
  );
  const [downloading, setDownloading] = useState(false);
  const [simTrigger, setSimTrigger] = useState<{
    type: 'restart' | 'poll';
    seq: number;
  } | null>(null);
  const [recentEvent, setRecentEvent] = useState<string>(
    'v2.0.6 · Live 90° CW / 90° Anti-Clockwise Screen Rotation + Version on Combined Screen'
  );

  useEffect(() => {
    try {
      // Never persist ingest tokens into localStorage
      const sanitized = releaseHistory.slice(0, 20).map((rec) => ({
        ...rec,
        configSnapshot: {
          ...rec.configSnapshot,
          telemetryIngestToken: '',
        },
      }));
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota errors
    }
  }, [releaseHistory]);

  const versionTag = `v${normalizeVersion(config.firmwareVersion)}`;
  const zipFilename = getZipFilename(config);

  const handleDownloadZip = useCallback(async () => {
    setDownloading(true);
    try {
      const filename = await downloadFirmwareZip(config, releaseHistory);
      const record: ReleaseRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        version: normalizeVersion(config.firmwareVersion),
        filename,
        downloadedAt: new Date().toISOString(),
        notes: config.releaseNotes.trim() || 'Configured release build',
        configSnapshot: { ...config, telemetryIngestToken: '' },
      };
      setReleaseHistory((prev) => [record, ...prev].slice(0, 20));
      setRecentEvent(`Downloaded ${filename}`);
    } finally {
      setDownloading(false);
    }
  }, [config, releaseHistory]);

  const handleRestoreRelease = useCallback((record: ReleaseRecord) => {
    setConfig((prev) => ({
      ...DEFAULT_CONFIG,
      ...record.configSnapshot,
      rotation: normalizeRotationDeg(record.configSnapshot.rotation),
      telemetryIngestToken: prev.telemetryIngestToken,
    }));
    setRecentEvent(`Restored v${normalizeVersion(record.version)} configuration`);
  }, []);

  const handleTriggerSim = useCallback((type: 'restart' | 'poll') => {
    setSimTrigger((prev) => ({ type, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#0B0E14]/95 backdrop-blur border-b border-[#1D2535]">
        <div className="max-w-[1400px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            ESP32-4848S040C Studio
          </button>

          {/* Zone 2: 5 Single-Line Text Navigation Links */}
          <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Primary sections">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-amber-500 text-slate-100'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={downloading}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Packaging...' : `Download ${versionTag}`}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workbench Canvas */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto px-6 py-8">
        {/* Contextual Section Header */}
        <div className="flex flex-wrap items-baseline justify-between gap-4 mb-7 pb-5 border-b border-[#1B2230]">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-100 text-balance">
              {activeTab === 'stats' && "Pablo's Miner Dashboard"}
              {activeTab === 'simulator' && "Pablo's Miner Dashboard — Touchscreen"}
              {activeTab === 'code' && 'Generated ESP32-S3 Firmware Source'}
              {activeTab === 'flasher' && 'USB Flasher & Serial Console'}
              {activeTab === 'pinout' && 'ESP32-4848S040C_I Hardware Pinout'}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              {activeTab === 'stats' &&
                'Combined fleet stats for your configured miners backed by Express and your ESP32 port-80 LAN server.'}
              {activeTab === 'simulator' &&
                'Interactive 480×480 ST7701S preview with Combined and per-miner tabs synced live with your C++ firmware.'}
              {activeTab === 'code' &&
                'Complete C++ firmware with ST7701S RGB panel init, native GT911 touch, dual-miner polling, and built-in web server.'}
              {activeTab === 'flasher' &&
                'Install to your plugged-in ESP32-4848S040C_I via one-command PlatformIO scripts or Chrome Web Serial.'}
              {activeTab === 'pinout' &&
                'Verified ESP32-S3-WROOM-1-N16R8 GPIO mapping for 16-bit RGB display, GT911 touch, backlight, and CH340 USB.'}
            </p>
          </div>
          <div className="text-xs font-mono text-slate-400 truncate max-w-md tabular-nums">
            {recentEvent}
          </div>
        </div>

        {/* Active View */}
        {activeTab === 'stats' && (
          <LiveStatsDashboard
            config={config}
            onChangeConfig={setConfig}
            onDownloadZip={handleDownloadZip}
            downloading={downloading}
            onLogEvent={setRecentEvent}
          />
        )}

        {activeTab === 'simulator' && (
          <div className="grid grid-cols-1 xl:grid-cols-[524px_1fr] gap-8 items-start">
            <TouchscreenSimulator
              config={config}
              externalTrigger={simTrigger}
              onLogEvent={setRecentEvent}
              onRotate={(nextDeg) => {
                setConfig((prev) => ({ ...prev, rotation: nextDeg }));
                setRecentEvent(
                  `Rotated display preview to ${nextDeg === 270 ? '270° (90° Anti-Clockwise)' : `${nextDeg}° CW`}`
                );
              }}
            />
            <ConfigPanel
              config={config}
              releaseHistory={releaseHistory}
              onChange={setConfig}
              onRestoreRelease={handleRestoreRelease}
              onTriggerSim={handleTriggerSim}
              onOpenTab={(tab) => setActiveTab(tab)}
              onDownloadZip={handleDownloadZip}
              downloading={downloading}
            />
          </div>
        )}

        {activeTab === 'code' && (
          <FirmwareCodeViewer
            config={config}
            releaseHistory={releaseHistory}
            onDownloadZip={handleDownloadZip}
            downloading={downloading}
          />
        )}

        {activeTab === 'flasher' && (
          <UsbFlasherPanel
            zipFilename={zipFilename}
            onDownloadZip={handleDownloadZip}
            downloading={downloading}
          />
        )}

        {activeTab === 'pinout' && <PinoutReference />}
      </main>
    </div>
  );
}
