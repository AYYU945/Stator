import { PresetSettings, StreamMetadataSummary } from '../types/queue.ts';
import { computeAdaptiveVideoBudget } from './compressionEngine.ts';
import { buildOutputFilename, getTargetMimeForFormat, verifyOutputBlob } from './formatCapabilities.ts';
import { calculateReductionBadge } from './converter.ts';
import { drawWatermarkLayer, hasActiveWatermark, loadWatermarkLogoBitmap } from './watermarkRenderer.ts';
import { ffmpegManager } from './ffmpegManager.ts';

export interface WebCodecsTranscodeResult {
  blob: Blob;
  url: string;
  sizeBytes: number;
  duration: string;
  outputName: string;
  reductionBadge: string;
  streamMetadata?: StreamMetadataSummary;
  engineUsed: 'webcodecs';
}

export class WebCodecsFallbackError extends Error {
  public readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.name = 'WebCodecsFallbackError';
    this.reason = reason;
  }
}

const WEBCODECS_SUPPORTED_TARGETS = new Set(['MP4', 'WEBM', 'MOV', 'MKV']);

export function isWebCodecsAvailable(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoDecoder !== 'undefined' &&
    typeof EncodedVideoChunk !== 'undefined'
  );
}

/**
 * Pure eligibility check deciding whether a video job should attempt Mediabunny WebCodecs GPU
 * acceleration first or go straight to FFmpeg WASM.
 */
export function canUseWebCodecsForJob(
  targetFormat: string,
  preset?: PresetSettings,
  preferredEngine: 'auto' | 'webcodecs' | 'ffmpeg' = 'auto'
): { eligible: boolean; reason?: string } {
  const effectivePref = preset?.preferredEngine || preferredEngine || 'auto';
  if (effectivePref === 'ffmpeg') {
    return { eligible: false, reason: 'FFmpeg WASM explicitly preferred in settings.' };
  }
  if (!isWebCodecsAvailable()) {
    return { eligible: false, reason: 'WebCodecs VideoEncoder/VideoDecoder API unavailable in this browser.' };
  }

  const cleanTarget = (targetFormat || '').toUpperCase().split(' ')[0].replace(/[^A-Z0-9]/g, '');
  if (!WEBCODECS_SUPPORTED_TARGETS.has(cleanTarget)) {
    return { eligible: false, reason: `Target format ${cleanTarget || 'unknown'} uses FFmpeg WASM.` };
  }

  if (preset) {
    if (preset.videoBitrate === 'lossless') {
      return { eligible: false, reason: 'Lossless CRF 0 mode uses FFmpeg libx264.' };
    }
    if (typeof preset.playbackSpeed === 'number' && Math.abs(preset.playbackSpeed - 1) >= 0.01) {
      return { eligible: false, reason: 'Playback speed changes use FFmpeg setpts/atempo.' };
    }
    if (
      preset.removeSilence ||
      preset.noiseReduce ||
      preset.dynamicCompress ||
      preset.normalizeAudio ||
      (preset.eqPreset && preset.eqPreset !== 'flat') ||
      (preset.audioFadeInSec && preset.audioFadeInSec > 0) ||
      (preset.audioFadeOutSec && preset.audioFadeOutSec > 0) ||
      (typeof preset.volumePercent === 'number' && preset.volumePercent !== 100) ||
      (preset.audioSampleRate && preset.audioSampleRate !== 'original') ||
      preset.audioChannels === 'mono'
    ) {
      return { eligible: false, reason: 'Audio DSP chain requires FFmpeg audio filters.' };
    }
    if (preset.subtitleCues && preset.subtitleCues.length > 0) {
      return { eligible: false, reason: 'Subtitle muxing/burn-in requires FFmpeg.' };
    }
    const adj = preset.adjustments;
    if (adj && (Math.abs(adj.temperature) >= 1 || adj.sharpen >= 1)) {
      return { eligible: false, reason: 'Temperature/sharpen color filters require FFmpeg.' };
    }
    if (preset.flipV || preset.reversePlayback || Math.abs(preset.customAngle || 0) >= 0.5) {
      return { eligible: false, reason: 'Vertical flip, custom angle rotation, and reverse require FFmpeg.' };
    }
    if (preset.videoDeinterlace || preset.videoStabilize) {
      return { eligible: false, reason: 'De-interlace and video stabilization require FFmpeg.' };
    }
    if (
      preset.effects &&
      (preset.effects.colorMode !== 'none' ||
        Math.abs(preset.effects.hueRotate || 0) >= 1 ||
        preset.effects.stylePreset !== 'none' ||
        (preset.effects.noiseAmount || 0) >= 1 ||
        (preset.effects.borderWidthPx || 0) > 0)
    ) {
      return { eligible: false, reason: 'Stylized video effects require FFmpeg filter graph.' };
    }
  }

  return { eligible: true };
}

