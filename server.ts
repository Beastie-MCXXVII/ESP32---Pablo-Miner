import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  BackendStatsResponse,
  CombinedFleetStats,
  TelemetryDeviceInfo,
  TelemetryHistoryPoint,
  TelemetryMinerSnapshot,
} from './src/types/firmware';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_HISTORY_POINTS = 180;
const MAX_WIFI_NETWORKS = 20;

// --- Ingest Token Security (Server-Side Only) ---
interface ClaimedTokenRecord {
  saltHex: string;
  hashHex: string;
}

let claimedToken: ClaimedTokenRecord | null = null;

function getEnvToken(): string {
  return (process.env.TELEMETRY_INGEST_TOKEN || '').trim();
}

function hashTokenScrypt(token: string, saltHex: string): string {
  return crypto.scryptSync(token, saltHex, 32).toString('hex');
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractRequestToken(req: Request): string {
  const headerToken = req.header('x-ingest-token');
  if (typeof headerToken === 'string' && headerToken.trim().length > 0) {
    return headerToken.trim();
  }
  const auth = req.header('authorization');
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

function verifyIngestToken(candidate: string): boolean {
  if (!candidate || candidate.length < 8 || candidate.length > 256) {
    return false;
  }
  const envToken = getEnvToken();
  if (envToken.length > 0) {
    return timingSafeStringEqual(candidate, envToken);
  }
  if (claimedToken) {
    const derived = hashTokenScrypt(candidate, claimedToken.saltHex);
    return timingSafeStringEqual(derived, claimedToken.hashHex);
  }
  return false;
}

// --- Strict Telemetry Input Sanitization ---
function sanitizeText(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function sanitizeNumber(
  value: unknown,
  min: number,
  max: number,
  fallback = 0
): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeBool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeMinerSnapshot(raw: Record<string, unknown>): TelemetryMinerSnapshot {
  return {
    online: sanitizeBool(raw.online, false),
    hashRate: sanitizeNumber(raw.hashRate, 0, 200_000, 0),
    asicTemp: sanitizeNumber(raw.asicTemp, -20, 150, 0),
    vrTemp: sanitizeNumber(raw.vrTemp, -20, 150, 0),
    powerWatts: sanitizeNumber(raw.powerWatts, 0, 5000, 0),
    coreVoltageMv: Math.round(sanitizeNumber(raw.coreVoltageMv, 0, 5000, 0)),
    frequencyMhz: Math.round(sanitizeNumber(raw.frequencyMhz, 0, 5000, 0)),
    fanPercent: Math.round(sanitizeNumber(raw.fanPercent, 0, 100, 0)),
    fanRpm: Math.round(sanitizeNumber(raw.fanRpm, 0, 30_000, 0)),
    sharesAccepted: Math.round(sanitizeNumber(raw.sharesAccepted, 0, 1_000_000_000, 0)),
    sharesRejected: Math.round(sanitizeNumber(raw.sharesRejected, 0, 1_000_000_000, 0)),
    uptimeSeconds: Math.round(sanitizeNumber(raw.uptimeSeconds, 0, 1_000_000_000, 0)),
    bestDiff: sanitizeText(raw.bestDiff, 32, '--'),
    bestSessionDiff: sanitizeText(raw.bestSessionDiff, 32, '--'),
    poolDifficulty: sanitizeText(raw.poolDifficulty, 32, '--'),
    stratumUrl: sanitizeText(raw.stratumUrl, 128, '--'),
    firmwareVersion: sanitizeText(raw.firmwareVersion, 48, '--'),
    lastError: sanitizeText(raw.lastError, 64, ''),
  };
}

function computeCombinedStats(
  bitaxe: TelemetryMinerSnapshot,
  nerdqaxe: TelemetryMinerSnapshot | null
): CombinedFleetStats {
  const activeMiners: TelemetryMinerSnapshot[] = [bitaxe];
  if (nerdqaxe) activeMiners.push(nerdqaxe);

  let onlineCount = 0;
  let totalHashRate = 0;
  let totalPowerWatts = 0;
  let maxAsicTemp = 0;
  let maxVrTemp = 0;
  let totalSharesAccepted = 0;
  let totalSharesRejected = 0;

  for (const m of activeMiners) {
    if (m.online) {
      onlineCount += 1;
      totalHashRate += m.hashRate;
      totalPowerWatts += m.powerWatts;
      if (m.asicTemp > maxAsicTemp) maxAsicTemp = m.asicTemp;
      if (m.vrTemp > maxVrTemp) maxVrTemp = m.vrTemp;
    }
    totalSharesAccepted += m.sharesAccepted;
    totalSharesRejected += m.sharesRejected;
  }

  const combinedEfficiency =
    totalHashRate > 1 ? Number((totalPowerWatts / (totalHashRate / 1000)).toFixed(2)) : 0;

  return {
    onlineCount,
    totalDevices: activeMiners.length,
    totalHashRate: Number(totalHashRate.toFixed(2)),
    totalPowerWatts: Number(totalPowerWatts.toFixed(2)),
    combinedEfficiency,
    maxAsicTemp: Number(maxAsicTemp.toFixed(1)),
    maxVrTemp: Number(maxVrTemp.toFixed(1)),
    totalSharesAccepted,
    totalSharesRejected,
  };
}

// --- In-Memory Bounded Telemetry Store ---
const telemetryState: BackendStatsResponse = {
  hasData: false,
  lastUpdatedAt: null,
  totalSamples: 0,
  device: null,
  miner: null,
  nerdqaxe: null,
  combined: null,
  history: [],
  wifiNetworks: [],
};

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '48kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // --- Auth Status & First-Run Token Claim ---
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const configuredViaEnv = getEnvToken().length > 0;
    const claimed = claimedToken !== null;
    res.json({
      configuredViaEnv,
      claimed,
      ready: configuredViaEnv || claimed,
    });
  });

  app.post('/api/auth/claim', (req: Request, res: Response) => {
    if (getEnvToken().length > 0) {
      res.status(409).json({
        error: 'Ingest token is managed via TELEMETRY_INGEST_TOKEN environment secret.',
      });
      return;
    }
    if (claimedToken !== null) {
      res.status(409).json({
        error: 'Ingest token has already been claimed on this server instance.',
      });
      return;
    }

    const token = sanitizeText(req.body?.token, 128, '');
    if (token.length < 12) {
      res.status(400).json({
        error: 'Please choose an ingest token of at least 12 characters.',
      });
      return;
    }

    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashTokenScrypt(token, saltHex);
    claimedToken = { saltHex, hashHex };

    res.status(201).json({
      ok: true,
      claimed: true,
      ready: true,
    });
  });

  // --- Health & Read-Only Live Stats ---
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      hasData: telemetryState.hasData,
      totalSamples: telemetryState.totalSamples,
      lastUpdatedAt: telemetryState.lastUpdatedAt,
      tokenReady: getEnvToken().length > 0 || claimedToken !== null,
    });
  });

  app.get('/api/stats', (_req: Request, res: Response) => {
    res.json(telemetryState);
  });

  // --- Authenticated ESP32 Dual-Miner Telemetry Ingest ---
  app.post('/api/telemetry/ingest', (req: Request, res: Response) => {
    const token = extractRequestToken(req);
    if (!verifyIngestToken(token)) {
      res.status(401).json({
        error: 'Unauthorized. Provide a valid X-Ingest-Token or Authorization Bearer token.',
      });
      return;
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || !body.miner || !body.device) {
      res.status(400).json({ error: 'Invalid telemetry payload. Expected device and miner objects.' });
      return;
    }

    const rawDevice = body.device as Record<string, unknown>;
    const rawMiner = body.miner as Record<string, unknown>;
    const rawNerdqaxe =
      body.nerdqaxe && typeof body.nerdqaxe === 'object'
        ? (body.nerdqaxe as Record<string, unknown>)
        : null;

    const device: TelemetryDeviceInfo = {
      firmwareVersion: sanitizeText(rawDevice.firmwareVersion, 32, 'unknown'),
      deviceLabel: sanitizeText(rawDevice.deviceLabel, 64, 'Miner 1'),
      nerdqaxeLabel: sanitizeText(rawDevice.nerdqaxeLabel, 64, 'Miner 2'),
      espIp: sanitizeText(rawDevice.espIp, 45, '--'),
      wifiSsid: sanitizeText(rawDevice.wifiSsid, 64, '--'),
      wifiRssi: Math.round(sanitizeNumber(rawDevice.wifiRssi, -120, 0, -60)),
      freeHeap: Math.round(sanitizeNumber(rawDevice.freeHeap, 0, 10_000_000, 0)),
      freePsram: Math.round(sanitizeNumber(rawDevice.freePsram, 0, 64_000_000, 0)),
      bitaxeHost: sanitizeText(rawDevice.bitaxeHost, 64, ''),
      nerdqaxeUrl: sanitizeText(rawDevice.nerdqaxeUrl, 128, ''),
      webServerPort: Math.round(sanitizeNumber(rawDevice.webServerPort, 1, 65535, 80)),
    };

    const miner = sanitizeMinerSnapshot(rawMiner);
    const nerdqaxe = rawNerdqaxe ? sanitizeMinerSnapshot(rawNerdqaxe) : null;
    const combined = computeCombinedStats(miner, nerdqaxe);

    const nowIso = new Date().toISOString();
    const point: TelemetryHistoryPoint = {
      timestamp: nowIso,
      hashRate: combined.totalHashRate,
      bitaxeHashRate: miner.online ? Number(miner.hashRate.toFixed(2)) : 0,
      nerdqaxeHashRate: nerdqaxe?.online ? Number(nerdqaxe.hashRate.toFixed(2)) : 0,
      asicTemp: combined.maxAsicTemp,
      vrTemp: combined.maxVrTemp,
      powerWatts: combined.totalPowerWatts,
      efficiency: combined.combinedEfficiency,
      online: combined.onlineCount > 0,
    };

    telemetryState.hasData = true;
    telemetryState.lastUpdatedAt = nowIso;
    telemetryState.totalSamples += 1;
    telemetryState.device = device;
    telemetryState.miner = miner;
    telemetryState.nerdqaxe = nerdqaxe;
    telemetryState.combined = combined;
    telemetryState.history.push(point);
    if (telemetryState.history.length > MAX_HISTORY_POINTS) {
      telemetryState.history.splice(0, telemetryState.history.length - MAX_HISTORY_POINTS);
    }

    if (Array.isArray(body.wifiNetworks)) {
      const rawNetworks: unknown[] = body.wifiNetworks;
      telemetryState.wifiNetworks = rawNetworks
        .slice(0, MAX_WIFI_NETWORKS)
        .filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object')
        .map((item: Record<string, unknown>) => ({
          ssid: sanitizeText(item.ssid, 48, '(hidden)'),
          rssi: Math.round(sanitizeNumber(item.rssi, -120, 0, -90)),
          channel: Math.round(sanitizeNumber(item.channel, 1, 165, 1)),
          encrypted: sanitizeBool(item.encrypted, true),
          isTarget: sanitizeBool(item.isTarget, false),
        }));
    }

    res.status(200).json({
      ok: true,
      receivedAt: nowIso,
      historyCount: telemetryState.history.length,
    });
  });

  // --- Authenticated Clear History ---
  app.post('/api/stats/clear', (req: Request, res: Response) => {
    const token = extractRequestToken(req);
    if (!verifyIngestToken(token)) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }

    telemetryState.hasData = false;
    telemetryState.lastUpdatedAt = null;
    telemetryState.totalSamples = 0;
    telemetryState.device = null;
    telemetryState.miner = null;
    telemetryState.nerdqaxe = null;
    telemetryState.combined = null;
    telemetryState.history = [];
    telemetryState.wifiNetworks = [];

    res.json({ ok: true });
  });

  // --- Frontend Serving (Vite Dev Middleware or Production Static Dist) ---
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SERVER] Miner Telemetry Backend listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[SERVER] Fatal startup error:', err);
  process.exit(1);
});
