export type AppTab = 'stats' | 'simulator' | 'code' | 'flasher' | 'pinout';

export type DisplayRotationDeg = 0 | 45 | 90 | 180 | 270;

export interface FirmwareConfig {
  firmwareVersion: string;
  releaseNotes: string;
  wifiSsid: string;
  wifiPassword: string;
  bitaxeHost: string;
  enableNerdqaxe: boolean;
  nerdqaxeUrl: string;
  nerdqaxeLabel: string;
  pollIntervalSec: number;
  brightness: number; // 10 - 100
  rotation: DisplayRotationDeg;
  requireRestartConfirm: boolean;
  deviceLabel: string;
  enableWebServer: boolean;
  telemetryBackendUrl: string;
  telemetryIngestToken: string;
  telemetryPushIntervalSec: number;
}

export interface ReleaseRecord {
  id: string;
  version: string;
  filename: string;
  downloadedAt: string;
  notes: string;
  configSnapshot: FirmwareConfig;
}

export interface BitaxeSystemInfo {
  hashRate: number; // GH/s
  temp: number; // ASIC Celsius
  vrTemp: number; // VRM Celsius
  power: number; // Watts
  voltage: number; // Board input mV
  coreVoltage: number; // Configured mV
  coreVoltageActual: number; // Measured mV
  frequency: number; // MHz
  fanrpm: number;
  fanspeed: number; // %
  bestDiff: string;
  bestSessionDiff: string;
  poolDifficulty: string;
  sharesAccepted: number;
  sharesRejected: number;
  uptimeSeconds: number;
  hostname: string;
  ASICModel: string;
  version: string;
  stratumURL: string;
  wifiStatus: string;
}

export interface ScannedNetwork {
  ssid: string;
  rssi: number;
  channel: number;
  encryption: 'WPA2' | 'WPA3' | 'WPA/WPA2' | 'OPEN';
  bssid: string;
  connected?: boolean;
}

export interface TelemetryDeviceInfo {
  firmwareVersion: string;
  deviceLabel: string;
  nerdqaxeLabel: string;
  espIp: string;
  wifiSsid: string;
  wifiRssi: number;
  freeHeap: number;
  freePsram: number;
  bitaxeHost: string;
  nerdqaxeUrl: string;
  webServerPort: number;
}

export interface TelemetryMinerSnapshot {
  online: boolean;
  hashRate: number;
  asicTemp: number;
  vrTemp: number;
  powerWatts: number;
  coreVoltageMv: number;
  frequencyMhz?: number;
  fanPercent: number;
  fanRpm: number;
  sharesAccepted: number;
  sharesRejected: number;
  uptimeSeconds: number;
  bestDiff: string;
  bestSessionDiff: string;
  poolDifficulty?: string;
  stratumUrl?: string;
  firmwareVersion?: string;
  lastError: string;
}

export interface CombinedFleetStats {
  onlineCount: number;
  totalDevices: number;
  totalHashRate: number; // GH/s
  totalPowerWatts: number; // W
  combinedEfficiency: number; // J/TH
  maxAsicTemp: number; // C
  maxVrTemp: number; // C
  totalSharesAccepted: number;
  totalSharesRejected: number;
}

export interface TelemetryHistoryPoint {
  timestamp: string;
  hashRate: number; // Combined GH/s
  bitaxeHashRate: number;
  nerdqaxeHashRate: number;
  asicTemp: number; // Peak ASIC temp C
  vrTemp: number; // Peak VRM temp C
  powerWatts: number; // Combined Watts
  efficiency: number; // Combined J/TH
  online: boolean;
}

export interface TelemetryIngestPayload {
  device: TelemetryDeviceInfo;
  miner: TelemetryMinerSnapshot;
  nerdqaxe?: TelemetryMinerSnapshot;
  wifiNetworks?: Array<{
    ssid: string;
    rssi: number;
    channel: number;
    encrypted: boolean;
    isTarget: boolean;
  }>;
}

export interface BackendStatsResponse {
  hasData: boolean;
  lastUpdatedAt: string | null;
  totalSamples: number;
  device: TelemetryDeviceInfo | null;
  miner: TelemetryMinerSnapshot | null;
  nerdqaxe: TelemetryMinerSnapshot | null;
  combined: CombinedFleetStats | null;
  history: TelemetryHistoryPoint[];
  wifiNetworks: Array<{
    ssid: string;
    rssi: number;
    channel: number;
    encrypted: boolean;
    isTarget: boolean;
  }>;
}

export interface AuthStatusResponse {
  configuredViaEnv: boolean;
  claimed: boolean;
  ready: boolean;
}

export interface FirmwareFile {
  path: string;
  name: string;
  language: 'cpp' | 'ini' | 'bash' | 'batch' | 'markdown' | 'text';
  description: string;
  content: string;
}

export interface SerialLogEntry {
  id: string;
  timestamp: string;
  direction: 'rx' | 'tx' | 'sys' | 'err';
  text: string;
}
