import React from 'react';
import { LayoutGroup, motion } from 'motion/react';
import {
  SlidersHorizontal,
  Film,
  Palette,
  Clapperboard,
  Mic,
  FileText,
} from 'lucide-react';
import { UnifiedStudioMode } from '../../lib/sharedMediaContext.tsx';
import { REDUCED_FADE, STATOR_SPRING, useStatorReducedMotion } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface UnifiedModeItem {
  id: UnifiedStudioMode;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}

export const UNIFIED_STUDIO_MODES: UnifiedModeItem[] = [
  {
    id: 'core',
    label: 'Core Studio',
    shortLabel: 'Studio',
    icon: SlidersHorizontal,
    hint: 'Convert, edit, crop, trim & compress',
  },
  {
    id: 'gif-studio',
    label: 'GIF Studio',
    shortLabel: 'GIF',
    icon: Film,
    hint: 'Maker, optimizer, splitter & screen capture',
  },
  {
    id: 'design-lab',
    label: 'Design Lab',
    shortLabel: 'Design',
    icon: Palette,
    hint: 'BG remover, mockups, collage, SVG & palettes',
  },
  {
    id: 'motion-lab',
    label: 'Motion Lab',
    shortLabel: 'Motion',
    icon: Clapperboard,
    hint: 'Timed captions, storyboards, PiP & waveform MP4',
  },
  {
    id: 'audio-lab',
    label: 'Audio Workshop',
    shortLabel: 'Audio',
    icon: Mic,
    hint: 'Voiceover recorder, pitch/tempo & loops',
  },
  {
    id: 'pdf-dev-lab',
    label: 'PDF & Dev',
    shortLabel: 'PDF & Dev',
    icon: FileText,
    hint: 'PDF toolkit, Base64/LQIP/srcset & LUFS probe',
  },
];

export function getUnifiedModeDirection(
  prev: UnifiedStudioMode | null,
  next: UnifiedStudioMode | null
): number {
  if (!prev || !next || prev === next) return 0;
  const prevIdx = UNIFIED_STUDIO_MODES.findIndex((m) => m.id === prev);
  const nextIdx = UNIFIED_STUDIO_MODES.findIndex((m) => m.id === next);
  if (prevIdx < 0 || nextIdx < 0) return 0;
  return nextIdx > prevIdx ? 1 : -1;
}

export interface UnifiedStudioBarProps {
  activeMode: UnifiedStudioMode;
  onSelectMode: (mode: UnifiedStudioMode) => void;
  sharedCount: number;
}

/**
 * Single-row Unified Studio Mode Switcher with spring ActiveLinkIndicator
 * keeping Core Studio and all 5 specialized Labs in one cohesive workspace.
 */
export const UnifiedStudioBar: React.FC<UnifiedStudioBarProps> = ({
  activeMode,
  onSelectMode,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') {
      return;
    }
    e.preventDefault();
    const len = UNIFIED_STUDIO_MODES.length;
    const nextIdx =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
        ? len - 1
        : e.key === 'ArrowRight'
        ? (index + 1) % len
        : (index - 1 + len) % len;
    const nextMode = UNIFIED_STUDIO_MODES[nextIdx];
    playUiSound('tick');
    onSelectMode(nextMode.id);
    const parent = e.currentTarget.parentElement;
    const buttons = parent?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[nextIdx]?.focus();
  };

  return (
    <div className="lg:hidden w-full border-b border-[var(--stator-border)] bg-[var(--stator-shell)] shrink-0">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-11 flex items-center justify-between gap-3">
        <LayoutGroup id="stator-unified-studio-modes">
          <div
            role="tablist"
            aria-label="Unified Studio workspaces"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar py-1"
          >
            {UNIFIED_STUDIO_MODES.map((mode, idx) => {
              const Icon = mode.icon;
              const isActive = activeMode === mode.id;
              return (
                <motion.button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  title={mode.hint}
                  whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                  transition={STATOR_SPRING.tap}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  onClick={() => {
                    if (!isActive) {
                      playUiSound('tick');
                      onSelectMode(mode.id);
                    }
                  }}
                  className={`relative h-9 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
                    isActive
                      ? 'text-[var(--stator-cta-fg)]'
                      : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)]/70'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="stator-unified-studio-mode-pill"
                      transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-[var(--stator-cta-bg)] stator-surface-elevated"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5 stroke-[1.5] shrink-0" />
                  <span className="relative z-10 hidden md:inline">{mode.label}</span>
                  <span className="relative z-10 md:hidden">{mode.shortLabel}</span>
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>
    </div>
  );
};
