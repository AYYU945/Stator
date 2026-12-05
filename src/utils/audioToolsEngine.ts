import { fetchFile } from '@ffmpeg/util';
import { ffmpegManager } from './ffmpegManager.ts';

/**
 * Pure FFmpeg audio filter builder for independent Pitch (semitones) & Tempo (speed) control.
 * Uses asetrate * 2^(semitones/12) + aresample + chained atempo(tempo / pitchFactor).
 */
export function buildPitchTempoFilterChain(
  semitones: number,
  tempo: number,
  sampleRate: number = 44100
): string {
  const safeSemi = Math.max(-12, Math.min(12, semitones));
  const safeTempo = Math.max(0.5, Math.min(2.0, tempo));
  const pitchFactor = Math.pow(2, safeSemi / 12);
  const filters: string[] = [];

  if (Math.abs(safeSemi) > 0.01) {
    const shiftedRate = Math.max(8000, Math.round(sampleRate * pitchFactor));
    filters.push(`asetrate=${shiftedRate}`);
    filters.push(`aresample=${sampleRate}`);
  }

  // Compensate tempo so pitch shift does not change duration, then apply user tempo
  let combinedTempo = safeTempo / pitchFactor;
  while (combinedTempo > 2.0) {
    filters.push('atempo=2.0');
    combinedTempo /= 2.0;
  }
  while (combinedTempo < 0.5) {
    filters.push('atempo=0.5');
    combinedTempo /= 0.5;
  }
  if (Math.abs(combinedTempo - 1.0) > 0.005) {
    filters.push(`atempo=${combinedTempo.toFixed(4)}`);
  }

  return filters.length > 0 ? filters.join(',') : 'anull';
}

/**
 * Pure PCM equal-power crossfade loop processor: folds the tail into the head
 * so the resulting audio loops seamlessly with zero audible click.
 */
export function applySeamlessCrossfadeLoop(
  channels: Float32Array[],
  sampleRate: number,
  crossfadeMs: number
): Float32Array[] {
  if (channels.length === 0) return [];
  const totalLen = channels[0].length;
  const fadeSamples = Math.min(
    Math.floor(totalLen * 0.35),
    Math.max(0, Math.round((crossfadeMs / 1000) * sampleRate))
  );
  if (fadeSamples < 16) {
    return channels.map((ch) => new Float32Array(ch));
  }

  const outLen = totalLen - fadeSamples;
  return channels.map((ch) => {
    const out = new Float32Array(outLen);
    // Copy middle + non-overlapping body
    out.set(ch.subarray(0, outLen));
    // Equal-power crossfade tail into head [0 .. fadeSamples)
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const gainHead = Math.sin(t * Math.PI * 0.5);
      const gainTail = Math.cos(t * Math.PI * 0.5);
      const headSample = ch[i];
      const tailSample = ch[outLen + i];
      out[i] = Math.max(-1, Math.min(1, headSample * gainHead + tailSample * gainTail));
    }
    return out;
  });
}

/**
 * Encodes raw Float32 PCM channels into a standards-compliant 16-bit PCM WAV Blob.
 */
export function encodePcmChannelsToWavBlob(
  channels: Float32Array[],
  sampleRate: number
): Blob {
  const numChannels = Math.max(1, channels.length);
  const numFrames = channels[0]?.length || 0;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i] || 0));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export interface PitchLoopExportOptions {
  semitones: number;
  tempo: number;
  crossfadeLoopMs: number; // 0 = disabled
  normalizeLufs: boolean;
  outputFormat: 'MP3' | 'WAV' | 'OGG' | 'M4R';
}

export async function processAudioPitchTempoLoop(
  file: File,
  opts: PitchLoopExportOptions,
  onProgress?: (pct: number) => void
): Promise<{ blob: Blob; url: string; outputName: string }> {
  onProgress?.(10);
  let sourceForFfmpeg: Blob = file;
  let sourceExt = file.name.split('.').pop()?.toLowerCase() || 'mp3';
  let sampleRate = 44100;

  // Apply sample-accurate seamless loop crossfade in Web Audio when requested
  if (opts.crossfadeLoopMs > 0) {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(await file.arrayBuffer());
      sampleRate = decoded.sampleRate;
      const chans: Float32Array[] = [];
      for (let c = 0; c < decoded.numberOfChannels; c++) {
        chans.push(decoded.getChannelData(c));
      }
      const looped = applySeamlessCrossfadeLoop(chans, sampleRate, opts.crossfadeLoopMs);
      sourceForFfmpeg = encodePcmChannelsToWavBlob(looped, sampleRate);
      sourceExt = 'wav';
    } finally {
      await ctx.close().catch(() => {});
    }
  }
  onProgress?.(30);

  const filterParts = [buildPitchTempoFilterChain(opts.semitones, opts.tempo, sampleRate)];
  if (opts.normalizeLufs) {
    filterParts.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  const af = filterParts.filter((f) => f && f !== 'anull').join(',');

  // Fast path: WAV output with no FFmpeg filters needed
  if (opts.outputFormat === 'WAV' && !af && sourceForFfmpeg.type === 'audio/wav') {
    onProgress?.(100);
    const stem = file.name.replace(/\.[^/.]+$/, '') || 'audio';
    return {
      blob: sourceForFfmpeg,
      url: URL.createObjectURL(sourceForFfmpeg),
      outputName: `${stem}_loop.wav`,
    };
  }

  const uid = `aud_${Date.now()}`;
  const inName = `${uid}_in.${sourceExt}`;
  const outExt =
    opts.outputFormat === 'WAV'
      ? 'wav'
      : opts.outputFormat === 'OGG'
      ? 'ogg'
      : opts.outputFormat === 'M4R'
      ? 'm4a'
      : 'mp3';
  const outName = `${uid}_out.${outExt}`;

  return ffmpegManager.runCustomJob(async (ffmpeg) => {
    try {
      await ffmpeg.writeFile(inName, await fetchFile(sourceForFfmpeg));
      const args: string[] = ['-i', inName, '-vn'];
      if (af) args.push('-af', af);

      if (opts.outputFormat === 'WAV') {
        args.push('-c:a', 'pcm_s16le', outName);
      } else if (opts.outputFormat === 'OGG') {
        args.push('-c:a', 'libopus', '-b:a', '192k', outName);
      } else if (opts.outputFormat === 'M4R') {
        args.push('-t', '40', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outName);
      } else {
        args.push('-c:a', 'libmp3lame', '-b:a', '256k', outName);
      }

      onProgress?.(55);
      const code = await ffmpeg.exec(args);
      if (code !== 0) throw new Error(`Audio processing failed (exit ${code})`);
      onProgress?.(90);

      const raw = await ffmpeg.readFile(outName);
      const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
      const mime =
        opts.outputFormat === 'WAV'
          ? 'audio/wav'
          : opts.outputFormat === 'OGG'
          ? 'audio/ogg'
          : opts.outputFormat === 'M4R'
          ? 'audio/mp4'
          : 'audio/mpeg';
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
      const stem = file.name.replace(/\.[^/.]+$/, '') || 'audio';
      const finalExt = opts.outputFormat === 'M4R' ? 'm4r' : outExt;
      onProgress?.(100);
      return {
        blob,
        url: URL.createObjectURL(blob),
        outputName: `${stem}_processed.${finalExt}`,
      };
    } finally {
      for (const f of [inName, outName]) {
        try {
          await ffmpeg.deleteFile(f);
        } catch {}
      }
    }
  });
}
