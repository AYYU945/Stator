import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  getNextStepNumber,
  hitTestAnnotations,
  MarkupAnnotation,
  moveAnnotation,
} from '../utils/markupEngine.ts';
import {
  applyColorGradeToRgba,
  buildMonotonicCurveLut,
  computeRgbHistogram,
  createDefaultColorGradeConfig,
  parseCubeLut,
  sampleCubeLut3D,
  serializeGradeToCubeLut,
} from '../utils/colorGradeEngine.ts';
import {
  buildQrPayloadText,
  generateStyledQrSvg,
  traceBitmapToSvg,
} from '../utils/vectorQrEngine.ts';
import {
  buildClipMergerFilterComplex,
  findActiveSubtitleCue,
  shiftSubtitleCues,
} from '../utils/videoMergerSrtEngine.ts';
import {
  computeSpectrogramFrames,
  detectAudioBpm,
  detectSilenceChapters,
} from '../utils/audioMasteringEngine.ts';
import {
  buildPdfFromImagesLocal,
  computePixelImageDiff,
  injectPngTextChunks,
  signAndWatermarkPdfLocal,
} from '../utils/qaPrivacyPdfEngine.ts';

describe('Pro Expansion Pack 1 — Screenshot Markup Engine', () => {
  it('computes sequential step numbers, hit-tests primitives, and clamps moves to [0,1]', () => {
    const anns: MarkupAnnotation[] = [
      { id: 'a1', type: 'arrow', x1: 0.1, y1: 0.1, x2: 0.4, y2: 0.1, color: '#EF4444', strokeWidth: 4 },
      { id: 's1', type: 'step', x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, color: '#3B82F6', strokeWidth: 4, stepNumber: 1 },
      { id: 's2', type: 'step', x1: 0.7, y1: 0.5, x2: 0.7, y2: 0.5, color: '#3B82F6', strokeWidth: 4, stepNumber: 3 },
      { id: 'r1', type: 'rect', x1: 0.8, y1: 0.8, x2: 0.95, y2: 0.95, color: '#10B981', strokeWidth: 3 },
    ];
    expect(getNextStepNumber(anns)).toBe(4);
    expect(hitTestAnnotations(anns, 0.25, 0.11)?.id).toBe('a1');
    expect(hitTestAnnotations(anns, 0.5, 0.51)?.id).toBe('s1');
    expect(hitTestAnnotations(anns, 0.85, 0.85)?.id).toBe('r1');
    expect(hitTestAnnotations(anns, 0.02, 0.95)).toBeNull();

    const moved = moveAnnotation(anns[3], 0.5, 0.5);
    expect(moved.x2).toBeLessThanOrEqual(1);
    expect(moved.y2).toBeLessThanOrEqual(1);
    expect(moved.x1).toBeCloseTo(0.85, 3);
  });
});

describe('Pro Expansion Pack 2 — Color Grading, Curves, Histogram & .cube LUT', () => {
  it('builds smooth monotonic tone curve LUT without overshoot', () => {
    const lut = buildMonotonicCurveLut([
      { x: 0, y: 0 },
      { x: 0.25, y: 0.18 },
      { x: 0.75, y: 0.85 },
      { x: 1, y: 1 },
    ]);
    expect(lut.length).toBe(256);
    expect(lut[0]).toBe(0);
    expect(lut[255]).toBe(255);
    expect(lut[64]).toBeLessThan(64);
    expect(lut[192]).toBeGreaterThan(192);
    for (let i = 1; i < 256; i++) {
      expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1]);
    }
  });

  it('round-trips custom color grade into Adobe .cube 3D LUT and computes RGB histogram', () => {
    const cfg = createDefaultColorGradeConfig();
    cfg.exposure = 0.5;
    cfg.contrast = 20;
    cfg.temperature = 18;

    const cubeText = serializeGradeToCubeLut(cfg, 'Unit Test Look', 9);
    expect(cubeText).toContain('TITLE "Unit Test Look"');
    expect(cubeText).toContain('LUT_3D_SIZE 9');

    const parsed = parseCubeLut(cubeText);
    expect(parsed.size).toBe(9);
    expect(parsed.data.length).toBe(9 * 9 * 9 * 3);

    const [lr, lg, lb] = sampleCubeLut3D(parsed, 0.5, 0.5, 0.5);
    expect(lr).toBeGreaterThan(lb); // Warm temperature shifts R > B
    expect(lg).toBeGreaterThan(0.5); // Positive exposure brightens mid-grey

    const src = new Uint8ClampedArray([
      100, 120, 140, 255,
      200, 180, 160, 255,
    ]);
    const graded = applyColorGradeToRgba(src, cfg, parsed);
    expect(graded[0]).toBeGreaterThan(src[0]);
    expect(graded[3]).toBe(255);

    const hist = computeRgbHistogram(graded);
    expect(hist.maxBin).toBeGreaterThanOrEqual(1);
    expect(hist.r.reduce((a, b) => a + b, 0)).toBe(2);
  });
});

