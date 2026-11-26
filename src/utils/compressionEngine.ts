import { CompressionGoal, FileTypeCategory, PresetSettings } from '../types/queue.ts';

export interface CompressionFeasibility {
  feasible: boolean;
  estimatedVideoKbps?: number;
  recommendedResolution?: PresetSettings['videoResolution'];
  recommendedAudioBitrate?: PresetSettings['videoAudioBitrate'];
  warning?: string;
}

export interface AdaptiveVideoBudget {
  effectiveDurationSec: number;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  audioBitrateLabel: 'mute' | '64k' | '96k' | '128k' | '192k' | '320k';
  downscaleResolution?: '720p' | '480p';
}

export function applyCompressionGoalToPreset(
  current: PresetSettings,
  goal: CompressionGoal,
  typeCategory: FileTypeCategory,
  targetMaxSizeMb?: number
): PresetSettings {
  if (goal === 'smaller') {
    return {
      ...current,
      compressionGoal: goal,
      targetMaxSizeMb: undefined,
      imageQuality: 68,
      videoBitrate: 'compact',
      audioBitrate: '128k',
      videoAudioBitrate: current.videoAudioBitrate === 'mute' ? 'mute' : '128k',
    };
  }
  if (goal === 'balanced') {
    return {
      ...current,
      compressionGoal: goal,
      targetMaxSizeMb: undefined,
      imageQuality: 84,
      videoBitrate: 'balanced',
      audioBitrate: '192k',
      videoAudioBitrate: current.videoAudioBitrate === 'mute' ? 'mute' : '192k',
    };
  }
  if (goal === 'highest') {
    return {
      ...current,
      compressionGoal: goal,
      targetMaxSizeMb: undefined,
      imageQuality: 95,
      videoBitrate: typeCategory === 'video' ? 'high' : current.videoBitrate,
      audioBitrate: '320k',
      videoAudioBitrate: current.videoAudioBitrate === 'mute' ? 'mute' : '320k',
    };
  }
  if (goal === 'target-size') {
    return {
      ...current,
      compressionGoal: 'target-size',
      targetMaxSizeMb: targetMaxSizeMb && targetMaxSizeMb > 0 ? targetMaxSizeMb : current.targetMaxSizeMb || 10,
    };
  }
  return {
    ...current,
    compressionGoal: 'custom',
  };
}

export interface TargetSizeTimingOptions {
  trimStart?: number;
  trimEnd?: number;
  playbackSpeed?: number;
  audioMuted?: boolean;
}

/**
 * Computes effective output duration in seconds after applying trim markers and playback speed.
 */
export function computeEffectiveDurationSeconds(
  durationSeconds?: number,
  options?: TargetSizeTimingOptions
): number | undefined {
  if (!durationSeconds || durationSeconds <= 0) return durationSeconds;
  const start = Math.max(0, options?.trimStart ?? 0);
  const rawEnd =
    typeof options?.trimEnd === 'number' && options.trimEnd > start
      ? Math.min(durationSeconds, options.trimEnd)
      : durationSeconds;
  const trimmed = Math.max(0.2, rawEnd - start);
  const speed =
    typeof options?.playbackSpeed === 'number' && options.playbackSpeed > 0
      ? options.playbackSpeed
      : 1;
  return Math.max(0.2, trimmed / speed);
}

/**
 * Computes the next canvas downscale factor when minimum image quality still exceeds
 * the user's target MB budget. Estimates area ratio via sqrt(maxBytes / currentBytes)
 * with a safety margin so convergence takes 1–3 steps.
 */
export function computeAdaptiveImageScaleStep(
  currentBytes: number,
  maxBytes: number,
  currentScale: number
): number {
  if (currentBytes <= 0 || maxBytes <= 0 || currentBytes <= maxBytes) {
    return currentScale;
  }
  const idealRatio = Math.sqrt((maxBytes / currentBytes) * 0.92);
  const clampedStep = Math.max(0.55, Math.min(0.86, idealRatio));
  return Math.max(0.25, Number((currentScale * clampedStep).toFixed(3)));
}

/**
 * Computes an adaptive video + audio bitrate and smart downscale recommendation
 * for Target-MB budgeting so low-bitrate clips stay legible instead of blocking up at 1080p/4K.
 */
