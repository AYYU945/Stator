import { PresetSettings, StreamMetadataSummary } from '../types/queue.ts';
import { hasActiveWatermark } from './watermarkRenderer.ts';
import { computeAdaptiveVideoBudget } from './compressionEngine.ts';
import { sanitizeFfmpegColor } from './mediaSecurity.ts';

export interface BuildFFmpegArgsInput {
  inputName: string;
  outputName: string;
  inputExt: string;
  targetFormat: string;
  preset?: PresetSettings;
  threads: number;
  durationSeconds?: number;
}

export interface BuiltFFmpegArgs {
  remuxArgs: string[] | null;
  transcodeArgs: string[];
  isAudioOnly: boolean;
  targetBitrateKbps?: number;
}

function getAspectCropFilter(
  aspectCrop?: PresetSettings['aspectCrop'],
  cropRect?: PresetSettings['cropRect']
): string {
  if (cropRect && cropRect.w > 0.02 && cropRect.h > 0.02 && (cropRect.w < 0.99 || cropRect.h < 0.99)) {
    const x = Math.max(0, Math.min(0.98, cropRect.x)).toFixed(4);
    const y = Math.max(0, Math.min(0.98, cropRect.y)).toFixed(4);
    const w = Math.max(0.02, Math.min(1, cropRect.w)).toFixed(4);
    const h = Math.max(0.02, Math.min(1, cropRect.h)).toFixed(4);
    return `crop='trunc(iw*${w}/2)*2':'trunc(ih*${h}/2)*2':'trunc(iw*${x}/2)*2':'trunc(ih*${y}/2)*2'`;
  }
  switch (aspectCrop) {
    case '9:16':
      return "crop='trunc(min(iw,ih*9/16)/2)*2':'trunc(min(ih,iw*16/9)/2)*2'";
    case '1:1':
      return "crop='trunc(min(iw,ih)/2)*2':'trunc(min(iw,ih)/2)*2'";
    case '4:5':
      return "crop='trunc(min(iw,ih*4/5)/2)*2':'trunc(min(ih,iw*5/4)/2)*2'";
    case '16:9':
      return "crop='trunc(min(iw,ih*16/9)/2)*2':'trunc(min(ih,iw*9/16)/2)*2'";
    default:
      return '';
  }
}

function getRotationFilters(
  rotation?: PresetSettings['rotation'],
  flipH?: boolean,
  flipV?: boolean,
  customAngle?: number,
  rotateFillColor?: string
): string[] {
  const filters: string[] = [];
  if (rotation === 90) filters.push('transpose=1');
  else if (rotation === 180) filters.push('hflip', 'vflip');
  else if (rotation === 270) filters.push('transpose=2');
  if (flipH) filters.push('hflip');
  if (flipV) filters.push('vflip');
  if (typeof customAngle === 'number' && Number.isFinite(customAngle) && Math.abs(customAngle) >= 0.5) {
    const clampedAngle = Math.max(-360, Math.min(360, customAngle));
    const rad = ((clampedAngle * Math.PI) / 180).toFixed(4);
    const fill = sanitizeFfmpegColor(rotateFillColor, 'black@0');
    filters.push(`rotate=${rad}:fillcolor=${fill}`);
  }
  return filters;
}

function getScaleFilter(resolution?: PresetSettings['videoResolution']): string {
  switch (resolution) {
    case '4K':
      return 'scale=3840:2160:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2';
    case '2K':
      return 'scale=2560:1440:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2';
    case '1080p':
      return 'scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2';
    case '720p':
      return 'scale=1280:720:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2';
    case '480p':
      return 'scale=854:480:force_original_aspect_ratio=decrease:flags=lanczos,pad=ceil(iw/2)*2:ceil(ih/2)*2';
    default:
      return '';
  }
}

