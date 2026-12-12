export type FileTypeCategory = 'image' | 'video' | 'audio' | 'document' | 'other';
export type QueueItemStatus = 'ready' | 'converting' | 'completed' | 'error';

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface NormalizedCropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export interface MediaAdjustments {
  exposure: number; // -100 .. 100
  contrast: number; // -100 .. 100
  saturation: number; // -100 .. 100
  temperature: number; // -100 .. 100
  sharpen: number; // 0 .. 100
  blur: number; // 0 .. 20
}

export type WatermarkMode = 'text' | 'logo' | 'tiled';

export interface WatermarkConfig {
  enabled: boolean;
  mode?: WatermarkMode;
  text: string;
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center';
  customX?: number; // 0.05..0.95 normalized center X when dragged directly on canvas
  customY?: number; // 0.05..0.95 normalized center Y when dragged directly on canvas
  opacity: number; // 0.1 .. 1.0
  color?: string;
  logoDataUrl?: string;
  scale?: number; // 0.4 .. 2.5
  angle?: number; // -60 .. 60 degrees (for tiled mode)
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface CensorRegion {
  id: string;
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  w: number; // 0..1 normalized
  h: number; // 0..1 normalized
  mode: 'blur' | 'pixelate';
  strength: number; // 4..40
}

export interface BgRemovalConfig {
  enabled: boolean;
  mode?: 'smart' | 'chroma';
  targetColor: string; // hex e.g. #FFFFFF (used in chroma mode)
  tolerance: number; // 0..100 (sensitivity in smart mode, tolerance in chroma mode)
  feather: number; // 0..30
  edgeProtect?: number; // 0..100 (smart mode Sobel edge barrier)
}

export type EffectColorMode = 'none' | 'grayscale' | 'sepia' | 'monochrome' | 'invert';
export type EffectStylePreset =
  | 'none'
  | 'vintage'
  | 'lomo'
  | 'polaroid'
  | 'noir'
  | 'posterize'
  | 'solarize'
  | 'emboss';
export type EffectDistortionMode = 'none' | 'swirl' | 'wave' | 'implode';

export interface MediaEffectsConfig {
  colorMode: EffectColorMode;
  hueRotate: number; // -180..180
  stylePreset: EffectStylePreset;
  posterizeLevels: number; // 2..16
  pixelArtSize: number; // 0 (off) or 2..32
  halftoneSize: number; // 0 (off) or 3..16
  noiseAmount: number; // 0..100
  distortion: EffectDistortionMode;
  distortionStrength: number; // 0..100
  borderRadiusPx: number; // 0..250
  borderWidthPx: number; // 0..80
  borderColor: string;
  reflectionEnabled: boolean;
  bgRemoval: BgRemovalConfig;
  censorRegions: CensorRegion[];
}

export const DEFAULT_MEDIA_EFFECTS: MediaEffectsConfig = {
  colorMode: 'none',
  hueRotate: 0,
  stylePreset: 'none',
  posterizeLevels: 6,
  pixelArtSize: 0,
  halftoneSize: 0,
  noiseAmount: 0,
  distortion: 'none',
  distortionStrength: 45,
  borderRadiusPx: 0,
  borderWidthPx: 0,
  borderColor: '#FFFFFF',
  reflectionEnabled: false,
  bgRemoval: {
    enabled: false,
    mode: 'smart',
    targetColor: '#FFFFFF',
    tolerance: 36,
    feather: 4,
    edgeProtect: 55,
  },
  censorRegions: [],
};

export type CompressionGoal = 'smaller' | 'balanced' | 'highest' | 'target-size' | 'custom';

export interface StreamMetadataSummary {
  videoCodec?: string;
  audioCodec?: string;
  resolution?: string;
  fps?: string;
  sampleRate?: string;
  bitrate?: string;
}

export interface PresetSettings {
  imageQuality: number; // 10 to 100, default 90
  imageResize: 'original' | '4K' | '2K' | '1080p' | '720p' | 'custom' | 'percent';
  customWidth?: number;
  customHeight?: number;
  resizePercent?: number; // 10..400
  stripMetadata: boolean; // default true
  preserveTransparency?: boolean; // default true
  videoBitrate: 'lossless' | 'high' | 'balanced' | 'compact';
  videoResolution: 'original' | '4K' | '2K' | '1080p' | '720p' | '480p';
  fpsLimiter: 'original' | '120' | '60' | '30' | '24';
  videoAudioBitrate?: 'original' | '320k' | '192k' | '128k' | '64k' | 'mute';
  trimStart?: number; // seconds
  trimEnd?: number; // seconds
  aspectCrop?: 'original' | '9:16' | '1:1' | '4:5' | '16:9';
  gifFps?: '5' | '10' | '12' | '15' | '20' | '24' | '30';
  gifDither?: 'sierra2_4a' | 'floyd_steinberg' | 'bayer' | 'none';
  gifLoopMode?: 'loop' | 'boomerang' | 'reverse';
  gifMaxColors?: number; // 2..256
  gifLoopCount?: number; // 0 = infinite, 1..99
  gifLossyLevel?: number; // 0..200
  gifFrameDrop?: 'none' | 'every2' | 'every3' | 'every4' | 'duplicates';
  gifTransparencyOpt?: boolean;
  gifCrossfadeFrames?: number; // 0..8
  audioBitrate: '320k' | '256k' | '192k' | '128k' | '64k';
  audioChannels?: 'stereo' | 'mono';
  targetMaxSizeMb?: number;
  rotation?: RotationDegrees;
  customAngle?: number; // -180..180
  rotateFillColor?: string; // 'transparent' | hex
  flipH?: boolean;
  flipV?: boolean;
  autoCropMargins?: boolean;
  autoCropTolerance?: number; // 0..60
  reversePlayback?: boolean;
  normalizeAudio?: boolean;

