import JSZip from 'jszip';
import { encodePcmChannelsToWavBlob } from './audioToolsEngine.ts';

export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export interface AudioMasteringConfig {
  /** Gain in dB (-12 .. +12) for each of the 10 EQ_FREQUENCIES bands */
  eqGains: number[];
  highPassHz: number; // 0 (off) .. 250 Hz
  compressorEnabled: boolean;
  compressorThresholdDb: number; // -40 .. 0
  compressorRatio: number; // 1 .. 16
  outputGainDb: number; // -12 .. +12
}

export interface AudioEqPreset {
  id: string;
  name: string;
  gains: number[];
  highPassHz: number;
  compressorEnabled: boolean;
}

export const AUDIO_EQ_PRESETS: AudioEqPreset[] = [
  { id: 'flat', name: 'Flat Reference', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], highPassHz: 0, compressorEnabled: false },
  { id: 'podcast', name: 'Podcast Voice', gains: [-4, -2, 0, -2, 1, 2, 3, 4, 2, 0], highPassHz: 85, compressorEnabled: true },
  { id: 'warm-radio', name: 'Warm Broadcast', gains: [2, 3, 2, 0, -1, 1, 2, 2, 1, -1], highPassHz: 65, compressorEnabled: true },
  { id: 'clarity', name: 'Vocal Clarity', gains: [-3, -2, -1, -2, 0, 2, 4, 5, 4, 2], highPassHz: 100, compressorEnabled: true },
  { id: 'bass-punch', name: 'Low-End Punch', gains: [5, 6, 4, 1, 0, 0, 1, 2, 1, 0], highPassHz: 30, compressorEnabled: false },
  { id: 'air', name: 'Acoustic Air', gains: [-1, 0, 0, -1, 0, 1, 2, 3, 5, 6], highPassHz: 50, compressorEnabled: false },
];

export interface SpectrogramData {
  frames: Float32Array[]; // each frame has fftSize/2 normalized 0..1 magnitudes
  binCount: number;
  durationSec: number;
  sampleRate: number;
}

export interface BpmDetectionResult {
  bpm: number;
  confidence: number; // 0..1
}

export interface SilenceChapter {
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}

/**
 * In-place Radix-2 Cooley-Tukey FFT (pure TypeScript, zero dependencies).
 */
function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let k = 0; k < half; k++) {
        const uRe = re[i + k];
        const uIm = im[i + k];
        const vRe = re[i + k + half] * curRe - im[i + k + half] * curIm;
        const vIm = re[i + k + half] * curIm + im[i + k + half] * curRe;
        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + half] = uRe - vRe;
        im[i + k + half] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

/**
 * Computes normalized log-dB Short-Time Fourier Transform (STFT) frames for spectrogram display.
 */
export function computeSpectrogramFrames(
  monoSamples: Float32Array,
  sampleRate: number,
  fftSize: number = 512,
  maxFrames: number = 220
): SpectrogramData {
  const n = Math.pow(2, Math.round(Math.log2(Math.max(128, Math.min(2048, fftSize)))));
  const binCount = n >> 1;
  const durationSec = monoSamples.length / Math.max(1, sampleRate);
  if (monoSamples.length < n) {
    return { frames: [], binCount, durationSec, sampleRate };
  }

  const numFrames = Math.max(1, Math.min(maxFrames, Math.floor((monoSamples.length - n) / (n / 2)) + 1));
  const hop = Math.max(1, Math.floor((monoSamples.length - n) / Math.max(1, numFrames - 1)));

  const hann = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
  }

  const re = new Float32Array(n);
  const im = new Float32Array(n);
  const frames: Float32Array[] = [];

  for (let f = 0; f < numFrames; f++) {
    const start = Math.min(monoSamples.length - n, f * hop);
    for (let i = 0; i < n; i++) {
      re[i] = monoSamples[start + i] * hann[i];
      im[i] = 0;
    }
    fftRadix2(re, im);

    const mags = new Float32Array(binCount);
    for (let b = 0; b < binCount; b++) {
      const mag = Math.hypot(re[b], im[b]) / (n * 0.5);
      const db = 20 * Math.log10(Math.max(1e-5, mag));
      // Map -85 dB..0 dB to 0..1
      mags[b] = Math.max(0, Math.min(1, (db + 85) / 85));
    }
    frames.push(mags);
  }

  return { frames, binCount, durationSec, sampleRate };
}

