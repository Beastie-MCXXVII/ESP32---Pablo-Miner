import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  Copy,
  Check,
  KeyRound,
  Send,
  Trash2,
  Download,
  Globe,
  Server,
} from 'lucide-react';
import type {
  AuthStatusResponse,
  BackendStatsResponse,
  CombinedFleetStats,
  FirmwareConfig,
  TelemetryHistoryPoint,
  TelemetryMinerSnapshot,
} from '../types/firmware';
import { normalizeHost, normalizeVersion } from '../lib/firmwareGenerator';

interface LiveStatsDashboardProps {
  config: FirmwareConfig;
  onChangeConfig: (next: FirmwareConfig) => void;
  onDownloadZip: () => void;
  downloading: boolean;
  onLogEvent: (msg: string) => void;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m`;
}

function formatHashrate(ghs: number): string {
  if (ghs >= 1000) return `${(ghs / 1000).toFixed(2)} TH/s`;
  return `${ghs.toFixed(1)} GH/s`;
}

function formatBytesKb(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatRejectedPct(accepted: number, rejected: number): string {
  const total = Math.max(0, accepted) + Math.max(0, rejected);
  if (total <= 0) return '0.00%';
  return `${((Math.max(0, rejected) / total) * 100).toFixed(2)}%`;
}

function generateSecureToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function computeFallbackCombined(
  bitaxe: TelemetryMinerSnapshot | null | undefined,
  nerdqaxe: TelemetryMinerSnapshot | null | undefined,
  nerdqaxeEnabled: boolean
): CombinedFleetStats | null {
  if (!bitaxe && !nerdqaxe) return null;
  const bOn = Boolean(bitaxe?.online);
  const nOn = Boolean(nerdqaxe?.online);
  const totalHashRate = (bOn ? bitaxe!.hashRate : 0) + (nOn ? nerdqaxe!.hashRate : 0);
  const totalPowerWatts = (bOn ? bitaxe!.powerWatts : 0) + (nOn ? nerdqaxe!.powerWatts : 0);
  const combinedEfficiency =
    totalHashRate > 1 ? Number((totalPowerWatts / (totalHashRate / 1000)).toFixed(1)) : 0;
  return {
    onlineCount: (bOn ? 1 : 0) + (nOn ? 1 : 0),
    totalDevices: nerdqaxe || nerdqaxeEnabled ? 2 : 1,
    totalHashRate,
    totalPowerWatts,
    combinedEfficiency,
    maxAsicTemp: Math.max(bOn ? bitaxe!.asicTemp : 0, nOn ? nerdqaxe!.asicTemp : 0),
    maxVrTemp: Math.max(bOn ? bitaxe!.vrTemp : 0, nOn ? nerdqaxe!.vrTemp : 0),
    totalSharesAccepted:
      (bitaxe ? bitaxe.sharesAccepted : 0) + (nerdqaxe ? nerdqaxe.sharesAccepted : 0),
    totalSharesRejected:
      (bitaxe ? bitaxe.sharesRejected : 0) + (nerdqaxe ? nerdqaxe.sharesRejected : 0),
  };
}

interface SparklineProps {
  points: number[];
  secondaryPoints?: number[];
  tertiaryPoints?: number[];
  stroke: string;
  secondaryStroke?: string;
  tertiaryStroke?: string;
  unit: string;
}

const MetricSparkline: React.FC<SparklineProps> = ({
  points,
  secondaryPoints,
  tertiaryPoints,
  stroke,
  secondaryStroke,
  tertiaryStroke,
  unit,
}) => {
  if (points.length < 2) {
    return (
      <div className="h-[120px] flex items-center justify-center rounded-lg bg-[#0B0E14] border border-[#1D2535] text-xs font-mono text-slate-500">
        Waiting for at least 2 telemetry samples...
      </div>
    );
  }

  const all = [
    ...points,
    ...(secondaryPoints ?? []),
    ...(tertiaryPoints ?? []),
  ];
  let minVal = Math.min(...all);
  let maxVal = Math.max(...all);
  if (maxVal - minVal < 1) {
    minVal = Math.max(0, minVal - 5);
    maxVal = maxVal + 5;
  }

  const width = 560;
  const height = 112;
  const padY = 10;

  const toCoords = (arr: number[]) =>
    arr
      .map((val, idx) => {
        const x = (idx / (arr.length - 1)) * width;
        const y = height - padY - ((val - minVal) / (maxVal - minVal)) * (height - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const primaryLine = toCoords(points);
  const areaPath = `M 0,${height} L ${primaryLine.replace(/ /g, ' L ')} L ${width},${height} Z`;

  return (
    <div className="rounded-lg bg-[#0B0E14] border border-[#1D2535] p-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full h-[108px] block"
        role="img"
        aria-label={`Telemetry chart in ${unit}`}
      >
        <path d={areaPath} fill={stroke} fillOpacity="0.1" />
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={primaryLine}
        />
        {secondaryPoints && secondaryPoints.length === points.length && secondaryStroke && (
          <polyline
            fill="none"
            stroke={secondaryStroke}
            strokeWidth="1.6"
            strokeDasharray="4 3"
            strokeLinejoin="round"
            points={toCoords(secondaryPoints)}
          />
        )}
        {tertiaryPoints && tertiaryPoints.length === points.length && tertiaryStroke && (
          <polyline
            fill="none"
            stroke={tertiaryStroke}
            strokeWidth="1.6"
            strokeDasharray="2 3"
            strokeLinejoin="round"
            points={toCoords(tertiaryPoints)}
          />
        )}
      </svg>
      <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400 tabular-nums">
        <span>
          Min {minVal.toFixed(1)} {unit}
        </span>
        <span>{points.length} samples</span>
        <span>
          Max {maxVal.toFixed(1)} {unit}
        </span>
      </div>
    </div>
  );
};

interface MinerCardProps {
  title: string;
  endpoint: string;
  accentClass: string;
  miner: TelemetryMinerSnapshot | null | undefined;
  disabled?: boolean;
}

const MinerTelemetryCard: React.FC<MinerCardProps> = ({
  title,
  endpoint,
  accentClass,
  miner,
  disabled,
}) => {
  const eff =
    miner && miner.online && miner.hashRate > 1
      ? `${(miner.powerWatts / (miner.hashRate / 1000)).toFixed(1)} J/TH`
      : '--';

  return (
    <section className="bg-[#12161F] border border-[#232B3A] rounded-xl p-5 flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-100 truncate">{title}</h2>
            <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">{endpoint}</div>
          </div>
          <span
            className={`text-xs font-mono font-semibold shrink-0 ${
              disabled
                ? 'text-slate-500'
                : miner?.online
                ? 'text-emerald-400'
                : miner
                ? 'text-red-400'
                : 'text-slate-400'
            }`}
          >
            {disabled
              ? 'DISABLED'
              : miner
              ? miner.online
                ? 'ONLINE'
                : miner.lastError === 'Rebooting...' || miner.lastError === 'Wi-Fi offline'
                ? miner.lastError
                : 'OFFLINE'
              : 'WAITING'}
          </span>
        </div>

        <div className="mt-4 flex items-baseline justify-between gap-4">
          <div className={`text-3xl font-mono font-bold tabular-nums tracking-tight ${accentClass}`}>
            {miner?.online ? formatHashrate(miner.hashRate) : '-- GH/s'}
          </div>
          <div className="text-xs font-mono text-slate-400 tabular-nums">{eff}</div>
        </div>

        <div className="mt-2 space-y-0.5 text-xs font-mono text-slate-300">
          <div className="truncate">
            <span className="text-slate-500">Firmware: </span>
            <span>{miner?.online ? miner.firmwareVersion || '--' : '--'}</span>
          </div>
          <div className="truncate">
            <span className="text-slate-500">Stratum: </span>
            <span>{miner?.online ? miner.stratumUrl || '--' : '--'}</span>
          </div>
          <div className="truncate">
            <span className="text-slate-500">Pool Diff: </span>
            <span className="text-sky-300 font-semibold">
              {miner?.online ? miner.poolDifficulty || '--' : '--'}
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[#1E2636] text-xs font-mono tabular-nums">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">ASIC / VRM</div>
            <div
              className={`mt-1 text-sm font-semibold ${
                (miner?.asicTemp ?? 0) >= 70
                  ? 'text-red-400'
                  : (miner?.asicTemp ?? 0) >= 62
                  ? 'text-amber-400'
                  : 'text-slate-100'
              }`}
            >
              {miner?.online ? `${miner.asicTemp.toFixed(1)} °C` : '--'}
            </div>
            <div className="text-[11px] text-slate-500">
              {miner?.online ? `VRM ${miner.vrTemp.toFixed(1)} °C` : '--'}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Power</div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              {miner?.online ? `${miner.powerWatts.toFixed(1)} W` : '--'}
            </div>
            <div className="text-[11px] text-slate-500">{eff}</div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Freq / Voltage</div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              {miner?.online && (miner.frequencyMhz ?? 0) > 0 ? `${miner.frequencyMhz} MHz` : '--'}
            </div>
            <div className="text-[11px] text-slate-400">
              {miner?.online && miner.coreVoltageMv > 0 ? `${miner.coreVoltageMv} mV` : '-- mV'}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Cooling Fan</div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              {miner?.online ? `${miner.fanPercent} %` : '--'}
            </div>
            <div className="text-[11px] text-slate-500">
              {miner?.online ? `${miner.fanRpm} RPM` : '--'}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">All-Time Best</div>
            <div className="mt-1 text-sm font-semibold text-amber-400 truncate">
              {miner?.online ? miner.bestDiff : '--'}
            </div>
            <div className="text-[11px] text-slate-500">Best ever</div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Session Best</div>
            <div className="mt-1 text-sm font-semibold text-slate-100 truncate">
              {miner?.online ? miner.bestSessionDiff : '--'}
            </div>
            <div className="text-[11px] text-slate-500">This session</div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Shares</div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              {miner ? `${miner.sharesAccepted}` : '--'}
            </div>
            <div className="text-[11px] text-slate-400">
              {miner
                ? `Rej ${miner.sharesRejected} (${formatRejectedPct(miner.sharesAccepted, miner.sharesRejected)})`
                : '--'}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Uptime</div>
            <div className="mt-1 text-sm font-semibold text-slate-100">
              {miner?.online ? formatUptime(miner.uptimeSeconds) : '--'}
            </div>
            <div className="text-[11px] text-slate-500">Live poll</div>
          </div>
        </div>
      </div>
    </section>
  );
};

export const LiveStatsDashboard: React.FC<LiveStatsDashboardProps> = ({
  config,
  onChangeConfig,
  onDownloadZip,
  downloading,
  onLogEvent,
}) => {
  const [stats, setStats] = useState<BackendStatsResponse | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Kept strictly in React memory (never persisted to localStorage)
  const [claimInput, setClaimInput] = useState(() => generateSecureToken());
  const [activeToken, setActiveToken] = useState<string>(config.telemetryIngestToken || '');
  const [actionMsg, setActionMsg] = useState<string>('');
  const [actionErr, setActionErr] = useState<string>('');
  const [busyAction, setBusyAction] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const ingestUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/telemetry/ingest`
      : '/api/telemetry/ingest';

