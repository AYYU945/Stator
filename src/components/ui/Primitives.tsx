import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { STATOR_SPRING, STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const sizeClass =
    size === 'xs'
      ? 'min-h-[30px] px-2.5 py-1 text-xs gap-1'
      : size === 'sm'
      ? 'min-h-[34px] px-3 py-1.5 text-xs gap-1.5'
      : 'min-h-[40px] px-4 py-2 text-[13px] gap-2';

  const variantClass =
    variant === 'primary'
      ? 'bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] border border-transparent stator-surface-elevated'
      : variant === 'danger'
      ? 'bg-[var(--stator-danger-soft)] hover:bg-[var(--stator-danger)] hover:text-white text-[var(--stator-danger)] border border-[var(--stator-danger)]/30'
      : variant === 'ghost'
      ? 'bg-transparent hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] border border-transparent'
      : 'bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] stator-surface-elevated';

  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap shrink-0 transition-all duration-150 ease-out active:scale-[0.985] disabled:opacity-45 disabled:cursor-not-allowed disabled:pointer-events-none cursor-pointer ${sizeClass} ${variantClass} ${className}`}
    >
      {children}
    </button>
  );
};

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  title?: string;
  silent?: boolean;
  disabled?: boolean;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  ariaLabel,
  title,
  silent = false,
  disabled = false,
}) => {
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      onClick={() => {
        if (disabled) return;
        if (!silent) playUiSound('tick');
        onChange(!checked);
      }}
      className={`w-10 h-[22px] rounded-full p-0.5 transition-colors duration-200 ease-out cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0 flex items-center border ${
        checked
          ? 'justify-end bg-[var(--stator-cta-bg)] border-[var(--stator-cta-bg)]'
          : 'justify-start bg-[var(--stator-surface-2)] border-[var(--stator-border-control)]'
      }`}
    >
      <motion.span
        layout
        transition={STATOR_SPRING.switchKnob}
        aria-hidden="true"
        className={`w-4 h-4 rounded-full shadow-xs block ${
          checked ? 'bg-[var(--stator-cta-fg)]' : 'bg-[var(--stator-fg-muted)]'
        }`}
      />
    </motion.button>
  );
};

export interface SurfaceProps {
  children: React.ReactNode;
  className?: string;
  elevated?: boolean;
}

export const Surface: React.FC<SurfaceProps> = ({
  children,
  className = '',
  elevated = true,
}) => (
  <div
    className={`bg-[var(--stator-surface)] border border-[var(--stator-border)] rounded-xl ${
      elevated ? 'stator-surface-elevated' : ''
    } ${className}`}
  >
    {children}
  </div>
);

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  action,
  className = '',
}) => (
  <div className={`flex flex-wrap items-baseline justify-between gap-2 ${className}`}>
    <div className="min-w-0">
      <h3 className="text-[17px] sm:text-[18px] font-medium tracking-tight text-[var(--stator-fg)]">
        {title}
      </h3>
      {subtitle && (
        <p className="text-[13px] text-[var(--stator-fg-muted)] mt-0.5">{subtitle}</p>
      )}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export interface AccordionPanelProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth grid-template-rows + opacity disclosure container (220ms).
 * Keeps overflow-hidden strictly during collapse/expand so focus rings stay crisp once settled.
 */
export const AccordionPanel: React.FC<AccordionPanelProps> = ({
  open,
  children,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const [settledOpen, setSettledOpen] = useState(open);

  useEffect(() => {
    if (!open) {
      setSettledOpen(false);
    } else if (prefersReduced) {
      setSettledOpen(true);
    }
  }, [open, prefersReduced]);

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={
            prefersReduced
              ? { opacity: 0 }
              : { gridTemplateRows: '0fr', opacity: 0 }
          }
          animate={
            prefersReduced
              ? { opacity: 1 }
              : { gridTemplateRows: '1fr', opacity: 1 }
          }
          exit={
            prefersReduced
              ? { opacity: 0 }
              : { gridTemplateRows: '0fr', opacity: 0 }
          }
          transition={
            prefersReduced
              ? { duration: 0.06, ease: 'linear' }
              : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }
          }
          onAnimationComplete={() => {
            if (open) setSettledOpen(true);
          }}
          className={`grid ${className}`}
        >
          <div className={settledOpen ? 'min-h-0 overflow-visible' : 'min-h-0 overflow-hidden'}>
            {children}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  layoutId: string;
  ariaLabel?: string;
  size?: 'xs' | 'sm' | 'md';
  tone?: 'surface' | 'darkStage';
  fullWidth?: boolean;
  className?: string;
}

/**
 * Sliding segmented control with tactile spring indicator and subtle optional tick cue.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  ariaLabel,
  size = 'sm',
  tone = 'surface',
  fullWidth = false,
  className = '',
}: SegmentedControlProps<T>) {
  const padClass =
    size === 'xs'
      ? 'h-6 px-2 text-[11px]'
      : size === 'md'
      ? 'h-9 px-3.5 text-xs'
      : 'h-7 px-2.5 text-xs';

  const containerTone =
    tone === 'darkStage'
      ? 'bg-[#18191B] border-[#313338]'
      : 'bg-[var(--stator-surface-2)] border-[var(--stator-border)]';

  const activePillTone =
    tone === 'darkStage'
      ? 'bg-[#292A2D] shadow-xs'
      : 'bg-[var(--stator-cta-bg)] stator-surface-elevated';

  const activeTextTone =
    tone === 'darkStage' ? 'text-white' : 'text-[var(--stator-cta-fg)]';

  const inactiveTextTone =
    tone === 'darkStage'
      ? 'text-[#A0A3A9] hover:text-white'
      : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center p-0.5 rounded-lg border ${containerTone} ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={opt.ariaLabel}
            title={opt.title}
            disabled={opt.disabled}
            onClick={() => {
              if (!isActive) {
                playUiSound('tick');
                onChange(opt.value);
              }
            }}
            className={`relative rounded-md font-medium transition-colors duration-150 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${padClass} ${
              fullWidth ? 'flex-1' : ''
            } ${isActive ? activeTextTone : inactiveTextTone}`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={STATOR_SPRING.tactile}
                aria-hidden="true"
                className={`absolute inset-0 rounded-md ${activePillTone}`}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface PrecisionSliderProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'value'> {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  defaultValueForReset?: number;
  label?: string;
  unit?: string;
  formatValue?: (val: number) => string;
}

function formatSliderNumber(val: number, step: number): string {
  if (!Number.isFinite(val)) return '0';
  const stepStr = String(step);
  const dotIdx = stepStr.indexOf('.');
  const decimals = dotIdx >= 0 ? Math.min(3, stepStr.length - dotIdx - 1) : 0;
  return decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
}

/**
 * Precision range slider with live active fill track (--slider-pct), floating value bubble
 * while dragging, discoverable double-click / one-click reset, and subtle acoustic detent.
 */
export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  value,
  min,
  max,
  step = 1,
  onChange,
  defaultValueForReset,
  label,
  unit,
  formatValue,
  className = '',
  style,
  onPointerDown,
  onPointerUp,
  onDoubleClick,
  ...rest
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [justReset, setJustReset] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  const span = Math.max(0.0001, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  const canReset =
    typeof defaultValueForReset === 'number' && Math.abs(value - defaultValueForReset) > 1e-6;

  const formatted = formatValue
    ? formatValue(value)
    : `${formatSliderNumber(value, step)}${unit ?? ''}`;

  const triggerReset = () => {
    if (!canReset || typeof defaultValueForReset !== 'number') return;
    playUiSound('click');
    onChange(defaultValueForReset);
    setJustReset(true);
    if (resetTimerRef.current) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => setJustReset(false), 320);
  };

  const resetTitle =
    rest.title ??
    (typeof defaultValueForReset === 'number'
      ? `Double-click to reset (${formatSliderNumber(defaultValueForReset, step)}${unit ?? ''})`
      : undefined);

  const sliderInput = (
    <div className={`relative flex items-center ${label ? 'w-full' : ''}`}>
      <AnimatePresence>
        {isDragging && (
          <motion.span
            aria-hidden="true"
            initial={{ opacity: 0, y: 4, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 3, scale: 0.95 }}
            transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
            style={{ left: `clamp(16px, ${pct.toFixed(1)}%, calc(100% - 16px))` }}
            className="pointer-events-none absolute -top-7 -translate-x-1/2 z-20 px-1.5 py-0.5 rounded bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] text-[10px] font-mono tabular-nums whitespace-nowrap shadow-sm"
          >
            {formatted}
          </motion.span>
        )}
      </AnimatePresence>
      <input
        {...rest}
        title={resetTitle}
        aria-label={rest['aria-label'] ?? label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={(e) => {
          setIsDragging(true);
          onPointerDown?.(e);
        }}
        onPointerUp={(e) => {
          setIsDragging(false);
          playUiSound('tick');
          onPointerUp?.(e);
        }}
        onPointerCancel={() => setIsDragging(false)}
        onBlur={() => setIsDragging(false)}
        onDoubleClick={(e) => {
          triggerReset();
          onDoubleClick?.(e);
        }}
        style={
          {
            ...style,
            '--slider-pct': `${pct.toFixed(2)}%`,
          } as React.CSSProperties
        }
        className={`stator-slider ${label ? 'w-full' : ''} ${className}`}
      />
    </div>
  );

  if (!label) {
    return sliderInput;
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-[var(--stator-fg-muted)] truncate">{label}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {canReset && (
            <button
              type="button"
              onClick={triggerReset}
              title={`Reset ${label} to default`}
              aria-label={`Reset ${label} to default`}
              className="text-[10px] font-mono text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] px-1 rounded hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
            >
              ↺
            </button>
          )}
          <span
            className={`font-mono tabular-nums px-1 rounded transition-colors duration-200 ${
              justReset
                ? 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)]'
                : 'text-[var(--stator-fg)]'
            }`}
          >
            {formatted}
          </span>
        </div>
      </div>
      {sliderInput}
    </div>
  );
};

export interface ProgressBarProps {
  /** Progress percentage from 0 to 100 */
  percent: number;
  active?: boolean;
  tone?: 'default' | 'success';
  heightClass?: string;
  className?: string;
}

/**
 * Spring-interpolated monochrome progress bar with subtle active shimmer.
 */
export const ProgressBar: React.FC<ProgressBarProps> = ({
  percent,
  active = false,
  tone = 'default',
  heightClass = 'h-1.5',
  className = '',
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const fillClass =
    tone === 'success' ? 'bg-[var(--stator-success)]' : 'bg-[var(--stator-cta-bg)]';

  return (
    <div
      className={`relative w-full ${heightClass} rounded-full bg-[var(--stator-surface-2)] border border-[var(--stator-border)]/70 overflow-hidden ${className}`}
    >
      <motion.div
        className={`relative h-full w-full origin-left rounded-full overflow-hidden ${fillClass} ${
          active && clamped < 100 ? 'stator-progress-shimmer' : ''
        }`}
        initial={false}
        animate={{ scaleX: clamped / 100 }}
        transition={STATOR_SPRING.progress}
      />
    </div>
  );
};

export interface AnimatedNumberProps {
  value: number;
  format?: (val: number) => string;
  durationMs?: number;
  className?: string;
}

/**
 * Smoothly interpolates numeric readouts (byte savings, percentages, counters) in tabular-nums.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  format = (n) => String(Math.round(n)),
  durationMs = 360,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const prevRef = useRef<number>(value);

  useEffect(() => {
    const startVal = prevRef.current;
    const endVal = value;
    if (prefersReduced || Math.abs(endVal - startVal) < 0.01) {
      prevRef.current = endVal;
      setDisplayValue(endVal);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const current = startVal + (endVal - startVal) * eased;
      setDisplayValue(current);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = endVal;
        setDisplayValue(endVal);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs, prefersReduced]);

  return <span className={`tabular-nums ${className}`}>{format(displayValue)}</span>;
};

export interface AnimatedCheckmarkProps {
  className?: string;
}

/**
 * Crisp SVG path-drawn completion checkmark for finished conversions and saved states.
 * Respects reduced motion by skipping SVG path stroke animation.
 */
export const AnimatedCheckmark: React.FC<AnimatedCheckmarkProps> = ({
  className = 'w-3.5 h-3.5',
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <motion.path
        d="M3.2 8.4L6.5 11.7L12.8 4.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={prefersReduced ? { pathLength: 1, opacity: 0 } : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={
          prefersReduced
            ? { duration: 0.06, ease: 'linear' }
            : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
        }
      />
    </svg>
  );
};
