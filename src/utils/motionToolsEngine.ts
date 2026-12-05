import { fetchFile } from '@ffmpeg/util';
import { ffmpegManager } from './ffmpegManager.ts';

// ---------------------------------------------------------------------------
// 1. TIMED TEXT & CAPTION OVERLAY ENGINE
// ---------------------------------------------------------------------------

export interface TimedTextCue {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  xPct: number; // 0..100
  yPct: number; // 0..100
  fontSize: number; // 18..96
  color: string;
  strokeColor: string;
  strokeWidth: number; // 0..8
  boxBg: boolean;
  bold: boolean;
}

export function renderTimedTextCuePng(
  cue: TimedTextCue,
  width: number,
  height: number
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, Math.round(width));
  canvas.height = Math.max(64, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const lines = (cue.text || '').split('\n').filter((l) => l.length > 0);
  if (lines.length > 0) {
    const scaleFactor = Math.max(0.5, width / 960);
    const px = Math.round(cue.fontSize * scaleFactor);
    ctx.font = `${cue.bold ? '700' : '500'} ${px}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const cx = (cue.xPct / 100) * width;
    const cy = (cue.yPct / 100) * height;
    const lineHeight = px * 1.24;
    const totalH = lineHeight * lines.length;
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));

    if (cue.boxBg) {
      const padX = Math.round(px * 0.45);
      const padY = Math.round(px * 0.28);
      const bx = cx - maxLineW / 2 - padX;
      const by = cy - totalH / 2 - padY;
      const bw = maxLineW + padX * 2;
      const bh = totalH + padY * 2;
      const r = Math.min(12, Math.round(px * 0.25));
      ctx.fillStyle = 'rgba(16, 17, 18, 0.78)';
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, r);
      ctx.fill();
    }

    lines.forEach((line, idx) => {
      const ly = cy - totalH / 2 + lineHeight * (idx + 0.5);
      if (cue.strokeWidth > 0) {
        ctx.lineWidth = Math.max(1, cue.strokeWidth * scaleFactor * 2);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = cue.strokeColor || '#000000';
        ctx.strokeText(line, cx, ly);
      }
      ctx.fillStyle = cue.color || '#FFFFFF';
      ctx.fillText(line, cx, ly);
    });
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('Failed to render caption PNG'));
      blob.arrayBuffer().then((buf) => resolve(new Uint8Array(buf))).catch(reject);
    }, 'image/png');
  });
}

/**
 * Pure FFmpeg filter_complex builder for timed transparent PNG caption overlays.
 */
export function buildTimedTextFilterComplex(
  cues: Array<{ startSec: number; endSec: number }>
): { filterComplex: string; outLabel: string } {
  if (cues.length === 0) {
    return { filterComplex: '[0:v]null[vout]', outLabel: '[vout]' };
  }
  const chains: string[] = [];
  let prev = '[0:v]';
  cues.forEach((cue, idx) => {
    const start = Math.max(0, Number(cue.startSec) || 0).toFixed(2);
    const end = Math.max(Number(start) + 0.1, Number(cue.endSec) || 5).toFixed(2);
    const next = idx === cues.length - 1 ? '[vout]' : `[ov${idx}]`;
    chains.push(
      `${prev}[${idx + 1}:v]overlay=0:0:enable='between(t,${start},${end})'${next}`
    );
    prev = next;
  });
  return { filterComplex: chains.join(';'), outLabel: '[vout]' };
}

export async function burnTimedTextWithFFmpeg(
  sourceFile: File,
  cues: TimedTextCue[],
  videoWidth: number,
  videoHeight: number,
  outputFormat: 'MP4' | 'GIF' | 'WEBM',
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; url: string; outputName: string }> {
  const validCues = cues.filter((c) => c.text.trim().length > 0);
  const w = Math.max(64, Math.round(videoWidth || 640));
  const h = Math.max(64, Math.round(videoHeight || 360));
  onProgress?.(10);

  const overlayPngs: Uint8Array[] = [];
  for (const cue of validCues) {
    overlayPngs.push(await renderTimedTextCuePng(cue, w, h));
  }
  onProgress?.(25);

  const ext = sourceFile.name.split('.').pop()?.toLowerCase() || 'mp4';
  const outExt = outputFormat === 'GIF' ? 'gif' : outputFormat === 'WEBM' ? 'webm' : 'mp4';
  const uid = `tt_${Date.now()}`;
  const inName = `${uid}_in.${ext}`;
  const outName = `${uid}_out.${outExt}`;
  const overlayNames = overlayPngs.map((_, i) => `${uid}_cue_${i}.png`);

  return ffmpegManager.runCustomJob(async (ffmpeg) => {
    try {
      await ffmpeg.writeFile(inName, await fetchFile(sourceFile));
      for (let i = 0; i < overlayPngs.length; i++) {
        await ffmpeg.writeFile(overlayNames[i], overlayPngs[i]);
      }

      const inputArgs = ['-i', inName, ...overlayNames.flatMap((n) => ['-i', n])];
      const { filterComplex } = buildTimedTextFilterComplex(validCues);

      let args: string[];
      if (outputFormat === 'GIF') {
        const gifGraph = `${filterComplex};[vout]fps=15,split[s0][s1];[s0]palettegen=max_colors=256:reserve_transparent=1[p];[s1][p]paletteuse=dither=sierra2_4a[gout]`;
        args = [...inputArgs, '-filter_complex', gifGraph, '-map', '[gout]', '-loop', '0', outName];
      } else if (outputFormat === 'WEBM') {
        args = [
          ...inputArgs,
          '-filter_complex',
          filterComplex,
          '-map',
          '[vout]',
          '-map',
          '0:a?',
          '-c:v',
          'libvpx',
          '-crf',
          '24',
          '-b:v',
          '0',
          '-c:a',
          'libopus',
          outName,
        ];
      } else {
        args = [
          ...inputArgs,
          '-filter_complex',
          filterComplex,
          '-map',
          '[vout]',
          '-map',
          '0:a?',
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-movflags',
          '+faststart',
          outName,
        ];
      }

      onProgress?.(45);
      const code = await ffmpeg.exec(args);
      if (code !== 0) throw new Error(`Caption overlay encoding failed (exit ${code})`);
      onProgress?.(90);

      const raw = await ffmpeg.readFile(outName);
      const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
      const mime =
        outputFormat === 'GIF' ? 'image/gif' : outputFormat === 'WEBM' ? 'video/webm' : 'video/mp4';
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
      const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'captioned';
      onProgress?.(100);
      return {
        blob,
        url: URL.createObjectURL(blob),
        outputName: `${stem}_captioned.${outExt}`,
      };
    } finally {
      for (const f of [inName, outName, ...overlayNames]) {
        try {
          await ffmpeg.deleteFile(f);
        } catch {}
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 2. VIDEO STORYBOARD / CONTACT SHEET GENERATOR
// ---------------------------------------------------------------------------

export interface StoryboardConfig {
  cols: number;
  rows: number;
  tileWidth: number;
  gap: number;
  theme: 'dark' | 'light';
  showTimestamps: boolean;
  showHeader: boolean;
}

export function computeStoryboardTimestamps(
  durationSec: number,
  totalFrames: number
): number[] {
  const n = Math.max(1, Math.min(64, Math.round(totalFrames)));
  const dur = Math.max(0.1, durationSec);
  const step = dur / (n + 1);
  return Array.from({ length: n }, (_, i) => Number(((i + 1) * step).toFixed(2)));
}

export function formatTimecodeShort(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export async function generateVideoStoryboard(
  videoFile: File,
  config: StoryboardConfig,
  onProgress?: (pct: number) => void
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number; frameCount: number; durationSec: number }> {
  const url = URL.createObjectURL(videoFile);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Could not decode video metadata for storyboard.'));
    });

    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const cols = Math.max(1, Math.min(8, Math.round(config.cols)));
    const rows = Math.max(1, Math.min(8, Math.round(config.rows)));
    const totalFrames = cols * rows;
    const timestamps = computeStoryboardTimestamps(durationSec, totalFrames);

    const tileW = Math.max(120, Math.min(640, Math.round(config.tileWidth)));
    const tileH = Math.max(68, Math.round(tileW * (vh / Math.max(1, vw))));
    const gap = Math.max(0, Math.min(32, Math.round(config.gap)));
    const pad = 24;
    const headerH = config.showHeader ? 56 : 0;

    const canvasW = pad * 2 + cols * tileW + (cols - 1) * gap;
    const canvasH = pad * 2 + headerH + rows * tileH + (rows - 1) * gap;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    const isDark = config.theme === 'dark';
    ctx.fillStyle = isDark ? '#101112' : '#F4F3F0';
    ctx.fillRect(0, 0, canvasW, canvasH);

    if (config.showHeader) {
      ctx.fillStyle = isDark ? '#F5F5F7' : '#191A1D';
      ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(videoFile.name, pad, pad);

      ctx.fillStyle = isDark ? '#9A9DA6' : '#63666E';
      ctx.font = '500 12px "JetBrains Mono", monospace';
      ctx.fillText(
        `${vw}×${vh} · ${formatTimecodeShort(durationSec)} · ${cols}×${rows} Contact Sheet (${totalFrames} frames)`,
        pad,
        pad + 26
      );
    }

    for (let i = 0; i < timestamps.length; i++) {
      const targetSec = Math.min(Math.max(0, timestamps[i]), Math.max(0, durationSec - 0.05));
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = targetSec;
      });

      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = pad + c * (tileW + gap);
      const y = pad + headerH + r * (tileH + gap);

      ctx.drawImage(video, x, y, tileW, tileH);

      if (config.showTimestamps) {
        const label = formatTimecodeShort(targetSec);
        ctx.font = '500 11px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(16, 17, 18, 0.78)';
        ctx.fillRect(x + 6, y + tileH - 22, tw + 10, 16);
        ctx.fillStyle = '#F5F5F7';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x + 11, y + tileH - 14);
      }

      onProgress?.(Math.round(((i + 1) / timestamps.length) * 100));
    }

    return { canvas, width: canvasW, height: canvasH, frameCount: totalFrames, durationSec };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------------------------------------------------------------------
// 3. PICTURE-IN-PICTURE & SPLIT-SCREEN COMPOSER
// ---------------------------------------------------------------------------

export type PipSplitLayout = 'pip-br' | 'pip-bl' | 'pip-tr' | 'pip-tl' | 'split-h' | 'split-v';
export type PipAudioMix = 'main' | 'secondary' | 'mix' | 'mute';

export interface PipSplitOptions {
  layout: PipSplitLayout;
  pipScalePct: number; // 15..50
  pipMarginPx: number; // 8..64
  outputHeight: 720 | 1080 | 480;
  audioMix: PipAudioMix;
  outputFormat: 'MP4' | 'WEBM';
}

/**
 * Pure FFmpeg filter_complex builder for PiP and Split-Screen two-video compositions.
 */
export function buildPipSplitFilterComplex(opts: PipSplitOptions): {
  filterComplex: string;
  mapArgs: string[];
} {
  const h = opts.outputHeight || 720;
  const margin = Math.max(0, Math.min(96, Math.round(opts.pipMarginPx || 24)));
  const scaleFrac = Math.max(0.15, Math.min(0.55, (opts.pipScalePct || 28) / 100));

  let videoGraph = '';
  if (opts.layout === 'split-h') {
    const halfH = Math.floor(h / 2) * 2;
    const halfW = Math.floor(((halfH * 16) / 9) / 4) * 2;
    videoGraph =
      `[0:v]scale=${halfW}:${halfH}:force_original_aspect_ratio=increase,crop=${halfW}:${halfH},setsar=1[v0];` +
      `[1:v]scale=${halfW}:${halfH}:force_original_aspect_ratio=increase,crop=${halfW}:${halfH},setsar=1[v1];` +
      `[v0][v1]hstack=inputs=2:shortest=1[vout]`;
  } else if (opts.layout === 'split-v') {
    const outW = Math.floor(((h * 16) / 9) / 2) * 2;
    const halfH = Math.floor(h / 4) * 2;
    videoGraph =
      `[0:v]scale=${outW}:${halfH}:force_original_aspect_ratio=increase,crop=${outW}:${halfH},setsar=1[v0];` +
      `[1:v]scale=${outW}:${halfH}:force_original_aspect_ratio=increase,crop=${outW}:${halfH},setsar=1[v1];` +
      `[v0][v1]vstack=inputs=2:shortest=1[vout]`;
  } else {
    const baseW = Math.floor(((h * 16) / 9) / 2) * 2;
    const pipW = Math.max(64, Math.floor((baseW * scaleFrac) / 2) * 2);
    const pos =
      opts.layout === 'pip-tl'
        ? `${margin}:${margin}`
        : opts.layout === 'pip-tr'
        ? `W-w-${margin}:${margin}`
        : opts.layout === 'pip-bl'
        ? `${margin}:H-h-${margin}`
        : `W-w-${margin}:H-h-${margin}`;
    videoGraph =
      `[0:v]scale=-2:${h}:flags=lanczos,setsar=1[base];` +
      `[1:v]scale=${pipW}:-2:flags=lanczos,setsar=1[pip];` +
      `[base][pip]overlay=${pos}:shortest=1[vout]`;
  }

  const mapArgs: string[] = ['-map', '[vout]'];
  let fullGraph = videoGraph;

  if (opts.audioMix === 'main') {
    mapArgs.push('-map', '0:a?');
  } else if (opts.audioMix === 'secondary') {
    mapArgs.push('-map', '1:a?');
  } else if (opts.audioMix === 'mix') {
    fullGraph += ';[0:a][1:a]amix=inputs=2:duration=shortest:normalize=1[aout]';
    mapArgs.push('-map', '[aout]');
  }

  return { filterComplex: fullGraph, mapArgs };
}

export async function composePipSplitVideo(
  mainFile: File,
  secondaryFile: File,
  opts: PipSplitOptions,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; url: string; outputName: string }> {
  const uid = `pip_${Date.now()}`;
  const ext0 = mainFile.name.split('.').pop()?.toLowerCase() || 'mp4';
  const ext1 = secondaryFile.name.split('.').pop()?.toLowerCase() || 'mp4';
  const outExt = opts.outputFormat === 'WEBM' ? 'webm' : 'mp4';
  const in0 = `${uid}_0.${ext0}`;
  const in1 = `${uid}_1.${ext1}`;
  const outName = `${uid}_out.${outExt}`;

  return ffmpegManager.runCustomJob(async (ffmpeg) => {
    try {
      onProgress?.(12);
      await ffmpeg.writeFile(in0, await fetchFile(mainFile));
      await ffmpeg.writeFile(in1, await fetchFile(secondaryFile));
      onProgress?.(25);

      const { filterComplex, mapArgs } = buildPipSplitFilterComplex(opts);
      const codecArgs =
        opts.outputFormat === 'WEBM'
          ? ['-c:v', 'libvpx', '-crf', '24', '-b:v', '0', ...(opts.audioMix === 'mute' ? ['-an'] : ['-c:a', 'libopus'])]
          : [
              '-c:v',
              'libx264',
              '-preset',
              'fast',
              '-pix_fmt',
              'yuv420p',
              ...(opts.audioMix === 'mute' ? ['-an'] : ['-c:a', 'aac', '-b:a', '192k']),
              '-movflags',
              '+faststart',
            ];

      const args = ['-i', in0, '-i', in1, '-filter_complex', filterComplex, ...mapArgs, ...codecArgs, outName];
      onProgress?.(40);
      const code = await ffmpeg.exec(args);
      if (code !== 0) {
        throw new Error(`PiP/Split-Screen compose failed (FFmpeg exit ${code})`);
      }
      onProgress?.(90);
      const raw = await ffmpeg.readFile(outName);
      const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: opts.outputFormat === 'WEBM' ? 'video/webm' : 'video/mp4',
      });
      onProgress?.(100);
      const stem = mainFile.name.replace(/\.[^/.]+$/, '') || 'composed';
      return {
        blob,
        url: URL.createObjectURL(blob),
        outputName: `${stem}_${opts.layout}.${outExt}`,
      };
    } finally {
      for (const f of [in0, in1, outName]) {
        try {
          await ffmpeg.deleteFile(f);
        } catch {}
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 4. AUDIO-TO-WAVEFORM VIDEO GENERATOR
// ---------------------------------------------------------------------------

export type WaveformVisStyle = 'bars' | 'wave' | 'circular' | 'spectrum';
export type WaveformAspect = '16:9' | '1:1' | '9:16';

export interface WaveformVideoConfig {
  style: WaveformVisStyle;
  aspect: WaveformAspect;
  bgColor: string;
  fgColor: string;
  accentColor: string;
  title: string;
  subtitle: string;
  fps: 15 | 24 | 30;
  maxDurationSec: number; // default 30s cap for snappy WASM rendering
}

export function getWaveformCanvasDims(aspect: WaveformAspect): { width: number; height: number } {
  if (aspect === '1:1') return { width: 720, height: 720 };
  if (aspect === '9:16') return { width: 540, height: 960 };
  return { width: 960, height: 540 };
}

/**
 * Extracts multi-band amplitude envelope per video frame from decoded PCM samples.
 */
export function extractAudioFrameBands(
  channelData: Float32Array,
  sampleRate: number,
  fps: number,
  maxSeconds: number,
  bandCount: number = 48
): Float32Array[] {
  const totalSamples = Math.min(channelData.length, Math.floor(maxSeconds * sampleRate));
  const samplesPerFrame = Math.max(1, Math.floor(sampleRate / fps));
  const totalFrames = Math.max(1, Math.floor(totalSamples / samplesPerFrame));
  const frames: Float32Array[] = [];

  for (let f = 0; f < totalFrames; f++) {
    const start = f * samplesPerFrame;
    const bands = new Float32Array(bandCount);
    const chunk = Math.max(1, Math.floor(samplesPerFrame / bandCount));

    for (let b = 0; b < bandCount; b++) {
      const bStart = start + b * chunk;
      const bEnd = Math.min(totalSamples, bStart + chunk);
      let sumSq = 0;
      let count = 0;
      for (let s = bStart; s < bEnd; s++) {
        const v = channelData[s] || 0;
        sumSq += v * v;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      bands[b] = Math.min(1, rms * 2.8);
    }
    frames.push(bands);
  }
  return frames;
}

export function renderWaveformVideoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bands: Float32Array,
  progressRatio: number,
  config: WaveformVideoConfig
): void {
  ctx.fillStyle = config.bgColor || '#101112';
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height / 2;
  const n = bands.length;

  ctx.save();
  if (config.style === 'bars' || config.style === 'spectrum') {
    const areaW = width * 0.78;
    const startX = (width - areaW) / 2;
    const barGap = 4;
    const barW = Math.max(3, (areaW - barGap * (n - 1)) / n);
    const maxBarH = height * 0.42;

    for (let i = 0; i < n; i++) {
      const amp = Math.max(0.04, bands[i]);
      const h = amp * maxBarH;
      const x = startX + i * (barW + barGap);
      ctx.fillStyle = i / n <= progressRatio ? config.accentColor : config.fgColor;
      if (config.style === 'bars') {
        ctx.beginPath();
        ctx.roundRect(x, cy - h / 2, barW, h, Math.min(4, barW / 2));
        ctx.fill();
      } else {
        const baseY = cy + maxBarH * 0.45;
        ctx.beginPath();
        ctx.roundRect(x, baseY - h, barW, h, Math.min(3, barW / 2));
        ctx.fill();
      }
    }
  } else if (config.style === 'wave') {
    const areaW = width * 0.82;
    const startX = (width - areaW) / 2;
    const stepX = areaW / Math.max(1, n - 1);
    const maxAmp = height * 0.24;

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      const x = startX + i * stepX;
      const y = cy + sign * bands[i] * maxAmp;
      if (i === 0) ctx.moveTo(x, y);
      else {
        const prevX = startX + (i - 1) * stepX;
        const prevSign = (i - 1) % 2 === 0 ? 1 : -1;
        const prevY = cy + prevSign * bands[i - 1] * maxAmp;
        ctx.quadraticCurveTo(prevX, prevY, (prevX + x) / 2, (prevY + y) / 2);
      }
    }
    ctx.strokeStyle = config.accentColor;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    // Circular pulse
    const baseR = Math.min(width, height) * 0.17;
    const maxSpike = Math.min(width, height) * 0.15;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
      const len = baseR + Math.max(0.05, bands[i]) * maxSpike;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * baseR, cy + Math.sin(ang) * baseR);
      ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      ctx.strokeStyle = i / n <= progressRatio ? config.accentColor : config.fgColor;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }
  ctx.restore();

  // Title & Subtitle typography
  if (config.title.trim()) {
    ctx.fillStyle = config.accentColor;
    ctx.font = `600 ${Math.round(Math.min(width, height) * 0.044)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(config.title.trim().slice(0, 48), cx, height * 0.14);
  }
  if (config.subtitle.trim()) {
    ctx.fillStyle = config.fgColor;
    ctx.font = `400 ${Math.round(Math.min(width, height) * 0.026)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(config.subtitle.trim().slice(0, 64), cx, height * 0.14 + 30);
  }

  // Subtle progress hairline along bottom
  const barY = height - 28;
  const barW = width * 0.72;
  const barX = (width - barW) / 2;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(barX, barY, barW, 2);
  ctx.fillStyle = config.accentColor;
  ctx.fillRect(barX, barY, barW * Math.max(0, Math.min(1, progressRatio)), 2);
}

export async function generateWaveformVideo(
  audioFile: File,
  config: WaveformVideoConfig,
  onProgress?: (pct: number, status: string) => void
): Promise<{ blob: Blob; url: string; outputName: string; durationSec: number }> {
  onProgress?.(5, 'Decoding audio waveform locally…');
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const ctxAudio = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctxAudio.decodeAudioData(await audioFile.arrayBuffer());
  } finally {
    await ctxAudio.close().catch(() => {});
  }

  const durationSec = Math.min(decoded.duration, Math.max(2, config.maxDurationSec || 20));
  const channel = decoded.getChannelData(0);
  const frameBands = extractAudioFrameBands(channel, decoded.sampleRate, config.fps, durationSec, 48);

  const { width, height } = getWaveformCanvasDims(config.aspect);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const uid = `wv_${Date.now()}`;
  const audioExt = audioFile.name.split('.').pop()?.toLowerCase() || 'mp3';
  const audioIn = `${uid}_audio.${audioExt}`;
  const outName = `${uid}_out.mp4`;
  const frameNames: string[] = [];

  return ffmpegManager.runCustomJob(async (ffmpeg) => {
    try {
      await ffmpeg.writeFile(audioIn, await fetchFile(audioFile));

      for (let i = 0; i < frameBands.length; i++) {
        renderWaveformVideoFrame(
          ctx,
          width,
          height,
          frameBands[i],
          i / Math.max(1, frameBands.length - 1),
          config
        );
        const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.86));
        if (!blob) continue;
        const fname = `${uid}_f_${String(i + 1).padStart(5, '0')}.jpg`;
        frameNames.push(fname);
        await ffmpeg.writeFile(fname, new Uint8Array(await blob.arrayBuffer()));
        if (i % 10 === 0 || i === frameBands.length - 1) {
          onProgress?.(
            10 + Math.round(((i + 1) / frameBands.length) * 55),
            `Rendering frame ${i + 1}/${frameBands.length}…`
          );
        }
      }

      onProgress?.(70, 'Muxing MP4 video with audio track…');
      const code = await ffmpeg.exec([
        '-framerate',
        String(config.fps),
        '-i',
        `${uid}_f_%05d.jpg`,
        '-i',
        audioIn,
        '-t',
        durationSec.toFixed(2),
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-shortest',
        '-movflags',
        '+faststart',
        outName,
      ]);
      if (code !== 0) {
        throw new Error(`Waveform video encoding failed (exit ${code})`);
      }

      onProgress?.(95, 'Finalizing MP4…');
      const raw = await ffmpeg.readFile(outName);
      const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
      const stem = audioFile.name.replace(/\.[^/.]+$/, '') || 'waveform';
      onProgress?.(100, 'Complete');
      return {
        blob,
        url: URL.createObjectURL(blob),
        outputName: `${stem}_visualizer.mp4`,
        durationSec,
      };
    } finally {
      for (const f of [audioIn, outName, ...frameNames]) {
        try {
          await ffmpeg.deleteFile(f);
        } catch {}
      }
    }
  });
}