describe('Pro Expansion Pack 3 — Bitmap-to-SVG Tracer & Styled QR Code Studio', () => {
  it('traces geometric bitmap shapes into valid multi-layer SVG vector markup', () => {
    const w = 32;
    const h = 32;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const inSquare = x >= 8 && x < 24 && y >= 8 && y < 24;
        rgba[p] = inSquare ? 220 : 250;
        rgba[p + 1] = inSquare ? 40 : 250;
        rgba[p + 2] = inSquare ? 50 : 250;
        rgba[p + 3] = 255;
      }
    }
    const res = traceBitmapToSvg(rgba, w, h, {
      maxColors: 3,
      smoothing: 1,
      simplifyTolerance: 0.8,
      removeBackground: true,
    });
    expect(res.svg).toContain('<svg ');
    expect(res.svg).toContain('<path ');
    expect(res.pathCount).toBeGreaterThanOrEqual(1);
    expect(res.palette.length).toBeGreaterThanOrEqual(1);
  });

  it('builds structured Wi-Fi / vCard payloads and generates crisp styled QR SVG', () => {
    const wifi = buildQrPayloadText('wifi', {
      wifiSsid: 'StudioNet',
      wifiPassword: 'secret',
      wifiEncryption: 'WPA',
    });
    expect(wifi).toBe('WIFI:T:WPA;S:StudioNet;P:secret;;');

    const vcard = buildQrPayloadText('vcard', {
      vcardName: 'Ada Lovelace',
      vcardEmail: 'ada@stator.local',
    });
    expect(vcard).toContain('BEGIN:VCARD');
    expect(vcard).toContain('FN:Ada Lovelace');

    const qr = generateStyledQrSvg('https://github.com/AYYU945/Stator', {
      ecLevel: 'M',
      moduleStyle: 'dots',
      fgColor: '#191A1D',
      bgColor: '#FFFFFF',
      quietZone: 2,
      sizePx: 512,
      logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      logoScalePct: 20,
    });
    expect(qr.svg).toContain('<svg ');
    expect(qr.svg).toContain('<circle ');
    expect(qr.svg).toContain('<image ');
    expect(qr.moduleCount).toBeGreaterThanOrEqual(21);
  });
});

describe('Pro Expansion Pack 4 — Multi-Clip Video Merger & SRT Editor Engine', () => {
  it('builds valid FFmpeg concat and crossfade filtergraphs with trim and mute support', () => {
    const cut = buildClipMergerFilterComplex(
      [
        { trimStartSec: 1, trimEndSec: 5, muted: false },
        { trimStartSec: 0, trimEndSec: 4, muted: true },
      ],
      { targetHeight: 720, transition: 'cut', transitionSec: 0.5, outputFormat: 'MP4' }
    );
    expect(cut.filterComplex).toContain('trim=start=1.000:end=5.000');
    expect(cut.filterComplex).toContain('anullsrc=');
    expect(cut.filterComplex).toContain('concat=n=2:v=1:a=1[vout][aout]');
    expect(cut.mapArgs).toEqual(['-map', '[vout]', '-map', '[aout]']);

    const xfade = buildClipMergerFilterComplex(
      [
        { trimStartSec: 0, trimEndSec: 4, muted: false },
        { trimStartSec: 0, trimEndSec: 3, muted: false },
      ],
      { targetHeight: 1080, transition: 'crossfade', transitionSec: 0.6, outputFormat: 'MP4' }
    );
    expect(xfade.filterComplex).toContain('scale=1920:1080');
    expect(xfade.filterComplex).toContain('xfade=transition=fade:duration=0.6:offset=3.4');
    expect(xfade.filterComplex).toContain('acrossfade=d=0.6');
  });

  it('shifts subtitle cues cleanly and finds active cue at playback timestamp', () => {
    const cues = [
      { id: 'c1', startSec: 0.3, endSec: 2.0, text: 'First' },
      { id: 'c2', startSec: 3.0, endSec: 5.0, text: 'Second' },
    ];
    const shiftedBack = shiftSubtitleCues(cues, -500);
    expect(shiftedBack[0].startSec).toBe(0);
    expect(shiftedBack[1].startSec).toBe(2.5);

    expect(findActiveSubtitleCue(cues, 1.0)?.id).toBe('c1');
    expect(findActiveSubtitleCue(cues, 2.5)).toBeNull();
    expect(findActiveSubtitleCue(cues, 4.2)?.id).toBe('c2');
  });
});

