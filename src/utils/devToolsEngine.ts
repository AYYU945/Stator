import JSZip from 'jszip';
import { fetchFile } from '@ffmpeg/util';
import { ffmpegManager } from './ffmpegManager.ts';
import { parseFFmpegStreamMetadata } from './ffmpegArgs.ts';
import type { StreamMetadataSummary } from '../types/queue.ts';

// ---------------------------------------------------------------------------
// 1. BASE64 / DATA URI / LQIP / RESPONSIVE SRCSET ENGINE
// ---------------------------------------------------------------------------

export function fileToDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file as Base64 Data URI'));
    reader.readAsDataURL(file);
  });
}

export interface LqipResult {
  dataUri: string;
  svgBlurDataUri: string;
  bytes: number;
  width: number;
  height: number;
  aspectRatio: string;
}

/**
 * Generates an ultra-compact LQIP (Low-Quality Image Placeholder) WebP/JPEG data URI
 * plus an inline SVG Gaussian blur wrapper for zero-CLS web image loading.
 */
export async function generateLqipPlaceholder(
  file: File,
  targetWidth: number = 24,
  blurPx: number = 10
): Promise<LqipResult> {
  const bmp = await createImageBitmap(file);
  try {
    const w = Math.max(8, Math.min(64, Math.round(targetWidth)));
    const h = Math.max(8, Math.round((bmp.height / Math.max(1, bmp.width)) * w));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.drawImage(bmp, 0, 0, w, h);

    // Prefer WebP for tiniest footprint, fallback to JPEG
    let dataUri = canvas.toDataURL('image/webp', 0.45);
    if (!dataUri.startsWith('data:image/webp')) {
      dataUri = canvas.toDataURL('image/jpeg', 0.45);
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><filter id="b"><feGaussianBlur stdDeviation="${blurPx}"/></filter><image width="100%" height="100%" filter="url(#b)" href="${dataUri}"/></svg>`;
    const svgBlurDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return {
      dataUri,
      svgBlurDataUri,
      bytes: new TextEncoder().encode(dataUri).byteLength,
      width: bmp.width,
      height: bmp.height,
      aspectRatio: `${bmp.width} / ${bmp.height}`,
    };
  } finally {
    bmp.close();
  }
}

export interface SrcsetBundleResult {
  zipBlob: Blob;
  zipFilename: string;
  htmlSnippet: string;
  variants: Array<{ width: number; height: number; filename: string; sizeBytes: number }>;
}

/**
 * Generates responsive srcset widths (320w, 640w, 1024w, 1600w) into a ZIP + <picture> snippet.
 */
export async function buildResponsiveSrcsetBundle(
  file: File,
  widths: number[] = [320, 640, 1024, 1600],
  format: 'webp' | 'jpeg' | 'png' = 'webp',
  quality: number = 0.84
): Promise<SrcsetBundleResult> {
  const bmp = await createImageBitmap(file);
  const stem = (file.name.replace(/\.[^/.]+$/, '') || 'image').replace(/[^a-zA-Z0-9_-]/g, '_');
  const mime = format === 'jpeg' ? 'image/jpeg' : format === 'png' ? 'image/png' : 'image/webp';
  const ext = format === 'jpeg' ? 'jpg' : format;

  const zip = new JSZip();
  const variants: Array<{ width: number; height: number; filename: string; sizeBytes: number }> = [];

  try {
    const validWidths = Array.from(
      new Set(widths.map((w) => Math.min(bmp.width, Math.max(64, Math.round(w)))))
    ).sort((a, b) => a - b);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    for (const w of validWidths) {
      const h = Math.max(1, Math.round((bmp.height / Math.max(1, bmp.width)) * w));
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, quality));
      if (!blob) continue;
      const filename = `${stem}-${w}w.${ext}`;
      zip.file(filename, await blob.arrayBuffer());
      variants.push({ width: w, height: h, filename, sizeBytes: blob.size });
    }

    const srcsetAttr = variants.map((v) => `${v.filename} ${v.width}w`).join(',\n    ');
    const fallback = variants[variants.length - 1] || { filename: `${stem}.${ext}`, width: bmp.width, height: bmp.height };
    const htmlSnippet = `<picture>\n  <source\n    type="${mime}"\n    srcset="\n    ${srcsetAttr}\n    "\n    sizes="(max-width: 768px) 100vw, 1024px"\n  />\n  <img\n    src="${fallback.filename}"\n    width="${bmp.width}"\n    height="${bmp.height}"\n    loading="lazy"\n    decoding="async"\n    alt=""\n  />\n</picture>`;

    zip.file('snippet.html', htmlSnippet);
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    return {
      zipBlob,
      zipFilename: `${stem}_srcset_${ext}.zip`,
      htmlSnippet,
      variants,
    };
  } finally {
    bmp.close();
  }
}

// ---------------------------------------------------------------------------
// 2. DEEP STREAM & LOUDNESS ANALYZER ENGINE
// ---------------------------------------------------------------------------

export interface LoudnessMetrics {
  integratedLufs?: number;
  loudnessRangeLu?: number;
  truePeakDbtp?: number;
  rmsDbfs?: number;
  peakDbfs?: number;
  crestFactorDb?: number;
  channels?: number;
  sampleRateHz?: number;
}

export interface DeepMediaAnalysisReport {
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  container: string;
  durationSec?: number;
  streamMetadata: StreamMetadataSummary;
  pixelFormat?: string;
  colorSpace?: string;
  codecProfile?: string;
  loudness?: LoudnessMetrics;
  rawLogTail: string[];
}

/**
 * Pure parser for FFmpeg ebur128 integrated loudness / LRA / True Peak logs.
 */
export function parseEbur128Logs(logs: string[]): Partial<LoudnessMetrics> {
  const joined = logs.join('\n');
  const out: Partial<LoudnessMetrics> = {};
  const iMatch = joined.match(/Integrated loudness:[\s\S]*?I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/i);
  if (iMatch) out.integratedLufs = parseFloat(iMatch[1]);
  const lraMatch = joined.match(/Loudness range:[\s\S]*?LRA:\s*(-?\d+(?:\.\d+)?)\s*LU/i);
  if (lraMatch) out.loudnessRangeLu = parseFloat(lraMatch[1]);
  const peakMatch = joined.match(/True peak:[\s\S]*?Peak:\s*(-?\d+(?:\.\d+)?)\s*dBFS/i);
  if (peakMatch) out.truePeakDbtp = parseFloat(peakMatch[1]);
  return out;
}

/**
 * Pure parser for extra video stream technical fields (pixel format, color space, codec profile).
 */
export function parseExtendedStreamDetails(logs: string[]): {
  pixelFormat?: string;
  colorSpace?: string;
  codecProfile?: string;
  durationSec?: number;
} {
  const joined = logs.join('\n');
  const res: {
    pixelFormat?: string;
    colorSpace?: string;
    codecProfile?: string;
    durationSec?: number;
  } = {};

  const durMatch = joined.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/i);
  if (durMatch) {
    res.durationSec =
      parseInt(durMatch[1], 10) * 3600 +
      parseInt(durMatch[2], 10) * 60 +
      parseFloat(durMatch[3]);
  }

  const videoLine = logs.find((l) => /Stream #\d+:\d+.*?: Video:/i.test(l));
  if (videoLine) {
    const profMatch = videoLine.match(/Video:\s*([a-zA-Z0-9_]+\s*(?:\([^)]+\))?)/i);
    if (profMatch) res.codecProfile = profMatch[1].trim();
    const pixMatch = videoLine.match(/\b(yuv420p10le|yuv420p|yuv422p|yuv444p|yuva420p|rgb24|rgba|bgra|pal8|gray)\b/i);
    if (pixMatch) res.pixelFormat = pixMatch[1].toLowerCase();
    const csMatch =
      videoLine.match(/\b(bt709|bt2020nc|bt2020|smpte170m|bt470bg|gbr)\b/i) ||
      videoLine.match(/\b(pc|tv)\b/i);
    if (csMatch) res.colorSpace = csMatch[1].toUpperCase();
  }
  return res;
}

/**
 * Computes fast sample-accurate RMS dBFS, Sample Peak dBFS, and Crest Factor via Web Audio.
 */
export function computePcmLoudnessMetrics(
  channels: Float32Array[],
  sampleRate: number
): LoudnessMetrics {
  let sumSq = 0;
  let total = 0;
  let maxAbs = 0;

  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > maxAbs) maxAbs = v;
      sumSq += v * v;
      total++;
    }
  }

  const rms = total > 0 ? Math.sqrt(sumSq / total) : 0;
  const rmsDbfs = rms > 1e-7 ? Number((20 * Math.log10(rms)).toFixed(2)) : -96;
  const peakDbfs = maxAbs > 1e-7 ? Number((20 * Math.log10(maxAbs)).toFixed(2)) : -96;
  return {
    rmsDbfs,
    peakDbfs,
    crestFactorDb: Number(Math.max(0, peakDbfs - rmsDbfs).toFixed(2)),
    channels: channels.length,
    sampleRateHz: sampleRate,
  };
}

export async function analyzeDeepMediaFile(
  file: File,
  measureLoudness: boolean = true,
  onProgress?: (pct: number) => void
): Promise<DeepMediaAnalysisReport> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const isImage = file.type.startsWith('image/') || /^(png|jpe?g|webp|avif|gif|bmp|svg)$/i.test(ext);
  onProgress?.(10);

  let webAudioLoudness: LoudnessMetrics | undefined;
  if (!isImage && measureLoudness) {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
        const chans: Float32Array[] = [];
        for (let c = 0; c < decoded.numberOfChannels; c++) {
          chans.push(decoded.getChannelData(c));
        }
        webAudioLoudness = computePcmLoudnessMetrics(chans, decoded.sampleRate);
      } finally {
        await ctx.close().catch(() => {});
      }
    } catch {
      // Container not directly decodable by Web Audio (e.g. MKV/HEVC); FFmpeg ebur128 handles it below
    }
  }

  onProgress?.(35);

  const uid = `probe_${Date.now()}`;
  const inName = `${uid}.${ext}`;

  return ffmpegManager.runCustomJob(async (ffmpeg, { getLogs, clearRing }) => {
    try {
      await ffmpeg.writeFile(inName, await fetchFile(file));
      clearRing();

      // Probe streams + optionally run ebur128 integrated loudness scan
      if (!isImage && measureLoudness) {
        await ffmpeg
          .exec(['-i', inName, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'])
          .catch(() => {});
      } else {
        await ffmpeg.exec(['-i', inName, '-f', 'null', '-']).catch(() => {});
      }

      onProgress?.(90);
      const logs = getLogs();
      const streamMetadata = parseFFmpegStreamMetadata(logs);
      const extended = parseExtendedStreamDetails(logs);
      const ebur = parseEbur128Logs(logs);

      const mergedLoudness: LoudnessMetrics | undefined =
        webAudioLoudness || Object.keys(ebur).length > 0
          ? { ...(webAudioLoudness || {}), ...ebur }
          : undefined;

      onProgress?.(100);
      return {
        fileName: file.name,
        fileSizeBytes: file.size,
        mimeType: file.type || `application/${ext}`,
        container: ext.toUpperCase(),
        durationSec: extended.durationSec,
        streamMetadata,
        pixelFormat: extended.pixelFormat,
        colorSpace: extended.colorSpace,
        codecProfile: extended.codecProfile,
        loudness: mergedLoudness,
        rawLogTail: logs.slice(-24),
      };
    } finally {
      try {
        await ffmpeg.deleteFile(inName);
      } catch {}
    }
  });
}
