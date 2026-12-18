import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import {
  REDUCED_FADE,
  STATOR_SPRING,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  disabled,
  children,
  ...rest
}) => {
  const reduced = useStatorReducedMotion();
  const sizeClass =
    size === 'xs'
      ? 'min-h-[30px] px-2.5 py-1 text-xs gap-1'
      : size === 'sm'
      ? 'min-h-[34px] px-3 py-1.5 text-xs gap-1.5'
      : 'min-h-[40px] px-4 py-2 text-[13px] gap-2';

  const variantClass =
    variant === 'primary'
      ? 'stator-btn-primary border'
      : variant === 'danger'
      ? 'bg-[var(--stator-danger-soft)] hover:bg-[var(--stator-danger)] hover:text-white text-[var(--stator-danger)] border border-[var(--stator-danger)]/30'
      : variant === 'ghost'
      ? 'bg-transparent hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] border border-transparent'
      : 'bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] stator-surface-elevated';

  return (
    <motion.button
      {...(rest as any)}
      disabled={disabled}
      whileTap={disabled || reduced ? undefined : { scale: 0.97 }}
      transition={STATOR_SPRING.tap}
      className={`inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out disabled:opacity-45 disabled:cursor-not-allowed disabled:pointer-events-none cursor-pointer ${sizeClass} ${variantClass} ${className}`}
    >
      {children}
    </motion.button>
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
  const reduced = useStatorReducedMotion();
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      whileTap={disabled || reduced ? undefined : { scale: 0.96 }}
      transition={STATOR_SPRING.tap}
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
        transition={reduced ? REDUCED_FADE : STATOR_SPRING.switchKnob}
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
    className={`bg-[var(--stator-surface)] rounded-xl ${
      elevated ? 'specular-card' : 'border border-[var(--stator-border)]'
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
 * Fluid, interruptible expanding panel with critically damped height/opacity transition.
 * Keeps overflow-hidden strictly during collapse/expand so focus rings stay crisp once settled.
 */
export const AccordionPanel: React.FC<AccordionPanelProps> = ({
  open,
  children,
  className = '',
}) => {
  const prefersReduced = useStatorReducedMotion();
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
              : { height: 0, opacity: 0 }
          }
          animate={
            prefersReduced
              ? { opacity: 1 }
              : { height: 'auto', opacity: 1 }
          }
          exit={
            prefersReduced
              ? { opacity: 0 }
              : { height: 0, opacity: 0 }
          }
          transition={
            prefersReduced
              ? REDUCED_FADE
              : STATOR_SPRING.panel
          }
          onAnimationComplete={() => {
            if (open) setSettledOpen(true);
          }}
          className={`${settledOpen ? 'overflow-visible' : 'overflow-hidden'} ${className}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export interface MorphIconProps {
  /** Changing this key smoothly swaps the rendered icon with zero layout shift */
  iconKey: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

/**
 * Zero-layout-shift icon swapper using AnimatePresence mode="popLayout" with subtle scale + opacity morph.
 */
export const MorphIcon: React.FC<MorphIconProps> = ({
  iconKey,
  icon,
  children,
  className = 'w-4 h-4',
}) => {
  const reduced = useStatorReducedMotion();
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      aria-hidden="true"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={iconKey}
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.72 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.72 }}
          transition={reduced ? REDUCED_FADE : STATOR_SPRING.tap}
          className="inline-flex items-center justify-center"
        >
          {icon ?? children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
};

export interface TwoStepConfirmButtonProps {
  defaultLabel: string;
  confirmLabel?: string;
  onConfirm: () => void | Promise<void>;
  timeoutMs?: number;
  variant?: 'danger' | 'secondary' | 'ghost';
  size?: 'xs' | 'sm' | 'md';
  icon?: React.ReactNode;
  confirmIcon?: React.ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  fullWidth?: boolean;
}

/**
 * Inline two-step directional confirmation button for destructive actions.
 * Transitions smoothly from default state to a high-contrast confirm state with auto-reset timeout and Escape cancel.
 */
export const TwoStepConfirmButton: React.FC<TwoStepConfirmButtonProps> = ({
  defaultLabel,
  confirmLabel = 'Confirm',
  onConfirm,
  timeoutMs = 3800,
  variant = 'danger',
  size = 'sm',
  icon,
  confirmIcon,
  disabled = false,
  ariaLabel,
  className = '',
  fullWidth = false,
}) => {
  const reduced = useStatorReducedMotion();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const containerRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);

  const disarm = () => {
    setArmed(false);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!armed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        disarm();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        disarm();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [armed]);

  const handleClick = async () => {
    if (disabled || busy) return;
    if (!armed) {
      playUiSound('tick');
      setArmed(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setArmed(false), timeoutMs);
      return;
    }
    disarm();
    playUiSound('click');
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  const sizeClass =
    size === 'xs'
      ? 'h-7 px-2.5 text-[11px] gap-1.5'
      : size === 'sm'
      ? 'h-8 px-3 text-xs gap-1.5'
      : 'h-9 px-3.5 text-xs gap-2';

  const idleVariantClass =
    variant === 'danger'
      ? 'bg-[var(--stator-danger-soft)] hover:bg-[var(--stator-danger)]/15 text-[var(--stator-danger)] border border-[var(--stator-danger)]/35'
      : variant === 'ghost'
      ? 'bg-transparent hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] border border-[var(--stator-border)]'
      : 'bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border border-[var(--stator-border-control)]';

  const armedClass =
    'bg-[#9B2C3E] hover:bg-[#822333] text-white border border-transparent stator-surface-elevated';

  return (
    <motion.button
      ref={containerRef}
      type="button"
      layout={!reduced}
      disabled={disabled || busy}
      whileTap={disabled || busy || reduced ? undefined : { scale: 0.97 }}
      transition={STATOR_SPRING.snappy}
      onClick={() => void handleClick()}
      aria-label={ariaLabel || (armed ? `${confirmLabel} (click again to execute)` : defaultLabel)}
      aria-live="polite"
      className={`relative overflow-hidden inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${sizeClass} ${
        armed ? armedClass : idleVariantClass
      } ${fullWidth ? 'w-full' : ''} ${className}`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {armed ? (
          <motion.span
            key="armed"
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: 8 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: -8 }}
            transition={reduced ? REDUCED_FADE : STATOR_SPRING.snappy}
            className="inline-flex items-center gap-1.5 relative z-10"
          >
            {confirmIcon ?? <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            <span>{confirmLabel}</span>
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: -8 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, x: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, x: 8 }}
            transition={reduced ? REDUCED_FADE : STATOR_SPRING.snappy}
            className="inline-flex items-center gap-1.5 relative z-10"
          >
            {icon}
            <span>{defaultLabel}</span>
          </motion.span>
        )}
      </AnimatePresence>

      {armed && (
        <motion.span
          key="confirm-drain"
          aria-hidden="true"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: timeoutMs / 1000, ease: 'linear' }}
          className="absolute bottom-0 left-0 right-0 h-[2px] origin-left bg-white/55 pointer-events-none"
        />
      )}
    </motion.button>
  );
};