/**
 * Estimates musical tempo (BPM) from mono PCM samples using positive energy-flux onset autocorrelation.
 */
export function detectAudioBpm(
  monoSamples: Float32Array,
  sampleRate: number
): BpmDetectionResult {
  const maxSamples = Math.min(monoSamples.length, Math.floor(sampleRate * 45));
  if (maxSamples < sampleRate * 1.5) {
    return { bpm: 0, confidence: 0 };
  }

  // 10ms energy frames (~100 Hz envelope rate)
  const hop = Math.max(64, Math.floor(sampleRate * 0.01));
  const envRate = sampleRate / hop;
  const frameCount = Math.floor(maxSamples / hop);
  const energy = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const offset = f * hop;
    let sum = 0;
    for (let i = 0; i < hop; i++) {
      const s = monoSamples[offset + i];
      sum += s * s;
    }
    energy[f] = Math.sqrt(sum / hop);
  }

  // Half-wave rectified onset flux (positive energy increases)
  const flux = new Float32Array(frameCount);
  let meanFlux = 0;
  for (let f = 1; f < frameCount; f++) {
    const diff = energy[f] - energy[f - 1];
    flux[f] = diff > 0 ? diff : 0;
    meanFlux += flux[f];
  }
  meanFlux /= Math.max(1, frameCount);

  // Subtract local mean so silence/constant tones don't create false peaks
  for (let f = 0; f < frameCount; f++) {
    flux[f] = Math.max(0, flux[f] - meanFlux * 0.65);
  }

  // Autocorrelation across 60..190 BPM
  const minLag = Math.max(1, Math.round((60 / 190) * envRate));
  const maxLag = Math.min(frameCount - 2, Math.round((60 / 60) * envRate));
  if (maxLag <= minLag) return { bpm: 0, confidence: 0 };

  let bestLag = minLag;
  let bestScore = -1;
  let totalScore = 0;
  let lagCount = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = frameCount - lag;
    for (let i = 0; i < limit; i++) {
      corr += flux[i] * flux[i + lag];
    }
    const norm = corr / Math.max(1, limit);
    // Gentle Gaussian prior favoring musical center ~118 BPM to reduce octave ambiguity
    const candBpm = (60 * envRate) / lag;
    const prior = 0.88 + 0.12 * Math.exp(-Math.pow((candBpm - 118) / 48, 2));
    const weighted = norm * prior;
    totalScore += weighted;
    lagCount++;
    if (weighted > bestScore) {
      bestScore = weighted;
      bestLag = lag;
    }
  }

  const avgScore = totalScore / Math.max(1, lagCount);
  if (bestScore <= 1e-8 || avgScore <= 1e-9) {
    return { bpm: 0, confidence: 0 };
  }

  const rawBpm = (60 * envRate) / bestLag;
  const ratio = bestScore / avgScore;
  const confidence = Math.max(0, Math.min(1, (ratio - 1.1) / 3.5));

  return {
    bpm: Math.round(rawBpm),
    confidence: Number(confidence.toFixed(2)),
  };
}

/**
 * Detects spoken/musical chapters separated by quiet silence gaps below thresholdDb.
 */
