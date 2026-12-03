import type { Transition } from 'motion/react';

/**
 * Stator Fluid Editorial Motion System
 *
 * Principles:
 * 1. Expressive springs with calm settles: Physical momentum that interrupts gracefully mid-flight.
 * 2. Compositor-first: Animate transform, opacity, and clip-path; avoid layout thrashing on large queues.
 * 3. Instant tactile feedback: Routine clicks respond immediately; stage & modal settles breathe naturally.
 * 4. Reduced-motion safe: Root <MotionConfig reducedMotion={...}> + CSS data-motion collapse travel cleanly.
 */

export const STATOR_EASE = [0.22, 1, 0.36, 1] as const;
export const STATOR_EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const STATOR_DURATION = {
  micro: 0.15,
  fast: 0.22,
  medium: 0.28,
  view: 0.28,
  signature: 0.36,
} as const;

export const STATOR_SPRING = {
  /** Expressive fluid editorial spring for views, cards, and modals */
  editorial: {
    type: 'spring',
    stiffness: 320,
    damping: 30,
    mass: 0.9,
  } satisfies Transition,
  /** Primary tactile spring for sliding segmented tabs, nav highlights, and framing */
  tactile: {
    type: 'spring',
    stiffness: 430,
    damping: 34,
    mass: 0.78,
  } satisfies Transition,
  /** Soft unhurried spring for drawers, accordions, and collapsible panels */
  gentle: {
    type: 'spring',
    stiffness: 290,
    damping: 30,
    mass: 0.92,
  } satisfies Transition,
  /** Crisp weighted lift for modals, command palette, and floating sheets */
  sheet: {
    type: 'spring',
    stiffness: 360,
    damping: 32,
    mass: 0.85,
  } satisfies Transition,
  /** Smooth spring interpolation for conversion progress bars */
  progress: {
    type: 'spring',
    stiffness: 180,
    damping: 26,
    mass: 0.65,
  } satisfies Transition,
  /** Mechanical detent for toggle switch thumbs */
  switchKnob: {
    type: 'spring',
    stiffness: 520,
    damping: 32,
    mass: 0.75,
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
  accordion: {
    duration: 0.24,
    ease: STATOR_EASE,
  } satisfies Transition,
  drawer: {
    duration: STATOR_DURATION.medium,
    ease: STATOR_EASE,
  } satisfies Transition,
  toast: {
    type: 'spring',
    stiffness: 380,
    damping: 30,
    mass: 0.85,
  } satisfies Transition,
  micro: {
    duration: STATOR_DURATION.micro,
    ease: STATOR_EASE_OUT,
  } satisfies Transition,
} as const;

/**
 * Caps stagger delay at 6 items so large 100+ file batches never queue slow cascades.
 */
export function getRowStaggerDelay(index: number): number {
  return Math.min(Math.max(index, 0), 6) * 0.028;
}
