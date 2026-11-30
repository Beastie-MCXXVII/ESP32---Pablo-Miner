import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, Copy, Check, Download, Wifi, Smartphone } from 'lucide-react';

type WifiAuthType = 'WPA' | 'WEP' | 'nopass';
type QrMode = 'target' | 'setup-ap';

interface WifiQrProvisionerProps {
  ssid: string;
  password: string;
  showPassword: boolean;
  setupApSsid?: string;
}

/**
 * Escapes special characters (\ ; , : ") per the standard ZXing / iOS / Android Wi-Fi QR URI spec.
 */
function escapeWifiQrField(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

function buildWifiQrPayload(
  ssid: string,
  password: string,
  authType: WifiAuthType,
  hidden: boolean
): string {
  const escSsid = escapeWifiQrField(ssid);
  const effectiveAuth: WifiAuthType =
    authType === 'nopass' || password.length === 0 ? 'nopass' : authType;
  const passSegment =
    effectiveAuth === 'nopass' ? '' : `P:${escapeWifiQrField(password)};`;
  const hiddenSegment = hidden ? 'H:true;' : '';
  return `WIFI:T:${effectiveAuth};S:${escSsid};${passSegment}${hiddenSegment};`;
}

export const WifiQrProvisioner: React.FC<WifiQrProvisionerProps> = ({
  ssid,
  password,
  showPassword,
  setupApSsid = 'MinerDash-Setup',
}) => {
  const [mode, setMode] = useState<QrMode>('target');
  const [authType, setAuthType] = useState<WifiAuthType>('WPA');
  const [hidden, setHidden] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const trimmedSsid = ssid.trim();
  const activeSsid = mode === 'setup-ap' ? setupApSsid : trimmedSsid;
  const activePassword = mode === 'setup-ap' ? '' : password;
  const activeAuth: WifiAuthType =
    mode === 'setup-ap'
      ? 'nopass'
      : authType === 'nopass' || activePassword.length === 0
        ? 'nopass'
        : authType;
  const activeHidden = mode === 'setup-ap' ? false : hidden;

  const payload = useMemo(() => {
    if (!activeSsid) return '';
    return buildWifiQrPayload(activeSsid, activePassword, activeAuth, activeHidden);
  }, [activeSsid, activePassword, activeAuth, activeHidden]);

  const maskedPayload = useMemo(() => {
    if (!activeSsid) return '';
    const displayPass =
      activeAuth === 'nopass'
        ? ''
        : showPassword
          ? activePassword
          : '•'.repeat(Math.min(Math.max(activePassword.length, 6), 14));
    const passSegment = activeAuth === 'nopass' ? '' : `P:${displayPass};`;
    const hiddenSegment = activeHidden ? 'H:true;' : '';
    return `WIFI:T:${activeAuth};S:${activeSsid};${passSegment}${hiddenSegment};`;
  }, [activeSsid, activePassword, activeAuth, activeHidden, showPassword]);

  useEffect(() => {
    let cancelled = false;
    if (!payload) {
      setQrDataUrl('');
      setQrError(null);
      return;
    }

    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0B0E14',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setQrError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrDataUrl('');
          setQrError(err instanceof Error ? err.message : 'QR generation failed');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [payload]);

  const handleCopyPayload = async () => {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted inside some iframes; fail silently
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl || !activeSsid) return;
    const safeName = activeSsid.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'wifi';
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `esp32-wifi-qr-${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="mt-5 pt-5 border-t border-[#1E2636]">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2">
          <QrCode className="w-4 h-4 text-amber-400 shrink-0" />
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Mobile Wi-Fi Provisioning QR Code
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Scan with iOS or Android camera to join Wi-Fi or link straight to the ESP32 Setup Hotspot.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0E14] border border-[#232B3A]">
          <button
            type="button"
            onClick={() => setMode('target')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              mode === 'target'
                ? 'bg-[#1E2534] text-amber-400 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wifi className="w-3 h-3" />
            Target Wi-Fi
          </button>
          <button
            type="button"
            onClick={() => setMode('setup-ap')}
            className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
              mode === 'setup-ap'
                ? 'bg-[#1E2534] text-amber-400 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Smartphone className="w-3 h-3" />
            ESP32 Setup AP
          </button>
        </div>
      </div>

      <div className="rounded-lg bg-[#0B0E14] border border-[#222B3B] p-4 flex flex-col sm:flex-row items-center sm:items-start gap-5">
        {/* Scannable QR Code Plate */}
        <div className="shrink-0">
          {qrDataUrl ? (
            <div className="p-2 bg-white rounded-lg border border-slate-200 shadow-sm">
              <img
                src={qrDataUrl}
                alt={`Wi-Fi QR code for ${activeSsid}`}
                width={156}
                height={156}
                className="block w-[156px] h-[156px]"
              />
            </div>
          ) : (
            <div className="w-[172px] h-[172px] rounded-lg border border-dashed border-[#2B3548] bg-[#10141C] flex flex-col items-center justify-center text-center p-4">
              <QrCode className="w-8 h-8 text-slate-600 mb-2" />
              <span className="text-[11px] text-slate-400 leading-snug">
                {qrError || 'Enter a Wi-Fi SSID above to generate a scannable QR code'}
              </span>
            </div>
          )}
        </div>

        {/* Encoding Options & Actions */}
        <div className="flex-1 min-w-0 w-full flex flex-col justify-between gap-3.5">
          {mode === 'target' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="qr-security-type"
                  className="block text-[11px] font-medium text-slate-400 mb-1"
                >
                  Security Type
                </label>
                <select
                  id="qr-security-type"
                  value={authType}
                  onChange={(e) => setAuthType(e.target.value as WifiAuthType)}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#12161F] border border-[#252E3E] text-xs font-mono text-slate-200 focus:outline-none focus:border-amber-500 transition"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP (Legacy)</option>
                  <option value="nopass">Open (No Password)</option>
                </select>
              </div>

              <div className="flex items-end pb-1.5">
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hidden}
                    onChange={(e) => setHidden(e.target.checked)}
                    className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                  />
                  Hidden SSID
                </label>
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-300 leading-relaxed">
              Scan this code on your phone to immediately join the ESP32&apos;s{' '}
              <code className="text-amber-300 font-mono">{setupApSsid}</code> hotspot (open, no
              password), then browse to{' '}
              <code className="text-slate-200 font-mono">http://192.168.4.1/setup</code> to finish
              provisioning.
            </div>
          )}

          {/* Encoded URI Preview */}
          <div className="rounded-md bg-[#12161F] border border-[#1E2636] px-3 py-2">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Encoded Wi-Fi URI
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                {activeSsid
                  ? activeAuth === 'nopass'
                    ? 'OPEN'
                    : activeAuth
                  : 'WAITING FOR SSID'}
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-300 break-all select-all">
              {maskedPayload || 'WIFI:T:WPA;S:<enter-ssid>;P:<password>;;'}
            </div>
          </div>

          {mode === 'target' && trimmedSsid && authType !== 'nopass' && password.length === 0 && (
            <p className="text-[11px] text-amber-400/90">
              Password is blank — QR code is encoded as an open network until a password is entered.
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPayload}
              disabled={!payload}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied URI
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Wi-Fi URI
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!qrDataUrl}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-amber-500/40 text-xs font-medium text-amber-300 hover:bg-amber-500/15 transition flex items-center gap-1.5 disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
