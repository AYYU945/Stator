export interface ExportSettings {
  encoder: string;
  targetExt: string;
  qualityCrf: number;
  scalePct: number;
  fps: number | null;
  stripAudio: boolean;
  stripMetadata: boolean;
  extractFrames: boolean;
  outputTemplate: string;
}

export interface DesktopPreset {
  id: string;
  name: string;
  tag?: string;
  description: string;
  builtIn: boolean;
  settings: Partial<ExportSettings>;
}

export const CUSTOM_PRESETS_STORAGE_KEY = 'stator-desktop-custom-presets-v1';
export const EXPORT_HISTORY_STORAGE_KEY = 'stator-desktop-export-history-v1';
export const RECENT_FOLDERS_STORAGE_KEY = 'stator-desktop-recent-folders-v1';
export const LAST_PRESET_STORAGE_KEY = 'stator-desktop-last-preset-v1';
export const OUTPUT_TEMPLATE_STORAGE_KEY = 'stator-desktop-output-template-v1';
export const ADVANCED_OPEN_STORAGE_KEY = 'stator-desktop-advanced-open-v1';

const VIDEO_EXTS = new Set(['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']);

export function getBuiltInPresets(recommendedEncoder = 'libx264'): DesktopPreset[] {
  return [
    {
      id: 'webp-ship',
      name: 'WebP Ship',
      tag: 'WEBP',
      description: 'Small web asset, preserves transparency',
      builtIn: true,
      settings: {
        targetExt: 'webp',
        qualityCrf: 22,
        scalePct: 100,
        fps: null,
        stripAudio: false,
        stripMetadata: true,
        extractFrames: false,
        outputTemplate: '{dir}/out/{name}.{ext}',
      },
    },
    {
      id: 'avif-tight',
      name: 'AVIF Tight',
      tag: 'AVIF',
      description: 'Smallest modern photo archive',
      builtIn: true,
      settings: {
        targetExt: 'avif',
        qualityCrf: 30,
        scalePct: 100,
        fps: null,
        stripAudio: false,
        stripMetadata: true,
        extractFrames: false,
        outputTemplate: '{dir}/out/{name}.{ext}',
      },
    },
    {
      id: 'social-h264',
      name: 'Social H.264 HW',
      tag: recommendedEncoder === 'libx264' ? 'X264' : 'GPU',
      description: 'Fast GPU video for Discord & social',
      builtIn: true,
      settings: {
        encoder: recommendedEncoder,
        targetExt: 'mp4',
        qualityCrf: 22,
        scalePct: 100,
        fps: 30,
        stripAudio: false,
        stripMetadata: true,
        extractFrames: false,
        outputTemplate: '{dir}/out/{name}.{ext}',
      },
    },
    {
      id: 'lossless-clean',
      name: 'Lossless Clean Metadata',
      tag: 'PNG',
      description: 'Strip EXIF/GPS without re-encoding',
      builtIn: true,
      settings: {
        targetExt: 'png',
        qualityCrf: 18,
        scalePct: 100,
        fps: null,
        stripAudio: false,
        stripMetadata: true,
        extractFrames: false,
        outputTemplate: '{dir}/clean/{name}.{ext}',
      },
    },
    {
      id: 'extract-frames',
      name: 'Extract Frames',
      tag: 'FRAMES',
      description: 'Save 1 PNG frame every second',
      builtIn: true,
      settings: {
        targetExt: 'png',
        qualityCrf: 18,
        scalePct: 100,
        fps: 1,
        stripAudio: true,
        stripMetadata: true,
        extractFrames: true,
        outputTemplate: '{dir}/frames/{name}_%04d.{ext}',
      },
    },
    {
      id: 'quick-loop-mp4',
      name: 'Quick GIF/MP4',
      tag: 'LOOP',
      description: 'Silent 24fps loop at 75% scale',
      builtIn: true,
      settings: {
        encoder: recommendedEncoder,
        targetExt: 'mp4',
        qualityCrf: 26,
        scalePct: 75,
        fps: 24,
        stripAudio: true,
        stripMetadata: true,
        extractFrames: false,
        outputTemplate: '{dir}/out/{name}_loop.{ext}',
      },
    },
  ];
}