export function getVideoToneFilters(preset?: PresetSettings): string[] {
  const adj = preset?.adjustments;
  const fx = preset?.effects;
  const filters: string[] = [];

  if (adj) {
    if (adj.exposure !== 0 || adj.contrast !== 0 || adj.saturation !== 0) {
      const brightness = Math.max(-0.5, Math.min(0.5, adj.exposure / 200)).toFixed(2);
      const contrast = Math.max(0.2, Math.min(2.0, 1 + adj.contrast / 100)).toFixed(2);
      const saturation = Math.max(0, Math.min(2.5, 1 + adj.saturation / 100)).toFixed(2);
      filters.push(`eq=brightness=${brightness}:contrast=${contrast}:saturation=${saturation}`);
    }

    if (Math.abs(adj.temperature) >= 1) {
      const shift = Math.max(-0.35, Math.min(0.35, (adj.temperature / 100) * 0.25));
      const rs = shift.toFixed(3);
      const bs = (-shift).toFixed(3);
      filters.push(`colorbalance=rs=${rs}:rm=${rs}:bs=${bs}:bm=${bs}`);
    }

    if (adj.sharpen >= 1) {
      const amount = Math.min(1.5, (adj.sharpen / 100) * 1.25).toFixed(2);
      filters.push(`unsharp=5:5:${amount}:5:5:0`);
    }

    if (adj.blur >= 0.5) {
      const radius = Math.max(1, Math.min(8, Math.round(adj.blur)));
      filters.push(`boxblur=${radius}:1`);
    }
  }

  if (fx) {
    if (fx.colorMode === 'grayscale') {
      filters.push('hue=s=0');
    } else if (fx.colorMode === 'sepia') {
      filters.push('colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131');
    } else if (fx.colorMode === 'monochrome') {
      filters.push('hue=s=0,eq=contrast=2.5');
    } else if (fx.colorMode === 'invert') {
      filters.push('negate');
    }

    if (Math.abs(fx.hueRotate || 0) >= 1) {
      filters.push(`hue=h=${Math.round(fx.hueRotate)}`);
    }

    if (fx.stylePreset === 'vintage') {
      filters.push('curves=vintage');
    } else if (fx.stylePreset === 'noir') {
      filters.push('hue=s=0,eq=contrast=1.45:brightness=-0.04');
    } else if (fx.stylePreset === 'lomo') {
      filters.push('eq=contrast=1.35:saturation=1.35');
    } else if (fx.stylePreset === 'polaroid') {
      filters.push('eq=brightness=0.06:contrast=0.95,colorbalance=rs=0.08:gs=0.03:bs=-0.05');
    }

    if ((fx.noiseAmount || 0) >= 2) {
      const strength = Math.max(2, Math.min(40, Math.round((fx.noiseAmount / 100) * 35)));
      filters.push(`noise=alls=${strength}:allf=t+u`);
    }

    if ((fx.borderWidthPx || 0) > 0) {
      const bw = Math.max(1, Math.min(80, Math.round(fx.borderWidthPx)));
      const color = sanitizeFfmpegColor(fx.borderColor, '0xFFFFFF');
      filters.push(`pad=iw+${bw * 2}:ih+${bw * 2}:${bw}:${bw}:${color}`);
    }
  }

  return filters;
}

function buildAtempoChain(speed: number): string[] {
  if (!Number.isFinite(speed) || Math.abs(speed - 1) < 0.01) return [];
  const clamped = Math.max(0.25, Math.min(4.0, speed));
  if (clamped > 2.0) {
    return ['atempo=2.0', `atempo=${(clamped / 2.0).toFixed(2)}`];
  }
  if (clamped >= 0.5) {
    return [`atempo=${clamped.toFixed(2)}`];
  }
  return ['atempo=0.5', `atempo=${(clamped / 0.5).toFixed(2)}`];
}

