import { fetchFile } from '@ffmpeg/util';
import { SubtitleCue } from '../types/queue.ts';
import { ffmpegManager } from './ffmpegManager.ts';
import { burnTimedTextWithFFmpeg, TimedTextCue } from './motionToolsEngine.ts';

export interface VideoMergeClipItem {
  id: string;
  file: File;
  name: string;
  durationSec: number;
  trimStartSec: number;
  trimEndSec: number;
  muted: boolean;
  thumbnailUrl?: string;
}

export interface VideoMergeOptions {
  targetHeight: 0 | 720 | 1080;
  transition: 'cut' | 'crossfade';
  transitionSec: number; // 0.3..2.0
  outputFormat: 'MP4' | 'WEBM';
}

/**
 * Pure FFmpeg filter_complex builder for multi-clip trimmed merging with optional crossfades & aspect normalization.
 */
export function buildClipMergerFilterComplex(
  clips: Array<{ trimStartSec: number; trimEndSec: number; muted: boolean }>,
  options: VideoMergeOptions
): { filterComplex: string; mapArgs: string[] } {
  if (clips.length === 0) {
    throw new Error('At least one clip is required.');
  }

  const outH = options.targetHeight === 1080 ? 1080 : 720;
  const outW = outH === 1080 ? 1920 : 1280;
  const parts: string[] = [];
  const durations: number[] = [];

  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    const start = Math.max(0, Number(c.trimStartSec) || 0);
    const end = Math.max(start + 0.15, Number(c.trimEndSec) || start + 1);
    const dur = Math.max(0.15, end - start);
    durations.push(dur);

    parts.push(
      `[${i}:v]trim=start=${start.toFixed(3)}:end=${end.toFixed(3)},setpts=PTS-STARTPTS,` +
        `scale=${outW}:${outH}:force_original_aspect_ratio=decrease,` +
        `pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,format=yuv420p,setsar=1[v${i}]`
    );

    if (c.muted) {
      parts.push(
        `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS[a${i}]`
      );
    } else {
      parts.push(
        `[${i}:a]atrim=start=${start.toFixed(3)}:end=${end.toFixed(3)},asetpts=PTS-STARTPTS,` +
          `aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[a${i}]`
      );
    }
  }

  if (clips.length === 1) {
    return {
      filterComplex: parts.join(';'),
      mapArgs: ['-map', '[v0]', '-map', '[a0]'],
    };
  }

  const wantsXfade = options.transition === 'crossfade' && clips.length >= 2;
  if (!wantsXfade) {
    const concatInputs = clips.map((_, i) => `[v${i}][a${i}]`).join('');
    parts.push(`${concatInputs}concat=n=${clips.length}:v=1:a=1[vout][aout]`);
    return {
      filterComplex: parts.join(';'),
      mapArgs: ['-map', '[vout]', '-map', '[aout]'],
    };
  }

  // Chain xfade + acrossfade transitions safely clamped to clip durations
  let prevV = '[v0]';
  let prevA = '[a0]';
  let accDur = durations[0];

  for (let i = 1; i < clips.length; i++) {
    const maxSafeFade = Math.min(durations[i - 1] * 0.4, durations[i] * 0.4, options.transitionSec || 0.5);
    const fade = Math.max(0.1, Number(maxSafeFade.toFixed(3)));
    const offset = Math.max(0.05, Number((accDur - fade).toFixed(3)));
    const nextV = i === clips.length - 1 ? '[vout]' : `[vx${i}]`;
    const nextA = i === clips.length - 1 ? '[aout]' : `[ax${i}]`;
    parts.push(`${prevV}[v${i}]xfade=transition=fade:duration=${fade}:offset=${offset}${nextV}`);
    parts.push(`${prevA}[a${i}]acrossfade=d=${fade}:c1=tri:c2=tri${nextA}`);
    prevV = nextV;
    prevA = nextA;
    accDur = accDur + durations[i] - fade;
  }

  return {
    filterComplex: parts.join(';'),
    mapArgs: ['-map', '[vout]', '-map', '[aout]'],
  };
}

/**
 * Merges ordered, individually trimmed video clips locally using FFmpeg WASM.
 * Automatically falls back to video-only merge if any clip lacks an audio stream.
 */
