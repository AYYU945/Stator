import React, { useState, useRef, useEffect, useMemo } from 'react';
import { AnimatePresence, Reorder, motion } from 'motion/react';
import {
  Film,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  GripVertical,
  Download,
  Loader2,
  Share2,
  Check,
  Palette,
  Play,
  Pause,
  Copy,
  Grid,
  Upload,
  Sliders,
  Scissors,
  Archive,
} from 'lucide-react';
import { ffmpegManager } from '../utils/ffmpegManager.ts';
import { generateSpriteSheet } from '../utils/converter.ts';
import { extractImagesFromZipArchive } from '../utils/spriteAndFrameTools.ts';
import { probeImageEncoderSupport } from '../utils/formatCapabilities.ts';
import { formatFileSize, PresetSettings, DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';
import {
  BrandKit,
  getStoredBrandKit,
  saveBrandKit,
  encodePresetRecipeUrl,
} from '../lib/presets.ts';
import {
  STATOR_SPRING,
  STATOR_TRANSITION,
  getRowStaggerDelay,
  useStatorReducedMotion,
} from '../lib/motion.ts';
import { playUiSound } from '../lib/uiSound.ts';
import {
  AnimatedCheckmark,
  MorphIcon,
  PrecisionSlider,
  ProgressBar,
  ScrollableTabStrip,
  SegmentedControl,
} from './ui/Primitives.tsx';
import { TabPanelTransition } from './ui/MotionPrimitives.tsx';
import { GifStudioHandoff, GifStudioTabId, SequenceFrame } from './gif-studio/types.ts';
import { VideoToAnimTab } from './gif-studio/VideoToAnimTab.tsx';
import { FrameSplitterTab } from './gif-studio/FrameSplitterTab.tsx';
import { OptimizerTab } from './gif-studio/OptimizerTab.tsx';
import { SpriteSheetTab } from './gif-studio/SpriteSheetTab.tsx';
import { ScreenRecorderTab } from './gif-studio/ScreenRecorderTab.tsx';
import { RepairToolTab } from './gif-studio/RepairToolTab.tsx';

export type { GifStudioTabId };

export interface GifStudioPanelProps {
  initialTab?: GifStudioTabId;
  onToast: (message: string) => void;
  onApplyCreatorRecipe: (settings: PresetSettings, label: string, targetFormat?: string) => void;
  onOpenFileInStudio?: (file: File) => void;
}

const CREATOR_RECIPES: Array<{
  id: string;
  title: string;
  summary: string;
  targetFormat: string;
  settings: Partial<PresetSettings>;
}> = [
  {
    id: 'shorts-9-16',
    title: 'YouTube Shorts / Reels (9:16)',
    summary: '1080p · 60fps · CRF 18 · Center 9:16 crop',
    targetFormat: 'MP4',
    settings: {
      videoResolution: '1080p',
      fpsLimiter: '60',
      videoBitrate: 'high',
      aspectCrop: '9:16',
      videoAudioBitrate: '192k',
    },
  },
  {
    id: 'discord-gif',
    title: 'Discord / Slack GIF (<10 MB)',
    summary: '720p · 15fps · 128 colors · Bayer dither · Infinite loop',
    targetFormat: 'GIF',
    settings: {
      videoResolution: '720p',
      gifFps: '15',
      gifMaxColors: 128,
      gifDither: 'bayer',
      gifLoopMode: 'loop',
    },
  },
  {
    id: 'square-feed',
    title: 'Square Social Feed (1:1)',
    summary: '1080p · 30fps · Balanced CRF 23 · 1:1 crop',
    targetFormat: 'MP4',
    settings: {
      videoResolution: '1080p',
      fpsLimiter: '30',
      videoBitrate: 'balanced',
      aspectCrop: '1:1',
    },
  },
  {
    id: 'web-avif',
    title: 'Crisp Thumbnail Pack (AVIF)',
    summary: '90% Quality · Strip EXIF · Preserved Alpha',
    targetFormat: 'AVIF',
    settings: {
      imageQuality: 90,
      imageResize: 'original',
      stripMetadata: true,
      preserveTransparency: true,
    },
  },
];

const GIF_TAB_ORDER: readonly GifStudioTabId[] = [
  'maker',
  'video-to-anim',
  'splitter',
  'optimizer',
  'sprites',
  'recorder',
  'repair',
];

export const GifStudioPanel: React.FC<GifStudioPanelProps> = ({
  initialTab,
  onToast,
  onApplyCreatorRecipe,
  onOpenFileInStudio,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const [activeTab, setActiveTab] = useState<GifStudioTabId>(initialTab || 'maker');
  const [tabDirection, setTabDirection] = useState<number>(1);
  const [handoffOptimizerFile, setHandoffOptimizerFile] = useState<File | null>(null);
  const [handoffSplitterFile, setHandoffSplitterFile] = useState<File | null>(null);
  const [handoffVideoFile, setHandoffVideoFile] = useState<File | null>(null);

  const handleSelectTab = (next: GifStudioTabId) => {
    const prevIdx = GIF_TAB_ORDER.indexOf(activeTab);
    const nextIdx = GIF_TAB_ORDER.indexOf(next);
    if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
      setTabDirection(nextIdx > prevIdx ? 1 : -1);
    }
    setActiveTab(next);
  };

  // Sync external tab navigation (e.g. from Command Palette or Home quick launch)
  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  // --- MAKER STATE ---
  const [frames, setFrames] = useState<SequenceFrame[]>([]);
  const [fps, setFps] = useState<number>(12);
  const [maxWidth, setMaxWidth] = useState<number>(720);
  const [maxColors, setMaxColors] = useState<number>(256);
  const [loopCount, setLoopCount] = useState<number>(0);
  const [crossfadeFrames, setCrossfadeFrames] = useState<number>(0);
  const [fitMode, setFitMode] = useState<'contain' | 'cover' | 'stretch'>('contain');
  const [bgColor, setBgColor] = useState<string>('transparent');
  const [dither, setDither] = useState<'sierra2_4a' | 'floyd_steinberg' | 'bayer' | 'none'>('sierra2_4a');
  const [loopMode, setLoopMode] = useState<'loop' | 'boomerang' | 'reverse'>('loop');
  const [outputFormat, setOutputFormat] = useState<'GIF' | 'WEBP' | 'APNG' | 'AVIF' | 'MP4' | 'WEBM'>('GIF');
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildProgress, setBuildProgress] = useState(0);
  const [isDragOverSeq, setIsDragOverSeq] = useState(false);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewFrameIdx, setPreviewFrameIdx] = useState(0);

  const [resultGif, setResultGif] = useState<{
    blob: Blob;
    url: string;
    sizeBytes: number;
    outputName: string;
    dimensions: string;
  } | null>(null);

  const [brandKit, setBrandKit] = useState<BrandKit>(() => getStoredBrandKit());
  const [copiedRecipeId, setCopiedRecipeId] = useState<string | null>(null);
  const [avifSupported, setAvifSupported] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const framesRef = useRef<SequenceFrame[]>([]);
  const resultUrlRef = useRef<string | null>(null);

  framesRef.current = frames;
  resultUrlRef.current = resultGif?.url || null;

  useEffect(() => {
    probeImageEncoderSupport('image/avif').then(setAvifSupported);
    return () => {
      framesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  // Live pre-compile preview timer honoring per-frame durationMs and loopMode
  useEffect(() => {
    if (!isPlayingPreview || frames.length < 2) return;
    let sequence = frames.map((_, idx) => idx);
    if (loopMode === 'reverse') {
      sequence = [...sequence].reverse();
    } else if (loopMode === 'boomerang' && sequence.length > 2) {
      sequence = [...sequence, ...sequence.slice(1, -1).reverse()];
    }

    let step = 0;
    let timer: number | null = null;
    const tick = () => {
      const targetIdx = sequence[step % sequence.length];
      setPreviewFrameIdx(targetIdx);
      const holdMs = Math.max(40, frames[targetIdx]?.durationMs || Math.round(1000 / fps));
      step += 1;
      timer = window.setTimeout(tick, holdMs);
    };
    tick();

    return () => {
      if (timer) window.clearTimeout(timer);
    };
  }, [isPlayingPreview, frames, fps, loopMode]);

  const handleAddFrames = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const allFiles = Array.from(fileList);
    const collectedImages: File[] = [];

    for (const f of allFiles) {
      if (/\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed') {
        try {
          const unzipped = await extractImagesFromZipArchive(f);
          collectedImages.push(...unzipped);
          if (unzipped.length > 0) {
            onToast(`Extracted ${unzipped.length} frames from ${f.name}`);
          }
        } catch {
          onToast(`Could not unpack ZIP archive "${f.name}"`);
        }
      } else if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(f.name)) {
        collectedImages.push(f);
      }
    }

    if (collectedImages.length === 0) {
      onToast('Select PNG, JPEG, WebP, GIF images or a .ZIP archive of frames.');
      return;
    }

    const defaultDuration = Math.round(1000 / fps);
    const added: SequenceFrame[] = collectedImages.map((file) => ({
      id: `frame-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      durationMs: defaultDuration,
    }));
    setFrames((prev) => [...prev, ...added]);
    setResultGif(null);
  };

  const handoff = useMemo<GifStudioHandoff>(
    () => ({
      sendFramesToMaker: (incoming) => {
        const defaultDur = Math.round(1000 / fps);
        const mapped: SequenceFrame[] = incoming.map((entry) => ({
          id: `handoff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file: entry.file,
          previewUrl: URL.createObjectURL(entry.file),
          durationMs: entry.durationMs || defaultDur,
        }));
        framesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
        setFrames(mapped);
        setResultGif(null);
        setActiveTab('maker');
        onToast(`Loaded ${mapped.length} frames into Animation Maker`);
      },
      sendFileToOptimizer: (file) => {
        setHandoffOptimizerFile(file);
        setActiveTab('optimizer');
        onToast(`Sent ${file.name} to Optimizer`);
      },
      sendFileToSplitter: (file) => {
        setHandoffSplitterFile(file);
        setActiveTab('splitter');
      },
      sendFileToVideoToAnim: (file) => {
        setHandoffVideoFile(file);
        setActiveTab('video-to-anim');
        onToast(`Loaded ${file.name} into Video to Animation`);
      },
      sendFileToStudio: onOpenFileInStudio,
    }),
    [fps, onOpenFileInStudio, onToast]
  );

  const handleLoadSampleSequence = async () => {
    const colors = [
      ['#101112', '#292A2D'],
      ['#1B1C1F', '#383A40'],
      ['#222428', '#4A4D55'],
      ['#16171A', '#2F3136'],
    ];
    const generated: File[] = [];
    for (let i = 0; i < colors.length; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 640, 360);
        grad.addColorStop(0, colors[i][0]);
        grad.addColorStop(1, colors[i][1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 640, 360);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.strokeRect(28, 28, 584, 304);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 28px monospace';
        ctx.fillText(`STATOR SEQUENCE FRAME 0${i + 1}`, 56, 175);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = '400 15px sans-serif';
        ctx.fillText('2-Pass Palettegen · APNG · WebP · Crossfade Sequencer', 56, 212);
      }
      const blob: Blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b || new Blob()), 'image/png')
      );
      generated.push(new File([blob], `stator-seq-0${i + 1}.png`, { type: 'image/png' }));
    }

    const added: SequenceFrame[] = generated.map((file, idx) => ({
      id: `sample-frame-${Date.now()}-${idx}`,
      file,
      previewUrl: URL.createObjectURL(file),
      durationMs: Math.round(1000 / fps),
    }));
    setFrames((prev) => [...prev, ...added]);
    setResultGif(null);
    setActiveTab('maker');
    onToast('Loaded 4 synthetic frames into Animation Maker');
  };

  const moveFrame = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= frames.length) return;
    playUiSound('tick');
    setFrames((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const duplicateFrame = (index: number) => {
    const src = frames[index];
    if (!src) return;
    playUiSound('tick');
    const copy: SequenceFrame = {
      id: `frame-dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file: src.file,
      previewUrl: URL.createObjectURL(src.file),
      durationMs: src.durationMs,
    };
    setFrames((prev) => {
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const removeFrame = (id: string) => {
    playUiSound('tick');
    setFrames((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const clearFrames = () => {
    playUiSound('tick');
    setIsPlayingPreview(false);
    frames.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    setFrames([]);
    setResultGif(null);
  };

  const handleBuildGif = async () => {
    if (frames.length < 2) {
      playUiSound('subtleError');
      onToast('Add at least 2 images to compile an animation.');
      return;
    }
    try {
      playUiSound('click');
      setIsBuilding(true);
      setBuildProgress(5);
      const output = await ffmpegManager.createGifFromImages(
        frames.map((f) => ({ file: f.file, durationMs: f.durationMs })),
        {
          fps,
          maxWidth,
          dither,
          loopMode,
          outputFormat,
          maxColors,
          loopCount,
          crossfadeFrames,
          fitMode,
          bgColor,
          transparencyOpt: true,
        },
        (pct) => setBuildProgress(pct)
      );
      if (resultGif?.url) URL.revokeObjectURL(resultGif.url);
      setResultGif(output);
      playUiSound('success');
      onToast(`Compiled ${outputFormat} (${formatFileSize(output.sizeBytes)})`);
    } catch (err: any) {
      playUiSound('subtleError');
      onToast(err?.message || `Failed to build animated ${outputFormat}`);
    } finally {
      setIsBuilding(false);
    }
  };

  const handleExportSpriteSheet = async () => {
    if (frames.length < 2) return;
    try {
      const sheet = await generateSpriteSheet(
        frames.map((f) => f.file),
        Math.min(4, frames.length),
        256,
        8
      );
      const a = document.createElement('a');
      a.href = sheet.url;
      a.download = sheet.filename;
      a.click();
      URL.revokeObjectURL(sheet.url);
      onToast(`Exported ${sheet.width}×${sheet.height} sprite sheet PNG`);
    } catch (err: any) {
      onToast(err?.message || 'Sprite sheet export failed');
    }
  };

  const handleCopyRecipeLink = async (recipe: (typeof CREATOR_RECIPES)[number]) => {
    const url = encodePresetRecipeUrl({
      name: recipe.title,
      targetFormat: recipe.targetFormat,
      settings: recipe.settings,
    });
    try {
      await navigator.clipboard.writeText(url);
      setCopiedRecipeId(recipe.id);
      onToast(`Copied shareable link for ${recipe.title}`);
      window.setTimeout(() => setCopiedRecipeId(null), 2000);
    } catch {
      onToast('Clipboard access denied.');
    }
  };

  const handleSaveBrandKit = (updated: BrandKit) => {
    setBrandKit(updated);
    saveBrandKit(updated);
  };

  const activePreviewFrame = frames[previewFrameIdx] || frames[0] || null;

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--stator-border)]">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--stator-fg-muted)] mb-1.5">
            <Film className="w-3.5 h-3.5" />
            <span>GIF · APNG · Animated WebP · AVIF · Sprite Sheets · Screen Recorder</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)]">
            GIF &amp; Animation Studio
          </h2>
          <p className="text-xs sm:text-sm text-[var(--stator-fg-muted)] mt-1 max-w-2xl">
            Complete local animation workbench: build sequences with crossfades &amp; custom palettes, split frames, optimize file sizes, cut sprite sheets, record your screen, or salvage broken animations.
          </p>
        </div>

        {activeTab === 'maker' && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={inputRef}
              type="file"
              accept="image/*,.zip,application/zip"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleAddFrames(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                void handleLoadSampleSequence();
              }}
              className="h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.985] stator-surface-elevated"
            >
              <Film className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
              <span>Load 4 Sample Frames</span>
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                inputRef.current?.click();
              }}
              className="h-9 px-3.5 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.985] stator-surface-elevated"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Images / ZIP</span>
            </button>
          </div>
        )}
      </div>

      {/* 7-Tab Unified Ezgif Sub-Navigation */}
      <ScrollableTabStrip ariaLabel="GIF & Animation Studio tools">
        <SegmentedControl<GifStudioTabId>
          layoutId="gif-studio-workspace-tabs"
          ariaLabel="GIF & Animation Studio tools"
          size="md"
          value={activeTab}
          onChange={handleSelectTab}
          options={[
            { value: 'maker', label: 'Maker' },
            { value: 'video-to-anim', label: 'Video to Anim' },
            { value: 'splitter', label: 'Frame Splitter' },
            { value: 'optimizer', label: 'Optimizer' },
            { value: 'sprites', label: 'Sprite Sheet' },
            { value: 'recorder', label: 'Screen Recorder' },
            { value: 'repair', label: 'Repair' },
          ]}
        />
      </ScrollableTabStrip>

      {/* Active Sub-Workspace */}
      <TabPanelTransition activeKey={activeTab} direction={tabDirection}>
          {activeTab === 'video-to-anim' ? (
            <VideoToAnimTab
              initialFile={handoffVideoFile}
              onClearInitialFile={() => setHandoffVideoFile(null)}
              handoff={handoff}
              onToast={onToast}
            />
          ) : activeTab === 'splitter' ? (
            <FrameSplitterTab
              initialFile={handoffSplitterFile}
              onClearInitialFile={() => setHandoffSplitterFile(null)}
              handoff={handoff}
              onToast={onToast}
            />
          ) : activeTab === 'optimizer' ? (
            <OptimizerTab
              initialFile={handoffOptimizerFile}
              onClearInitialFile={() => setHandoffOptimizerFile(null)}
              handoff={handoff}
              onToast={onToast}
            />
          ) : activeTab === 'sprites' ? (
            <SpriteSheetTab handoff={handoff} onToast={onToast} />
          ) : activeTab === 'recorder' ? (
            <ScreenRecorderTab handoff={handoff} onToast={onToast} />
          ) : activeTab === 'repair' ? (
            <RepairToolTab handoff={handoff} onToast={onToast} />
          ) : (
            /* MAKER TAB */
            <section
              onDragOver={(e) => {
                e.preventDefault();
                if (!isDragOverSeq) setIsDragOverSeq(true);
              }}
              onDragLeave={(e) => {
                const rel = e.relatedTarget as Node | null;
                if (rel && e.currentTarget.contains(rel)) return;
                setIsDragOverSeq(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOverSeq(false);
                if (e.dataTransfer.files?.length) {
                  playUiSound('click');
                  void handleAddFrames(e.dataTransfer.files);
                }
              }}
              className={`relative rounded-xl overflow-hidden border bg-[var(--stator-surface)] text-[var(--stator-fg)] transition-all duration-200 stator-surface-elevated ${
                isDragOverSeq
                  ? 'border-[var(--stator-cta-bg)] ring-2 ring-[var(--stator-cta-bg)]/20'
                  : 'border-[var(--stator-border)]'
              }`}
            >
              <AnimatePresence>
                {isDragOverSeq && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={STATOR_TRANSITION.overlay}
                    className="absolute inset-0 z-20 bg-[var(--stator-bg)]/85 backdrop-blur-[3px] flex items-center justify-center p-6 pointer-events-none"
                  >
                    <motion.div
                      initial={{ opacity: 0, scale: 0.96, y: 6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97, y: 4 }}
                      transition={STATOR_SPRING.sheet}
                      className="px-6 py-5 rounded-xl bg-[var(--stator-surface-2)] border border-[var(--stator-cta-bg)]/50 text-center space-y-1.5 shadow-lg"
                    >
                      <Upload className="w-5 h-5 mx-auto text-[var(--stator-fg)]" />
                      <p className="text-sm font-semibold text-[var(--stator-fg)]">Release frames or ZIP onto timeline</p>
                      <p className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                        PNG, JPEG, WebP, or .ZIP archives appended in sequence order
                      </p>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="px-4 sm:px-5 py-3 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span className="text-[var(--stator-fg)] font-medium">
                    {frames.length} {frames.length === 1 ? 'Frame' : 'Frames'}
                  </span>
                  <span>·</span>
                  <span>{fps} FPS</span>
                  <span>·</span>
                  <span>{maxWidth}px</span>
                  <span>·</span>
                  <span>{outputFormat === 'GIF' ? `${maxColors} colors` : outputFormat}</span>
                  <span>·</span>
                  <span>{loopCount === 0 ? '∞ Loop' : `${loopCount}×`}</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {frames.length >= 2 && (
                    <>
                      <motion.button
                        type="button"
                        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                        transition={STATOR_SPRING.tap}
                        onClick={() => setIsPlayingPreview((p) => !p)}
                        className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <MorphIcon
                          iconKey={isPlayingPreview ? 'pause' : 'play'}
                          icon={isPlayingPreview ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        />
                        <span>{isPlayingPreview ? 'Stop Preview' : 'Preview Loop'}</span>
                      </motion.button>
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('tick');
                          setFrames((prev) => [...prev].reverse());
                          onToast('Reversed frame order');
                        }}
                        className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                      >
                        Reverse Order
                      </button>
                      <button
                        type="button"
                        onClick={handleExportSpriteSheet}
                        className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Grid className="w-3 h-3" />
                        <span>Sprite Sheet</span>
                      </button>
                    </>
                  )}

                  {frames.length > 0 && (
                    <button
                      type="button"
                      onClick={clearFrames}
                      className="text-[11px] font-mono text-[var(--stator-fg-muted)] hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-5 space-y-5">
                {frames.length >= 2 && activePreviewFrame && (
                  <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 flex flex-col sm:flex-row items-center gap-4">
                    <div className="w-full sm:w-52 h-32 rounded stator-checkerboard border border-[var(--stator-border)] flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        src={activePreviewFrame.previewUrl}
                        alt={activePreviewFrame.file.name}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="text-xs space-y-1 flex-1">
                      <p className="font-mono text-[var(--stator-fg)] text-[10px] tracking-[0.06em]">
                        {isPlayingPreview ? 'Live Sequence Playback' : 'Selected Stage Frame'}
                      </p>
                      <p className="font-semibold text-[var(--stator-fg)]">{activePreviewFrame.file.name}</p>
                      <p className="font-mono tabular-nums text-[var(--stator-fg-muted)]">
                        Hold: {activePreviewFrame.durationMs} ms · Fit: {fitMode} · Crossfade: {crossfadeFrames} frames
                      </p>
                    </div>
                  </div>
                )}

                {frames.length === 0 ? (
                  <div
                    onClick={() => inputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inputRef.current?.click();
                      }
                    }}
                    className="border border-dashed border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] rounded-xl py-14 px-4 text-center cursor-pointer transition-colors bg-[var(--stator-surface-2)]/60"
                  >
                    <p className="text-base font-semibold text-[var(--stator-fg)]">
                      {isDragOverSeq
                        ? 'Release frames onto timeline'
                        : 'Drop or select 2+ image frames (or a .ZIP archive)'}
                    </p>
                    <p className="text-xs text-[var(--stator-fg-muted)] mt-1.5 max-w-md mx-auto">
                      Compile locally to GIF (2–256 colors), Animated WebP, APNG, Animated AVIF, MP4, or WebM with crossfade transitions and custom loop counts.
                    </p>
                  </div>
                ) : (
                  <Reorder.Group
                    axis="x"
                    values={frames}
                    onReorder={setFrames}
                    className="flex items-stretch gap-3 overflow-x-auto pb-1.5"
                  >
                    <AnimatePresence initial={false}>
                      {frames.map((frame, index) => (
                        <Reorder.Item
                          key={frame.id}
                          value={frame}
                          dragListener={frames.length > 1 && !reducedMotion}
                          layout={reducedMotion ? undefined : 'position'}
                          initial={{ opacity: 0, scale: 0.96, y: 6 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.94 }}
                          transition={
                            reducedMotion
                              ? STATOR_TRANSITION.micro
                              : {
                                  ...STATOR_SPRING.reorder,
                                  delay: getRowStaggerDelay(index),
                                }
                          }
                          className={`shrink-0 w-36 rounded-lg border overflow-hidden bg-[var(--stator-surface-2)] flex flex-col transition-colors cursor-grab active:cursor-grabbing ${
                            isPlayingPreview && previewFrameIdx === index
                              ? 'border-[var(--stator-cta-bg)] ring-1 ring-[#EEEDE9]'
                              : 'border-[var(--stator-border)] hover:border-[var(--stator-border-control)]'
                          }`}
                        >
                          <div
                            onClick={() => {
                              playUiSound('tick');
                              setPreviewFrameIdx(index);
                            }}
                            className="relative aspect-square stator-checkerboard flex items-center justify-center p-1.5 cursor-pointer"
                          >
                            {frames.length > 1 && (
                              <span
                                aria-hidden="true"
                                className="absolute top-1.5 left-1.5 w-4 h-4 rounded bg-[var(--stator-surface)]/90 border border-[var(--stator-border)] text-[var(--stator-fg-muted)] flex items-center justify-center"
                              >
                                <GripVertical className="w-2.5 h-2.5" />
                              </span>
                            )}
                            <img
                              src={frame.previewUrl}
                              alt={frame.file.name}
                              draggable={false}
                              className="w-full h-full object-contain pointer-events-none select-none"
                            />
                          </div>
                          <div className="px-2 py-1.5 border-t border-[var(--stator-border)] space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
                              <span>#{index + 1}</span>
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  onClick={() => moveFrame(index, -1)}
                                  className="p-0.5 hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                                  aria-label="Move earlier"
                                >
                                  <ArrowLeft className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={index === frames.length - 1}
                                  onClick={() => moveFrame(index, 1)}
                                  className="p-0.5 hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                                  aria-label="Move later"
                                >
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => duplicateFrame(index)}
                                  className="p-0.5 hover:text-[var(--stator-fg)] cursor-pointer"
                                  title="Duplicate frame"
                                  aria-label="Duplicate frame"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => removeFrame(frame.id)}
                                  className="p-0.5 hover:text-rose-400 cursor-pointer"
                                  aria-label="Remove frame"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 text-[10px] font-mono text-[var(--stator-fg-muted)]">
                              <span>ms:</span>
                              <input
                                type="number"
                                min={20}
                                max={5000}
                                step={20}
                                value={frame.durationMs}
                                onChange={(e) => {
                                  const val = Math.max(20, Number(e.target.value) || 80);
                                  setFrames((prev) =>
                                    prev.map((f) => (f.id === frame.id ? { ...f, durationMs: val } : f))
                                  );
                                }}
                                aria-label={`Frame ${index + 1} duration milliseconds`}
                                className="w-full px-1 py-0.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border)] text-[10px] text-[var(--stator-fg)]"
                              />
                            </div>
                          </div>
                        </Reorder.Item>
                      ))}
                    </AnimatePresence>
                  </Reorder.Group>
                )}

                <AnimatePresence>
                  {isBuilding && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={STATOR_TRANSITION.micro}
                      className="p-3.5 rounded-xl bg-[var(--stator-surface-2)] border border-[var(--stator-border)] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[var(--stator-fg)]">
                        <span className="inline-flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--stator-fg-muted)]" />
                          <span>Compiling {outputFormat} sequence…</span>
                        </span>
                        <span>{buildProgress}%</span>
                      </div>
                      <ProgressBar
                        percent={buildProgress}
                        active
                        heightClass="h-1.5"
                        className="!bg-[var(--stator-surface-2)] !border-[var(--stator-border)]"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence>
                  {resultGif && !isBuilding && (
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={STATOR_SPRING.editorial}
                      className="p-4 rounded-xl bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex flex-col sm:flex-row items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="w-24 h-24 rounded-lg stator-checkerboard border border-[var(--stator-border)] flex items-center justify-center overflow-hidden shrink-0">
                          {outputFormat === 'MP4' || outputFormat === 'WEBM' ? (
                            <video src={resultGif.url} autoPlay loop muted className="w-full h-full object-contain bg-black" />
                          ) : (
                            <img src={resultGif.url} alt="Compiled output" className="w-full h-full object-contain" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono text-[var(--stator-success)] inline-flex items-center gap-1.5">
                            <AnimatedCheckmark className="w-3.5 h-3.5 text-[var(--stator-success)]" />
                            <span>Compiled Output Ready</span>
                          </span>
                          <p className="text-sm font-medium text-[var(--stator-fg)] truncate mt-0.5">
                            {resultGif.outputName}
                          </p>
                          <p className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)] mt-0.5">
                            {resultGif.dimensions} · {formatFileSize(resultGif.sizeBytes)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(outputFormat === 'GIF' || outputFormat === 'WEBP' || outputFormat === 'APNG') && (
                          <button
                            type="button"
                            onClick={() =>
                              handoff.sendFileToOptimizer(
                                new File([resultGif.blob], resultGif.outputName, {
                                  type: resultGif.blob.type,
                                })
                              )
                            }
                            className="h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            <span>Optimize</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handoff.sendFileToSplitter(
                              new File([resultGif.blob], resultGif.outputName, {
                                type: resultGif.blob.type,
                              })
                            )
                          }
                          className="h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                          <span>Split</span>
                        </button>
                        <a
                          href={resultGif.url}
                          download={resultGif.outputName}
                          onClick={() => playUiSound('click')}
                          className="h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.985]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download {outputFormat}</span>
                        </a>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Granular Bottom HUD Control Bar */}
              <div className="px-4 sm:px-5 py-4 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)] space-y-3.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                      Frame Rate
                    </label>
                    <select
                      aria-label="Animation frame rate"
                      value={fps}
                      onChange={(e) => setFps(Number(e.target.value))}
                      className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
                    >
                      {[5, 8, 10, 12, 15, 20, 24, 30].map((v) => (
                        <option key={v} value={v}>
                          {v} FPS
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                      Max Width
                    </label>
                    <select
                      aria-label="Animation max width"
                      value={maxWidth}
                      onChange={(e) => setMaxWidth(Number(e.target.value))}
                      className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value={320}>320 px</option>
                      <option value={480}>480 px</option>
                      <option value={720}>720 px HD</option>
                      <option value={1080}>1080 px FHD</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                      Dither
                    </label>
                    <select
                      aria-label="Animation dither mode"
                      value={dither}
                      onChange={(e) => setDither(e.target.value as any)}
                      className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="sierra2_4a">Smooth (Sierra2)</option>
                      <option value="floyd_steinberg">Floyd-Steinberg</option>
                      <option value="bayer">Crisp UI (Bayer)</option>
                      <option value="none">Flat (Smallest)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                      Playback
                    </label>
                    <select
                      aria-label="Animation playback loop mode"
                      value={loopMode}
                      onChange={(e) => setLoopMode(e.target.value as any)}
                      className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="loop">Loop Forward</option>
                      <option value="boomerang">Boomerang</option>
                      <option value="reverse">Reverse</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                      Canvas Fit
                    </label>
                    <select
                      aria-label="Frame canvas alignment"
                      value={fitMode}
                      onChange={(e) => setFitMode(e.target.value as any)}
                      className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="contain">Fit (Contain)</option>
                      <option value="cover">Fill (Crop Cover)</option>
                      <option value="stretch">Stretch</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                      Output Format
                    </label>
                    <select
                      aria-label="Animation output format"
                      value={outputFormat}
                      onChange={(e) => setOutputFormat(e.target.value as any)}
                      className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="GIF">GIF</option>
                      <option value="WEBP">Animated WebP</option>
                      <option value="APNG">APNG</option>
                      <option value="AVIF">Animated AVIF</option>
                      <option value="MP4">MP4 Video</option>
                      <option value="WEBM">WebM Video</option>
                    </select>
                  </div>
                </div>

                {/* Second Granular Row: Palette Colors, Loop Count, Crossfade Frames, Background Matte & Compile CTA */}
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-1 border-t border-[#292A2D]">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1 items-end">
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                        <span>COLORS</span>
                        <span className="tabular-nums text-[var(--stator-fg)]">{maxColors}</span>
                      </div>
                      <PrecisionSlider
                        min={2}
                        max={256}
                        step={2}
                        value={maxColors}
                        onChange={setMaxColors}
                        aria-label="Maker GIF max colors"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                        <span>CROSSFADE</span>
                        <span className="tabular-nums text-[var(--stator-fg)]">{crossfadeFrames} frames</span>
                      </div>
                      <PrecisionSlider
                        min={0}
                        max={8}
                        step={1}
                        value={crossfadeFrames}
                        onChange={setCrossfadeFrames}
                        aria-label="Crossfade transition frames"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                        Loops (0 = ∞)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={loopCount}
                        onChange={(e) => setLoopCount(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
                        aria-label="Animation loop count"
                        className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                        Matte Background
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setBgColor(bgColor === 'transparent' ? '#101112' : 'transparent')}
                          className="h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg)] flex-1 cursor-pointer"
                        >
                          {bgColor === 'transparent' ? 'Alpha' : bgColor}
                        </button>
                        {bgColor !== 'transparent' && (
                          <input
                            type="color"
                            value={bgColor}
                            onChange={(e) => setBgColor(e.target.value)}
                            aria-label="Matte background color"
                            className="w-8 h-8 p-0.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] cursor-pointer"
                          />
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isBuilding || frames.length < 2}
                    onClick={handleBuildGif}
                    className="h-9 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white disabled:opacity-40 text-[#191A1D] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-all duration-150 active:scale-[0.985]"
                  >
                    {isBuilding ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span className="font-mono tabular-nums">Compiling ({buildProgress}%)</span>
                      </>
                    ) : (
                      <>
                        <Film className="w-3.5 h-3.5" />
                        <span>Compile {outputFormat}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              {(outputFormat === 'WEBP' || outputFormat === 'APNG' || outputFormat === 'AVIF') && (
                <div className="px-4 sm:px-5 py-2 border-t border-[var(--stator-border)] bg-[#151618] text-[11px] text-[var(--stator-fg-muted)] flex items-center gap-2">
                  <Archive className="w-3.5 h-3.5 shrink-0 text-[var(--stator-fg-muted)]" />
                  {outputFormat === 'WEBP' && (
                    <span>
                      Animated WebP encodes lossy loop frames directly in WebAssembly via <code className="font-mono text-[var(--stator-fg)]">libwebp</code>.
                    </span>
                  )}
                  {outputFormat === 'APNG' && (
                    <span>
                      APNG preserves full 24-bit color and smooth alpha transparency with lossless frame deltas.
                    </span>
                  )}
                  {outputFormat === 'AVIF' && (
                    <span>
                      Animated AVIF uses software AV1 (<code className="font-mono text-[var(--stator-fg)]">libaom-av1</code>) in WASM; encoding is CPU-intensive; prefer Animated WebP or APNG for long sequences.
                    </span>
                  )}
                </div>
              )}
            </section>
          )}
      </TabPanelTransition>

      {/* Creator Recipes & Brand Kit */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-[var(--stator-surface)] border border-[var(--stator-border)] rounded-xl overflow-hidden flex flex-col stator-surface-elevated">
          <div className="px-5 py-3.5 border-b border-[var(--stator-border)] flex items-center justify-between">
            <h3 className="text-sm font-medium text-[var(--stator-fg)]">
              Shareable Creator Presets
            </h3>
            <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">URL-Encoded State</span>
          </div>

          <div className="divide-y divide-[var(--stator-border)]">
            {CREATOR_RECIPES.map((recipe) => (
              <div
                key={recipe.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs sm:text-[13px] font-medium text-[var(--stator-fg)]">
                      {recipe.title}
                    </p>
                    <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      · {recipe.targetFormat}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[var(--stator-fg-muted)] mt-0.5">
                    {recipe.summary}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onApplyCreatorRecipe(
                        { ...DEFAULT_PRESET_SETTINGS, ...recipe.settings },
                        recipe.title,
                        recipe.targetFormat
                      )
                    }
                    title={
                      recipe.targetFormat === 'AVIF' && !avifSupported
                        ? 'Uses lazy-loaded self-hosted WASM AVIF encoder'
                        : undefined
                    }
                    className="h-8 px-3 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium cursor-pointer transition-colors"
                  >
                    {recipe.targetFormat === 'AVIF' && !avifSupported
                      ? 'Apply (WASM AVIF)'
                      : 'Apply to Studio'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyRecipeLink(recipe)}
                    className="h-8 px-3 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedRecipeId === recipe.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--stator-success)]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                        <span>Share URL</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-[var(--stator-surface)] border border-[var(--stator-border)] rounded-xl overflow-hidden flex flex-col stator-surface-elevated">
          <div className="px-5 py-3.5 border-b border-[var(--stator-border)] flex items-center gap-2">
            <Palette className="w-4 h-4 text-[var(--stator-fg-muted)] shrink-0" />
            <h3 className="text-sm font-medium text-[var(--stator-fg)]">
              Local Brand Defaults
            </h3>
          </div>

          <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--stator-fg-muted)] mb-1.5">
                  Studio / Channel Identifier
                </label>
                <input
                  type="text"
                  aria-label="Studio or channel identifier"
                  value={brandKit.brandName}
                  onChange={(e) => handleSaveBrandKit({ ...brandKit, brandName: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--stator-fg-muted)] mb-1.5">
                    Default Framing
                  </label>
                  <select
                    aria-label="Default framing aspect ratio"
                    value={brandKit.defaultAspect}
                    onChange={(e) =>
                      handleSaveBrandKit({ ...brandKit, defaultAspect: e.target.value as any })
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
                  >
                    <option value="original">Original</option>
                    <option value="9:16">9:16 Vertical</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="4:5">4:5 Portrait</option>
                    <option value="16:9">16:9 Wide</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--stator-fg-muted)] mb-1.5">
                    Reference Swatch
                  </label>
                  <input
                    type="color"
                    aria-label="Brand reference swatch color"
                    value={brandKit.accentColor}
                    onChange={(e) =>
                      handleSaveBrandKit({ ...brandKit, accentColor: e.target.value })
                    }
                    className="w-full h-9 p-1 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onApplyCreatorRecipe(
                  {
                    ...DEFAULT_PRESET_SETTINGS,
                    aspectCrop: brandKit.defaultAspect,
                    videoBitrate: 'high',
                    watermark: brandKit.brandName.trim()
                      ? {
                          enabled: true,
                          text: brandKit.brandName.trim(),
                          position: 'bottom-right',
                          opacity: 0.78,
                          color: brandKit.accentColor,
                        }
                      : undefined,
                  },
                  `${brandKit.brandName} Brand Defaults`
                );
              }}
              className="w-full h-9 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-xs font-medium text-[var(--stator-fg)] cursor-pointer"
            >
              Apply Framing &amp; Watermark to Studio
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