  // Stator 3.0+ Non-Destructive Studio Controls & Ezgif Effects Suite
  compressionGoal?: CompressionGoal;
  cropRect?: NormalizedCropRect;
  adjustments?: MediaAdjustments;
  effects?: MediaEffectsConfig;
  watermark?: WatermarkConfig;
  playbackSpeed?: number; // 0.25 .. 4.0
  volumePercent?: number; // 0 .. 200
  audioFadeInSec?: number; // 0 .. 15
  audioFadeOutSec?: number; // 0 .. 15
  removeSilence?: boolean;
  noiseReduce?: boolean;
  dynamicCompress?: boolean;
  audioSampleRate?: 'original' | '48000' | '44100' | '22050';
  eqPreset?: 'flat' | 'voice' | 'bass' | 'treble';
  audioMetaTitle?: string;
  audioMetaArtist?: string;
  audioMetaAlbum?: string;
  subtitleCues?: SubtitleCue[];
  burnSubtitles?: boolean;
  preferredEngine?: 'auto' | 'webcodecs' | 'ffmpeg';
  videoDeinterlace?: boolean;
  videoStabilize?: boolean;
}

export const DEFAULT_ADJUSTMENTS: MediaAdjustments = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  sharpen: 0,
  blur: 0,
};

export const DEFAULT_PRESET_SETTINGS: PresetSettings = {
  imageQuality: 90,
  imageResize: 'original',
  customWidth: 1920,
  customHeight: 1080,
  resizePercent: 100,
  stripMetadata: true,
  preserveTransparency: true,
  videoBitrate: 'high',
  videoResolution: 'original',
  fpsLimiter: 'original',
  videoAudioBitrate: 'original',
  trimStart: 0,
  trimEnd: undefined,
  aspectCrop: 'original',
  gifFps: '15',
  gifDither: 'sierra2_4a',
  gifLoopMode: 'loop',
  gifMaxColors: 256,
  gifLoopCount: 0,
  gifLossyLevel: 0,
  gifFrameDrop: 'none',
  gifTransparencyOpt: true,
  gifCrossfadeFrames: 0,
  audioBitrate: '192k',
  audioChannels: 'stereo',
  targetMaxSizeMb: undefined,
  rotation: 0,
  customAngle: 0,
  rotateFillColor: 'transparent',
  flipH: false,
  flipV: false,
  autoCropMargins: false,
  autoCropTolerance: 16,
  reversePlayback: false,
  normalizeAudio: false,
  compressionGoal: 'balanced',
  effects: {
    ...DEFAULT_MEDIA_EFFECTS,
    bgRemoval: { ...DEFAULT_MEDIA_EFFECTS.bgRemoval },
    censorRegions: [],
  },
  playbackSpeed: 1,
  volumePercent: 100,
  audioFadeInSec: 0,
  audioFadeOutSec: 0,
  removeSilence: false,
  noiseReduce: false,
  dynamicCompress: false,
  audioSampleRate: 'original',
  eqPreset: 'flat',
  videoDeinterlace: false,
  videoStabilize: false,
};