export interface UndoToastProps {
  toastId: string | number;
  message: string;
  isError?: boolean;
  canUndo?: boolean;
  undoLabel?: string;
  durationMs?: number;
  onUndo?: () => void;
  onDismiss: () => void;
}

/**
 * Slide-in Monochrome Luxe feedback toast with live drained progress hairline and one-click Undo action.
 */
export const UndoToast: React.FC<UndoToastProps> = ({
  toastId,
  message,
  isError = false,
  canUndo = false,
  undoLabel = 'Undo',
  durationMs = 4500,
  onUndo,
  onDismiss,
}) => {
  const reduced = useStatorReducedMotion();

  return (
    <motion.div
      key={toastId}
      role="status"
      aria-live="polite"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.97 }}
      animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
      transition={reduced ? REDUCED_FADE : STATOR_SPRING.panel}
      className="relative overflow-hidden bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-4 py-2.5 rounded-lg stator-modal-sheet border border-[var(--stator-border-strong)]/40 text-xs font-medium flex items-center gap-3 max-w-[92vw] sm:max-w-lg"
    >
      <motion.div
        animate={!reduced && isError ? { x: [0, -5, 4, -3, 2, 0] } : { x: 0 }}
        transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
        className="flex items-center gap-3 min-w-0"
      >
        <span className="leading-snug truncate">{message}</span>
        {canUndo && onUndo && (
          <motion.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.95 }}
            transition={STATOR_SPRING.tap}
            onClick={() => {
              playUiSound('click');
              onUndo();
            }}
            className="h-6 px-2 rounded bg-[var(--stator-cta-fg)] text-[var(--stator-cta-bg)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:opacity-90 shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{undoLabel}</span>
          </motion.button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="opacity-70 hover:opacity-100 cursor-pointer shrink-0 p-0.5 rounded"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </motion.div>

      <motion.span
        key={`drain-${toastId}`}
        aria-hidden="true"
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: Math.max(0.5, durationMs / 1000), ease: 'linear' }}
        className="absolute bottom-0 left-0 right-0 h-[2px] origin-left bg-[var(--stator-cta-fg)]/45 pointer-events-none"
      />
    </motion.div>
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
 * Sliding segmented control with <LayoutGroup>-isolated snappy spring indicator and tactile press detent.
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
  const reduced = useStatorReducedMotion();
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
    <LayoutGroup id={`stator-seg-${layoutId}`}>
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
            <motion.button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={opt.ariaLabel}
              title={opt.title}
              disabled={opt.disabled}
              whileTap={opt.disabled || reduced ? undefined : { scale: 0.97 }}
              transition={STATOR_SPRING.tap}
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
                  transition={reduced ? REDUCED_FADE : STATOR_SPRING.snappy}
                  aria-hidden="true"
                  className={`absolute inset-0 rounded-md ${activePillTone}`}
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">{opt.label}</span>
            </motion.button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