export function buildFfmpegArgs(settings: ExportSettings): string[] {
  const args: string[] = [];
  const ext = settings.targetExt.replace(/^\./, '').toLowerCase();
  const isVideo = VIDEO_EXTS.has(ext) && !settings.extractFrames;
  const scaleFactor = (Math.max(25, Math.min(100, settings.scalePct)) / 100).toFixed(2);

  if (settings.stripMetadata) {
    args.push('-map_metadata', '-1');
  }

  if (settings.extractFrames) {
    const filters: string[] = [`fps=${settings.fps && settings.fps > 0 ? settings.fps : 1}`];
    if (settings.scalePct !== 100) {
      filters.push(`scale=iw*${scaleFactor}:-1`);
    }
    args.push('-vf', filters.join(','), '-an');
    return args;
  }

  if (isVideo) {
    args.push('-c:v', settings.encoder);
    if (settings.encoder === 'h264_nvenc') {
      args.push('-cq', String(settings.qualityCrf));
    } else if (settings.encoder === 'h264_qsv') {
      args.push('-global_quality', String(settings.qualityCrf));
    } else if (settings.encoder === 'h264_amf') {
      args.push('-qp_i', String(settings.qualityCrf), '-qp_p', String(settings.qualityCrf));
    } else if (settings.encoder === 'h264_videotoolbox') {
      // VideoToolbox q:v runs 1..100 where higher is better quality.
      const vtQuality = Math.max(1, Math.min(100, Math.round(100 - settings.qualityCrf * 1.8)));
      args.push('-q:v', String(vtQuality));
    } else {
      args.push('-crf', String(settings.qualityCrf));
    }
    if (settings.scalePct !== 100) {
      args.push('-vf', `scale=iw*${scaleFactor}:-2`);
    }
    if (settings.fps && settings.fps > 0) {
      args.push('-r', String(settings.fps));
    }
    args.push(settings.stripAudio ? '-an' : '-c:a', ...(settings.stripAudio ? [] : ['copy']));
    return args;
  }

  if (settings.scalePct !== 100) {
    args.push('-vf', `scale=iw*${scaleFactor}:-1`);
  }
  if (ext === 'webp') {
    const q = Math.max(10, Math.min(100, Math.round(110 - settings.qualityCrf * 1.6)));
    args.push('-quality', String(q));
  } else if (ext === 'avif') {
    args.push('-c:v', 'libaom-av1', '-crf', String(settings.qualityCrf), '-still-picture', '1');
  } else if (ext === 'jpg' || ext === 'jpeg') {
    const qv = Math.max(2, Math.min(31, Math.round((settings.qualityCrf - 8) * 0.85 + 2)));
    args.push('-q:v', String(qv));
  }
  if (settings.stripAudio) {
    args.push('-an');
  }
  return args;
}

export function buildFfmpegCliPreview(
  inputPath: string | null,
  outputPath: string,
  args: string[]
): string {
  const quote = (p: string) => (/\s/.test(p) ? `"${p}"` : p);
  const src = inputPath ? quote(inputPath) : '"<input>"';
  const dst = quote(outputPath || '<output>');
  const body = args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');
  return `ffmpeg -y -hide_banner -i ${src}${body ? ` ${body}` : ''} ${dst}`;
}

export function parseCustomPresets(raw: string | null): DesktopPreset[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is DesktopPreset =>
        p &&
        typeof p === 'object' &&
        typeof p.id === 'string' &&
        typeof p.name === 'string' &&
        p.settings &&
        typeof p.settings === 'object'
    ).map((p) => ({
      ...p,
      builtIn: false,
      description: typeof p.description === 'string' ? p.description : 'Custom preset',
    }));
  } catch {
    return [];
  }
}

export function serializeCustomPresets(presets: DesktopPreset[]): string {
  return JSON.stringify(presets.filter((p) => !p.builtIn));
}