function getResolutionBox(
  res?: PresetSettings['videoResolution']
): { width: number; height: number } | null {
  switch (res) {
    case '4K':
      return { width: 3840, height: 2160 };
    case '2K':
      return { width: 2560, height: 1440 };
    case '1080p':
      return { width: 1920, height: 1080 };
    case '720p':
      return { width: 1280, height: 720 };
    case '480p':
      return { width: 854, height: 480 };
    default:
      return null;
  }
}

function computeCropRectForTrack(
  trackWidth: number,
  trackHeight: number,
  preset?: PresetSettings
): { left: number; top: number; width: number; height: number } | undefined {
  if (
    preset?.cropRect &&
    preset.cropRect.w > 0.02 &&
    preset.cropRect.h > 0.02 &&
    (preset.cropRect.w < 0.99 || preset.cropRect.h < 0.99)
  ) {
    const left = Math.max(0, Math.floor((trackWidth * preset.cropRect.x) / 2) * 2);
    const top = Math.max(0, Math.floor((trackHeight * preset.cropRect.y) / 2) * 2);
    const width = Math.max(16, Math.floor((trackWidth * preset.cropRect.w) / 2) * 2);
    const height = Math.max(16, Math.floor((trackHeight * preset.cropRect.h) / 2) * 2);
    return {
      left: Math.min(left, Math.max(0, trackWidth - width)),
      top: Math.min(top, Math.max(0, trackHeight - height)),
      width: Math.min(width, trackWidth),
      height: Math.min(height, trackHeight),
    };
  }

  const aspect = preset?.aspectCrop;
  if (!aspect || aspect === 'original') return undefined;
  const targetRatio =
    aspect === '9:16'
      ? 9 / 16
      : aspect === '1:1'
      ? 1
      : aspect === '4:5'
      ? 4 / 5
      : aspect === '16:9'
      ? 16 / 9
      : null;
  if (!targetRatio) return undefined;

  const srcRatio = trackWidth / trackHeight;
  let cw = trackWidth;
  let ch = trackHeight;
  if (srcRatio > targetRatio) {
    cw = Math.floor((trackHeight * targetRatio) / 2) * 2;
  } else {
    ch = Math.floor((trackWidth / targetRatio) / 2) * 2;
  }
  const left = Math.floor(((trackWidth - cw) / 2) / 2) * 2;
  const top = Math.floor(((trackHeight - ch) / 2) / 2) * 2;
  return { left, top, width: Math.max(16, cw), height: Math.max(16, ch) };
}