describe('Pro Expansion Pack 5 — Audio Spectrogram, BPM Detector & Silence Chapters', () => {
  it('computes STFT spectrogram frames and identifies peak frequency bin', () => {
    const sr = 8000;
    const len = sr * 1;
    const sine = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sine[i] = Math.sin((2 * Math.PI * 1000 * i) / sr);
    }
    const spec = computeSpectrogramFrames(sine, sr, 256, 40);
    expect(spec.frames.length).toBeGreaterThan(10);
    // 1000 Hz out of 4000 Hz Nyquist -> bin ~32 of 128
    const midFrame = spec.frames[Math.floor(spec.frames.length / 2)];
    let maxBin = 0;
    for (let b = 1; b < midFrame.length; b++) {
      if (midFrame[b] > midFrame[maxBin]) maxBin = b;
    }
    expect(Math.abs(maxBin - 32)).toBeLessThanOrEqual(2);
  });

  it('detects synthetic 120 BPM pulse train accurately', () => {
    const sr = 8000;
    const durationSec = 8;
    const samples = new Float32Array(sr * durationSec);
    // 120 BPM = 2 beats/sec -> burst every 0.5s
    for (let beat = 0; beat < durationSec * 2; beat++) {
      const start = Math.floor(beat * 0.5 * sr);
      for (let i = 0; i < 400 && start + i < samples.length; i++) {
        const env = Math.exp(-i / 110);
        samples[start + i] = env * Math.sin((2 * Math.PI * 140 * i) / sr);
      }
    }
    const res = detectAudioBpm(samples, sr);
    expect(Math.abs(res.bpm - 120)).toBeLessThanOrEqual(3);
    expect(res.confidence).toBeGreaterThan(0.3);
  });

  it('splits audio into discrete chapters across silence gaps', () => {
    const sr = 8000;
    const samples = new Float32Array(sr * 6);
    const fillTone = (startSec: number, endSec: number) => {
      for (let i = Math.floor(startSec * sr); i < Math.floor(endSec * sr); i++) {
        samples[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
      }
    };
    fillTone(0.2, 1.4);
    fillTone(2.4, 3.6);
    fillTone(4.6, 5.8);

    const chapters = detectSilenceChapters(samples, sr, -32, 0.5, 0.6);
    expect(chapters.length).toBe(3);
    expect(chapters[0].startSec).toBeCloseTo(0.2, 1);
    expect(chapters[1].startSec).toBeCloseTo(2.4, 1);
    expect(chapters[2].startSec).toBeCloseTo(4.6, 1);
  });
});

describe('Pro Expansion Pack 6 — Image Diff, PNG Metadata Chunk & PDF Signer/Composer', () => {
  it('computes exact pixel diff %, PSNR, and heatmap highlights', () => {
    const w = 10;
    const h = 10;
    const a = new Uint8ClampedArray(w * h * 4).fill(255);
    const b = new Uint8ClampedArray(w * h * 4).fill(255);

    const same = computePixelImageDiff(a, b, w, h, {
      tolerance: 5,
      highlightRgb: [255, 0, 80],
      dimUnchanged: true,
    });
    expect(same.changedPixels).toBe(0);
    expect(same.diffPercent).toBe(0);
    expect(same.psnrDb).toBe(99.9);

    // Flip 10 pixels to black in candidate B -> exactly 10% changed
    for (let i = 0; i < 10; i++) {
      b[i * 4] = 0;
      b[i * 4 + 1] = 0;
      b[i * 4 + 2] = 0;
    }
    const diff = computePixelImageDiff(a, b, w, h, {
      tolerance: 5,
      highlightRgb: [255, 0, 80],
      dimUnchanged: true,
    });
    expect(diff.changedPixels).toBe(10);
    expect(diff.diffPercent).toBe(10);
    expect(diff.psnrDb).toBeGreaterThan(5);
    expect(diff.psnrDb).toBeLessThan(20);
  });

  it('injects clean PNG tEXt chunks and signs/watermarks + builds multi-image PDFs locally', async () => {
    // Minimal 1x1 valid PNG bytes
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8b8AAAAASUVORK5CYII=';
    const pngBytes = Uint8Array.from(atob(tinyPngBase64), (c) => c.charCodeAt(0));
    const tagged = injectPngTextChunks(pngBytes, [
      { keyword: 'Copyright', text: 'Stator Test 2026' },
    ]);
    expect(tagged.length).toBeGreaterThan(pngBytes.length);
    const asText = new TextDecoder('latin1').decode(tagged);
    expect(asText).toContain('tEXtCopyright\0Stator Test 2026');

    // Build a 2-page PDF from two PNG files
    const f1 = new File([pngBytes], 'one.png', { type: 'image/png' });
    const f2 = new File([pngBytes], 'two.png', { type: 'image/png' });
    const built = await buildPdfFromImagesLocal([f1, f2], {
      pageSize: 'a4',
      orientation: 'portrait',
      marginPt: 24,
      fitMode: 'contain',
    });
    expect(built.pageCount).toBe(2);

    // Sign & watermark that PDF locally
    const pdfFile = new File([built.blob], 'sample.pdf', { type: 'application/pdf' });
    const signed = await signAndWatermarkPdfLocal(pdfFile, {
      signaturePngBytes: pngBytes,
      signaturePlacement: 'all',
      sigXFrac: 0.6,
      sigYFrac: 0.1,
      sigWidthFrac: 0.2,
      stampText: 'Approved 2026-12-05',
      watermarkText: 'CONFIDENTIAL',
      watermarkOpacity: 0.2,
      watermarkTiled: true,
    });
    expect(signed.pageCount).toBe(2);
    const reloaded = await PDFDocument.load(await signed.blob.arrayBuffer());
    expect(reloaded.getPageCount()).toBe(2);
  });
});
