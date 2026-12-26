import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  loadAgentPolicy,
  loadAllPresets,
  PolicyBlockedError,
  type SharedPreset,
} from './config.js';
import { statorScrubExif } from './tools.js';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v']);

export interface ProbeMediaResult {
  path: string;
  width: number;
  height: number;
  codec: string;
  pixFmt: string;
  fps: number;
  durationSec: number;
  bitrateBps: number;
  sizeBytes: number;
  hasAlpha: boolean;
  audioStreams: number;
  hasExif: boolean;
}

export function parseRate(raw: string | undefined): number {
  if (!raw) return 0;
  const parts = raw.trim().split('/');
  if (parts.length === 2) {
    const n = Number(parts[0]);
    const d = Number(parts[1]);
    if (Number.isFinite(n) && Number.isFinite(d) && d > 0) return Number((n / d).toFixed(3));
    return 0;
  }
  const v = Number(raw);
  return Number.isFinite(v) ? Number(v.toFixed(3)) : 0;
}

export function parseProbeOutput(
  ffprobeJson: string,
  filePath: string,
  fallbackSizeBytes: number,
  hasExif = false
): ProbeMediaResult {
  const parsed = JSON.parse(ffprobeJson) as {
    streams?: Array<Record<string, unknown>>;
    format?: Record<string, unknown>;
  };
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const video = streams.find((s) => s.codec_type === 'video');
  const audioStreams = streams.filter((s) => s.codec_type === 'audio').length;
  const fmt = parsed.format ?? {};
  const pixFmt = String(video?.pix_fmt ?? '');
  const hasAlpha = /a\b|rgba|bgra|argb|abgr|yuva/i.test(pixFmt);
  const sizeBytes = Number(fmt.size) > 0 ? Number(fmt.size) : fallbackSizeBytes;
  const durationSec = Number(fmt.duration ?? video?.duration ?? 0) || 0;

  return {
    path: path.resolve(filePath),
    width: Number(video?.width ?? 0) || 0,
    height: Number(video?.height ?? 0) || 0,
    codec: String(video?.codec_name ?? streams[0]?.codec_name ?? ''),
    pixFmt,
    fps: parseRate(String(video?.avg_frame_rate ?? video?.r_frame_rate ?? '')),
    durationSec: Number(durationSec.toFixed(3)),
    bitrateBps: Number(fmt.bit_rate ?? 0) || 0,
    sizeBytes,
    hasAlpha,
    audioStreams,
    hasExif,
  };
}

export async function statorProbeMedia(input: { inputPath: string }): Promise<ProbeMediaResult> {
  const absPath = path.resolve(input.inputPath);
  const stat = await fs.stat(absPath);
  const res = spawnSync(
    'ffprobe',
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', absPath],
    { encoding: 'utf8', windowsHide: true }
  );
  if (res.error || res.status !== 0) {
    throw new Error(`ffprobe failed: ${(res.stderr || res.error?.message || 'ffprobe not found').trim()}`);
  }
  let hasExif = false;
  try {
    const ext = path.extname(absPath).toLowerCase();
    if (!VIDEO_EXTS.has(ext)) {
      const meta = await sharp(absPath).metadata();
      hasExif = Boolean((meta.exif && meta.exif.byteLength > 0) || (meta.iptc && meta.iptc.byteLength > 0));
    }
  } catch {
    hasExif = false;
  }
  return parseProbeOutput(res.stdout, absPath, stat.size, hasExif);
}

export type AspectPreset = '16:9' | '9:16' | '1:1' | '4:5';

export interface TrimCropInput {
  inputPath: string;
  outputPath: string;
  startSec?: number;
  endSec?: number;
  streamCopy?: boolean;
  aspect?: AspectPreset;
  crop?: { x: number; y: number; width: number; height: number };
  targetMb?: number;
}

const ASPECT_RATIO_MAP: Record<AspectPreset, number> = {
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  '1:1': 1,
  '4:5': 4 / 5,
};