export function getPresetLabel(
  preset: PresetSettings,
  typeCategory?: FileTypeCategory
): string {
  const rotSuffix = preset.rotation ? ` · ${preset.rotation}°` : '';
  const sizeSuffix =
    typeof preset.targetMaxSizeMb === 'number' && preset.targetMaxSizeMb > 0
      ? ` · ≤${preset.targetMaxSizeMb}MB`
      : '';

  if (typeCategory === 'image') {
    if (preset.imageResize !== 'original') {
      if (preset.imageResize === '4K') return `4K UHD (${preset.imageQuality}%)${rotSuffix}${sizeSuffix}`;
      if (preset.imageResize === '2K') return `2K QHD (${preset.imageQuality}%)${rotSuffix}${sizeSuffix}`;
      return `${preset.imageResize.toUpperCase()} (${preset.imageQuality}%)${rotSuffix}${sizeSuffix}`;
    }
    return preset.imageQuality >= 90
      ? `Lossless (${preset.imageQuality}%)${rotSuffix}${sizeSuffix}`
      : `Quality (${preset.imageQuality}%)${rotSuffix}${sizeSuffix}`;
  }

  if (typeCategory === 'video') {
    const cropSuffix =
      preset.aspectCrop && preset.aspectCrop !== 'original' ? ` · ${preset.aspectCrop}` : '';
    const speedSuffix =
      preset.playbackSpeed && preset.playbackSpeed !== 1 ? ` · ${preset.playbackSpeed}x` : '';
    const normSuffix = preset.normalizeAudio ? ' · -16 LUFS' : '';
    if (preset.videoResolution !== 'original') {
      const fps = preset.fpsLimiter !== 'original' ? ` @ ${preset.fpsLimiter}fps` : '';
      if (preset.videoResolution === '4K') return `4K UHD${fps}${cropSuffix}${speedSuffix}${rotSuffix}${sizeSuffix}${normSuffix}`;
      if (preset.videoResolution === '2K') return `2K QHD${fps}${cropSuffix}${speedSuffix}${rotSuffix}${sizeSuffix}${normSuffix}`;
      return `${preset.videoResolution}${fps}${cropSuffix}${speedSuffix}${rotSuffix}${sizeSuffix}${normSuffix}`;
    }
    switch (preset.videoBitrate) {
      case 'lossless':
        return `Lossless Copy${cropSuffix}${speedSuffix}${rotSuffix}${sizeSuffix}${normSuffix}`;
      case 'high':
        return `High (CRF 18)${cropSuffix}${speedSuffix}${rotSuffix}${sizeSuffix}${normSuffix}`;
      case 'balanced':
        return `Balanced (CRF 23)${cropSuffix}${speedSuffix}${rotSuffix}${sizeSuffix}${normSuffix}`;
      case 'compact':
        return `Compact (CRF 28)${cropSuffix}${speedSuffix}${rotSuffix}${sizeSuffix}${normSuffix}`;
    }
  }

  if (typeCategory === 'audio') {
    const normSuffix = preset.normalizeAudio ? ' · -16 LUFS' : '';
    const silSuffix = preset.removeSilence ? ' · Trim Silence' : '';
    return `${preset.audioBitrate}bps${normSuffix}${silSuffix}`;
  }

  return preset.videoBitrate === 'lossless'
    ? 'Lossless Copy'
    : `Quality (${preset.imageQuality}%)`;
}

