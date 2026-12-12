import { PresetSettings, DEFAULT_PRESET_SETTINGS, DEFAULT_MEDIA_EFFECTS } from '../types/queue.ts';
import { sanitizeHexColor, sanitizeLocalImageDataUrl } from '../utils/mediaSecurity.ts';

export type TargetResolution = 'Original' | '4K (2160p)' | '2K (1440p)' | '1080p' | '720p';

export interface GlobalPreset {
  imageQuality: number;
  targetResolution: TargetResolution;
  stripExif: boolean;
  videoBitrate?: string;
  audioBitrate?: string;
}

export const DEFAULT_PRESET: GlobalPreset = {
  imageQuality: 90,
  targetResolution: 'Original',
  stripExif: true,
};

export const GLOBAL_PRESET_STORAGE_KEY = 'stator_global_preset';
export const FALLBACK_PRESET_STORAGE_KEY = 'omniconvert_global_preset';
export const TELEMETRY_STORAGE_KEY = 'stator_telemetry_consent';

const VALID_IMAGE_RESIZE = new Set(['original', '4K', '2K', '1080p', '720p', 'custom', 'percent']);
const VALID_VIDEO_RES = new Set(['original', '4K', '2K', '1080p', '720p', '480p']);
const VALID_VIDEO_BITRATE = new Set(['lossless', 'high', 'balanced', 'compact']);
const VALID_FPS = new Set(['original', '120', '60', '30', '24']);
const VALID_AUDIO_BITRATE = new Set(['320k', '256k', '192k', '128k', '64k']);
const VALID_VIDEO_AUDIO_BITRATE = new Set(['original', '320k', '192k', '128k', '64k', 'mute']);
const VALID_ASPECT_CROP = new Set(['original', '9:16', '1:1', '4:5', '16:9']);
const VALID_GIF_FPS = new Set(['5', '10', '12', '15', '20', '24', '30']);
const VALID_GIF_DITHER = new Set(['sierra2_4a', 'floyd_steinberg', 'bayer', 'none']);
const VALID_GIF_LOOP = new Set(['loop', 'boomerang', 'reverse']);
const VALID_GIF_FRAME_DROP = new Set(['none', 'every2', 'every3', 'every4', 'duplicates']);
const VALID_ROTATIONS = new Set([0, 90, 180, 270]);
const VALID_COMPRESSION_GOALS = new Set(['smaller', 'balanced', 'highest', 'target-size', 'custom']);
const VALID_SAMPLE_RATES = new Set(['original', '48000', '44100', '22050']);
const VALID_EQ_PRESETS = new Set(['flat', 'voice', 'bass', 'treble']);
const VALID_COLOR_MODES = new Set(['none', 'grayscale', 'sepia', 'monochrome', 'invert']);
const VALID_STYLE_PRESETS = new Set(['none', 'vintage', 'lomo', 'polaroid', 'noir', 'posterize', 'solarize', 'emboss']);
const VALID_DISTORTION_MODES = new Set(['none', 'swirl', 'wave', 'implode']);
const VALID_WATERMARK_MODES = new Set(['text', 'logo', 'tiled']);
const VALID_ENGINES = new Set(['auto', 'webcodecs', 'ffmpeg']);

function clampFinite(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.min(max, Math.max(min, val));
}

