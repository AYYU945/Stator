import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import type { DesktopDiagnostics } from '../lib/runtimeAdapter.ts';
import { MOTION_EASE_OUT } from './motionTokens.ts';

export interface LaunchOverlayProps {
  diagnostics: DesktopDiagnostics | null;
  agentsReady: boolean;
  active?: boolean;
  onDismiss: () => void;
}

export const LaunchOverlay: React.FC<LaunchOverlayProps> = ({
  diagnostics,
  agentsReady,
  active = true,
  onDismiss,
}) => {
  useEffect(() => {
    const onKeyDown = () => onDismiss();
    window.addEventListener('keydown', onKeyDown, { once: true });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  const ffmpegLine = diagnostics
    ? diagnostics.nativeFfmpegAvailable
      ? `FFmpeg probed (${diagnostics.nativeFfmpegPath || 'PATH'})`
      : 'FFmpeg not found on PATH'
    : 'Probing native FFmpeg';

  const encoderLine = diagnostics
    ? diagnostics.hardwareEncoders && diagnostics.hardwareEncoders.length > 0
      ? `GPU encoder ready (${diagnostics.recommendedEncoder || diagnostics.hardwareEncoders[0]})`
      : `Software encoder ready (${diagnostics.recommendedEncoder || 'libx264'})`
    : 'Checking hardware encoders';

  const agentLine = agentsReady ? 'Agent state ready' : 'Reading agent state';

  return (
    <motion.div
      data-testid="desktop-launch-overlay"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: MOTION_EASE_OUT }}
      onClick={onDismiss}
      role="status"
      aria-label="Stator Desktop initializing"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[var(--stator-canvas)] text-[var(--stator-fg)] cursor-pointer select-none"
    >
      {/* Hairline horizontal scan sweep */}
      <motion.div
        initial={{ scaleX: 0, opacity: 0.9 }}
        animate={active ? { scaleX: 1, opacity: [0.9, 0.9, 0] } : { scaleX: 0, opacity: 0.9 }}
        transition={{ duration: 0.65, ease: MOTION_EASE_OUT }}
        style={{ transformOrigin: 'left center' }}
        className="pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-[var(--stator-border-control)]"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col items-center gap-5 px-6">
        {/* Geometric Stator Mark SVG stroke draw */}
        <div className="relative flex items-center justify-center w-14 h-14 border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] shadow-[var(--stator-shadow-xs),var(--stator-inner-highlight)]">
          <svg
            viewBox="0 0 40 40"
            className="w-8 h-8"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <motion.rect
              x="6"
              y="6"
              width="28"
              height="28"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: active ? 1 : 0 }}
              transition={{ duration: 0.42, ease: MOTION_EASE_OUT }}
            />
            <motion.line
              x1="13"
              y1="20"
              x2="27"
              y2="20"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: active ? 1 : 0 }}
              transition={{ duration: 0.28, delay: active ? 0.14 : 0, ease: MOTION_EASE_OUT }}
            />
            <motion.rect
              x="16"
              y="16"
              width="8"
              height="8"
              fill="currentColor"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: active ? 1 : 0, opacity: active ? 1 : 0 }}
              transition={{ duration: 0.2, delay: active ? 0.26 : 0, ease: MOTION_EASE_OUT }}
            />
          </svg>
        </div>

        <div className="text-center space-y-1">
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: active ? 1 : 0, y: active ? 0 : 4 }}
            transition={{ duration: 0.24, delay: active ? 0.08 : 0, ease: MOTION_EASE_OUT }}
            className="text-sm font-semibold tracking-tight"
          >
            Stator Desktop
          </motion.div>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: active ? 1 : 0 }}
            transition={{ duration: 0.2, delay: active ? 0.16 : 0, ease: MOTION_EASE_OUT }}
            className="font-mono text-[10px] tabular-nums text-[var(--stator-fg-subtle)] space-y-0.5"
          >
            <div>{ffmpegLine}</div>
            <div>{encoderLine}</div>
            <div>{agentLine}</div>
          </motion.div>
        </div>

        <div className="font-mono text-[9px] text-[var(--stator-fg-subtle)] opacity-70">
          Click or press any key to skip
        </div>
      </div>
    </motion.div>
  );
};