export interface QueueItem {
  id: string;
  file?: File;
  name: string;
  sizeFormatted: string;
  sizeBytes?: number;
  typeCategory: FileTypeCategory;
  formatBadge: string;
  metadata?: string;
  targetFormat: string;
  preset?: string;
  presetSettings?: PresetSettings;
  status: QueueItemStatus;
  progress: number;
  outputUrl?: string;
  outputBlob?: Blob;
  previewUrl?: string;
  dimensions?: string;
  durationSeconds?: number;
  outputDimensions?: string;
  outputName?: string;
  outputSizeBytes?: number;
  outputSizeFormatted?: string;
  reductionBadge?: string;
  speed?: string;
  workers?: number;
  eta?: string;
  pass?: string;
  conversionTime?: string;
  codecDetail?: string;
  streamMetadata?: StreamMetadataSummary;
  warningMessage?: string;
  errorMessage?: string;
  quality?: number;
  resolution?: 'Original' | '4K (2160p)' | '2K (1440p)' | '1080p' | '720p' | string;
  stripExif?: boolean;
  duration?: string;
  technicalTag?: string;
  /** Relative folder path captured on folder drag-and-drop for ZIP hierarchy preservation */
  relativePath?: string;
  /** Engine backend that produced the completed output */
  engineUsed?: 'webcodecs' | 'ffmpeg-mt' | 'ffmpeg-st' | 'canvas' | 'wasm-codec';
  /** True when loaded from a saved project whose source file exceeded cache limits */
  needsReconnect?: boolean;
}

export const TARGET_FORMAT_OPTIONS: Record<FileTypeCategory, string[]> = {
  image: ['WEBP', 'PNG', 'JPEG', 'AVIF', 'GIF', 'APNG', 'ICO', 'TIFF', 'BMP', 'MP4', 'WEBM'],
  video: ['MP4', 'WEBM', 'MOV', 'MKV', 'GIF', 'APNG', 'WEBP', 'AVIF', 'AVI', 'MP3', 'WAV'],
  audio: ['MP3', 'WAV', 'AAC', 'OGG', 'FLAC'],
  document: [],
  other: [],
};

export const DEFAULT_TARGET_FORMAT: Record<FileTypeCategory, string> = {
  image: 'PNG',
  video: 'MP4',
  audio: 'MP3',
  document: 'PDF',
  other: 'MP4',
};

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function detectTypeCategory(file: File): {
  typeCategory: FileTypeCategory;
  formatBadge: string;
  defaultTarget: string;
} {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';

  if (['RAW', 'ARW', 'CR2', 'CR3', 'NEF', 'DNG', 'RAF', 'ORF', 'RW2'].includes(ext)) {
    return {
      typeCategory: 'other',
      formatBadge: ext === 'ARW' ? 'SONY ARW' : `${ext} RAW`,
      defaultTarget: 'PNG',
    };
  }

  if (
    mime.startsWith('image/') ||
    ['PNG', 'APNG', 'JPG', 'JPEG', 'WEBP', 'AVIF', 'GIF', 'BMP', 'ICO', 'SVG', 'HEIC', 'HEIF', 'JXL'].includes(ext)
  ) {
    return {
      typeCategory: 'image',
      formatBadge: ext,
      defaultTarget:
        ext === 'GIF'
          ? 'WEBP'
          : ext === 'PNG' || ext === 'APNG' || ext === 'HEIC' || ext === 'HEIF'
          ? 'WEBP'
          : 'PNG',
    };
  }

  if (
    mime.startsWith('video/') ||
    ['MP4', 'MOV', 'MKV', 'WEBM', 'AVI', 'M4V', 'FLV', 'TS', 'OGV'].includes(ext)
  ) {
    return {
      typeCategory: 'video',
      formatBadge: ext === 'MOV' ? 'MOV' : ext,
      defaultTarget: ext === 'MP4' ? 'WEBM' : 'MP4',
    };
  }

  if (
    mime.startsWith('audio/') ||
    ['MP3', 'WAV', 'AAC', 'OGG', 'FLAC', 'M4A', 'OPUS', 'WMA'].includes(ext)
  ) {
    return {
      typeCategory: 'audio',
      formatBadge: ext,
      defaultTarget: ext === 'MP3' ? 'WAV' : 'MP3',
    };
  }

  if (
    mime.includes('pdf') ||
    mime.includes('document') ||
    mime.includes('text') ||
    ['PDF', 'DOC', 'DOCX', 'TXT', 'MD', 'RTF', 'EPUB'].includes(ext)
  ) {
    return {
      typeCategory: 'document',
      formatBadge: ext,
      defaultTarget: 'PDF',
    };
  }

  return {
    typeCategory: 'other',
    formatBadge: ext,
    defaultTarget: 'MP4',
  };
}