export function sanitizePresetSettings(raw: unknown): Partial<PresetSettings> {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;
  const out: Partial<PresetSettings> = {};

  const q = clampFinite(input.imageQuality, 10, 100);
  if (q !== undefined) out.imageQuality = Math.round(q);

  if (typeof input.imageResize === 'string' && VALID_IMAGE_RESIZE.has(input.imageResize)) {
    out.imageResize = input.imageResize as PresetSettings['imageResize'];
  }
  const cw = clampFinite(input.customWidth, 16, 8192);
  if (cw !== undefined) out.customWidth = Math.round(cw);
  const ch = clampFinite(input.customHeight, 16, 8192);
  if (ch !== undefined) out.customHeight = Math.round(ch);
  const rp = clampFinite(input.resizePercent, 10, 400);
  if (rp !== undefined) out.resizePercent = Math.round(rp);

  if (typeof input.stripMetadata === 'boolean') out.stripMetadata = input.stripMetadata;
  if (typeof input.preserveTransparency === 'boolean') out.preserveTransparency = input.preserveTransparency;
  if (typeof input.videoBitrate === 'string' && VALID_VIDEO_BITRATE.has(input.videoBitrate)) {
    out.videoBitrate = input.videoBitrate as PresetSettings['videoBitrate'];
  }
  if (typeof input.videoResolution === 'string' && VALID_VIDEO_RES.has(input.videoResolution)) {
    out.videoResolution = input.videoResolution as PresetSettings['videoResolution'];
  }
  if (typeof input.fpsLimiter === 'string' && VALID_FPS.has(input.fpsLimiter)) {
    out.fpsLimiter = input.fpsLimiter as PresetSettings['fpsLimiter'];
  }
  if (typeof input.videoAudioBitrate === 'string' && VALID_VIDEO_AUDIO_BITRATE.has(input.videoAudioBitrate)) {
    out.videoAudioBitrate = input.videoAudioBitrate as PresetSettings['videoAudioBitrate'];
  }
  const ts = clampFinite(input.trimStart, 0, 86400);
  if (ts !== undefined) out.trimStart = ts;
  const te = clampFinite(input.trimEnd, 0.01, 86400);
  if (te !== undefined) out.trimEnd = te;

  if (typeof input.aspectCrop === 'string' && VALID_ASPECT_CROP.has(input.aspectCrop)) {
    out.aspectCrop = input.aspectCrop as PresetSettings['aspectCrop'];
  }
  if (typeof input.gifFps === 'string' && VALID_GIF_FPS.has(input.gifFps)) {
    out.gifFps = input.gifFps as PresetSettings['gifFps'];
  }
  if (typeof input.gifDither === 'string' && VALID_GIF_DITHER.has(input.gifDither)) {
    out.gifDither = input.gifDither as PresetSettings['gifDither'];
  }
  if (typeof input.gifLoopMode === 'string' && VALID_GIF_LOOP.has(input.gifLoopMode)) {
    out.gifLoopMode = input.gifLoopMode as PresetSettings['gifLoopMode'];
  }
  const gifMaxColors = clampFinite(input.gifMaxColors, 2, 256);
  if (gifMaxColors !== undefined) out.gifMaxColors = Math.round(gifMaxColors);
  const gifLoopCount = clampFinite(input.gifLoopCount, 0, 99);
  if (gifLoopCount !== undefined) out.gifLoopCount = Math.round(gifLoopCount);
  const gifLossy = clampFinite(input.gifLossyLevel, 0, 200);
  if (gifLossy !== undefined) out.gifLossyLevel = Math.round(gifLossy);
  if (typeof input.gifFrameDrop === 'string' && VALID_GIF_FRAME_DROP.has(input.gifFrameDrop)) {
    out.gifFrameDrop = input.gifFrameDrop as PresetSettings['gifFrameDrop'];
  }
  if (typeof input.gifTransparencyOpt === 'boolean') out.gifTransparencyOpt = input.gifTransparencyOpt;
  const gifCrossfade = clampFinite(input.gifCrossfadeFrames, 0, 8);
  if (gifCrossfade !== undefined) out.gifCrossfadeFrames = Math.round(gifCrossfade);

  if (typeof input.audioBitrate === 'string' && VALID_AUDIO_BITRATE.has(input.audioBitrate)) {
    out.audioBitrate = input.audioBitrate as PresetSettings['audioBitrate'];
  }
  if (input.audioChannels === 'stereo' || input.audioChannels === 'mono') {
    out.audioChannels = input.audioChannels;
  }
  const maxMb = clampFinite(input.targetMaxSizeMb, 0.05, 2000);
  if (maxMb !== undefined) out.targetMaxSizeMb = Number(maxMb.toFixed(2));

  if (typeof input.rotation === 'number' && VALID_ROTATIONS.has(input.rotation)) {
    out.rotation = input.rotation as PresetSettings['rotation'];
  }
  const customAngle = clampFinite(input.customAngle, -180, 180);
  if (customAngle !== undefined) out.customAngle = Number(customAngle.toFixed(2));
  if (typeof input.rotateFillColor === 'string') {
    out.rotateFillColor = sanitizeHexColor(input.rotateFillColor, 'transparent', true);
  }
  if (typeof input.flipH === 'boolean') out.flipH = input.flipH;
  if (typeof input.flipV === 'boolean') out.flipV = input.flipV;
  if (typeof input.autoCropMargins === 'boolean') out.autoCropMargins = input.autoCropMargins;
  const autoTol = clampFinite(input.autoCropTolerance, 0, 60);
  if (autoTol !== undefined) out.autoCropTolerance = Math.round(autoTol);
  if (typeof input.reversePlayback === 'boolean') out.reversePlayback = input.reversePlayback;
  if (typeof input.normalizeAudio === 'boolean') out.normalizeAudio = input.normalizeAudio;
  if (typeof input.compressionGoal === 'string' && VALID_COMPRESSION_GOALS.has(input.compressionGoal)) {
    out.compressionGoal = input.compressionGoal as PresetSettings['compressionGoal'];
  }

  if (input.cropRect && typeof input.cropRect === 'object') {
    const cr = input.cropRect as Record<string, unknown>;
    const x = clampFinite(cr.x, 0, 0.98);
    const y = clampFinite(cr.y, 0, 0.98);
    const w = clampFinite(cr.w, 0.02, 1);
    const h = clampFinite(cr.h, 0.02, 1);
    if (x !== undefined && y !== undefined && w !== undefined && h !== undefined) {
      out.cropRect = { x, y, w, h };
    }
  }

  if (input.adjustments && typeof input.adjustments === 'object') {
    const adj = input.adjustments as Record<string, unknown>;
    out.adjustments = {
      exposure: clampFinite(adj.exposure, -100, 100) ?? 0,
      contrast: clampFinite(adj.contrast, -100, 100) ?? 0,
      saturation: clampFinite(adj.saturation, -100, 100) ?? 0,
      temperature: clampFinite(adj.temperature, -100, 100) ?? 0,
      sharpen: clampFinite(adj.sharpen, 0, 100) ?? 0,
      blur: clampFinite(adj.blur, 0, 20) ?? 0,
    };
  }

  if (input.effects && typeof input.effects === 'object') {
    const fx = input.effects as Record<string, unknown>;
    const rawBg = fx.bgRemoval && typeof fx.bgRemoval === 'object' ? (fx.bgRemoval as Record<string, unknown>) : {};
    const rawCensor = Array.isArray(fx.censorRegions) ? fx.censorRegions : [];
    out.effects = {
      colorMode:
        typeof fx.colorMode === 'string' && VALID_COLOR_MODES.has(fx.colorMode)
          ? (fx.colorMode as NonNullable<PresetSettings['effects']>['colorMode'])
          : DEFAULT_MEDIA_EFFECTS.colorMode,
      hueRotate: clampFinite(fx.hueRotate, -180, 180) ?? 0,
      stylePreset:
        typeof fx.stylePreset === 'string' && VALID_STYLE_PRESETS.has(fx.stylePreset)
          ? (fx.stylePreset as NonNullable<PresetSettings['effects']>['stylePreset'])
          : DEFAULT_MEDIA_EFFECTS.stylePreset,
      posterizeLevels: Math.round(clampFinite(fx.posterizeLevels, 2, 16) ?? DEFAULT_MEDIA_EFFECTS.posterizeLevels),
      pixelArtSize: Math.round(clampFinite(fx.pixelArtSize, 0, 32) ?? 0),
      halftoneSize: Math.round(clampFinite(fx.halftoneSize, 0, 16) ?? 0),
      noiseAmount: Math.round(clampFinite(fx.noiseAmount, 0, 100) ?? 0),
      distortion:
        typeof fx.distortion === 'string' && VALID_DISTORTION_MODES.has(fx.distortion)
          ? (fx.distortion as NonNullable<PresetSettings['effects']>['distortion'])
          : 'none',
      distortionStrength: Math.round(clampFinite(fx.distortionStrength, 0, 100) ?? 45),
      borderRadiusPx: Math.round(clampFinite(fx.borderRadiusPx, 0, 250) ?? 0),
      borderWidthPx: Math.round(clampFinite(fx.borderWidthPx, 0, 80) ?? 0),
      borderColor: sanitizeHexColor(fx.borderColor, DEFAULT_MEDIA_EFFECTS.borderColor, false),
      reflectionEnabled: Boolean(fx.reflectionEnabled),
      bgRemoval: {
        enabled: Boolean(rawBg.enabled),
        mode: rawBg.mode === 'chroma' ? 'chroma' : 'smart',
        targetColor: sanitizeHexColor(rawBg.targetColor, '#FFFFFF', false),
        tolerance: Math.round(clampFinite(rawBg.tolerance, 0, 100) ?? 36),
        feather: Math.round(clampFinite(rawBg.feather, 0, 30) ?? 4),
        edgeProtect: Math.round(clampFinite(rawBg.edgeProtect, 0, 100) ?? 55),
      },
      censorRegions: rawCensor
        .slice(0, 20)
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r, idx) => ({
          id: typeof r.id === 'string' ? r.id.slice(0, 48) : `censor-${idx}`,
          x: clampFinite(r.x, 0, 1) ?? 0.25,
          y: clampFinite(r.y, 0, 1) ?? 0.25,
          w: clampFinite(r.w, 0.02, 1) ?? 0.25,
          h: clampFinite(r.h, 0.02, 1) ?? 0.25,
          mode: r.mode === 'pixelate' ? 'pixelate' : 'blur',
          strength: Math.round(clampFinite(r.strength, 4, 40) ?? 16),
        })),
    };
  }

  if (input.watermark && typeof input.watermark === 'object') {
    const wm = input.watermark as Record<string, unknown>;
    const validPositions = new Set(['bottom-right', 'bottom-left', 'top-right', 'top-left', 'center']);
    const color =
      typeof wm.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(wm.color) ? wm.color : undefined;
    out.watermark = {
      enabled: Boolean(wm.enabled),
      mode:
        typeof wm.mode === 'string' && VALID_WATERMARK_MODES.has(wm.mode)
          ? (wm.mode as NonNullable<PresetSettings['watermark']>['mode'])
          : undefined,
      text: typeof wm.text === 'string' ? wm.text.slice(0, 120) : '',
      position:
        typeof wm.position === 'string' && validPositions.has(wm.position)
          ? (wm.position as NonNullable<PresetSettings['watermark']>['position'])
          : 'bottom-right',
      customX: clampFinite(wm.customX, 0.05, 0.95),
      customY: clampFinite(wm.customY, 0.05, 0.95),
      opacity: Number((clampFinite(wm.opacity, 0.1, 1) ?? 0.7).toFixed(2)),
      color,
      logoDataUrl: sanitizeLocalImageDataUrl(wm.logoDataUrl),
      scale: clampFinite(wm.scale, 0.4, 2.5),
      angle: clampFinite(wm.angle, -60, 60),
    };
  }

  const speed = clampFinite(input.playbackSpeed, 0.25, 4);
  if (speed !== undefined) out.playbackSpeed = Number(speed.toFixed(2));
  const vol = clampFinite(input.volumePercent, 0, 200);
  if (vol !== undefined) out.volumePercent = Math.round(vol);
  const fadeIn = clampFinite(input.audioFadeInSec, 0, 15);
  if (fadeIn !== undefined) out.audioFadeInSec = Number(fadeIn.toFixed(2));
  const fadeOut = clampFinite(input.audioFadeOutSec, 0, 15);
  if (fadeOut !== undefined) out.audioFadeOutSec = Number(fadeOut.toFixed(2));
  if (typeof input.removeSilence === 'boolean') out.removeSilence = input.removeSilence;
  if (typeof input.noiseReduce === 'boolean') out.noiseReduce = input.noiseReduce;
  if (typeof input.dynamicCompress === 'boolean') out.dynamicCompress = input.dynamicCompress;
  if (typeof input.audioSampleRate === 'string' && VALID_SAMPLE_RATES.has(input.audioSampleRate)) {
    out.audioSampleRate = input.audioSampleRate as PresetSettings['audioSampleRate'];
  }
  if (typeof input.eqPreset === 'string' && VALID_EQ_PRESETS.has(input.eqPreset)) {
    out.eqPreset = input.eqPreset as PresetSettings['eqPreset'];
  }
  if (typeof input.audioMetaTitle === 'string') out.audioMetaTitle = input.audioMetaTitle.slice(0, 160);
  if (typeof input.audioMetaArtist === 'string') out.audioMetaArtist = input.audioMetaArtist.slice(0, 160);
  if (typeof input.audioMetaAlbum === 'string') out.audioMetaAlbum = input.audioMetaAlbum.slice(0, 160);
  if (typeof input.burnSubtitles === 'boolean') out.burnSubtitles = input.burnSubtitles;
  if (typeof input.preferredEngine === 'string' && VALID_ENGINES.has(input.preferredEngine)) {
    out.preferredEngine = input.preferredEngine as PresetSettings['preferredEngine'];
  }
  if (typeof input.videoDeinterlace === 'boolean') out.videoDeinterlace = input.videoDeinterlace;
  if (typeof input.videoStabilize === 'boolean') out.videoStabilize = input.videoStabilize;

  return out;
}

