import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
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
import {
  REDUCED_FADE,
  STATOR_EASE,
  STATOR_SPRING,
  STATOR_TRANSITION,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { MorphIcon } from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';

export type ReelSceneId = 'core' | 'design' | 'motion' | 'audio' | 'privacy';

export interface ReelSceneMeta {
  id: ReelSceneId;
  index: string;
  workspaceTitle: string;
  codecLabel: string;
  metricLabel: string;
}

export interface StudioShowcaseReelProps {
  onLaunch: (target: LandingLaunchTarget) => void;
  onSceneChange?: (meta: ReelSceneMeta) => void;
  embeddedInStage?: boolean;
}

interface ReelScene extends ReelSceneMeta {
  label: string;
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
    codecLabel: 'AVIF Q78 · WebCodecs',
    metricLabel: '-92.7% · SSIM 0.992',
    actionCaption: 'Dragging before/after handle · AVIF Q78 saves 92.7%',
    ctaLabel: 'Open Core Studio',
    launchTarget: { kind: 'mode', mode: 'core' },
  },
  {
    id: 'design',
    index: '02',
    label: 'Color Grade',
    workspaceTitle: 'Design Lab',
    codecLabel: '3D LUT · .CUBE',
    metricLabel: 'Live RGB Spline',
    actionCaption: 'Clicking film looks & morphing spline tone curve · .CUBE LUT',
    ctaLabel: 'Open Design Lab',
    launchTarget: { kind: 'design', tab: 'color-grade' },
  },
  {
    id: 'motion',
    index: '03',
    label: 'Motion & SRT',
    workspaceTitle: 'Motion Lab',
    codecLabel: 'H.264 · SRT Burn-In',
    metricLabel: '1920×1080 · Local',
    actionCaption: 'Selecting SRT cues on the timeline · live subtitle burn-in',
    ctaLabel: 'Open Motion Lab',
    launchTarget: { kind: 'motion', tab: 'srt-editor' },
  },
  {
    id: 'audio',
    index: '04',
    label: '10-Band EQ',
    workspaceTitle: 'Audio Workshop',
    codecLabel: 'Web Audio · FFT',
    metricLabel: '10-Band · -16 LUFS',
    actionCaption: 'Switching 10-band parametric EQ presets · -16.0 LUFS master',
    ctaLabel: 'Open Audio Workshop',
    launchTarget: { kind: 'audio', tab: 'eq-spectrogram' },
  },
  {
    id: 'privacy',
    index: '05',
    label: 'Privacy & PDF',
    workspaceTitle: 'PDF & Dev Lab',
    codecLabel: 'EXIF Scrub · pdf-lib',
    metricLabel: '0 B Residual Tags',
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

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export const StudioShowcaseReel: React.FC<StudioShowcaseReelProps> = ({
  onLaunch,
  onSceneChange,
  embeddedInStage = false,
}) => {
  const prefersReduced = useStatorReducedMotion();
  const [sceneIdx, setSceneIdx] = useState(0);
  const [sceneDirection, setSceneDirection] = useState<1 | -1>(1);
  const [isPlaying, setIsPlaying] = useState(!prefersReduced);
  const [isHoverPaused, setIsHoverPaused] = useState(false);
  const [isFocusPaused, setIsFocusPaused] = useState(false);
  const [isInView, setIsInView] = useState(true);
  const [isTabVisible, setIsTabVisible] = useState(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );
  const [sliderFocused, setSliderFocused] = useState(false);

  // Live scene states driven by both choreographed cursor actions and direct user interaction
  const [splitPct, setSplitPct] = useState(34);
  const [exportedCore, setExportedCore] = useState(false);
  const [colorLookIdx, setColorLookIdx] = useState(0);
  const [motionCueIdx, setMotionCueIdx] = useState(0);
  const [eqPresetIdx, setEqPresetIdx] = useState(0);
  const [exifScrubbed, setExifScrubbed] = useState(false);
  const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null);
  const [clickPulse, setClickPulse] = useState<{ key: number; x: number; y: number } | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  // DOM refs for cached geometry & zero-re-render 60fps cursor / progress updates
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeProgressBarRef = useRef<HTMLDivElement | null>(null);
  const cursorWrapRef = useRef<HTMLDivElement | null>(null);
  const cursorScaleRef = useRef<HTMLDivElement | null>(null);
  const cursorLabelRef = useRef<HTMLSpanElement | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 120, y: 120 });
  const hoveredTargetRef = useRef<string | null>(null);
  const targetCacheRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const mediaRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  const viewportSizeRef = useRef<{ width: number; height: number }>({ width: 640, height: 340 });

  const currentScene = REEL_SCENES[sceneIdx] ?? REEL_SCENES[0];
  const activePlaying =
    isPlaying && !isHoverPaused && !isFocusPaused && isInView && isTabVisible && !prefersReduced;

  useEffect(() => {
    onSceneChange?.({
      id: currentScene.id,
      index: currentScene.index,
      workspaceTitle: currentScene.workspaceTitle,
      codecLabel: currentScene.codecLabel,
      metricLabel: currentScene.metricLabel,
    });
  }, [currentScene, onSceneChange]);

  // Pause rAF loop automatically when scrolled off-screen or when browser tab is backgrounded
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setIsInView(entry.isIntersecting);
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  /**
   * Measures and caches every [data-reel-target] relative to viewportRef once per scene
   * mount or resize — zero getBoundingClientRect() forced reflows inside the 60fps loop.
   */
  const rebuildTargetCache = useCallback(() => {
    const root = viewportRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();
    viewportSizeRef.current = { width: rootRect.width, height: rootRect.height };
    const nextMap = new Map<string, { x: number; y: number }>();
    root.querySelectorAll<HTMLElement>('[data-reel-target]').forEach((el) => {
      const id = el.dataset.reelTarget;
      if (!id) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (id === 'core-media') {
        mediaRectRef.current = {
          left: r.left - rootRect.left,
          top: r.top - rootRect.top,
          width: r.width,
          height: r.height,
        };
      }
      nextMap.set(id, {
        x: r.left - rootRect.left + r.width / 2,
        y: r.top - rootRect.top + r.height / 2,
      });
    });
    targetCacheRef.current = nextMap;
  }, []);

  useEffect(() => {
    const root = viewportRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => rebuildTargetCache());
    ro.observe(root);
    return () => ro.disconnect();
  }, [rebuildTargetCache]);

  const measureTarget = useCallback((targetId: string): { x: number; y: number } | null => {
    return targetCacheRef.current.get(targetId) ?? null;
  }, []);

  const measureSplitHandle = useCallback((pct: number): { x: number; y: number } | null => {
    const m = mediaRectRef.current;
    if (!m) return null;
    return {
      x: m.left + (m.width * pct) / 100,
      y: m.top + m.height / 2,
    };
  }, []);

  // Choreographed Move -> Hover -> Press/Click -> Action timeline per scene
  useEffect(() => {
    if (!activePlaying) {
      hoveredTargetRef.current = null;
      setHoveredTargetId(null);
      if (cursorWrapRef.current) cursorWrapRef.current.style.opacity = '0';
      return;
    }

    const sceneId = REEL_SCENES[sceneIdx].id;
    let rafId = 0;
    const startTs = performance.now();
    const fired = new Set<string>();
    let cacheBuilt = false;

    // Reset each scene cleanly on entry
    hoveredTargetRef.current = null;
    setHoveredTargetId(null);
    if (activeProgressBarRef.current) activeProgressBarRef.current.style.width = '0%';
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

    const syncHoveredTarget = (next: string | null) => {
      if (hoveredTargetRef.current !== next) {
        hoveredTargetRef.current = next;
        setHoveredTargetId(next);
      }
    };

    const updatePointer = (
      x: number,
      y: number,
      pressing: boolean,
      label?: string
    ) => {
      pointerPosRef.current = { x, y };
      const wrap = cursorWrapRef.current;
      if (wrap) {
        wrap.style.opacity = '1';
        wrap.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }
      if (cursorScaleRef.current) {
        cursorScaleRef.current.style.transform = `scale(${pressing ? 0.86 : 1})`;
      }
      const labelEl = cursorLabelRef.current;
      if (labelEl) {
        if (label) {
          labelEl.textContent = label;
          labelEl.style.display = 'inline-block';
          const { width, height } = viewportSizeRef.current;
          const flipX = x > width - 136;
          const flipY = y > height - 44;
          labelEl.style.left = flipX ? 'auto' : '16px';
          labelEl.style.right = flipX ? '16px' : 'auto';
          labelEl.style.top = flipY ? '-24px' : '16px';
        } else {
          labelEl.style.display = 'none';
        }
      }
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
      if (!cacheBuilt) {
        rebuildTargetCache();
        cacheBuilt = targetCacheRef.current.size > 0;
      }
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / SCENE_DURATION_MS);
      if (activeProgressBarRef.current) {
        activeProgressBarRef.current.style.width = `${(t * 100).toFixed(1)}%`;
      }

      if (sceneId === 'core') {
        const handleStart = measureSplitHandle(34);
        const exportBtn = measureTarget('core-export');
        if (handleStart && exportBtn) {
          if (t < 0.14) {
            const p = interpolate(entryStart, handleStart, t / 0.14);
            updatePointer(p.x, p.y, false, 'Grab handle');
            syncHoveredTarget(t > 0.1 ? 'core-handle' : null);
          } else if (t < 0.44) {
            const e = easeInOutCubic((t - 0.14) / 0.30);
            const pct = 34 + e * 38;
            setSplitPct(pct);
            const pt = measureSplitHandle(pct) ?? handleStart;
            syncHoveredTarget('core-handle');
            updatePointer(pt.x, pt.y, true, `AVIF ${Math.round(pct)}%`);
          } else if (t < 0.64) {
            const e = easeInOutCubic((t - 0.44) / 0.20);
            const pct = 72 - e * 22;
            setSplitPct(pct);
            const pt = measureSplitHandle(pct) ?? handleStart;
            syncHoveredTarget('core-handle');
            updatePointer(pt.x, pt.y, true, 'Compare -92.7%');
          } else if (t < 0.80) {
            const handleEnd = measureSplitHandle(50) ?? handleStart;
            const p = interpolate(handleEnd, exportBtn, (t - 0.64) / 0.16);
            syncHoveredTarget(t > 0.76 ? 'core-export' : null);
            updatePointer(p.x, p.y, false, 'Export AVIF');
          } else if (t < 0.88) {
            syncHoveredTarget('core-export');
            updatePointer(exportBtn.x, exportBtn.y, true, 'Saved locally');
            fireClickOnce('core-export', exportBtn, () => setExportedCore(true));
          } else {
            syncHoveredTarget('core-export');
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
            syncHoveredTarget(t > 0.16 ? 'design-look-1' : null);
            updatePointer(p.x, p.y, false, 'Travertine');
          } else if (t < 0.30) {
            syncHoveredTarget('design-look-1');
            updatePointer(look1.x, look1.y, t < 0.26, 'Travertine');
            fireClickOnce('design-1', look1, () => setColorLookIdx(1));
          } else if (t < 0.52) {
            const p = interpolate(look1, look2, (t - 0.30) / 0.22);
            syncHoveredTarget(t > 0.48 ? 'design-look-2' : null);
            updatePointer(p.x, p.y, false, 'Noir Matte');
          } else if (t < 0.64) {
            syncHoveredTarget('design-look-2');
            updatePointer(look2.x, look2.y, t < 0.59, 'Noir Matte');
            fireClickOnce('design-2', look2, () => setColorLookIdx(2));
          } else if (t < 0.86) {
            const p = interpolate(look2, curveBox, (t - 0.64) / 0.22);
            syncHoveredTarget(t > 0.82 ? 'design-curve' : null);
            updatePointer(p.x, p.y, false, 'Tone curve');
          } else {
            syncHoveredTarget('design-curve');
            updatePointer(curveBox.x, curveBox.y, false, '.CUBE 3D LUT');
          }
        }
      } else if (sceneId === 'motion') {
        const cue1 = measureTarget('motion-cue-1');
        const cue2 = measureTarget('motion-cue-2');
        if (cue1 && cue2) {
          if (t < 0.22) {
            const p = interpolate(entryStart, cue1, t / 0.22);
            syncHoveredTarget(t > 0.18 ? 'motion-cue-1' : null);
            updatePointer(p.x, p.y, false, 'Jump to Cue 2');
          } else if (t < 0.42) {
            syncHoveredTarget('motion-cue-1');
            updatePointer(cue1.x, cue1.y, t < 0.28, 'Cue 2 active');
            fireClickOnce('motion-1', cue1, () => setMotionCueIdx(1));
          } else if (t < 0.64) {
            const p = interpolate(cue1, cue2, (t - 0.42) / 0.22);
            syncHoveredTarget(t > 0.60 ? 'motion-cue-2' : null);
            updatePointer(p.x, p.y, false, 'Jump to Cue 3');
          } else {
            syncHoveredTarget('motion-cue-2');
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
            syncHoveredTarget(t > 0.18 ? 'audio-eq-1' : null);
            updatePointer(p.x, p.y, false, 'Warm Master');
          } else if (t < 0.42) {
            syncHoveredTarget('audio-eq-1');
            updatePointer(eq1.x, eq1.y, t < 0.28, 'Warm Master');
            fireClickOnce('audio-1', eq1, () => setEqPresetIdx(1));
          } else if (t < 0.64) {
            const p = interpolate(eq1, eq2, (t - 0.42) / 0.22);
            syncHoveredTarget(t > 0.60 ? 'audio-eq-2' : null);
            updatePointer(p.x, p.y, false, 'Sub Focus');
          } else {
            syncHoveredTarget('audio-eq-2');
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
            syncHoveredTarget(t > 0.22 ? 'privacy-scrub' : null);
            updatePointer(p.x, p.y, false, 'Scrub EXIF');
          } else if (t < 0.44) {
            syncHoveredTarget('privacy-scrub');
            updatePointer(scrubBtn.x, scrubBtn.y, t < 0.34, 'Scrubbed');
            fireClickOnce('privacy-scrub', scrubBtn, () => setExifScrubbed(true));
          } else if (t < 0.72) {
            const p = interpolate(scrubBtn, verifiedCard, (t - 0.44) / 0.28);
            syncHoveredTarget(t > 0.68 ? 'privacy-verified' : null);
            updatePointer(p.x, p.y, false, '0 bytes EXIF');
          } else {
            syncHoveredTarget('privacy-verified');
            updatePointer(verifiedCard.x, verifiedCard.y, false, 'Verified clean');
          }
        }
      }

      if (t >= 1) {
        setSceneDirection(1);
        setSceneIdx((prev) => (prev + 1) % REEL_SCENES.length);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    // Wait one animation frame after scene mount so newly mounted buttons have exact rects
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [sceneIdx, activePlaying, measureTarget, measureSplitHandle, rebuildTargetCache]);

  const handleSelectScene = (idx: number) => {
    playUiSound('tick');
    setSceneDirection(idx >= sceneIdx ? 1 : -1);
    setSceneIdx(idx);
    if (activeProgressBarRef.current) activeProgressBarRef.current.style.width = '0%';
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const count = REEL_SCENES.length;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % count;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + count) % count;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = count - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      handleSelectScene(nextIdx);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const activeColorLook = COLOR_LOOKS[colorLookIdx] ?? COLOR_LOOKS[0];
  const activeCue = MOTION_CUES[motionCueIdx] ?? MOTION_CUES[0];
  const activeEq = EQ_PRESETS[eqPresetIdx] ?? EQ_PRESETS[0];

  return (
    <div
      ref={stageRef}
      onPointerEnter={() => setIsHoverPaused(true)}
      onPointerLeave={() => setIsHoverPaused(false)}
      onFocus={() => setIsFocusPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocusPaused(false);
        }
      }}
      className={
        embeddedInStage
          ? 'flex flex-col h-full bg-[var(--stator-surface)] text-[var(--stator-fg)] overflow-hidden'
          : 'flex flex-col h-full rounded-2xl border border-[var(--stator-border-strong)]/80 bg-[var(--stator-surface)] text-[var(--stator-fg)] overflow-hidden stator-surface-floating'
      }
    >
      {/* Clean Workspace Frame Header matching Stator Studio */}
      <div className="px-4 py-2.5 border-b border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-[var(--stator-fg-muted)] whitespace-nowrap">
            Studio
          </span>
          <span aria-hidden="true" className="text-xs text-[var(--stator-border-control)]">
            /
          </span>
          <span className="text-xs font-medium text-[var(--stator-fg)] truncate">
            {currentScene.workspaceTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)] mr-1">
            {isFocusPaused && isPlaying
              ? 'Paused on focus'
              : isHoverPaused && isPlaying
              ? 'Paused on hover'
              : activePlaying
              ? 'Preview'
              : 'Paused'}
          </span>
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : { scale: 0.94 }}
            transition={STATOR_SPRING.tap}
            onClick={() => {
              playUiSound('tick');
              setIsPlaying((p) => !p);
            }}
            aria-label={isPlaying ? 'Pause showcase motion reel' : 'Play showcase motion reel'}
            className="w-8 h-8 rounded-md inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
          >
            <MorphIcon iconKey={isPlaying ? 'pause' : 'play'}>
              {isPlaying ? <Pause className="w-3.5 h-3.5" strokeWidth={1.5} /> : <Play className="w-3.5 h-3.5" strokeWidth={1.5} />}
            </MorphIcon>
          </motion.button>
          <motion.button
            type="button"
            whileTap={prefersReduced ? undefined : { scale: 0.94 }}
            transition={STATOR_SPRING.tap}
            onClick={() => {
              playUiSound('tick');
              setSceneDirection(-1);
              setSceneIdx(0);
              if (activeProgressBarRef.current) activeProgressBarRef.current.style.width = '0%';
              setIsPlaying(true);
            }}
            aria-label="Replay showcase reel from start"
            className="w-8 h-8 rounded-md inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </motion.button>
        </div>
      </div>

      {/* Chapter Progress Switcher Strip (scrollable on narrow phones, 5-column grid from sm up) */}
      <LayoutGroup id="landing-reel-tabs">
        <div
          role="tablist"
          aria-label="Stator Studio showcase scenes"
          className="px-3.5 py-2 border-b border-[var(--stator-border)] bg-[var(--stator-surface)] flex sm:grid sm:grid-cols-5 gap-1.5 overflow-x-auto no-scrollbar"
        >
          {REEL_SCENES.map((scene, idx) => {
            const isActive = idx === sceneIdx;
            const isPast = idx < sceneIdx;
            return (
              <motion.button
                key={scene.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`reel-tab-${scene.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`reel-panel-${scene.id}`}
                tabIndex={isActive ? 0 : -1}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                transition={STATOR_SPRING.tap}
                onClick={() => handleSelectScene(idx)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="relative group text-left space-y-1.5 py-1.5 px-2 rounded-md hover:bg-[var(--stator-surface-2)]/60 transition-colors cursor-pointer shrink-0 min-w-[98px] sm:min-w-0"
              >
                {isActive && (
                  <motion.span
                    layoutId="landing-reel-active-tab"
                    transition={prefersReduced ? REDUCED_FADE : STATOR_SPRING.snappy}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md bg-[var(--stator-surface-2)]/85 border border-[var(--stator-border-strong)]/70"
                  />
                )}
                <div className="relative z-10 flex items-center justify-between gap-1 text-[11px] leading-none">
                  <span
                    className={`font-medium whitespace-nowrap sm:truncate ${
                      isActive ? 'text-[var(--stator-fg)]' : 'text-[var(--stator-fg-muted)]'
                    }`}
                  >
                    {scene.label}
                  </span>
                  <span className="hidden xl:inline font-mono text-[11px] tabular-nums text-[var(--stator-fg-muted)]">
                    {scene.index}
                  </span>
                </div>
                <div className="relative z-10 h-[2.5px] w-full rounded-sm bg-[var(--stator-border)]/70 overflow-hidden">
                  <div
                    ref={isActive ? activeProgressBarRef : undefined}
                    style={{
                      width: isActive ? (activePlaying ? '0%' : '100%') : isPast ? '100%' : '0%',
                    }}
                    className="h-full bg-[var(--stator-fg)]"
                  />
                </div>
              </motion.button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Motion Viewport with Exact DOM-Targeted Cursor Overlay */}
      <div
        role="tabpanel"
        id={`reel-panel-${currentScene.id}`}
        aria-labelledby={`reel-tab-${currentScene.id}`}
        className="relative flex-1 min-h-[305px] sm:min-h-[345px] p-3.5 bg-[var(--stator-bg)] flex flex-col"
      >
        <div
          ref={viewportRef}
          className="relative flex-1 rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] overflow-hidden flex flex-col stator-surface-elevated"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={currentScene.id}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: sceneDirection * 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: sceneDirection * -10 }}
              transition={prefersReduced ? REDUCED_FADE : STATOR_SPRING.snappy}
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

                    {/* Animated Curtain Line + Exact Machined Rectangular Handle */}
                    <div
                      aria-hidden="true"
                      style={{ left: `${splitPct}%` }}
                      className="absolute top-0 bottom-0 w-px bg-white/90 pointer-events-none"
                    >
                      <div
                        data-reel-target="core-handle"
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-8 rounded-md bg-[#F4F4F5] text-[#09090B] border border-black/25 flex items-center justify-center text-[11px] font-mono shadow-md transition-transform ${
                          sliderFocused
                            ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#101112]'
                            : hoveredTargetId === 'core-handle'
                            ? 'scale-110 ring-2 ring-white/50'
                            : ''
                        }`}
                      >
                        ↔
                      </div>
                    </div>

                    <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-mono tabular-nums pointer-events-none">
                      <span className="px-2 py-1 rounded bg-black/78 text-white border border-white/10 whitespace-nowrap truncate">
                        Original · PNG · 4.28 MB
                      </span>
                      <span className="px-2 py-1 rounded bg-black/78 text-white border border-white/10 whitespace-nowrap truncate">
                        AVIF Q78 · 312 KB · -92.7%
                      </span>
                    </div>

                    <input
                      type="range"
                      min={12}
                      max={88}
                      value={splitPct}
                      onChange={(e) => setSplitPct(Number(e.target.value))}
                      onFocus={() => setSliderFocused(true)}
                      onBlur={() => setSliderFocused(false)}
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
                          d={activeColorLook.curve}
                          initial={{ d: activeColorLook.curve }}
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

          {/* Exact Tip-Aligned Choreographed Studio Pointer (direct ref transform, zero 60fps React re-renders) */}
          <div
            ref={cursorWrapRef}
            aria-hidden="true"
            data-reel-cursor={activePlaying ? 'active' : 'paused'}
            style={{ opacity: 0, transform: 'translate3d(120px, 120px, 0)' }}
            className="pointer-events-none absolute left-0 top-0 z-30 will-change-transform transition-opacity duration-150"
          >
            <div
              ref={cursorScaleRef}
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
              <span
                ref={cursorLabelRef}
                style={{ display: 'none' }}
                className="absolute px-2 py-0.5 rounded bg-[#101112]/92 text-[#F4F3F0] border border-white/15 text-[11px] font-mono whitespace-nowrap shadow-md"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Showcase Reel Footer matching Studio Surface Tone */}
      <div className="px-4 py-3 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--stator-fg)] truncate">
            {currentScene.actionCaption}
          </div>
          <div className="text-[11px] text-[var(--stator-fg-muted)] truncate">
            Hover to pause · Click controls to test
          </div>
        </div>
        <motion.button
          type="button"
          whileTap={prefersReduced ? undefined : { scale: 0.97 }}
          transition={STATOR_SPRING.tap}
          onClick={() => {
            playUiSound('click');
            onLaunch(currentScene.launchTarget);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{currentScene.ctaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </motion.button>
      </div>
    </div>
  );
};
