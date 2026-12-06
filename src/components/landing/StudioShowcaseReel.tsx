import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';
import {
  ArrowRight,
  Check,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import heroDarkroomImg from '../../assets/images/stator_hero_darkroom_1796582510352.jpg';
import colorGradeStillImg from '../../assets/images/stator_color_grade_still_1796582511605.jpg';
import motionCinemaImg from '../../assets/images/stator_motion_cinema_1796582511636.jpg';
import audioAcousticImg from '../../assets/images/stator_audio_acoustic_1796582511944.jpg';
import { LandingLaunchTarget } from './landingData.ts';
import { STATOR_EASE, STATOR_SPRING, STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface StudioShowcaseReelProps {
  onLaunch: (target: LandingLaunchTarget) => void;
}

type ReelSceneId = 'core' | 'design' | 'motion' | 'audio' | 'privacy';

interface ReelScene {
  id: ReelSceneId;
  index: string;
  label: string;
  workspaceTitle: string;
  actionCaption: string;
  ctaLabel: string;
  launchTarget: LandingLaunchTarget;
}

const REEL_SCENES: ReelScene[] = [
  {
    id: 'core',
    index: '01',
    label: 'Compress',
    workspaceTitle: 'Core Media Studio',
    actionCaption: 'Dragging before/after handle · AVIF Q78 saves 92.7%',
    ctaLabel: 'Open Core Studio',
    launchTarget: { kind: 'mode', mode: 'core' },
  },
  {
    id: 'design',
    index: '02',
    label: 'Color Grade',
    workspaceTitle: 'Design Lab',
    actionCaption: 'Clicking film looks & morphing spline tone curve · .CUBE LUT',
    ctaLabel: 'Open Design Lab',
    launchTarget: { kind: 'design', tab: 'color-grade' },
  },
  {
    id: 'motion',
    index: '03',
    label: 'Motion & SRT',
    workspaceTitle: 'Motion Lab',
    actionCaption: 'Selecting SRT cues on the timeline · live subtitle burn-in',
    ctaLabel: 'Open Motion Lab',
    launchTarget: { kind: 'motion', tab: 'srt-editor' },
  },
  {
    id: 'audio',
    index: '04',
    label: '10-Band EQ',
    workspaceTitle: 'Audio Workshop',
    actionCaption: 'Switching 10-band parametric EQ presets · -16.0 LUFS master',
    ctaLabel: 'Open Audio Workshop',
    launchTarget: { kind: 'audio', tab: 'eq-spectrogram' },
  },
  {
    id: 'privacy',
    index: '05',
    label: 'Privacy & PDF',
    workspaceTitle: 'PDF & Dev Lab',
    actionCaption: 'Clicking Scrub EXIF & GPS · verified 0 bytes residual metadata',
    ctaLabel: 'Open PDF & Dev Lab',
    launchTarget: { kind: 'pdf-dev', tab: 'exif-privacy' },
  },
];

const COLOR_LOOKS = [
  { id: 'neutral', label: 'Neutral', filter: 'none', curve: 'M 4 72 C 36 46, 70 28, 116 6' },
  {
    id: 'travertine',
    label: 'Travertine',
    filter: 'sepia(0.22) contrast(1.08) saturate(1.12)',
    curve: 'M 4 70 C 30 50, 74 22, 116 6',
  },
  {
    id: 'noir',
    label: 'Noir Matte',
    filter: 'grayscale(1) contrast(1.28) brightness(0.96)',
    curve: 'M 4 76 C 42 70, 74 12, 116 3',
  },
] as const;

const MOTION_CUES = [
  { time: '00:01.40', pct: 22, text: 'Every frame decodes locally in browser memory.' },
  { time: '00:06.85', pct: 56, text: 'Shift .SRT cues and crossfade clips in real time.' },
  { time: '00:12.20', pct: 86, text: 'Export clean MP4 with zero cloud uploads.' },
] as const;

const EQ_PRESETS = [
  { id: 'podcast', label: 'Podcast', bpm: '118 BPM', bars: [26, 42, 64, 74, 70, 78, 84, 74, 56, 38] },
  { id: 'master', label: 'Warm Master', bpm: '124 BPM', bars: [60, 74, 68, 58, 60, 66, 72, 78, 66, 52] },
  { id: 'sub', label: 'Sub Focus', bpm: '96 BPM', bars: [88, 84, 72, 50, 44, 48, 56, 62, 48, 36] },
] as const;

const EQ_FREQS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

const SCENE_DURATION_MS = 5200;

interface PointerState {
  visible: boolean;
  x: number;
  y: number;
  pressing: boolean;
  label?: string;
  flipX?: boolean;
  flipY?: boolean;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const StudioShowcaseReel: React.FC<StudioShowcaseReelProps> = ({ onLaunch }) => {
  const prefersReduced = useReducedMotion();
  const [sceneIdx, setSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(!prefersReduced);
  const [isHoverPaused, setIsHoverPaused] = useState(false);
  const [progress, setProgress] = useState(0);

  // Live scene states driven by both choreographed cursor actions and direct user interaction
  const [splitPct, setSplitPct] = useState(34);
  const [exportedCore, setExportedCore] = useState(false);
  const [colorLookIdx, setColorLookIdx] = useState(0);
  const [motionCueIdx, setMotionCueIdx] = useState(0);
  const [eqPresetIdx, setEqPresetIdx] = useState(0);
  const [exifScrubbed, setExifScrubbed] = useState(false);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [clickPulse, setClickPulse] = useState<{ key: number; x: number; y: number } | null>(null);
  const [pointer, setPointer] = useState<PointerState>({
    visible: false,
    x: 0,
    y: 0,
    pressing: false,
  });
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  // DOM refs for mathematically exact pixel coordinate targeting
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 120, y: 120 });

  // Subtle visitor-cursor parallax depth on the outer stage
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const smoothX = useSpring(px, { stiffness: 180, damping: 24 });
  const smoothY = useSpring(py, { stiffness: 180, damping: 24 });

  const currentScene = REEL_SCENES[sceneIdx] ?? REEL_SCENES[0];
  const activePlaying = isPlaying && !isHoverPaused && !prefersReduced;

  /**
   * Measures the exact pixel center (relative to viewportRef) of any tagged interactive control
   * so the choreographed cursor lands dead-center on every button and slider handle at any width.
   */
  const measureTarget = useCallback((targetId: string): { x: number; y: number } | null => {
    const root = viewportRef.current;
    if (!root) return null;
    const el = root.querySelector<HTMLElement>(`[data-reel-target="${targetId}"]`);
    if (!el) return null;
    const rootRect = root.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (elRect.width === 0 && elRect.height === 0) return null;
    return {
      x: elRect.left - rootRect.left + elRect.width / 2,
      y: elRect.top - rootRect.top + elRect.height / 2,
    };
  }, []);

  /**
   * Computes exact pixel coordinates for the Core Studio split curtain handle at a given percent.
   */
  const measureSplitHandle = useCallback((pct: number): { x: number; y: number } | null => {
    const root = viewportRef.current;
    if (!root) return null;
    const media = root.querySelector<HTMLElement>('[data-reel-target="core-media"]');
    if (!media) return null;
    const rootRect = root.getBoundingClientRect();
    const mediaRect = media.getBoundingClientRect();
    return {
      x: mediaRect.left - rootRect.left + (mediaRect.width * pct) / 100,
      y: mediaRect.top - rootRect.top + mediaRect.height / 2,
    };
  }, []);

  // Choreographed Move -> Hover -> Press/Click -> Action timeline per scene
  useEffect(() => {
    if (!activePlaying) {
      setHoveredTargetId(null);
      return;
    }

    const sceneId = REEL_SCENES[sceneIdx].id;
    let rafId = 0;
    const startTs = performance.now();
    const fired = new Set<string>();

    // Reset each scene cleanly on entry
    setHoveredTargetId(null);
    if (sceneId === 'core') {
      setSplitPct(34);
      setExportedCore(false);
    } else if (sceneId === 'design') {
      setColorLookIdx(0);
    } else if (sceneId === 'motion') {
      setMotionCueIdx(0);
    } else if (sceneId === 'audio') {
      setEqPresetIdx(0);
    } else if (sceneId === 'privacy') {
      setExifScrubbed(false);
    }

    const updatePointer = (
      x: number,
      y: number,
      pressing: boolean,
      label?: string
    ) => {
      pointerPosRef.current = { x, y };
      const root = viewportRef.current;
      const flipX = root ? x > root.clientWidth - 136 : false;
      const flipY = root ? y > root.clientHeight - 44 : false;
      setPointer({ visible: true, x, y, pressing, label, flipX, flipY });
    };

    const fireClickOnce = (
      key: string,
      pt: { x: number; y: number },
      action: () => void
    ) => {
      if (fired.has(key)) return;
      fired.add(key);
      setClickPulse({ key: Date.now() + Math.random(), x: pt.x, y: pt.y });
      action();
    };

    const interpolate = (
      from: { x: number; y: number },
      to: { x: number; y: number },
      localT: number
    ) => {
      const e = easeInOutCubic(Math.max(0, Math.min(1, localT)));
      return {
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
      };
    };

    // Capture smooth entry origin from previous scene's cursor position
    const entryStart = { ...pointerPosRef.current };

    const tick = (now: number) => {
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / SCENE_DURATION_MS);
      setProgress(t * 100);

      if (sceneId === 'core') {
        const handleStart = measureSplitHandle(34);
        const exportBtn = measureTarget('core-export');
        if (handleStart && exportBtn) {
          if (t < 0.14) {
            // Glide precisely onto the split handle
            const p = interpolate(entryStart, handleStart, t / 0.14);
            updatePointer(p.x, p.y, false, 'Grab handle');
            setHoveredTargetId(t > 0.1 ? 'core-handle' : null);
          } else if (t < 0.44) {
            // Press and drag handle right from 34% -> 72% in 1:1 sub-pixel lockstep
            const e = easeInOutCubic((t - 0.14) / 0.30);
            const pct = 34 + e * 38;
            setSplitPct(pct);
            const pt = measureSplitHandle(pct) ?? handleStart;
            setHoveredTargetId('core-handle');
            updatePointer(pt.x, pt.y, true, `AVIF ${Math.round(pct)}%`);
          } else if (t < 0.64) {
            // Drag back smoothly 72% -> 50% in 1:1 sub-pixel lockstep
            const e = easeInOutCubic((t - 0.44) / 0.20);
            const pct = 72 - e * 22;
            setSplitPct(pct);
            const pt = measureSplitHandle(pct) ?? handleStart;
            setHoveredTargetId('core-handle');
            updatePointer(pt.x, pt.y, true, 'Compare -92.7%');
          } else if (t < 0.80) {
            // Release handle and glide cleanly to the Export AVIF button
            const handleEnd = measureSplitHandle(50) ?? handleStart;
            const p = interpolate(handleEnd, exportBtn, (t - 0.64) / 0.16);
            setHoveredTargetId(t > 0.76 ? 'core-export' : null);
            updatePointer(p.x, p.y, false, 'Export AVIF');
          } else if (t < 0.88) {
            // Click directly on Export AVIF
            setHoveredTargetId('core-export');
            updatePointer(exportBtn.x, exportBtn.y, true, 'Saved locally');
            fireClickOnce('core-export', exportBtn, () => setExportedCore(true));
          } else {
            setHoveredTargetId('core-export');
            updatePointer(exportBtn.x, exportBtn.y, false, 'Saved locally');
          }
        }
      } else if (sceneId === 'design') {
        const look1 = measureTarget('design-look-1');
        const look2 = measureTarget('design-look-2');
        const curveBox = measureTarget('design-curve');
        if (look1 && look2 && curveBox) {
          if (t < 0.20) {
            const p = interpolate(entryStart, look1, t / 0.20);
            setHoveredTargetId(t > 0.16 ? 'design-look-1' : null);
            updatePointer(p.x, p.y, false, 'Travertine');
          } else if (t < 0.30) {
            setHoveredTargetId('design-look-1');
            updatePointer(look1.x, look1.y, t < 0.26, 'Travertine');
            fireClickOnce('design-1', look1, () => setColorLookIdx(1));
          } else if (t < 0.52) {
            const p = interpolate(look1, look2, (t - 0.30) / 0.22);
            setHoveredTargetId(t > 0.48 ? 'design-look-2' : null);
            updatePointer(p.x, p.y, false, 'Noir Matte');
          } else if (t < 0.64) {
            setHoveredTargetId('design-look-2');
            updatePointer(look2.x, look2.y, t < 0.59, 'Noir Matte');
            fireClickOnce('design-2', look2, () => setColorLookIdx(2));
          } else if (t < 0.86) {
            const p = interpolate(look2, curveBox, (t - 0.64) / 0.22);
            setHoveredTargetId(t > 0.82 ? 'design-curve' : null);
            updatePointer(p.x, p.y, false, 'Tone curve');
          } else {
            setHoveredTargetId('design-curve');
            updatePointer(curveBox.x, curveBox.y, false, '.CUBE 3D LUT');
          }
        }
      } else if (sceneId === 'motion') {
        const cue1 = measureTarget('motion-cue-1');
        const cue2 = measureTarget('motion-cue-2');
        if (cue1 && cue2) {
          if (t < 0.22) {
            const p = interpolate(entryStart, cue1, t / 0.22);
            setHoveredTargetId(t > 0.18 ? 'motion-cue-1' : null);
            updatePointer(p.x, p.y, false, 'Jump to Cue 2');
          } else if (t < 0.42) {
            setHoveredTargetId('motion-cue-1');
            updatePointer(cue1.x, cue1.y, t < 0.28, 'Cue 2 active');
            fireClickOnce('motion-1', cue1, () => setMotionCueIdx(1));
          } else if (t < 0.64) {
            const p = interpolate(cue1, cue2, (t - 0.42) / 0.22);
            setHoveredTargetId(t > 0.60 ? 'motion-cue-2' : null);
            updatePointer(p.x, p.y, false, 'Jump to Cue 3');
          } else {
            setHoveredTargetId('motion-cue-2');
            updatePointer(cue2.x, cue2.y, t < 0.70, 'Cue 3 active');
            fireClickOnce('motion-2', cue2, () => setMotionCueIdx(2));
          }
        }
      } else if (sceneId === 'audio') {
        const eq1 = measureTarget('audio-eq-1');
        const eq2 = measureTarget('audio-eq-2');
        if (eq1 && eq2) {
          if (t < 0.22) {
            const p = interpolate(entryStart, eq1, t / 0.22);
            setHoveredTargetId(t > 0.18 ? 'audio-eq-1' : null);
            updatePointer(p.x, p.y, false, 'Warm Master');
          } else if (t < 0.42) {
            setHoveredTargetId('audio-eq-1');
            updatePointer(eq1.x, eq1.y, t < 0.28, 'Warm Master');
            fireClickOnce('audio-1', eq1, () => setEqPresetIdx(1));
          } else if (t < 0.64) {
            const p = interpolate(eq1, eq2, (t - 0.42) / 0.22);
            setHoveredTargetId(t > 0.60 ? 'audio-eq-2' : null);
            updatePointer(p.x, p.y, false, 'Sub Focus');
          } else {
            setHoveredTargetId('audio-eq-2');
            updatePointer(eq2.x, eq2.y, t < 0.70, 'Sub Focus');
            fireClickOnce('audio-2', eq2, () => setEqPresetIdx(2));
          }
        }
      } else if (sceneId === 'privacy') {
        const scrubBtn = measureTarget('privacy-scrub');
        const verifiedCard = measureTarget('privacy-verified');
        if (scrubBtn && verifiedCard) {
          if (t < 0.26) {
            const p = interpolate(entryStart, scrubBtn, t / 0.26);
            setHoveredTargetId(t > 0.22 ? 'privacy-scrub' : null);
            updatePointer(p.x, p.y, false, 'Scrub EXIF');
          } else if (t < 0.44) {
            setHoveredTargetId('privacy-scrub');
            updatePointer(scrubBtn.x, scrubBtn.y, t < 0.34, 'Scrubbed');
            fireClickOnce('privacy-scrub', scrubBtn, () => setExifScrubbed(true));
          } else if (t < 0.72) {
            const p = interpolate(scrubBtn, verifiedCard, (t - 0.44) / 0.28);
            setHoveredTargetId(t > 0.68 ? 'privacy-verified' : null);
            updatePointer(p.x, p.y, false, '0 bytes EXIF');
          } else {
            setHoveredTargetId('privacy-verified');
            updatePointer(verifiedCard.x, verifiedCard.y, false, 'Verified clean');
          }
        }
      }

      if (t >= 1) {
        setSceneIdx((prev) => (prev + 1) % REEL_SCENES.length);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    // Wait one animation frame after scene mount so newly mounted buttons have exact rects
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [sceneIdx, activePlaying, measureTarget, measureSplitHandle]);

  const handleSelectScene = (idx: number) => {
    playUiSound('tick');
    setSceneIdx(idx);
    setProgress(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    px.set(nx * -4);
    py.set(ny * -3);
  };

  const handlePointerLeave = () => {
    setIsHoverPaused(false);
    px.set(0);
    py.set(0);
  };

  const activeColorLook = COLOR_LOOKS[colorLookIdx] ?? COLOR_LOOKS[0];
  const activeCue = MOTION_CUES[motionCueIdx] ?? MOTION_CUES[0];
  const activeEq = EQ_PRESETS[eqPresetIdx] ?? EQ_PRESETS[0];

  return (
    <div
      ref={stageRef}
      onPointerEnter={() => setIsHoverPaused(true)}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="flex flex-col h-full rounded-2xl border border-[var(--stator-border-strong)]/80 bg-[var(--stator-surface)] text-[var(--stator-fg)] overflow-hidden stator-surface-floating"
    >
      {/* Window Chrome matching Stator Studio's exact surface palette */}
      <div className="px-4 py-2.5 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)]/65 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--stator-border-control)]/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--stator-border-control)]/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--stator-border-control)]/70" />
          </div>
          <span className="text-xs font-medium text-[var(--stator-fg)] truncate">
            Stator Studio — {currentScene.workspaceTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)] mr-1">
            {isHoverPaused && isPlaying ? 'Paused on hover' : activePlaying ? 'Showcase reel' : 'Paused'}
          </span>
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              setIsPlaying((p) => !p);
            }}
            aria-label={isPlaying ? 'Pause showcase motion reel' : 'Play showcase motion reel'}
            className="w-7 h-7 rounded-md inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              setSceneIdx(0);
              setProgress(0);
              setIsPlaying(true);
            }}
            aria-label="Replay showcase reel from start"
            className="w-7 h-7 rounded-md inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Chapter Progress Switcher Strip */}
      <div
        role="tablist"
        aria-label="Stator Studio showcase scenes"
        className="px-3.5 py-2 border-b border-[var(--stator-border)] bg-[var(--stator-surface)] grid grid-cols-5 gap-1.5"
      >
        {REEL_SCENES.map((scene, idx) => {
          const isActive = idx === sceneIdx;
          const isPast = idx < sceneIdx;
          return (
            <button
              key={scene.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelectScene(idx)}
              className="group text-left space-y-1.5 py-1 px-1.5 rounded-md hover:bg-[var(--stator-surface-2)]/70 transition-colors cursor-pointer min-w-0"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] leading-none">
                <span
                  className={`font-medium truncate ${
                    isActive ? 'text-[var(--stator-fg)]' : 'text-[var(--stator-fg-muted)]'
                  }`}
                >
                  {scene.label}
                </span>
                <span className="hidden xl:inline font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)]">
                  {scene.index}
                </span>
              </div>
              <div className="h-[2.5px] w-full rounded-full bg-[var(--stator-surface-2)] overflow-hidden">
                <div
                  style={{
                    width: isActive ? `${activePlaying ? progress : 100}%` : isPast ? '100%' : '0%',
                  }}
                  className="h-full bg-[var(--stator-fg)] transition-[width] duration-75"
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Motion Viewport with Exact DOM-Targeted Cursor Overlay */}
      <div className="relative flex-1 min-h-[305px] sm:min-h-[345px] p-3.5 bg-[var(--stator-bg)] flex flex-col">
        <motion.div
          ref={viewportRef}
          style={prefersReduced ? undefined : { x: smoothX, y: smoothY }}
          className="relative flex-1 rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] overflow-hidden flex flex-col stator-surface-elevated"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentScene.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: STATOR_EASE }}
              className="flex-1 flex flex-col"
            >
              {/* SCENE 1: CORE STUDIO COMPRESS & SPLIT CURTAIN */}
              {currentScene.id === 'core' && (
                <div className="flex-1 flex flex-col">
                  <div
                    data-reel-target="core-media"
                    className="relative flex-1 min-h-[225px] bg-[var(--stator-stage)] overflow-hidden select-none"
                  >
                    {!imgErrors.core ? (
                      <>
                        <img
                          src={heroDarkroomImg}
                          alt="Anodized black precision camera lens rings and knurled metal dial"
                          referrerPolicy="no-referrer"
                          onError={() => setImgErrors((p) => ({ ...p, core: true }))}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                        <img
                          src={heroDarkroomImg}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          style={{
                            clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                            filter: 'contrast(1.06) brightness(1.02)',
                          }}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      </>
                    ) : (
                      <div className="absolute inset-0 bg-[#141518]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30 pointer-events-none" />

                    {/* Animated Curtain Line + Exact Handle */}
                    <div
                      aria-hidden="true"
                      style={{ left: `${splitPct}%` }}
                      className="absolute top-0 bottom-0 w-px bg-white/90 pointer-events-none"
                    >
                      <div
                        data-reel-target="core-handle"
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-white text-[#101112] flex items-center justify-center text-[11px] font-mono shadow-md transition-transform ${
                          hoveredTargetId === 'core-handle' ? 'scale-110 ring-2 ring-white/50' : ''
                        }`}
                      >
                        ↔
                      </div>
                    </div>

                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono tabular-nums pointer-events-none">
                      <span className="px-2 py-1 rounded bg-black/70 text-white border border-white/10">
                        Original · PNG · 4.28 MB
                      </span>
                      <span className="px-2 py-1 rounded bg-black/70 text-white border border-white/10">
                        AVIF Q78 · 312 KB · -92.7%
                      </span>
                    </div>

                    <input
                      type="range"
                      min={12}
                      max={88}
                      value={splitPct}
                      onChange={(e) => setSplitPct(Number(e.target.value))}
                      aria-label="Drag before and after compression slider"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                    />
                  </div>

                  {/* Adaptive Studio Inspector Bar */}
                  <div className="px-3.5 py-2.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono tabular-nums text-[var(--stator-fg-muted)] truncate">
                      Split {Math.round(splitPct)}% · SSIM 0.992 · Local WebCodecs
                    </span>
                    <button
                      type="button"
                      data-reel-target="core-export"
                      onClick={() => {
                        playUiSound('success');
                        setExportedCore(true);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        exportedCore
                          ? 'bg-[var(--stator-success-soft)] text-[var(--stator-success)]'
                          : 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)]'
                      } ${hoveredTargetId === 'core-export' ? 'ring-2 ring-[var(--stator-focus)]/35' : ''}`}
                    >
                      {exportedCore && <Check className="w-3 h-3" />}
                      <span>{exportedCore ? 'Saved locally' : 'Export AVIF'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* SCENE 2: DESIGN LAB TONE CURVE & FILM LOOKS */}
              {currentScene.id === 'design' && (
                <div className="flex-1 flex flex-col">
                  <div className="relative flex-1 min-h-[225px] bg-[var(--stator-stage)] overflow-hidden">
                    {!imgErrors.design ? (
                      <img
                        src={colorGradeStillImg}
                        alt="Minimalist raw concrete and travertine geometry under crisp sunlight"
                        referrerPolicy="no-referrer"
                        onError={() => setImgErrors((p) => ({ ...p, design: true }))}
                        style={{ filter: activeColorLook.filter }}
                        className="absolute inset-0 w-full h-full object-cover transition-[filter] duration-300"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[#1B1C1F]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/25 pointer-events-none" />

                    <div className="absolute top-3 left-3 text-[11px] font-mono text-white px-2 py-1 rounded bg-black/70 border border-white/10">
                      Color Grade · {activeColorLook.label}
                    </div>

                    <div
                      data-reel-target="design-curve"
                      className={`absolute bottom-3 right-3 w-[132px] p-2.5 rounded-lg bg-[#101112]/88 border backdrop-blur-sm text-white transition-colors ${
                        hoveredTargetId === 'design-curve'
                          ? 'border-white/55'
                          : 'border-white/15'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-[#B4B5B8] mb-1">
                        <span>Tone Curve</span>
                        <span>.CUBE</span>
                      </div>
                      <svg viewBox="0 0 120 80" className="w-full h-14 overflow-visible">
                        <line x1="0" y1="80" x2="120" y2="0" stroke="rgba(255,255,255,0.18)" strokeDasharray="3 3" />
                        <motion.path
                          animate={{ d: activeColorLook.curve }}
                          transition={{ duration: 0.35, ease: STATOR_EASE }}
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {COLOR_LOOKS.map((look, i) => (
                        <button
                          key={look.id}
                          type="button"
                          data-reel-target={`design-look-${i}`}
                          onClick={() => {
                            playUiSound('tick');
                            setColorLookIdx(i);
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                            colorLookIdx === i
                              ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)]'
                              : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                          } ${hoveredTargetId === `design-look-${i}` ? 'ring-2 ring-[var(--stator-focus)]/35' : ''}`}
                        >
                          {look.label}
                        </button>
                      ))}
                    </div>
                    <span className="hidden sm:inline text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      Live RGB Histogram
                    </span>
                  </div>
                </div>
              )}

              {/* SCENE 3: MOTION LAB SRT SUBTITLE TIMELINE */}
              {currentScene.id === 'motion' && (
                <div className="flex-1 flex flex-col">
                  <div className="relative flex-1 min-h-[225px] bg-[var(--stator-stage)] overflow-hidden">
                    {!imgErrors.motion ? (
                      <img
                        src={motionCinemaImg}
                        alt="Modernist glass and dark steel architectural pavilion at twilight"
                        referrerPolicy="no-referrer"
                        onError={() => setImgErrors((p) => ({ ...p, motion: true }))}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-[#14171D]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 pointer-events-none" />

                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono tabular-nums text-white">
                      <span className="px-2 py-1 rounded bg-black/70 border border-white/10">
                        SRT Burn-In · 1920×1080
                      </span>
                      <span className="px-2 py-1 rounded bg-black/70 border border-white/10">
                        {activeCue.time}
                      </span>
                    </div>

                    <div className="absolute bottom-5 left-4 right-4 flex justify-center pointer-events-none">
                      <motion.div
                        key={activeCue.time}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={STATOR_TRANSITION.micro}
                        className="px-3.5 py-1.5 rounded bg-black/82 border border-white/15 text-[13px] font-medium text-white text-center max-w-md shadow-md"
                      >
                        {activeCue.text}
                      </motion.div>
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center gap-1.5">
                    {MOTION_CUES.map((cue, idx) => (
                      <button
                        key={cue.time}
                        type="button"
                        data-reel-target={`motion-cue-${idx}`}
                        onClick={() => {
                          playUiSound('tick');
                          setMotionCueIdx(idx);
                        }}
                        className={`flex-1 py-1 px-2 rounded-md text-[11px] font-mono tabular-nums transition-all cursor-pointer whitespace-nowrap ${
                          motionCueIdx === idx
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] font-medium'
                            : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                        } ${hoveredTargetId === `motion-cue-${idx}` ? 'ring-2 ring-[var(--stator-focus)]/35' : ''}`}
                      >
                        Cue {idx + 1} · {cue.time}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* SCENE 4: AUDIO WORKSHOP 10-BAND EQ */}
              {currentScene.id === 'audio' && (
                <div className="flex-1 flex flex-col">
                  <div className="flex-1 min-h-[225px] grid grid-cols-1 sm:grid-cols-12 bg-[var(--stator-surface)]">
                    <div className="relative sm:col-span-5 min-h-[120px] bg-[var(--stator-stage)] overflow-hidden border-b sm:border-b-0 sm:border-r border-[var(--stator-border)]">
                      {!imgErrors.audio ? (
                        <img
                          src={audioAcousticImg}
                          alt="Matte black studio condenser microphone beside acoustic baffles"
                          referrerPolicy="no-referrer"
                          onError={() => setImgErrors((p) => ({ ...p, audio: true }))}
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      ) : (
                        <div className="absolute inset-0 bg-[#151619]" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 pointer-events-none" />
                      <div className="absolute bottom-3 left-3 right-3 text-[11px] font-mono tabular-nums text-white">
                        <div>{activeEq.bpm} · -16.0 LUFS</div>
                        <div className="text-white/70">Radix-2 FFT Spectrogram</div>
                      </div>
                    </div>

                    <div className="sm:col-span-7 p-4 flex flex-col justify-between gap-2">
                      <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
                        <span className="inline-flex items-center gap-1.5 text-[var(--stator-fg)] font-medium">
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          10-Band Parametric EQ
                        </span>
                        <span>WAV Master</span>
                      </div>

                      <div className="h-28 flex items-end justify-between gap-1.5 px-1 pt-3 border-y border-[var(--stator-border)]">
                        {activeEq.bars.map((heightPct, i) => (
                          <div key={EQ_FREQS[i]} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                            <motion.div
                              animate={{ height: `${heightPct}%` }}
                              transition={STATOR_SPRING.tactile}
                              className="w-full max-w-[16px] rounded-t-sm bg-[var(--stator-fg)]"
                            />
                            <span className="text-[9px] font-mono tabular-nums text-[var(--stator-fg-muted)] pb-0.5">
                              {EQ_FREQS[i]}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="text-[11px] text-[var(--stator-fg-muted)]">
                        High-pass · Compressor · Silence chapter splitter
                      </div>
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center gap-1.5">
                    {EQ_PRESETS.map((preset, i) => (
                      <button
                        key={preset.id}
                        type="button"
                        data-reel-target={`audio-eq-${i}`}
                        onClick={() => {
                          playUiSound('tick');
                          setEqPresetIdx(i);
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                          eqPresetIdx === i
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)]'
                            : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                        } ${hoveredTargetId === `audio-eq-${i}` ? 'ring-2 ring-[var(--stator-focus)]/35' : ''}`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* SCENE 5: PRIVACY EXIF SCRUBBER & PDF SIGNER */}
              {currentScene.id === 'privacy' && (
                <div className="flex-1 flex flex-col">
                  <div className="flex-1 min-h-[225px] p-4 bg-[var(--stator-surface)] flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      <span className="inline-flex items-center gap-1.5 text-[var(--stator-fg)] font-medium">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        EXIF Privacy Scrubber & PDF Signer
                      </span>
                      <span>100% RAM</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px] font-mono tabular-nums">
                      <div className="p-3.5 rounded-lg border border-[var(--stator-border)] bg-[var(--stator-bg)] space-y-1.5">
                        <div className="text-[var(--stator-fg-muted)]">Input File Metadata</div>
                        <div className="flex justify-between">
                          <span>GPS Location</span>
                          <span className={exifScrubbed ? 'line-through text-[var(--stator-fg-muted)]' : 'text-[var(--stator-danger)]'}>
                            37.7749° N
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Camera Serial</span>
                          <span className={exifScrubbed ? 'line-through text-[var(--stator-fg-muted)]' : 'text-[var(--stator-fg)]'}>
                            Leica Q3
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>EXIF / XMP Tags</span>
                          <span>14 fields</span>
                        </div>
                      </div>

                      <div
                        data-reel-target="privacy-verified"
                        className={`p-3.5 rounded-lg border space-y-1.5 transition-all ${
                          exifScrubbed
                            ? 'border-[var(--stator-success)]/45 bg-[var(--stator-success-soft)]'
                            : 'border-[var(--stator-border)] bg-[var(--stator-bg)]'
                        } ${hoveredTargetId === 'privacy-verified' ? 'ring-2 ring-[var(--stator-success)]/35' : ''}`}
                      >
                        <div
                          className={`inline-flex items-center gap-1.5 ${
                            exifScrubbed ? 'text-[var(--stator-success)] font-medium' : 'text-[var(--stator-fg-muted)]'
                          }`}
                        >
                          {exifScrubbed && <Check className="w-3.5 h-3.5" />}
                          <span>{exifScrubbed ? 'Verified Clean Output' : 'Awaiting Scrub'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>GPS Coordinates</span>
                          <span className={exifScrubbed ? 'text-[var(--stator-success)]' : 'text-[var(--stator-fg-muted)]'}>
                            {exifScrubbed ? 'Removed' : 'Present'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Residual EXIF</span>
                          <span className={exifScrubbed ? 'text-[var(--stator-success)]' : 'text-[var(--stator-fg-muted)]'}>
                            {exifScrubbed ? '0 bytes' : '2.4 KB'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-[var(--stator-fg-muted)]">
                      PDF Merge · Sign · Watermark · Image Diff
                    </span>
                    <button
                      type="button"
                      data-reel-target="privacy-scrub"
                      onClick={() => {
                        playUiSound('success');
                        setExifScrubbed((s) => !s);
                      }}
                      className={`px-2.5 py-1 rounded-md font-medium bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                        hoveredTargetId === 'privacy-scrub' ? 'ring-2 ring-[var(--stator-focus)]/35' : ''
                      }`}
                    >
                      {exifScrubbed ? 'Scrubbed Clean' : 'Scrub EXIF & GPS'}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Exact Tip-Aligned Click Ripple Effect */}
          <AnimatePresence>
            {activePlaying && clickPulse && (
              <motion.span
                key={clickPulse.key}
                aria-hidden="true"
                initial={{ scale: 0.25, opacity: 0.8 }}
                animate={{ scale: 2.1, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.42, ease: STATOR_EASE }}
                style={{ left: clickPulse.x, top: clickPulse.y }}
                className="pointer-events-none absolute z-20 w-7 h-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--stator-fg)]/80"
              />
            )}
          </AnimatePresence>

          {/* Exact Tip-Aligned Choreographed Studio Pointer (hot-spot at 0,0, zero drag lag) */}
          {activePlaying && pointer.visible && (
            <div
              aria-hidden="true"
              data-reel-cursor="active"
              style={{
                transform: `translate3d(${pointer.x.toFixed(1)}px, ${pointer.y.toFixed(1)}px, 0)`,
              }}
              className="pointer-events-none absolute left-0 top-0 z-30 will-change-transform"
            >
              <div
                style={{
                  transform: `scale(${pointer.pressing ? 0.86 : 1})`,
                }}
                className="relative origin-top-left transition-transform duration-100"
              >
                <svg
                  width="19"
                  height="21"
                  viewBox="0 0 19 21"
                  fill="none"
                  className="block drop-shadow-[0_2px_6px_rgba(0,0,0,0.42)]"
                >
                  <path
                    d="M1 1L14.5 9.2L8.4 10.7L5.6 17.2L1 1Z"
                    fill="#101112"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </svg>
                {pointer.label && (
                  <span
                    className={`absolute px-2 py-0.5 rounded bg-[#101112]/92 text-[#F4F3F0] border border-white/15 text-[10px] font-mono whitespace-nowrap shadow-md ${
                      pointer.flipX ? 'right-4' : 'left-4'
                    } ${pointer.flipY ? '-top-6' : 'top-4'}`}
                  >
                    {pointer.label}
                  </span>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </div>

      {/* Showcase Reel Footer matching Studio Surface Tone */}
      <div className="px-4 py-3 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--stator-fg)] truncate">
            {currentScene.actionCaption}
          </div>
          <div className="text-[11px] text-[var(--stator-fg-muted)] truncate">
            Hover to pause and test controls · Launch Studio to work on your files
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            playUiSound('click');
            onLaunch(currentScene.launchTarget);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{currentScene.ctaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