export async function mergeTrimmedVideoClips(
  clips: VideoMergeClipItem[],
  options: VideoMergeOptions,
  onProgress?: (pct: number, status?: string) => void
): Promise<{ blob: Blob; url: string; outputName: string; sizeBytes: number }> {
  if (clips.length < 1) {
    throw new Error('Add at least 1 clip to merge or trim.');
  }

  const uid = `vm_${Date.now()}`;
  const outExt = options.outputFormat === 'WEBM' ? 'webm' : 'mp4';
  const outName = `${uid}_out.${outExt}`;
  const inNames: string[] = [];

  return ffmpegManager.runCustomJob(async (ffmpeg) => {
    try {
      onProgress?.(8, 'Staging video clips in local WASM filesystem…');
      for (let i = 0; i < clips.length; i++) {
        const ext = clips[i].name.split('.').pop()?.toLowerCase() || 'mp4';
        const fname = `${uid}_in_${i}.${ext}`;
        await ffmpeg.writeFile(fname, await fetchFile(clips[i].file));
        inNames.push(fname);
        onProgress?.(10 + Math.round(((i + 1) / clips.length) * 28), `Loaded clip ${i + 1}/${clips.length}…`);
      }

      const inputArgs = inNames.flatMap((n) => ['-i', n]);
      const codecArgs =
        options.outputFormat === 'WEBM'
          ? ['-c:v', 'libvpx', '-crf', '24', '-b:v', '0', '-c:a', 'libopus']
          : ['-c:v', 'libx264', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];

      const { filterComplex, mapArgs } = buildClipMergerFilterComplex(clips, options);
      onProgress?.(45, 'Compositing timeline & encoding…');
      let code = await ffmpeg.exec([
        ...inputArgs,
        '-filter_complex',
        filterComplex,
        ...mapArgs,
        ...codecArgs,
        outName,
      ]);

      // Fallback if any input clip has no audio stream -> force muted synthetic silent audio
      if (code !== 0) {
        onProgress?.(60, 'Normalizing clips without audio tracks…');
        try {
          await ffmpeg.deleteFile(outName);
        } catch {}
        const mutedClips = clips.map((c) => ({ ...c, muted: true }));
        const fallback = buildClipMergerFilterComplex(mutedClips, options);
        code = await ffmpeg.exec([
          ...inputArgs,
          '-filter_complex',
          fallback.filterComplex,
          ...fallback.mapArgs,
          ...codecArgs,
          outName,
        ]);
      }

      if (code !== 0) {
        throw new Error(`Multi-clip video merge failed (FFmpeg exit ${code})`);
      }

      onProgress?.(92, 'Reading merged output…');
      const raw = await ffmpeg.readFile(outName);
      const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: options.outputFormat === 'WEBM' ? 'video/webm' : 'video/mp4',
      });
      onProgress?.(100, 'Done');
      return {
        blob,
        url: URL.createObjectURL(blob),
        outputName: `stator_merged_${clips.length}clips.${outExt}`,
        sizeBytes: blob.size,
      };
    } finally {
      for (const f of [...inNames, outName]) {
        try {
          await ffmpeg.deleteFile(f);
        } catch {}
      }
    }
  });
}

// ---------------------------------------------------------------------------
// SRT / VTT SUBTITLE TIMELINE HELPERS
// ---------------------------------------------------------------------------

/**
 * Shifts all subtitle cues by deltaMs (positive or negative) safely clamped to >= 0s.
 */
export function shiftSubtitleCues(cues: SubtitleCue[], deltaMs: number): SubtitleCue[] {
  const deltaSec = deltaMs / 1000;
  return cues.map((cue) => {
    const dur = Math.max(0.1, cue.endSec - cue.startSec);
    const startSec = Math.max(0, Number((cue.startSec + deltaSec).toFixed(2)));
    const endSec = Number(Math.max(startSec + 0.1, startSec + dur).toFixed(2));
    return { ...cue, startSec, endSec };
  });
}

/**
 * Finds the active subtitle cue for a given video playback timestamp.
 */
export function findActiveSubtitleCue(cues: SubtitleCue[], currentSec: number): SubtitleCue | null {
  for (const cue of cues) {
    if (currentSec >= cue.startSec && currentSec <= cue.endSec) {
      return cue;
    }
  }
  return null;
}

/**
 * Burns SRT/VTT subtitle cues directly into an MP4/WebM video using crisp transparent Canvas PNG overlays.
 */
export async function burnSrtSubtitlesIntoVideo(
  videoFile: File,
  cues: SubtitleCue[],
  videoWidth: number,
  videoHeight: number,
  style: {
    fontSize: number;
    yPct: number;
    color: string;
    boxBg: boolean;
    outputFormat: 'MP4' | 'WEBM';
  },
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; url: string; outputName: string }> {
  const timedCues: TimedTextCue[] = cues
    .filter((c) => c.text.trim().length > 0)
    .map((c) => ({
      id: c.id,
      text: c.text,
      startSec: c.startSec,
      endSec: c.endSec,
      xPct: 50,
      yPct: style.yPct,
      fontSize: style.fontSize,
      color: style.color,
      strokeColor: '#000000',
      strokeWidth: 3,
      boxBg: style.boxBg,
      bold: true,
    }));

  return burnTimedTextWithFFmpeg(
    videoFile,
    timedCues,
    videoWidth,
    videoHeight,
    style.outputFormat,
    onProgress
  );
}
