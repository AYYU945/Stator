import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useScroll,
  useSpring,
} from 'motion/react';
import { ArrowUp, Check, Copy, Loader2 } from 'lucide-react';
import {
  REDUCED_FADE,
  STATOR_EASE,
  STATOR_SPRING,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { AnimatedCheckmark, AnimatedNumber, MorphIcon } from './Primitives.tsx';

/* ============================================================================
   1. PAGE TRANSITIONS & BRIEF SESSION-ONCE BOOT SCREEN
   ============================================================================ */

export interface BootLoadingScreenProps {
  disabled?: boolean;
}

export const BootLoadingScreen: React.FC<BootLoadingScreenProps> = () => null;

export interface RouteTransitionProps {
  routeKey: string;
  direction?: number;
  className?: string;
  children: React.ReactNode;
}

/**
 * Fast, non-blocking route transition without exit-blocking dead time.
 */
export const RouteTransition: React.FC<RouteTransitionProps> = ({
  routeKey,
  direction = 0,
  className = '',
  children,
}) => {
  const prefersReduced = useStatorReducedMotion();
  const offsetX = prefersReduced ? 0 : direction === 0 ? 0 : direction > 0 ? 10 : -10;
  const offsetY = prefersReduced ? 0 : direction === 0 ? 6 : 0;

  return (
    <motion.div
      key={routeKey}
      initial={{ opacity: 0, x: offsetX, y: offsetY }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={prefersReduced ? REDUCED_FADE : STATOR_SPRING.snappy}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export interface TabPanelTransitionProps {
  activeKey: string;
  direction?: number;
  className?: string;
  children: React.ReactNode;
}

/**
 * Context-aware directional left/right spring slide for Lab & Inspector tabs.
 * Interruptible on rapid clicks; collapses to 100ms opacity fade under reduced motion.
 */
export const TabPanelTransition: React.FC<TabPanelTransitionProps> = ({
  activeKey,
  direction = 1,
  className = '',
  children,
}) => {
  const prefersReduced = useStatorReducedMotion();
  const nudgeX = prefersReduced ? 0 : direction >= 0 ? 12 : -12;

  return (
    <motion.div
      key={activeKey}
      initial={{ opacity: 0, x: nudgeX }}
      animate={{ opacity: 1, x: 0 }}
      transition={prefersReduced ? REDUCED_FADE : STATOR_SPRING.snappy}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/* ============================================================================
   2. NAVIGATION & SCROLL PROGRESS
   ============================================================================ */

/**
 * Hairline SectionProgress indicator reading vertical scroll progress cleanly via GPU scaleX.
 */
export const SectionProgressBar: React.FC<{ className?: string }> = ({ className = '' }) => {
  const prefersReduced = useStatorReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 260, damping: 32, restDelta: 0.001 });
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const check = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setHasOverflow(scrollable > 120);
    };
    check();
    window.addEventListener('resize', check, { passive: true });
    const observer = new ResizeObserver(check);
    observer.observe(document.body);
    return () => {
      window.removeEventListener('resize', check);
      observer.disconnect();
    };
  }, []);

  if (prefersReduced || !hasOverflow) return null;

  return (
    <div
      aria-hidden="true"
      className={`sticky top-14 left-0 right-0 h-[2px] z-20 pointer-events-none bg-transparent ${className}`}
    >
      <motion.div
        style={{ scaleX }}
        className="h-full w-full origin-left bg-[var(--stator-fg)]/35"
      />
    </div>
  );
};

/**
 * Passive scroll threshold hook for NavbarBlurOnScroll and BackToTopReveal without re-rendering per pixel.
 */
export function useScrollPast(thresholdPx = 12): boolean {
  const [past, setPast] = useState(false);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const next = window.scrollY > thresholdPx;
      setPast((prev) => (prev === next ? prev : next));
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [thresholdPx]);

  return past;
}

/* ============================================================================
   3. HERO SECTION & WORD-BY-WORD REVEAL
   ============================================================================ */

const revealedHeroSessions = new Set<string>();

export interface HeroWordRevealProps {
  text: string;
  className?: string;
  as?: 'h1' | 'h2' | 'h3';
  oncePerSessionKey?: string;
}