export function resolutionToResizeKey(res?: string): PresetSettings['imageResize'] {
  if (!res) return 'original';
  const clean = res.trim().toLowerCase();
  if (clean.includes('4k') || clean.includes('2160')) return '4K';
  if (clean.includes('2k') || clean.includes('1440')) return '2K';
  if (clean.includes('1080')) return '1080p';
  if (clean.includes('720')) return '720p';
  return 'original';
}

export function resizeKeyToResolution(key?: string): TargetResolution {
  if (!key) return 'Original';
  const clean = key.trim().toLowerCase();
  if (clean === '4k' || clean.includes('2160')) return '4K (2160p)';
  if (clean === '2k' || clean.includes('1440')) return '2K (1440p)';
  if (clean === '1080p' || clean.includes('1080')) return '1080p';
  if (clean === '720p' || clean.includes('720')) return '720p';
  return 'Original';
}

export function getStoredGlobalPreset(): GlobalPreset {
  if (typeof window === 'undefined') return { ...DEFAULT_PRESET };
  try {
    const raw =
      localStorage.getItem(GLOBAL_PRESET_STORAGE_KEY) ||
      localStorage.getItem(FALLBACK_PRESET_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRESET };
    const parsed = JSON.parse(raw);
    const quality =
      typeof parsed.imageQuality === 'number'
        ? Math.min(100, Math.max(10, Math.round(parsed.imageQuality)))
        : DEFAULT_PRESET.imageQuality;
    return {
      imageQuality: quality,
      targetResolution: resizeKeyToResolution(parsed.targetResolution || parsed.imageResize),
      stripExif:
        typeof parsed.stripExif === 'boolean'
          ? parsed.stripExif
          : typeof parsed.stripMetadata === 'boolean'
          ? parsed.stripMetadata
          : DEFAULT_PRESET.stripExif,
      videoBitrate: parsed.videoBitrate || DEFAULT_PRESET.videoBitrate,
      audioBitrate: parsed.audioBitrate || DEFAULT_PRESET.audioBitrate,
    };
  } catch (err) {
    console.warn('Failed to parse global preset from localStorage:', err);
    return { ...DEFAULT_PRESET };
  }
}