export function computeCenteredAspectCrop(
  sourceWidth: number,
  sourceHeight: number,
  aspect: AspectPreset
): { x: number; y: number; width: number; height: number } {
  const targetRatio = ASPECT_RATIO_MAP[aspect];
  const srcRatio = sourceWidth / Math.max(1, sourceHeight);
  let width = sourceWidth;
  let height = sourceHeight;
  if (srcRatio > targetRatio) {
    width = Math.max(2, Math.floor((sourceHeight * targetRatio) / 2) * 2);
  } else {
    height = Math.max(2, Math.floor((sourceWidth / targetRatio) / 2) * 2);
  }
  const x = Math.max(0, Math.floor((sourceWidth - width) / 4) * 2);
  const y = Math.max(0, Math.floor((sourceHeight - height) / 4) * 2);
  return { x, y, width, height };
}

export function buildTrimCropArgs(
  input: TrimCropInput,
  probe: { width: number; height: number; durationSec: number; audioStreams: number },
  opts?: { alwaysScrubExif?: boolean }
): { args: string[]; streamCopyUsed: boolean; computedBitrateKbps: number | null } {
  const ext = path.extname(input.outputPath).toLowerCase();
  const isVideo = VIDEO_EXTS.has(ext);
  const args: string[] = ['-y', '-hide_banner'];

  if (typeof input.startSec === 'number' && input.startSec > 0) {
    args.push('-ss', input.startSec.toFixed(3));
  }
  if (typeof input.endSec === 'number' && input.endSec > 0) {
    args.push('-to', input.endSec.toFixed(3));
  }
  args.push('-i', input.inputPath);

  const cropBox =
    input.crop ??
    (input.aspect && probe.width > 0 && probe.height > 0
      ? computeCenteredAspectCrop(probe.width, probe.height, input.aspect)
      : null);

  const hasCrop = Boolean(cropBox);
  const hasTarget = typeof input.targetMb === 'number' && input.targetMb > 0;
  const streamCopyUsed = Boolean(isVideo && input.streamCopy && !hasCrop && !hasTarget);

  if (opts?.alwaysScrubExif) {
    args.push('-map_metadata', '-1');
  }

  let computedBitrateKbps: number | null = null;
  if (streamCopyUsed) {
    args.push('-c', 'copy');
  } else {
    if (cropBox) {
      args.push('-vf', `crop=${cropBox.width}:${cropBox.height}:${cropBox.x}:${cropBox.y}`);
    }
    if (isVideo) {
      args.push('-c:v', 'libx264');
      if (hasTarget && input.targetMb) {
        const effDur =
          typeof input.endSec === 'number' && input.endSec > (input.startSec ?? 0)
            ? input.endSec - (input.startSec ?? 0)
            : Math.max(0.5, probe.durationSec || 10);
        const usableBits = input.targetMb * 1024 * 1024 * 8 * 0.95;
        const audioKbps = probe.audioStreams > 0 ? 128 : 0;
        computedBitrateKbps = Math.max(120, Math.floor(usableBits / effDur / 1000) - audioKbps);
        args.push('-b:v', `${computedBitrateKbps}k`, '-c:a', 'aac', '-b:a', '128k');
      } else {
        args.push('-crf', '22', '-c:a', 'copy');
      }
    } else if (ext === '.webp') {
      args.push('-quality', '82');
    } else if (ext === '.avif') {
      args.push('-c:v', 'libaom-av1', '-crf', '30', '-still-picture', '1');
    }
  }

  args.push(input.outputPath);
  return { args, streamCopyUsed, computedBitrateKbps };
}

