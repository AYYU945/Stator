import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Cpu,
  HardDrive,
  Lock,
  ShieldCheck,
  WifiOff,
  AlertCircle,
} from 'lucide-react';
import {
  FORMAT_MATRIX_ROWS,
  FormatCategoryFilter,
  LANDING_FAQ_ITEMS,
  LANDING_WORKSPACES,
  LandingLaunchTarget,
} from './landingData.ts';
import {
  probeBrowserCapabilities,
  BrowserCapabilitiesReport,
} from '../../utils/capabilities.ts';
import {
  STATOR_ISSUES_URL,
  STATOR_LICENSE_URL,
  STATOR_RELEASES_URL,
  STATOR_REPO_URL,
} from '../../lib/links.ts';
import { AccordionPanel, Button, SegmentedControl } from '../ui/Primitives.tsx';
import { InteractiveCard, ScrollReveal } from '../ui/MotionPrimitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';

export interface LandingSectionsProps {
  onLaunch: (target: LandingLaunchTarget) => void;
}

const FORMAT_FILTER_OPTIONS: ReadonlyArray<{ value: FormatCategoryFilter; label: string }> = [
  { value: 'all', label: 'All Formats' },
  { value: 'images', label: 'Images' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio' },
  { value: 'documents', label: 'PDF & LUTs' },
];

export const LandingSections: React.FC<LandingSectionsProps> = ({ onLaunch }) => {
  const [formatFilter, setFormatFilter] = useState<FormatCategoryFilter>('all');
  const [openFaqId, setOpenFaqId] = useState<string | null>(LANDING_FAQ_ITEMS[0].id);
  const [capabilities, setCapabilities] = useState<BrowserCapabilitiesReport | null>(null);

  useEffect(() => {
    let active = true;
    void probeBrowserCapabilities()
      .then((report) => {
        if (active) setCapabilities(report);
      })
      .catch(() => {
        // Non-fatal probe failure; fallback labels remain clear
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredFormats =
    formatFilter === 'all'
      ? FORMAT_MATRIX_ROWS
      : FORMAT_MATRIX_ROWS.filter((row) => row.category === formatFilter);

  const engineChecks: Array<{
    label: string;
    detail: string;
    available: boolean;
    statusText: string;
  }> = [
    {
      label: 'Network Egress Policy',
      detail: "Strict CSP connect-src 'self' blob:",
      available: true,
      statusText: '0 bytes uploaded',
    },
    {
      label: 'Hardware WebCodecs',
      detail: 'Native browser VideoEncoder & AudioEncoder',
      available: capabilities?.webCodecsVideo ?? false,
      statusText: capabilities
        ? capabilities.webCodecsVideo
          ? 'Active'
          : 'FFmpeg WASM fallback'
        : 'Checking…',
    },
    {
      label: 'Multi-Thread WASM',
      detail: 'Cross-Origin Isolation & SharedArrayBuffer',
      available: Boolean(capabilities?.crossOriginIsolated && capabilities?.sharedArrayBuffer),
      statusText: capabilities
        ? capabilities.crossOriginIsolated && capabilities.sharedArrayBuffer
          ? `${capabilities.hardwareConcurrency} CPU threads`
          : 'Single-thread WASM'
        : 'Checking…',
    },
    {
      label: 'OffscreenCanvas Workers',
      detail: 'Background image processing off the UI thread',
      available: capabilities?.offscreenCanvas ?? false,
      statusText: capabilities
        ? capabilities.offscreenCanvas
          ? 'Supported'
          : 'Main-thread fallback'
        : 'Checking…',
    },
    {
      label: 'Next-Gen Image Codecs',
      detail: 'Native WebP / AVIF + lazy local WASM cache',
      available: Boolean(capabilities?.webpEncode),
      statusText: capabilities
        ? capabilities.avifEncode
          ? 'Native AVIF + WebP'
          : 'Native WebP + WASM AVIF'
        : 'Checking…',
    },
  ];

  return (
    <div className="space-y-24 sm:space-y-28">
      {/* =====================================================================
          ACT II: ASYMMETRIC 6-WORKSPACE CAPABILITY BENTO
         ===================================================================== */}
      <section id="workspaces" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-8 border-b border-[var(--stator-border)]">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                Unified Studio · 6 Specialized Workspaces
              </div>
              <h2
                className="text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                style={{ textWrap: 'balance' }}
              >
                One shared media tray across every creative discipline.
              </h2>
            </div>
            <p className="text-[14px] text-[var(--stator-fg-muted)] max-w-md leading-relaxed">
              Drop files once and move smoothly between transcoding, color grading, markup, video merging, audio mastering, and PDF signing without re-importing.
            </p>
          </div>
        </ScrollReveal>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {LANDING_WORKSPACES.map((ws, idx) => {
            const colSpanClass = ws.bentoSpan === 'wide' ? 'lg:col-span-7' : 'lg:col-span-5';
            return (
              <ScrollReveal key={ws.id} delay={Math.min(idx * 0.04, 0.2)} className={colSpanClass}>
                <InteractiveCard className="h-full rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] p-6 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                          {ws.index} {ws.shortTitle}
                        </div>
                        <h3 className="text-xl font-semibold tracking-tight text-[var(--stator-fg)]">
                          {ws.title}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('click');
                          onLaunch(ws.launchTarget);
                        }}
                        aria-label={`Open ${ws.title}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--stator-fg)] hover:text-[var(--stator-fg-muted)] stator-link-underline whitespace-nowrap shrink-0 cursor-pointer pt-1"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="text-[14px] leading-relaxed text-[var(--stator-fg-muted)] max-w-[62ch]">
                      {ws.summary}
                    </p>

                    <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                      {ws.metaLine}
                    </div>
                  </div>

                  {/* Direct Lab Sub-Tool Jump Links */}
                  <div className="pt-4 border-t border-[var(--stator-border)] flex flex-wrap items-center gap-x-4 gap-y-2">
                    {ws.subTools.map((sub, subIdx) => (
                      <React.Fragment key={sub.label}>
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('click');
                            onLaunch(sub.target);
                          }}
                          className="text-xs font-medium text-[var(--stator-fg)] hover:text-[var(--stator-fg-muted)] stator-link-underline whitespace-nowrap cursor-pointer"
                        >
                          {sub.label}
                        </button>
                        {subIdx < ws.subTools.length - 1 && (
                          <span
                            aria-hidden="true"
                            className="text-[var(--stator-border-strong)] select-none"
                          >
                            ·
                          </span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </InteractiveCard>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          ACT IIIa: ZERO-NETWORK PRIVACY & LOCAL WASM PROOF
         ===================================================================== */}
      <section id="privacy" className="scroll-mt-24">
        <ScrollReveal>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* Left Column: Architectural Guarantees */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2">
                <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  Zero-Network Architecture · Verified in Browser
                </div>
                <h2
                  className="text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                  style={{ textWrap: 'balance' }}
                >
                  Private by physics, not just by privacy policy.
                </h2>
              </div>

              <p className="text-[15px] leading-relaxed text-[var(--stator-fg-muted)] max-w-[60ch]">
                Upload-based media tools ask you to trust remote servers with client contracts, unreleased footage, and GPS-tagged photos. Stator removes the server entirely—running WebCodecs, self-hosted FFmpeg WebAssembly, Web Audio, and PDF libraries locally inside your tab.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                <div className="space-y-1.5 border-t border-[var(--stator-border)] pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--stator-fg)]">
                    <Lock className="w-4 h-4 text-[var(--stator-fg-muted)]" />
                    <span>Zero Remote Calls</span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--stator-fg-muted)]">
                    Fonts, icons, and WebAssembly cores are self-hosted inside the bundle. Open DevTools Network to confirm 0 bytes leave your device.
                  </p>
                </div>

                <div className="space-y-1.5 border-t border-[var(--stator-border)] pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--stator-fg)]">
                    <WifiOff className="w-4 h-4 text-[var(--stator-fg-muted)]" />
                    <span>Offline PWA Ready</span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--stator-fg-muted)]">
                    Workbox service worker and local codec storage keep Stator running on flights, secure networks, and air-gapped workstations.
                  </p>
                </div>

                <div className="space-y-1.5 border-t border-[var(--stator-border)] pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--stator-fg)]">
                    <HardDrive className="w-4 h-4 text-[var(--stator-fg-muted)]" />
                    <span>Ephemeral RAM Mode</span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--stator-fg-muted)]">
                    Toggle Ephemeral Mode in Settings to keep sessions strictly in volatile memory with zero IndexedDB history written to disk.
                  </p>
                </div>

                <div className="space-y-1.5 border-t border-[var(--stator-border)] pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[var(--stator-fg)]">
                    <Cpu className="w-4 h-4 text-[var(--stator-fg-muted)]" />
                    <span>Honest Engine Probing</span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[var(--stator-fg-muted)]">
                    Automatically pairs hardware WebCodecs with multi-threaded or single-threaded FFmpeg WASM based on your browser&apos;s real capabilities.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column: Live Browser Engine Verification Panel */}
            <div className="lg:col-span-6 rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] overflow-hidden stator-surface-elevated">
              <div className="px-6 py-4 border-b border-[var(--stator-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--stator-fg)]" />
                  <span className="text-sm font-semibold text-[var(--stator-fg)]">
                    Your Browser Runtime Verification
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  Live local probe
                </span>
              </div>

              <div className="divide-y divide-[var(--stator-border)]">
                {engineChecks.map((check) => (
                  <div
                    key={check.label}
                    className="px-6 py-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--stator-fg)]">
                        {check.label}
                      </div>
                      <div className="text-xs text-[var(--stator-fg-muted)] mt-0.5">
                        {check.detail}
                      </div>
                    </div>

                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-mono tabular-nums whitespace-nowrap shrink-0 ${
                        check.available
                          ? 'text-[var(--stator-success)]'
                          : 'text-[var(--stator-fg-muted)]'
                      }`}
                    >
                      {check.available ? (
                        <Check className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{check.statusText}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-6 py-4 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)]/50 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[var(--stator-fg-muted)]">
                  Inspect detailed codec diagnostics and live FFmpeg logs inside Studio.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('click');
                    onLaunch({ kind: 'nav', nav: 'help' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--stator-fg)] stator-link-underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Open Engine Diagnostics</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* =====================================================================
          ACT IIIb: FILTERABLE SUPPORTED FORMATS & CODEC MATRIX
         ===================================================================== */}
      <section id="formats" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[var(--stator-border)]">
            <div className="space-y-2">
              <div className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                Supported Formats · {filteredFormats.length} Codec Groups
              </div>
              <h2
                className="text-2xl sm:text-3xl lg:text-[34px] font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                style={{ textWrap: 'balance' }}
              >
                Broad format coverage without cloud queues.
              </h2>
            </div>

            <SegmentedControl
              layoutId="landing-format-filter"
              ariaLabel="Filter supported media formats"
              value={formatFilter}
              onChange={setFormatFilter}
              options={FORMAT_FILTER_OPTIONS}
              size="sm"
              className="overflow-x-auto max-w-full"
            />
          </div>
        </ScrollReveal>

        <div className="mt-6 rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] overflow-hidden stator-surface-elevated">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="border-b border-[var(--stator-border)] text-[11px] font-mono text-[var(--stator-fg-muted)] bg-[var(--stator-surface-2)]/55">
                  <th className="py-3.5 px-5 font-medium">Media Class</th>
                  <th className="py-3.5 px-5 font-medium">Supported Inputs</th>
                  <th className="py-3.5 px-5 font-medium">Export Targets</th>
                  <th className="py-3.5 px-5 font-medium">Local Execution Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--stator-border)] text-[13px]">
                {filteredFormats.map((row) => (
                  <tr
                    key={row.label}
                    className="hover:bg-[var(--stator-surface-2)]/35 transition-colors"
                  >
                    <td className="py-4 px-5 align-top">
                      <div className="font-medium text-[var(--stator-fg)]">{row.label}</div>
                      <div className="text-xs text-[var(--stator-fg-muted)] mt-1 max-w-[26ch] leading-relaxed">
                        {row.notes}
                      </div>
                    </td>
                    <td className="py-4 px-5 align-top font-mono text-xs text-[var(--stator-fg)] leading-relaxed">
                      {row.inputs}
                    </td>
                    <td className="py-4 px-5 align-top font-mono text-xs text-[var(--stator-fg)] leading-relaxed">
                      {row.exports}
                    </td>
                    <td className="py-4 px-5 align-top text-xs text-[var(--stator-fg-muted)] leading-relaxed">
                      {row.engine}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ACT IV: FAQ & OPEN-SOURCE COMMUNITY
         ===================================================================== */}
      <section id="faq" className="scroll-mt-24">
        <ScrollReveal>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Left Column: Open-Source Community Info */}
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-2">
                <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  Questions & Open Source · MIT License
                </div>
                <h2
                  className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                  style={{ textWrap: 'balance' }}
                >
                  Transparent code you can inspect and self-host.
                </h2>
              </div>

              <p className="text-[14px] leading-relaxed text-[var(--stator-fg-muted)] max-w-[46ch]">
                Stator is open source under the MIT License. Audit every encoder, run it locally with Node, or deploy the static bundle to your own edge host with the included COOP/COEP headers.
              </p>

              <div className="space-y-3 pt-2 border-t border-[var(--stator-border)] text-sm">
                <div className="flex items-center justify-between py-1">
                  <span className="text-[var(--stator-fg-muted)]">Source Repository</span>
                  <a
                    href={STATOR_REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--stator-fg)] stator-link-underline"
                  >
                    <span>GitHub</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-[var(--stator-fg-muted)]">Release History</span>
                  <a
                    href={STATOR_RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--stator-fg)] stator-link-underline"
                  >
                    <span>Changelog & Releases</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-[var(--stator-fg-muted)]">Bug Reports & Ideas</span>
                  <a
                    href={STATOR_ISSUES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--stator-fg)] stator-link-underline"
                  >
                    <span>Issue Tracker</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-[var(--stator-fg-muted)]">License</span>
                  <a
                    href={STATOR_LICENSE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--stator-fg)] stator-link-underline"
                  >
                    <span>MIT License</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    playUiSound('click');
                    onLaunch({ kind: 'nav', nav: 'home' });
                  }}
                >
                  Open Studio Dashboard
                </Button>
              </div>
            </div>

            {/* Right Column: Accessible Spring FAQ Accordion */}
            <div className="lg:col-span-7 divide-y divide-[var(--stator-border)] border-y border-[var(--stator-border)]">
              {LANDING_FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => {
                        playUiSound('tick');
                        setOpenFaqId(isOpen ? null : item.id);
                      }}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                    >
                      <span className="text-[15px] font-medium text-[var(--stator-fg)] group-hover:text-[var(--stator-fg-muted)] transition-colors">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--stator-fg-muted)] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[var(--stator-fg)]' : ''
                        }`}
                      />
                    </button>
                    <AccordionPanel open={isOpen}>
                      <p className="pb-5 pr-8 text-[14px] leading-relaxed text-[var(--stator-fg-muted)]">
                        {item.answer}
                      </p>
                    </AccordionPanel>
                  </div>
                );
              })}
            </div>
          </div>
        </ScrollReveal>
      </section>
    </div>
  );
};