export const HeroWordReveal: React.FC<HeroWordRevealProps> = ({
  text,
  className = '',
  as = 'h2',
  oncePerSessionKey,
}) => {
  const prefersReduced = useStatorReducedMotion();
  const alreadyRevealedRef = useRef<boolean>(
    Boolean(oncePerSessionKey && revealedHeroSessions.has(oncePerSessionKey))
  );

  useEffect(() => {
    if (oncePerSessionKey) {
      revealedHeroSessions.add(oncePerSessionKey);
    }
  }, [oncePerSessionKey]);

  const words = text.split(' ');
  const Tag = as;

  if (prefersReduced) {
    return <Tag className={className}>{text}</Tag>;
  }

  if (alreadyRevealedRef.current) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.14, ease: STATOR_EASE }}
      >
        <Tag className={className} style={{ textWrap: 'balance' }}>
          {text}
        </Tag>
      </motion.div>
    );
  }

  return (
    <Tag className={className} style={{ textWrap: 'balance' }}>
      {words.map((word, idx) => (
        <React.Fragment key={`${word}-${idx}`}>
          <span className="inline-block overflow-hidden align-bottom">
            <motion.span
              className="inline-block"
              initial={{ y: '100%', opacity: 0 }}
              animate={{ y: '0%', opacity: 1 }}
              transition={{
                duration: 0.34,
                ease: STATOR_EASE,
                delay: Math.min(idx, 6) * 0.036,
              }}
            >
              {word}
            </motion.span>
          </span>
          {idx < words.length - 1 ? ' ' : null}
        </React.Fragment>
      ))}
    </Tag>
  );
};

/* ============================================================================
   4. SCROLL ANIMATIONS (ZERO-LATENCY ABOVE THE FOLD)
   ============================================================================ */

export type ScrollRevealVariant =
  | 'fadeUp'
  | 'fadeDown'
  | 'slideLeft'
  | 'slideRight'
  | 'scaleIn'
  | 'blurReveal';

export interface ScrollRevealProps {
  children: React.ReactNode;
  variant?: ScrollRevealVariant;
  delay?: number;
  className?: string;
}

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  variant = 'fadeUp',
  delay = 0,
  className = '',
}) => {
  const prefersReduced = useStatorReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  const initialMap: Record<ScrollRevealVariant, Record<string, number | string>> = {
    fadeUp: { opacity: 0, y: 12 },
    fadeDown: { opacity: 0, y: -10 },
    slideLeft: { opacity: 0, x: -14 },
    slideRight: { opacity: 0, x: 14 },
    scaleIn: { opacity: 0, scale: 0.97 },
    blurReveal: { opacity: 0, y: 8, filter: 'blur(4px)' },
  };

  return (
    <motion.div
      initial={initialMap[variant]}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1, filter: 'blur(0px)' }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.32, ease: STATOR_EASE, delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

/* ============================================================================
   5. BUTTONS & INTERACTIONS (TACTILE CTA & MORPHING COPY FEEDBACK)
   ============================================================================ */

export interface MagneticCtaProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  strength?: number;
  lightSweep?: boolean;
  ripple?: boolean;
  children: React.ReactNode;
}

/**
 * Tactile primary CTA with crisp spring press detent (zero cursor-following pull).
 */
export const MagneticCta: React.FC<MagneticCtaProps> = ({
  className = '',
  disabled,
  children,
  ...rest
}) => {
  const prefersReduced = useStatorReducedMotion();

  return (
    <motion.button
      disabled={disabled}
      whileTap={disabled || prefersReduced ? undefined : { scale: 0.97 }}
      transition={STATOR_SPRING.tap}
      className={`relative overflow-hidden ${className}`}
      {...(rest as any)}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2">{children}</span>
    </motion.button>
  );
};

export interface CopyFeedbackButtonProps {
  textToCopy: string;
  label?: string;
  copiedLabel?: string;
  onCopied?: () => void;
  className?: string;
  size?: 'xs' | 'sm';
}

/**
 * Unified CopyFeedback button using zero-layout-shift <MorphIcon> and tactile spring press.
 */
export const CopyFeedbackButton: React.FC<CopyFeedbackButtonProps> = ({
  textToCopy,
  label = 'Copy',
  copiedLabel = 'Copied',
  onCopied,
  className = '',
  size = 'xs',
}) => {
  const reduced = useStatorReducedMotion();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      playUiSound('success');
      setCopied(true);
      onCopied?.();
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      playUiSound('subtleError');
    }
  };

  const sizeClass = size === 'xs' ? 'h-7 px-2.5 text-[11px] gap-1.5' : 'h-8 px-3 text-xs gap-1.5';

  return (
    <motion.button
      type="button"
      whileTap={reduced ? undefined : { scale: 0.97 }}
      transition={STATOR_SPRING.tap}
      onClick={() => void handleCopy()}
      className={`inline-flex items-center justify-center rounded-lg border font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
        copied
          ? 'bg-[var(--stator-success-soft)] border-[var(--stator-success)]/40 text-[var(--stator-success)]'
          : 'bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border-[var(--stator-border-control)] text-[var(--stator-fg)]'
      } ${sizeClass} ${className}`}
    >
      <MorphIcon iconKey={copied ? 'check' : 'copy'} className="w-3 h-3">
        {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      </MorphIcon>
      <span>{copied ? copiedLabel : label}</span>
    </motion.button>
  );
};