function buildAudioFilterChain(preset?: PresetSettings, durationSeconds?: number): string[] {
  const filters: string[] = [];

  if (preset?.noiseReduce) {
    filters.push('highpass=f=85,lowpass=f=14000');
  }
  if (preset?.normalizeAudio) {
    filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  if (preset?.removeSilence) {
    filters.push(
      'silenceremove=start_periods=1:start_silence=0.15:start_threshold=-50dB:stop_periods=-1:stop_duration=0.45:stop_threshold=-50dB'
    );
  }
  if (preset?.eqPreset === 'voice') {
    filters.push('equalizer=f=2800:t=q:w=1.2:g=3.5');
  } else if (preset?.eqPreset === 'bass') {
    filters.push('equalizer=f=90:t=q:w=1.0:g=4.5');
  } else if (preset?.eqPreset === 'treble') {
    filters.push('equalizer=f=7500:t=q:w=1.0:g=4.0');
  }
  if (preset?.dynamicCompress) {
    filters.push('acompressor=threshold=-20dB:ratio=3:attack=10:release=120');
  }
  if (typeof preset?.volumePercent === 'number' && preset.volumePercent !== 100) {
    const vol = Math.max(0, Math.min(2, preset.volumePercent / 100)).toFixed(2);
    filters.push(`volume=${vol}`);
  }
  if (typeof preset?.audioFadeInSec === 'number' && preset.audioFadeInSec > 0) {
    filters.push(`afade=t=in:st=0:d=${preset.audioFadeInSec.toFixed(2)}`);
  }
  if (
    typeof preset?.audioFadeOutSec === 'number' &&
    preset.audioFadeOutSec > 0 &&
    typeof durationSeconds === 'number' &&
    durationSeconds > preset.audioFadeOutSec
  ) {
    const effectiveEnd =
      typeof preset.trimEnd === 'number' && preset.trimEnd > (preset.trimStart || 0)
        ? preset.trimEnd - (preset.trimStart || 0)
        : durationSeconds - (preset.trimStart || 0);
    const fadeStart = Math.max(0, effectiveEnd - preset.audioFadeOutSec);
    filters.push(`afade=t=out:st=${fadeStart.toFixed(2)}:d=${preset.audioFadeOutSec.toFixed(2)}`);
  }
  if (typeof preset?.playbackSpeed === 'number' && Math.abs(preset.playbackSpeed - 1) >= 0.01) {
    filters.push(...buildAtempoChain(preset.playbackSpeed));
  }
  if (preset?.reversePlayback) {
    filters.push('areverse');
  }

  return filters;
}

function parseKbps(bitrateStr?: string): number {
  if (!bitrateStr || bitrateStr === 'original' || bitrateStr === 'mute') return 192;
  const num = parseInt(bitrateStr.replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(num) && num > 0 ? num : 192;
}

/**
 * Pure FFmpeg CLI argument generator (unit-testable, zero global state).
 * Never silently drops requested trim, crop, rotation, speed, tone, audio processing, or metadata flags.
 */
export function buildFFmpegTranscodeArgs(input: BuildFFmpegArgsInput): BuiltFFmpegArgs {
  const { inputName, outputName, inputExt, targetFormat, preset, threads, durationSeconds } = input;
  const cleanTarget = targetFormat.toUpperCase().split(' ')[0].replace(/[^A-Z0-9]/g, '');
  const normInputExt = inputExt.toLowerCase();
  const normTargetExt = cleanTarget.toLowerCase();

  const trimArgs: string[] = [];
  if (typeof preset?.trimStart === 'number' && preset.trimStart > 0) {
    trimArgs.push('-ss', preset.trimStart.toString());
  }
  if (
    typeof preset?.trimEnd === 'number' &&
    preset.trimEnd > 0 &&
    preset.trimEnd > (preset.trimStart || 0)
  ) {
    trimArgs.push('-to', preset.trimEnd.toString());
  }

  const metadataArgs: string[] = preset?.stripMetadata ? ['-map_metadata', '-1'] : [];
  if (!preset?.stripMetadata) {
    if (preset?.audioMetaTitle?.trim()) metadataArgs.push('-metadata', `title=${preset.audioMetaTitle.trim()}`);
    if (preset?.audioMetaArtist?.trim()) metadataArgs.push('-metadata', `artist=${preset.audioMetaArtist.trim()}`);
    if (preset?.audioMetaAlbum?.trim()) metadataArgs.push('-metadata', `album=${preset.audioMetaAlbum.trim()}`);
  }

  const rotFilters = getRotationFilters(
    preset?.rotation,
    preset?.flipH,
    preset?.flipV,
    preset?.customAngle,
    preset?.rotateFillColor
  );
  const aspectCropFilter = getAspectCropFilter(preset?.aspectCrop, preset?.cropRect);
  const toneFilters = getVideoToneFilters(preset);
  const speedFilter =
    typeof preset?.playbackSpeed === 'number' && Math.abs(preset.playbackSpeed - 1) >= 0.01
      ? `setpts=PTS/${Math.max(0.25, Math.min(4.0, preset.playbackSpeed)).toFixed(2)}`
      : '';
  const reverseVideoFilter = preset?.reversePlayback ? 'reverse' : '';

  const audioBitrate = preset?.audioBitrate || '192k';
  const channelArgs: string[] = [];
  if (preset?.audioChannels === 'mono') {
    channelArgs.push('-ac', '1');
  } else if (preset?.audioChannels === 'stereo') {
    channelArgs.push('-ac', '2');
  }

  const sampleRateArgs: string[] =
    preset?.audioSampleRate && preset.audioSampleRate !== 'original'
      ? ['-ar', preset.audioSampleRate]
      : [];

  const audioFilters = buildAudioFilterChain(preset, durationSeconds);
  const audioFilterArgs: string[] = audioFilters.length > 0 ? ['-af', audioFilters.join(',')] : [];

  const threadArgs = ['-threads', Math.max(1, Math.min(8, threads || 4)).toString()];

  const isAudioTarget = ['MP3', 'AAC', 'FLAC', 'OGG', 'WAV'].includes(cleanTarget);
  const isAnimImageTarget = ['GIF', 'APNG', 'WEBP', 'AVIF'].includes(cleanTarget);

  let targetBitrateKbps: number | undefined;
  let adaptiveAudioBitrate: string | undefined;
  let adaptiveResolution: PresetSettings['videoResolution'] | undefined;

  if (
    !isAudioTarget &&
    !isAnimImageTarget &&
    typeof preset?.targetMaxSizeMb === 'number' &&
    preset.targetMaxSizeMb > 0 &&
    typeof durationSeconds === 'number' &&
    durationSeconds > 0
  ) {
    const budget = computeAdaptiveVideoBudget(preset.targetMaxSizeMb, durationSeconds, {
      trimStart: preset.trimStart,
      trimEnd: preset.trimEnd,
      playbackSpeed: preset.playbackSpeed,
      audioMuted: preset.videoAudioBitrate === 'mute',
      requestedAudioBitrate:
        preset.videoAudioBitrate && preset.videoAudioBitrate !== 'original'
          ? preset.videoAudioBitrate
          : audioBitrate,
      requestedResolution: preset.videoResolution,
    });
    targetBitrateKbps = budget.videoBitrateKbps;
    if (budget.audioBitrateLabel !== 'mute') {
      adaptiveAudioBitrate = budget.audioBitrateLabel;
    }
    if (budget.downscaleResolution && (!preset.videoResolution || preset.videoResolution === 'original')) {
      adaptiveResolution = budget.downscaleResolution;
    }
  }

  const effectiveVideoResolution = adaptiveResolution || preset?.videoResolution;
  const videoScaleFilter = getScaleFilter(effectiveVideoResolution);

  const cleanupFilters: string[] = [];
  if (preset?.videoDeinterlace) cleanupFilters.push('yadif');
  if (preset?.videoStabilize) cleanupFilters.push('deshake');

  const combinedVideoFilter = [
    ...cleanupFilters,
    ...rotFilters,
    aspectCropFilter,
    videoScaleFilter,
    ...toneFilters,
    speedFilter,
    reverseVideoFilter,
  ]
    .filter(Boolean)
    .join(',');

  const hasVideoTransform = Boolean(
    trimArgs.length > 0 ||
      combinedVideoFilter ||
      targetBitrateKbps !== undefined ||
      hasActiveWatermark(preset?.watermark) ||
      preset?.burnSubtitles ||
      (preset?.fpsLimiter && preset.fpsLimiter !== 'original') ||
      preset?.videoBitrate === 'balanced' ||
      preset?.videoBitrate === 'compact'
  );

  const hasAudioTransform = Boolean(
    audioFilters.length > 0 ||
      sampleRateArgs.length > 0 ||
      preset?.videoAudioBitrate === 'mute' ||
      (preset?.videoAudioBitrate && preset.videoAudioBitrate !== 'original') ||
      (preset?.audioChannels && preset.audioChannels !== 'stereo') ||
      (preset?.audioBitrate && preset.audioBitrate !== '192k')
  );

  const canRemux =
    !isAudioTarget &&
    !isAnimImageTarget &&
    !hasVideoTransform &&
    !hasAudioTransform &&
    (((normInputExt === 'mkv' || normInputExt === 'mov' || normInputExt === 'm4v') &&
      normTargetExt === 'mp4') ||
      (normInputExt === 'webm' && normTargetExt === 'mkv') ||
      ((normInputExt === 'mp4' || normInputExt === 'mov') && normTargetExt === 'mkv'));

  const remuxArgs = canRemux ? ['-i', inputName, '-c', 'copy', ...metadataArgs, outputName] : null;

  if (isAnimImageTarget) {
    let scaleH = '480';
    if (preset?.videoResolution === '4K') scaleH = '2160';
    else if (preset?.videoResolution === '2K') scaleH = '1440';
    else if (preset?.videoResolution === '1080p') scaleH = '1080';
    else if (preset?.videoResolution === '720p') scaleH = '720';
    else if (preset?.videoResolution === 'original' && ['gif', 'webp', 'apng', 'png'].includes(normInputExt)) {
      scaleH = 'ih';
    }

    const fps =
      preset?.gifFps ||
      (preset?.fpsLimiter !== 'original' && preset?.fpsLimiter ? preset.fpsLimiter : '15');
    const loopCount = Math.max(0, Math.min(99, Math.round(preset?.gifLoopCount ?? 0)));
    const frameDropFilter =
      preset?.gifFrameDrop === 'every2'
        ? "select='not(mod(n,2))',setpts=N/FRAME_RATE/TB"
        : preset?.gifFrameDrop === 'every3'
        ? "select='not(mod(n,3))',setpts=N/FRAME_RATE/TB"
        : preset?.gifFrameDrop === 'every4'
        ? "select='not(mod(n,4))',setpts=N/FRAME_RATE/TB"
        : '';

    const scaleExpr = scaleH === 'ih' ? '' : `scale=-2:${scaleH}:flags=lanczos`;
    const baseChainParts = [
      `fps=${fps}`,
      frameDropFilter || null,
      ...rotFilters,
      aspectCropFilter || null,
      ...toneFilters,
      speedFilter || null,
      scaleExpr || null,
      preset?.gifLoopMode === 'reverse' || preset?.reversePlayback ? 'reverse' : null,
    ].filter(Boolean);
    const baseChain = baseChainParts.join(',');

    if (cleanTarget === 'GIF') {
      const maxColors = Math.max(2, Math.min(256, Math.round(preset?.gifMaxColors ?? 256)));
      const dither = preset?.gifDither || 'sierra2_4a';
      const lossy = Math.max(0, Math.min(200, preset?.gifLossyLevel ?? 0));
      const bayerScale = lossy > 80 ? 1 : lossy > 30 ? 2 : 3;
      const ditherOpt =
        dither === 'none'
          ? 'dither=none'
          : dither === 'bayer'
          ? `dither=bayer:bayer_scale=${bayerScale}`
          : dither === 'floyd_steinberg'
          ? 'dither=floyd_steinberg'
          : 'dither=sierra2_4a';
      const diffOpt = preset?.gifTransparencyOpt !== false ? ':diff_mode=rectangle' : '';
      const statsMode = preset?.gifTransparencyOpt !== false ? 'stats_mode=diff' : 'stats_mode=full';
      const paletteSpec = `palettegen=max_colors=${maxColors}:reserve_transparent=1:${statsMode}`;
      const gifFilter =
        preset?.gifLoopMode === 'boomerang'
          ? `${baseChain},split[fwd][rev0];[rev0]reverse[rev];[fwd][rev]concat=n=2:v=1:a=0,split[s0][s1];[s0]${paletteSpec}[p];[s1][p]paletteuse=${ditherOpt}${diffOpt}`
          : `${baseChain},split[s0][s1];[s0]${paletteSpec}[p];[s1][p]paletteuse=${ditherOpt}${diffOpt}`;

      return {
        remuxArgs: null,
        transcodeArgs: [
          ...trimArgs,
          '-i',
          inputName,
          '-vf',
          gifFilter,
          '-loop',
          String(loopCount),
          ...metadataArgs,
          outputName,
        ],
        isAudioOnly: false,
      };
    }

    if (cleanTarget === 'APNG') {
      const apngFilter =
        preset?.gifLoopMode === 'boomerang'
          ? `${baseChain},split[fwd][rev0];[rev0]reverse[rev];[fwd][rev]concat=n=2:v=1:a=0`
          : baseChain;
      return {
        remuxArgs: null,
        transcodeArgs: [
          ...trimArgs,
          '-i',
          inputName,
          '-vf',
          apngFilter,
          '-f',
          'apng',
          '-plays',
          String(loopCount),
          ...metadataArgs,
          outputName,
        ],
        isAudioOnly: false,
      };
    }

    if (cleanTarget === 'WEBP') {
      const webpQ = Math.max(10, Math.min(100, Math.round(preset?.imageQuality ?? 80)));
      const webpFilter =
        preset?.gifLoopMode === 'boomerang'
          ? `${baseChain},split[fwd][rev0];[rev0]reverse[rev];[fwd][rev]concat=n=2:v=1:a=0`
          : baseChain;
      return {
        remuxArgs: null,
        transcodeArgs: [
          ...trimArgs,
          '-i',
          inputName,
          '-vf',
          webpFilter,
          '-c:v',
          'libwebp',
          '-lossless',
          '0',
          '-q:v',
          String(webpQ),
          '-loop',
          String(loopCount),
          '-an',
          ...metadataArgs,
          outputName,
        ],
        isAudioOnly: false,
      };
    }

    // Animated AVIF (AV1 sequence)
    const avifCrf = Math.max(18, Math.min(52, Math.round(63 - ((preset?.imageQuality ?? 75) / 100) * 40)));
    const avifFilter =
      preset?.gifLoopMode === 'boomerang'
        ? `${baseChain},split[fwd][rev0];[rev0]reverse[rev];[fwd][rev]concat=n=2:v=1:a=0,format=yuv420p`
        : `${baseChain},format=yuv420p`;
    return {
      remuxArgs: null,
      transcodeArgs: [
        ...trimArgs,
        '-i',
        inputName,
        '-vf',
        avifFilter,
        '-c:v',
        'libaom-av1',
        '-crf',
        String(avifCrf),
        '-cpu-used',
        '6',
        '-still-picture',
        '0',
        '-an',
        ...metadataArgs,
        outputName,
      ],
      isAudioOnly: false,
    };
  }

  if (isAudioTarget) {
    if (cleanTarget === 'MP3') {
      const bitrateArgs = audioBitrate ? ['-b:a', audioBitrate] : ['-q:a', '2'];
      return {
        remuxArgs: null,
        transcodeArgs: [
          ...trimArgs,
          '-i',
          inputName,
          '-vn',
          ...audioFilterArgs,
          '-c:a',
          'libmp3lame',
          ...bitrateArgs,
          ...channelArgs,
          ...sampleRateArgs,
          ...metadataArgs,
          outputName,
        ],
        isAudioOnly: true,
      };
    }
    if (cleanTarget === 'AAC') {
      if (
        (normInputExt === 'm4a' || normInputExt === 'aac') &&
        trimArgs.length === 0 &&
        audioFilters.length === 0 &&
        sampleRateArgs.length === 0 &&
        channelArgs.length === 0
      ) {
        return {
          remuxArgs: null,
          transcodeArgs: ['-i', inputName, '-vn', '-c:a', 'copy', ...metadataArgs, outputName],
          isAudioOnly: true,
        };
      }
      return {
        remuxArgs: null,
        transcodeArgs: [
          ...trimArgs,
          '-i',
          inputName,
          '-vn',
          ...audioFilterArgs,
          '-c:a',
          'aac',
          '-b:a',
          audioBitrate,
          ...channelArgs,
          ...sampleRateArgs,
          ...metadataArgs,
          outputName,
        ],
        isAudioOnly: true,
      };
    }
    if (cleanTarget === 'FLAC') {
      return {
        remuxArgs: null,
        transcodeArgs: [
          ...trimArgs,
          '-i',
          inputName,
          '-vn',
          ...audioFilterArgs,
          '-c:a',
          'flac',
          ...channelArgs,
          ...sampleRateArgs,
          ...metadataArgs,
          outputName,
        ],
        isAudioOnly: true,
      };
    }
    if (cleanTarget === 'OGG') {
      return {
        remuxArgs: null,
        transcodeArgs: [
          ...trimArgs,
          '-i',
          inputName,
          '-vn',
          ...audioFilterArgs,
          '-c:a',
          'libvorbis',
          '-b:a',
          audioBitrate,
          ...channelArgs,
          ...sampleRateArgs,
          ...metadataArgs,
          outputName,
        ],
        isAudioOnly: true,
      };
    }
    return {
      remuxArgs: null,
      transcodeArgs: [
        ...trimArgs,
        '-i',
        inputName,
        '-vn',
        ...audioFilterArgs,
        '-c:a',
        'pcm_s16le',
        ...channelArgs,
        ...sampleRateArgs,
        ...metadataArgs,
        outputName,
      ],
      isAudioOnly: true,
    };
  }

  // Video outputs (MP4, MOV, MKV, WEBM, AVI)
  const crf =
    preset?.videoBitrate === 'lossless'
      ? '0'
      : preset?.videoBitrate === 'balanced'
      ? '23'
      : preset?.videoBitrate === 'compact'
      ? '28'
      : '18';

  const args: string[] = [...trimArgs, '-i', inputName, ...threadArgs];
  if (combinedVideoFilter) {
    args.push('-vf', combinedVideoFilter);
  }
  if (preset?.fpsLimiter && preset.fpsLimiter !== 'original') {
    args.push('-r', preset.fpsLimiter);
  }

  if (cleanTarget === 'WEBM') {
    if (targetBitrateKbps) {
      args.push(
        '-c:v',
        'libvpx-vp9',
        '-b:v',
        `${targetBitrateKbps}k`,
        '-maxrate',
        `${Math.round(targetBitrateKbps * 1.25)}k`,
        '-bufsize',
        `${targetBitrateKbps * 2}k`
      );
    } else {
      args.push('-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0');
    }
    if (preset?.videoAudioBitrate === 'mute') {
      args.push('-an');
    } else {
      if (audioFilterArgs.length) args.push(...audioFilterArgs);
      args.push(
        '-c:a',
        'libopus',
        '-b:a',
        preset?.videoAudioBitrate && preset.videoAudioBitrate !== 'original'
          ? preset.videoAudioBitrate
          : '128k'
      );
    }
  } else if (cleanTarget === 'AVI') {
    args.push('-c:v', 'mpeg4', '-vtag', 'xvid');
    if (targetBitrateKbps) {
      args.push('-b:v', `${targetBitrateKbps}k`);
    }
    if (preset?.videoAudioBitrate === 'mute') {
      args.push('-an');
    } else {
      if (audioFilterArgs.length) args.push(...audioFilterArgs);
      const ab =
        preset?.videoAudioBitrate && preset.videoAudioBitrate !== 'original'
          ? preset.videoAudioBitrate
          : '192k';
      args.push('-c:a', 'libmp3lame', '-b:a', ab);
    }
  } else {
    args.push('-c:v', 'libx264', '-preset', 'fast');
    if (targetBitrateKbps) {
      args.push(
        '-b:v',
        `${targetBitrateKbps}k`,
        '-maxrate',
        `${Math.round(targetBitrateKbps * 1.2)}k`,
        '-bufsize',
        `${targetBitrateKbps * 2}k`
      );
    } else {
      args.push('-crf', crf);
    }
    if (cleanTarget === 'MP4') {
      args.push('-tune', 'fastdecode');
    }
    args.push('-pix_fmt', 'yuv420p');

    const resolvedVideoAudioBitrate =
      adaptiveAudioBitrate ||
      (preset?.videoAudioBitrate && preset.videoAudioBitrate !== 'original'
        ? preset.videoAudioBitrate
        : audioBitrate);

    if (preset?.videoAudioBitrate === 'mute') {
      args.push('-an');
    } else if (audioFilterArgs.length > 0 || sampleRateArgs.length > 0) {
      args.push(
        ...audioFilterArgs,
        '-c:a',
        'aac',
        '-b:a',
        resolvedVideoAudioBitrate,
        ...sampleRateArgs
      );
    } else if (
      adaptiveAudioBitrate ||
      (preset?.videoAudioBitrate && preset.videoAudioBitrate !== 'original')
    ) {
      args.push('-c:a', 'aac', '-b:a', resolvedVideoAudioBitrate);
    } else if (
      cleanTarget === 'MP4' &&
      (normInputExt === 'mp4' || normInputExt === 'm4v' || normInputExt === 'mov' || normInputExt === 'mkv')
    ) {
      args.push('-c:a', 'copy');
    } else {
      args.push('-c:a', 'aac', '-b:a', audioBitrate);
    }
  }

  args.push(...metadataArgs, outputName);

  return {
    remuxArgs,
    transcodeArgs: args,
    isAudioOnly: false,
    targetBitrateKbps,
  };
}

/**
 * Builds a filter_complex normalization concat command for merging heterogeneous clips
 * with differing resolutions, codecs, frame rates, or audio sample rates.
 */
export function buildNormalizedConcatArgs(
  inputNames: string[],
  mode: 'video' | 'audio',
  targetExt: string,
  outputName: string,
  includeVideoAudio: boolean = true
): string[] {
  const inputs: string[] = [];
  inputNames.forEach((name) => {
    inputs.push('-i', name);
  });

  if (mode === 'audio') {
    const segs = inputNames
      .map((_, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`)
      .join(';');
    const refs = inputNames.map((_, i) => `[a${i}]`).join('');
    const filter = `${segs};${refs}concat=n=${inputNames.length}:v=0:a=1[aout]`;
    const audioCodec =
      targetExt === 'wav' ? 'pcm_s16le' : targetExt === 'flac' ? 'flac' : 'libmp3lame';
    return [
      ...inputs,
      '-filter_complex',
      filter,
      '-map',
      '[aout]',
      '-c:a',
      audioCodec,
      outputName,
    ];
  }

  if (includeVideoAudio) {
    const segs = inputNames
      .map(
        (_, i) =>
          `[${i}:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}];[${i}:a]aresample=48000,aformat=channel_layouts=stereo[a${i}]`
      )
      .join(';');
    const refs = inputNames.map((_, i) => `[v${i}][a${i}]`).join('');
    const filter = `${segs};${refs}concat=n=${inputNames.length}:v=1:a=1[vout][aout]`;
    return [
      ...inputs,
      '-filter_complex',
      filter,
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      outputName,
    ];
  }

  const segs = inputNames
    .map(
      (_, i) =>
        `[${i}:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${i}]`
    )
    .join(';');
  const refs = inputNames.map((_, i) => `[v${i}]`).join('');
  const filter = `${segs};${refs}concat=n=${inputNames.length}:v=1:a=0[vout]`;
  return [
    ...inputs,
    '-filter_complex',
    filter,
    '-map',
    '[vout]',
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-pix_fmt',
    'yuv420p',
    outputName,
  ];
}

export function computeTelemetryStats(
  fileBytes: number,
  progressFraction: number,
  elapsedMs: number
): { speed: string; eta: string } {
  if (progressFraction <= 0.02 || elapsedMs <= 200 || fileBytes <= 0) {
    return { speed: 'Initializing...', eta: 'Calculating...' };
  }
  const processedBytes = fileBytes * Math.min(1, progressFraction);
  const elapsedSec = elapsedMs / 1000;
  const bytesPerSec = processedBytes / elapsedSec;
  const speedStr =
    bytesPerSec >= 1024 * 1024
      ? `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
      : `${Math.max(1, Math.round(bytesPerSec / 1024))} KB/s`;

  const remainingFraction = Math.max(0, 1 - progressFraction);
  const etaSeconds = Math.max(0, Math.round((elapsedSec / progressFraction) * remainingFraction));
  const etaStr =
    etaSeconds >= 60
      ? `${Math.floor(etaSeconds / 60)}m ${etaSeconds % 60}s remaining`
      : `${etaSeconds}s remaining`;

  return { speed: speedStr, eta: etaStr };
}

export function parseFFmpegStreamMetadata(logLines: string[]): StreamMetadataSummary {
  const joined = logLines.join('\n');
  const summary: StreamMetadataSummary = {};

  const videoMatch = joined.match(/Stream #\d+:\d+.*?: Video:\s*([a-zA-Z0-9_]+)/i);
  if (videoMatch) {
    summary.videoCodec = videoMatch[1].toUpperCase();
  }
  const resMatch = joined.match(/Video:.*?,\s*(\d{2,5}x\d{2,5})/i);
  if (resMatch) {
    summary.resolution = resMatch[1];
  }
  const fpsMatch = joined.match(/Video:.*?(\d+(?:\.\d+)?)\s*fps/i);
  if (fpsMatch) {
    summary.fps = `${fpsMatch[1]} fps`;
  }

  const audioMatch = joined.match(/Stream #\d+:\d+.*?: Audio:\s*([a-zA-Z0-9_]+)/i);
  if (audioMatch) {
    summary.audioCodec = audioMatch[1].toUpperCase();
  }
  const srMatch = joined.match(/Audio:.*?(\d+)\s*Hz/i);
  if (srMatch) {
    summary.sampleRate = `${(parseInt(srMatch[1], 10) / 1000).toFixed(1).replace(/\.0$/, '')} kHz`;
  }
  const bitrateMatch = joined.match(/bitrate:\s*(\d+\s*kb\/s)/i);
  if (bitrateMatch) {
    summary.bitrate = bitrateMatch[1];
  }

  return summary;
}

export interface GifOptimizeArgsOptions {
  inputName: string;
  outputName: string;
  outputFormat: 'GIF' | 'WEBP' | 'APNG';
  maxColors: number; // 2..256
  lossyLevel: number; // 0..200
  dither: 'sierra2_4a' | 'floyd_steinberg' | 'bayer' | 'none';
  frameDrop: 'none' | 'every2' | 'every3' | 'every4';
  transparencyOpt: boolean;
  maxWidth?: number;
  loopCount?: number;
}

/**
 * Pure FFmpeg argument builder for the Ezgif-parity Animation Optimizer.
 */
export function buildGifOptimizeArgs(opts: GifOptimizeArgsOptions): string[] {
  const maxColors = Math.max(2, Math.min(256, Math.round(opts.maxColors || 128)));
  const lossy = Math.max(0, Math.min(200, Math.round(opts.lossyLevel || 0)));
  const loopCount = Math.max(0, Math.min(99, Math.round(opts.loopCount ?? 0)));

  const filters: string[] = [];
  if (opts.frameDrop === 'every2') {
    filters.push("select='not(mod(n,2))'", 'setpts=PTS/0.5');
  } else if (opts.frameDrop === 'every3') {
    filters.push("select='not(mod(n,3))'", 'setpts=PTS/0.6667');
  } else if (opts.frameDrop === 'every4') {
    filters.push("select='not(mod(n,4))'", 'setpts=PTS/0.75');
  }

  if (opts.maxWidth && opts.maxWidth >= 64) {
    const safeW = Math.floor(opts.maxWidth / 2) * 2;
    filters.push(`scale='min(${safeW},iw)':-2:flags=lanczos`);
  }

  // Mild spatial smoothing at higher lossy values shrinks LZW/inter-frame entropy meaningfully
  if (opts.outputFormat === 'GIF' && lossy >= 60) {
    const lumaSpatial = Math.min(3.0, (lossy / 200) * 2.4).toFixed(2);
    filters.push(`hqdn3d=${lumaSpatial}:${lumaSpatial}:1:1`);
  }

  const baseChain = filters.join(',');

  if (opts.outputFormat === 'WEBP') {
    const q = Math.max(15, Math.min(98, Math.round(92 - (lossy / 200) * 65)));
    const args = ['-i', opts.inputName];
    if (baseChain) args.push('-vf', baseChain);
    args.push('-c:v', 'libwebp', '-lossless', '0', '-q:v', String(q), '-loop', String(loopCount), opts.outputName);
    return args;
  }

  if (opts.outputFormat === 'APNG') {
    const args = ['-i', opts.inputName];
    if (baseChain) args.push('-vf', baseChain);
    args.push('-f', 'apng', '-plays', String(loopCount), opts.outputName);
    return args;
  }

  const bayerScale = lossy > 110 ? 1 : lossy > 45 ? 2 : 3;
  const ditherOpt =
    opts.dither === 'none'
      ? 'dither=none'
      : opts.dither === 'bayer'
      ? `dither=bayer:bayer_scale=${bayerScale}`
      : opts.dither === 'floyd_steinberg'
      ? 'dither=floyd_steinberg'
      : 'dither=sierra2_4a';
  const diffOpt = opts.transparencyOpt ? ':diff_mode=rectangle' : '';
  const statsMode = opts.transparencyOpt ? 'stats_mode=diff' : 'stats_mode=full';
  const palette = `palettegen=max_colors=${maxColors}:reserve_transparent=1:${statsMode}`;
  const fullGraph = baseChain
    ? `${baseChain},split[s0][s1];[s0]${palette}[p];[s1][p]paletteuse=${ditherOpt}${diffOpt}`
    : `split[s0][s1];[s0]${palette}[p];[s1][p]paletteuse=${ditherOpt}${diffOpt}`;

  return ['-i', opts.inputName, '-vf', fullGraph, '-loop', String(loopCount), opts.outputName];
}

/**
 * Pure FFmpeg tolerant salvage/repair command builder for broken GIF, WebP, APNG, or video files.
 */
export function buildRepairMediaArgs(
  inputName: string,
  outputName: string,
  targetFormat: 'GIF' | 'WEBP' | 'APNG' | 'MP4'
): string[] {
  const tolerantHead = [
    '-err_detect',
    'ignore_err',
    '-fflags',
    '+genpts+igndts+discardcorrupt',
    '-i',
    inputName,
  ];

  if (targetFormat === 'GIF') {
    return [
      ...tolerantHead,
      '-vf',
      'split[s0][s1];[s0]palettegen=max_colors=256:reserve_transparent=1[p];[s1][p]paletteuse=dither=sierra2_4a',
      '-loop',
      '0',
      outputName,
    ];
  }

  if (targetFormat === 'WEBP') {
    return [...tolerantHead, '-c:v', 'libwebp', '-lossless', '0', '-q:v', '85', '-loop', '0', outputName];
  }

  if (targetFormat === 'APNG') {
    return [...tolerantHead, '-f', 'apng', '-plays', '0', outputName];
  }

  return [
    ...tolerantHead,
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    outputName,
  ];
}
