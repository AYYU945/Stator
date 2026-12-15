import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ChevronDown,
  Code2,
  Cpu,
  HardDrive,
  Layers,
  Lock,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  FORMAT_MATRIX_ROWS,
  FormatCategoryFilter,
  LANDING_FAQ_ITEMS,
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
import {
  AccordionPanel,
  AnimatedNumber,
  Kbd,
  SegmentedControl,
} from '../ui/Primitives.tsx';
import { ScrollReveal } from '../ui/MotionPrimitives.tsx';
import { ExplodedWorkspaceStack } from './ExplodedWorkspaceStack.tsx';
import { InteractiveBentoGrid } from './InteractiveBentoGrid.tsx';
import {
  REDUCED_FADE,
  STATOR_SPRING,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface LandingSectionsProps {
  onLaunch: (target: LandingLaunchTarget) => void;
  onOpenCommandPalette?: () => void;
}

const FORMAT_FILTER_OPTIONS: ReadonlyArray<{ value: FormatCategoryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'images', label: 'Images' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio' },
  { value: 'documents', label: 'PDF & LUTs' },
];

const EXECUTION_STACK_LAYERS = [
  {
    step: 'L1',
    title: 'Monochrome Studio UI',
    detail: 'React 19 · Local RAM Session · 6 Workspaces',
    icon: Layers,
    offsetClass: 'translate-x-0',
  },
  {
    step: 'L2',
    title: 'WebCodecs / Multi-Core WASM / OffscreenCanvas',
    detail: 'Hardware Decode · Worker Pool · FFmpeg WASM',
    icon: Cpu,
    offsetClass: 'sm:translate-x-2.5',
  },
  {
    step: 'L3',
    title: 'Strict CSP Zero-Egress Boundary',
    detail: "connect-src 'self' blob: · 0 B Outbound",
    icon: Lock,
    offsetClass: 'sm:translate-x-5',
  },
] as const;

const PROOF_STRIP_ITEMS = [
  {
    icon: Lock,
    title: "connect-src 'self' blob:",
    sublabel: 'Strict CSP boundary',
  },
  {
    icon: ShieldCheck,
    title: '0 B Uploaded',
    sublabel: 'Zero telemetry or cloud',
  },
  {
    icon: Code2,
    title: 'Open Source',
    sublabel: 'MIT licensed · Auditable',
  },
  {
    icon: WifiOff,
    title: '100% Offline PWA',
    sublabel: 'Cached local WASM codecs',
  },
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

export const LandingSections: React.FC<LandingSectionsProps> = ({
  onLaunch,
  onOpenCommandPalette,
}) => {
  const reducedMotion = useStatorReducedMotion();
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

  const activeCheckCount = engineChecks.filter((c) => c.available).length;
  const multiCoreThreads =
    capabilities?.crossOriginIsolated && capabilities?.sharedArrayBuffer
      ? capabilities.hardwareConcurrency
      : null;

  return (
    <div className="space-y-20 lg:space-y-28">
      {/* =====================================================================
          ACT II: INTERACTIVE MICRO-DEMO BENTO GRID ("EVERY TOOL LOCAL")
         ===================================================================== */}
      <section id="tools" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-6 border-b border-[var(--stator-border)]">
            <div className="space-y-1.5">
              <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                Every Tool Local · Interactive Preview
              </div>
              <h2
                className="text-2xl sm:text-3xl font-semibold tracking-[-0.035em] text-[var(--stator-fg)] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Every tool runs directly in your browser.
              </h2>
            </div>
            <p className="text-xs font-mono text-[var(--stator-fg-muted)]">
              Drag, scrub, and test keyboard workflows live below
            </p>
          </div>
        </ScrollReveal>

        <InteractiveBentoGrid
          onLaunch={onLaunch}
          onOpenCommandPalette={onOpenCommandPalette}
        />
      </section>

      {/* =====================================================================
          ACT III: INTERACTIVE 3D EXPLODED WORKSPACE STACK
         ===================================================================== */}
      <section id="workspaces" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-6 border-b border-[var(--stator-border)]">
            <div className="space-y-1.5">
              <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                6 Workspaces · Spatial Architecture
              </div>
              <h2
                className="text-2xl sm:text-3xl font-semibold tracking-[-0.035em] text-[var(--stator-fg)] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                One shared local media session.
              </h2>
            </div>
            <p className="text-xs font-mono text-[var(--stator-fg-muted)]">
              Inspect any plane to jump straight to its sub-tools
            </p>
          </div>
        </ScrollReveal>

        <ExplodedWorkspaceStack onLaunch={onLaunch} />
      </section>

      {/* =====================================================================
          ACT IVa: VERIFIABLE ARCHITECTURE PROOF & LIVE CAPABILITY PROBE
         ===================================================================== */}
      <section id="privacy" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-6 border-b border-[var(--stator-border)]">
            <div className="space-y-1.5">
              <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                Verifiable Architecture · Live Runtime Telemetry
              </div>
              <h2
                className="text-2xl sm:text-3xl font-semibold tracking-[-0.035em] text-[var(--stator-fg)] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Files never leave your device.
              </h2>
            </div>
            <div className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <AnimatedNumber value={activeCheckCount} /> / 5 local engines ready
            </div>
          </div>

          <div className="mt-7 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left Column (6 cols): 3-Layer Local Execution Stack Diagram */}
            <div className="lg:col-span-6 flex flex-col gap-5">
              <div className="rounded-xl bg-[var(--stator-surface)] p-5 sm:p-6 space-y-4 stator-bento-card specular-card overflow-hidden flex-1 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-mono font-medium text-[var(--stator-fg)]">
                    3-Layer Local Execution Stack
                  </span>
                  <Kbd size="xs">Strict CSP</Kbd>
                </div>

                <div className="relative space-y-2.5 sm:pr-5">
                  {/* Vertical Architectural SVG Bus Spine */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 140"
                    className="hidden sm:block pointer-events-none absolute left-3 top-5 bottom-5 h-[calc(100%-2.5rem)] w-6 text-[var(--stator-border-strong)]"
                  >
                    <line x1="10" y1="8" x2="10" y2="132" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" />
                    <circle cx="10" cy="14" r="3" fill="var(--stator-fg)" />
                    <circle cx="10" cy="70" r="3" fill="var(--stator-fg)" />
                    <circle cx="10" cy="126" r="3" fill="var(--stator-fg)" />
                  </svg>

                  {EXECUTION_STACK_LAYERS.map((layer, idx) => {
                    const LayerIcon = layer.icon;
                    return (
                      <div
                        key={layer.step}
                        className={`relative sm:ml-7 rounded-lg border bg-[var(--stator-bg)] px-3.5 py-3 flex items-center justify-between gap-3 transition-transform stator-well ${
                          reducedMotion ? '' : layer.offsetClass
                        } ${
                          idx === 2
                            ? 'border-[var(--stator-fg)]/45'
                            : 'border-[var(--stator-border-strong)]/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-md border border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center justify-center text-[var(--stator-fg)] shrink-0">
                            <LayerIcon className="w-4 h-4" strokeWidth={1.5} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-semibold text-[var(--stator-fg)] truncate">
                              {layer.title}
                            </div>
                            <div className="text-[11px] font-mono text-[var(--stator-fg-muted)] truncate">
                              {layer.detail}
                            </div>
                          </div>
                        </div>
                        <Kbd size="xs">{layer.step}</Kbd>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-[var(--stator-border)] flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--stator-fg-muted)]">
                  <span className="inline-flex items-center gap-1.5 text-[var(--stator-fg)]">
                    <HardDrive className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" strokeWidth={1.5} />
                    <span>Ephemeral RAM-Only Mode supported</span>
                  </span>
                  <span>0 B Disk</span>
                </div>
              </div>
            </div>

            {/* Right Column (6 cols): Live Browser Engine Probe Card */}
            <div className="lg:col-span-6 rounded-xl bg-[var(--stator-surface)] overflow-hidden flex flex-col justify-between stator-bento-card specular-card">
              <div>
                <div className="px-5 py-3.5 border-b border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[var(--stator-fg)]" strokeWidth={1.5} />
                    <span className="text-sm font-semibold text-[var(--stator-fg)]">
                      Browser Runtime Probe
                    </span>
                  </div>
                  <Kbd size="xs">Live</Kbd>
                </div>

                {/* Live Telemetry Summary Row */}
                <div className="grid grid-cols-2 divide-x divide-[var(--stator-border)] border-b border-[var(--stator-border)] bg-[var(--stator-bg)]/70">
                  <div className="px-5 py-3">
                    <div className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      Network Egress
                    </div>
                    <div className="text-base font-semibold font-mono tabular-nums text-[var(--stator-fg)] mt-0.5">
                      <AnimatedNumber value={0} suffix=" B" />
                    </div>
                  </div>
                  <div className="px-5 py-3">
                    <div className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      Hardware Threads
                    </div>
                    <div className="text-base font-semibold font-mono tabular-nums text-[var(--stator-fg)] mt-0.5">
                      {capabilities ? (
                        <AnimatedNumber value={capabilities.hardwareConcurrency} suffix=" cores" />
                      ) : (
                        'Checking…'
                      )}
                    </div>
                  </div>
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
                          <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.6} />
                        )}
                        {check.label === 'Multi-Core WASM' && multiCoreThreads !== null ? (
                          <span>
                            <AnimatedNumber value={multiCoreThreads} suffix=" threads" />
                          </span>
                        ) : (
                          <span>{check.statusText}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between gap-3">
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
                  <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.6} />
                </button>
              </div>
            </div>
          </div>

          {/* Crisp Open-Source & Privacy Proof Strip */}
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {PROOF_STRIP_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl bg-[var(--stator-surface)] px-4 py-3.5 flex items-center gap-3 stator-bento-card specular-card"
                >
                  <div className="w-8 h-8 rounded-md border border-[var(--stator-border)] bg-[var(--stator-bg)] flex items-center justify-center text-[var(--stator-fg)] shrink-0">
                    <Icon className="w-4 h-4" strokeWidth={1.5} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold font-mono text-[var(--stator-fg)] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[var(--stator-fg-muted)] truncate">
                      {item.sublabel}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollReveal>
      </section>

      {/* =====================================================================
          ACT IVb: SCANNABLE SUPPORTED FORMATS MATRIX
         ===================================================================== */}
      <section id="formats" className="scroll-mt-24">
        <ScrollReveal>
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-[var(--stator-border)]">
            <div className="space-y-1.5">
              <div className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                Formats · <AnimatedNumber value={filteredFormats.length} /> Groups
              </div>
              <h2
                className="text-2xl sm:text-3xl font-semibold tracking-[-0.035em] text-[var(--stator-fg)] leading-[1.12]"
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

        <div className="mt-5 rounded-xl bg-[var(--stator-surface)] overflow-hidden specular-card stator-bento-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-[var(--stator-border)] text-[11px] font-mono text-[var(--stator-fg-muted)] bg-[var(--stator-shell)]">
                  <th className="py-3 px-5 font-medium">Class</th>
                  <th className="py-3 px-5 font-medium">Inputs</th>
                  <th className="py-3 px-5 font-medium">Exports</th>
                  <th className="py-3 px-5 font-medium">Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--stator-border)] text-[13px]">
                <AnimatePresence mode="popLayout" initial={false}>
                  {filteredFormats.map((row) => (
                    <motion.tr
                      key={row.label}
                      layout={reducedMotion ? false : 'position'}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.reorder}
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
                              className="inline-block px-1.5 py-0.5 rounded bg-[var(--stator-bg)] border border-[var(--stator-border)] font-mono text-[11px] text-[var(--stator-fg)]"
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
                              className="inline-block px-1.5 py-0.5 rounded bg-[var(--stator-bg)] border border-[var(--stator-border)] font-mono text-[11px] text-[var(--stator-fg)]"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-5 align-middle whitespace-nowrap">
                        <Kbd size="xs">{row.engine}</Kbd>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ACT V: COMPACT FAQ & OPEN-SOURCE STRIP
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
                  className="text-2xl sm:text-3xl font-semibold tracking-[-0.035em] text-[var(--stator-fg)] leading-[1.12]"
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
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--stator-border-control)] bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] text-xs font-medium text-[var(--stator-fg)] transition-colors stator-surface-elevated"
                  >
                    <span>{link.label}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" strokeWidth={1.6} />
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
                        strokeWidth={1.6}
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
