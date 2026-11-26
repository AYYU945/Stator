import { SmartPipelineRecipe } from '../types/pipeline.ts';
import { DEFAULT_PRESET_SETTINGS, FileTypeCategory, PresetSettings } from '../types/queue.ts';

const PIPELINES_STORAGE_KEY = 'stator_smart_pipelines_v3';

export const BUILT_IN_PIPELINES: SmartPipelineRecipe[] = [
  {
    id: 'pipe-video-social-vertical',
    name: 'Vertical Social Master (9:16)',
    category: 'video',
    targetFormat: 'MP4',
    description: 'Center-crop 9:16, cap 1080p @ 60fps, normalize audio to -16 LUFS, strip metadata.',
    createdAt: 1700000000000,
    isBuiltIn: true,
    steps: [
      {
        id: 's1',
        kind: 'crop-rotate',
        label: 'Crop 9:16 Vertical',
        enabled: true,
        summary: 'aspectCrop = 9:16',
        patch: { aspectCrop: '9:16' },
      },
      {
        id: 's2',
        kind: 'resize',
        label: 'Scale to 1080p @ 60fps',
        enabled: true,
        summary: '1080p · 60fps',
        patch: { videoResolution: '1080p', fpsLimiter: '60' },
      },
      {
        id: 's3',
        kind: 'normalize-lufs',
        label: 'Broadcast Loudness (-16 LUFS)',
        enabled: true,
        summary: 'EBU R128',
        patch: { normalizeAudio: true },
      },
      {
        id: 's4',
        kind: 'compress-encode',
        label: 'High Quality H.264 + Strip Metadata',
        enabled: true,
        summary: 'CRF 18 · clean tags',
        patch: { videoBitrate: 'high', stripMetadata: true },
      },
    ],
  },
  {
    id: 'pipe-image-web-opt',
    name: 'Web Delivery Image Pipeline',
    category: 'image',
    targetFormat: 'WEBP',
    description: 'Scale down to 2K max, subtle contrast & sharpen polish, strip EXIF, encode WebP 84%.',
    createdAt: 1700000001000,
    isBuiltIn: true,
    steps: [
      {
        id: 'i1',
        kind: 'resize',
        label: 'Constrain 2K Max',
        enabled: true,
        summary: 'imageResize = 2K',
        patch: { imageResize: '2K' },
      },
      {
        id: 'i2',
        kind: 'tone-adjust',
        label: 'Crisp Web Polish',
        enabled: true,
        summary: '+6 contrast · +18 sharpen',
        patch: {
          adjustments: {
            exposure: 0,
            contrast: 6,
            saturation: 4,
            temperature: 0,
            sharpen: 18,
            blur: 0,
          },
        },
      },
      {
        id: 'i3',
        kind: 'compress-encode',
        label: 'WebP 84% · Strip EXIF',
        enabled: true,
        summary: '84% · strip EXIF',
        patch: { imageQuality: 84, stripMetadata: true, preserveTransparency: true },
      },
    ],
  },
  {
    id: 'pipe-audio-podcast',
    name: 'Podcast & Voice Mastering',
    category: 'audio',
    targetFormat: 'MP3',
    description: 'High-pass rumble filter, dynamic compression, -16 LUFS leveling, 192 kbps MP3.',
    createdAt: 1700000002000,
    isBuiltIn: true,
    steps: [
      {
        id: 'a1',
        kind: 'audio-cleanup',
        label: 'Voice Rumble Filter & Dynamics',
        enabled: true,
        summary: '85Hz high-pass · compressor',
        patch: { noiseReduce: true, dynamicCompress: true, eqPreset: 'voice' },
      },
      {
        id: 'a2',
        kind: 'normalize-lufs',
        label: 'Normalize -16 LUFS',
        enabled: true,
        summary: 'Broadcast standard',
        patch: { normalizeAudio: true },
      },
      {
        id: 'a3',
        kind: 'compress-encode',
        label: '192 kbps Stereo MP3',
        enabled: true,
        summary: '192k · 48kHz',
        patch: { audioBitrate: '192k', audioSampleRate: '48000', audioChannels: 'stereo' },
      },
    ],
  },
];

