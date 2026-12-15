import React, { useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Cpu,
  FileCheck2,
  Film,
  Gauge,
  HardDrive,
  Palette,
  Sliders,
} from 'lucide-react';
import {
  LANDING_WORKSPACES,
  LandingLaunchTarget,
  LandingWorkspaceItem,
} from './landingData.ts';
import type { UnifiedStudioMode } from '../../lib/sharedMediaContext.tsx';
import {
  REDUCED_FADE,
  STATOR_SPRING,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { Button, Kbd } from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';

export interface ExplodedWorkspaceStackProps {
  onLaunch: (target: LandingLaunchTarget) => void;
}

const WORKSPACE_ICONS: Record<UnifiedStudioMode, React.ComponentType<{ className?: string }>> = {
  core: Sliders,
  'design-lab': Palette,
  'motion-lab': Film,
  'audio-lab': AudioLines,
  'pdf-dev-lab': FileCheck2,
  'gif-studio': Gauge,
};

/**
 * Interactive 3D Exploded Workspace Stack
 *
 * Displays all 6 Stator workspaces as angled isometric monochrome planes
 * linked to a shared "Local RAM · Shared Media Tray" hardware base plane via
 * architectural SVG bus traces. Aligned with Pass 1 machined surface tokens,
 * 1px specular rims, and machined <Kbd> index badges.
 */
export const ExplodedWorkspaceStack: React.FC<ExplodedWorkspaceStackProps> = ({ onLaunch }) => {
  const reducedMotion = useStatorReducedMotion();
  const [selectedIdx, setSelectedIdx] = useState(0);
  const planeRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeWorkspace: LandingWorkspaceItem =
    LANDING_WORKSPACES[selectedIdx] ?? LANDING_WORKSPACES[0];
  const ActiveIcon = WORKSPACE_ICONS[activeWorkspace.id];

  const handleSelect = (idx: number) => {
    playUiSound('tick');
    setSelectedIdx(idx);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const count = LANDING_WORKSPACES.length;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') nextIdx = (idx + 1) % count;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') nextIdx = (idx - 1 + count) % count;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = count - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      handleSelect(nextIdx);
      planeRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <LayoutGroup id="landing-exploded-workspace-stack">
      <div className="mt-7 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
        {/* LEFT COLUMN (7 cols): Interactive 3D Isometric Exploded Plane Stack */}
        <div className="lg:col-span-7 rounded-xl bg-[var(--stator-surface)] p-5 sm:p-6 flex flex-col justify-between gap-5 overflow-hidden specular-card stator-bento-card">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--stator-fg-muted)]">
              <span>Interactive Layer Architecture</span>
              <span aria-hidden="true" className="hidden sm:inline text-[var(--stator-border-control)]">
                ·
              </span>
              <span className="hidden sm:inline-flex items-center gap-1">
                <Kbd size="xs">↑</Kbd>
                <Kbd size="xs">↓</Kbd>
                <span>to step</span>
              </span>
            </div>
            <Kbd size="xs">{activeWorkspace.index.replace(/\.$/, '')}/06</Kbd>
          </div>

          {/* Desktop 3D Isometric Stack (flattens cleanly when reduced motion is active) */}
          <div className="hidden lg:flex relative flex-1 min-h-[430px] items-center justify-center stator-stage-perspective">
            {/* Subtle Architectural Grid Backdrop */}
            <svg
              aria-hidden="true"
              viewBox="0 0 560 400"
              className="pointer-events-none absolute inset-0 w-full h-full text-[var(--stator-border)] opacity-55"
            >
              <defs>
                <pattern id="stator-stack-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                  <path d="M 28 0 L 0 0 0 28" fill="none" stroke="currentColor" strokeWidth="0.7" />
                </pattern>
              </defs>
              <rect width="560" height="400" fill="url(#stator-stack-grid)" />
              {/* Vertical Architectural Data Bus Connecting Shared RAM Tray to Active Plane */}
              <path
                d="M 52 352 L 52 44"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
                strokeDasharray="3 4"
              />
              <circle cx="52" cy="352" r="3.5" fill="var(--stator-fg)" />
              <circle
                cx="52"
                cy={58 + selectedIdx * 48}
                r="4"
                fill="var(--stator-fg)"
              />
            </svg>

            <div
              role="tablist"
              aria-label="Stator 6 workspace architecture stack"
              aria-orientation="vertical"
              style={
                reducedMotion
                  ? undefined
                  : {
                      transform: 'rotateX(44deg) rotateZ(-24deg)',
                      transformStyle: 'preserve-3d',
                    }
              }
              className={`relative w-full max-w-[404px] ${
                reducedMotion ? 'space-y-2' : 'h-[366px]'
              }`}
            >
              {/* Base Architectural Deck Plane: Shared RAM Media Tray */}
              {!reducedMotion && (
                <div
                  aria-hidden="true"
                  style={{
                    transform: 'translate3d(0px, 304px, -22px)',
                  }}
                  className="absolute inset-x-0 h-[50px] rounded-xl border border-dashed border-[var(--stator-border-control)] bg-[var(--stator-shell)] px-4 flex items-center justify-between shadow-[0_18px_36px_-14px_rgba(16,17,18,0.22)]"
                >
                  <div className="flex items-center gap-2 text-[11px] font-mono font-medium text-[var(--stator-fg)]">
                    <HardDrive className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" strokeWidth={1.5} />
                    <span>Local RAM · Shared Media Tray</span>
                  </div>
                  <Kbd size="xs">0 B Disk</Kbd>
                </div>
              )}

              {/* 6 Interactive Workspace Planes */}
              {LANDING_WORKSPACES.map((ws, idx) => {
                const isSelected = idx === selectedIdx;
                const WsIcon = WORKSPACE_ICONS[ws.id];
                const neighborFan = idx < selectedIdx ? -8 : idx > selectedIdx ? 10 : 0;
                const topOffset = idx * 46 + neighborFan;
                const zLift = isSelected ? 30 : 0;
                const xShift = isSelected ? 18 : 0;

                return (
                  <motion.button
                    key={ws.id}
                    ref={(el) => {
                      planeRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`stack-tab-${ws.id}`}
                    aria-selected={isSelected}
                    aria-controls={`stack-panel-${ws.id}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => handleSelect(idx)}
                    onFocus={() => setSelectedIdx(idx)}
                    onKeyDown={(e) => handleKeyDown(e, idx)}
                    animate={
                      reducedMotion
                        ? { opacity: isSelected ? 1 : 0.72 }
                        : {
                            x: xShift,
                            y: topOffset,
                            z: zLift,
                            opacity: isSelected ? 1 : 0.68,
                          }
                    }
                    transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.spatial3d}
                    style={
                      reducedMotion
                        ? undefined
                        : {
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: 0,
                            zIndex: isSelected ? 30 : 10 + idx,
                          }
                    }
                    className={`w-full text-left rounded-xl px-4 py-2.5 border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[var(--stator-surface)] border-[var(--stator-fg)]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_18px_36px_-10px_rgba(16,17,18,0.28)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_20px_42px_-10px_rgba(0,0,0,0.72)]'
                        : 'bg-[var(--stator-shell)] border-[var(--stator-border-strong)]/80 hover:border-[var(--stator-fg)]/45 shadow-[0_6px_16px_-8px_rgba(16,17,18,0.16)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Kbd size="xs">{ws.index.replace(/\.$/, '')}</Kbd>
                      <div
                        className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                            : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border-[var(--stator-border)]'
                        }`}
                      >
                        <WsIcon className="w-3.5 h-3.5 stroke-[1.5]" />
                      </div>
                      <span className="text-[13px] font-semibold text-[var(--stator-fg)] truncate">
                        {ws.title}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--stator-fg-muted)] whitespace-nowrap shrink-0">
                      {ws.subTools.length} tools
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Mobile / Tablet Stacked Depth Cards (<lg) */}
          <div
            role="tablist"
            aria-label="Stator 6 workspace selector"
            className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-2"
          >
            {LANDING_WORKSPACES.map((ws, idx) => {
              const isSelected = idx === selectedIdx;
              const WsIcon = WORKSPACE_ICONS[ws.id];
              return (
                <motion.button
                  key={ws.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                  transition={STATOR_SPRING.tap}
                  onClick={() => handleSelect(idx)}
                  className={`relative text-left rounded-lg px-3.5 py-2.5 border flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-[var(--stator-fg)]/70 bg-[var(--stator-surface-2)]/75'
                      : 'border-[var(--stator-border)] bg-[var(--stator-bg)] hover:bg-[var(--stator-surface-2)]/40'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="mobile-workspace-stack-indicator"
                      transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-[var(--stator-fg)]"
                    />
                  )}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <WsIcon className="w-4 h-4 text-[var(--stator-fg)] shrink-0 stroke-[1.5]" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--stator-fg)] truncate">
                        {ws.shortTitle}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--stator-fg-muted)] truncate">
                        {ws.index} · {ws.subTools.length} tools
                      </div>
                    </div>
                  </div>
                  <Kbd size="xs">{ws.index.replace(/\.$/, '')}</Kbd>
                </motion.button>
              );
            })}
          </div>

          {/* Shared RAM Bus Footer Strip */}
          <div className="pt-3.5 border-t border-[var(--stator-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--stator-fg-muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--stator-fg)]">
              <HardDrive className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" strokeWidth={1.5} />
              <span>Local RAM · Shared Media Tray</span>
            </span>
            <span>Zero re-uploads when switching labs</span>
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Synchronized Detail Panel with Direct Sub-Tool Links */}
        <div
          role="tabpanel"
          id={`stack-panel-${activeWorkspace.id}`}
          aria-labelledby={`stack-tab-${activeWorkspace.id}`}
          className="lg:col-span-5 rounded-xl bg-[var(--stator-surface)] p-5 sm:p-6 flex flex-col justify-between gap-6 specular-card stator-bento-card"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeWorkspace.id}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
              className="space-y-5 flex-1 flex flex-col justify-between"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg border border-[var(--stator-border-strong)] bg-[var(--stator-surface-2)] flex items-center justify-center text-[var(--stator-fg)] shrink-0">
                      <ActiveIcon className="w-5 h-5 stroke-[1.5]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                        <span>Layer</span>
                        <Kbd size="xs">{activeWorkspace.index.replace(/\.$/, '')}</Kbd>
                      </div>
                      <h3 className="text-lg sm:text-xl font-semibold tracking-[-0.03em] text-[var(--stator-fg)] truncate mt-0.5">
                        {activeWorkspace.title}
                      </h3>
                    </div>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--stator-border)] bg-[var(--stator-bg)] text-[11px] font-mono text-[var(--stator-fg-muted)] stator-well">
                  <Cpu className="w-3.5 h-3.5 text-[var(--stator-fg)] shrink-0" strokeWidth={1.5} />
                  <span>{activeWorkspace.metaLine}</span>
                </div>

                <p className="text-[14px] leading-relaxed text-[var(--stator-fg-muted)]">
                  {activeWorkspace.summary}
                </p>

                {/* Direct Sub-Tool Jump Links (4 per workspace) */}
                <div className="pt-2 space-y-2">
                  <div className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                    Direct Sub-Tools
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {activeWorkspace.subTools.map((sub) => (
                      <motion.button
                        key={sub.label}
                        type="button"
                        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                        transition={STATOR_SPRING.tap}
                        onClick={() => {
                          playUiSound('click');
                          onLaunch(sub.target);
                        }}
                        className="group px-3 py-2.5 rounded-lg border border-[var(--stator-border)] bg-[var(--stator-bg)] hover:border-[var(--stator-border-control)] hover:bg-[var(--stator-surface-2)]/70 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-medium text-[var(--stator-fg)] truncate">
                          {sub.label}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] group-hover:text-[var(--stator-fg)] shrink-0 transition-colors" strokeWidth={1.6} />
                      </motion.button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--stator-border)] flex flex-col gap-3">
                <Button
                  variant="primary"
                  onClick={() => {
                    playUiSound('click');
                    onLaunch(activeWorkspace.launchTarget);
                  }}
                  aria-label={`Open ${activeWorkspace.title}`}
                  className="w-full min-h-[42px] justify-between px-4 text-sm"
                >
                  <span>{activeWorkspace.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.6} />
                </Button>

                {/* Compact 6-Plane Step Bar */}
                <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">
                  {LANDING_WORKSPACES.map((ws, idx) => {
                    const isCurrent = idx === selectedIdx;
                    return (
                      <button
                        key={ws.id}
                        type="button"
                        tabIndex={-1}
                        onClick={() => handleSelect(idx)}
                        className="relative h-1.5 rounded-sm bg-[var(--stator-surface-2)] overflow-hidden cursor-pointer"
                        title={ws.title}
                      >
                        {isCurrent && (
                          <motion.span
                            layoutId="workspace-stack-step-bar"
                            transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
                            className="absolute inset-0 bg-[var(--stator-fg)]"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </LayoutGroup>
  );
};
