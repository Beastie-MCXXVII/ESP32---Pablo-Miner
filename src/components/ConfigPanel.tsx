import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  RotateCcw,
  RotateCw,
  RefreshCw,
  Usb,
  FileCode2,
  Download,
  GitBranch,
  History,
} from 'lucide-react';
import type { FirmwareConfig, ReleaseRecord } from '../types/firmware';
import {
  normalizeHost,
  normalizeRotationDeg,
  normalizeVersion,
  bumpSemver,
  getZipFilename,
} from '../lib/firmwareGenerator';
import { WifiQrProvisioner } from './WifiQrProvisioner';

interface ConfigPanelProps {
  config: FirmwareConfig;
  releaseHistory: ReleaseRecord[];
  onChange: (next: FirmwareConfig) => void;
  onRestoreRelease: (record: ReleaseRecord) => void;
  onTriggerSim: (type: 'restart' | 'poll') => void;
  onOpenTab: (tab: 'stats' | 'code' | 'flasher') => void;
  onDownloadZip: () => void;
  downloading: boolean;
}

export const ConfigPanel: React.FC<ConfigPanelProps> = ({
  config,
  releaseHistory,
  onChange,
  onRestoreRelease,
  onTriggerSim,
  onOpenTab,
  onDownloadZip,
  downloading,
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const host = normalizeHost(config.bitaxeHost);
  const nerdHost = normalizeHost(config.nerdqaxeUrl);
  const versionTag = `v${normalizeVersion(config.firmwareVersion)}`;
  const zipFilename = getZipFilename(config);

  const update = <K extends keyof FirmwareConfig>(key: K, value: FirmwareConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const stepRotation = (clockwise: boolean) => {
    const cur = normalizeRotationDeg(config.rotation);
    const next = normalizeRotationDeg(
      cur === 45 ? (clockwise ? 90 : 0) : (cur + (clockwise ? 90 : 270)) % 360
    );
    update('rotation', next);
  };

  return (
    <div className="flex flex-col divide-y divide-[#1E2636] bg-[#12161F] border border-[#232B3A] rounded-xl">
      {/* Section 0: Release Version & Git Control */}
      <section className="p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Release Version &amp; Git Control
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Stamps <code className="text-slate-300">VERSION</code>, <code className="text-slate-300">CHANGELOG.md</code>, <code className="text-slate-300">.gitignore</code>, and auto-tags <code className="text-amber-300">{versionTag}</code> in Git on flash.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => update('firmwareVersion', bumpSemver(config.firmwareVersion, 'patch'))}
              className="px-2.5 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] font-mono text-xs text-slate-200 hover:bg-[#232B3B] transition cursor-pointer whitespace-nowrap"
            >
              + Patch
            </button>
            <button
              type="button"
              onClick={() => update('firmwareVersion', bumpSemver(config.firmwareVersion, 'minor'))}
              className="px-2.5 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] font-mono text-xs text-slate-200 hover:bg-[#232B3B] transition cursor-pointer whitespace-nowrap"
            >
              + Minor
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-4">
          <div>
            <label
              htmlFor="firmware-version"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              SemVer Tag
            </label>
            <input
              id="firmware-version"
              type="text"
              value={config.firmwareVersion}
              onChange={(e) => update('firmwareVersion', e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm font-mono text-amber-400 tabular-nums focus:outline-none focus:border-amber-500 transition"
              placeholder="1.0.3"
            />
          </div>

          <div>
            <label
              htmlFor="release-notes"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Release Note (written to CHANGELOG.md)
            </label>
            <input
              id="release-notes"
              type="text"
              value={config.releaseNotes}
              onChange={(e) => update('releaseNotes', e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm text-slate-100 focus:outline-none focus:border-amber-500 transition"
              placeholder="Describe changes in this release..."
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
          <span className="flex items-center gap-1.5 truncate">
            <GitBranch className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            Archive: <span className="text-slate-200 truncate">{zipFilename}</span>
          </span>
          <span className="tabular-nums shrink-0">
            {releaseHistory.length} saved {releaseHistory.length === 1 ? 'download' : 'downloads'}
          </span>
        </div>

        {releaseHistory.length > 0 && (
          <div className="mt-3.5 rounded-lg bg-[#0B0E14] border border-[#222B3B] divide-y divide-[#1A2130] max-h-[144px] overflow-y-auto">
            {releaseHistory.map((rec) => (
              <div
                key={rec.id}
                className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-amber-400 font-semibold tabular-nums">
                      v{normalizeVersion(rec.version)}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-400 tabular-nums">
                      {rec.downloadedAt.replace('T', ' ').slice(0, 16)}
                    </span>
                  </div>
                  <div className="text-slate-400 truncate mt-0.5">{rec.notes}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreRelease(rec)}
                  className="px-2.5 py-1 rounded bg-[#1A202C] border border-[#2B3548] text-[11px] font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <History className="w-3 h-3" />
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 1: Wi-Fi Network Credentials */}
      <section className="p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-100">Local Wi-Fi Credentials</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Compiled into <code className="text-slate-300">src/config.h</code> for automatic station connection on boot.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="wifi-ssid"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Network SSID (2.4GHz)
            </label>
            <input
              id="wifi-ssid"
              type="text"
              value={config.wifiSsid}
              onChange={(e) => update('wifiSsid', e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm font-mono text-slate-100 focus:outline-none focus:border-amber-500 transition"
              placeholder="Enter 2.4GHz Wi-Fi SSID (or leave blank for Setup Hotspot)"
            />
          </div>

          <div>
            <label
              htmlFor="wifi-password"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Wi-Fi Password
            </label>
            <div className="relative">
              <input
                id="wifi-password"
                type={showPassword ? 'text' : 'password'}
                value={config.wifiPassword}
                onChange={(e) => update('wifiPassword', e.target.value)}
                className="w-full h-10 pl-3 pr-10 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm font-mono text-slate-100 focus:outline-none focus:border-amber-500 transition"
                placeholder="Password"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide Wi-Fi password' : 'Show Wi-Fi password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <WifiQrProvisioner
          ssid={config.wifiSsid}
          password={config.wifiPassword}
          showPassword={showPassword}
        />
      </section>

      {/* Section 2: Optional Mining Fleet Endpoints (configured dynamically via /setup by default) */}
      <section className="p-6">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Mining Fleet REST Endpoints</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Polls both miners for Combined Fleet Stats and individual detail tabs on the display &amp; web dashboard.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onTriggerSim('poll')}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Poll Fleet
            </button>
            <button
              type="button"
              onClick={() => onTriggerSim('restart')}
              className="px-3 py-1.5 rounded-lg bg-red-600/20 border border-red-500/40 text-xs font-medium text-red-300 hover:bg-red-600/30 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Test Restart
            </button>
          </div>
        </div>

        {/* Miner 1 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="bitaxe-host"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Miner 1 IP (Optional — or add on /setup)
            </label>
            <input
              id="bitaxe-host"
              type="text"
              value={config.bitaxeHost}
              onChange={(e) => update('bitaxeHost', e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm font-mono text-slate-100 focus:outline-none focus:border-amber-500 transition"
              placeholder="Leave blank to add on /setup"
            />
          </div>

          <div>
            <label
              htmlFor="device-label"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Miner 1 Display Label
            </label>
            <input
              id="device-label"
              type="text"
              value={config.deviceLabel}
              onChange={(e) => update('deviceLabel', e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm text-slate-100 focus:outline-none focus:border-amber-500 transition"
              placeholder="e.g. Miner 1"
            />
          </div>
        </div>

        {/* Miner 2 */}
        <div className="mt-5 pt-4 border-t border-[#1E2636]">
          <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer select-none mb-3">
            <input
              type="checkbox"
              checked={config.enableNerdqaxe}
              onChange={(e) => update('enableNerdqaxe', e.target.checked)}
              className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
            />
            Enable Miner 2 (Optional — NerdOs / Bitaxe)
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr] gap-4">
            <div>
              <label
                htmlFor="nerdqaxe-url"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Miner 2 IP or Dashboard API URL
              </label>
              <input
                id="nerdqaxe-url"
                type="text"
                disabled={!config.enableNerdqaxe}
                value={config.nerdqaxeUrl}
                onChange={(e) => update('nerdqaxeUrl', e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500 transition disabled:opacity-45"
                placeholder="Enter Miner 2 IP (or leave blank to add on /setup)"
              />
            </div>

            <div>
              <label
                htmlFor="nerdqaxe-label"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Miner 2 Display Label
              </label>
              <input
                id="nerdqaxe-label"
                type="text"
                disabled={!config.enableNerdqaxe}
                value={config.nerdqaxeLabel}
                onChange={(e) => update('nerdqaxeLabel', e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm text-slate-100 focus:outline-none focus:border-amber-500 transition disabled:opacity-45"
                placeholder="e.g. Miner 2"
              />
            </div>
          </div>
        </div>

        {/* Compiled Endpoint Summary */}
        <div className="mt-4 rounded-lg bg-[#0B0E14] border border-[#222B3B] divide-y divide-[#1A2130] font-mono text-xs">
          {!host && !(config.enableNerdqaxe && nerdHost) ? (
            <div className="px-3.5 py-2.5 text-slate-400">
              No miners pre-configured — add devices anytime on{' '}
              <span className="text-amber-300">http://&lt;esp32-ip&gt;/setup</span>.
            </div>
          ) : (
            <>
              {host && (
                <div className="px-3.5 py-2 flex items-center justify-between gap-3">
                  <span className="text-emerald-400 font-semibold shrink-0 w-10">GET</span>
                  <span className="text-slate-300 truncate flex-1">
                    http://{host}/api/system/info
                  </span>
                  <span className="text-slate-500 shrink-0 tabular-nums">
                    Every {config.pollIntervalSec}s
                  </span>
                </div>
              )}
              {config.enableNerdqaxe && nerdHost && (
                <div className="px-3.5 py-2 flex items-center justify-between gap-3">
                  <span className="text-blue-400 font-semibold shrink-0 w-10">GET</span>
                  <span className="text-slate-300 truncate flex-1">
                    {config.nerdqaxeUrl.trim()}
                  </span>
                  <span className="text-slate-500 shrink-0">NerdOs API</span>
                </div>
              )}
              <div className="px-3.5 py-2 flex items-center justify-between gap-3">
                <span className="text-red-400 font-semibold shrink-0 w-10">POST</span>
                <span className="text-slate-300 truncate flex-1">
                  {[host ? `http://${host}/api/system/restart` : '', config.enableNerdqaxe && nerdHost ? `http://${nerdHost}/api/system/restart` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span className="text-slate-500 shrink-0">Touch &amp; Web</span>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Section 3: Display & Touch Settings */}
      <section className="p-6">
        <h2 className="text-base font-semibold text-slate-100 mb-4">
          ST7701S Display &amp; Safety Controls
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="poll-interval" className="font-medium text-slate-300">
                Telemetry Poll Interval
              </label>
              <span className="font-mono text-amber-400 tabular-nums">
                {config.pollIntervalSec}s
              </span>
            </div>
            <input
              id="poll-interval"
              type="range"
              min={1}
              max={30}
              value={config.pollIntervalSec}
              onChange={(e) => update('pollIntervalSec', Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="brightness" className="font-medium text-slate-300">
                Backlight PWM (GPIO 38)
              </label>
              <span className="font-mono text-amber-400 tabular-nums">
                {config.brightness}%
              </span>
            </div>
            <input
              id="brightness"
              type="range"
              min={15}
              max={100}
              value={config.brightness}
              onChange={(e) => update('brightness', Number(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.requireRestartConfirm}
              onChange={(e) => update('requireRestartConfirm', e.target.checked)}
              className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
            />
            Require tap confirmation before restarting Bitaxe
          </label>
        </div>

        <div className="mt-4 pt-4 border-t border-[#1E2636] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepRotation(false)}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] hover:border-amber-500/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              Rotate 90° Anti-Clockwise
            </button>
            <button
              type="button"
              onClick={() => stepRotation(true)}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] hover:border-amber-500/60 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5 text-amber-400" />
              Rotate 90° Clockwise
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#232B3A]">
            {(
              [
                { deg: 0, label: '0°' },
                { deg: 45, label: '45°' },
                { deg: 90, label: '90° CW' },
                { deg: 180, label: '180°' },
                { deg: 270, label: '90° CCW' },
              ] as const
            ).map(({ deg, label }) => (
              <button
                key={deg}
                type="button"
                onClick={() => update('rotation', deg)}
                className={`px-2.5 py-1 rounded text-xs font-mono transition cursor-pointer whitespace-nowrap ${
                  normalizeRotationDeg(config.rotation) === deg
                    ? 'bg-[#1E2534] text-amber-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3b: Web Backend & Telemetry Sync */}
      <section className="p-6">
        <div className="flex items-baseline justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Web Stats Backend
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Hosts a live dashboard on <code className="text-slate-300">http://&lt;esp32-ip&gt;/</code> and optionally pushes telemetry to the Studio backend.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('stats')}
            className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-amber-300 hover:bg-[#232B3B] transition cursor-pointer whitespace-nowrap shrink-0"
          >
            Open Live Stats
          </button>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none mb-4">
          <input
            type="checkbox"
            checked={config.enableWebServer}
            onChange={(e) => update('enableWebServer', e.target.checked)}
            className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
          />
          Enable built-in ESP32 port-80 Web Dashboard &amp; JSON API (<code className="text-xs text-slate-400">/api/stats</code>)
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-4">
          <div>
            <label
              htmlFor="telemetry-url"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Optional Remote Cloud Ingest URL
            </label>
            <input
              id="telemetry-url"
              type="url"
              value={config.telemetryBackendUrl}
              onChange={(e) => update('telemetryBackendUrl', e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500 transition"
              placeholder="Leave blank for LAN-only mode, or sync in Live Stats tab"
            />
          </div>

          <div>
            <label
              htmlFor="push-interval"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Push Interval
            </label>
            <input
              id="push-interval"
              type="number"
              min={5}
              max={300}
              value={config.telemetryPushIntervalSec}
              onChange={(e) =>
                update('telemetryPushIntervalSec', Math.max(5, Number(e.target.value) || 10))
              }
              className="w-full h-10 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-sm font-mono text-amber-400 tabular-nums focus:outline-none focus:border-amber-500 transition"
            />
          </div>
        </div>
      </section>

      {/* Section 4: Install to Plugged-In USB ESP32 */}
      <section className="p-6 bg-[#10141C] rounded-b-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Ready to install on your plugged-in ESP32-4848S040C_I
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Download the pre-configured PlatformIO/Arduino bundle or open the Web Serial USB flasher.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenTab('code')}
              className="px-3.5 py-2 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Inspect C++
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('flasher')}
              className="px-3.5 py-2 rounded-lg bg-[#1A202C] border border-amber-500/40 text-xs font-medium text-amber-300 hover:bg-amber-500/15 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Usb className="w-3.5 h-3.5" />
              USB Flasher
            </button>
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={downloading}
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Packaging...' : 'Download .zip'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
