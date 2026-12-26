export interface CropBoxPixels {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TrimSettings {
  enabled: boolean;
  startSec: number;
  endSec: number | null;
  streamCopy: boolean;
}

export type CropPresetId = 'free' | '16:9' | '9:16' | '1:1' | '4:5';

export interface CropSettings {
  enabled: boolean;
  preset: CropPresetId;
  /** Normalized [0..1] crop frame relative to source dimensions. */
  x: number;
  y: number;
  w: number;
  h: number;
}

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
  qualityMode?: 'crf' | 'target-size';
  targetSizeMb?: number;
  twoPass?: boolean;
  /** Effective duration in seconds (probed from ffprobe or video element) for target bitrate calc. */
  sourceDurationSec?: number | null;
  /** Source pixel dimensions for computing exact crop=w:h:x:y filter args. */
  sourceWidth?: number | null;
  sourceHeight?: number | null;
  trim?: TrimSettings;
  crop?: CropSettings;
}

export interface TargetBitrateResult {
  totalBitrateKbps: number;
  audioBitrateKbps: number;
  videoBitrateKbps: number;
  overheadMarginPct: number;
  clampedToFloor: boolean;
}

export const HARDWARE_ENCODER_SET = new Set([
  'h264_nvenc',
  'h264_qsv',
  'h264_amf',
  'h264_videotoolbox',
  'hevc_nvenc',
  'hevc_qsv',
  'hevc_amf',
  'hevc_videotoolbox',
]);

export function isHardwareEncoder(encoder: string): boolean {
  return HARDWARE_ENCODER_SET.has(encoder.trim().toLowerCase());
}

/**
 * Calculates target video bitrate (kbps) from a MB budget, duration, and audio bitrate,
 * subtracting audio + 5% container overhead and clamping to a safe floor.
 */
export function computeTargetVideoBitrateKbps(
  targetMb: number,
  durationSec: number,
  options?: { audioBitrateKbps?: number; stripAudio?: boolean; minFloorKbps?: number }
): TargetBitrateResult {
  const safeMb = Math.max(0.2, Number.isFinite(targetMb) ? targetMb : 10);
  const safeDur = Math.max(0.5, Number.isFinite(durationSec) ? durationSec : 1);
  const overheadMarginPct = 5;
  const usableBits = safeMb * 1024 * 1024 * 8 * (1 - overheadMarginPct / 100);
  const totalBitrateKbps = Math.max(1, Math.floor(usableBits / safeDur / 1000));
  const audioBitrateKbps = options?.stripAudio ? 0 : Math.max(0, options?.audioBitrateKbps ?? 128);
  const floor = options?.minFloorKbps ?? 120;
  const rawVideo = totalBitrateKbps - audioBitrateKbps;
  const clampedToFloor = rawVideo < floor;
  const videoBitrateKbps = Math.max(floor, rawVideo);
  return {
    totalBitrateKbps,
    audioBitrateKbps,
    videoBitrateKbps,
    overheadMarginPct,
    clampedToFloor,
  };
}

/** Computes even pixel crop rectangle from normalized [0..1] crop frame and source dimensions. */
export function resolveCropPixels(
  crop: CropSettings | undefined,
  sourceWidth?: number | null,
  sourceHeight?: number | null
): CropBoxPixels | null {
  if (!crop || !crop.enabled) return null;
  const sw = Math.max(2, Math.round(sourceWidth ?? 0));
  const sh = Math.max(2, Math.round(sourceHeight ?? 0));
  if (sw < 2 || sh < 2) return null;
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const nx = clamp01(crop.x);
  const ny = clamp01(crop.y);
  const nw = clamp01(crop.w);
  const nh = clamp01(crop.h);
  let width = Math.max(2, Math.floor((sw * nw) / 2) * 2);
  let height = Math.max(2, Math.floor((sh * nh) / 2) * 2);
  let x = Math.max(0, Math.floor((sw * nx) / 2) * 2);
  let y = Math.max(0, Math.floor((sh * ny) / 2) * 2);
  if (x + width > sw) width = Math.max(2, Math.floor((sw - x) / 2) * 2);
  if (y + height > sh) height = Math.max(2, Math.floor((sh - y) / 2) * 2);
  return { x, y, width, height };
}