export function computeAdaptiveVideoBudget(
  targetMaxSizeMb: number,
  durationSeconds: number,
  options?: TargetSizeTimingOptions & {
    requestedAudioBitrate?: string;
    requestedResolution?: PresetSettings['videoResolution'];
  }
): AdaptiveVideoBudget {
  const effectiveDurationSec = Math.max(
    0.5,
    computeEffectiveDurationSeconds(durationSeconds, options) || durationSeconds
  );
  // Reserve ~4% container muxing overhead (MP4/WebM atoms)
  const totalKbps = ((targetMaxSizeMb * 8192) / effectiveDurationSec) * 0.96;

  let audioBitrateKbps = 0;
  let audioBitrateLabel: AdaptiveVideoBudget['audioBitrateLabel'] = 'mute';

  if (!options?.audioMuted && options?.requestedAudioBitrate !== 'mute') {
    const requestedNum = parseInt((options?.requestedAudioBitrate || '128k').replace(/[^0-9]/g, ''), 10);
    const baseAudio = Number.isFinite(requestedNum) && requestedNum > 0 ? requestedNum : 128;

    if (totalKbps < 500) {
      audioBitrateKbps = Math.min(baseAudio, 64);
      audioBitrateLabel = '64k';
    } else if (totalKbps < 900) {
      audioBitrateKbps = Math.min(baseAudio, 96);
      audioBitrateLabel = '96k';
    } else if (totalKbps < 1800) {
      audioBitrateKbps = Math.min(baseAudio, 128);
      audioBitrateLabel = '128k';
    } else {
      audioBitrateKbps = Math.min(baseAudio, 192);
      audioBitrateLabel = audioBitrateKbps >= 192 ? '192k' : '128k';
    }
  }

  const videoBitrateKbps = Math.max(150, Math.round(totalKbps - audioBitrateKbps));

  let downscaleResolution: '720p' | '480p' | undefined;
  const reqRes = options?.requestedResolution || 'original';
  if (reqRes === 'original' || reqRes === '4K' || reqRes === '2K' || reqRes === '1080p') {
    if (videoBitrateKbps < 650) {
      downscaleResolution = '480p';
    } else if (videoBitrateKbps < 1350) {
      downscaleResolution = '720p';
    }
  } else if (reqRes === '720p' && videoBitrateKbps < 520) {
    downscaleResolution = '480p';
  }

  return {
    effectiveDurationSec,
    videoBitrateKbps,
    audioBitrateKbps,
    audioBitrateLabel,
    downscaleResolution,
  };
}

/**
 * Evaluates whether a target maximum file size (MB) is realistically achievable
 * before launching a heavy transcode. Never guarantees exact byte output.
 */
export function evaluateTargetSizeFeasibility(
  typeCategory: FileTypeCategory,
  targetMaxSizeMb?: number,
  durationSeconds?: number,
  sourceSizeBytes?: number,
  timing?: TargetSizeTimingOptions
): CompressionFeasibility {
  if (!targetMaxSizeMb || targetMaxSizeMb <= 0) {
    return { feasible: true };
  }

  const effectiveDuration = computeEffectiveDurationSeconds(durationSeconds, timing);
  const targetBytes = targetMaxSizeMb * 1024 * 1024;

  // Adjust source-ratio warning proportionally when user has trimmed the clip
  const durationRatio =
    durationSeconds && durationSeconds > 0 && effectiveDuration
      ? Math.min(1, effectiveDuration / durationSeconds)
      : 1;
  const effectiveSourceBytes = sourceSizeBytes ? sourceSizeBytes * durationRatio : undefined;

  if (effectiveSourceBytes && targetBytes < effectiveSourceBytes * 0.03) {
    return {
      feasible: false,
      warning: `Target ${targetMaxSizeMb} MB is under 3% of the active source footprint; adaptive downscaling will be engaged to approach this budget.`,
    };
  }

  if (typeCategory === 'video' && effectiveDuration && effectiveDuration > 0) {
    const budget = computeAdaptiveVideoBudget(targetMaxSizeMb, durationSeconds || effectiveDuration, {
      ...timing,
    });
    if (budget.videoBitrateKbps <= 150 && (targetMaxSizeMb * 8192) / effectiveDuration < 220) {
      return {
        feasible: false,
        estimatedVideoKbps: budget.videoBitrateKbps,
        recommendedResolution: '480p',
        recommendedAudioBitrate: timing?.audioMuted ? 'mute' : '64k',
        warning: `For an effective ${Math.round(effectiveDuration)}s clip, ${targetMaxSizeMb} MB leaves ~${budget.videoBitrateKbps} kbps for video (even after stepping audio to ${budget.audioBitrateLabel} and downscaling to 480p). Consider trimming further.`,
      };
    }
    return {
      feasible: true,
      estimatedVideoKbps: budget.videoBitrateKbps,
      recommendedResolution: budget.downscaleResolution,
      recommendedAudioBitrate:
        budget.audioBitrateLabel === '96k' ? '64k' : budget.audioBitrateLabel,
      warning: budget.downscaleResolution
        ? `Adaptive budget: ~${budget.videoBitrateKbps} kbps video + ${budget.audioBitrateLabel} audio with automatic ${budget.downscaleResolution} downscale.`
        : undefined,
    };
  }

  return { feasible: true };
}
