import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bug,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  Play,
  RefreshCw,
  Scale,
  Shield,
  Tag,
  Terminal,
  Trash2,
} from 'lucide-react';
import {
  LegalRoute,
  STATOR_ISSUES_URL,
  STATOR_LICENSE_URL,
  STATOR_RELEASES_URL,
  STATOR_REPO_URL,
  STATOR_SECURITY_URL,
  STATOR_THIRD_PARTY_NOTICES_URL,
  STATOR_VERSION,
  resolvePublicAsset,
} from '../lib/links.ts';
import { BrowserCapabilitiesReport, probeBrowserCapabilities } from '../utils/capabilities.ts';
import { DesktopDiagnostics, getDesktopDiagnostics, isDesktopRuntime } from '../lib/runtimeAdapter.ts';
import { EngineLogEntry, EngineLogLevel, EngineLogSource, ffmpegManager, WasmStatus } from '../utils/ffmpegManager.ts';
import { getWasmCodecCacheStatus, WasmCodecCacheStatus } from '../utils/wasmImageCodecs.ts';
import { formatFileSize } from '../types/queue.ts';
import { playUiSound } from '../lib/uiSound.ts';
import { AccordionPanel, Button, MorphIcon, SegmentedControl } from './ui/Primitives.tsx';

export interface GuideWorkspaceViewProps {
  onBackToConverter: () => void;
  onNavigateLegal?: (route: Exclude<LegalRoute, 'none'>) => void;
  onToast?: (msg: string) => void;
}

const ARCHITECTURE_PILLARS = [
  {
    num: '01',
    title: 'Zero Network Egress',
    spec: 'Local WASM + OffscreenCanvas',
    body: 'Every image, video frame, and audio stream is decoded and encoded inside your browser tab via self-hosted WebAssembly and OffscreenCanvas workers. Inspect the browser Network tab during any job to verify zero payload bytes leave your device.',
  },
  {
    num: '02',
    title: 'WebCodecs + Multi-Threaded FFmpeg',
    spec: 'Browser Codecs + COOP/COEP Fallback',
    body: 'Stator uses browser WebCodecs when compatible with the target format, audio codec (such as AAC for MP4/MOV), and filter chain, and transparently falls back to multi-threaded @ffmpeg/core-mt (or single-threaded @ffmpeg/core) when complex filters or broader codec compatibility are needed.',
  },
  {
    num: '03',
    title: 'MEMFS Safety & Lazy WASM Codec Cache',
    spec: '500 MB Warn · 1.8 GB Ceiling',
    body: 'Because 32-bit WebAssembly virtual memory (MEMFS) has a 2 GB ceiling, Stator warns above 500 MB, rejects files over 1.8 GB, unlinks buffers immediately after each job, and lazy-caches optional image WASM codecs on first use.',
  },
  {
    num: '04',
    title: 'MIT Open Source & Un-Gated Codecs',
    spec: 'Zero Paywalls · Zero Telemetry',
    body: 'All features, including 4K/2K scaling, Quality Lab SSIM/PSNR comparison, -16 LUFS EBU R128 loudness normalization, EXIF inspection, Images-to-PDF, and GIF Studio, are unlocked without paywalls or telemetry.',
  },
] as const;

function formatLogTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export const GuideWorkspaceView: React.FC<GuideWorkspaceViewProps> = ({
  onBackToConverter,
  onNavigateLegal,
  onToast,
}) => {
  const [caps, setCaps] = useState<BrowserCapabilitiesReport | null>(null);
  const [desktopDiag, setDesktopDiag] = useState<DesktopDiagnostics | null>(null);
  const [codecCache, setCodecCache] = useState<WasmCodecCacheStatus[]>([]);
  const [probing, setProbing] = useState(false);
  const [wasmStatus, setWasmStatus] = useState<WasmStatus>(() => ffmpegManager.getStatus());
  const [wasmProgress, setWasmProgress] = useState<string | null>(() =>
    ffmpegManager.getLoadProgressText()
  );
  const [logs, setLogs] = useState<EngineLogEntry[]>(() => ffmpegManager.getLogEntries());
  const [levelFilter, setLevelFilter] = useState<'all' | EngineLogLevel>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | EngineLogSource>('all');
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [consoleExpanded, setConsoleExpanded] = useState(true);

  const runProbe = async () => {
    setProbing(true);
    try {
      const [report, codecs, dDiag] = await Promise.all([
        probeBrowserCapabilities(),
        getWasmCodecCacheStatus(),
        isDesktopRuntime() ? getDesktopDiagnostics(true) : Promise.resolve(null),
      ]);
      setCaps(report);
      setCodecCache(codecs);
      setDesktopDiag(dDiag);
    } finally {
      setProbing(false);
    }
  };

  useEffect(() => {
    void runProbe();
    const unsubStatus = ffmpegManager.subscribe(setWasmStatus);
    const unsubProg = ffmpegManager.subscribeLoadProgress(setWasmProgress);
    const unsubLogs = ffmpegManager.subscribeLogs(setLogs);
    return () => {
      unsubStatus();
      unsubProg();
      unsubLogs();
    };
  }, []);

  const filteredLogs = useMemo(() => {
    return logs.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (sourceFilter !== 'all' && entry.source !== sourceFilter) return false;
      return true;
    });
  }, [logs, levelFilter, sourceFilter]);

  const handleWarmupCore = async () => {
    try {
      ffmpegManager.pushEngineLog('system', 'info', 'Manual FFmpeg WASM warmup triggered from Engine Diagnostics.');
      await ffmpegManager.load();
      ffmpegManager.pushEngineLog(
        'system',
        'info',
        `FFmpeg WASM ready (${ffmpegManager.getCoreVariant().toUpperCase()}, ${ffmpegManager.getAllocatedThreads()} thread${
          ffmpegManager.getAllocatedThreads() === 1 ? '' : 's'
        }).`
      );
      onToast?.('FFmpeg WASM core initialized and ready.');
    } catch (err: any) {
      ffmpegManager.pushEngineLog('system', 'error', err?.message || 'FFmpeg warmup failed.');
      onToast?.(err?.message || 'FFmpeg warmup failed');
    }
  };

  const handleCopyLogs = async () => {
    const text = filteredLogs
      .map((l) => `[${formatLogTime(l.ts)}] [${l.source.toUpperCase()}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text || 'No engine logs recorded yet.');
      setCopiedLogs(true);
      onToast?.('Copied engine logs to clipboard');
      window.setTimeout(() => setCopiedLogs(false), 1800);
    } catch {
      onToast?.('Unable to access clipboard in this context.');
    }
  };

  const capabilityRows = useMemo(() => {
    if (!caps) return [];
    const quotaText =
      typeof caps.storageUsageBytes === 'number' && typeof caps.storageQuotaBytes === 'number'
        ? `${formatFileSize(caps.storageUsageBytes)} / ${formatFileSize(caps.storageQuotaBytes)}`
        : 'Unavailable';
    return [
      {
        label: 'Cross-Origin Isolation (COOP/COEP)',
        value: caps.crossOriginIsolated
          ? 'Isolated (MT Ready)'
          : 'Standard Mode (WebCodecs + ST)',
        ok: true,
      },
      {
        label: 'SharedArrayBuffer Multithreading',
        value:
          caps.crossOriginIsolated && caps.sharedArrayBuffer
            ? `Enabled (${caps.hardwareConcurrency} cores)`
            : 'Single-thread FFmpeg + WebCodecs',
        ok: true,
      },
      {
        label: 'WebCodecs Video / Audio API',
        value:
          caps.webCodecsVideo && caps.webCodecsAudio
            ? 'Video + Audio'
            : caps.webCodecsVideo
            ? 'Video Only'
            : 'Unavailable',
        ok: caps.webCodecsVideo,
      },
      {
        label: 'OffscreenCanvas Worker Pool',
        value: caps.offscreenCanvas ? 'Available' : 'Main-Thread Canvas',
        ok: caps.offscreenCanvas,
      },
      {
        label: 'Native WebP / AVIF Canvas Encode',
        value: `${caps.webpEncode ? 'WebP ✓' : 'WebP ✗'} · ${caps.avifEncode ? 'AVIF ✓' : 'AVIF via WASM'}`,
        ok: caps.webpEncode,
      },
      {
        label: 'File System Access Directory Picker',
        value: caps.fileSystemAccess ? 'Supported' : 'ZIP Fallback',
        ok: caps.fileSystemAccess,
      },
      {
        label: 'FFmpeg WASM Core State',
        value:
          wasmStatus === 'active'
            ? `Active (${ffmpegManager.getCoreVariant().toUpperCase()} · ${ffmpegManager.getAllocatedThreads()}T)`
            : wasmProgress || wasmStatus.toUpperCase(),
        ok: wasmStatus === 'active' || wasmStatus === 'ready',
      },
      {
        label: 'Origin Local Storage Quota',
        value: quotaText,
        ok: true,
      },
    ];
  }, [caps, wasmStatus, wasmProgress]);

  const technicalFaqs: Array<{ q: string; a: React.ReactNode }> = [
    {
      q: 'Can I use Stator completely offline?',
      a: 'Yes. Stator is an installable Progressive Web App (PWA) that precaches its UI and self-hosted fonts locally via a Service Worker, and runtime-caches FFmpeg and image WebAssembly binaries after first use.',
    },
    {
      q: 'Why does AVIF or WebCodecs availability depend on my browser?',
      a: 'Native browser hardware encoders vary by OS and browser build. Stator probes actual capabilities at runtime, falls back automatically to self-hosted WASM codecs for AVIF/OxiPNG/HEIC and FFmpeg WASM for video/audio, and logs engine routing in the console above.',
    },
    {
      q: 'How does Ephemeral Privacy Mode work?',
      a: 'Toggling Ephemeral Mode in History or Settings clears stored IndexedDB entries and keeps active queues and converted outputs strictly inside volatile in-memory ObjectURLs for the current tab session.',
    },
    {
      q: 'How are third-party FFmpeg, HEIC, AVIF, and WebCodecs libraries licensed?',
      a: (
        <>
          Stator&apos;s own application code is licensed under the{' '}
          <a
            href={STATOR_LICENSE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--stator-fg)] underline underline-offset-4 hover:opacity-80"
          >
            MIT License
          </a>
          . Self-hosted WebAssembly binaries in <code className="font-mono text-xs">/wasm/</code>{' '}
          retain their respective open-source licenses:{' '}
          <code className="font-mono text-xs">@ffmpeg/core</code> /{' '}
          <code className="font-mono text-xs">@ffmpeg/core-mt</code> (GPL-2.0-or-later via{' '}
          <code className="font-mono text-xs">libx264</code> /{' '}
          <code className="font-mono text-xs">libx265</code>),{' '}
          <code className="font-mono text-xs">libheif-js</code> (LGPL-3.0),{' '}
          <code className="font-mono text-xs">mediabunny</code> (MPL-2.0),{' '}
          <code className="font-mono text-xs">@jsquash/avif</code> &amp;{' '}
          <code className="font-mono text-xs">@jsquash/oxipng</code> (Apache-2.0 / BSD-2-Clause /
          MIT), and OFL-1.1 fonts. See{' '}
          <a
            href={resolvePublicAsset('THIRD_PARTY_NOTICES.md')}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--stator-fg)] underline underline-offset-4 hover:opacity-80"
          >
            bundled THIRD_PARTY_NOTICES.md
          </a>{' '}
          (or{' '}
          <a
            href={STATOR_THIRD_PARTY_NOTICES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--stator-fg)] underline underline-offset-4 hover:opacity-80"
          >
            on GitHub
          </a>
          ) for complete attribution and source links.
        </>
      ),
    },
  ];

  const repoLinks = [
    { label: 'Source Code (AYYU945/Stator)', href: STATOR_REPO_URL, icon: Code2 },
    { label: `Releases (v${STATOR_VERSION})`, href: STATOR_RELEASES_URL, icon: Tag },
    { label: 'Report a Bug', href: STATOR_ISSUES_URL, icon: Bug },
    { label: 'MIT License', href: STATOR_LICENSE_URL, icon: Scale },
    { label: 'Third-Party Notices', href: STATOR_THIRD_PARTY_NOTICES_URL, icon: FileText },
    { label: 'Security Policy', href: STATOR_SECURITY_URL, icon: Shield },
  ];

  return (
    <section
      aria-label="Engine Diagnostics, Architecture & FAQ"
      className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-12"
    >
      {/* Header */}
      <div className="pb-6 border-b border-[var(--stator-border)] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[var(--stator-fg-subtle)] mb-2">
            <button
              type="button"
              onClick={onBackToConverter}
              className="inline-flex items-center gap-1 text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Workspace</span>
            </button>
            <span aria-hidden="true">/</span>
            <span>Help &amp; Engine Diagnostics</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)]">
            Engine Diagnostics &amp; Local Reference
          </h1>
          <p className="text-xs sm:text-sm text-[var(--stator-fg-muted)] mt-1 max-w-2xl">
            Live browser capability telemetry, FFmpeg &amp; WebCodecs runtime logs, and local
            processing architecture.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="primary"
            size="sm"
            onClick={() => void handleWarmupCore()}
            disabled={wasmStatus === 'loading'}
          >
            <Play className="w-3.5 h-3.5" />
            <span>{wasmStatus === 'active' ? 'FFmpeg Active' : wasmStatus === 'loading' ? 'Loading Core…' : 'Warm Up FFmpeg'}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void runProbe()}
            disabled={probing}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${probing ? 'animate-spin' : ''}`} />
            <span>Refresh Probe</span>
          </Button>
        </div>
      </div>

      {/* Live Engine Diagnostics Matrix & Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Hardware & Browser Capability Matrix */}
        <div className="lg:col-span-5 rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] overflow-hidden stator-surface-elevated">
          <div className="px-4 py-3 border-b border-[var(--stator-border)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[var(--stator-fg-muted)]" />
              <h2 className="text-sm font-semibold text-[var(--stator-fg)]">
                Runtime Capabilities
              </h2>
            </div>
            <span
              data-testid="diagnostics-version-badge"
              className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-subtle)]"
            >
              v{STATOR_VERSION} · Local Tab Probe
            </span>
          </div>

          {desktopDiag && (
            <div className="px-4 py-2.5 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)]/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="font-semibold text-[var(--stator-fg)]">
                Desktop Native Runtime (Tauri v2)
              </span>
              <span className="text-[var(--stator-fg-muted)]">
                {desktopDiag.platform}/{desktopDiag.arch} | {desktopDiag.cpuCores} cores | Native FFmpeg:{' '}
                <span className={desktopDiag.nativeFfmpegAvailable ? 'text-[var(--stator-success)]' : 'text-[var(--stator-fg)]'}>
                  {desktopDiag.nativeFfmpegAvailable ? 'Active' : 'WASM Fallback'}
                </span>
              </span>
            </div>
          )}

          {caps && !caps.crossOriginIsolated && (
            <div
              data-testid="diagnostics-standard-mode-note"
              className="px-4 py-2.5 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)]/60 text-[11px] text-[var(--stator-fg-muted)] leading-relaxed"
            >
              <span className="font-medium text-[var(--stator-fg)]">Standard static hosting mode active:</span>{' '}
              Hardware WebCodecs (mediabunny) and single-threaded FFmpeg WASM run automatically without requiring COOP/COEP headers.
            </div>
          )}

          <div className="divide-y divide-[var(--stator-border)]">
            {capabilityRows.length === 0 ? (
              <div className="p-4 text-xs font-mono text-[var(--stator-fg-muted)]">
                Probing local browser APIs…
              </div>
            ) : (
              capabilityRows.map((row) => (
                <div
                  key={row.label}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <span className="text-[var(--stator-fg-muted)] truncate">{row.label}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] font-medium shrink-0 ${
                      row.ok ? 'text-[var(--stator-fg)]' : 'text-[var(--stator-warning)]'
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
              ))
            )}
          </div>

          {codecCache.length > 0 && (
            <div className="border-t border-[var(--stator-border)]">
              <div className="px-4 py-2 bg-[var(--stator-surface-2)]/60 flex items-center justify-between text-[11px] font-medium text-[var(--stator-fg-muted)]">
                <span>Lazy WASM Image Codecs</span>
                <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)]">
                  /wasm/codecs/
                </span>
              </div>
              <div className="divide-y divide-[var(--stator-border)]">
                {codecCache.map((c) => (
                  <div
                    key={c.id}
                    className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-[var(--stator-fg)] truncate">{c.label}</div>
                      <div className="text-[10px] text-[var(--stator-fg-subtle)] truncate">
                        {c.role}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] shrink-0 text-[var(--stator-fg-muted)]">
                      {c.cached
                        ? `Cached${c.sizeBytes ? ` · ${formatFileSize(c.sizeBytes)}` : ''}`
                        : c.loadedInSession
                        ? 'Loaded'
                        : 'On-Demand'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Engine Log Console */}
        <div className="lg:col-span-7 rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] overflow-hidden flex flex-col stator-surface-elevated">
          <div className="px-4 py-3 border-b border-[var(--stator-border)] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={consoleExpanded}
              onClick={() => {
                playUiSound('tick');
                setConsoleExpanded((v) => !v);
              }}
              className="flex items-center gap-2 cursor-pointer group"
            >
              <Terminal className="w-4 h-4 text-[var(--stator-fg-muted)]" />
              <h2 className="text-sm font-semibold text-[var(--stator-fg)]">
                Live Engine Console
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-subtle)]">
                {filteredLogs.length} / {logs.length} lines
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--stator-fg-muted)] transition-transform duration-200 ${
                  consoleExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={sourceFilter}
                onChange={(e) => {
                  playUiSound('tick');
                  setSourceFilter(e.target.value as any);
                }}
                aria-label="Filter logs by engine source"
                className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg)] cursor-pointer"
              >
                <option value="all">All Sources</option>
                <option value="ffmpeg">FFmpeg</option>
                <option value="webcodecs">WebCodecs</option>
                <option value="codec">WASM Codecs</option>
                <option value="system">System</option>
              </select>

              <SegmentedControl<'all' | EngineLogLevel>
                layoutId="guide-console-level-filter"
                size="xs"
                ariaLabel="Filter logs by severity"
                value={levelFilter}
                onChange={setLevelFilter}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'info', label: 'Info' },
                  { value: 'warn', label: 'Warn' },
                  { value: 'error', label: 'Err' },
                ]}
              />

              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  void handleCopyLogs();
                }}
                className="h-7 px-2 rounded bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <MorphIcon iconKey={copiedLogs ? 'check' : 'copy'} className="w-3 h-3">
                  {copiedLogs ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </MorphIcon>
                <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  ffmpegManager.clearLogs();
                }}
                disabled={logs.length === 0}
                className="h-7 px-2 rounded bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] disabled:opacity-40 border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <AccordionPanel open={consoleExpanded}>
            <div className="bg-[#101112] text-[#E4E4E7] font-mono text-[11px] leading-relaxed h-[268px] overflow-y-auto p-3.5 space-y-1">
              {filteredLogs.length === 0 ? (
                <p className="text-[#8E8E93]">
                  No engine output recorded yet. Run a conversion or click &ldquo;Warm Up FFmpeg&rdquo; to inspect real-time decoder/encoder diagnostics.
                </p>
              ) : (
                filteredLogs.map((entry) => (
                  <div key={entry.id} className="flex items-start gap-2 break-all">
                    <span className="text-[#71717A] tabular-nums shrink-0">
                      {formatLogTime(entry.ts)}
                    </span>
                    <span className="text-[#A1A1AA] shrink-0 w-16">
                      [{entry.source}]
                    </span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-red-400'
                          : entry.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-[#E4E4E7]'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          </AccordionPanel>
        </div>
      </div>

      {/* Two-Column Architectural Specification Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-3">
          <span className="text-xs font-medium text-[var(--stator-fg-muted)]">
            Runtime specification
          </span>
          <h2 className="text-xl font-semibold text-[var(--stator-fg)] tracking-tight">
            Designed around deterministic browser sandboxing.
          </h2>
          <p className="text-xs sm:text-[13px] text-[var(--stator-fg-muted)] leading-relaxed">
            Every encoding job enforces strict memory ceilings, verifies real encoder MIME output,
            and strips sensitive EXIF metadata unless explicitly retained.
          </p>
        </aside>

        <div className="lg:col-span-8 divide-y divide-[var(--stator-border)] border-t border-b border-[var(--stator-border)]">
          {ARCHITECTURE_PILLARS.map((pillar) => (
            <div
              key={pillar.num}
              className="py-5 sm:py-6 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline"
            >
              <div className="sm:col-span-4 flex items-baseline gap-2.5">
                <span className="font-mono tabular-nums text-xs text-[var(--stator-fg-muted)] font-semibold">
                  {pillar.num}
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-semibold text-[var(--stator-fg)] tracking-tight">
                    {pillar.title}
                  </h3>
                  <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                    {pillar.spec}
                  </span>
                </div>
              </div>
              <p className="sm:col-span-8 text-xs sm:text-[13px] text-[var(--stator-fg-muted)] leading-relaxed">
                {pillar.body}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Two-Column Frequently Asked Technical Questions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-2">
          <span className="text-xs font-medium text-[var(--stator-fg-muted)]">
            Technical FAQ
          </span>
          <h2 className="text-xl font-semibold text-[var(--stator-fg)] tracking-tight">
            Codecs, Offline Storage &amp; Licensing
          </h2>
        </aside>

        <div className="lg:col-span-8 divide-y divide-[var(--stator-border)] border-t border-b border-[var(--stator-border)]">
          {technicalFaqs.map((item) => (
            <div key={item.q} className="py-5 space-y-1.5">
              <h3 className="text-sm font-semibold text-[var(--stator-fg)]">{item.q}</h3>
              <p className="text-xs sm:text-[13px] text-[var(--stator-fg-muted)] leading-relaxed">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Open Source Repository & Documentation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        <aside className="lg:col-span-4 space-y-2">
          <span className="text-xs font-medium text-[var(--stator-fg-muted)]">
            Open source &amp; legal
          </span>
          <h2 className="text-xl font-semibold text-[var(--stator-fg)] tracking-tight">
            Source Repository &amp; Releases
          </h2>
          <p className="text-xs sm:text-[13px] text-[var(--stator-fg-muted)] leading-relaxed">
            Inspect source code, download releases, file bug reports, or review Stator&apos;s
            local privacy and licensing documentation.
          </p>
        </aside>

        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {repoLinks.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2.5 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border)] hover:border-[var(--stator-border-control)] flex items-center justify-between gap-2 text-xs font-medium text-[var(--stator-fg)] stator-card-interactive"
                >
                  <span className="inline-flex items-center gap-2 min-w-0 truncate">
                    <Icon className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <ExternalLink className="w-3 h-3 text-[var(--stator-fg-subtle)] shrink-0" />
                </a>
              );
            })}
          </div>

          {onNavigateLegal && (
            <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-[var(--stator-fg-muted)]">
              <button
                type="button"
                onClick={() => onNavigateLegal('privacy')}
                className="hover:text-[var(--stator-fg)] underline underline-offset-4 cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => onNavigateLegal('terms')}
                className="hover:text-[var(--stator-fg)] underline underline-offset-4 cursor-pointer"
              >
                Software Terms &amp; License
              </button>
              <button
                type="button"
                onClick={() => onNavigateLegal('dmca')}
                className="hover:text-[var(--stator-fg)] underline underline-offset-4 cursor-pointer"
              >
                Copyright &amp; DMCA Notice
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
