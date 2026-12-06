import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_MEDIA_EFFECTS,
  DEFAULT_PRESET_SETTINGS,
  FileTypeCategory,
  PresetSettings,
  QueueItem,
  formatFileSize,
} from '../types/queue.ts';
import { hasActiveWatermark } from '../utils/watermarkRenderer.ts';

export type InspectorTabId = 'output' | 'adjust' | 'effects' | 'metadata';

export interface OutputSizeEstimate {
  estimatedBytes: number;
  estimatedFormatted: string;
  deltaPct: number; // positive = smaller (savings), negative = larger
  isSaving: boolean;
  confidenceNote: string;
}

export interface ActiveEditChip {
  id: string;
  label: string;
  value: string;
  tab: InspectorTabId;
  revertPatch: Partial<PresetSettings>;
}

export interface StudioDestinationPreset {
  id: string;
  name: string;
  subtitle: string;
  category: FileTypeCategory;
  targetFormat: string;
  patch: Partial<PresetSettings>;
}

export const STUDIO_DESTINATION_PRESETS: StudioDestinationPreset[] = [
  // Image presets
  {
    id: 'img-web-hero-avif',
    name: 'Web Hero AVIF',
    subtitle: 'AVIF Q78 · Max 1920px · Clean EXIF',
    category: 'image',
    targetFormat: 'AVIF',
    patch: {
      compressionGoal: 'balanced',
      imageQuality: 78,
      imageResize: '1080p',
      stripMetadata: true,
    },
  },
  {
    id: 'img-instagram-45',
    name: 'Instagram 4:5',
    subtitle: 'WebP Q84 · 4:5 portrait framing',
    category: 'image',
    targetFormat: 'WEBP',
    patch: {
      compressionGoal: 'balanced',
      imageQuality: 84,
      imageResize: 'original',
      cropRect: { x: 0.1, y: 0.0, w: 0.8, h: 1.0 },
      stripMetadata: true,
    },
  },
  {
    id: 'img-email-light',
    name: 'Light Email JPEG',
    subtitle: 'JPEG Q72 · Max 1280px · Small payload',
    category: 'image',
    targetFormat: 'JPEG',
    patch: {
      compressionGoal: 'smaller',
      imageQuality: 72,
      imageResize: '720p',
      stripMetadata: true,
    },
  },
  {
    id: 'img-archive-png',
    name: 'Lossless PNG',
    subtitle: 'PNG · Full resolution · Crisp alpha',
    category: 'image',
    targetFormat: 'PNG',
    patch: {
      compressionGoal: 'highest',
      imageQuality: 100,
      imageResize: 'original',
    },
  },

  // Video presets
  {
    id: 'vid-youtube-1080',
    name: 'YouTube 1080p',
    subtitle: 'MP4 · CRF 23 · 1080p · -16 LUFS',
    category: 'video',
    targetFormat: 'MP4',
    patch: {
      compressionGoal: 'balanced',
      videoResolution: '1080p',
      videoBitrate: 'balanced',
      videoAudioBitrate: '192k',
      normalizeAudio: true,
    },
  },
  {
    id: 'vid-discord-8mb',
    name: 'Discord < 8 MB',
    subtitle: 'MP4 · 7.8 MB cap · 720p compact',
    category: 'video',
    targetFormat: 'MP4',
    patch: {
      compressionGoal: 'target-size',
      targetMaxSizeMb: 7.8,
      videoResolution: '720p',
      videoBitrate: 'compact',
      videoAudioBitrate: '128k',
    },
  },
  {
    id: 'vid-web-loop-webm',
    name: 'Web Loop WebM',
    subtitle: 'WebM · Compact · Muted hero clip',
    category: 'video',
    targetFormat: 'WEBM',
    patch: {
      compressionGoal: 'smaller',
      videoResolution: '720p',
      videoBitrate: 'compact',
      videoAudioBitrate: 'mute',
    },
  },

  // Audio presets
  {
    id: 'aud-podcast-lufs',
    name: 'Podcast -16 LUFS',
    subtitle: 'MP3 192k · Loudness normalized · Voice EQ',
    category: 'audio',
    targetFormat: 'MP3',
    patch: {
      compressionGoal: 'balanced',
      audioBitrate: '192k',
      audioSampleRate: '44100',
      normalizeAudio: true,
      eqPreset: 'voice',
    },
  },
  {
    id: 'aud-studio-wav',
    name: 'Master WAV',
    subtitle: 'Uncompressed WAV · 48 kHz studio',
    category: 'audio',
    targetFormat: 'WAV',
    patch: {
      compressionGoal: 'highest',
      audioBitrate: '320k',
      audioSampleRate: '48000',
      normalizeAudio: false,
      eqPreset: 'flat',
    },
  },
  {
    id: 'aud-voice-opus',
    name: 'Compact Voice',
    subtitle: 'OPUS 64k · Ultra-light speech',
    category: 'audio',
    targetFormat: 'OPUS',
    patch: {
      compressionGoal: 'smaller',
      audioBitrate: '64k',
      normalizeAudio: true,
      eqPreset: 'voice',
    },
  },
];

