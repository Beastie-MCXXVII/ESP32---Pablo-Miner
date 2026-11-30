import React, { useMemo, useState } from 'react';
import { Copy, Check, Download, FileCode2, FileText, Terminal } from 'lucide-react';
import type { FirmwareConfig, ReleaseRecord } from '../types/firmware';
import { generateFirmwareFiles, normalizeVersion } from '../lib/firmwareGenerator';

interface FirmwareCodeViewerProps {
  config: FirmwareConfig;
  releaseHistory: ReleaseRecord[];
  onDownloadZip: () => void;
  downloading: boolean;
}

export const FirmwareCodeViewer: React.FC<FirmwareCodeViewerProps> = ({
  config,
  releaseHistory,
  onDownloadZip,
  downloading,
}) => {
  const files = useMemo(
    () => generateFirmwareFiles(config, releaseHistory),
    [config, releaseHistory]
  );
  const [selectedPath, setSelectedPath] = useState<string>(files[0].path);
  const [copied, setCopied] = useState(false);
  const versionTag = `v${normalizeVersion(config.firmwareVersion)}`;

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];
  const lines = useMemo(() => activeFile.content.split('\n'), [activeFile.content]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const iconForLang = (lang: string) => {
    if (lang === 'bash' || lang === 'batch') return <Terminal className="w-4 h-4 text-slate-400 shrink-0" />;
    if (lang === 'markdown' || lang === 'text') return <FileText className="w-4 h-4 text-slate-400 shrink-0" />;
    return <FileCode2 className="w-4 h-4 text-amber-400/90 shrink-0" />;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start">
      {/* Left File Explorer */}
      <aside className="rounded-xl bg-[#12161F] border border-[#232B3A] overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#1E2636] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Project Files</h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">{files.length} files</span>
        </div>

        <nav className="p-2 space-y-1" aria-label="Firmware source files">
          {files.map((file) => {
            const active = file.path === activeFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full px-3 py-2.5 rounded-lg text-left transition flex items-start gap-2.5 cursor-pointer ${
                  active
                    ? 'bg-[#1B2231] text-slate-100 border border-[#2D384D]'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-[#171C28] border border-transparent'
                }`}
              >
                <span className="mt-0.5">{iconForLang(file.language)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-mono font-medium truncate">
                    {file.path}
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate mt-0.5">
                    {file.description}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#1E2636]">
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={downloading}
            className="w-full py-2.5 px-3 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Building Bundle...' : `Download ${versionTag} (.zip)`}
          </button>
        </div>
      </aside>

      {/* Right Code Viewport */}
      <div className="rounded-xl bg-[#12161F] border border-[#232B3A] overflow-hidden min-w-0">
        <div className="px-5 py-3.5 border-b border-[#1E2636] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-mono font-semibold text-slate-100 truncate">
              {activeFile.path}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              {activeFile.description} · {lines.length} lines
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy File
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadSingle}
              className="px-3 py-1.5 rounded-lg bg-[#1A202C] border border-[#2B3548] text-xs font-medium text-slate-200 hover:bg-[#232B3B] transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Save {activeFile.name}
            </button>
          </div>
        </div>

        <div className="overflow-auto max-h-[680px] bg-[#0B0E14]">
          <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.6]">
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="hover:bg-[#131823]">
                  <td className="w-12 select-none text-right pr-4 pl-3 text-slate-600 border-r border-[#1A2130] tabular-nums align-top">
                    {idx + 1}
                  </td>
                  <td className="pl-4 pr-6 text-slate-200 whitespace-pre">
                    {line || ' '}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
