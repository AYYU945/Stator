import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronDown,
  Cpu,
  FileCheck2,
  Film,
  Gauge,
  HardDrive,
  Lock,
  Palette,
  ShieldCheck,
  Sliders,
  WifiOff,
} from 'lucide-react';
import {
  FORMAT_MATRIX_ROWS,
  FormatCategoryFilter,
  LANDING_FAQ_ITEMS,
  LANDING_WORKSPACES,
  LandingLaunchTarget,
} from './landingData.ts';
import type { UnifiedStudioMode } from '../../lib/sharedMediaContext.tsx';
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
import { AccordionPanel, SegmentedControl } from '../ui/Primitives.tsx';
import { InteractiveCard, ScrollReveal } from '../ui/MotionPrimitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';

export interface LandingSectionsProps {
  onLaunch: (target: LandingLaunchTarget) => void;
}

const FORMAT_FILTER_OPTIONS: ReadonlyArray<{ value: FormatCategoryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'images', label: 'Images' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio' },
  { value: 'documents', label: 'PDF & LUTs' },
];

const WORKSPACE_ICONS: Record<UnifiedStudioMode, React.ComponentType<{ className?: string }>> = {
  core: Sliders,
  'design-lab': Palette,
  'motion-lab': Film,
  'audio-lab': AudioLines,
  'pdf-dev-lab': FileCheck2,
  'gif-studio': Gauge,
};

const PRIVACY_PILLARS = [
  { icon: Lock, title: 'Zero Network', sublabel: 'Strict local CSP' },
  { icon: WifiOff, title: 'Offline PWA', sublabel: 'Cached WASM codecs' },
  { icon: HardDrive, title: 'RAM-Only Mode', sublabel: 'Zero disk history' },
  { icon: Cpu, title: 'Native Engines', sublabel: 'WebCodecs + FFmpeg' },
] as const;

const OPEN_SOURCE_LINKS = [
  { label: 'GitHub', href: STATOR_REPO_URL },
  { label: 'MIT License', href: STATOR_LICENSE_URL },
  { label: 'Releases', href: STATOR_RELEASES_URL },
  { label: 'Issues', href: STATOR_ISSUES_URL },
] as const;