  const bitaxeHost = normalizeHost(config.bitaxeHost);
  const nerdqaxeUrl = (config.nerdqaxeUrl || '').trim();
  const versionTag = `v${normalizeVersion(config.firmwareVersion)}`;
  const espLanIp =
    stats?.device?.espIp && stats.device.espIp !== '--'
      ? stats.device.espIp
      : '192.168.0.113';

  const fetchBackendState = useCallback(async () => {
    try {
      const [statsRes, authRes] = await Promise.all([
        fetch('/api/stats'),
        fetch('/api/auth/status'),
      ]);
      if (statsRes.ok) {
        const data = (await statsRes.json()) as BackendStatsResponse;
        setStats(data);
      }
      if (authRes.ok) {
        const authData = (await authRes.json()) as AuthStatusResponse;
        setAuthStatus(authData);
      }
    } catch {
      setActionErr('Unable to reach backend API (/api/stats).');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBackendState();
  }, [fetchBackendState]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      void fetchBackendState();
    }, 3000);
    return () => window.clearInterval(id);
  }, [autoRefresh, fetchBackendState]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => undefined);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleClaimToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr('');
    setActionMsg('');
    setBusyAction(true);
    try {
      const res = await fetch('/api/auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: claimInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionErr(data.error || 'Failed to claim ingest token.');
        return;
      }
      const claimed = claimInput.trim();
      setActiveToken(claimed);
      setAuthStatus({ configuredViaEnv: false, claimed: true, ready: true });
      setActionMsg(
        'Ingest token active on backend. You can now sync it into your firmware or send a test fleet packet.'
      );
      onLogEvent('Backend ingest token claimed');
    } catch {
      setActionErr('Network error while claiming ingest token.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSyncToFirmware = () => {
    setActionErr('');
    onChangeConfig({
      ...config,
      enableWebServer: true,
      telemetryBackendUrl: ingestUrl,
      telemetryIngestToken: activeToken.trim(),
    });
    setActionMsg(
      `Firmware config updated with ${ingestUrl}. Download ${versionTag} and flash to enable live remote sync.`
    );
    onLogEvent(`Synced cloud backend URL into ${versionTag} firmware`);
  };

  const handleSendTestSample = async () => {
    setActionErr('');
    setActionMsg('');
    if (!activeToken.trim()) {
      setActionErr('Enter your ingest token first to authenticate the push.');
      return;
    }
    setBusyAction(true);
    try {
      const bitaxeHashRate = Number((1215 + (Math.random() - 0.5) * 45).toFixed(1));
      const bitaxeAsicTemp = Number((58.2 + (Math.random() - 0.5) * 2.0).toFixed(1));
      const bitaxeVrTemp = Number((63.0 + (Math.random() - 0.5) * 2.4).toFixed(1));
      const bitaxePower = Number((18.2 + (Math.random() - 0.5) * 0.6).toFixed(2));

      const nerdHashRate = Number((4820 + (Math.random() - 0.5) * 140).toFixed(1));
      const nerdAsicTemp = Number((61.4 + (Math.random() - 0.5) * 2.2).toFixed(1));
      const nerdVrTemp = Number((66.8 + (Math.random() - 0.5) * 2.4).toFixed(1));
      const nerdPower = Number((72.4 + (Math.random() - 0.5) * 1.8).toFixed(2));

      const payload: Record<string, unknown> = {
        device: {
          firmwareVersion: normalizeVersion(config.firmwareVersion),
          deviceLabel: config.deviceLabel || 'Miner 1',
          nerdqaxeLabel: config.nerdqaxeLabel || 'Miner 2',
          espIp: espLanIp,
          wifiSsid: config.wifiSsid || 'Local Wi-Fi',
          wifiRssi: -54,
          freeHeap: 298420,
          freePsram: 7922000,
          bitaxeHost,
          nerdqaxeUrl,
          webServerPort: 80,
        },
        miner: {
          online: true,
          hashRate: bitaxeHashRate,
          asicTemp: bitaxeAsicTemp,
          vrTemp: bitaxeVrTemp,
          powerWatts: bitaxePower,
          coreVoltageMv: 1150,
          frequencyMhz: 525,
          fanPercent: 52,
          fanRpm: 4380,
          sharesAccepted: (stats?.miner?.sharesAccepted ?? 1420) + 1,
          sharesRejected: stats?.miner?.sharesRejected ?? 2,
          uptimeSeconds: (stats?.miner?.uptimeSeconds ?? 86400) + 10,
          bestDiff: '1.48 G',
          bestSessionDiff: '412.6 M',
          poolDifficulty: '1000',
          stratumUrl: 'public-pool.io:21496',
          firmwareVersion: 'v2.4.5',
          lastError: '',
        },
      };

      if (config.enableNerdqaxe) {
        payload.nerdqaxe = {
          online: true,
          hashRate: nerdHashRate,
          asicTemp: nerdAsicTemp,
          vrTemp: nerdVrTemp,
          powerWatts: nerdPower,
          coreVoltageMv: 1180,
          frequencyMhz: 600,
          fanPercent: 64,
          fanRpm: 3820,
          sharesAccepted: (stats?.nerdqaxe?.sharesAccepted ?? 5310) + 3,
          sharesRejected: stats?.nerdqaxe?.sharesRejected ?? 4,
          uptimeSeconds: (stats?.nerdqaxe?.uptimeSeconds ?? 142600) + 10,
          bestDiff: '9.42 G',
          bestSessionDiff: '1.84 G',
          poolDifficulty: '4096',
          stratumUrl: 'solo.ckpool.org:3333',
          firmwareVersion: 'v1.0.28',
          lastError: '',
        };
      }

      const res = await fetch('/api/telemetry/ingest', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Ingest-Token': activeToken.trim(),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionErr(data.error || `Ingest rejected (HTTP ${res.status}).`);
        return;
      }
      const totalGhs = bitaxeHashRate + (config.enableNerdqaxe ? nerdHashRate : 0);
      setActionMsg(
        `Backend ingested fleet sample #${data.historyCount} (${formatHashrate(totalGhs)}) at ${new Date(
          data.receivedAt
        ).toLocaleTimeString()}.`
      );
      onLogEvent(`Backend received ${formatHashrate(totalGhs)} combined telemetry`);
      await fetchBackendState();
    } catch {
      setActionErr('Failed to send telemetry packet to backend.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearStats = async () => {
    setActionErr('');
    setActionMsg('');
    if (!activeToken.trim()) {
      setActionErr('Enter your ingest token to clear backend history.');
      return;
    }
    setBusyAction(true);
    try {
      const res = await fetch('/api/stats/clear', {
        method: 'POST',
        headers: { 'X-Ingest-Token': activeToken.trim() },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setActionErr(data.error || `Clear failed (HTTP ${res.status}).`);
        return;
      }
      setActionMsg('Cleared backend telemetry history.');
      await fetchBackendState();
    } catch {
      setActionErr('Network error while clearing stats.');
    } finally {
      setBusyAction(false);
    }
  };

  const miner = stats?.miner;
  const nerdqaxe = stats?.nerdqaxe;
  const device = stats?.device;
  const combined =
    stats?.combined ?? computeFallbackCombined(miner, nerdqaxe, config.enableNerdqaxe);
  const history: TelemetryHistoryPoint[] = stats?.history ?? [];

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#12161F] border border-[#232B3A] rounded-xl px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs font-mono text-slate-300 tabular-nums">
          <span>
            Backend:{' '}
            <strong className="text-emerald-400 font-semibold">
              {loading ? 'Connecting' : 'Express API Ready'}
            </strong>
          </span>
          <span>
            Fleet:{' '}
            <strong className="text-slate-100">
              {combined ? `${combined.onlineCount}/${combined.totalDevices} online` : '0/2 online'}
            </strong>
          </span>
          <span>
            Samples: <strong className="text-slate-100">{stats?.totalSamples ?? 0}</strong>
          </span>
          <span>
            Last update:{' '}
            <strong className="text-slate-100">
              {stats?.lastUpdatedAt
                ? new Date(stats.lastUpdatedAt).toLocaleTimeString()
                : 'Awaiting push'}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-amber-500 cursor-pointer"
            />
            Auto-refresh 3s
          </label>
          <button
            type="button"
            onClick={() => void fetchBackendState()}
            className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Combined Fleet Hero + 4 Combined KPI Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-6">
        <div className="bg-[#12161F] border border-[#232B3A] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Combined Fleet Hashrate
              </span>
              <span
                className={`text-xs font-mono font-semibold ${
                  combined && combined.onlineCount > 0 ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {combined
                  ? `${combined.onlineCount}/${combined.totalDevices} MINERS ONLINE`
                  : 'NO DATA YET'}
              </span>
            </div>

            <div className="mt-3 text-4xl sm:text-5xl font-mono font-bold text-amber-400 tabular-nums tracking-tight">
              {combined && combined.onlineCount > 0
                ? formatHashrate(combined.totalHashRate)
                : '-- GH/s'}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-slate-400 tabular-nums">
              <span>
                {device?.deviceLabel || config.deviceLabel || 'Miner 1'}:{' '}
                <strong className="text-slate-200">
                  {miner?.online ? formatHashrate(miner.hashRate) : '--'}
                </strong>
              </span>
              <span>
                {device?.nerdqaxeLabel || config.nerdqaxeLabel || 'Miner 2'}:{' '}
                <strong className="text-blue-300">
                  {nerdqaxe?.online ? formatHashrate(nerdqaxe.hashRate) : '--'}
                </strong>
              </span>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[#1E2636] grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono tabular-nums">
            <div>
              <div className="text-slate-500">ESP32 LAN IP</div>
              <div className="text-slate-200 mt-0.5">{device?.espIp ?? '--'}</div>
            </div>
            <div>
              <div className="text-slate-500">Wi-Fi RSSI</div>
              <div className="text-slate-200 mt-0.5">
                {device ? `${device.wifiRssi} dBm` : '--'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Free Heap</div>
              <div className="text-slate-200 mt-0.5">
                {device ? formatBytesKb(device.freeHeap) : '--'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Free PSRAM</div>
              <div className="text-slate-200 mt-0.5">
                {device ? formatBytesKb(device.freePsram) : '--'}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="bg-[#12161F] border border-[#232B3A] rounded-xl p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Combined Power
            </div>
            <div className="mt-2 text-2xl font-mono font-semibold text-slate-100 tabular-nums">
              {combined && combined.onlineCount > 0
                ? `${combined.totalPowerWatts.toFixed(1)} W`
                : '--'}
            </div>
            <div className="mt-2 text-xs font-mono text-slate-400 tabular-nums">
              {combined && combined.combinedEfficiency > 0
                ? `${combined.combinedEfficiency.toFixed(1)} J/TH fleet`
                : 'Efficiency waiting'}
            </div>
          </div>

          <div className="bg-[#12161F] border border-[#232B3A] rounded-xl p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Peak ASIC / VRM
            </div>
            <div
              className={`mt-2 text-2xl font-mono font-semibold tabular-nums ${
                (combined?.maxAsicTemp ?? 0) >= 70
                  ? 'text-red-400'
                  : (combined?.maxAsicTemp ?? 0) >= 62
                  ? 'text-amber-400'
                  : 'text-slate-100'
              }`}
            >
              {combined && combined.onlineCount > 0
                ? `${combined.maxAsicTemp.toFixed(1)} °C`
                : '--'}
            </div>
            <div className="mt-2 text-xs font-mono text-slate-400 tabular-nums">
              {combined && combined.onlineCount > 0
                ? `Peak VRM: ${combined.maxVrTemp.toFixed(1)} °C`
                : 'Sensor waiting'}
            </div>
          </div>

          <div className="bg-[#12161F] border border-[#232B3A] rounded-xl p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Combined Shares
            </div>
            <div className="mt-2 text-2xl font-mono font-semibold text-slate-100 tabular-nums">
              {combined ? combined.totalSharesAccepted.toLocaleString() : '--'}
            </div>
            <div className="mt-2 text-xs font-mono text-slate-400 tabular-nums">
              {combined
                ? `Rejected: ${combined.totalSharesRejected} (${formatRejectedPct(
                    combined.totalSharesAccepted,
                    combined.totalSharesRejected
                  )})`
                : 'No shares yet'}
            </div>
          </div>

          <div className="bg-[#12161F] border border-[#232B3A] rounded-xl p-5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Fleet Efficiency
            </div>
            <div className="mt-2 text-2xl font-mono font-semibold text-emerald-400 tabular-nums">
              {combined && combined.combinedEfficiency > 0
                ? `${combined.combinedEfficiency.toFixed(1)} J/TH`
                : '--'}
            </div>
            <div className="mt-2 text-xs font-mono text-slate-400 tabular-nums">
              {combined
                ? `${combined.onlineCount} of ${combined.totalDevices} active`
                : 'Awaiting telemetry'}
            </div>
          </div>
        </div>
      </div>

      {/* Individual Device Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <MinerTelemetryCard
          title={device?.deviceLabel || config.deviceLabel || 'Miner 1'}
          endpoint={normalizeHost(device?.bitaxeHost || bitaxeHost) || 'Not configured'}
          accentClass="text-amber-400"
          miner={miner}
        />
        <MinerTelemetryCard
          title={device?.nerdqaxeLabel || config.nerdqaxeLabel || 'Miner 2'}
          endpoint={normalizeHost(device?.nerdqaxeUrl || nerdqaxeUrl) || 'Not configured'}
          accentClass="text-blue-400"
          miner={nerdqaxe}
          disabled={!config.enableNerdqaxe && !nerdqaxe}
        />
      </div>

      {/* Time-Series Telemetry Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#12161F] border border-[#232B3A] rounded-xl p-5">
          <div className="flex items-baseline justify-between mb-3 gap-3">
            <h2 className="text-sm font-semibold text-slate-100">Combined Hashrate History</h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              <span className="text-amber-400">Total</span> /{' '}
              <span className="text-blue-400">NerdQ</span> /{' '}
              <span className="text-emerald-400">Gamma</span>
            </span>
          </div>
          <MetricSparkline
            points={history.map((h) => h.hashRate)}
            secondaryPoints={history.map((h) => h.nerdqaxeHashRate ?? 0)}
            tertiaryPoints={history.map((h) => h.bitaxeHashRate ?? 0)}
            stroke="#F59E0B"
            secondaryStroke="#3B82F6"
            tertiaryStroke="#22C55E"
            unit="GH/s"
          />
        </div>

        <div className="bg-[#12161F] border border-[#232B3A] rounded-xl p-5">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-100">Peak Thermal Profile (ASIC vs VRM)</h2>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              <span className="text-emerald-400">Peak ASIC</span> /{' '}
              <span className="text-blue-400">Peak VRM</span>
            </span>
          </div>
          <MetricSparkline
            points={history.map((h) => h.asicTemp)}
            secondaryPoints={history.map((h) => h.vrTemp)}
            stroke="#22C55E"
            secondaryStroke="#3B82F6"
            unit="°C"
          />
        </div>
      </div>

      {/* Dual Web Backend Controls: LAN On-Device + Remote Express Backend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card 1: Built-In ESP32 LAN Web Server */}
        <section className="bg-[#12161F] border border-[#232B3A] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-base font-semibold text-slate-100">
                Built-In ESP32 LAN Web Dashboard (Port 80)
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Firmware <code className="text-amber-300">{versionTag}</code> runs a zero-dependency
              web server directly on your ESP32-4848S040C_I with Combined Fleet Stats, a dedicated{' '}
              <code className="text-slate-300">/setup</code> page (Display Name &amp; Timeout, Wi-Fi
              Scan, device IPs, Restart All Devices, and Factory Reset Setup Hotspot) on{' '}
              <code className="text-slate-300">{config.wifiSsid || 'your local Wi-Fi'}</code>.
            </p>

            <div className="mt-4 rounded-lg bg-[#0B0E14] border border-[#222B3B] divide-y divide-[#1A2130] font-mono text-xs">
              {[
                { key: 'lan-ui', method: 'GET', url: `http://${espLanIp}/`, note: 'Fleet Dashboard' },
                {
                  key: 'lan-setup',
                  method: 'GET',
                  url: `http://${espLanIp}/setup`,
                  note: 'Setup Page',
                },
                {
                  key: 'lan-api',
                  method: 'GET',
                  url: `http://${espLanIp}/api/stats`,
                  note: 'Combined JSON',
                },
                {
                  key: 'lan-rst-all',
                  method: 'POST',
                  url: `http://${espLanIp}/api/restart?target=all`,
                  note: 'Restart All',
                },
              ].map((ep) => (
                <div key={ep.key} className="px-3.5 py-2 flex items-center justify-between gap-2">
                  <span
                    className={`font-semibold shrink-0 w-10 ${
                      ep.method === 'GET' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {ep.method}
                  </span>
                  <span className="text-slate-200 truncate flex-1">{ep.url}</span>
                  <span className="text-slate-500 hidden sm:inline shrink-0">{ep.note}</span>
                  <button
                    type="button"
                    onClick={() => copyText(ep.key, ep.url)}
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
                    aria-label={`Copy ${ep.url}`}
                  >
                    {copiedKey === ep.key ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#1E2636] flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">
              Exact IP prints on boot in Serial Monitor.
            </span>
            <button
              type="button"
              onClick={onDownloadZip}
              disabled={downloading}
              className="px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center gap-1.5 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Packaging...' : `Download ${versionTag}`}
            </button>
          </div>
        </section>

        {/* Card 2: Remote Cloud Backend Ingest */}
        <section className="bg-[#12161F] border border-[#232B3A] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Server className="w-4 h-4 text-blue-400 shrink-0" />
                <h2 className="text-base font-semibold text-slate-100">
                  Remote Cloud Backend Sync
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-400">
                {authStatus?.configuredViaEnv
                  ? 'Env Secret Active'
                  : authStatus?.claimed
                  ? 'Token Claimed'
                  : 'Setup Required'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Push dual-miner fleet telemetry from your ESP32 over HTTPS to this Express backend (
              <code className="text-slate-300">POST /api/telemetry/ingest</code>) to view combined
              charts from anywhere.
            </p>

            {/* Endpoint URL Copy Row */}
            <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-[#0B0E14] border border-[#222B3B] flex items-center justify-between gap-2 font-mono text-xs">
              <span className="text-blue-400 font-semibold shrink-0">POST</span>
              <span className="text-slate-200 truncate flex-1">{ingestUrl}</span>
              <button
                type="button"
                onClick={() => copyText('ingest-url', ingestUrl)}
                className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
                aria-label="Copy ingest URL"
              >
                {copiedKey === 'ingest-url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* First-Run Ingest Token Claim OR Active Token Input */}
            {authStatus && !authStatus.ready ? (
              <form onSubmit={handleClaimToken} className="mt-4 space-y-3">
                <label htmlFor="claim-token" className="block text-xs font-medium text-slate-300">
                  First-Run Ingest Token (min 12 chars — hashed on server)
                </label>
                <div className="flex gap-2">
                  <input
                    id="claim-token"
                    type="text"
                    value={claimInput}
                    onChange={(e) => setClaimInput(e.target.value)}
                    minLength={12}
                    required
                    className="flex-1 h-9 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="px-3.5 h-9 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Claim Token
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="active-ingest-token"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Ingest Token (<code className="text-slate-400">X-Ingest-Token</code>, held in
                    memory only)
                  </label>
                  <input
                    id="active-ingest-token"
                    type="password"
                    value={activeToken}
                    onChange={(e) => setActiveToken(e.target.value)}
                    placeholder="Enter TELEMETRY_INGEST_TOKEN"
                    className="w-full h-9 px-3 rounded-lg bg-[#0B0E14] border border-[#252E3E] text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSyncToFirmware}
                    className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-amber-500/40 text-xs font-medium text-amber-300 hover:bg-amber-500/15 transition cursor-pointer"
                  >
                    Embed in Firmware Config
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendTestSample()}
                    disabled={busyAction}
                    className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Test Fleet Packet
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearStats()}
                    disabled={busyAction || !stats?.hasData}
                    className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-400 hover:text-red-300 hover:border-red-500/40 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                </div>
              </div>
            )}

            {actionMsg && (
              <p className="mt-3 text-xs font-mono text-emerald-400">{actionMsg}</p>
            )}
            {actionErr && <p className="mt-3 text-xs font-mono text-red-400">{actionErr}</p>}
          </div>
        </section>
      </div>
    </div>
  );
};