export function loadSmartPipelines(): SmartPipelineRecipe[] {
  if (typeof window === 'undefined') return [...BUILT_IN_PIPELINES];
  try {
    const raw = localStorage.getItem(PIPELINES_STORAGE_KEY);
    if (!raw) return [...BUILT_IN_PIPELINES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [...BUILT_IN_PIPELINES];
    return parsed;
  } catch {
    return [...BUILT_IN_PIPELINES];
  }
}

export function saveSmartPipelines(recipes: SmartPipelineRecipe[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PIPELINES_STORAGE_KEY, JSON.stringify(recipes));
  } catch {}
}

/**
 * Compiles all enabled pipeline steps into a single-pass PresetSettings object
 * so compatible operations execute in one encoding pass (avoiding repeated lossy passes).
 */
export function compilePipelineToPreset(
  recipe: SmartPipelineRecipe,
  base: PresetSettings = DEFAULT_PRESET_SETTINGS
): PresetSettings {
  let merged: PresetSettings = { ...base };
  for (const step of recipe.steps) {
    if (!step.enabled) continue;
    merged = {
      ...merged,
      ...step.patch,
      adjustments: step.patch.adjustments
        ? {
            ...(merged.adjustments || {
              exposure: 0,
              contrast: 0,
              saturation: 0,
              temperature: 0,
              sharpen: 0,
              blur: 0,
            }),
            ...step.patch.adjustments,
          }
        : merged.adjustments,
    };
  }
  return merged;
}

export function isPipelineCompatibleWithCategory(
  recipe: SmartPipelineRecipe,
  category: FileTypeCategory
): boolean {
  if (recipe.category === 'batch') return true;
  return recipe.category === category;
}

export interface PipelineStepTemplate {
  kind: import('../types/pipeline.ts').PipelineStepKind;
  label: string;
  defaultSummary: string;
  defaultPatch: Partial<PresetSettings>;
}

export const PIPELINE_STEP_CATALOG: PipelineStepTemplate[] = [
  {
    kind: 'resize',
    label: 'Scale / Resolution Cap',
    defaultSummary: '1080p HD · Original FPS',
    defaultPatch: { imageResize: '1080p', videoResolution: '1080p', fpsLimiter: 'original' },
  },
  {
    kind: 'crop-rotate',
    label: 'Aspect Crop & Orientation',
    defaultSummary: '16:9 · 0°',
    defaultPatch: { aspectCrop: '16:9', rotation: 0, flipH: false },
  },
  {
    kind: 'tone-adjust',
    label: 'Tone & Sharpness Grade',
    defaultSummary: '+6 contrast · +15 sharpen',
    defaultPatch: {
      adjustments: {
        exposure: 0,
        contrast: 6,
        saturation: 4,
        temperature: 0,
        sharpen: 15,
        blur: 0,
      },
    },
  },
  {
    kind: 'watermark',
    label: 'Watermark Overlay',
    defaultSummary: 'Text · bottom-right · 70%',
    defaultPatch: {
      watermark: {
        enabled: true,
        mode: 'text',
        text: '© Stator Studio',
        position: 'bottom-right',
        opacity: 0.7,
        scale: 1,
        angle: -30,
        color: '#FFFFFF',
      },
    },
  },
  {
    kind: 'trim',
    label: 'Trim Window (In / Out)',
    defaultSummary: '0s → 10s',
    defaultPatch: { trimStart: 0, trimEnd: 10 },
  },
  {
    kind: 'speed',
    label: 'Playback Speed',
    defaultSummary: '1.25× speed',
    defaultPatch: { playbackSpeed: 1.25 },
  },
  {
    kind: 'audio-cleanup',
    label: 'Audio Cleanup & EQ',
    defaultSummary: 'High-pass · Compressor · Voice EQ',
    defaultPatch: { noiseReduce: true, dynamicCompress: true, eqPreset: 'voice', removeSilence: false },
  },
  {
    kind: 'normalize-lufs',
    label: 'Broadcast Loudness (-16 LUFS)',
    defaultSummary: 'EBU R128 -16 LUFS',
    defaultPatch: { normalizeAudio: true },
  },
  {
    kind: 'audio-fade',
    label: 'Audio Fade In / Out',
    defaultSummary: 'Fade In 1s · Fade Out 1.5s',
    defaultPatch: { audioFadeInSec: 1, audioFadeOutSec: 1.5 },
  },
  {
    kind: 'compress-encode',
    label: 'Compression & Metadata Policy',
    defaultSummary: 'Quality 84% · CRF Balanced · Strip EXIF',
    defaultPatch: {
      imageQuality: 84,
      videoBitrate: 'balanced',
      audioBitrate: '192k',
      stripMetadata: true,
    },
  },
];