export async function statorTrimCrop(input: TrimCropInput) {
  const policy = loadAgentPolicy();
  const absIn = path.resolve(input.inputPath);
  const absOut = path.resolve(input.outputPath);
  const inStat = await fs.stat(absIn);
  await fs.mkdir(path.dirname(absOut), { recursive: true });

  const probe = await statorProbeMedia({ inputPath: absIn }).catch(() => ({
    width: 0,
    height: 0,
    durationSec: 10,
    audioStreams: 1,
  }));

  const { args, streamCopyUsed, computedBitrateKbps } = buildTrimCropArgs(
    { ...input, inputPath: absIn, outputPath: absOut },
    probe,
    { alwaysScrubExif: policy.alwaysScrubExif }
  );

  const run = spawnSync('ffmpeg', args, { encoding: 'utf8', windowsHide: true });
  if (run.error || run.status !== 0) {
    throw new Error(`ffmpeg trim/crop failed: ${(run.stderr || run.error?.message || '').trim()}`);
  }
  const outStat = await fs.stat(absOut);
  if (policy.maxOutputMb !== null && outStat.size > policy.maxOutputMb * 1024 * 1024) {
    await fs.rm(absOut, { force: true });
    throw new PolicyBlockedError(
      `Output (${(outStat.size / (1024 * 1024)).toFixed(2)} MB) exceeded maxOutputMb (${policy.maxOutputMb} MB).`
    );
  }

  return {
    inputPath: absIn,
    outputPath: absOut,
    ffmpegArgs: args,
    streamCopyUsed,
    computedBitrateKbps,
    bytesBefore: inStat.size,
    bytesAfter: outStat.size,
    deltaBytes: outStat.size - inStat.size,
  };
}

export interface ContactSheetInput {
  videoPath: string;
  outputPath: string;
  columns?: number;
  rows?: number;
  tileWidth?: number;
  drawTimestamps?: boolean;
}

export function buildContactSheetFilter(opts: {
  durationSec: number;
  columns: number;
  rows: number;
  tileWidth: number;
  drawTimestamps: boolean;
}): string {
  const count = Math.max(1, opts.columns * opts.rows);
  const fps = (count / Math.max(0.5, opts.durationSec)).toFixed(4);
  const parts = [`fps=${fps}`, `scale=${opts.tileWidth}:-1`];
  if (opts.drawTimestamps) {
    parts.push("drawtext=text='%{pts\\:hms}':x=8:y=8:fontsize=14:fontcolor=white:box=1:boxcolor=black@0.75:boxborderw=4");
  }
  parts.push(`tile=${opts.columns}x${opts.rows}`);
  return parts.join(',');
}

export async function statorContactSheet(input: ContactSheetInput) {
  const absVideo = path.resolve(input.videoPath);
  const absOut = path.resolve(input.outputPath);
  const columns = Math.max(1, Math.min(8, Math.round(input.columns ?? 4)));
  const rows = Math.max(1, Math.min(8, Math.round(input.rows ?? 3)));
  const tileWidth = Math.max(80, Math.min(1280, Math.round(input.tileWidth ?? 320)));
  const drawTimestamps = input.drawTimestamps ?? true;

  await fs.mkdir(path.dirname(absOut), { recursive: true });
  const inStat = await fs.stat(absVideo);
  const probe = await statorProbeMedia({ inputPath: absVideo });
  const filter = buildContactSheetFilter({
    durationSec: probe.durationSec > 0 ? probe.durationSec : 10,
    columns,
    rows,
    tileWidth,
    drawTimestamps,
  });

  let run = spawnSync(
    'ffmpeg',
    ['-y', '-hide_banner', '-i', absVideo, '-vf', filter, '-frames:v', '1', absOut],
    { encoding: 'utf8', windowsHide: true }
  );
  // Fallback cleanly without drawtext if an ffmpeg build lacks libfreetype
  if (run.status !== 0 && drawTimestamps) {
    const fallbackFilter = buildContactSheetFilter({
      durationSec: probe.durationSec > 0 ? probe.durationSec : 10,
      columns,
      rows,
      tileWidth,
      drawTimestamps: false,
    });
    run = spawnSync(
      'ffmpeg',
      ['-y', '-hide_banner', '-i', absVideo, '-vf', fallbackFilter, '-frames:v', '1', absOut],
      { encoding: 'utf8', windowsHide: true }
    );
  }
  if (run.error || run.status !== 0) {
    throw new Error(`ffmpeg contact sheet failed: ${(run.stderr || run.error?.message || '').trim()}`);
  }
  const outStat = await fs.stat(absOut);
  return {
    videoPath: absVideo,
    outputPath: absOut,
    columns,
    rows,
    tileWidth,
    drawTimestamps,
    bytesBefore: inStat.size,
    bytesAfter: outStat.size,
    filterUsed: filter,
  };
}

