import React, { useState, useEffect, useCallback, useRef } from 'react';
import { RotateCcw, RotateCw, Power, Radio } from 'lucide-react';
import type { BitaxeSystemInfo, DisplayRotationDeg, FirmwareConfig } from '../types/firmware';
import { normalizeHost, normalizeRotationDeg, normalizeVersion } from '../lib/firmwareGenerator';

interface TouchscreenSimulatorProps {
  config: FirmwareConfig;
  externalTrigger?: { type: 'restart' | 'poll'; seq: number } | null;
  onLogEvent?: (msg: string) => void;
  onRotate?: (nextDeg: DisplayRotationDeg) => void;
}

type ScreenView = 'boot' | 'dashboard' | 'confirm_restart';
type FleetTab = 'combined' | 'bitaxe' | 'nerdqaxe';
type RestartTarget = 'bitaxe' | 'nerdqaxe';

const INITIAL_SIM_BITAXE: BitaxeSystemInfo = {
  hashRate: 1184.6,
  temp: 57.8,
  vrTemp: 62.4,
  power: 18.4,
  voltage: 5060,
  coreVoltage: 1150,
  coreVoltageActual: 1148,
  frequency: 525,
  fanrpm: 4380,
  fanspeed: 56,
  bestDiff: '4.82 G',
  bestSessionDiff: '618.4 M',
  poolDifficulty: '1000',
  sharesAccepted: 1428,
  sharesRejected: 3,
  uptimeSeconds: 98420,
  hostname: 'bitaxe-gamma-602',
  ASICModel: 'BM1370',
  version: 'v2.4.5',
  stratumURL: 'public-pool.io:21496',
  wifiStatus: 'Connected',
};

const INITIAL_SIM_NERDQAXE: BitaxeSystemInfo = {
  hashRate: 4820.5,
  temp: 61.2,
  vrTemp: 66.4,
  power: 72.4,
  voltage: 12100,
  coreVoltage: 1180,
  coreVoltageActual: 1178,
  frequency: 600,
  fanrpm: 3820,
  fanspeed: 64,
  bestDiff: '9.42 G',
  bestSessionDiff: '1.84 G',
  poolDifficulty: '4096',
  sharesAccepted: 5312,
  sharesRejected: 4,
  uptimeSeconds: 142600,
  hostname: 'nerdqaxe-plus-plus',
  ASICModel: '4x BM1370',
  version: 'v1.0.28',
  stratumURL: 'public-pool.io:21496',
  wifiStatus: 'Connected',
};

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

function formatRejectedPct(accepted: number, rejected: number): string {
  const total = Math.max(0, accepted) + Math.max(0, rejected);
  if (total <= 0) return '0.00%';
  return `${((Math.max(0, rejected) / total) * 100).toFixed(2)}%`;
}

function normalizeKey(k: string): string {
  return k.toLowerCase().replace(/[_-]/g, '');
}

const SKIP_HISTORY_KEYS = new Set([
  'history',
  'timestamps',
  'samples',
  'series',
  'chart',
  'graph',
  'points',
  'records',
  'statistics',
  'timeseries',
]);

function findNestedKey(obj: unknown, key: string, depth = 0): unknown {
  if (!obj || typeof obj !== 'object' || depth > 5) return undefined;
  const target = normalizeKey(key);
  const rec = obj as Record<string, unknown>;
  for (const [k, v] of Object.entries(rec)) {
    if (normalizeKey(k) === target && v !== undefined && v !== null && typeof v !== 'object') {
      return v;
    }
  }
  for (const [k, v] of Object.entries(rec)) {
    if (SKIP_HISTORY_KEYS.has(normalizeKey(k))) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const found = findNestedKey(v, key, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function pickNumber(obj: unknown, keys: string[], fallback: number): number {
  for (const key of keys) {
    const val = findNestedKey(obj, key);
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return fallback;
}

function pickString(obj: unknown, keys: string[], fallback: string): string {
  for (const key of keys) {
    const val = findNestedKey(obj, key);
    if (typeof val === 'string' && val.trim() !== '') return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) {
      if (val >= 1e12) return `${(val / 1e12).toFixed(2)} T`;
      if (val >= 1e9) return `${(val / 1e9).toFixed(2)} G`;
      if (val >= 1e6) return `${(val / 1e6).toFixed(1)} M`;
      if (val >= 1e3) return `${(val / 1e3).toFixed(1)} K`;
      return String(Math.round(val));
    }
  }
  return fallback;
}

function pickPoolDiff(obj: unknown, fallback: string): string {
  const keys = [
    'poolDifficulty',
    'stratumDifficulty',
    'stratumDiff',
    'poolDiff',
    'miningDifficulty',
    'difficulty',
    'stratumSuggestedDifficulty',
  ];
  for (const key of keys) {
    const val = findNestedKey(obj, key);
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed !== '' && trimmed !== '0' && trimmed !== 'null' && trimmed !== '--') {
        return trimmed;
      }
    }
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      if (val >= 1e12) return `${(val / 1e12).toFixed(2)} T`;
      if (val >= 1e9) return `${(val / 1e9).toFixed(2)} G`;
      if (val >= 1e6) return `${(val / 1e6).toFixed(2)} M`;
      if (val >= 1e4) return `${(val / 1e3).toFixed(1)} K`;
      if (val >= 1) return String(Math.round(val));
      return val.toFixed(2);
    }
  }
  return fallback;
}