/* ============================================================================
   6. CARDS & COMPONENTS (STATIC SPECULAR HOVER + ERROR SHAKE)
   ============================================================================ */

export interface InteractiveCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  enableGlow?: boolean;
  hoverLift?: boolean;
}

export const InteractiveCard: React.FC<InteractiveCardProps> = ({
  children,
  hoverLift = true,
  className = '',
  ...rest
}) => {
  return (
    <div
      className={`${
        hoverLift ? 'stator-bento-card' : 'stator-surface-elevated'
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

export interface ErrorShakeBoxProps {
  shakeKey: string | number | null | undefined;
  className?: string;
  children: React.ReactNode;
}

export const ErrorShakeBox: React.FC<ErrorShakeBoxProps> = ({
  shakeKey,
  className = '',
  children,
}) => {
  const prefersReduced = useStatorReducedMotion();
  return (
    <motion.div
      key={shakeKey ?? 'idle'}
      animate={
        !prefersReduced && shakeKey
          ? { x: [0, -6, 5, -4, 2, 0] }
          : { x: 0 }
      }
      transition={{ duration: 0.34, ease: STATOR_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const FilmNoiseOverlay: React.FC = () => null;

/* ============================================================================
   8. STATISTICS & NUMERIC COUNTERS
   ============================================================================ */

export const NumberRoll = AnimatedNumber;

/* ============================================================================
   9. LOADING & FEEDBACK (SKELETON PULSE & WORKSPACE SKELETON)
   ============================================================================ */

export interface SkeletonPulseProps {
  className?: string;
}

export const SkeletonPulse: React.FC<SkeletonPulseProps> = ({ className = 'h-4 w-full' }) => (
  <div aria-hidden="true" className={`stator-skeleton rounded-md ${className}`} />
);

export const WorkspaceSkeleton: React.FC<{ label?: string }> = ({ label = 'Preparing workspace…' }) => (
  <div
    role="status"
    aria-live="polite"
    className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5"
  >
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-2">
        <SkeletonPulse className="h-5 w-40" />
        <SkeletonPulse className="h-3.5 w-72 max-w-full" />
      </div>
      <SkeletonPulse className="h-8 w-64 rounded-lg" />
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
      <div className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] p-5 space-y-4 min-h-[380px] flex flex-col justify-between">
        <SkeletonPulse className="h-64 w-full rounded-lg" />
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[var(--stator-fg-muted)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{label}</span>
          </div>
          <SkeletonPulse className="h-7 w-28 rounded-lg" />
        </div>
      </div>
      <div className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] p-4 space-y-3.5">
        <SkeletonPulse className="h-4 w-28" />
        <SkeletonPulse className="h-9 w-full rounded-lg" />
        <SkeletonPulse className="h-9 w-full rounded-lg" />
        <SkeletonPulse className="h-24 w-full rounded-lg" />
        <SkeletonPulse className="h-10 w-full rounded-lg" />
      </div>
    </div>
  </div>
);

/* ============================================================================
   10. FOOTER & BACK-TO-TOP REVEAL
   ============================================================================ */

export const BackToTopButton: React.FC = () => {
  const show = useScrollPast(280);
  const prefersReduced = useStatorReducedMotion();

  const handleScrollTop = () => {
    playUiSound('tick');
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  return (
    <AnimatePresence>
      {show && (
        <motion.button
          type="button"
          onClick={handleScrollTop}
          aria-label="Back to top"
          title="Back to top"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.94 }}
          animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.95 }}
          whileTap={prefersReduced ? undefined : { scale: 0.97 }}
          transition={prefersReduced ? REDUCED_FADE : STATOR_SPRING.snappy}
          className="fixed bottom-16 right-5 z-30 h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] stator-surface-floating inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Top</span>
        </motion.button>
      )}
    </AnimatePresence>
  );
};

export { AnimatedCheckmark };