export function summarizePipelineStepPatch(
  kind: import('../types/pipeline.ts').PipelineStepKind,
  patch: Partial<PresetSettings>
): string {
  switch (kind) {
    case 'resize': {
      const res = patch.imageResize || patch.videoResolution || 'original';
      const fps = patch.fpsLimiter && patch.fpsLimiter !== 'original' ? ` · ${patch.fpsLimiter}fps` : '';
      return `${res}${fps}`;
    }
    case 'crop-rotate': {
      const parts = [
        patch.aspectCrop && patch.aspectCrop !== 'original' ? patch.aspectCrop : 'Original aspect',
        patch.rotation ? `${patch.rotation}°` : null,
        patch.flipH ? 'Flip H' : null,
      ].filter(Boolean);
      return parts.join(' · ');
    }
    case 'tone-adjust': {
      const a = patch.adjustments;
      if (!a) return 'Neutral tone';
      const parts = [
        a.exposure ? `Exp ${a.exposure > 0 ? '+' : ''}${a.exposure}` : null,
        a.contrast ? `Con ${a.contrast > 0 ? '+' : ''}${a.contrast}` : null,
        a.saturation ? `Sat ${a.saturation > 0 ? '+' : ''}${a.saturation}` : null,
        a.sharpen ? `Sharp +${a.sharpen}` : null,
      ].filter(Boolean);
      return parts.length > 0 ? parts.join(' · ') : 'Neutral tone';
    }
    case 'watermark': {
      const w = patch.watermark;
      if (!w) return 'Watermark disabled';
      const mode = (w.mode || 'text').toUpperCase();
      return `${mode} · ${w.text || 'Logo'} · ${Math.round((w.opacity ?? 0.7) * 100)}%`;
    }
    case 'trim':
      return `${patch.trimStart ?? 0}s → ${patch.trimEnd ?? 'End'}s`;
    case 'speed':
      return `${(patch.playbackSpeed ?? 1).toFixed(2)}× playback`;
    case 'audio-cleanup': {
      const parts = [
        patch.noiseReduce ? 'High-pass' : null,
        patch.dynamicCompress ? 'Compressor' : null,
        patch.removeSilence ? 'Strip silence' : null,
        patch.eqPreset && patch.eqPreset !== 'flat' ? `EQ: ${patch.eqPreset}` : null,
      ].filter(Boolean);
      return parts.length > 0 ? parts.join(' · ') : 'Clean passthrough';
    }
    case 'normalize-lufs':
      return patch.normalizeAudio ? 'EBU R128 -16 LUFS' : 'Loudness bypass';
    case 'audio-fade':
      return `In ${patch.audioFadeInSec ?? 0}s · Out ${patch.audioFadeOutSec ?? 0}s`;
    case 'compress-encode': {
      const parts = [
        typeof patch.imageQuality === 'number' ? `Img ${patch.imageQuality}%` : null,
        patch.videoBitrate ? `Vid ${patch.videoBitrate}` : null,
        patch.audioBitrate ? `Aud ${patch.audioBitrate}` : null,
        patch.stripMetadata ? 'Strip EXIF' : null,
      ].filter(Boolean);
      return parts.join(' · ') || 'Standard encode';
    }
    default:
      return 'Configured';
  }
}

export function createPipelineStepFromKind(
  kind: import('../types/pipeline.ts').PipelineStepKind
): import('../types/pipeline.ts').PipelineStep {
  const tpl = PIPELINE_STEP_CATALOG.find((t) => t.kind === kind) || PIPELINE_STEP_CATALOG[0];
  return {
    id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: tpl.kind,
    label: tpl.label,
    enabled: true,
    summary: tpl.defaultSummary,
    patch: structuredClone(tpl.defaultPatch),
  };
}