export function findPresetByIdOrName(query: string, presets: SharedPreset[] = loadAllPresets()): SharedPreset | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    presets.find((p) => p.id.toLowerCase() === q) ??
    presets.find((p) => p.name.toLowerCase() === q) ??
    null
  );
}

export async function statorListPresets() {
  const presets = loadAllPresets();
  return {
    count: presets.length,
    presets,
  };
}

export async function statorRunPreset(input: {
  preset: string;
  inputPaths: string | string[];
  outDir?: string;
}) {
  const policy = loadAgentPolicy();
  const preset = findPresetByIdOrName(input.preset);
  if (!preset) {
    throw new Error(`Preset not found: "${input.preset}". Call stator_list_presets to inspect available IDs.`);
  }
  const files = Array.isArray(input.inputPaths) ? input.inputPaths : [input.inputPaths];
  if (files.length === 0) throw new Error('inputPaths cannot be empty.');

  const results: Array<{
    inputPath: string;
    outputPath: string;
    bytesBefore: number;
    bytesAfter: number;
    deltaBytes: number;
  }> = [];

  for (const rawFile of files) {
    const absIn = path.resolve(rawFile);
    const inStat = await fs.stat(absIn);
    const ext = (preset.settings.targetExt || path.extname(absIn).slice(1) || 'webp').replace(/^\./, '').toLowerCase();
    const outDir = input.outDir ? path.resolve(input.outDir) : path.join(path.dirname(absIn), 'out');
    await fs.mkdir(outDir, { recursive: true });
    const stem = path.basename(absIn, path.extname(absIn));
    let absOut = path.join(outDir, `${stem}.${ext}`);
    if (policy.neverOverwriteSource && absOut.toLowerCase() === absIn.toLowerCase()) {
      absOut = path.join(outDir, `${stem}_converted.${ext}`);
    }

    if (preset.id === 'lossless-clean') {
      const scrub = await statorScrubExif({ targetPath: absIn, outDir, inPlace: false, checkOnly: false });
      const first = scrub.files[0];
      results.push({
        inputPath: absIn,
        outputPath: first?.outputFile ?? absOut,
        bytesBefore: inStat.size,
        bytesAfter: first?.bytesAfter ?? inStat.size,
        deltaBytes: (first?.bytesAfter ?? inStat.size) - inStat.size,
      });
      continue;
    }

    const args = ['-y', '-hide_banner', '-i', absIn];
    if (preset.settings.stripMetadata || policy.alwaysScrubExif) args.push('-map_metadata', '-1');
    const isVideo = VIDEO_EXTS.has(`.${ext}`);
    if (isVideo) {
      args.push('-c:v', preset.settings.encoder || 'libx264', '-crf', String(preset.settings.qualityCrf ?? 22));
      if (preset.settings.fps) args.push('-r', String(preset.settings.fps));
      if (preset.settings.stripAudio) args.push('-an');
      else args.push('-c:a', 'copy');
    } else if (ext === 'webp') {
      const q = Math.max(10, Math.min(100, Math.round(110 - (preset.settings.qualityCrf ?? 22) * 1.6)));
      args.push('-quality', String(q));
    } else if (ext === 'avif') {
      args.push('-c:v', 'libaom-av1', '-crf', String(preset.settings.qualityCrf ?? 30), '-still-picture', '1');
    }
    args.push(absOut);

    const run = spawnSync('ffmpeg', args, { encoding: 'utf8', windowsHide: true });
    if (run.error || run.status !== 0) {
      throw new Error(`Preset "${preset.name}" failed on ${absIn}: ${(run.stderr || run.error?.message || '').trim()}`);
    }
    const outStat = await fs.stat(absOut);
    results.push({
      inputPath: absIn,
      outputPath: absOut,
      bytesBefore: inStat.size,
      bytesAfter: outStat.size,
      deltaBytes: outStat.size - inStat.size,
    });
  }

  return {
    presetId: preset.id,
    presetName: preset.name,
    processedCount: results.length,
    results,
  };
}
