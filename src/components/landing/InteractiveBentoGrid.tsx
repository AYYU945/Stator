import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Command,
  GripVertical,
  HardDrive,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { LandingLaunchTarget } from './landingData.ts';
import {
  COMMAND_STRIP_WORKFLOWS,
  CommandStripKeyId,
  DemoCodecFormat,
  SAMPLE_EXIF_ROWS,
  SYNTHETIC_SOURCE_KB,
  computeSplitCompressionMetrics,
  getExifScrubSummary,
} from './landingMicroDemoMath.ts';
import {
  AnimatedNumber,
  Button,
  Kbd,
  MorphIcon,
  SegmentedControl,
} from '../ui/Primitives.tsx';
import {
  REDUCED_FADE,
  STATOR_SPRING,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface InteractiveBentoGridProps {
  onLaunch: (target: LandingLaunchTarget) => void;
  onOpenCommandPalette?: () => void;
}

const FORMAT_OPTIONS: ReadonlyArray<{ value: DemoCodecFormat; label: string }> = [
  { value: 'avif', label: 'AVIF' },
  { value: 'webp', label: 'WebP' },
];

/**
 * Pure inline SVG darkroom optical calibration plate (zero external assets).
 * Renders crisp architectural geometry, concentric resolution rings, and an 8-step
 * monochrome luminance wedge so before/after split dragging feels tangible and precise.
 */
const SyntheticCalibrationPlate: React.FC<{ variant: 'original' | 'encoded' }> = ({
  variant,
}) => {
  const isEncoded = variant === 'encoded';
  return (
    <svg
      viewBox="0 0 640 240"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      className="w-full h-full block select-none"
    >
      <defs>
        <linearGradient id={`plate-bg-${variant}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isEncoded ? '#111115' : '#16161B'} />
          <stop offset="55%" stopColor={isEncoded ? '#19191F' : '#1D1D24'} />
          <stop offset="100%" stopColor={isEncoded ? '#0C0C0F' : '#0E0E12'} />
        </linearGradient>
        <radialGradient id={`plate-light-${variant}`} cx="50%" cy="44%" r="52%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isEncoded ? '0.16' : '0.12'} />
          <stop offset="55%" stopColor="#D4D4D8" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#09090B" stopOpacity="0" />
        </radialGradient>
        <pattern
          id={`plate-grid-${variant}`}
          width="24"
          height="24"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 24 0 L 0 0 0 24"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity={isEncoded ? '0.055' : '0.04'}
            strokeWidth="0.75"
          />
        </pattern>
        <linearGradient id={`monolith-${variant}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F4F4F5" stopOpacity={isEncoded ? '0.92' : '0.84'} />
          <stop offset="45%" stopColor="#71717A" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#18181B" stopOpacity="0.9" />
        </linearGradient>
      </defs>

      <rect width="640" height="240" fill={`url(#plate-bg-${variant})`} />
      <rect width="640" height="240" fill={`url(#plate-grid-${variant})`} />
      <rect width="640" height="240" fill={`url(#plate-light-${variant})`} />

      {/* Optical Concentric Resolution Rings */}
      <g stroke="#FFFFFF" fill="none" strokeOpacity={isEncoded ? '0.24' : '0.16'}>
        <circle cx="320" cy="116" r="88" strokeWidth="0.8" strokeDasharray="3 4" />
        <circle cx="320" cy="116" r="64" strokeWidth="1" />
        <circle cx="320" cy="116" r="38" strokeWidth="0.8" />
        <line x1="196" y1="116" x2="444" y2="116" strokeWidth="0.7" strokeOpacity="0.2" />
        <line x1="320" y1="20" x2="320" y2="212" strokeWidth="0.7" strokeOpacity="0.2" />
      </g>

      {/* Architectural Machined Aperture Geometry */}
      <g transform="translate(320, 116)">
        <polygon
          points="0,-54 47,-27 47,27 0,54 -47,27 -47,-27"
          fill={`url(#monolith-${variant})`}
          fillOpacity="0.24"
          stroke="#F4F4F5"
          strokeOpacity={isEncoded ? '0.72' : '0.52'}
          strokeWidth="1.2"
        />
        <polygon
          points="0,-32 28,-16 28,16 0,32 -28,16 -28,-16"
          fill="#09090B"
          fillOpacity="0.65"
          stroke="#E4E4E7"
          strokeOpacity="0.45"
          strokeWidth="1"
        />
        <circle
          cx="0"
          cy="0"
          r="9"
          fill={isEncoded ? '#F4F4F5' : '#A1A1AA'}
          fillOpacity="0.88"
        />
      </g>

      {/* Left Resolution Frequency Bars */}
      <g transform="translate(36, 72)" fill="#FFFFFF">
        {[14, 24, 38, 52, 34, 44, 28, 18].map((w, i) => (
          <rect
            key={i}
            x="0"
            y={i * 11}
            width={w}
            height="4"
            rx="1"
            fillOpacity={isEncoded ? 0.45 - i * 0.035 : 0.32 - i * 0.025}
          />
        ))}
      </g>

      {/* Right Sub-Pixel Calibration Blocks */}
      <g transform="translate(526, 72)" fill="#FFFFFF">
        {[46, 30, 56, 22, 40, 50, 26, 36].map((w, i) => (
          <rect
            key={i}
            x={58 - w}
            y={i * 11}
            width={w}
            height="4"
            rx="1"
            fillOpacity={isEncoded ? 0.5 - i * 0.035 : 0.34 - i * 0.025}
          />
        ))}
      </g>

      {/* Bottom 8-Step Luminance Calibration Wedge */}
      <g transform="translate(184, 206)">
        {[
          '#09090B',
          '#18181B',
          '#27272A',
          '#3F3F46',
          '#71717A',
          '#A1A1AA',
          '#D4D4D8',
          '#F4F4F5',
        ].map((shade, i) => (
          <rect
            key={shade}
            x={i * 34}
            y="0"
            width="32"
            height="10"
            rx="1.5"
            fill={shade}
            stroke="#FFFFFF"
            strokeOpacity="0.14"
            strokeWidth="0.6"
          />
        ))}
      </g>
    </svg>
  );
};

export const InteractiveBentoGrid: React.FC<InteractiveBentoGridProps> = ({
  onLaunch,
  onOpenCommandPalette,
}) => {
  const reducedMotion = useStatorReducedMotion();

  // Micro-Demo 1: Compression Split state
  const [codecFormat, setCodecFormat] = useState<DemoCodecFormat>('avif');
  const [splitPct, setSplitPct] = useState<number>(62);
  const [splitFocused, setSplitFocused] = useState<boolean>(false);
  const compression = computeSplitCompressionMetrics(codecFormat, splitPct);

  // Micro-Demo 2: EXIF Scrubber state
  const [exifScrubbed, setExifScrubbed] = useState<boolean>(false);
  const exifSummary = getExifScrubSummary(exifScrubbed);

  // Micro-Demo 3: Keyboard-First Command Strip state
  const [activeKeyId, setActiveKeyId] = useState<CommandStripKeyId>('cmd-k');
  const activeWorkflow =
    COMMAND_STRIP_WORKFLOWS.find((w) => w.id === activeKeyId) ?? COMMAND_STRIP_WORKFLOWS[0];

  return (
    <div className="mt-7 space-y-5">
      {/* ROW 1: Asymmetric 7 / 5 Split (Compression Split + EXIF Scrubber) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* CARD 1 (7 cols): Interactive Compression Split Card */}
        <article className="lg:col-span-7 rounded-xl bg-[var(--stator-surface)] p-5 sm:p-6 flex flex-col justify-between gap-4 stator-bento-card specular-card">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--stator-fg-muted)]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--stator-fg)]" strokeWidth={1.5} />
                <span>Interactive Compression Split</span>
              </div>
              <h3 className="text-[17px] font-semibold tracking-tight text-[var(--stator-fg)]">
                Inspect local AVIF &amp; WebP encoding before export
              </h3>
            </div>

            <SegmentedControl
              layoutId="bento-compression-codec"
              ariaLabel="Select target codec format"
              value={codecFormat}
              onChange={setCodecFormat}
              options={FORMAT_OPTIONS}
              size="xs"
            />
          </div>

          {/* Interactive Synthetic Calibration Plate with Draggable Curtain */}
          <div className="relative h-[210px] sm:h-[228px] rounded-lg border border-[var(--stator-border-strong)] bg-[#0E0E11] overflow-hidden select-none stator-well">
            {/* Base layer: Original PNG */}
            <div className="absolute inset-0">
              <SyntheticCalibrationPlate variant="original" />
            </div>

            {/* Clipped layer: Local AVIF / WebP */}
            <div
              className="absolute inset-0"
              style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            >
              <SyntheticCalibrationPlate variant="encoded" />
            </div>

            {/* Top corner readouts (rectangular monochrome labels, zero pill radii) */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-mono tabular-nums">
              <span className="px-2 py-1 rounded bg-[#09090B]/92 text-[#F4F4F5] border border-white/12 whitespace-nowrap">
                {compression.formatLabel} Q{compression.quality} ·{' '}
                <AnimatedNumber value={compression.outputKb} suffix=" KB" />
              </span>
              <span className="px-2 py-1 rounded bg-[#09090B]/92 text-[#B8B8C0] border border-white/10 whitespace-nowrap">
                Original PNG · {SYNTHETIC_SOURCE_KB.toLocaleString()} KB
              </span>
            </div>

            {/* Vertical Split Divider & Machined Rectangular Handle */}
            <div
              aria-hidden="true"
              style={{ left: `${splitPct}%` }}
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/85"
            >
              <div
                className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-9 rounded-md bg-[#F4F4F5] text-[#09090B] border border-black/25 shadow-md flex items-center justify-center transition-transform ${
                  splitFocused ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#09090B]' : ''
                }`}
              >
                <GripVertical className="w-3.5 h-3.5" strokeWidth={1.75} />
              </div>
            </div>

            {/* Accessible native range overlay for pointer & keyboard dragging */}
            <input
              type="range"
              min={10}
              max={90}
              step={1}
              value={splitPct}
              onChange={(e) => setSplitPct(Number(e.target.value))}
              onFocus={() => setSplitFocused(true)}
              onBlur={() => setSplitFocused(false)}
              aria-label="Drag compression comparison slider"
              className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
            />
          </div>

          {/* Live Animated Telemetry Footer */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div className="rounded-lg bg-[var(--stator-bg)] border border-[var(--stator-border)] px-3 py-2 stator-well">
              <div className="text-[10px] font-mono text-[var(--stator-fg-muted)]">
                Encoded Size
              </div>
              <div className="text-sm font-semibold font-mono tabular-nums text-[var(--stator-fg)] mt-0.5">
                <AnimatedNumber value={compression.outputKb} suffix=" KB" />
              </div>
            </div>
            <div className="rounded-lg bg-[var(--stator-bg)] border border-[var(--stator-border)] px-3 py-2 stator-well">
              <div className="text-[10px] font-mono text-[var(--stator-fg-muted)]">
                Compression Delta
              </div>
              <div className="text-sm font-semibold font-mono tabular-nums text-[var(--stator-success)] mt-0.5">
                <AnimatedNumber
                  value={compression.savedPct}
                  prefix="-"
                  suffix="%"
                  format={(n) => n.toFixed(1)}
                />
              </div>
            </div>
            <div className="rounded-lg bg-[var(--stator-bg)] border border-[var(--stator-border)] px-3 py-2 stator-well">
              <div className="text-[10px] font-mono text-[var(--stator-fg-muted)]">
                Structural SSIM
              </div>
              <div className="text-sm font-semibold font-mono tabular-nums text-[var(--stator-fg)] mt-0.5">
                <AnimatedNumber
                  value={compression.ssim}
                  format={(n) => n.toFixed(3)}
                />
              </div>
            </div>
          </div>
        </article>

        {/* CARD 2 (5 cols): Interactive EXIF Privacy Scrubber Card */}
        <article className="lg:col-span-5 rounded-xl bg-[var(--stator-surface)] p-5 sm:p-6 flex flex-col justify-between gap-4 stator-bento-card specular-card">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--stator-fg-muted)]">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--stator-fg)]" strokeWidth={1.5} />
                <span>EXIF Privacy Scrubber</span>
              </div>
              <span
                className={`text-[11px] font-mono tabular-nums font-medium ${
                  exifScrubbed ? 'text-[var(--stator-success)]' : 'text-[var(--stator-fg-muted)]'
                }`}
              >
                <AnimatedNumber value={exifSummary.remainingTags} />{' '}
                {exifScrubbed ? 'tags verified' : 'tags found'}
              </span>
            </div>
            <h3 className="text-[17px] font-semibold tracking-tight text-[var(--stator-fg)]">
              Strip GPS &amp; hardware fingerprints
            </h3>
          </div>

          {/* Sample EXIF Metadata Rows */}
          <div className="rounded-lg border border-[var(--stator-border)] bg-[var(--stator-bg)] divide-y divide-[var(--stator-border)] overflow-hidden stator-well">
            {SAMPLE_EXIF_ROWS.map((row, idx) => (
              <motion.div
                key={row.id}
                animate={
                  reducedMotion
                    ? undefined
                    : { opacity: exifScrubbed ? 0.72 : 1 }
                }
                transition={
                  reducedMotion
                    ? REDUCED_FADE
                    : { ...STATOR_SPRING.snappy, delay: idx * 0.03 }
                }
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px]"
              >
                <span className="font-medium text-[var(--stator-fg)] whitespace-nowrap">
                  {row.field}
                </span>
                <div className="min-w-0 text-right font-mono tabular-nums text-[11px]">
                  <AnimatePresence mode="wait" initial={false}>
                    {exifScrubbed ? (
                      <motion.span
                        key="clean"
                        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 3 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
                        transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
                        className="inline-flex items-center gap-1 text-[var(--stator-success)]"
                      >
                        <Check className="w-3 h-3 shrink-0" strokeWidth={2} />
                        <span>Stripped · 0 B</span>
                      </motion.span>
                    ) : (
                      <motion.span
                        key="raw"
                        initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 3 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
                        transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
                        className={`block truncate ${
                          row.sensitive
                            ? 'text-[var(--stator-danger)]'
                            : 'text-[var(--stator-fg-muted)]'
                        }`}
                      >
                        {row.rawValue}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            ))}
          </div>

          {/* Scrub Toggle Action + Residual Telemetry */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              Residual:{' '}
              <span className="text-[var(--stator-fg)] font-medium">
                <AnimatedNumber value={exifSummary.totalBytes} suffix=" B" />
              </span>
            </div>

            <Button
              variant={exifScrubbed ? 'secondary' : 'primary'}
              size="sm"
              onClick={() => {
                playUiSound(exifScrubbed ? 'tick' : 'success');
                setExifScrubbed((prev) => !prev);
              }}
              aria-pressed={exifScrubbed}
              className="px-3.5"
            >
              <MorphIcon iconKey={exifScrubbed ? 'scrubbed' : 'dirty'} className="w-3.5 h-3.5">
                {exifScrubbed ? (
                  <Check className="w-3.5 h-3.5 text-[var(--stator-success)]" strokeWidth={2} />
                ) : (
                  <ShieldAlert className="w-3.5 h-3.5" strokeWidth={1.6} />
                )}
              </MorphIcon>
              <span>{exifScrubbed ? '0 tags verified' : 'Scrub Metadata'}</span>
              {exifScrubbed && <RotateCcw className="w-3 h-3 opacity-65" strokeWidth={1.5} />}
            </Button>
          </div>
        </article>
      </div>

      {/* ROW 2: Asymmetric 8 / 4 Split (Keyboard-First Command Strip + Zero-Egress Boundary Tile) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* CARD 3 (8 cols): Keyboard-First Command Strip Card */}
        <article className="lg:col-span-8 rounded-xl bg-[var(--stator-surface)] p-5 sm:p-6 flex flex-col justify-between gap-4 stator-bento-card specular-card">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--stator-fg-muted)]">
                <Command className="w-3.5 h-3.5 text-[var(--stator-fg)]" strokeWidth={1.5} />
                <span>Keyboard-First Command Strip</span>
              </div>
              <h3 className="text-[17px] font-semibold tracking-tight text-[var(--stator-fg)]">
                Navigate tools, shuttle frames, and compare at keystroke speed
              </h3>
            </div>

            {/* Interactive Keycap Switcher Bar */}
            <div
              role="tablist"
              aria-label="Inspect Stator keyboard workflows"
              className="flex flex-wrap items-center gap-1.5"
            >
              {COMMAND_STRIP_WORKFLOWS.map((wf) => {
                const isSelected = wf.id === activeKeyId;
                return (
                  <motion.button
                    key={wf.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                    transition={STATOR_SPRING.tap}
                    onClick={() => {
                      playUiSound('tick');
                      setActiveKeyId(wf.id);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[var(--stator-surface-2)] border-[var(--stator-fg)]/55 text-[var(--stator-fg)]'
                        : 'bg-[var(--stator-bg)] border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:border-[var(--stator-border-control)]'
                    }`}
                  >
                    <Kbd size="xs">{wf.keycap}</Kbd>
                    <span className="hidden sm:inline">{wf.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Interactive Mini Command Palette Preview */}
          <div className="rounded-lg border border-[var(--stator-border-strong)] bg-[var(--stator-shell)] overflow-hidden stator-well">
            {/* Search input header */}
            <div className="px-3.5 py-2.5 border-b border-[var(--stator-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Search className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] shrink-0" strokeWidth={1.6} />
                <motion.span
                  key={activeWorkflow.id}
                  initial={reducedMotion ? { opacity: 0.7 } : { opacity: 0, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reducedMotion ? REDUCED_FADE : { duration: 0.14 }}
                  className="text-xs font-mono text-[var(--stator-fg)] truncate"
                >
                  {activeWorkflow.queryPreview}
                </motion.span>
              </div>
              <span className="text-[10px] font-mono text-[var(--stator-fg-muted)] whitespace-nowrap shrink-0">
                {activeWorkflow.workspaceLabel}
              </span>
            </div>

            {/* Workflow Command Rows */}
            <motion.div
              key={activeWorkflow.id}
              initial={reducedMotion ? { opacity: 0.7 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? REDUCED_FADE : { duration: 0.16 }}
              className="p-1.5 space-y-1"
            >
              {activeWorkflow.actions.map((action) => (
                <div
                  key={action.title}
                  className={`px-3 py-2 rounded-md flex items-center justify-between gap-3 ${
                    action.highlighted
                      ? 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border border-[var(--stator-border-strong)]'
                      : 'text-[var(--stator-fg-muted)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`text-[12.5px] font-medium truncate ${
                        action.highlighted ? 'text-[var(--stator-fg)]' : 'text-[var(--stator-fg)]/85'
                      }`}
                    >
                      {action.title}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--stator-fg-muted)] truncate">
                      {action.detail}
                    </div>
                  </div>
                  <Kbd size="xs">{action.shortcut}</Kbd>
                </div>
              ))}
            </motion.div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
            <p className="text-xs text-[var(--stator-fg-muted)] max-w-[54ch]">
              {activeWorkflow.summary}
            </p>
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                if (activeWorkflow.id === 'cmd-k' && onOpenCommandPalette) {
                  onOpenCommandPalette();
                } else {
                  onLaunch(activeWorkflow.launchTarget);
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--stator-fg)] stator-link-underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{activeWorkflow.launchLabel}</span>
              <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
          </div>
        </article>

        {/* CARD 4 (4 cols): Machined Local-First Boundary Summary Card */}
        <article className="lg:col-span-4 rounded-xl bg-[var(--stator-surface)] p-5 sm:p-6 flex flex-col justify-between gap-5 stator-bento-card specular-card">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--stator-fg-muted)]">
              <Lock className="w-3.5 h-3.5 text-[var(--stator-fg)]" strokeWidth={1.5} />
              <span>Zero-Upload Architecture</span>
            </div>

            <h3 className="text-[17px] font-semibold tracking-tight text-[var(--stator-fg)] leading-snug">
              Hardware-paced processing in one RAM session
            </h3>

            <p className="text-[13px] leading-relaxed text-[var(--stator-fg-muted)]">
              Move files between Compressor, Color Lab, Motion Lab, and PDF Toolkit via the Shared Media Tray with zero disk writes or uploads.
            </p>
          </div>

          <div className="space-y-3">
            <div className="rounded-lg border border-[var(--stator-border)] bg-[var(--stator-bg)] p-3 space-y-2 text-[11px] font-mono tabular-nums stator-well">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--stator-fg-muted)]">CSP Policy</span>
                <span className="text-[var(--stator-fg)]">connect-src &apos;self&apos; blob:</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--stator-fg-muted)]">Session Handoff</span>
                <span className="inline-flex items-center gap-1 text-[var(--stator-fg)]">
                  <HardDrive className="w-3 h-3 text-[var(--stator-fg-muted)]" strokeWidth={1.5} />
                  <span>Shared RAM Tray</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--stator-fg-muted)]">Network Egress</span>
                <span className="text-[var(--stator-success)]">0 B Uploaded</span>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                playUiSound('click');
                onLaunch({ kind: 'mode', mode: 'core' });
              }}
              className="w-full justify-between px-3.5 min-h-[38px]"
            >
              <span>Open Core Studio</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.6} />
            </Button>
          </div>
        </article>
      </div>
    </div>
  );
};