export function formatTimecodeMs(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalMs = Math.round(safe * 1000);
  const hh = Math.floor(totalMs / 3600000);
  const mm = Math.floor((totalMs % 3600000) / 60000);
  const ss = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export interface AspectPresetDef {
  id: CropPresetId;
  label: string;
  ratio: number | null;
}

export const CROP_ASPECT_PRESETS: AspectPresetDef[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
];

export function computeAspectCropRect(
  preset: CropPresetId,
  sourceWidth: number,
  sourceHeight: number
): { x: number; y: number; w: number; h: number } {
  const def = CROP_ASPECT_PRESETS.find((p) => p.id === preset);
  if (!def || def.ratio === null || sourceWidth <= 0 || sourceHeight <= 0) {
    return { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };
  }
  const srcRatio = sourceWidth / sourceHeight;
  let w = 1;
  let h = 1;
  if (srcRatio > def.ratio) {
    w = def.ratio / srcRatio;
    h = 1;
  } else {
    w = 1;
    h = srcRatio / def.ratio;
  }
  return {
    x: Number(((1 - w) / 2).toFixed(4)),
    y: Number(((1 - h) / 2).toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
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
export const BATCH_WORKERS_STORAGE_KEY = 'stator-desktop-batch-workers-v1';
export const CUSTOM_MCP_CLIENTS_STORAGE_KEY = 'stator-desktop-custom-mcp-clients-v1';
export const AGENT_POLICY_STORAGE_KEY = 'stator-desktop-agent-policy-v1';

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

  const trim = settings.trim;
  const hasTrim = Boolean(
    isVideo && trim?.enabled && (trim.startSec > 0 || (trim.endSec !== null && trim.endSec > trim.startSec))
  );
  if (hasTrim && trim) {
    if (trim.startSec > 0) {
      args.push('-ss', trim.startSec.toFixed(3));
    }
    if (trim.endSec !== null && trim.endSec > trim.startSec) {
      args.push('-to', trim.endSec.toFixed(3));
    }
  }

  const cropPx = resolveCropPixels(settings.crop, settings.sourceWidth, settings.sourceHeight);
  const hasCrop = Boolean(cropPx);
  // Lossless stream copy is incompatible with any video filter such as crop or scale.
  const canStreamCopy = Boolean(hasTrim && trim?.streamCopy && !hasCrop && settings.scalePct === 100 && !settings.fps && settings.qualityMode !== 'target-size');

  if (settings.stripMetadata) {
    args.push('-map_metadata', '-1');
  }

  if (settings.extractFrames) {
    const filters: string[] = [];
    if (cropPx) filters.push(`crop=${cropPx.width}:${cropPx.height}:${cropPx.x}:${cropPx.y}`);
    filters.push(`fps=${settings.fps && settings.fps > 0 ? settings.fps : 1}`);
    if (settings.scalePct !== 100) {
      filters.push(`scale=iw*${scaleFactor}:-1`);
    }
    args.push('-vf', filters.join(','), '-an');
    return args;
  }

  if (isVideo) {
    if (canStreamCopy) {
      args.push('-c', 'copy');
      if (settings.stripAudio) args.push('-an');
      return args;
    }

    args.push('-c:v', settings.encoder);
    if (settings.qualityMode === 'target-size' && settings.targetSizeMb && settings.targetSizeMb > 0) {
      const effectiveDur =
        hasTrim && trim?.endSec !== null && trim && trim.endSec > trim.startSec
          ? trim.endSec - trim.startSec
          : settings.sourceDurationSec && settings.sourceDurationSec > 0
          ? settings.sourceDurationSec
          : 10;
      const calc = computeTargetVideoBitrateKbps(settings.targetSizeMb, effectiveDur, {
        stripAudio: settings.stripAudio,
      });
      args.push('-b:v', `${calc.videoBitrateKbps}k`, '-maxrate', `${Math.round(calc.videoBitrateKbps * 1.15)}k`, '-bufsize', `${calc.videoBitrateKbps * 2}k`);
    } else if (settings.encoder === 'h264_nvenc') {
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

    const vFilters: string[] = [];
    if (cropPx) vFilters.push(`crop=${cropPx.width}:${cropPx.height}:${cropPx.x}:${cropPx.y}`);
    if (settings.scalePct !== 100) vFilters.push(`scale=iw*${scaleFactor}:-2`);
    if (vFilters.length > 0) args.push('-vf', vFilters.join(','));

    if (settings.fps && settings.fps > 0) {
      args.push('-r', String(settings.fps));
    }
    if (settings.stripAudio) {
      args.push('-an');
    } else if (settings.qualityMode === 'target-size') {
      args.push('-c:a', 'aac', '-b:a', '128k');
    } else {
      args.push('-c:a', 'copy');
    }
    return args;
  }

  const iFilters: string[] = [];
  if (cropPx) iFilters.push(`crop=${cropPx.width}:${cropPx.height}:${cropPx.x}:${cropPx.y}`);
  if (settings.scalePct !== 100) iFilters.push(`scale=iw*${scaleFactor}:-1`);
  if (iFilters.length > 0) {
    args.push('-vf', iFilters.join(','));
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

/**
 * Pure concurrency scheduler: allows up to `maxCpuWorkers` (1..4) concurrent CPU/image jobs,
 * while strictly serializing GPU-encoded video jobs through a single hardware-encoder slot.
 */
export interface SchedulableJob {
  jobId: string;
  usesGpuEncoder: boolean;
}

export function pickNextRunnableJobs<T extends SchedulableJob>(
  pending: T[],
  running: T[],
  maxCpuWorkers: number
): T[] {
  const limit = Math.max(1, Math.min(4, Math.floor(maxCpuWorkers || 2)));
  let activeGpu = running.some((j) => j.usesGpuEncoder);
  let slots = Math.max(0, limit - running.length);
  const picked: T[] = [];

  for (const job of pending) {
    if (slots <= 0) break;
    if (job.usesGpuEncoder) {
      if (activeGpu) continue;
      activeGpu = true;
    }
    picked.push(job);
    slots--;
  }
  return picked;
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