export interface ScrollableTabStripProps {
  children: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

/**
 * Full-width secondary tab strip container with overflow detection, subtle edge fade gradients,
 * and clickable left/right chevron buttons so lab tabs are never silently clipped off-screen.
 */
export const ScrollableTabStrip: React.FC<ScrollableTabStripProps> = ({
  children,
  ariaLabel = 'Scrollable tabs',
  className = '',
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = () => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  };

  useEffect(() => {
    updateScrollState();
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => updateScrollState());
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    window.addEventListener('resize', updateScrollState);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, []);

  const nudge = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    playUiSound('tick');
    el.scrollBy({ left: dir * 220, behavior: 'smooth' });
  };

  return (
    <div
      data-testid="scrollable-tab-strip"
      aria-label={ariaLabel}
      className={`relative w-full min-w-0 flex items-center ${className}`}
    >
      {canScrollLeft && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 bottom-0 w-10 z-10 bg-gradient-to-r from-[var(--stator-bg)] via-[var(--stator-bg)]/85 to-transparent"
          />
          <button
            type="button"
            onClick={() => nudge(-1)}
            aria-label="Scroll tabs left"
            className="absolute left-0.5 z-20 h-7 w-7 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] inline-flex items-center justify-center shadow-xs cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      <div
        ref={scrollerRef}
        onScroll={updateScrollState}
        className="w-full overflow-x-auto no-scrollbar pb-0.5"
      >
        <div className="inline-flex min-w-max">{children}</div>
      </div>

      {canScrollRight && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-0 w-10 z-10 bg-gradient-to-l from-[var(--stator-bg)] via-[var(--stator-bg)]/85 to-transparent"
          />
          <button
            type="button"
            onClick={() => nudge(1)}
            aria-label="Scroll tabs right"
            className="absolute right-0.5 z-20 h-7 w-7 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] inline-flex items-center justify-center shadow-xs cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
};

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
  const reduced = useStatorReducedMotion();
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
        transition={reduced ? REDUCED_FADE : STATOR_SPRING.progress}
      />
    </div>
  );
};

export interface AnimatedNumberProps {
  value: number;
  format?: (val: number) => string;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

/**
 * Tabular-nums counter spring-interpolated via useSpring + useTransform.
 * Snaps immediately when OS or Stator reduced motion is active.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  format = (n) => String(Math.round(n)),
  prefix = '',
  suffix = '',
  className = '',
}) => {
  const prefersReduced = useStatorReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const mv = useMotionValue(safeValue);
  const spring = useSpring(mv, STATOR_SPRING.counter);
  const formattedMv = useTransform(spring, (latest) => format(latest));
  const [rendered, setRendered] = useState<string>(() => format(safeValue));
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    if (prefersReduced) {
      mv.jump(safeValue);
      spring.jump(safeValue);
      setRendered(formatRef.current(safeValue));
      return;
    }
    mv.set(safeValue);
  }, [safeValue, prefersReduced, mv, spring]);

  useEffect(() => {
    if (prefersReduced) return;
    const unsub = formattedMv.on('change', (latest) => {
      setRendered(latest);
    });
    return () => unsub();
  }, [formattedMv, prefersReduced]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {rendered}
      {suffix}
    </span>
  );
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
  const prefersReduced = useStatorReducedMotion();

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
            ? REDUCED_FADE
            : { duration: 0.26, ease: [0.22, 1, 0.36, 1] }
        }
      />
    </svg>
  );
};

export interface KbdProps extends React.HTMLAttributes<HTMLElement> {
  size?: 'xs' | 'sm';
  tone?: 'default' | 'darkStage' | 'inverted';
}

/**
 * Machined monospace keyboard keycap with crisp hairline border, specular top edge,
 * and subtle physical bottom rim.
 */
export const Kbd: React.FC<KbdProps> = ({
  size = 'sm',
  tone = 'default',
  className = '',
  children,
  ...rest
}) => {
  const sizeClass =
    size === 'xs'
      ? 'h-[18px] min-w-[18px] px-1 text-[10px]'
      : 'h-[20px] min-w-[20px] px-1.5 text-[11px]';

  const toneClass =
    tone === 'darkStage'
      ? 'stator-kbd-darkstage text-[#E4E4E7]'
      : tone === 'inverted'
      ? 'bg-[var(--stator-cta-fg)]/12 border border-[var(--stator-cta-fg)]/25 border-b-[2px] text-[var(--stator-cta-fg)]'
      : 'stator-kbd text-[var(--stator-fg-muted)]';

  return (
    <kbd
      {...rest}
      className={`inline-flex items-center justify-center rounded-[5px] font-mono font-medium leading-none tracking-tight tabular-nums select-none whitespace-nowrap shrink-0 ${sizeClass} ${toneClass} ${className}`}
    >
      {children}
    </kbd>
  );
};

export { Check };