export function saveGlobalPreset(preset: GlobalPreset): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(GLOBAL_PRESET_STORAGE_KEY, JSON.stringify(preset));
    window.dispatchEvent(new CustomEvent('stator_preset_changed', { detail: preset }));
    window.dispatchEvent(new CustomEvent('omniconvert_preset_changed', { detail: preset }));
  } catch (err) {
    console.warn('Failed to save global preset to localStorage:', err);
  }
}

export function globalPresetToSettings(preset: GlobalPreset): PresetSettings {
  const resize = resolutionToResizeKey(preset.targetResolution);
  return {
    ...DEFAULT_PRESET_SETTINGS,
    imageQuality: preset.imageQuality,
    imageResize: resize,
    videoResolution: resize === 'custom' ? 'original' : (resize as any),
    stripMetadata: preset.stripExif,
    videoBitrate: (preset.videoBitrate as any) || DEFAULT_PRESET_SETTINGS.videoBitrate,
    audioBitrate: (preset.audioBitrate as any) || DEFAULT_PRESET_SETTINGS.audioBitrate,
  };
}

export function settingsToGlobalPreset(settings: PresetSettings): GlobalPreset {
  return {
    imageQuality: settings.imageQuality,
    targetResolution: resizeKeyToResolution(settings.imageResize || settings.videoResolution),
    stripExif: Boolean(settings.stripMetadata),
    videoBitrate: settings.videoBitrate,
    audioBitrate: settings.audioBitrate,
  };
}

