import React, { useCallback, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { Cpu, Lock } from 'lucide-react';
import {
  ReelSceneId,
  ReelSceneMeta,
  StudioShowcaseReel,
} from './StudioShowcaseReel.tsx';
import { LandingLaunchTarget } from './landingData.ts';
import {
  REDUCED_FADE,
  STATOR_SPRING,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { Kbd } from '../ui/Primitives.tsx';

export interface HeroSpatialStageProps {
  onLaunch: (target: LandingLaunchTarget) => void;
}

const DEFAULT_SCENE_META: ReelSceneMeta = {
  id: 'core',
  index: '01',
  workspaceTitle: 'Core Media Studio',
  codecLabel: 'AVIF Q78 · WebCodecs',
  metricLabel: '-92.7% · SSIM 0.992',
};

const SceneMicroGraph: React.FC<{ sceneId: ReelSceneId }> = ({ sceneId }) => {
  if (sceneId === 'design') {
    return (
      <svg viewBox="0 0 64 22" className="w-16 h-5 overflow-visible" aria-hidden="true">
        <line x1="2" y1="20" x2="62" y2="2" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="2 2" />
        <path
          d="M 2 20 C 20 18, 38 4, 62 2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="24" cy="14" r="2" fill="currentColor" />
        <circle cx="44" cy="6" r="2" fill="currentColor" />
      </svg>
    );
  }
  if (sceneId === 'audio') {
    const heights = [6, 11, 16, 19, 14, 18, 20, 15, 10, 7];
    return (
      <svg viewBox="0 0 64 22" className="w-16 h-5" aria-hidden="true">
        {heights.map((h, i) => (
          <rect
            key={i}
            x={2 + i * 6}
            y={21 - h}
            width="3.5"
            height={h}
            rx="1"
            fill="currentColor"
            fillOpacity={i === 3 || i === 6 ? 1 : 0.65}
          />
        ))}
      </svg>
    );
  }
  if (sceneId === 'motion') {
    return (
      <svg viewBox="0 0 64 22" className="w-16 h-5" aria-hidden="true">
        <rect x="2" y="4" width="60" height="4" rx="1" fill="currentColor" fillOpacity="0.2" />
        <rect x="6" y="4" width="16" height="4" rx="1" fill="currentColor" />
        <rect x="28" y="4" width="22" height="4" rx="1" fill="currentColor" fillOpacity="0.7" />
        <rect x="2" y="13" width="60" height="5" rx="1" fill="currentColor" fillOpacity="0.16" />
        <rect x="14" y="13" width="34" height="5" rx="1" fill="currentColor" fillOpacity="0.85" />
        <line x1="32" y1="1" x2="32" y2="21" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (sceneId === 'privacy') {
    return (
      <svg viewBox="0 0 64 22" className="w-16 h-5" aria-hidden="true">
        <rect x="2" y="3" width="17" height="16" rx="2" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <line x1="6" y1="8" x2="15" y2="8" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <line x1="6" y1="13" x2="13" y2="13" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <path d="M 24 11 H 38" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2" />
        <rect x="43" y="3" width="19" height="16" rx="2" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 48 11.5 L 51 14.5 L 57 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  // core compression delta bars
  return (
    <svg viewBox="0 0 64 22" className="w-16 h-5" aria-hidden="true">
      <rect x="2" y="3" width="60" height="6" rx="1.5" fill="currentColor" fillOpacity="0.22" />
      <rect x="2" y="13" width="11" height="6" rx="1.5" fill="currentColor" />
      <line x1="16" y1="16" x2="62" y2="16" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" strokeDasharray="2 2" />
    </svg>
  );
};

/**
 * Hero 3D Architectural Product Stage
 *
 * Wraps the interactive 5-Scene Studio Showcase Reel in a 1400px perspective
 * CSS 3D chassis framed by a restrained monochrome darkroom rim-light arc
 * (cool silver/white in Graphite Black; subtle architectural elevation shadow in
 * Soft Ivory). Scroll-linked pitch settling flattens cleanly under reduced motion.
 */
export const HeroSpatialStage: React.FC<HeroSpatialStageProps> = ({ onLaunch }) => {
  const reducedMotion = useStatorReducedMotion();
  const [activeScene, setActiveScene] = useState<ReelSceneMeta>(DEFAULT_SCENE_META);

  const handleSceneChange = useCallback((meta: ReelSceneMeta) => {
    setActiveScene((prev) => (prev.id === meta.id ? prev : meta));
  }, []);

  const { scrollY } = useScroll();
  const rawRotateX = useTransform(scrollY, [0, 320], [10, 0]);
  const rawScale = useTransform(scrollY, [0, 320], [0.965, 1]);
  const rawY = useTransform(scrollY, [0, 320], [14, 0]);
  const rawCalloutZ = useTransform(scrollY, [0, 320], [32, 0]);
  const rawCalloutZSub = useTransform(scrollY, [0, 320], [24, 0]);

  const rotateX = useSpring(rawRotateX, STATOR_SPRING.spatial3d);
  const scale = useSpring(rawScale, STATOR_SPRING.spatial3d);
  const y = useSpring(rawY, STATOR_SPRING.spatial3d);
  const calloutZ = useSpring(rawCalloutZ, STATOR_SPRING.spatial3d);
  const calloutZSub = useSpring(rawCalloutZSub, STATOR_SPRING.spatial3d);

  return (
    <div className="stator-stage-perspective relative flex-1 flex flex-col justify-center pt-5 pb-8 xl:pt-7 xl:pb-12">
      {/* Monochrome Darkroom Rim-Light (Graphite Black: cool silver radial arc; Soft Ivory: subtle architectural contact elevation) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-8 -top-6 bottom-0 z-0 overflow-hidden"
      >
        {/* Dark Mode Centered Cool Silver Radial Rim-Light Arc */}
        <div
          className="hidden dark:block absolute inset-x-0 -top-4 h-[78%] opacity-90"
          style={{
            background:
              'radial-gradient(ellipse 74% 52% at 50% 10%, rgba(255, 255, 255, 0.13) 0%, rgba(228, 228, 231, 0.045) 42%, transparent 74%)',
          }}
        />
        {/* Dark Mode Top Horizon Specular Filament Cresting the Chassis */}
        <div
          className="hidden dark:block absolute left-10 right-10 top-6 h-px"
          style={{
            background:
              'linear-gradient(90deg, transparent 4%, rgba(255, 255, 255, 0.24) 50%, transparent 96%)',
          }}
        />
        {/* Dark Mode Restrained Ground Contact Shadow */}
        <div
          className="hidden dark:block absolute inset-x-8 bottom-2 h-14"
          style={{
            background:
              'radial-gradient(ellipse 68% 50% at 50% 50%, rgba(0, 0, 0, 0.72) 0%, transparent 74%)',
          }}
        />

        {/* Light Mode Subtle Overhead Studio Illumination + Architectural Ground Shadow */}
        <div
          className="dark:hidden absolute inset-x-0 -top-4 h-[72%]"
          style={{
            background:
              'radial-gradient(ellipse 70% 50% at 50% 8%, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0.35) 48%, transparent 76%)',
          }}
        />
        <div
          className="dark:hidden absolute inset-x-10 bottom-3 h-12"
          style={{
            background:
              'radial-gradient(ellipse 66% 52% at 50% 50%, rgba(24, 24, 27, 0.12) 0%, transparent 74%)',
          }}
        />
      </div>

      <motion.div
        style={
          reducedMotion
            ? undefined
            : {
                rotateX,
                scale,
                y,
                transformOrigin: '50% 60%',
              }
        }
        className="stator-preserve-3d relative z-10 flex-1 flex flex-col"
      >
        {/* Machined Hardware Chassis Bezel with 1px Specular Highlight & Ground Contact Shadow */}
        <div className="stator-bezel-frame specular-card flex-1 flex flex-col">
          <div className="stator-bezel-inner flex-1 flex flex-col">
            <StudioShowcaseReel
              embeddedInStage
              onLaunch={onLaunch}
              onSceneChange={handleSceneChange}
            />
          </div>
        </div>

        {/* Floating Callout Plane 1: Strict Local CSP Telemetry (Top-Right above bezel) */}
        <motion.div
          aria-hidden="true"
          style={reducedMotion ? undefined : { z: calloutZ }}
          className="stator-callout-plane pointer-events-none hidden xl:flex items-center gap-2 rounded-lg px-3 py-1.5 absolute -top-5 right-4 z-20"
        >
          <Lock className="w-3.5 h-3.5 text-[var(--stator-fg)] shrink-0" strokeWidth={1.5} />
          <span className="text-[11px] font-mono tabular-nums font-medium text-[var(--stator-fg)] whitespace-nowrap">
            0 B Uploaded
          </span>
          <span className="text-[11px] text-[var(--stator-border-control)]">·</span>
          <span className="text-[11px] font-mono text-[var(--stator-fg-muted)] whitespace-nowrap">
            CSP Local Only
          </span>
        </motion.div>

        {/* Floating Callout Plane 2: Live Synced Active Codec Indicator (Bottom-Left below bezel) */}
        <motion.div
          aria-hidden="true"
          style={reducedMotion ? undefined : { z: calloutZSub }}
          className="stator-callout-plane pointer-events-none hidden xl:flex items-center gap-2.5 rounded-lg px-3 py-2 absolute -bottom-10 left-4 z-20 min-w-[215px]"
        >
          <Cpu className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] shrink-0" strokeWidth={1.5} />
          <div className="min-w-0 leading-tight">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeScene.id}
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
                transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
              >
                <div className="text-[11px] font-mono font-medium text-[var(--stator-fg)] whitespace-nowrap">
                  {activeScene.codecLabel}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-[var(--stator-fg-muted)] whitespace-nowrap">
                  {activeScene.metricLabel}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>

        {/* Floating Callout Plane 3: Live Synced Monochrome Signal Graph (Bottom-Right below bezel) */}
        <motion.div
          aria-hidden="true"
          style={reducedMotion ? undefined : { z: calloutZ }}
          className="stator-callout-plane pointer-events-none hidden xl:flex items-center gap-2.5 rounded-lg px-3 py-2 absolute -bottom-10 right-4 z-20 text-[var(--stator-fg)]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeScene.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={REDUCED_FADE}
              className="flex items-center gap-2"
            >
              <SceneMicroGraph sceneId={activeScene.id} />
              <Kbd size="xs">{activeScene.index}/05</Kbd>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </div>
  );
};