export function detectSilenceChapters(
  monoSamples: Float32Array,
  sampleRate: number,
  thresholdDb: number = -36,
  minSilenceSec: number = 0.6,
  minChapterSec: number = 0.8
): SilenceChapter[] {
  const durationSec = monoSamples.length / Math.max(1, sampleRate);
  if (durationSec <= 0.1) return [];

  const thresholdLin = Math.pow(10, thresholdDb / 20);
  const winSamples = Math.max(64, Math.floor(sampleRate * 0.025)); // 25ms RMS windows
  const numWins = Math.floor(monoSamples.length / winSamples);
  const isSilent = new Uint8Array(numWins);

  for (let w = 0; w < numWins; w++) {
    const start = w * winSamples;
    let sumSq = 0;
    for (let i = 0; i < winSamples; i++) {
      const s = monoSamples[start + i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / winSamples);
    if (rms < thresholdLin) isSilent[w] = 1;
  }

  const minSilenceWins = Math.max(1, Math.round(minSilenceSec / 0.025));
  const chapters: SilenceChapter[] = [];
  let inSound = false;
  let chapterStartWin = 0;
  let silentRun = 0;

  for (let w = 0; w < numWins; w++) {
    if (isSilent[w] === 0) {
      if (!inSound) {
        inSound = true;
        chapterStartWin = w;
      }
      silentRun = 0;
    } else if (inSound) {
      silentRun++;
      if (silentRun >= minSilenceWins) {
        const endWin = w - silentRun + 1;
        const startSec = Number((chapterStartWin * 0.025).toFixed(2));
        const endSec = Number(Math.min(durationSec, endWin * 0.025).toFixed(2));
        if (endSec - startSec >= minChapterSec) {
          chapters.push({
            index: chapters.length + 1,
            startSec,
            endSec,
            durationSec: Number((endSec - startSec).toFixed(2)),
          });
        }
        inSound = false;
        silentRun = 0;
      }
    }
  }

  if (inSound) {
    const startSec = Number((chapterStartWin * 0.025).toFixed(2));
    const endSec = Number(durationSec.toFixed(2));
    if (endSec - startSec >= minChapterSec) {
      chapters.push({
        index: chapters.length + 1,
        startSec,
        endSec,
        durationSec: Number((endSec - startSec).toFixed(2)),
      });
    }
  }

  return chapters;
}

/**
 * Renders the 10-band EQ + High-Pass + Voice Compressor chain offline into a mastered 16-bit WAV Blob.
 */
export async function renderMasteredAudioOffline(
  sourceBuffer: AudioBuffer,
  config: AudioMasteringConfig
): Promise<{ blob: Blob; url: string }> {
  const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  const offline = new OfflineCtx(
    sourceBuffer.numberOfChannels,
    sourceBuffer.length,
    sourceBuffer.sampleRate
  );

  const src = offline.createBufferSource();
  src.buffer = sourceBuffer;

  let head: AudioNode = src;

  if (config.highPassHz > 15) {
    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = config.highPassHz;
    hp.Q.value = 0.707;
    head.connect(hp);
    head = hp;
  }

  EQ_FREQUENCIES.forEach((freq, idx) => {
    const gainDb = config.eqGains[idx] ?? 0;
    if (Math.abs(gainDb) < 0.05) return;
    const eq = offline.createBiquadFilter();
    eq.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
    eq.frequency.value = freq;
    eq.Q.value = 1.4;
    eq.gain.value = gainDb;
    head.connect(eq);
    head = eq;
  });

  if (config.compressorEnabled) {
    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = config.compressorThresholdDb;
    comp.ratio.value = config.compressorRatio;
    comp.knee.value = 12;
    comp.attack.value = 0.008;
    comp.release.value = 0.18;
    head.connect(comp);
    head = comp;
  }

  const outGain = offline.createGain();
  outGain.gain.value = Math.pow(10, config.outputGainDb / 20);
  head.connect(outGain);
  outGain.connect(offline.destination);

  src.start(0);
  const rendered = await offline.startRendering();

  const channels: Float32Array[] = [];
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    channels.push(rendered.getChannelData(c));
  }
  const blob = encodePcmChannelsToWavBlob(channels, rendered.sampleRate);
  return { blob, url: URL.createObjectURL(blob) };
}

/**
 * Splits an AudioBuffer into individual chapter WAV files packaged into a ZIP archive.
 */
export async function exportSilenceChaptersZip(
  sourceBuffer: AudioBuffer,
  chapters: SilenceChapter[],
  baseName: string
): Promise<{ blob: Blob; url: string; filename: string }> {
  if (chapters.length === 0) {
    throw new Error('No chapters detected to export.');
  }
  const zip = new JSZip();
  const sr = sourceBuffer.sampleRate;
  const stem = baseName.replace(/\.[^/.]+$/, '') || 'audio';

  for (const ch of chapters) {
    const startIdx = Math.max(0, Math.floor(ch.startSec * sr));
    const endIdx = Math.min(sourceBuffer.length, Math.ceil(ch.endSec * sr));
    if (endIdx <= startIdx) continue;
    const sliced: Float32Array[] = [];
    for (let c = 0; c < sourceBuffer.numberOfChannels; c++) {
      sliced.push(sourceBuffer.getChannelData(c).slice(startIdx, endIdx));
    }
    const wav = encodePcmChannelsToWavBlob(sliced, sr);
    zip.file(`${stem}_chapter_${String(ch.index).padStart(2, '0')}.wav`, await wav.arrayBuffer());
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    url: URL.createObjectURL(blob),
    filename: `${stem}_chapters_${chapters.length}.zip`,
  };
}