/**
 * Computes a responsive, transparent client-side estimate of output file size
 * so users get immediate visual savings feedback as they move quality, resize,
 * crop, trim, or format controls before clicking Convert.
 */
export function estimateOutputSize(
  item: QueueItem,
  preset: PresetSettings
): OutputSizeEstimate | null {
  const sourceBytes = item.sizeBytes || 0;
  if (sourceBytes <= 0) return null;

  // Target MB cap takes precedence when explicitly enabled
  if (preset.compressionGoal === 'target-size' && preset.targetMaxSizeMb && preset.targetMaxSizeMb > 0) {
    const capBytes = Math.round(preset.targetMaxSizeMb * 1024 * 1024);
    const est = Math.min(sourceBytes * 1.05, capBytes);
    const deltaPct = Math.round(((sourceBytes - est) / sourceBytes) * 100);
    return {
      estimatedBytes: est,
      estimatedFormatted: `~${formatFileSize(est)}`,
      deltaPct,
      isSaving: est < sourceBytes,
      confidenceNote: 'Target size budget',
    };
  }

  const fmt = (item.targetFormat || '').toUpperCase();
  const srcFmt = (item.formatBadge || '').toUpperCase();

  if (item.typeCategory === 'image') {
    const q = Math.max(10, Math.min(100, preset.imageQuality ?? 82));
    // Relative codec density compared to an average JPEG Q85 baseline
    const srcDensityMap: Record<string, number> = {
      PNG: 2.6,
      BMP: 4.5,
      TIFF: 3.4,
      TIF: 3.4,
      JPEG: 1.0,
      JPG: 1.0,
      WEBP: 0.68,
      AVIF: 0.44,
      HEIC: 0.55,
      GIF: 1.4,
      SVG: 0.4,
    };
    const targetDensityMap: Record<string, number> = {
      AVIF: 0.34,
      WEBP: 0.56,
      JPEG: 0.88,
      JPG: 0.88,
      PNG: 2.15,
      GIF: 1.3,
      APNG: 2.25,
      ICO: 0.5,
    };

    const srcDensity = srcDensityMap[srcFmt] ?? 1.25;
    const dstDensity = targetDensityMap[fmt] ?? 0.85;

    // Quality curve (lossless PNG ignores lossy quality slider)
    const qualityFactor =
      fmt === 'PNG' || fmt === 'APNG' ? 1 : Math.pow(q / 82, 1.55);

    // Resize area factor
    let areaFactor = 1;
    if (preset.imageResize === '1080p') areaFactor = 0.72;
    else if (preset.imageResize === '720p') areaFactor = 0.44;
    else if (preset.imageResize === '2K') areaFactor = 0.88;
    else if (preset.imageResize === 'percent' && preset.resizePercent) {
      const ratio = Math.min(2, preset.resizePercent / 100);
      areaFactor = Math.max(0.08, ratio * ratio);
    } else if (preset.imageResize === 'custom' && preset.customWidth) {
      const dimMatch = item.dimensions?.match(/^(\d+)/);
      const srcWidth = dimMatch ? Number(dimMatch[1]) : 1920;
      const ratio = Math.min(1.5, preset.customWidth / Math.max(1, srcWidth));
      areaFactor = Math.max(0.1, ratio * ratio);
    }

    // Crop area factor
    const cropFactor = preset.cropRect
      ? Math.max(0.08, preset.cropRect.w * preset.cropRect.h)
      : 1;

    // Metadata overhead savings
    const metaFactor = preset.stripMetadata ? 0.96 : 1;

    const rawEst =
      sourceBytes * (dstDensity / srcDensity) * qualityFactor * areaFactor * cropFactor * metaFactor;
    const clamped = Math.max(2048, Math.round(rawEst));
    const deltaPct = Math.round(((sourceBytes - clamped) / sourceBytes) * 100);
    return {
      estimatedBytes: clamped,
      estimatedFormatted: `~${formatFileSize(clamped)}`,
      deltaPct,
      isSaving: clamped < sourceBytes,
      confidenceNote: `${fmt} Q${q}`,
    };
  }

  if (item.typeCategory === 'video') {
    const dur = Math.max(0.5, item.durationSeconds || 10);
    const trimStart = preset.trimStart || 0;
    const trimEnd = preset.trimEnd && preset.trimEnd > trimStart ? preset.trimEnd : dur;
    const speed = Math.max(0.25, Math.min(4, preset.playbackSpeed || 1));
    const trimRatio = Math.max(0.05, Math.min(1, (trimEnd - trimStart) / dur)) / speed;

    const crfMap: Record<string, number> = {
      compact: 0.42,
      balanced: 0.68,
      high: 1.05,
      lossless: 2.2,
    };
    const resMap: Record<string, number> = {
      original: 1,
      '1080p': 0.85,
      '720p': 0.55,
      '480p': 0.32,
    };
    const fmtFactor = fmt === 'WEBM' ? 0.82 : fmt === 'GIF' ? 1.35 : 0.95;
    const muteFactor = preset.videoAudioBitrate === 'mute' ? 0.92 : 1;

    const est = Math.max(
      16384,
      Math.round(
        sourceBytes *
          trimRatio *
          (crfMap[preset.videoBitrate] ?? 0.68) *
          (resMap[preset.videoResolution] ?? 1) *
          fmtFactor *
          muteFactor
      )
    );
    const deltaPct = Math.round(((sourceBytes - est) / sourceBytes) * 100);
    return {
      estimatedBytes: est,
      estimatedFormatted: `~${formatFileSize(est)}`,
      deltaPct,
      isSaving: est < sourceBytes,
      confidenceNote: `${fmt} · ${preset.videoBitrate}`,
    };
  }

  // Audio estimate based on duration & bitrate
  const dur = Math.max(1, item.durationSeconds || 30);
  const trimStart = preset.trimStart || 0;
  const trimEnd = preset.trimEnd && preset.trimEnd > trimStart ? preset.trimEnd : dur;
  const activeSec = Math.max(0.5, trimEnd - trimStart);

  if (fmt === 'WAV') {
    const rate = preset.audioSampleRate && preset.audioSampleRate !== 'original'
      ? Number(preset.audioSampleRate)
      : 44100;
    const est = Math.round(activeSec * rate * 2 * 2); // 16-bit stereo PCM
    const deltaPct = Math.round(((sourceBytes - est) / sourceBytes) * 100);
    return {
      estimatedBytes: est,
      estimatedFormatted: `~${formatFileSize(est)}`,
      deltaPct,
      isSaving: est < sourceBytes,
      confidenceNote: 'PCM 16-bit',
    };
  }
  if (fmt === 'FLAC') {
    const est = Math.round(activeSec * 90000);
    const deltaPct = Math.round(((sourceBytes - est) / sourceBytes) * 100);
    return {
      estimatedBytes: est,
      estimatedFormatted: `~${formatFileSize(est)}`,
      deltaPct,
      isSaving: est < sourceBytes,
      confidenceNote: 'Lossless FLAC',
    };
  }

  const kbps = parseInt(preset.audioBitrate || '192k', 10) || 192;
  const est = Math.max(4096, Math.round((activeSec * kbps * 1000) / 8));
  const deltaPct = Math.round(((sourceBytes - est) / sourceBytes) * 100);
  return {
    estimatedBytes: est,
    estimatedFormatted: `~${formatFileSize(est)}`,
    deltaPct,
    isSaving: est < sourceBytes,
    confidenceNote: `${fmt} ${kbps}k`,
  };
}