function buildCssToneFilter(preset?: PresetSettings): string {
  const adj = preset?.adjustments;
  if (!adj) return 'none';
  const parts: string[] = [];
  if (adj.exposure !== 0) {
    parts.push(`brightness(${(1 + adj.exposure / 100).toFixed(2)})`);
  }
  if (adj.contrast !== 0) {
    parts.push(`contrast(${(1 + adj.contrast / 100).toFixed(2)})`);
  }
  if (adj.saturation !== 0) {
    parts.push(`saturate(${(1 + adj.saturation / 100).toFixed(2)})`);
  }
  if (adj.blur >= 0.5) {
    parts.push(`blur(${adj.blur.toFixed(1)}px)`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

function parseAudioBitrateBps(label?: string): number | undefined {
  if (!label || label === 'original' || label === 'mute') return undefined;
  const kbps = parseInt(label.replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(kbps) && kbps > 0 ? kbps * 1000 : undefined;
}

/**
 * MP4 and MOV require AAC audio for broad cross-player compatibility (QuickTime, Safari,
 * hardware TVs/phones). When WebCodecs cannot produce AAC on a given OS/browser, Stator
 * prefers falling back to FFmpeg WASM rather than silently muxing Opus inside MP4.
 */
export function requiresAacAudioForContainer(targetFormat: string): boolean {
  const cleanTarget = (targetFormat || '')
    .toUpperCase()
    .split(' ')[0]
    .replace(/[^A-Z0-9]/g, '');
  return cleanTarget === 'MP4' || cleanTarget === 'MOV';
}

export function buildWebCodecsAudioOptions(
  targetFormat: string,
  preset?: PresetSettings,
  audioBitrateBps?: number
): { discard?: true; codec?: 'aac'; bitrate?: number } {
  if (preset?.videoAudioBitrate === 'mute') {
    return { discard: true };
  }
  const opts: { codec?: 'aac'; bitrate?: number } = {};
  if (requiresAacAudioForContainer(targetFormat)) {
    opts.codec = 'aac';
  }
  if (typeof audioBitrateBps === 'number' && audioBitrateBps > 0) {
    opts.bitrate = audioBitrateBps;
  }
  return opts;
}

/**
 * WebCodecs video transcoding powered by Mediabunny.
 * Throws `WebCodecsFallbackError` if the browser lacks compatible video/audio codec support
 * (for example, AAC encoding for MP4/MOV) or rejects any essential track, allowing the caller
 * to transparently fall back to FFmpeg WASM.
 */
export async function transcodeWithWebCodecs(
  file: File,
  targetFormat: string,
  onProgress: (
    progress: number,
    telemetry?: { speed?: string; eta?: string; workers?: number }
  ) => void,
  preset?: PresetSettings,
  signal?: AbortSignal,
  durationSeconds?: number
): Promise<WebCodecsTranscodeResult> {
  if (signal?.aborted) {
    throw new DOMException('Conversion cancelled by user', 'AbortError');
  }

  const startedAt = performance.now();
  const cleanTarget = (targetFormat || 'MP4').toUpperCase().split(' ')[0].replace(/[^A-Z0-9]/g, '');

  const mb = await import('mediabunny');
  const {
    Input,
    BlobSource,
    ALL_FORMATS,
    Output,
    BufferTarget,
    Mp4OutputFormat,
    WebMOutputFormat,
    MovOutputFormat,
    MkvOutputFormat,
    Conversion,
    QUALITY_HIGH,
    QUALITY_MEDIUM,
    QUALITY_LOW,
  } = mb;

  let input: InstanceType<typeof Input> | null = null;
  let logoBitmap: ImageBitmap | null = null;

  try {
    ffmpegManager.pushEngineLog(
      'webcodecs',
      'info',
      `Initializing Mediabunny WebCodecs pipeline for ${file.name} → ${cleanTarget}`
    );

    input = new Input({
      source: new BlobSource(file),
      formats: ALL_FORMATS,
    });

    const format =
      cleanTarget === 'WEBM'
        ? new WebMOutputFormat()
        : cleanTarget === 'MOV'
        ? new MovOutputFormat()
        : cleanTarget === 'MKV'
        ? new MkvOutputFormat()
        : new Mp4OutputFormat({ fastStart: 'in-memory' });

    const bufferTarget = new BufferTarget();
    const output = new Output({
      format,
      target: bufferTarget,
    });

    const resolvedDuration =
      durationSeconds && durationSeconds > 0
        ? durationSeconds
        : await input.computeDuration().catch(() => undefined);

    let adaptiveVideoBitrateBps: number | undefined;
    let adaptiveAudioBitrateLabel: string | undefined;
    let adaptiveResolution: PresetSettings['videoResolution'] | undefined;

    if (
      typeof preset?.targetMaxSizeMb === 'number' &&
      preset.targetMaxSizeMb > 0 &&
      typeof resolvedDuration === 'number' &&
      resolvedDuration > 0
    ) {
      const budget = computeAdaptiveVideoBudget(preset.targetMaxSizeMb, resolvedDuration, {
        trimStart: preset.trimStart,
        trimEnd: preset.trimEnd,
        playbackSpeed: preset.playbackSpeed,
        audioMuted: preset.videoAudioBitrate === 'mute',
        requestedAudioBitrate:
          preset.videoAudioBitrate && preset.videoAudioBitrate !== 'original'
            ? preset.videoAudioBitrate
            : preset.audioBitrate,
        requestedResolution: preset.videoResolution,
      });
      adaptiveVideoBitrateBps = budget.videoBitrateKbps * 1000;
      if (budget.audioBitrateLabel !== 'mute') {
        adaptiveAudioBitrateLabel = budget.audioBitrateLabel;
      }
      if (
        budget.downscaleResolution &&
        (!preset.videoResolution || preset.videoResolution === 'original')
      ) {
        adaptiveResolution = budget.downscaleResolution;
      }
    }

    const cssFilter = buildCssToneFilter(preset);
    const wmActive = hasActiveWatermark(preset?.watermark);
    if (wmActive && preset?.watermark?.logoDataUrl) {
      logoBitmap = await loadWatermarkLogoBitmap(preset.watermark.logoDataUrl);
    }

    const needsFrameProcess = cssFilter !== 'none' || wmActive;
    let processCanvas: OffscreenCanvas | HTMLCanvasElement | null = null;
    let processCtx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;

    const qualitySetting = adaptiveVideoBitrateBps
      ? adaptiveVideoBitrateBps
      : preset?.videoBitrate === 'compact'
      ? QUALITY_LOW
      : preset?.videoBitrate === 'balanced'
      ? QUALITY_MEDIUM
      : QUALITY_HIGH;

    const fpsValue =
      preset?.fpsLimiter && preset.fpsLimiter !== 'original'
        ? parseInt(preset.fpsLimiter, 10)
        : undefined;

    const resBox = getResolutionBox(adaptiveResolution || preset?.videoResolution);

    const trim: { start?: number; end?: number } | undefined =
      (typeof preset?.trimStart === 'number' && preset.trimStart > 0) ||
      (typeof preset?.trimEnd === 'number' && preset.trimEnd > (preset?.trimStart || 0))
        ? {
            start: typeof preset?.trimStart === 'number' && preset.trimStart > 0 ? preset.trimStart : undefined,
            end:
              typeof preset?.trimEnd === 'number' && preset.trimEnd > (preset?.trimStart || 0)
                ? preset.trimEnd
                : undefined,
          }
        : undefined;

    const audioBitrateBps = parseAudioBitrateBps(
      adaptiveAudioBitrateLabel ||
        (preset?.videoAudioBitrate && preset.videoAudioBitrate !== 'original'
          ? preset.videoAudioBitrate
          : undefined)
    );

    const audioOptions = buildWebCodecsAudioOptions(cleanTarget, preset, audioBitrateBps);

    const conversion = await Conversion.init({
      input,
      output,
      trim,
      tags: preset?.stripMetadata ? {} : undefined,
      showWarnings: false,
      video: (track) => {
        const crop = computeCropRectForTrack(
          track.displayWidth || track.codedWidth || 1280,
          track.displayHeight || track.codedHeight || 720,
          preset
        );

        const videoOpts: any = {
          rotate: preset?.rotation || 0,
          flip: Boolean(preset?.flipH),
          allowTransformationMetadata: !needsFrameProcess && !crop,
          crop,
          frameRate: Number.isFinite(fpsValue) ? fpsValue : undefined,
          bitrate: qualitySetting,
          hardwareAcceleration: 'no-preference',
        };

        if (resBox) {
          videoOpts.width = resBox.width;
          videoOpts.height = resBox.height;
          videoOpts.fit = 'contain';
        }

        if (needsFrameProcess) {
          videoOpts.process = (sample: any) => {
            const w = Math.max(2, sample.displayWidth || sample.codedWidth || 640);
            const h = Math.max(2, sample.displayHeight || sample.codedHeight || 360);
            if (!processCanvas || processCanvas.width !== w || processCanvas.height !== h) {
              processCanvas =
                typeof OffscreenCanvas !== 'undefined'
                  ? new OffscreenCanvas(w, h)
                  : Object.assign(document.createElement('canvas'), { width: w, height: h });
              processCtx = processCanvas.getContext('2d') as any;
            }
            if (!processCtx || !processCanvas) return sample;
            processCtx.save();
            processCtx.clearRect(0, 0, w, h);
            processCtx.filter = cssFilter;
            sample.draw(processCtx, 0, 0, w, h);
            processCtx.restore();
            if (wmActive && preset?.watermark) {
              drawWatermarkLayer(processCtx as any, w, h, preset.watermark, logoBitmap);
            }
            return processCanvas;
          };
        }

        return videoOpts;
      },
      audio: audioOptions,
    });

    const discardedCoreTrack = conversion.discardedTracks.find(
      (d) =>
        d.track.type === 'video' ||
        (d.track.type === 'audio' && preset?.videoAudioBitrate !== 'mute')
    );
    if (!conversion.isValid || discardedCoreTrack) {
      const reasons = conversion.discardedTracks
        .map((d) => `${d.track.type}:${d.reason}`)
        .join(', ');
      const aacNote =
        discardedCoreTrack?.track.type === 'audio' &&
        discardedCoreTrack.reason === 'no_encodable_target_codec' &&
        requiresAacAudioForContainer(cleanTarget)
          ? ` (browser WebCodecs cannot encode AAC for ${cleanTarget})`
          : '';
      const msg = `WebCodecs cannot satisfy compatible tracks${aacNote} (${reasons || 'unsupported codec'}). Falling back to FFmpeg WASM.`;
      ffmpegManager.pushEngineLog('webcodecs', 'warn', msg);
      throw new WebCodecsFallbackError(msg);
    }

    const onAbort = () => {
      void conversion.cancel();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    conversion.onProgress = (progress: number) => {
      if (signal?.aborted) return;
      const pct = Math.max(1, Math.min(99, Math.round(progress * 100)));
      onProgress(pct, {
        speed: 'WebCodecs',
        eta: pct >= 95 ? 'Muxing…' : `${100 - pct}% left`,
        workers: 1,
      });
    };

    try {
      await conversion.execute();
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }

    if (signal?.aborted) {
      throw new DOMException('Conversion cancelled by user', 'AbortError');
    }

    const outBuffer = bufferTarget.buffer;
    if (!outBuffer || outBuffer.byteLength === 0) {
      throw new WebCodecsFallbackError('WebCodecs muxer produced an empty buffer.');
    }

    const mime = getTargetMimeForFormat(cleanTarget);
    const blob = new Blob([outBuffer], { type: mime });
    const check = await verifyOutputBlob(blob, cleanTarget);
    if (!check.ok) {
      throw new WebCodecsFallbackError(check.error || 'WebCodecs output verification failed.');
    }

    const hasUtilizedAudio = conversion.utilizedTracks.some((t) => t.type === 'audio');
    const resolvedAudioCodec =
      preset?.videoAudioBitrate === 'mute'
        ? 'Muted'
        : !hasUtilizedAudio
        ? 'None'
        : cleanTarget === 'WEBM'
        ? 'Opus'
        : requiresAacAudioForContainer(cleanTarget)
        ? 'AAC'
        : (await mb.canEncodeAudio('aac').catch(() => false))
        ? 'AAC'
        : 'Opus';

    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
    const { badge } = calculateReductionBadge(file.size, blob.size);
    const outputName = buildOutputFilename(file.name, cleanTarget);
    const streamMetadata: StreamMetadataSummary = {
      videoCodec: cleanTarget === 'WEBM' ? 'VP9 / WebCodecs' : 'H.264 / WebCodecs',
      audioCodec: resolvedAudioCodec,
      resolution: adaptiveResolution || preset?.videoResolution || 'Source',
      fps: preset?.fpsLimiter !== 'original' ? preset?.fpsLimiter : undefined,
      bitrate: adaptiveVideoBitrateBps ? `${Math.round(adaptiveVideoBitrateBps / 1000)}k` : undefined,
    };

    ffmpegManager.pushEngineLog(
      'webcodecs',
      'info',
      `WebCodecs completed ${outputName} (${(blob.size / 1024).toFixed(1)} KB) in ${elapsedSec}s`
    );

    return {
      blob,
      url: URL.createObjectURL(blob),
      sizeBytes: blob.size,
      duration: `${elapsedSec}s`,
      outputName,
      reductionBadge: badge,
      streamMetadata,
      engineUsed: 'webcodecs',
    };
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) {
      throw new DOMException('Conversion cancelled by user', 'AbortError');
    }
    if (err instanceof WebCodecsFallbackError) {
      throw err;
    }
    const reason = err?.message || 'WebCodecs hardware encode failed';
    ffmpegManager.pushEngineLog('webcodecs', 'warn', `WebCodecs error: ${reason}. Falling back to FFmpeg WASM.`);
    throw new WebCodecsFallbackError(reason);
  } finally {
    logoBitmap?.close();
    try {
      input?.dispose?.();
    } catch {
      // ignore dispose errors
    }
  }
}