export const TouchscreenSimulator: React.FC<TouchscreenSimulatorProps> = ({
  config,
  externalTrigger,
  onLogEvent,
  onRotate,
}) => {
  const [dataSource, setDataSource] = useState<'simulated' | 'live'>('simulated');
  const [screen, setScreen] = useState<ScreenView>('dashboard');
  const [fleetTab, setFleetTab] = useState<FleetTab>('combined');
  const [restartTarget, setRestartTarget] = useState<RestartTarget>('bitaxe');

  const [wifiConnected, setWifiConnected] = useState(true);
  const [espIp, setEspIp] = useState('192.168.0.113');
  const [rssi, setRssi] = useState(-51);

  const [bitaxeOnline, setBitaxeOnline] = useState(true);
  const [bitaxeStatusText, setBitaxeStatusText] = useState('ONLINE');
  const [bitaxe, setBitaxe] = useState<BitaxeSystemInfo>(INITIAL_SIM_BITAXE);
  const [rebootingBitaxe, setRebootingBitaxe] = useState(false);

  const [nerdqaxeOnline, setNerdqaxeOnline] = useState(true);
  const [nerdqaxeStatusText, setNerdqaxeStatusText] = useState('ONLINE');
  const [nerdqaxe, setNerdqaxe] = useState<BitaxeSystemInfo>(INITIAL_SIM_NERDQAXE);
  const [rebootingNerdqaxe, setRebootingNerdqaxe] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const lastSeqRef = useRef<number>(0);

  const bitaxeHost = normalizeHost(config.bitaxeHost) || 'Not configured';
  const nerdqaxeUrlRaw = (config.nerdqaxeUrl || '').trim();
  const nerdqaxeUrl = nerdqaxeUrlRaw
    ? /^https?:\/\//i.test(nerdqaxeUrlRaw)
      ? nerdqaxeUrlRaw
      : `http://${nerdqaxeUrlRaw}`
    : '';
  const nerdqaxeHost = normalizeHost(nerdqaxeUrl) || 'Not configured';

  const showToast = useCallback(
    (msg: string, ms = 3600) => {
      setToast(msg);
      onLogEvent?.(msg);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), ms);
    },
    [onLogEvent]
  );

  useEffect(() => {
    if (!config.enableNerdqaxe && fleetTab === 'nerdqaxe') {
      setFleetTab('bitaxe');
    }
  }, [config.enableNerdqaxe, fleetTab]);

  // Poll both miners (Simulated or Live LAN)
  const pollAllMiners = useCallback(async () => {
    if (!wifiConnected) return;

    if (dataSource === 'live') {
      let notice: string | null = null;

      if (!rebootingBitaxe) {
        try {
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 3500);
          const res = await fetch(`http://${bitaxeHost}/api/system/info`, {
            method: 'GET',
            signal: controller.signal,
          });
          window.clearTimeout(timeoutId);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const useFb = Boolean(data.isUsingFallbackStratum);
          const sHost = useFb
            ? pickString(data, ['fallbackStratumURL', 'stratumURL', 'poolUrl'], '')
            : pickString(data, ['stratumURL', 'poolUrl'], '');
          const sPort = useFb
            ? pickNumber(data, ['fallbackStratumPort', 'stratumPort'], 0)
            : pickNumber(data, ['stratumPort'], 0);
          const sHostAfterProto = sHost.includes('://') ? sHost.split('://')[1] : sHost;
          const sFull =
            sHost
              ? sPort > 0 && !sHostAfterProto.includes(':')
                ? `${sHost}:${Math.round(sPort)}`
                : sHost
              : '';
          const rawVcore = pickNumber(data, ['coreVoltageActual', 'coreVoltage'], 0);
          const normVcore = rawVcore > 0 && rawVcore < 10 ? rawVcore * 1000 : rawVcore;
          setBitaxe((prev) => ({
            ...prev,
            hashRate: pickNumber(data, ['hashRate', 'hashrate'], prev.hashRate),
            temp: pickNumber(data, ['temp', 'asicTemp'], prev.temp),
            vrTemp: pickNumber(data, ['vrTemp', 'vrmTemp'], prev.vrTemp),
            power: pickNumber(data, ['power', 'powerWatts'], prev.power),
            coreVoltageActual:
              normVcore > 0 ? Math.round(normVcore) : prev.coreVoltageActual,
            frequency: Math.round(
              pickNumber(data, ['frequency', 'asicFrequency', 'freq'], prev.frequency)
            ),
            fanspeed: Math.round(pickNumber(data, ['fanspeed', 'fanSpeed'], prev.fanspeed)),
            fanrpm: Math.round(pickNumber(data, ['fanrpm', 'fanRpm'], prev.fanrpm)),
            bestDiff: pickString(data, ['bestDiff'], prev.bestDiff),
            bestSessionDiff: pickString(data, ['bestSessionDiff'], prev.bestSessionDiff),
            poolDifficulty: pickPoolDiff(data, prev.poolDifficulty),
            sharesAccepted: Math.round(pickNumber(data, ['sharesAccepted'], prev.sharesAccepted)),
            sharesRejected: Math.round(pickNumber(data, ['sharesRejected'], prev.sharesRejected)),
            uptimeSeconds: Math.round(pickNumber(data, ['uptimeSeconds'], prev.uptimeSeconds)),
            version: pickString(
              data,
              ['version', 'firmwareVersion', 'fwVersion', 'axeOSVersion'],
              prev.version
            ),
            stratumURL: sFull || prev.stratumURL,
          }));
          setBitaxeOnline(true);
          setBitaxeStatusText('ONLINE');
        } catch {
          setBitaxeOnline(false);
          setBitaxeStatusText('OFFLINE');
          notice = `Browser blocked or could not reach http://${bitaxeHost}/api/system/info or ${nerdqaxeUrl} (HTTPS mixed-content/CORS). On the ESP32-4848S040C_I hardware, direct LAN HTTP works with zero browser restrictions.`;
        }
      }

      if (config.enableNerdqaxe && !rebootingNerdqaxe) {
        try {
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 3500);
          let res = await fetch(nerdqaxeUrl, { method: 'GET', signal: controller.signal });
          if (!res.ok) {
            res = await fetch(`http://${nerdqaxeHost}/api/system/info`, {
              method: 'GET',
              signal: controller.signal,
            });
          }
          window.clearTimeout(timeoutId);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const nUseFb = Boolean(data.isUsingFallbackStratum);
          const nHost = nUseFb
            ? pickString(
                data,
                ['fallbackStratumURL', 'stratumURL', 'stratumUrl', 'poolUrl', 'poolURL', 'host'],
                ''
              )
            : pickString(
                data,
                ['stratumURL', 'stratumUrl', 'poolUrl', 'poolURL', 'host'],
                ''
              );
          const nPort = nUseFb
            ? pickNumber(data, ['fallbackStratumPort', 'stratumPort', 'poolPort'], 0)
            : pickNumber(data, ['stratumPort', 'poolPort'], 0);
          const nHostAfterProto = nHost.includes('://') ? nHost.split('://')[1] : nHost;
          const nFull =
            nHost
              ? nPort > 0 && !nHostAfterProto.includes(':')
                ? `${nHost}:${Math.round(nPort)}`
                : nHost
              : '';
          const rawNVcore = pickNumber(
            data,
            ['coreVoltageActual', 'coreVoltage', 'vcoreActual', 'vcore'],
            0
          );
          const normNVcore = rawNVcore > 0 && rawNVcore < 10 ? rawNVcore * 1000 : rawNVcore;
          setNerdqaxe((prev) => ({
            ...prev,
            hashRate: pickNumber(
              data,
              ['hashRate', 'hashrate', 'hashRate_1m', 'hashRate1m', 'totalHashrate'],
              prev.hashRate
            ),
            temp: pickNumber(data, ['temp', 'asicTemp', 'chipTemp', 'temperature'], prev.temp),
            vrTemp: pickNumber(data, ['vrTemp', 'vrmTemp'], prev.vrTemp),
            power: pickNumber(data, ['power', 'powerWatts', 'watts'], prev.power),
            coreVoltageActual:
              normNVcore > 0 ? Math.round(normNVcore) : prev.coreVoltageActual,
            frequency: Math.round(
              pickNumber(
                data,
                ['frequency', 'asicFrequency', 'coreFrequency', 'clockMhz', 'freq'],
                prev.frequency
              )
            ),
            fanspeed: Math.round(
              pickNumber(data, ['fanspeed', 'fanSpeed', 'fanPercent'], prev.fanspeed)
            ),
            fanrpm: Math.round(pickNumber(data, ['fanrpm', 'fanRpm', 'fanRPM'], prev.fanrpm)),
            bestDiff: pickString(data, ['bestDiff', 'bestDifficulty'], prev.bestDiff),
            bestSessionDiff: pickString(
              data,
              ['bestSessionDiff', 'sessionBestDiff'],
              prev.bestSessionDiff
            ),
            poolDifficulty: pickPoolDiff(data, prev.poolDifficulty),
            sharesAccepted: Math.round(
              pickNumber(data, ['sharesAccepted', 'accepted'], prev.sharesAccepted)
            ),
            sharesRejected: Math.round(
              pickNumber(data, ['sharesRejected', 'rejected'], prev.sharesRejected)
            ),
            uptimeSeconds: Math.round(
              pickNumber(data, ['uptimeSeconds', 'uptime'], prev.uptimeSeconds)
            ),
            version: pickString(
              data,
              ['firmwareVersion', 'fwVersion', 'axeOSVersion', 'version', 'swVersion', 'osVersion'],
              prev.version
            ),
            stratumURL: nFull || prev.stratumURL,
          }));
          setNerdqaxeOnline(true);
          setNerdqaxeStatusText('ONLINE');
        } catch {
          setNerdqaxeOnline(false);
          setNerdqaxeStatusText('OFFLINE');
          notice = `Browser blocked or could not reach ${nerdqaxeUrl} (HTTPS mixed-content/CORS). On the ESP32-4848S040C_I hardware, direct LAN HTTP works with zero browser restrictions.`;
        }
      }

      setLiveNotice(notice);
      return;
    }

    // Simulated realistic telemetry tick for both miners
    setLiveNotice(null);
    setRssi((prev) => Math.max(-58, Math.min(-44, prev + (Math.random() > 0.5 ? 1 : -1))));

    if (!rebootingBitaxe) {
      setBitaxeOnline(true);
      setBitaxeStatusText('ONLINE');
      setBitaxe((prev) => ({
        ...prev,
        hashRate: Number((1165 + Math.random() * 55).toFixed(1)),
        temp: Number((57.2 + Math.random() * 1.4).toFixed(1)),
        vrTemp: Number((61.8 + Math.random() * 1.6).toFixed(1)),
        power: Number((18.1 + Math.random() * 0.7).toFixed(1)),
        coreVoltageActual: 1146 + Math.floor(Math.random() * 6),
        fanrpm: 4320 + Math.floor(Math.random() * 140),
        fanspeed: 55 + Math.floor(Math.random() * 3),
        sharesAccepted: prev.sharesAccepted + (Math.random() > 0.65 ? 1 : 0),
        uptimeSeconds: prev.uptimeSeconds + config.pollIntervalSec,
      }));
    }

    if (config.enableNerdqaxe && !rebootingNerdqaxe) {
      setNerdqaxeOnline(true);
      setNerdqaxeStatusText('ONLINE');
      setNerdqaxe((prev) => ({
        ...prev,
        hashRate: Number((4740 + Math.random() * 165).toFixed(1)),
        temp: Number((60.6 + Math.random() * 1.6).toFixed(1)),
        vrTemp: Number((65.6 + Math.random() * 1.8).toFixed(1)),
        power: Number((71.6 + Math.random() * 1.8).toFixed(1)),
        coreVoltageActual: 1175 + Math.floor(Math.random() * 8),
        fanrpm: 3760 + Math.floor(Math.random() * 140),
        fanspeed: 63 + Math.floor(Math.random() * 3),
        sharesAccepted: prev.sharesAccepted + (Math.random() > 0.35 ? 2 : 1),
        uptimeSeconds: prev.uptimeSeconds + config.pollIntervalSec,
      }));
    }
  }, [
    bitaxeHost,
    config.enableNerdqaxe,
    config.pollIntervalSec,
    dataSource,
    nerdqaxeHost,
    nerdqaxeUrl,
    rebootingBitaxe,
    rebootingNerdqaxe,
    wifiConnected,
  ]);

  useEffect(() => {
    const id = window.setInterval(pollAllMiners, Math.max(1, config.pollIntervalSec) * 1000);
    return () => window.clearInterval(id);
  }, [config.pollIntervalSec, pollAllMiners]);

  const executeRestart = useCallback(
    async (target: RestartTarget) => {
      setScreen('dashboard');
      const isNerd = target === 'nerdqaxe';
      const targetHost = isNerd ? nerdqaxeHost : bitaxeHost;
      const targetLabel = isNerd
        ? config.nerdqaxeLabel || 'Miner 2'
        : config.deviceLabel || 'Miner 1';

      if (isNerd) {
        setRebootingNerdqaxe(true);
        setNerdqaxeOnline(false);
        setNerdqaxeStatusText('REBOOTING');
      } else {
        setRebootingBitaxe(true);
        setBitaxeOnline(false);
        setBitaxeStatusText('REBOOTING');
      }

      if (dataSource === 'live') {
        showToast(`POST http://${targetHost}/api/system/restart`, 4000);
        try {
          const res = await fetch(`http://${targetHost}/api/system/restart`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          });
          showToast(`${targetLabel} restart accepted (HTTP ${res.status})`, 5000);
        } catch {
          showToast(`POST sent to ${targetLabel} (check LAN / CORS)`, 4500);
        }
        window.setTimeout(() => {
          if (isNerd) setRebootingNerdqaxe(false);
          else setRebootingBitaxe(false);
          void pollAllMiners();
        }, 5000);
        return;
      }

      showToast(`POST http://${targetHost}/api/system/restart -> HTTP 200 OK`, 4500);
      window.setTimeout(() => {
        if (isNerd) {
          setRebootingNerdqaxe(false);
          setNerdqaxeOnline(true);
          setNerdqaxeStatusText('ONLINE');
          setNerdqaxe((prev) => ({
            ...prev,
            uptimeSeconds: 4,
            sharesAccepted: 0,
            sharesRejected: 0,
            bestSessionDiff: '42.1 K',
          }));
        } else {
          setRebootingBitaxe(false);
          setBitaxeOnline(true);
          setBitaxeStatusText('ONLINE');
          setBitaxe((prev) => ({
            ...prev,
            uptimeSeconds: 4,
            sharesAccepted: 0,
            sharesRejected: 0,
            bestSessionDiff: '12.4 K',
          }));
        }
        showToast(`${targetLabel} back online`);
      }, 4000);
    },
    [
      bitaxeHost,
      config.deviceLabel,
      config.nerdqaxeLabel,
      dataSource,
      nerdqaxeHost,
      pollAllMiners,
      showToast,
    ]
  );

  const openRestartFlow = useCallback(() => {
    const defaultTarget: RestartTarget =
      fleetTab === 'nerdqaxe' && config.enableNerdqaxe ? 'nerdqaxe' : 'bitaxe';
    setRestartTarget(defaultTarget);
    if (config.requireRestartConfirm || (fleetTab === 'combined' && config.enableNerdqaxe)) {
      setScreen('confirm_restart');
    } else {
      void executeRestart(defaultTarget);
    }
  }, [config.enableNerdqaxe, config.requireRestartConfirm, executeRestart, fleetTab]);

  const handleHardwareReset = useCallback(() => {
    setScreen('boot');
    setWifiConnected(false);
    setBitaxeOnline(false);
    setNerdqaxeOnline(false);
    onLogEvent?.('[ESP32-S3] Hardware RST triggered — initializing ST7701S & GT911');
    window.setTimeout(() => {
      setWifiConnected(true);
      setScreen('dashboard');
      setBitaxeOnline(true);
      setBitaxeStatusText('ONLINE');
      if (config.enableNerdqaxe) {
        setNerdqaxeOnline(true);
        setNerdqaxeStatusText('ONLINE');
      }
      showToast(`Connected: ${espIp}`);
    }, 1500);
  }, [config.enableNerdqaxe, espIp, onLogEvent, showToast]);

  useEffect(() => {
    if (!externalTrigger || externalTrigger.seq === lastSeqRef.current) return;
    lastSeqRef.current = externalTrigger.seq;
    if (externalTrigger.type === 'restart') {
      openRestartFlow();
    } else if (externalTrigger.type === 'poll') {
      void pollAllMiners();
      showToast(
        config.enableNerdqaxe
          ? `Polled ${bitaxeHost} & ${nerdqaxeHost}`
          : `GET http://${bitaxeHost}/api/system/info`
      );
    }
  }, [
    bitaxeHost,
    config.enableNerdqaxe,
    externalTrigger,
    nerdqaxeHost,
    openRestartFlow,
    pollAllMiners,
    showToast,
  ]);

  // Combined fleet derived metrics
  const totalDevices = config.enableNerdqaxe ? 2 : 1;
  const onlineCount = (bitaxeOnline ? 1 : 0) + (config.enableNerdqaxe && nerdqaxeOnline ? 1 : 0);
  const combinedHashRate =
    (bitaxeOnline ? bitaxe.hashRate : 0) +
    (config.enableNerdqaxe && nerdqaxeOnline ? nerdqaxe.hashRate : 0);
  const combinedPower =
    (bitaxeOnline ? bitaxe.power : 0) +
    (config.enableNerdqaxe && nerdqaxeOnline ? nerdqaxe.power : 0);
  const combinedEff =
    combinedHashRate > 1 ? (combinedPower / (combinedHashRate / 1000)).toFixed(1) : '--';
  const peakAsicTemp = Math.max(
    bitaxeOnline ? bitaxe.temp : 0,
    config.enableNerdqaxe && nerdqaxeOnline ? nerdqaxe.temp : 0
  );
  const peakVrTemp = Math.max(
    bitaxeOnline ? bitaxe.vrTemp : 0,
    config.enableNerdqaxe && nerdqaxeOnline ? nerdqaxe.vrTemp : 0
  );
  const combinedSharesAcc =
    bitaxe.sharesAccepted + (config.enableNerdqaxe ? nerdqaxe.sharesAccepted : 0);
  const combinedSharesRej =
    bitaxe.sharesRejected + (config.enableNerdqaxe ? nerdqaxe.sharesRejected : 0);

  const activeMiner = fleetTab === 'nerdqaxe' ? nerdqaxe : bitaxe;
  const activeOnline = fleetTab === 'nerdqaxe' ? nerdqaxeOnline : bitaxeOnline;
  const activeStatus = fleetTab === 'nerdqaxe' ? nerdqaxeStatusText : bitaxeStatusText;
  const activeEff =
    activeMiner.hashRate > 0
      ? (activeMiner.power / (activeMiner.hashRate / 1000)).toFixed(1)
      : '--';

  const brightnessFactor = 0.35 + (config.brightness / 100) * 0.65;
  const anyRebooting = rebootingBitaxe || rebootingNerdqaxe;

  const headerTitle =
    fleetTab === 'combined'
      ? 'My Dashboard'
      : fleetTab === 'nerdqaxe'
      ? config.nerdqaxeLabel || 'Miner 2'
      : config.deviceLabel || 'Miner 1';

  const rotationDeg = normalizeRotationDeg(config.rotation);
  const rotationTransform =
    rotationDeg === 45
      ? 'rotate(45deg) scale(0.70710678)'
      : rotationDeg > 0
      ? `rotate(${rotationDeg}deg)`
      : undefined;

  const versionTag = `v${normalizeVersion(config.firmwareVersion)}`;

  const headerSub =
    fleetTab === 'combined'
      ? `Web: http://${espIp}/ | ${versionTag}`
      : fleetTab === 'nerdqaxe'
      ? `${nerdqaxeHost} · ${wifiConnected ? espIp : 'Connecting...'}`
      : `${bitaxeHost} · ${wifiConnected ? espIp : 'Connecting...'}`;

  return (
    <div className="flex flex-col items-center">
      {/* Physical Hardware Bezel: Guition ESP32-4848S040C_I */}
      <div className="w-full max-w-[524px] rounded-2xl bg-[#151922] p-5 border border-[#273042] shadow-2xl">
        {/* Top Hardware Spec Engraving */}
        <div className="flex items-center justify-between mb-3 px-0.5 text-[11px] font-mono text-slate-400">
          <span>ESP32-4848S040C_I · 4.0&quot; IPS</span>
          <span className="tabular-nums">
            480 × 480 · {rotationDeg === 270 ? '90° CCW' : `${rotationDeg}° CW`}
          </span>
        </div>

        {/* 1:1 480x480 Touchscreen Viewport */}
        <div className="relative mx-auto w-full aspect-square max-w-[480px] rounded-lg overflow-hidden bg-black border border-[#2C3649] select-none">
          <div
            className={`w-full h-full flex flex-col bg-[#0B0E14] transition-transform duration-200 origin-center ${
              rotationDeg === 45 ? 'border border-[#252E3E]' : ''
            }`}
            style={{
              filter: `brightness(${brightnessFactor.toFixed(2)})`,
              transform: rotationTransform,
            }}
          >
            {screen === 'boot' ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center font-mono">
                <div className="text-amber-400 text-base font-semibold tracking-tight mb-2">
                  ESP32-S3-N16R8 Boot
                </div>
                <div className="text-xs text-slate-400 space-y-1.5">
                  <p>ST7701S RGB565 panel initialized</p>
                  <p>GT911 I2C touch ready (SDA 19 / SCL 45)</p>
                  <p className="text-slate-200">
                    {config.wifiSsid
                      ? `Joining Wi-Fi: ${config.wifiSsid}...`
                      : 'Starting Setup Hotspot: MinerDash-Setup...'}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* 480px Firmware Header Bar */}
                <div className="h-[52px] shrink-0 bg-[#12161F] border-b border-[#252E3E] px-4 flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-slate-100 truncate leading-tight">
                      {headerTitle}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate tabular-nums">
                      {headerSub}
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-3 font-mono">
                    <div
                      className={`text-[10px] font-medium ${
                        wifiConnected ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {wifiConnected ? (config.wifiSsid || 'WIFI LINKED') : 'WIFI OFFLINE'}
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      {wifiConnected ? `${rssi} dBm` : 'Retrying...'}
                    </div>
                  </div>
                </div>

                {/* Fleet Dashboard Telemetry Screen */}
                <div className="flex-1 flex flex-col p-3.5 gap-2.5 min-h-0">
                    {/* 3-Tab Fleet Switcher (matches C++ y=60..92 tab bar) */}
                    <div className="grid grid-cols-3 gap-2 shrink-0">
                      {(
                        [
                          { id: 'combined', label: 'Combined' },
                          { id: 'bitaxe', label: config.deviceLabel || 'Miner 1' },
                          { id: 'nerdqaxe', label: config.nerdqaxeLabel || 'Miner 2' },
                        ] as Array<{ id: FleetTab; label: string }>
                      ).map((tab) => {
                        const active = fleetTab === tab.id;
                        const disabled = tab.id === 'nerdqaxe' && !config.enableNerdqaxe;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => setFleetTab(tab.id)}
                            className={`h-[30px] rounded-md text-[11px] font-mono font-semibold truncate px-2 border transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                              active
                                ? 'bg-amber-500/15 border-amber-500 text-amber-400'
                                : 'bg-[#12161F] border-[#252E3E] text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    {fleetTab === 'combined' ? (
                      <>
                        {/* Combined Fleet Hero */}
                        <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3.5 py-2.5">
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className="text-slate-400">COMBINED HASHRATE</span>
                            <span
                              className={`font-semibold ${
                                onlineCount > 0 ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {onlineCount}/{totalDevices} ONLINE
                            </span>
                          </div>
                          <div className="text-[28px] font-mono font-bold text-amber-400 leading-tight mt-0.5 tabular-nums">
                            {onlineCount > 0 ? formatHashrate(combinedHashRate) : '-- GH/s'}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-1 flex items-center justify-between gap-2 tabular-nums">
                            <span>
                              {combinedEff} J/TH · {combinedPower.toFixed(1)} W
                            </span>
                            <span>
                              Sh {combinedSharesAcc}/{combinedSharesRej} (
                              {formatRejectedPct(combinedSharesAcc, combinedSharesRej)} rej)
                            </span>
                          </div>
                        </div>

                        {/* Tappable Device Breakdown Cards */}
                        <div className="grid grid-cols-2 gap-2.5 flex-1 min-h-0">
                          <button
                            type="button"
                            onClick={() => setFleetTab('bitaxe')}
                            className="rounded-lg bg-[#12161F] border border-[#252E3E] hover:border-amber-500/60 px-3 py-2 flex flex-col justify-between text-left transition cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                              <span className="text-slate-300 font-semibold truncate">
                                {config.deviceLabel || 'Miner 1'}
                              </span>
                              <span
                                className={bitaxeOnline ? 'text-emerald-400' : 'text-red-400'}
                              >
                                {bitaxeOnline ? 'ON' : 'OFFLINE'}
                              </span>
                            </div>
                            <div className="text-[17px] font-mono font-bold text-amber-400 tabular-nums">
                              {bitaxeOnline ? formatHashrate(bitaxe.hashRate) : '--'}
                            </div>
                            <div className="text-[9px] font-mono text-slate-400 tabular-nums space-y-0.5 leading-tight">
                              <div>
                                {bitaxeOnline
                                  ? `${bitaxe.temp.toFixed(1)}°C · ${bitaxe.power.toFixed(1)}W · Fan ${bitaxe.fanspeed}% · Rej ${formatRejectedPct(bitaxe.sharesAccepted, bitaxe.sharesRejected)}`
                                  : bitaxeStatusText}
                              </div>
                              {bitaxeOnline && (
                                <>
                                  <div className="text-slate-200">
                                    {bitaxe.frequency} MHz · {bitaxe.coreVoltageActual} mV
                                  </div>
                                  <div className="text-amber-300 truncate">
                                    All: {bitaxe.bestDiff} · Ses: {bitaxe.bestSessionDiff}
                                  </div>
                                  <div className="text-sky-300 truncate">
                                    Pool Diff: {bitaxe.poolDifficulty}
                                  </div>
                                  <div className="text-slate-300 truncate">
                                    Pool: {bitaxe.stratumURL}
                                  </div>
                                </>
                              )}
                            </div>
                          </button>

                          <button
                            type="button"
                            disabled={!config.enableNerdqaxe}
                            onClick={() => setFleetTab('nerdqaxe')}
                            className="rounded-lg bg-[#12161F] border border-[#252E3E] hover:border-blue-500/60 px-3 py-2 flex flex-col justify-between text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                              <span className="text-slate-300 font-semibold truncate">
                                {config.nerdqaxeLabel || 'Miner 2'}
                              </span>
                              <span
                                className={
                                  !config.enableNerdqaxe
                                    ? 'text-slate-500'
                                    : nerdqaxeOnline
                                    ? 'text-emerald-400'
                                    : 'text-red-400'
                                }
                              >
                                {!config.enableNerdqaxe ? 'OFF' : nerdqaxeOnline ? 'ON' : 'OFFLINE'}
                              </span>
                            </div>
                            <div className="text-[17px] font-mono font-bold text-blue-400 tabular-nums">
                              {config.enableNerdqaxe && nerdqaxeOnline
                                ? formatHashrate(nerdqaxe.hashRate)
                                : '--'}
                            </div>
                            <div className="text-[9px] font-mono text-slate-400 tabular-nums space-y-0.5 leading-tight">
                              <div>
                                {config.enableNerdqaxe && nerdqaxeOnline
                                  ? `${nerdqaxe.temp.toFixed(1)}°C · ${nerdqaxe.power.toFixed(1)}W · Fan ${nerdqaxe.fanspeed}% · Rej ${formatRejectedPct(nerdqaxe.sharesAccepted, nerdqaxe.sharesRejected)}`
                                  : config.enableNerdqaxe
                                  ? nerdqaxeStatusText
                                  : 'Disabled'}
                              </div>
                              {config.enableNerdqaxe && nerdqaxeOnline && (
                                <>
                                  <div className="text-slate-200">
                                    {nerdqaxe.frequency} MHz · {nerdqaxe.coreVoltageActual} mV
                                  </div>
                                  <div className="text-amber-300 truncate">
                                    All: {nerdqaxe.bestDiff} · Ses: {nerdqaxe.bestSessionDiff}
                                  </div>
                                  <div className="text-sky-300 truncate">
                                    Pool Diff: {nerdqaxe.poolDifficulty}
                                  </div>
                                  <div className="text-slate-300 truncate">
                                    Pool: {nerdqaxe.stratumURL}
                                  </div>
                                </>
                              )}
                            </div>
                          </button>

                          {/* Combined Power & Peak Temp Bottom Tiles */}
                          <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3 py-2 flex flex-col justify-between">
                            <span className="text-[10px] font-mono text-slate-400">
                              TOTAL POWER
                            </span>
                            <span className="text-[17px] font-mono font-semibold text-slate-100 tabular-nums">
                              {onlineCount > 0 ? `${combinedPower.toFixed(1)} W` : '--'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              Eff {combinedEff} J/TH
                            </span>
                          </div>

                          <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3 py-2 flex flex-col justify-between">
                            <span className="text-[10px] font-mono text-slate-400">
                              PEAK TEMP
                            </span>
                            <span
                              className={`text-[17px] font-mono font-semibold tabular-nums ${
                                peakAsicTemp >= 70
                                  ? 'text-red-400'
                                  : peakAsicTemp >= 62
                                  ? 'text-amber-400'
                                  : 'text-slate-100'
                              }`}
                            >
                              {onlineCount > 0 ? `${peakAsicTemp.toFixed(1)} °C` : '--'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              VRM {onlineCount > 0 ? `${peakVrTemp.toFixed(1)} °C` : '--'}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Individual Miner Hero */}
                        <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3.5 py-2.5">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                            <span className="text-slate-400 truncate">
                              {activeMiner.ASICModel} · FW {activeOnline ? activeMiner.version || '--' : '--'}
                            </span>
                            <span
                              className={`font-semibold shrink-0 ${
                                activeOnline ? 'text-emerald-400' : 'text-red-400'
                              }`}
                            >
                              {activeStatus}
                            </span>
                          </div>
                          <div
                            className={`text-[28px] font-mono font-bold leading-tight mt-0.5 tabular-nums ${
                              fleetTab === 'nerdqaxe' ? 'text-blue-400' : 'text-amber-400'
                            }`}
                          >
                            {activeOnline ? formatHashrate(activeMiner.hashRate) : '-- GH/s'}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 mt-1 flex items-center justify-between gap-2 tabular-nums">
                            <span>
                              {activeOnline
                                ? `${activeEff} J/TH · Sh ${activeMiner.sharesAccepted}/${activeMiner.sharesRejected} (${formatRejectedPct(activeMiner.sharesAccepted, activeMiner.sharesRejected)} rej)`
                                : `Waiting on ${fleetTab === 'nerdqaxe' ? nerdqaxeHost : bitaxeHost}`}
                            </span>
                            {activeOnline && <span className="shrink-0">Up {formatUptime(activeMiner.uptimeSeconds)}</span>}
                          </div>
                          <div className="text-[10px] font-mono text-slate-200 mt-0.5 truncate">
                            Stratum: {activeOnline ? activeMiner.stratumURL : '--'} ·{' '}
                            <span className="text-sky-300">
                              Diff: {activeOnline ? activeMiner.poolDifficulty : '--'}
                            </span>
                          </div>
                        </div>

                        {/* Individual 2x2 Metric Grid */}
                        <div className="grid grid-cols-2 gap-2.5 flex-1 min-h-0">
                          <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3 py-2 flex flex-col justify-between">
                            <span className="text-[10px] font-mono text-slate-400">
                              ASIC / VRM TEMP
                            </span>
                            <span
                              className={`text-[18px] font-mono font-semibold tabular-nums ${
                                !activeOnline
                                  ? 'text-slate-500'
                                  : activeMiner.temp >= 70
                                  ? 'text-red-400'
                                  : activeMiner.temp >= 62
                                  ? 'text-amber-400'
                                  : 'text-slate-100'
                              }`}
                            >
                              {activeOnline ? `${activeMiner.temp.toFixed(1)} °C` : '--'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              {activeOnline
                                ? `VRM ${activeMiner.vrTemp.toFixed(1)} °C`
                                : 'Sensor waiting'}
                            </span>
                          </div>

                          <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3 py-2 flex flex-col justify-between">
                            <span className="text-[10px] font-mono text-slate-400">
                              POWER / FREQ / V
                            </span>
                            <span className="text-[18px] font-mono font-semibold text-slate-100 tabular-nums">
                              {activeOnline ? `${activeMiner.power.toFixed(1)} W` : '--'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-300 tabular-nums">
                              {activeOnline
                                ? `${activeMiner.frequency} MHz · ${activeMiner.coreVoltageActual} mV`
                                : 'Freq / Voltage waiting'}
                            </span>
                          </div>

                          <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3 py-2 flex flex-col justify-between">
                            <span className="text-[10px] font-mono text-slate-400">
                              BEST / POOL DIFF
                            </span>
                            <span className="text-[18px] font-mono font-semibold text-amber-400 tabular-nums">
                              {activeOnline ? activeMiner.bestDiff : '--'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-300 tabular-nums truncate">
                              {activeOnline
                                ? `Ses ${activeMiner.bestSessionDiff} · Diff ${activeMiner.poolDifficulty}`
                                : 'No session'}
                            </span>
                          </div>

                          <div className="rounded-lg bg-[#12161F] border border-[#252E3E] px-3 py-2 flex flex-col justify-between">
                            <span className="text-[10px] font-mono text-slate-400">
                              COOLING FAN
                            </span>
                            <span className="text-[18px] font-mono font-semibold text-slate-100 tabular-nums">
                              {activeOnline ? `${activeMiner.fanspeed} %` : '--'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                              {activeOnline ? `${activeMiner.fanrpm} RPM` : 'Fan telemetry'}
                            </span>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Toast feedback & firmware version footer line */}
                    <div className="h-[16px] flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className={`truncate ${toast ? 'text-amber-400' : 'text-slate-400'}`}>
                        {toast
                          ? toast
                          : fleetTab === 'combined'
                          ? 'Tap a miner card for details & controls'
                          : `Web UI: http://${espIp}/`}
                      </span>
                      {fleetTab === 'combined' && (
                        <span className="text-slate-200 shrink-0 tabular-nums">{versionTag}</span>
                      )}
                    </div>

                    {/* Primary Touchscreen Action: shown on individual Miner 1 & Miner 2 tabs only */}
                    {fleetTab !== 'combined' && (
                      <div className="shrink-0">
                        <button
                          type="button"
                          onClick={openRestartFlow}
                          disabled={anyRebooting}
                          className="w-full h-[48px] rounded-lg bg-red-600 border border-red-500 text-white text-xs font-semibold flex items-center justify-center gap-2 hover:bg-red-500 active:scale-[0.98] transition disabled:opacity-60 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCw className={`w-4 h-4 ${anyRebooting ? 'animate-spin' : ''}`} />
                          {anyRebooting
                            ? 'Restarting...'
                            : fleetTab === 'nerdqaxe'
                            ? `Restart ${config.nerdqaxeLabel || 'Miner 2'}`
                            : `Restart ${config.deviceLabel || 'Miner 1'}`}
                        </button>
                      </div>
                    )}
                  </div>

                {/* Confirm Restart Modal Overlay (supports Dual-Miner Target Picker) */}
                {screen === 'confirm_restart' && (
                  <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-5">
                    <div className="w-full rounded-xl bg-[#12161F] border border-red-500/80 p-4 shadow-2xl">
                      <h3 className="text-sm font-semibold text-slate-100">
                        Confirm Hardware Restart
                      </h3>

                      {config.enableNerdqaxe && (
                        <div className="grid grid-cols-2 gap-2 mt-3">
                          <button
                            type="button"
                            onClick={() => setRestartTarget('bitaxe')}
                            className={`h-9 rounded-lg text-xs font-mono font-semibold border transition cursor-pointer ${
                              restartTarget === 'bitaxe'
                                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                : 'bg-[#0B0E14] border-[#252E3E] text-slate-400'
                            }`}
                          >
                            {config.deviceLabel || 'Miner 1'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRestartTarget('nerdqaxe')}
                            className={`h-9 rounded-lg text-xs font-mono font-semibold border transition cursor-pointer ${
                              restartTarget === 'nerdqaxe'
                                ? 'bg-blue-500/20 border-blue-500 text-blue-300'
                                : 'bg-[#0B0E14] border-[#252E3E] text-slate-400'
                            }`}
                          >
                            {config.nerdqaxeLabel || 'Miner 2'}
                          </button>
                        </div>
                      )}

                      <p className="text-[11px] text-slate-400 mt-3">
                        Sends an HTTP POST reboot command to:
                      </p>
                      <div className="mt-1.5 px-3 py-2 rounded bg-[#0B0E14] border border-[#252E3E] font-mono text-[11px] text-amber-400 break-all">
                        POST http://{restartTarget === 'nerdqaxe' ? nerdqaxeHost : bitaxeHost}
                        /api/system/restart
                      </div>

                      <div className="grid grid-cols-2 gap-3 mt-4">
                        <button
                          type="button"
                          onClick={() => setScreen('dashboard')}
                          className="h-[42px] rounded-lg bg-[#1A202C] border border-[#2C3649] text-slate-200 text-xs font-semibold hover:bg-[#232B3A] transition cursor-pointer whitespace-nowrap"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void executeRestart(restartTarget)}
                          className="h-[42px] rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-500 transition cursor-pointer whitespace-nowrap"
                        >
                          Confirm Restart
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Physical Bottom Hardware Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#222B3B]">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#232B3A]">
            <button
              type="button"
              onClick={() => {
                setDataSource('simulated');
                setLiveNotice(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                dataSource === 'simulated'
                  ? 'bg-[#1E2534] text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Simulated Preview
            </button>
            <button
              type="button"
              onClick={() => {
                setDataSource('live');
                void pollAllMiners();
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                dataSource === 'live'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              Test Live LAN
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {onRotate && (
              <>
                <button
                  type="button"
                  title="Rotate 90° Anti-Clockwise"
                  onClick={() =>
                    onRotate(
                      normalizeRotationDeg(rotationDeg === 45 ? 0 : (rotationDeg + 270) % 360)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-[#1A202C] border border-[#2A3346] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#232B3B] transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                  90° CCW
                </button>
                <button
                  type="button"
                  title="Rotate 90° Clockwise"
                  onClick={() =>
                    onRotate(
                      normalizeRotationDeg(rotationDeg === 45 ? 90 : (rotationDeg + 90) % 360)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-[#1A202C] border border-[#2A3346] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#232B3B] transition flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RotateCw className="w-3.5 h-3.5 text-amber-400" />
                  90° CW
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleHardwareReset}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2A3346] text-xs font-medium text-slate-300 hover:text-white hover:bg-[#232B3B] transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Power className="w-3.5 h-3.5" />
              RST
            </button>
          </div>
        </div>

        {liveNotice && (
          <div className="mt-3 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
            {liveNotice}
          </div>
        )}
      </div>
    </div>
  );
};
