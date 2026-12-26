import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  ChevronRight,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  AlertTriangle,
  Zap,
  Download,
  Loader2,
  Package,
  Captions,
  Upload,
  Camera,
  Music,
  Plus,
  Trash2,
  ScanSearch,
  ImagePlus,
  Crop,
  Film,
  Check,
} from 'lucide-react';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_MEDIA_EFFECTS,
  DEFAULT_PRESET_SETTINGS,
  PresetSettings,
  QueueItem,
  RotationDegrees,
  SubtitleCue,
  TARGET_FORMAT_OPTIONS,
} from '../../types/queue.ts';
import {
  applyCompressionGoalToPreset,
  evaluateTargetSizeFeasibility,
} from '../../utils/compressionEngine.ts';
import { isAnimatedImageFile, probeImageEncoderSupport } from '../../utils/formatCapabilities.ts';
import { detectAutoCropBounds } from '../../utils/pixelEffects.ts';
import { parseSubtitlesText, serializeCuesToSrt } from '../../utils/subtitles.ts';
import { hasActiveWatermark } from '../../utils/watermarkRenderer.ts';
import { svgMarkupToSafeDataUrl } from '../../utils/mediaSecurity.ts';
import { STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import {
  AccordionPanel,
  AnimatedCheckmark,
  AnimatedNumber,
  PrecisionSlider,
  ProgressBar,
  SegmentedControl,
  ToggleSwitch,
} from '../ui/Primitives.tsx';
const ExifInspectorModal = lazy(() =>
  import('./ExifInspectorModal.tsx').then((m) => ({ default: m.ExifInspectorModal }))
);
import { EffectsInspectorSection } from './EffectsInspectorSection.tsx';
import { GifStudioTabId } from '../gif-studio/types.ts';
import {
  InspectorTabId,
  STUDIO_DESTINATION_PRESETS,
  estimateOutputSize,
  extractActiveEdits,
  getModifiedTabCounts,
} from '../../lib/studioFeedback.ts';
import { STATOR_SPRING, useStatorReducedMotion } from '../../lib/motion.ts';
import { TabPanelTransition } from '../ui/MotionPrimitives.tsx';

export interface StudioInspectorProps {
  item: QueueItem | null;
  activeTab?: InspectorTabId;
  onChangeTab?: (tab: InspectorTabId) => void;
  isDirtySinceExport?: boolean;
  onStudioFeedback?: (label: string, detail?: string) => void;
  onUpdateTargetFormat: (id: string, format: string) => void;
  onUpdatePresetSettings: (id: string, settings: PresetSettings, label?: string) => void;
  onPreviewPresetSettings?: (id: string, settings: PresetSettings) => void;
  onCommitPresetGesture?: (id: string, settings: PresetSettings, label?: string) => void;
  onStartConversion: (id: string) => void;
  onCancelConversion: (id: string) => void;
  onReconnectFile: (id: string, file: File) => void;
  onGenerateIconPack: (item: QueueItem) => void;
  onExtractVideoFrame?: (item: QueueItem) => void;
  busyAction?: 'icon-pack' | 'extract-frame' | null;
  doneAction?: 'icon-pack' | 'extract-frame' | null;
  onReplaceVideoAudio?: (itemId: string, audioFile: File) => void;
  eyedropperActive?: boolean;
  onToggleEyedropper?: () => void;
  onOpenInGifStudio?: (tab: GifStudioTabId) => void;
  onToast: (msg: string) => void;
  onShowUndoToast?: (message: string, onUndo: () => void, undoLabel?: string) => void;
}

const INSPECTOR_TABS: ReadonlyArray<{ id: InspectorTabId; label: string }> = [
  { id: 'output', label: 'Output' },
  { id: 'adjust', label: 'Adjust' },
  { id: 'effects', label: 'Effects' },
  { id: 'metadata', label: 'Meta' },
];

export const StudioInspector: React.FC<StudioInspectorProps> = ({
  item,
  activeTab,
  onChangeTab,
  isDirtySinceExport = false,
  onStudioFeedback,
  onUpdateTargetFormat,
  onUpdatePresetSettings,
  onPreviewPresetSettings,
  onCommitPresetGesture,
  onStartConversion,
  onCancelConversion,
  onReconnectFile,
  onGenerateIconPack,
  onExtractVideoFrame,
  busyAction = null,
  doneAction = null,
  onReplaceVideoAudio,
  eyedropperActive = false,
  onToggleEyedropper,
  onOpenInGifStudio,
  onToast,
  onShowUndoToast,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const [internalTab, setInternalTab] = useState<InspectorTabId>('output');
  const [tabDirection, setTabDirection] = useState<number>(1);
  const inspectorTab = activeTab ?? internalTab;
  const setInspectorTab = (tab: InspectorTabId) => {
    const prevIdx = INSPECTOR_TABS.findIndex((t) => t.id === inspectorTab);
    const nextIdx = INSPECTOR_TABS.findIndex((t) => t.id === tab);
    if (prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
      setTabDirection(nextIdx > prevIdx ? 1 : -1);
    }
    setInternalTab(tab);
    onChangeTab?.(tab);
  };

  const [showAdvanced, setShowAdvanced] = useState(true);
  const [showTonePanel, setShowTonePanel] = useState(true);
  const [showWatermarkPanel, setShowWatermarkPanel] = useState(true);
  const [showSubtitlesPanel, setShowSubtitlesPanel] = useState(false);
  const [showExifModal, setShowExifModal] = useState(false);
  const [avifSupported, setAvifSupported] = useState(true);
  const [webpSupported, setWebpSupported] = useState(true);
  const [isAnimatedImageSource, setIsAnimatedImageSource] = useState(false);
  const [enableStaticAnimatedOutput, setEnableStaticAnimatedOutput] = useState(false);
  const [scanningBlackBars, setScanningBlackBars] = useState(false);
  const [targetMbClampNote, setTargetMbClampNote] = useState<string | null>(null);
  const clampTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clampTimerRef.current) window.clearTimeout(clampTimerRef.current);
    };
  }, []);

  const reconnectInputRef = useRef<HTMLInputElement>(null);
  const subtitleInputRef = useRef<HTMLInputElement>(null);
  const replaceAudioInputRef = useRef<HTMLInputElement>(null);
  const watermarkLogoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    probeImageEncoderSupport('image/avif').then(setAvifSupported);
    probeImageEncoderSupport('image/webp').then(setWebpSupported);
  }, []);

  const activeItemId = item?.id;
  const activeItemFile = item?.file;
  const activeItemCategory = item?.typeCategory;

  useEffect(() => {
    setEnableStaticAnimatedOutput(false);
    if (!activeItemFile || activeItemCategory !== 'image') {
      setIsAnimatedImageSource(false);
      return;
    }
    let cancelled = false;
    void isAnimatedImageFile(activeItemFile)
      .then((animated) => {
        if (!cancelled) setIsAnimatedImageSource(Boolean(animated));
      })
      .catch(() => {
        if (!cancelled) setIsAnimatedImageSource(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeItemId, activeItemFile, activeItemCategory]);

  if (!item) {
    return (
      <div className="p-5 text-center space-y-2">
        <p className="text-xs font-medium text-[var(--stator-fg)]">No active asset</p>
        <p className="text-[11px] text-[var(--stator-fg-muted)]">
          Select or drop a media file to inspect its compression, crop, filter, and output settings.
        </p>
      </div>
    );
  }

  const preset: PresetSettings = item.presetSettings || { ...DEFAULT_PRESET_SETTINGS };
  const adjustments = preset.adjustments || { ...DEFAULT_ADJUSTMENTS };
  const effects = preset.effects || { ...DEFAULT_MEDIA_EFFECTS };
  const isAnimTarget = ['GIF', 'APNG', 'WEBP', 'AVIF'].includes(item.targetFormat);
  const isAnimatedSource = item.typeCategory === 'video' || isAnimatedImageSource;
  const watermark = preset.watermark || {
    enabled: false,
    mode: 'text' as const,
    text: '',
    position: 'bottom-right' as const,
    opacity: 0.75,
    scale: 1,
    angle: -30,
  };
  const wmActive = hasActiveWatermark(watermark);
  const formats = TARGET_FORMAT_OPTIONS[item.typeCategory] || [];
  const activeEdits = extractActiveEdits(item, preset);
  const tabCounts = getModifiedTabCounts(activeEdits);
  const sizeEstimate = estimateOutputSize(item, preset);
  const destinationPresets = STUDIO_DESTINATION_PRESETS.filter(
    (p) => p.category === item.typeCategory
  );

  const updatePreset = (patch: Partial<PresetSettings>, label: string, detail?: string) => {
    onUpdatePresetSettings(item.id, { ...preset, ...patch }, label);
    onStudioFeedback?.(label, detail);
  };

  const previewPreset = (patch: Partial<PresetSettings>, hudLabel?: string, hudDetail?: string) => {
    const next = { ...preset, ...patch };
    if (onPreviewPresetSettings) {
      onPreviewPresetSettings(item.id, next);
    } else {
      onUpdatePresetSettings(item.id, next);
    }
    if (hudLabel) onStudioFeedback?.(hudLabel, hudDetail);
  };

  const commitPreset = (patch: Partial<PresetSettings>, label: string, hudDetail?: string) => {
    const next = { ...preset, ...patch };
    if (onCommitPresetGesture) {
      onCommitPresetGesture(item.id, next, label);
    } else {
      onUpdatePresetSettings(item.id, next, label);
    }
    onStudioFeedback?.(label, hudDetail);
  };

  const handleAutoCropMargins = async () => {
    if (!item.file || item.typeCategory !== 'image') return;
    try {
      const bitmap = await createImageBitmap(item.file);
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(4, Math.round(bitmap.width * scale));
      const h = Math.max(4, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return;
      }
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
      const data = ctx.getImageData(0, 0, w, h).data;
      const bounds = detectAutoCropBounds(data, w, h, preset.autoCropTolerance ?? 16);
      if (!bounds) {
        onToast('No uniform or transparent margins detected to auto-crop.');
        return;
      }
      const normRect = {
        x: Math.max(0, Math.min(0.92, bounds.x / w)),
        y: Math.max(0, Math.min(0.92, bounds.y / h)),
        w: Math.max(0.08, Math.min(1, bounds.w / w)),
        h: Math.max(0.08, Math.min(1, bounds.h / h)),
      };
      updatePreset(
        {
          cropRect: normRect,
          autoCropMargins: true,
        },
        'Auto-crop margins'
      );
      playUiSound('click');
      onToast(
        `Auto-cropped to ${Math.round(normRect.w * 100)}% × ${Math.round(normRect.h * 100)}%`
      );
    } catch {
      onToast('Could not analyze image pixels for auto-crop.');
    }
  };

  const feasibility = evaluateTargetSizeFeasibility(
    item.typeCategory,
    preset.targetMaxSizeMb,
    item.durationSeconds,
    item.sizeBytes,
    {
      trimStart: preset.trimStart,
      trimEnd: preset.trimEnd,
      playbackSpeed: preset.playbackSpeed,
      audioMuted: preset.videoAudioBitrate === 'mute',
    }
  );

  const handleImportSubtitles = async (file: File) => {
    const text = await file.text();
    const parsed = parseSubtitlesText(text);
    if (parsed.length === 0) {
      onToast('No valid SRT or VTT cues found in that file.');
      return;
    }
    updatePreset({ subtitleCues: parsed }, 'Import subtitle cues');
    onToast(`Loaded ${parsed.length} subtitle cue${parsed.length === 1 ? '' : 's'}`);
  };

  const addManualSubtitleCue = () => {
    const existing = preset.subtitleCues || [];
    const lastEnd = existing.length > 0 ? existing[existing.length - 1].endSec : 0;
    const nextCue: SubtitleCue = {
      id: `cue-${Date.now()}`,
      startSec: Number(lastEnd.toFixed(1)),
      endSec: Number((lastEnd + 3).toFixed(1)),
      text: 'New caption',
    };
    updatePreset({ subtitleCues: [...existing, nextCue] }, 'Add subtitle cue');
  };

  return (
    <div className="flex flex-col h-full">
      <input
        ref={reconnectInputRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onReconnectFile(item.id, f);
          e.target.value = '';
        }}
      />
      <input
        ref={subtitleInputRef}
        type="file"
        accept=".srt,.vtt,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportSubtitles(f);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceAudioInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && onReplaceVideoAudio) onReplaceVideoAudio(item.id, f);
          e.target.value = '';
        }}
      />
      <input
        ref={watermarkLogoInputRef}
        type="file"
        accept="image/png,image/svg+xml,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            const isSvg = f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
            if (isSvg) {
              f.text()
                .then((raw) => {
                  const safeUrl = svgMarkupToSafeDataUrl(raw);
                  updatePreset(
                    {
                      watermark: {
                        ...watermark,
                        enabled: true,
                        mode: watermark.mode === 'tiled' ? 'tiled' : 'logo',
                        logoDataUrl: safeUrl,
                      },
                    },
                    'Upload watermark logo'
                  );
                  onToast(`Loaded sanitized SVG watermark logo: ${f.name}`);
                })
                .catch(() => {
                  onToast('Could not read SVG watermark file.');
                });
            } else {
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  updatePreset(
                    {
                      watermark: {
                        ...watermark,
                        enabled: true,
                        mode: watermark.mode === 'tiled' ? 'tiled' : 'logo',
                        logoDataUrl: reader.result,
                      },
                    },
                    'Upload watermark logo'
                  );
                  onToast(`Loaded watermark logo: ${f.name}`);
                }
              };
              reader.readAsDataURL(f);
            }
          }
          e.target.value = '';
        }}
      />

      {/* 4-Tab Inspector Header Bar with Modified Indicator Counts */}
      <div className="px-3 py-2 border-b border-[var(--stator-border)] bg-[var(--stator-surface)] shrink-0">
        <LayoutGroup id="stator-inspector-tabs">
          <div
            role="tablist"
            aria-label="Inspector sections"
            className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)]"
          >
            {INSPECTOR_TABS.map((t) => {
              const isActive = inspectorTab === t.id;
              const modCount = tabCounts[t.id];
              return (
                <motion.button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                  transition={STATOR_SPRING.tap}
                  onClick={() => {
                    if (!isActive) {
                      playUiSound('tick');
                      setInspectorTab(t.id);
                    }
                  }}
                  className={`relative h-7 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'text-[var(--stator-cta-fg)]'
                      : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="stator-inspector-active-tab"
                      transition={STATOR_SPRING.snappy}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-[var(--stator-cta-bg)] stator-surface-elevated"
                    />
                  )}
                  <span className="relative z-10">{t.label}</span>
                  {modCount > 0 && (
                    <span
                      aria-label={`${modCount} modified`}
                      className={`relative z-10 text-[11px] font-mono tabular-nums leading-none ${
                        isActive ? 'opacity-85' : 'text-[var(--stator-fg)] font-semibold'
                      }`}
                    >
                      {modCount}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
        </LayoutGroup>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Missing / Reconnect Banner */}
        {item.needsReconnect && (
          <div className="p-3 rounded-lg bg-[var(--stator-warning-soft)] border border-[var(--stator-warning)]/35 space-y-2">
            <div className="flex items-start gap-2 text-xs text-[var(--stator-warning)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Source File Not Cached</p>
                <p className="text-[11px] text-[var(--stator-fg)] opacity-90 mt-0.5">
                  Large files are referenced cleanly without bloating local storage. Reconnect{' '}
                  <span className="font-mono">{item.name}</span> to edit or export.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => reconnectInputRef.current?.click()}
              className="w-full h-8 rounded-md bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-semibold cursor-pointer transition-colors"
            >
              Reconnect Source File
            </button>
          </div>
        )}

        {/* Animated 4-Tab Panel Container */}
        <TabPanelTransition activeKey={inspectorTab} direction={tabDirection} className="space-y-5">
        {/* TAB 1: OUTPUT — Destination Presets, Format, Live Size Estimate, Compression & Resize */}
        {inspectorTab === 'output' && (
          <section className="space-y-4">
            {/* One-Click Destination Presets */}
            {destinationPresets.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between pb-1 border-b border-[var(--stator-border)]">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--stator-fg-subtle)]">
                    Destination Presets
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[var(--stator-fg-subtle)]">
                    1-Click
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5" data-testid="destination-presets-grid">
                  {destinationPresets.map((dp) => {
                    const isMatched =
                      item.targetFormat === dp.targetFormat &&
                      (!dp.patch.imageQuality || preset.imageQuality === dp.patch.imageQuality) &&
                      (!dp.patch.compressionGoal || preset.compressionGoal === dp.patch.compressionGoal) &&
                      (!dp.patch.imageResize || preset.imageResize === dp.patch.imageResize) &&
                      (!dp.patch.cropRect ||
                        (Boolean(preset.cropRect) &&
                          Math.abs((preset.cropRect?.w ?? 0) - dp.patch.cropRect.w) < 0.02 &&
                          Math.abs((preset.cropRect?.h ?? 0) - dp.patch.cropRect.h) < 0.02));
                    return (
                      <button
                        key={dp.id}
                        type="button"
                        onClick={() => {
                          playUiSound('click');
                          onUpdateTargetFormat(item.id, dp.targetFormat);
                          onUpdatePresetSettings(
                            item.id,
                            { ...preset, ...dp.patch },
                            `Preset: ${dp.name}`
                          );
                          onStudioFeedback?.('Preset Applied', dp.name);
                        }}
                        title={dp.subtitle}
                        className={`px-2.5 py-2 rounded-lg border text-left transition-all cursor-pointer active:scale-[0.985] min-w-0 ${
                          isMatched
                            ? 'bg-[var(--stator-cta-bg)] border-transparent text-[var(--stator-cta-fg)] stator-surface-elevated'
                            : 'bg-[var(--stator-surface-2)]/70 hover:bg-[var(--stator-surface-2)] border-[var(--stator-border)] text-[var(--stator-fg)]'
                        }`}
                      >
                        <div className="text-[11px] font-semibold leading-snug break-words">
                          {dp.name}
                        </div>
                        <div
                          className={`text-[10px] leading-snug mt-0.5 break-words ${
                            isMatched ? 'opacity-80' : 'text-[var(--stator-fg-muted)]'
                          }`}
                        >
                          {dp.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Output Format */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--stator-fg-subtle)] mb-1.5">
                Output Format
              </label>
              <select
                value={item.targetFormat}
                onChange={(e) => {
                  const fmt = e.target.value;
                  onUpdateTargetFormat(item.id, fmt);
                  onStudioFeedback?.('Output Format', fmt);
                }}
                aria-label="Target output format"
                className="w-full h-9 px-2.5 rounded-md bg-[var(--stator-surface-2)] stator-well border border-[var(--stator-border-control)] text-xs font-mono font-medium text-[var(--stator-fg)] cursor-pointer"
              >
                {formats.map((fmt) => {
                  const disabled = fmt === 'WEBP' && !webpSupported;
                  const isAvifWasm = fmt === 'AVIF' && !avifSupported;
                  return (
                    <option key={fmt} value={fmt} disabled={disabled}>
                      {fmt}
                      {disabled
                        ? ' (Browser unsupported)'
                        : isAvifWasm
                        ? ' (WASM Encoder)'
                        : ''}
                    </option>
                  );
                })}
              </select>
              {item.typeCategory === 'image' && item.targetFormat === 'AVIF' && (
                <p
                  data-testid="codec-encoder-note"
                  className="mt-1 text-[11px] text-[var(--stator-fg-subtle)] leading-snug"
                >
                  {avifSupported
                    ? 'Native browser AVIF encoder available locally.'
                    : 'AVIF exports automatically via Stator’s self-hosted libaom WASM encoder (cached locally after first use).'}
                </p>
              )}
              {item.typeCategory === 'image' && item.targetFormat === 'WEBP' && (
                <p
                  data-testid="codec-encoder-note"
                  className="mt-1 text-[11px] text-[var(--stator-fg-subtle)] leading-snug"
                >
                  {webpSupported
                    ? 'Native local WebP encoder active (supports alpha transparency and adjustable quality).'
                    : 'Native WebP canvas encoding is unavailable in this browser runtime.'}
                </p>
              )}
            </div>

            {/* Live Pre-Export Output Size & Savings Estimator */}
            {sizeEstimate && (
              <div
                data-studio-size-estimate="true"
                className="p-3 rounded-lg bg-[var(--stator-canvas)] specular-card space-y-2"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--stator-fg-subtle)]">
                    Estimated Output
                  </span>
                  <span className="font-mono tabular-nums text-[10px] text-[var(--stator-fg-subtle)]">
                    {sizeEstimate.confidenceNote}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <div className="text-xs text-[var(--stator-fg)]">
                    <span className="text-[var(--stator-fg-muted)]">{item.sizeFormatted}</span>
                    <span className="mx-1.5 text-[var(--stator-fg-subtle)]">→</span>
                    <span className="font-semibold">
                      {sizeEstimate.estimatedBytes >= 1024 * 1024 ? (
                        <AnimatedNumber
                          value={sizeEstimate.estimatedBytes / (1024 * 1024)}
                          format={(n) => `~${n.toFixed(2)} MB`}
                        />
                      ) : (
                        <AnimatedNumber
                          value={sizeEstimate.estimatedBytes / 1024}
                          format={(n) => `~${Math.round(n)} KB`}
                        />
                      )}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      sizeEstimate.isSaving
                        ? 'text-[var(--stator-success)]'
                        : 'text-[var(--stator-fg-muted)]'
                    }`}
                  >
                    {sizeEstimate.deltaPct > 0 ? (
                      <AnimatedNumber
                        value={sizeEstimate.deltaPct}
                        format={(n) => `Est. -${Math.round(n)}%`}
                      />
                    ) : sizeEstimate.deltaPct < 0 ? (
                      <AnimatedNumber
                        value={Math.abs(sizeEstimate.deltaPct)}
                        format={(n) => `+${Math.round(n)}%`}
                      />
                    ) : (
                      'Same'
                    )}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--stator-surface-2)] overflow-hidden">
                  <div
                    style={{
                      width: `${Math.max(
                        6,
                        Math.min(100, Math.round((sizeEstimate.estimatedBytes / Math.max(1, item.sizeBytes || 1)) * 100))
                      )}%`,
                    }}
                    className={`h-full rounded-full transition-[width] duration-200 ${
                      sizeEstimate.isSaving ? 'bg-[var(--stator-success)]' : 'bg-[var(--stator-fg-muted)]'
                    }`}
                  />
                </div>
              </div>
            )}

            {/* Compression Goal */}
            <div className="pt-2 border-t border-[var(--stator-border)]">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--stator-fg-subtle)] mb-1.5">
                Compression Goal
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'smaller', label: 'Smaller File' },
                    { id: 'balanced', label: 'Balanced' },
                    { id: 'highest', label: 'Highest Quality' },
                    { id: 'target-size', label: 'Target MB' },
                  ] as const
                ).map((g) => {
                  const active = (preset.compressionGoal || 'balanced') === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        playUiSound('tick');
                        onUpdatePresetSettings(
                          item.id,
                          applyCompressionGoalToPreset(preset, g.id, item.typeCategory),
                          `Compression: ${g.label}`
                        );
                        onStudioFeedback?.('Compression Goal', g.label);
                      }}
                      className={`h-8 px-2 rounded-lg text-[11px] font-medium border cursor-pointer transition-all active:scale-[0.98] ${
                        active
                          ? 'bg-[var(--stator-cta-bg)] border-transparent text-[var(--stator-cta-fg)] stator-surface-elevated'
                          : 'bg-[var(--stator-surface-2)] border-[var(--stator-border-control)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>

              {preset.compressionGoal === 'target-size' && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={item.typeCategory === 'image' ? 0.02 : 0.5}
                      max={1500}
                      step={item.typeCategory === 'image' ? 0.05 : 0.5}
                      value={preset.targetMaxSizeMb ?? (item.typeCategory === 'image' ? 0.5 : 10)}
                      onChange={(e) => {
                        const floor = item.typeCategory === 'image' ? 0.02 : 0.5;
                        const ceiling = 1500;
                        const parsed = Number(e.target.value);
                        let nextVal = floor;
                        let clamped = false;
                        if (!Number.isFinite(parsed) || parsed < floor) {
                          nextVal = floor;
                          clamped = e.target.value !== '';
                        } else if (parsed > ceiling) {
                          nextVal = ceiling;
                          clamped = true;
                        } else {
                          nextVal = parsed;
                        }
                        if (clamped) {
                          setTargetMbClampNote(`Clamped to ${floor}–${ceiling} MB`);
                          if (clampTimerRef.current) window.clearTimeout(clampTimerRef.current);
                          clampTimerRef.current = window.setTimeout(
                            () => setTargetMbClampNote(null),
                            2200
                          );
                        }
                        updatePreset(
                          { targetMaxSizeMb: nextVal },
                          'Target size budget',
                          `≤ ${nextVal} MB`
                        );
                      }}
                      aria-label="Target maximum size in MB"
                      className="w-24 h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono tabular-nums text-[var(--stator-fg)]"
                    />
                    <span className="text-xs font-mono text-[var(--stator-fg-muted)]">MB max</span>
                  </div>
                  <AnimatePresence>
                    {targetMbClampNote && (
                      <motion.p
                        initial={{ opacity: 0, y: -2 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.14 }}
                        role="status"
                        className="text-[11px] font-mono text-[var(--stator-warning)]"
                      >
                        {targetMbClampNote}
                      </motion.p>
                    )}
                  </AnimatePresence>
                  {!feasibility.feasible && feasibility.warning && (
                    <p className="text-[11px] text-[var(--stator-warning)] leading-snug">
                      {feasibility.warning}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Direct Quality / CRF / Bitrate Slider (Front & Center in Output Tab) */}
            {item.typeCategory === 'image' && (
              <div className="space-y-1 pt-1">
                <div className="flex justify-between font-mono tabular-nums text-[11px] text-[var(--stator-fg-muted)]">
                  <span>Encoder Quality</span>
                  <span
                    className={
                      preset.imageQuality !== DEFAULT_PRESET_SETTINGS.imageQuality
                        ? 'text-[var(--stator-fg)] font-semibold'
                        : ''
                    }
                  >
                    {preset.imageQuality}%
                  </span>
                </div>
                <PrecisionSlider
                  aria-label="Image encoder quality"
                  title="Double-click to reset to 90%"
                  min={10}
                  max={100}
                  value={preset.imageQuality}
                  defaultValueForReset={90}
                  onChange={(val) => previewPreset({ imageQuality: val }, 'Encoder Quality', `${val}%`)}
                  onPointerUp={(e) => {
                    const v = Number(e.currentTarget.value);
                    commitPreset({ imageQuality: v }, 'Image quality', `${v}%`);
                  }}
                  onKeyUp={(e) => {
                    const v = Number(e.currentTarget.value);
                    commitPreset({ imageQuality: v }, 'Image quality', `${v}%`);
                  }}
                  className="w-full"
                />
              </div>
            )}

            {item.typeCategory === 'video' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    CRF / Bitrate
                  </label>
                  <select
                    aria-label="Video CRF or bitrate"
                    value={preset.videoBitrate}
                    onChange={(e) =>
                      updatePreset({ videoBitrate: e.target.value as any }, 'Video bitrate', e.target.value)
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  >
                    <option value="high">High (CRF 18)</option>
                    <option value="balanced">Balanced (CRF 23)</option>
                    <option value="compact">Compact (CRF 28)</option>
                    <option value="lossless">Lossless</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    Video Audio
                  </label>
                  <select
                    aria-label="Video audio bitrate"
                    value={preset.videoAudioBitrate || 'original'}
                    onChange={(e) =>
                      updatePreset({ videoAudioBitrate: e.target.value as any }, 'Video audio', e.target.value)
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  >
                    <option value="original">Keep / AAC</option>
                    <option value="320k">320 kbps</option>
                    <option value="192k">192 kbps</option>
                    <option value="128k">128 kbps</option>
                    <option value="mute">Mute Audio</option>
                  </select>
                </div>
              </div>
            )}

            {item.typeCategory === 'audio' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    Bitrate
                  </label>
                  <select
                    aria-label="Audio bitrate"
                    value={preset.audioBitrate}
                    onChange={(e) =>
                      updatePreset({ audioBitrate: e.target.value as any }, 'Audio bitrate', e.target.value)
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  >
                    <option value="320k">320 kbps</option>
                    <option value="256k">256 kbps</option>
                    <option value="192k">192 kbps</option>
                    <option value="128k">128 kbps</option>
                    <option value="64k">64 kbps</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    Sample Rate
                  </label>
                  <select
                    aria-label="Audio sample rate"
                    value={preset.audioSampleRate || 'original'}
                    onChange={(e) =>
                      updatePreset({ audioSampleRate: e.target.value as any }, 'Sample rate', e.target.value)
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  >
                    <option value="original">Original</option>
                    <option value="48000">48 kHz</option>
                    <option value="44100">44.1 kHz</option>
                    <option value="22050">22.05 kHz</option>
                  </select>
                </div>
              </div>
            )}
          </section>
        )}

        {/* IMAGE RESIZE & OUTPUT UTILITIES (Output Tab) */}
        {inspectorTab === 'output' && item.typeCategory === 'image' && (
          <section className="space-y-3 pt-3 border-t border-[var(--stator-border)]">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--stator-fg-subtle)] mb-1">
                  Resize
                </label>
                <select
                  aria-label="Image resize preset"
                  value={preset.imageResize}
                  onChange={(e) => updatePreset({ imageResize: e.target.value as any }, 'Resize preset')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] stator-well border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                >
                  <option value="original">Original</option>
                  <option value="4K">4K (2160p)</option>
                  <option value="2K">2K (1440p)</option>
                  <option value="1080p">1080p HD</option>
                  <option value="720p">720p Web</option>
                  <option value="percent">Scale %</option>
                  <option value="custom">Custom W×H</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--stator-fg-subtle)] mb-1">
                  Aspect Crop
                </label>
                <select
                  aria-label="Image aspect crop"
                  value={preset.aspectCrop || 'original'}
                  onChange={(e) => updatePreset({ aspectCrop: e.target.value as any }, 'Aspect crop')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] stator-well border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                >
                  <option value="original">Original</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="4:5">4:5 Portrait</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="16:9">16:9 Wide</option>
                </select>
              </div>
            </div>

            {preset.imageResize === 'percent' && (
              <div className="space-y-1">
                <div className="flex justify-between font-mono tabular-nums text-[11px] text-[var(--stator-fg-muted)]">
                  <span>Resize Scale</span>
                  <span className="text-[var(--stator-fg)] font-medium">
                    {preset.resizePercent ?? 100}%
                  </span>
                </div>
                <PrecisionSlider
                  aria-label="Resize percentage"
                  min={10}
                  max={400}
                  step={5}
                  value={preset.resizePercent ?? 100}
                  defaultValueForReset={100}
                  onChange={(val) => previewPreset({ resizePercent: val })}
                  onPointerUp={(e) =>
                    commitPreset(
                      { resizePercent: Number(e.currentTarget.value) },
                      'Resize percentage'
                    )
                  }
                  onKeyUp={(e) =>
                    commitPreset(
                      { resizePercent: Number(e.currentTarget.value) },
                      'Resize percentage'
                    )
                  }
                  className="w-full"
                />
              </div>
            )}

            {preset.imageResize === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={2}
                  max={8192}
                  value={preset.customWidth || 1920}
                  onChange={(e) => updatePreset({ customWidth: Number(e.target.value) || 1920 }, 'Custom width')}
                  placeholder="Width px"
                  aria-label="Custom width"
                  className="h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                />
                <input
                  type="number"
                  min={2}
                  max={8192}
                  value={preset.customHeight || 1080}
                  onChange={(e) => updatePreset({ customHeight: Number(e.target.value) || 1080 }, 'Custom height')}
                  placeholder="Height px"
                  aria-label="Custom height"
                  className="h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                />
              </div>
            )}

            {item.file && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleAutoCropMargins()}
                    className="h-8 px-2 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span>Auto-Crop</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === 'icon-pack'}
                    onClick={() => onGenerateIconPack(item)}
                    className="h-8 px-2 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] disabled:opacity-55 border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer transition-all active:scale-[0.98]"
                  >
                    {busyAction === 'icon-pack' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : doneAction === 'icon-pack' ? (
                      <Check className="w-3.5 h-3.5 text-[var(--stator-success)]" />
                    ) : (
                      <Package className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {busyAction === 'icon-pack'
                        ? 'Building…'
                        : doneAction === 'icon-pack'
                        ? 'Downloaded'
                        : 'Icon Pack ZIP'}
                    </span>
                  </button>
                </div>
                {onOpenInGifStudio &&
                  (isAnimatedSource ||
                    item.targetFormat === 'GIF' ||
                    item.targetFormat === 'APNG' ||
                    enableStaticAnimatedOutput) && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInGifStudio(isAnimatedSource ? 'optimizer' : 'maker')
                      }
                      className="w-full h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-[11px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Film className="w-3 h-3" />
                      <span>Open Full Animation Suite (Split / Optimize)</span>
                    </button>
                  )}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: ADJUST — ROTATE/FLIP, CUSTOM ANGLE, TONE & FILTERS */}
        {inspectorTab === 'adjust' && (item.typeCategory === 'image' || item.typeCategory === 'video') && (
          <section className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const nextRot = (((preset.rotation || 0) + 90) % 360) as RotationDegrees;
                  updatePreset({ rotation: nextRot }, 'Rotate', `${nextRot}°`);
                }}
                className="h-8 px-2 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>{preset.rotation || 0}°</span>
              </button>
              <button
                type="button"
                onClick={() => updatePreset({ flipH: !preset.flipH }, 'Flip Horizontal', !preset.flipH ? 'On' : 'Off')}
                className={`h-8 px-2 rounded-md border text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  preset.flipH
                    ? 'bg-[var(--stator-cta-bg)] border-transparent text-[var(--stator-cta-fg)]'
                    : 'bg-[var(--stator-surface-2)] border-[var(--stator-border-control)] text-[var(--stator-fg)]'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
                <span>Flip H</span>
              </button>
              <button
                type="button"
                onClick={() => updatePreset({ flipV: !preset.flipV }, 'Flip vertical')}
                className={`h-8 px-2 rounded-md border text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  preset.flipV
                    ? 'bg-[var(--stator-cta-bg)] border-transparent text-[var(--stator-cta-fg)]'
                    : 'bg-[var(--stator-surface-2)] border-[var(--stator-border-control)] text-[var(--stator-fg)]'
                }`}
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
                <span>Flip V</span>
              </button>
            </div>

            {/* Custom Rotation Angle & Corner Fill */}
            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
              <div className="space-y-1">
                <div className="flex justify-between font-mono tabular-nums text-[10px] text-[var(--stator-fg-muted)]">
                  <span>Custom Angle</span>
                  <span className={(preset.customAngle || 0) !== 0 ? 'text-[var(--stator-fg)] font-medium' : ''}>
                    {preset.customAngle || 0}°
                  </span>
                </div>
                <PrecisionSlider
                  aria-label="Custom rotation angle"
                  min={-180}
                  max={180}
                  step={1}
                  value={preset.customAngle || 0}
                  defaultValueForReset={0}
                  onChange={(val) => previewPreset({ customAngle: val })}
                  onPointerUp={(e) =>
                    commitPreset(
                      { customAngle: Number(e.currentTarget.value) },
                      'Custom rotation angle'
                    )
                  }
                  onKeyUp={(e) =>
                    commitPreset(
                      { customAngle: Number(e.currentTarget.value) },
                      'Custom rotation angle'
                    )
                  }
                  className="w-full"
                />
              </div>
              <input
                type="color"
                value={
                  preset.rotateFillColor && preset.rotateFillColor.startsWith('#')
                    ? preset.rotateFillColor
                    : '#000000'
                }
                onChange={(e) =>
                  updatePreset({ rotateFillColor: e.target.value }, 'Rotation corner matte')
                }
                aria-label="Rotation matte fill color"
                title="Corner fill color for custom rotation"
                className="w-7 h-7 p-0.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] cursor-pointer"
              />
            </div>

            {/* Tone & Filters Accordion */}
            <div className="rounded-lg border border-[var(--stator-border)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showTonePanel}
                onClick={() => {
                  playUiSound('tick');
                  setShowTonePanel((v) => !v);
                }}
                className="w-full px-3 py-2 bg-[var(--stator-surface-2)]/60 hover:bg-[var(--stator-surface-2)] flex items-center justify-between text-xs font-medium text-[var(--stator-fg)] transition-colors cursor-pointer"
              >
                <span>Tone &amp; Filters</span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[var(--stator-fg-muted)] transition-transform duration-200 ease-out ${
                    showTonePanel ? 'rotate-90 text-[var(--stator-fg)]' : ''
                  }`}
                />
              </button>
              <AccordionPanel open={showTonePanel}>
                <div className="p-3 space-y-2.5 text-[11px]">
                  {(
                    [
                      { key: 'exposure', label: 'Exposure', min: -50, max: 50, def: 0 },
                      { key: 'contrast', label: 'Contrast', min: -50, max: 50, def: 0 },
                      { key: 'saturation', label: 'Saturation', min: -100, max: 100, def: 0 },
                      { key: 'temperature', label: 'Temperature', min: -50, max: 50, def: 0 },
                      { key: 'sharpen', label: 'Sharpen', min: 0, max: 100, def: 0 },
                      { key: 'blur', label: 'Blur (px)', min: 0, max: 12, def: 0 },
                    ] as const
                  ).map((slider) => (
                    <div key={slider.key} className="space-y-1">
                      <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                        <span>{slider.label}</span>
                        <span className={adjustments[slider.key] !== slider.def ? 'text-[var(--stator-fg)] font-medium' : ''}>
                          {adjustments[slider.key]}
                        </span>
                      </div>
                      <PrecisionSlider
                        aria-label={slider.label}
                        min={slider.min}
                        max={slider.max}
                        value={adjustments[slider.key]}
                        defaultValueForReset={slider.def}
                        onChange={(val) =>
                          previewPreset(
                            {
                              adjustments: {
                                ...adjustments,
                                [slider.key]: val,
                              },
                            },
                            slider.label,
                            val > 0 ? `+${val}` : String(val)
                          )
                        }
                        onPointerUp={(e) => {
                          const v = Number(e.currentTarget.value);
                          commitPreset(
                            {
                              adjustments: {
                                ...adjustments,
                                [slider.key]: v,
                              },
                            },
                            `Adjust ${slider.label}`,
                            v > 0 ? `+${v}` : String(v)
                          );
                        }}
                        onKeyUp={(e) => {
                          const v = Number(e.currentTarget.value);
                          commitPreset(
                            {
                              adjustments: {
                                ...adjustments,
                                [slider.key]: v,
                              },
                            },
                            `Adjust ${slider.label}`,
                            v > 0 ? `+${v}` : String(v)
                          );
                        }}
                        className="w-full"
                      />
                    </div>
                  ))}
                </div>
              </AccordionPanel>
            </div>
          </section>
        )}

        {/* TAB 3: EFFECTS & WATERMARK */}
        {inspectorTab === 'effects' && (item.typeCategory === 'image' || item.typeCategory === 'video') && (
          <section className="space-y-3">
            {/* Effects, Censor, Distortion, Borders & Background Removal */}
            <EffectsInspectorSection
              category={item.typeCategory}
              effects={effects}
              eyedropperActive={eyedropperActive}
              onToggleEyedropper={() => onToggleEyedropper?.()}
              onUpdateEffects={(next, label) => updatePreset({ effects: next }, label)}
              onPreviewEffects={(next) => previewPreset({ effects: next })}
              onCommitEffects={(next, label) => commitPreset({ effects: next }, label)}
            />

            {/* Watermark Accordion (Text / Logo Image / Diagonal Tiled) */}
            <div className="rounded-lg border border-[var(--stator-border)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showWatermarkPanel}
                onClick={() => {
                  playUiSound('tick');
                  setShowWatermarkPanel((v) => !v);
                }}
                className="w-full px-3 py-2 bg-[var(--stator-surface-2)]/60 hover:bg-[var(--stator-surface-2)] flex items-center justify-between text-xs font-medium text-[var(--stator-fg)] transition-colors cursor-pointer"
              >
                <span>Watermark {wmActive ? `· ${(watermark.mode || 'text').toUpperCase()}` : ''}</span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[var(--stator-fg-muted)] transition-transform duration-200 ease-out ${
                    showWatermarkPanel ? 'rotate-90 text-[var(--stator-fg)]' : ''
                  }`}
                />
              </button>
              <AccordionPanel open={showWatermarkPanel}>
                <div className="p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--stator-fg-muted)]">Enable watermark</span>
                    <ToggleSwitch
                      checked={watermark.enabled}
                      onChange={(enabled) =>
                        updatePreset({ watermark: { ...watermark, enabled } }, 'Toggle watermark')
                      }
                      ariaLabel="Enable watermark"
                    />
                  </div>

                  {/* Mode Selector */}
                  <SegmentedControl
                    layoutId="stator-inspector-watermark-mode"
                    ariaLabel="Watermark mode"
                    size="xs"
                    fullWidth
                    value={(watermark.mode || 'text') as 'text' | 'logo' | 'tiled'}
                    onChange={(mode) =>
                      updatePreset(
                        { watermark: { ...watermark, enabled: true, mode } },
                        `Watermark mode: ${mode}`
                      )
                    }
                    options={[
                      { value: 'text', label: 'Text' },
                      { value: 'logo', label: 'Logo' },
                      { value: 'tiled', label: 'Tiled' },
                    ]}
                  />

                  {(watermark.mode || 'text') !== 'logo' && (
                    <input
                      type="text"
                      value={watermark.text}
                      onChange={(e) =>
                        updatePreset(
                          { watermark: { ...watermark, enabled: true, text: e.target.value } },
                          'Edit watermark text'
                        )
                      }
                      placeholder="© Your Name / Brand"
                      className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                    />
                  )}

                  {((watermark.mode || 'text') === 'logo' || (watermark.mode || 'text') === 'tiled') && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => watermarkLogoInputRef.current?.click()}
                        className="flex-1 h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{watermark.logoDataUrl ? 'Replace Logo PNG/SVG' : 'Upload Logo PNG/SVG'}</span>
                      </button>
                      {watermark.logoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            updatePreset(
                              { watermark: { ...watermark, logoDataUrl: undefined } },
                              'Clear watermark logo'
                            )
                          }
                          className="h-8 px-2 rounded-md border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}

                  {(watermark.mode || 'text') !== 'tiled' && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-[1fr_auto] gap-2 items-center">
                        <select
                          aria-label="Watermark position"
                          value={watermark.position}
                          onChange={(e) =>
                            updatePreset(
                              {
                                watermark: {
                                  ...watermark,
                                  position: e.target.value as any,
                                  customX: undefined,
                                  customY: undefined,
                                },
                              },
                              'Watermark position'
                            )
                          }
                          className="h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                        >
                          <option value="bottom-right">Bottom Right</option>
                          <option value="bottom-left">Bottom Left</option>
                          <option value="top-right">Top Right</option>
                          <option value="top-left">Top Left</option>
                          <option value="center">Center</option>
                        </select>
                        {(watermark.mode || 'text') === 'text' && (
                          <input
                            type="color"
                            value={watermark.color || '#FFFFFF'}
                            onChange={(e) =>
                              updatePreset(
                                { watermark: { ...watermark, enabled: true, color: e.target.value } },
                                'Watermark color'
                              )
                            }
                            aria-label="Watermark tint color"
                            title="Watermark text color"
                            className="w-9 h-8 p-0.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] cursor-pointer"
                          />
                        )}
                      </div>
                      {typeof watermark.customX === 'number' && typeof watermark.customY === 'number' ? (
                        <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-[10px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                          <span>
                            Canvas position {Math.round(watermark.customX * 100)}%, {Math.round(watermark.customY * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updatePreset(
                                {
                                  watermark: {
                                    ...watermark,
                                    customX: undefined,
                                    customY: undefined,
                                  },
                                },
                                'Reset watermark position'
                              )
                            }
                            className="text-[var(--stator-fg)] underline hover:opacity-80 cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      ) : (
                        <p className="text-[10px] text-[var(--stator-fg-subtle)]">
                          Drag watermark directly on the canvas to position or resize.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-20 text-[10px] font-mono tabular-nums text-[var(--stator-fg-subtle)]">
                        Opacity {Math.round((watermark.opacity ?? 0.75) * 100)}%
                      </span>
                      <PrecisionSlider
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={watermark.opacity}
                        defaultValueForReset={0.75}
                        onChange={(val) =>
                          previewPreset({
                            watermark: { ...watermark, opacity: val },
                          })
                        }
                        onPointerUp={(e) =>
                          commitPreset(
                            { watermark: { ...watermark, opacity: Number(e.currentTarget.value) } },
                            'Watermark opacity'
                          )
                        }
                        onKeyUp={(e) =>
                          commitPreset(
                            { watermark: { ...watermark, opacity: Number(e.currentTarget.value) } },
                            'Watermark opacity'
                          )
                        }
                        className="flex-1"
                        aria-label="Watermark opacity"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-20 text-[10px] font-mono tabular-nums text-[var(--stator-fg-subtle)]">
                        Scale {(watermark.scale ?? 1).toFixed(1)}×
                      </span>
                      <PrecisionSlider
                        min={0.5}
                        max={2.2}
                        step={0.1}
                        value={watermark.scale ?? 1}
                        defaultValueForReset={1}
                        onChange={(val) =>
                          previewPreset({
                            watermark: { ...watermark, scale: val },
                          })
                        }
                        onPointerUp={(e) =>
                          commitPreset(
                            { watermark: { ...watermark, scale: Number(e.currentTarget.value) } },
                            'Watermark scale'
                          )
                        }
                        onKeyUp={(e) =>
                          commitPreset(
                            { watermark: { ...watermark, scale: Number(e.currentTarget.value) } },
                            'Watermark scale'
                          )
                        }
                        className="flex-1"
                        aria-label="Watermark scale"
                      />
                    </div>
                    {(watermark.mode || 'text') === 'tiled' && (
                      <div className="flex items-center gap-2">
                        <span className="w-20 text-[10px] font-mono tabular-nums text-[var(--stator-fg-subtle)]">
                          Angle {watermark.angle ?? -30}°
                        </span>
                        <PrecisionSlider
                          min={-60}
                          max={60}
                          step={5}
                          value={watermark.angle ?? -30}
                          defaultValueForReset={-30}
                          onChange={(val) =>
                            previewPreset({
                              watermark: { ...watermark, angle: val },
                            })
                          }
                          onPointerUp={(e) =>
                            commitPreset(
                              { watermark: { ...watermark, angle: Number(e.currentTarget.value) } },
                              'Watermark angle'
                            )
                          }
                          onKeyUp={(e) =>
                            commitPreset(
                              { watermark: { ...watermark, angle: Number(e.currentTarget.value) } },
                              'Watermark angle'
                            )
                          }
                          className="flex-1"
                          aria-label="Watermark tilt angle"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </AccordionPanel>
            </div>
          </section>
        )}

        {/* Audio note on Effects tab */}
        {inspectorTab === 'effects' && item.typeCategory === 'audio' && (
          <section className="p-3.5 rounded-lg bg-[var(--stator-bg)] border border-[var(--stator-border)] space-y-1.5 text-xs">
            <p className="font-medium text-[var(--stator-fg)]">Audio DSP &amp; Spectrogram</p>
            <p className="text-[11px] text-[var(--stator-fg-muted)] leading-relaxed">
              Adjust loudness normalization, high-pass filter, compressor, EQ, and fades in the{' '}
              <button
                type="button"
                onClick={() => setInspectorTab('adjust')}
                className="underline font-medium text-[var(--stator-fg)] cursor-pointer"
              >
                Adjust tab
              </button>
              , or open Audio Workshop from the toolbar for the full 10-band parametric EQ and FFT spectrogram.
            </p>
          </section>
        )}

        {/* VIDEO CONTROLS (Adjust Tab) */}
        {inspectorTab === 'adjust' && item.typeCategory === 'video' && (
          <section className="space-y-3 pt-3 border-t border-[var(--stator-border)]">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                  Resolution
                </label>
                <select
                  aria-label="Video resolution"
                  value={preset.videoResolution}
                  onChange={(e) => updatePreset({ videoResolution: e.target.value as any }, 'Video resolution')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                >
                  <option value="original">Original</option>
                  <option value="4K">4K (2160p)</option>
                  <option value="2K">2K (1440p)</option>
                  <option value="1080p">1080p HD</option>
                  <option value="720p">720p</option>
                  <option value="480p">480p</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                  Frame Rate
                </label>
                <select
                  aria-label="Video frame rate"
                  value={preset.fpsLimiter}
                  onChange={(e) => updatePreset({ fpsLimiter: e.target.value as any }, 'Frame rate')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                >
                  <option value="original">Original FPS</option>
                  <option value="60">60 fps</option>
                  <option value="30">30 fps</option>
                  <option value="24">24 fps</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                  Playback Speed
                </label>
                <select
                  aria-label="Video playback speed"
                  value={String(preset.playbackSpeed || 1)}
                  onChange={(e) => updatePreset({ playbackSpeed: Number(e.target.value) }, 'Video speed')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                >
                  <option value="0.25">0.25× Very Slow</option>
                  <option value="0.5">0.5× Slow</option>
                  <option value="0.75">0.75×</option>
                  <option value="1">1.0× Normal</option>
                  <option value="1.25">1.25×</option>
                  <option value="1.5">1.5×</option>
                  <option value="2">2.0× Fast</option>
                  <option value="3">3.0× Rapid</option>
                  <option value="4">4.0× Hyper</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                  Aspect Crop
                </label>
                <select
                  aria-label="Video aspect crop"
                  value={preset.aspectCrop || 'original'}
                  onChange={(e) => updatePreset({ aspectCrop: e.target.value as any }, 'Video aspect crop')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                >
                  <option value="original">Original</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="4:5">4:5 Portrait</option>
                  <option value="16:9">16:9 Wide</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between py-0.5">
              <span className="text-xs text-[var(--stator-fg-muted)]">Reverse Playback (Video + Audio)</span>
              <ToggleSwitch
                checked={Boolean(preset.reversePlayback)}
                onChange={(v) => updatePreset({ reversePlayback: v }, 'Reverse playback')}
                ariaLabel="Reverse playback"
              />
            </div>

            <div className="flex items-center justify-between py-0.5">
              <span className="text-xs text-[var(--stator-fg-muted)]">Audio Track · -16 LUFS</span>
              <ToggleSwitch
                checked={Boolean(preset.normalizeAudio)}
                onChange={(v) => updatePreset({ normalizeAudio: v }, 'Normalize audio')}
                ariaLabel="Normalize audio to -16 LUFS"
              />
            </div>

            {/* Video Cleanup: De-interlace, Stabilize, Auto-Detect Black Bars */}
            <div className="rounded-lg bg-[var(--stator-surface-2)]/60 border border-[var(--stator-border)] p-2.5 space-y-2">
              <p className="text-[11px] font-medium text-[var(--stator-fg)]">Video Cleanup</p>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--stator-fg-muted)]">De-interlace (yadif)</span>
                <ToggleSwitch
                  checked={Boolean(preset.videoDeinterlace)}
                  onChange={(v) => updatePreset({ videoDeinterlace: v }, 'De-interlace video')}
                  ariaLabel="De-interlace interlaced video"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--stator-fg-muted)]">Stabilize Camera (deshake)</span>
                <ToggleSwitch
                  checked={Boolean(preset.videoStabilize)}
                  onChange={(v) => updatePreset({ videoStabilize: v }, 'Stabilize video')}
                  ariaLabel="Stabilize shaky video"
                />
              </div>
              {item.file && (
                <button
                  type="button"
                  disabled={scanningBlackBars}
                  onClick={async () => {
                    if (!item.file) return;
                    setScanningBlackBars(true);
                    const url = URL.createObjectURL(item.file);
                    const vid = document.createElement('video');
                    vid.muted = true;
                    vid.playsInline = true;
                    vid.src = url;
                    try {
                      await new Promise<void>((res, rej) => {
                        vid.onloadedmetadata = () => res();
                        vid.onerror = () => rej(new Error('Could not decode video frame'));
                      });
                      const seekT = Number.isFinite(vid.duration) && vid.duration > 0.5 ? vid.duration * 0.25 : 0;
                      if (seekT > 0) {
                        await new Promise<void>((res) => {
                          vid.onseeked = () => res();
                          vid.currentTime = seekT;
                        });
                      }
                      const vw = vid.videoWidth || 640;
                      const vh = vid.videoHeight || 360;
                      const scale = Math.min(1, 320 / Math.max(vw, vh));
                      const cw = Math.max(16, Math.round(vw * scale));
                      const ch = Math.max(16, Math.round(vh * scale));
                      const canvas = document.createElement('canvas');
                      canvas.width = cw;
                      canvas.height = ch;
                      const ctx = canvas.getContext('2d');
                      if (!ctx) throw new Error('Canvas unavailable');
                      ctx.drawImage(vid, 0, 0, cw, ch);
                      const data = ctx.getImageData(0, 0, cw, ch);
                      const bounds = detectAutoCropBounds(data.data, cw, ch, 20);
                      if (!bounds) {
                        onToast('No black letterbox or pillarbox bars detected.');
                      } else {
                        const x = bounds.x / cw;
                        const y = bounds.y / ch;
                        const w = bounds.w / cw;
                        const h = bounds.h / ch;
                        if (w > 0.96 && h > 0.96) {
                          onToast('No black letterbox or pillarbox bars detected.');
                        } else {
                          updatePreset(
                            {
                              cropRect: {
                                x: Number(x.toFixed(4)),
                                y: Number(y.toFixed(4)),
                                w: Number(w.toFixed(4)),
                                h: Number(h.toFixed(4)),
                              },
                            },
                            'Auto-crop black bars'
                          );
                          playUiSound('success');
                          onToast(
                            `Detected & cropped black bars (${Math.round(w * 100)}% × ${Math.round(h * 100)}% active area)`
                          );
                        }
                      }
                    } catch {
                      onToast('Could not scan video frame for black bars.');
                    } finally {
                      URL.revokeObjectURL(url);
                      setScanningBlackBars(false);
                    }
                  }}
                  className="w-full h-7 px-2 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Crop className="w-3 h-3" />
                  <span>{scanningBlackBars ? 'Scanning Frame…' : 'Detect & Crop Black Bars'}</span>
                </button>
              )}
            </div>

            {/* Subtitles SRT/VTT Drawer */}
            <div className="rounded-lg border border-[var(--stator-border)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showSubtitlesPanel}
                onClick={() => {
                  playUiSound('tick');
                  setShowSubtitlesPanel((v) => !v);
                }}
                className="w-full px-3 py-2 bg-[var(--stator-surface-2)]/60 hover:bg-[var(--stator-surface-2)] flex items-center justify-between text-xs font-medium text-[var(--stator-fg)] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Captions className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                  Subtitles ({preset.subtitleCues?.length || 0} cues)
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[var(--stator-fg-muted)] transition-transform duration-200 ease-out ${
                    showSubtitlesPanel ? 'rotate-90 text-[var(--stator-fg)]' : ''
                  }`}
                />
              </button>
              <AccordionPanel open={showSubtitlesPanel}>
                <div className="p-3 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => subtitleInputRef.current?.click()}
                      className="flex-1 h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      Import .SRT / .VTT
                    </button>
                    <button
                      type="button"
                      onClick={addManualSubtitleCue}
                      className="h-7 px-2 rounded bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      Add Cue
                    </button>
                  </div>

                  {(preset.subtitleCues || []).length > 0 && (
                    <>
                      <div className="max-h-36 overflow-y-auto space-y-1.5">
                        {(preset.subtitleCues || []).map((cue, idx) => (
                          <div
                            key={cue.id}
                            className="p-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  aria-label={`Subtitle cue ${idx + 1} start seconds`}
                                  step="0.5"
                                  value={cue.startSec}
                                  onChange={(e) => {
                                    const next = [...(preset.subtitleCues || [])];
                                    next[idx] = { ...cue, startSec: Number(e.target.value) || 0 };
                                    updatePreset({ subtitleCues: next }, 'Edit cue start');
                                  }}
                                  className="w-12 px-1 py-0.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border)]"
                                />
                                <span>→</span>
                                <input
                                  type="number"
                                  aria-label={`Subtitle cue ${idx + 1} end seconds`}
                                  step="0.5"
                                  value={cue.endSec}
                                  onChange={(e) => {
                                    const next = [...(preset.subtitleCues || [])];
                                    next[idx] = { ...cue, endSec: Number(e.target.value) || 1 };
                                    updatePreset({ subtitleCues: next }, 'Edit cue end');
                                  }}
                                  className="w-12 px-1 py-0.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border)]"
                                />
                              </div>
                              <button
                                type="button"
                                aria-label={`Remove subtitle cue ${idx + 1}`}
                                onClick={() => {
                                  const next = (preset.subtitleCues || []).filter((c) => c.id !== cue.id);
                                  updatePreset({ subtitleCues: next }, 'Remove cue');
                                }}
                                className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <input
                              type="text"
                              aria-label={`Subtitle cue ${idx + 1} text`}
                              value={cue.text}
                              onChange={(e) => {
                                const next = [...(preset.subtitleCues || [])];
                                next[idx] = { ...cue, text: e.target.value };
                                updatePreset({ subtitleCues: next }, 'Edit caption text');
                              }}
                              className="w-full px-1.5 py-1 rounded bg-[var(--stator-surface)] border border-[var(--stator-border)] text-[11px] text-[var(--stator-fg)]"
                            />
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const srt = serializeCuesToSrt(preset.subtitleCues || []);
                          const blob = new Blob([srt], { type: 'text/plain' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${item.name.replace(/\.[^/.]+$/, '')}.srt`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="w-full h-7 rounded border border-[var(--stator-border)] text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                      >
                        Download .SRT Subtitles
                      </button>
                    </>
                  )}
                </div>
              </AccordionPanel>
            </div>

            {item.file && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {onExtractVideoFrame && (
                    <button
                      type="button"
                      disabled={busyAction === 'extract-frame'}
                      onClick={() => onExtractVideoFrame(item)}
                      className="h-8 px-2 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] disabled:opacity-55 border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer transition-all active:scale-[0.98]"
                    >
                      {busyAction === 'extract-frame' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : doneAction === 'extract-frame' ? (
                        <Check className="w-3.5 h-3.5 text-[var(--stator-success)]" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                      )}
                      <span>
                        {busyAction === 'extract-frame'
                          ? 'Capturing…'
                          : doneAction === 'extract-frame'
                          ? 'Captured'
                          : 'Capture PNG'}
                      </span>
                    </button>
                  )}
                  {onReplaceVideoAudio && (
                    <button
                      type="button"
                      onClick={() => replaceAudioInputRef.current?.click()}
                      className="h-8 px-2 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Music className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                      <span>Replace Audio</span>
                    </button>
                  )}
                </div>
                {onOpenInGifStudio && (
                  <button
                    type="button"
                    onClick={() => onOpenInGifStudio('video-to-anim')}
                    className="w-full h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-[11px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Film className="w-3 h-3" />
                    <span>Open Video → GIF / APNG / WebP Studio</span>
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* GRANULAR ANIMATION OUTPUT SETTINGS (Output Tab) */}
        {inspectorTab === 'output' && isAnimTarget && !isAnimatedSource && (
          <section className="pt-3 border-t border-[var(--stator-border)]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Animated output
                </p>
                <p className="text-[10px] text-[var(--stator-fg-subtle)]">
                  Optional timing controls for single-frame images
                </p>
              </div>
              <ToggleSwitch
                checked={enableStaticAnimatedOutput}
                onChange={setEnableStaticAnimatedOutput}
                ariaLabel="Animated output"
              />
            </div>
          </section>
        )}

        {inspectorTab === 'output' &&
          isAnimTarget &&
          (isAnimatedSource || enableStaticAnimatedOutput) && (
            <section
              data-testid="animation-controls-section"
              className="space-y-2.5 pt-3 border-t border-[var(--stator-border)]"
            >
              <p className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                {item.targetFormat} Animation Controls
              </p>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    FPS
                  </label>
                  <select
                    aria-label="Animation FPS"
                    value={preset.gifFps || '15'}
                    onChange={(e) =>
                      updatePreset({ gifFps: e.target.value as any }, 'Animation FPS')
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  >
                    <option value="5">5 fps</option>
                    <option value="10">10 fps</option>
                    <option value="12">12 fps</option>
                    <option value="15">15 fps</option>
                    <option value="20">20 fps</option>
                    <option value="24">24 fps</option>
                    <option value="30">30 fps</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    Loop Count (0 = ∞)
                  </label>
                  <input
                    type="number"
                    aria-label="Animation loop count"
                    min={0}
                    max={99}
                    value={preset.gifLoopCount ?? 0}
                    onChange={(e) =>
                      updatePreset(
                        { gifLoopCount: Math.max(0, Math.min(99, Number(e.target.value) || 0)) },
                        'Animation loop count'
                      )
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                  />
                </div>
              </div>

              {item.targetFormat === 'GIF' && (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono tabular-nums text-[11px] text-[var(--stator-fg-muted)]">
                    <span>Palette Colors</span>
                    <span className="text-[var(--stator-fg)] font-medium">
                      {preset.gifMaxColors ?? 256}
                    </span>
                  </div>
                  <PrecisionSlider
                    aria-label="GIF maximum palette colors"
                    min={2}
                    max={256}
                    step={2}
                    value={preset.gifMaxColors ?? 256}
                    defaultValueForReset={256}
                    onChange={(val) => previewPreset({ gifMaxColors: val })}
                    onPointerUp={(e) =>
                      commitPreset(
                        { gifMaxColors: Number(e.currentTarget.value) },
                        'GIF palette colors'
                      )
                    }
                    onKeyUp={(e) =>
                      commitPreset(
                        { gifMaxColors: Number(e.currentTarget.value) },
                        'GIF palette colors'
                      )
                    }
                    className="w-full"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    Loop Mode
                  </label>
                  <select
                    aria-label="Animation loop mode"
                    value={preset.gifLoopMode || 'loop'}
                    onChange={(e) =>
                      updatePreset({ gifLoopMode: e.target.value as any }, 'Animation loop mode')
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  >
                    <option value="loop">Standard Loop</option>
                    <option value="boomerang">Boomerang (Ping-Pong)</option>
                    <option value="reverse">Reverse Loop</option>
                    <option value="once">Play Once</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    Frame Drop
                  </label>
                  <select
                    aria-label="Animation frame drop"
                    value={preset.gifFrameDrop || 'none'}
                    onChange={(e) =>
                      updatePreset({ gifFrameDrop: e.target.value as any }, 'Frame drop')
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  >
                    <option value="none">Keep All Frames</option>
                    <option value="every2">Drop Every 2nd</option>
                    <option value="every3">Drop Every 3rd</option>
                    <option value="every4">Drop Every 4th</option>
                  </select>
                </div>
              </div>

              {item.targetFormat === 'GIF' && (
                <div>
                  <label className="block text-[10px] font-medium text-[var(--stator-fg-muted)] mb-1">
                    Palette Dithering
                  </label>
                  <select
                    aria-label="GIF dithering algorithm"
                    value={preset.gifDither || 'sierra2_4a'}
                    onChange={(e) =>
                      updatePreset({ gifDither: e.target.value as any }, 'GIF dither')
                    }
                    className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  >
                    <option value="sierra2_4a">Sierra 2-4A (Smooth)</option>
                    <option value="floyd_steinberg">Floyd-Steinberg</option>
                    <option value="bayer">Bayer Ordered</option>
                    <option value="none">None (Smallest / Sharp)</option>
                  </select>
                </div>
              )}
            </section>
          )}

        {/* AUDIO CONTROLS (Adjust Tab) */}
        {inspectorTab === 'adjust' && item.typeCategory === 'audio' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--stator-fg-muted)]">Normalize (-16 LUFS)</span>
              <ToggleSwitch
                checked={Boolean(preset.normalizeAudio)}
                onChange={(v) => updatePreset({ normalizeAudio: v }, 'Normalize audio')}
                ariaLabel="Normalize audio to -16 LUFS"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--stator-fg-muted)]">Remove Silence Gaps</span>
              <ToggleSwitch
                checked={Boolean(preset.removeSilence)}
                onChange={(v) => updatePreset({ removeSilence: v }, 'Silence removal')}
                ariaLabel="Remove silence gaps"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--stator-fg-muted)]">Rumble / High-Pass Filter</span>
              <ToggleSwitch
                checked={Boolean(preset.noiseReduce)}
                onChange={(v) => updatePreset({ noiseReduce: v }, 'Noise filter')}
                ariaLabel="High-pass noise reduction"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--stator-fg-muted)]">Dynamic Compressor</span>
              <ToggleSwitch
                checked={Boolean(preset.dynamicCompress)}
                onChange={(v) => updatePreset({ dynamicCompress: v }, 'Dynamic compressor')}
                ariaLabel="Dynamic range compression"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                  Fade In (s)
                </label>
                <input
                  type="number"
                  aria-label="Audio fade in seconds"
                  min={0}
                  max={15}
                  step={0.5}
                  value={preset.audioFadeInSec || 0}
                  onChange={(e) => updatePreset({ audioFadeInSec: Number(e.target.value) || 0 }, 'Fade in')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                  Fade Out (s)
                </label>
                <input
                  type="number"
                  aria-label="Audio fade out seconds"
                  min={0}
                  max={15}
                  step={0.5}
                  value={preset.audioFadeOutSec || 0}
                  onChange={(e) => updatePreset({ audioFadeOutSec: Number(e.target.value) || 0 }, 'Fade out')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                  EQ Profile
                </label>
                <select
                  aria-label="Audio EQ profile"
                  value={preset.eqPreset || 'flat'}
                  onChange={(e) => updatePreset({ eqPreset: e.target.value as any }, 'Audio EQ')}
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                >
                  <option value="flat">Flat</option>
                  <option value="voice">Voice Clarity</option>
                  <option value="bass">Bass Boost</option>
                  <option value="treble">Treble Crisp</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1 font-mono tabular-nums">
                  Volume ({preset.volumePercent ?? 100}%)
                </label>
                <PrecisionSlider
                  aria-label="Audio volume percentage"
                  min={20}
                  max={200}
                  step={5}
                  value={preset.volumePercent ?? 100}
                  defaultValueForReset={100}
                  onChange={(val) => previewPreset({ volumePercent: val })}
                  onPointerUp={(e) =>
                    commitPreset({ volumePercent: Number(e.currentTarget.value) }, 'Volume gain')
                  }
                  onKeyUp={(e) =>
                    commitPreset({ volumePercent: Number(e.currentTarget.value) }, 'Volume gain')
                  }
                  className="w-full mt-2"
                />
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: METADATA, PRIVACY & TECHNICAL */}
        {inspectorTab === 'metadata' && (
        <section className="space-y-3">
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => {
              playUiSound('tick');
              setShowAdvanced((v) => !v);
            }}
            className="w-full flex items-center justify-between text-xs font-medium text-[var(--stator-fg)] transition-colors cursor-pointer"
          >
            <span>Metadata, Privacy &amp; Encoder Specs</span>
            <ChevronRight
              className={`w-3.5 h-3.5 transition-transform duration-200 ease-out ${
                showAdvanced ? 'rotate-90 text-[var(--stator-fg)]' : ''
              }`}
            />
          </button>

          <AccordionPanel open={showAdvanced}>
            <div className="mt-3 space-y-3 text-xs">
              {item.typeCategory === 'image' && (
                <div>
                  <div className="flex justify-between font-mono tabular-nums text-[11px] text-[var(--stator-fg-muted)] mb-1">
                    <span>Encoder Quality</span>
                    <span>{preset.imageQuality}%</span>
                  </div>
                  <PrecisionSlider
                    aria-label="Image encoder quality"
                    min={10}
                    max={100}
                    value={preset.imageQuality}
                    defaultValueForReset={82}
                    onChange={(val) => previewPreset({ imageQuality: val })}
                    onPointerUp={(e) =>
                      commitPreset({ imageQuality: Number(e.currentTarget.value) }, 'Image quality')
                    }
                    onKeyUp={(e) =>
                      commitPreset({ imageQuality: Number(e.currentTarget.value) }, 'Image quality')
                    }
                    className="w-full"
                  />
                </div>
              )}

              {item.typeCategory === 'video' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                      CRF / Bitrate
                    </label>
                    <select
                      aria-label="Video CRF or bitrate"
                      value={preset.videoBitrate}
                      onChange={(e) => updatePreset({ videoBitrate: e.target.value as any }, 'Video bitrate')}
                      className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                    >
                      <option value="high">High (CRF 18)</option>
                      <option value="balanced">Balanced (CRF 23)</option>
                      <option value="compact">Compact (CRF 28)</option>
                      <option value="lossless">Lossless</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                      Video Audio
                    </label>
                    <select
                      aria-label="Video audio bitrate"
                      value={preset.videoAudioBitrate || 'original'}
                      onChange={(e) => updatePreset({ videoAudioBitrate: e.target.value as any }, 'Video audio bitrate')}
                      className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                    >
                      <option value="original">Keep / AAC</option>
                      <option value="320k">320 kbps</option>
                      <option value="192k">192 kbps</option>
                      <option value="128k">128 kbps</option>
                      <option value="mute">Mute Audio</option>
                    </select>
                  </div>
                </div>
              )}

              {item.typeCategory === 'audio' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                        Bitrate
                      </label>
                      <select
                        aria-label="Audio bitrate"
                        value={preset.audioBitrate}
                        onChange={(e) => updatePreset({ audioBitrate: e.target.value as any }, 'Audio bitrate')}
                        className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                      >
                        <option value="320k">320 kbps</option>
                        <option value="256k">256 kbps</option>
                        <option value="192k">192 kbps</option>
                        <option value="128k">128 kbps</option>
                        <option value="64k">64 kbps</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                        Sample Rate
                      </label>
                      <select
                        aria-label="Audio sample rate"
                        value={preset.audioSampleRate || 'original'}
                        onChange={(e) => updatePreset({ audioSampleRate: e.target.value as any }, 'Sample rate')}
                        className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                      >
                        <option value="original">Original</option>
                        <option value="48000">48 kHz</option>
                        <option value="44100">44.1 kHz</option>
                        <option value="22050">22.05 kHz</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
                      ID3 / Container Tags
                    </label>
                    <input
                      type="text"
                      value={preset.audioMetaTitle || ''}
                      onChange={(e) => updatePreset({ audioMetaTitle: e.target.value }, 'Track title')}
                      placeholder="Track Title"
                      className="w-full h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)]"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={preset.audioMetaArtist || ''}
                        onChange={(e) => updatePreset({ audioMetaArtist: e.target.value }, 'Artist')}
                        placeholder="Artist"
                        className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)]"
                      />
                      <input
                        type="text"
                        value={preset.audioMetaAlbum || ''}
                        onChange={(e) => updatePreset({ audioMetaAlbum: e.target.value }, 'Album')}
                        placeholder="Album"
                        className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[var(--stator-fg-muted)]">Strip EXIF / Metadata</span>
                <ToggleSwitch
                  checked={Boolean(preset.stripMetadata)}
                  onChange={(v) => updatePreset({ stripMetadata: v }, 'Strip metadata')}
                  ariaLabel="Strip EXIF and container metadata"
                />
              </div>

              {item.file && (
                <button
                  type="button"
                  onClick={() => setShowExifModal(true)}
                  className="w-full h-8 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  <span>Inspect EXIF &amp; Metadata</span>
                </button>
              )}

              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                transition={STATOR_SPRING.tap}
                onClick={() => {
                  playUiSound('click');
                  const prevSnapshot: PresetSettings = { ...preset };
                  onUpdatePresetSettings(item.id, { ...DEFAULT_PRESET_SETTINGS }, 'Reset item edits');
                  onShowUndoToast?.(
                    `Reset edits and crop for ${item.name}`,
                    () => onUpdatePresetSettings(item.id, prevSnapshot, 'Restore item edits')
                  );
                }}
                className="w-full h-7 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-[11px] font-mono text-[var(--stator-fg-muted)] inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Item Edits</span>
              </motion.button>
            </div>
          </AccordionPanel>
        </section>
        )}
        </TabPanelTransition>
      </div>

      {/* Bottom Sticky Action Footer */}
      <div className="p-3.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] space-y-2.5 shrink-0">
        {isDirtySinceExport && item.status === 'completed' && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] flex items-center justify-between gap-2">
            <span className="truncate">Edits changed since last export</span>
            <span className="font-mono text-[10px] text-[var(--stator-warning)] shrink-0">
              Re-encode
            </span>
          </div>
        )}
        {item.status === 'error' && item.errorMessage && (
          <div className="p-2.5 rounded-lg bg-[var(--stator-danger-soft)] border border-[var(--stator-danger)]/30 text-[11px] text-[var(--stator-danger)] flex items-start justify-between gap-2">
            <span className="leading-snug">{item.errorMessage}</span>
            <button
              type="button"
              onClick={() => onStartConversion(item.id)}
              className="shrink-0 font-semibold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
        {item.status === 'converting' ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <span>Encoding {item.targetFormat}…</span>
              <span className="text-[var(--stator-fg)] font-semibold">{item.progress}%</span>
            </div>
            <ProgressBar percent={item.progress} active heightClass="h-1.5" />
            <motion.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: 0.97 }}
              transition={STATOR_SPRING.tap}
              onClick={() => {
                playUiSound('tick');
                onCancelConversion(item.id);
              }}
              className="w-full h-9 rounded-lg bg-[#9B2C3E] hover:bg-[#822333] text-white text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Cancel ({item.progress}%)</span>
            </motion.button>
          </div>
        ) : (
          <motion.button
            type="button"
            disabled={item.needsReconnect}
            whileTap={reducedMotion || item.needsReconnect ? undefined : { scale: 0.97 }}
            transition={STATOR_SPRING.tap}
            onClick={() => {
              playUiSound('click');
              onStartConversion(item.id);
            }}
            className="w-full h-9 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] disabled:opacity-45 text-[var(--stator-cta-fg)] stator-surface-elevated text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            <span>
              {item.status === 'completed'
                ? isDirtySinceExport
                  ? `Re-Encode Updated ${item.targetFormat}`
                  : `Re-Encode ${item.targetFormat}`
                : item.status === 'error'
                ? `Retry ${item.targetFormat}`
                : `Convert to ${item.targetFormat}`}
            </span>
          </motion.button>
        )}

        <AnimatePresence>
          {item.status === 'completed' && item.outputUrl && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={STATOR_TRANSITION.stage}
              className="space-y-2"
            >
              {typeof item.outputSizeBytes === 'number' &&
                typeof item.sizeBytes === 'number' &&
                item.sizeBytes > 0 && (
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--stator-surface-2)]/80 border border-[var(--stator-border)] text-[11px] font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-[var(--stator-fg)]">
                    <AnimatedCheckmark className="w-3.5 h-3.5 text-[var(--stator-success)]" />
                    <span>{item.outputSizeFormatted}</span>
                  </span>
                  {item.outputSizeBytes < item.sizeBytes ? (
                    <span className="text-[var(--stator-success)] font-semibold">
                      ↓ -
                      <AnimatedNumber
                        value={Math.round(((item.sizeBytes - item.outputSizeBytes) / item.sizeBytes) * 100)}
                      />
                      %
                    </span>
                  ) : (
                    <span className="text-[var(--stator-fg-muted)]">Ready</span>
                  )}
                </div>
              )}
              <a
                href={item.outputUrl}
                download={item.outputName || item.name}
                onClick={() => playUiSound('click')}
                className="w-full h-8 rounded-lg bg-[#2F6846] hover:bg-[#255438] text-white stator-surface-elevated text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.985]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Output ({item.outputSizeFormatted})</span>
              </a>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {showExifModal && (
        <Suspense fallback={null}>
          <ExifInspectorModal
            open={showExifModal}
            file={item.file || null}
            category={item.typeCategory}
            dimensions={item.dimensions}
            duration={item.duration}
            streamMetadata={item.streamMetadata}
            stripMetadataEnabled={Boolean(preset.stripMetadata)}
            onToggleStripMetadata={(next) => updatePreset({ stripMetadata: next }, 'Strip metadata')}
            onClose={() => setShowExifModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
};