export interface BrandKit {
  brandName: string;
  accentColor: string;
  defaultAspect: 'original' | '9:16' | '1:1' | '4:5' | '16:9';
  defaultTargetFormat: string;
}

export const DEFAULT_BRAND_KIT: BrandKit = {
  brandName: 'Creator Studio',
  accentColor: '#18181B',
  defaultAspect: '9:16',
  defaultTargetFormat: 'MP4',
};

const BRAND_KIT_STORAGE_KEY = 'stator_brand_kit';

export function getStoredBrandKit(): BrandKit {
  if (typeof window === 'undefined') return { ...DEFAULT_BRAND_KIT };
  try {
    const raw = localStorage.getItem(BRAND_KIT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BRAND_KIT };
    const parsed = JSON.parse(raw);
    return {
      brandName:
        typeof parsed.brandName === 'string' && parsed.brandName
          ? parsed.brandName.slice(0, 80)
          : DEFAULT_BRAND_KIT.brandName,
      accentColor:
        typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(parsed.accentColor)
          ? parsed.accentColor
          : DEFAULT_BRAND_KIT.accentColor,
      defaultAspect: VALID_ASPECT_CROP.has(parsed.defaultAspect)
        ? parsed.defaultAspect
        : DEFAULT_BRAND_KIT.defaultAspect,
      defaultTargetFormat:
        typeof parsed.defaultTargetFormat === 'string'
          ? parsed.defaultTargetFormat
          : DEFAULT_BRAND_KIT.defaultTargetFormat,
    };
  } catch {
    return { ...DEFAULT_BRAND_KIT };
  }
}