export function reorderItems<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const next = list.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function computeByteDelta(
  originalBytes: number,
  outputBytes: number
): { pctLabel: string; improved: boolean } | null {
  if (!Number.isFinite(originalBytes) || !Number.isFinite(outputBytes) || originalBytes <= 0 || outputBytes <= 0) {
    return null;
  }
  const pct = ((outputBytes - originalBytes) / originalBytes) * 100;
  const rounded = Math.round(pct);
  if (rounded === 0) return { pctLabel: '0%', improved: false };
  return {
    pctLabel: `${rounded > 0 ? '+' : ''}${rounded}%`,
    improved: rounded < 0,
  };
}

export function formatElapsedShort(elapsedMs: number): string {
  const secs = Math.max(0, Math.floor(elapsedMs / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  return `${mins}m ${secs % 60}s`;
}

export function getQualityLabel(crf: number): 'High' | 'Balanced' | 'Smaller' {
  if (crf <= 19) return 'High';
  if (crf <= 26) return 'Balanced';
  return 'Smaller';
}

function normalizePathKey(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase();
}

export interface SafeOutputResult {
  outputPath: string;
  collisionAvoided: boolean;
  reason: 'none' | 'matches-input' | 'exists';
}

/**
 * Resolves an output path that never silently overwrites the input file or known existing outputs.
 * When `allowOverwrite` is false (default), appends `_converted`, `_converted_2`, etc.
 */
export function resolveSafeOutputPath(
  baseOutputPath: string,
  inputPath: string | null,
  existingPaths: Iterable<string>,
  allowOverwrite = false
): SafeOutputResult {
  if (!baseOutputPath || baseOutputPath.includes('%0')) {
    return { outputPath: baseOutputPath, collisionAvoided: false, reason: 'none' };
  }
  const taken = new Set<string>();
  for (const p of existingPaths) {
    taken.add(normalizePathKey(p));
  }
  const inputKey = inputPath ? normalizePathKey(inputPath) : null;
  const baseKey = normalizePathKey(baseOutputPath);

  const matchesInput = inputKey !== null && baseKey === inputKey;
  const exists = taken.has(baseKey);

  if (allowOverwrite && !matchesInput) {
    return { outputPath: baseOutputPath, collisionAvoided: false, reason: 'none' };
  }
  if (!matchesInput && !exists) {
    return { outputPath: baseOutputPath, collisionAvoided: false, reason: 'none' };
  }

  const slash = Math.max(baseOutputPath.lastIndexOf('/'), baseOutputPath.lastIndexOf('\\'));
  const dir = slash >= 0 ? baseOutputPath.slice(0, slash + 1) : '';
  const file = slash >= 0 ? baseOutputPath.slice(slash + 1) : baseOutputPath;
  const dot = file.lastIndexOf('.');
  const stem = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : '';

  for (let i = 1; i <= 999; i++) {
    const suffix = i === 1 ? '_converted' : `_converted_${i}`;
    const candidate = `${dir}${stem}${suffix}${ext}`;
    const key = normalizePathKey(candidate);
    if (key !== inputKey && !taken.has(key)) {
      return {
        outputPath: candidate,
        collisionAvoided: true,
        reason: matchesInput ? 'matches-input' : 'exists',
      };
    }
  }

  return {
    outputPath: `${dir}${stem}_converted_${Date.now()}${ext}`,
    collisionAvoided: true,
    reason: matchesInput ? 'matches-input' : 'exists',
  };
}

export interface RemovedJobEntry<T> {
  item: T;
  index: number;
}

/** Restores removed queue entries back into their original positions without duplicating IDs. */
export function restoreRemovedItems<T>(
  current: T[],
  removed: RemovedJobEntry<T>[],
  getId: (item: T) => string
): T[] {
  if (removed.length === 0) return current;
  const next = current.slice();
  const existingIds = new Set(next.map(getId));
  const sorted = removed.slice().sort((a, b) => a.index - b.index);
  for (const entry of sorted) {
    const id = getId(entry.item);
    if (existingIds.has(id)) continue;
    const insertAt = Math.max(0, Math.min(entry.index, next.length));
    next.splice(insertAt, 0, entry.item);
    existingIds.add(id);
  }
  return next;
}
