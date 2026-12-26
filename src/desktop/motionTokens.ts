export const MOTION_EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const MOTION_DURATION = {
  micro: 0.12,
  themeMs: 150,
  panel: 0.2,
  overlay: 0.3,
  checkDraw: 0.28,
  launchTotalMs: 780,
} as const;

export const MOTION_CHECK_TRANSITION = {
  duration: MOTION_DURATION.checkDraw,
  ease: MOTION_EASE_OUT,
} as const;

export const MOTION_COLLAPSE_TRANSITION = {
  duration: 0.2,
  ease: MOTION_EASE_OUT,
} as const;

export const MOTION_SPRING_TIGHT = {
  type: 'spring' as const,
  stiffness: 520,
  damping: 42,
  mass: 0.8,
};

export const MOTION_SPRING_PANEL = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 38,
  mass: 0.9,
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return (
    document.documentElement?.dataset.motion === 'reduced' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function shouldSkipLaunchOverlay(): boolean {
  return prefersReducedMotion();
}

export function createLaunchAutoDismiss(
  onDone: () => void,
  timeoutMs: number = MOTION_DURATION.launchTotalMs
): () => void {
  if (shouldSkipLaunchOverlay()) {
    onDone();
    return () => {};
  }
  const id = window.setTimeout(onDone, timeoutMs);
  return () => window.clearTimeout(id);
}