function splitFormatTags(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const LandingSections: React.FC<LandingSectionsProps> = ({ onLaunch }) => {
  const [formatFilter, setFormatFilter] = useState<FormatCategoryFilter>('all');
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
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
    available: boolean;
    statusText: string;
  }> = [
    {
      label: 'Zero Uploads',
      available: true,
      statusText: '0 B outbound',
    },
    {
      label: 'WebCodecs Video',
      available: capabilities?.webCodecsVideo ?? false,
      statusText: capabilities
        ? capabilities.webCodecsVideo
          ? 'Hardware active'
          : 'FFmpeg fallback'
        : 'Checking…',
    },
    {
      label: 'Multi-Core WASM',
      available: Boolean(capabilities?.crossOriginIsolated && capabilities?.sharedArrayBuffer),
      statusText: capabilities
        ? capabilities.crossOriginIsolated && capabilities.sharedArrayBuffer
          ? `${capabilities.hardwareConcurrency} threads`
          : 'Single-thread'
        : 'Checking…',
    },
    {
      label: 'OffscreenCanvas',
      available: capabilities?.offscreenCanvas ?? false,
      statusText: capabilities
        ? capabilities.offscreenCanvas
          ? 'Worker ready'
          : 'Main thread'
        : 'Checking…',
    },
    {
      label: 'AVIF & WebP',
      available: Boolean(capabilities?.webpEncode),
      statusText: capabilities
        ? capabilities.avifEncode
          ? 'Native AVIF + WebP'
          : 'WebP + WASM AVIF'
        : 'Checking…',
    },
  ];

  return (
    <div className="space-y-20 sm:space-y-24">
      {/* =====================================================================
          ACT II: COMPACT 6-WORKSPACE BENTO
         ===================================================================== */}
      <section id="workspaces" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-6 border-b border-[var(--stator-border)]">
            <div className="space-y-1.5">
              <div className="text-xs font-mono text-[var(--stator-fg-muted)]">6 Workspaces</div>
              <h2
                className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                style={{ textWrap: 'balance' }}
              >
                One shared local media session.
              </h2>
            </div>
          </div>
        </ScrollReveal>

        <div className="mt-7 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {LANDING_WORKSPACES.map((ws, idx) => {
            const colSpanClass = ws.bentoSpan === 'wide' ? 'lg:col-span-7' : 'lg:col-span-5';
            const WsIcon = WORKSPACE_ICONS[ws.id];
            return (
              <ScrollReveal key={ws.id} delay={Math.min(idx * 0.04, 0.2)} className={colSpanClass}>
                <InteractiveCard className="h-full rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg border border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex items-center justify-center text-[var(--stator-fg)] shrink-0">
                          <WsIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--stator-fg)] truncate">
                            {ws.title}
                          </h3>
                          <div className="text-[11px] font-mono text-[var(--stator-fg-muted)] truncate">
                            {ws.metaLine}
                          </div>
                        </div>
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

                    <p className="text-[14px] leading-snug text-[var(--stator-fg-muted)]">
                      {ws.summary}
                    </p>
                  </div>

                  {/* Direct Lab Sub-Tool Jump Links (max 4) */}
                  <div className="pt-3.5 border-t border-[var(--stator-border)] flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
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
          ACT IIIa: ZERO-NETWORK PRIVACY & LIVE BROWSER PROBE
         ===================================================================== */}
      <section id="privacy" className="scroll-mt-24">
        <ScrollReveal>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left Column: Compact 2x2 Architectural Guarantees */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  Zero-Network Proof
                </div>
                <h2
                  className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                  style={{ textWrap: 'balance' }}
                >
                  Files never leave your device.
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                {PRIVACY_PILLARS.map((pillar) => {
                  const Icon = pillar.icon;
                  return (
                    <div
                      key={pillar.title}
                      className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] p-4 space-y-2"
                    >
                      <Icon className="w-4 h-4 text-[var(--stator-fg)]" />
                      <div>
                        <div className="text-sm font-semibold text-[var(--stator-fg)]">
                          {pillar.title}
                        </div>
                        <div className="text-xs text-[var(--stator-fg-muted)] mt-0.5">
                          {pillar.sublabel}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Live Browser Engine Probe */}
            <div className="lg:col-span-6 rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] overflow-hidden stator-surface-elevated">
              <div className="px-5 py-3.5 border-b border-[var(--stator-border)] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--stator-fg)]" />
                  <span className="text-sm font-semibold text-[var(--stator-fg)]">
                    Browser Runtime Probe
                  </span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  Live
                </span>
              </div>

              <div className="divide-y divide-[var(--stator-border)]">
                {engineChecks.map((check) => (
                  <div
                    key={check.label}
                    className="px-5 py-3 flex items-center justify-between gap-4"
                  >
                    <span className="text-[13px] font-medium text-[var(--stator-fg)]">
                      {check.label}
                    </span>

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

              <div className="px-5 py-3 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)]/50 flex items-center justify-between gap-3">
                <span className="text-xs text-[var(--stator-fg-muted)]">
                  Full codec matrix in Studio
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('click');
                    onLaunch({ kind: 'nav', nav: 'help' });
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--stator-fg)] stator-link-underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Engine Diagnostics</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* =====================================================================
          ACT IIIb: SCANNABLE SUPPORTED FORMATS MATRIX
         ===================================================================== */}
      <section id="formats" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--stator-border)]">
            <div className="space-y-1.5">
              <div className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                Formats · {filteredFormats.length} Groups
              </div>
              <h2
                className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                style={{ textWrap: 'balance' }}
              >
                Supported codecs.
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

        <div className="mt-5 rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] overflow-hidden stator-surface-elevated">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-[var(--stator-border)] text-[11px] font-mono text-[var(--stator-fg-muted)] bg-[var(--stator-surface-2)]/55">
                  <th className="py-3 px-5 font-medium">Class</th>
                  <th className="py-3 px-5 font-medium">Inputs</th>
                  <th className="py-3 px-5 font-medium">Exports</th>
                  <th className="py-3 px-5 font-medium">Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--stator-border)] text-[13px]">
                {filteredFormats.map((row) => (
                  <tr
                    key={row.label}
                    className="hover:bg-[var(--stator-surface-2)]/35 transition-colors"
                  >
                    <td className="py-3.5 px-5 align-middle font-medium text-[var(--stator-fg)] whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-3.5 px-5 align-middle">
                      <div className="flex flex-wrap gap-1">
                        {splitFormatTags(row.inputs).map((tag) => (
                          <span
                            key={tag}
                            className="inline-block px-1.5 py-0.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] font-mono text-[11px] text-[var(--stator-fg)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-5 align-middle">
                      <div className="flex flex-wrap gap-1">
                        {splitFormatTags(row.exports).map((tag) => (
                          <span
                            key={tag}
                            className="inline-block px-1.5 py-0.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] font-mono text-[11px] text-[var(--stator-fg)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3.5 px-5 align-middle whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded-md border border-[var(--stator-border-control)] font-mono text-[11px] text-[var(--stator-fg-muted)]">
                        {row.engine}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ACT IV: COMPACT FAQ & OPEN-SOURCE STRIP
         ===================================================================== */}
      <section id="faq" className="scroll-mt-24">
        <ScrollReveal>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* Left Column: Compact Open-Source Strip */}
            <div className="lg:col-span-5 space-y-5">
              <div className="space-y-1.5">
                <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  FAQ · MIT Open Source
                </div>
                <h2
                  className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.15]"
                  style={{ textWrap: 'balance' }}
                >
                  Inspect &amp; self-host.
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {OPEN_SOURCE_LINKS.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--stator-border-control)] bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] text-xs font-medium text-[var(--stator-fg)] transition-colors"
                  >
                    <span>{link.label}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                  </a>
                ))}
              </div>
            </div>

            {/* Right Column: Collapsed-by-Default FAQ Accordion */}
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
                      className="w-full py-4 flex items-center justify-between gap-4 text-left cursor-pointer group"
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
                      <p className="pb-4 pr-8 text-[14px] leading-relaxed text-[var(--stator-fg-muted)]">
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