/**
 * Extracts every active non-default edit on a QueueItem so Studio can render
 * an interactive Active Edits Strip with 1-click individual revert & Inspector tab dots.
 */
export function extractActiveEdits(
  item: QueueItem,
  preset: PresetSettings
): ActiveEditChip[] {
  const chips: ActiveEditChip[] = [];
  const adj = preset.adjustments || DEFAULT_ADJUSTMENTS;
  const fx = preset.effects || DEFAULT_MEDIA_EFFECTS;

  // Output / Compression
  if (preset.compressionGoal && preset.compressionGoal !== 'balanced') {
    chips.push({
      id: 'compression-goal',
      label: 'Goal',
      value:
        preset.compressionGoal === 'target-size'
          ? `≤ ${preset.targetMaxSizeMb ?? 0.5} MB`
          : preset.compressionGoal === 'smaller'
          ? 'Smaller'
          : 'Highest',
      tab: 'output',
      revertPatch: { compressionGoal: 'balanced', targetMaxSizeMb: undefined },
    });
  }

  if (item.typeCategory === 'image' && preset.imageQuality !== DEFAULT_PRESET_SETTINGS.imageQuality) {
    chips.push({
      id: 'img-quality',
      label: 'Quality',
      value: `${preset.imageQuality}%`,
      tab: 'output',
      revertPatch: { imageQuality: DEFAULT_PRESET_SETTINGS.imageQuality },
    });
  }

  if (item.typeCategory === 'image' && preset.imageResize !== 'original') {
    chips.push({
      id: 'img-resize',
      label: 'Resize',
      value:
        preset.imageResize === 'custom' && preset.customWidth
          ? `${preset.customWidth}px`
          : preset.imageResize,
      tab: 'output',
      revertPatch: { imageResize: 'original', customWidth: undefined, customHeight: undefined },
    });
  }

  if (item.typeCategory === 'video' && preset.videoResolution !== 'original') {
    chips.push({
      id: 'vid-res',
      label: 'Resolution',
      value: preset.videoResolution,
      tab: 'output',
      revertPatch: { videoResolution: 'original' },
    });
  }

  if (item.typeCategory === 'video' && preset.videoBitrate !== 'balanced') {
    chips.push({
      id: 'vid-crf',
      label: 'Bitrate',
      value: preset.videoBitrate,
      tab: 'output',
      revertPatch: { videoBitrate: 'balanced' },
    });
  }

  // Transform & Crop
  if (preset.cropRect) {
    chips.push({
      id: 'crop-rect',
      label: 'Crop',
      value: `${Math.round(preset.cropRect.w * 100)}%×${Math.round(preset.cropRect.h * 100)}%`,
      tab: 'adjust',
      revertPatch: { cropRect: undefined },
    });
  }

  if (preset.aspectCrop && preset.aspectCrop !== 'original') {
    chips.push({
      id: 'aspect-crop',
      label: 'Aspect',
      value: preset.aspectCrop,
      tab: 'adjust',
      revertPatch: { aspectCrop: 'original' },
    });
  }

  const totalRot = (preset.rotation || 0) + (preset.customAngle || 0);
  if (totalRot !== 0) {
    chips.push({
      id: 'rotation',
      label: 'Rotate',
      value: `${totalRot > 0 ? '+' : ''}${totalRot}°`,
      tab: 'adjust',
      revertPatch: { rotation: 0, customAngle: 0 },
    });
  }

  if (preset.flipH || preset.flipV) {
    chips.push({
      id: 'flip',
      label: 'Flip',
      value: [preset.flipH ? 'H' : '', preset.flipV ? 'V' : ''].filter(Boolean).join('+'),
      tab: 'adjust',
      revertPatch: { flipH: false, flipV: false },
    });
  }

  // Tone adjustments
  const toneKeys: Array<{
    key: keyof typeof DEFAULT_ADJUSTMENTS;
    label: string;
    def: number;
    format: (v: number) => string;
  }> = [
    { key: 'exposure', label: 'Exposure', def: 0, format: (v) => `${v > 0 ? '+' : ''}${v}` },
    { key: 'contrast', label: 'Contrast', def: 0, format: (v) => `${v > 0 ? '+' : ''}${v}` },
    { key: 'saturation', label: 'Saturation', def: 0, format: (v) => `${v > 0 ? '+' : ''}${v}` },
    { key: 'temperature', label: 'Temp', def: 0, format: (v) => `${v > 0 ? '+' : ''}${v}` },
    { key: 'sharpen', label: 'Sharpen', def: 0, format: (v) => `+${v}` },
    { key: 'blur', label: 'Blur', def: 0, format: (v) => `${v}px` },
  ];

  for (const t of toneKeys) {
    const val = adj[t.key];
    if (typeof val === 'number' && val !== t.def) {
      chips.push({
        id: `tone-${t.key}`,
        label: t.label,
        value: t.format(val),
        tab: 'adjust',
        revertPatch: { adjustments: { ...adj, [t.key]: t.def } },
      });
    }
  }

  // Video & Audio timeline/DSP edits
  if (
    (preset.trimStart && preset.trimStart > 0.05) ||
    (preset.trimEnd && item.durationSeconds && preset.trimEnd < item.durationSeconds - 0.1)
  ) {
    const startStr = `${(preset.trimStart || 0).toFixed(1)}s`;
    const endStr = `${(preset.trimEnd ?? item.durationSeconds ?? 0).toFixed(1)}s`;
    chips.push({
      id: 'trim',
      label: 'Trim',
      value: `${startStr}–${endStr}`,
      tab: 'adjust',
      revertPatch: { trimStart: 0, trimEnd: undefined },
    });
  }

  if (preset.playbackSpeed && Math.abs(preset.playbackSpeed - 1) > 0.01) {
    chips.push({
      id: 'speed',
      label: 'Speed',
      value: `${preset.playbackSpeed}×`,
      tab: 'adjust',
      revertPatch: { playbackSpeed: 1 },
    });
  }

  if (preset.normalizeAudio) {
    chips.push({
      id: 'lufs',
      label: 'Loudness',
      value: '-16 LUFS',
      tab: 'adjust',
      revertPatch: { normalizeAudio: false },
    });
  }

  if (preset.eqPreset && preset.eqPreset !== 'flat') {
    chips.push({
      id: 'audio-eq',
      label: 'EQ',
      value: preset.eqPreset,
      tab: 'adjust',
      revertPatch: { eqPreset: 'flat' },
    });
  }

  if (preset.volumePercent !== undefined && preset.volumePercent !== 100) {
    chips.push({
      id: 'volume',
      label: 'Volume',
      value: `${preset.volumePercent}%`,
      tab: 'adjust',
      revertPatch: { volumePercent: 100 },
    });
  }

  if (preset.subtitleCues && preset.subtitleCues.length > 0) {
    chips.push({
      id: 'subtitles',
      label: 'Subtitles',
      value: `${preset.subtitleCues.length} cues`,
      tab: 'adjust',
      revertPatch: { subtitleCues: [] },
    });
  }

  // Effects
  if (fx.bgRemoval?.enabled) {
    chips.push({
      id: 'fx-bg',
      label: 'BG Removal',
      value: fx.bgRemoval.mode === 'chroma' ? fx.bgRemoval.targetColor : 'Smart',
      tab: 'effects',
      revertPatch: {
        effects: { ...fx, bgRemoval: { ...fx.bgRemoval, enabled: false } },
      },
    });
  }

  if (fx.stylePreset && fx.stylePreset !== 'none') {
    chips.push({
      id: 'fx-style',
      label: 'Style',
      value: fx.stylePreset,
      tab: 'effects',
      revertPatch: { effects: { ...fx, stylePreset: 'none' } },
    });
  }

  if (fx.colorMode && fx.colorMode !== 'none') {
    chips.push({
      id: 'fx-color',
      label: 'Color Mode',
      value: fx.colorMode,
      tab: 'effects',
      revertPatch: { effects: { ...fx, colorMode: 'none' } },
    });
  }

  if (fx.hueRotate && fx.hueRotate !== 0) {
    chips.push({
      id: 'fx-hue',
      label: 'Hue',
      value: `${fx.hueRotate > 0 ? '+' : ''}${fx.hueRotate}°`,
      tab: 'effects',
      revertPatch: { effects: { ...fx, hueRotate: 0 } },
    });
  }

  if (fx.pixelArtSize && fx.pixelArtSize > 0) {
    chips.push({
      id: 'fx-pixel',
      label: 'Pixel Art',
      value: `${fx.pixelArtSize}px`,
      tab: 'effects',
      revertPatch: { effects: { ...fx, pixelArtSize: 0 } },
    });
  }

  if (fx.censorRegions && fx.censorRegions.length > 0) {
    chips.push({
      id: 'fx-censor',
      label: 'Censor',
      value: `${fx.censorRegions.length} box${fx.censorRegions.length === 1 ? '' : 'es'}`,
      tab: 'effects',
      revertPatch: { effects: { ...fx, censorRegions: [] } },
    });
  }

  if (hasActiveWatermark(preset.watermark)) {
    chips.push({
      id: 'watermark',
      label: 'Watermark',
      value: preset.watermark?.mode || 'text',
      tab: 'effects',
      revertPatch: {
        watermark: { ...(preset.watermark!), enabled: false },
      },
    });
  }

  // Metadata (default stripMetadata is true; show chip when user keeps EXIF or toggles explicitly)
  if (!preset.stripMetadata) {
    chips.push({
      id: 'keep-meta',
      label: 'EXIF',
      value: 'Kept',
      tab: 'metadata',
      revertPatch: { stripMetadata: true },
    });
  }

  return chips;
}

export function getModifiedTabCounts(chips: ActiveEditChip[]): Record<InspectorTabId, number> {
  const counts: Record<InspectorTabId, number> = {
    output: 0,
    adjust: 0,
    effects: 0,
    metadata: 0,
  };
  for (const c of chips) {
    counts[c.tab] += 1;
  }
  return counts;
}

/**
 * Generates a deterministic signature of an item's targetFormat + presetSettings
 * to detect when a completed item has been modified since its last export.
 */
export function buildPresetSignature(targetFormat: string, preset?: PresetSettings): string {
  return JSON.stringify({
    targetFormat,
    preset: preset || DEFAULT_PRESET_SETTINGS,
  });
}