export function saveBrandKit(kit: BrandKit): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(BRAND_KIT_STORAGE_KEY, JSON.stringify(kit));
  } catch (err) {
    console.warn('Failed to save Brand Kit:', err);
  }
}

export interface SharedPresetRecipe {
  name?: string;
  targetFormat?: string;
  settings: Partial<PresetSettings>;
}

export function encodePresetRecipeUrl(recipe: SharedPresetRecipe): string {
  const safeRecipe: SharedPresetRecipe = {
    name: recipe.name ? String(recipe.name).slice(0, 64) : undefined,
    targetFormat: recipe.targetFormat ? String(recipe.targetFormat).slice(0, 12) : undefined,
    settings: sanitizePresetSettings(recipe.settings),
  };
  const payload = JSON.stringify(safeRecipe);
  const encoded = btoa(unescape(encodeURIComponent(payload)));
  const base =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://github.com/AYYU945/Stator/';
  return `${base}#preset=${encoded}`;
}

export function decodePresetRecipeFromHash(hash: string): SharedPresetRecipe | null {
  if (!hash || !hash.includes('preset=')) return null;
  try {
    const raw = hash.split('preset=')[1]?.split('&')[0];
    if (!raw || raw.length > 4096) return null;
    const json = decodeURIComponent(escape(atob(raw)));
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || !parsed.settings) return null;
    const sanitized = sanitizePresetSettings(parsed.settings);
    return {
      name: typeof parsed.name === 'string' ? parsed.name.slice(0, 64) : undefined,
      targetFormat:
        typeof parsed.targetFormat === 'string' ? parsed.targetFormat.slice(0, 12) : undefined,
      settings: sanitized,
    };
  } catch {
    return null;
  }
}
