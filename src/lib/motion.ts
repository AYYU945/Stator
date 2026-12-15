import { useEffect, useState } from 'react';
import { useReducedMotion, type Transition } from 'motion/react';

/**
 * Stator Flagship Industrial Motion System
 *
 * Principles:
 * 1. Frequency-aware, interruptible spring physics: snappy springs for high-frequency clicks/tabs,
 *    critically damped springs for panels/reordering, zero rubbery overshoot.
 * 2. Compositor-first: Animate transform, opacity, and clip-path; avoid layout thrashing on large queues.
 * 3. Instant tactile feedback: Routine clicks respond immediately; stage & modal settles breathe naturally.
 * 4. Reduced-motion parity: Synchronizes OS prefers-reduced-motion and Stator's data-motion="reduced"
 *    via <MotionConfig reducedMotion={isReduced ? "always" : "user"}> and useStatorReducedMotion().
 */

export const STATOR_EASE = [0.22, 1, 0.36, 1] as const;
export const STATOR_EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const STATOR_DURATION = {
  micro: 0.14,
  fast: 0.2,
  medium: 0.26,
  view: 0.26,
  signature: 0.34,
  reduced: 0.1,
} as const;

/** Instant/100ms opacity fade used whenever reduced motion is active */
export const REDUCED_FADE = {
  duration: STATOR_DURATION.reduced,
  ease: 'linear' as const,
} satisfies Transition;

export const STATOR_SPRING = {
  /** High-frequency tactile button press detent (zero overshoot) */
  tap: {
    type: 'spring',
    stiffness: 620,
    damping: 36,
    mass: 0.55,
  } satisfies Transition,
  /** High-frequency snappy spring for shared-element layoutId tab indicators & directional slides */
  snappy: {
    type: 'spring',
    stiffness: 520,
    damping: 40,
    mass: 0.72,
  } satisfies Transition,
  /** Critically damped spring for expanding panels, sidebars, drawers, and toasts */
  panel: {
    type: 'spring',
    stiffness: 380,
    damping: 38,
    mass: 0.88,
  } satisfies Transition,
  /** Critically damped spring for drag-to-reorder and layout="position" list sorting */
  reorder: {
    type: 'spring',
    stiffness: 420,
    damping: 40,
    mass: 0.85,
  } satisfies Transition,
  /** Smooth spring config for useSpring-driven <AnimatedNumber> tabular counters */
  counter: {
    stiffness: 220,
    damping: 30,
    mass: 0.8,
  },
  /** Scroll-linked 3D architectural stage settling */
  spatial3d: {
    stiffness: 160,
    damping: 30,
    mass: 0.85,
  },
  /** Expressive calm spring for views, cards, and modals */
  editorial: {
    type: 'spring',
    stiffness: 340,
    damping: 34,
    mass: 0.88,
  } satisfies Transition,
  /** Primary tactile spring for sliding segmented tabs, nav highlights, and framing */
  tactile: {
    type: 'spring',
    stiffness: 520,
    damping: 40,
    mass: 0.72,
  } satisfies Transition,
  /** Calm damped spring for drawers, accordions, and collapsible panels */
  gentle: {
    type: 'spring',
    stiffness: 360,
    damping: 36,
    mass: 0.9,
  } satisfies Transition,
  /** Crisp weighted lift for modals, command palette, and floating sheets */
  sheet: {
    type: 'spring',
    stiffness: 400,
    damping: 36,
    mass: 0.84,
  } satisfies Transition,
  /** Smooth spring interpolation for conversion progress bars */
  progress: {
    type: 'spring',
    stiffness: 200,
    damping: 28,
    mass: 0.65,
  } satisfies Transition,
  /** Mechanical detent for toggle switch thumbs */
  switchKnob: {
    type: 'spring',
    stiffness: 540,
    damping: 36,
    mass: 0.7,
  } satisfies Transition,
} as const;

export const STATOR_TRANSITION = {
  view: {
    duration: STATOR_DURATION.view,
    ease: STATOR_EASE,
  } satisfies Transition,
  stage: {
    duration: STATOR_DURATION.fast,
    ease: STATOR_EASE,
  } satisfies Transition,
  signature: {
    duration: STATOR_DURATION.signature,
    ease: STATOR_EASE,
  } satisfies Transition,
  overlay: {
    duration: STATOR_DURATION.fast,
    ease: STATOR_EASE_OUT,
  } satisfies Transition,
  accordion: STATOR_SPRING.panel,
  drawer: STATOR_SPRING.panel,
  toast: STATOR_SPRING.panel,
  micro: {
    duration: STATOR_DURATION.micro,
    ease: STATOR_EASE_OUT,
  } satisfies Transition,
} as const;

/**
 * Synchronizes OS `prefers-reduced-motion` and Stator's `html[data-motion="reduced"]` attribute
 * so 3D CSS transforms, scroll choreography, and spring travel collapse cleanly in either mode.
 */
export function useStatorReducedMotion(): boolean {
  const osReduced = useReducedMotion();
  const [attrReduced, setAttrReduced] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.dataset.motion === 'reduced';
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setAttrReduced(root.dataset.motion === 'reduced');
    sync();

    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-motion'] });
    return () => observer.disconnect();
  }, []);

  return Boolean(osReduced || attrReduced);
}

/**
 * Caps stagger delay at 6 items so large 100+ file batches never queue slow cascades.
 */
export function getRowStaggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), 6) * 0.024;
}
