import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';

import {
  applyMaskBrushStroke,
  buildCutoutImageData,
  computeBackgroundRemovalMask,
  extractPerimeterClusters,
  featherAlphaMask,
  hexToRgb,
  perceptualColorDistance,
} from '../utils/bgRemoverEngine.ts';
import {
  computeCollageLayout,
  computeMockupCanvasSize,
  DEFAULT_COLLAGE_CONFIG,
  DEFAULT_MOCKUP_CONFIG,
} from '../utils/designToolsEngine.ts';
import {
  DEFAULT_SVG_OPTIONS,
  optimizeSvgMarkup,
  parseSvgDimensions,
  svgToReactJsx,
} from '../utils/svgToolsEngine.ts';
import {
  extractPaletteFromRgba,
  formatPaletteAsCss,
  formatPaletteAsTailwindTheme,
  rgbToHex,
  rgbToHsl,
  rgbToOklch,
  wcagContrastRatio,
} from '../utils/colorPaletteEngine.ts';
import {
  buildPipSplitFilterComplex,
  buildTimedTextFilterComplex,
  computeStoryboardTimestamps,
  extractAudioFrameBands,
  formatTimecodeShort,
  getWaveformCanvasDims,
} from '../utils/motionToolsEngine.ts';
import {
  applySeamlessCrossfadeLoop,
  buildPitchTempoFilterChain,
  encodePcmChannelsToWavBlob,
} from '../utils/audioToolsEngine.ts';
import {
  mergePdfFiles,
  parsePageRangeExpression,
  rebuildPdfPages,
} from '../utils/pdfToolsEngine.ts';
import {
  computePcmLoudnessMetrics,
  parseEbur128Logs,
  parseExtendedStreamDetails,
} from '../utils/devToolsEngine.ts';
import { buildFFmpegTranscodeArgs } from '../utils/ffmpegArgs.ts';
import { DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';
import { canUseWebCodecsForJob } from '../utils/webCodecsEngine.ts';

function makeSyntheticSubjectRgba(
  w: number,
  h: number,
  bg: [number, number, number],
  fg: [number, number, number]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inSubject = x >= w * 0.28 && x <= w * 0.72 && y >= h * 0.25 && y <= h * 0.75;
      const [r, g, b] = inSubject ? fg : bg;
      const p = (y * w + x) * 4;
      data[p] = r;
      data[p + 1] = g;
      data[p + 2] = b;
      data[p + 3] = 255;
    }
  }
  return data;
}

describe('Image Background Remover Engine', () => {
  it('parses hex colors and computes redmean perceptual color distance', () => {
    expect(hexToRgb('#FF8000')).toEqual([255, 128, 0]);
    expect(hexToRgb('#0F0')).toEqual([0, 255, 0]);
    expect(perceptualColorDistance(255, 255, 255, 255, 255, 255)).toBe(0);
    expect(perceptualColorDistance(255, 255, 255, 0, 0, 0)).toBeGreaterThan(600);
  });

  it('extracts perimeter background cluster and isolates centered subject via smart matting', () => {
    const w = 64;
    const h = 64;
    const rgba = makeSyntheticSubjectRgba(w, h, [245, 245, 245], [220, 35, 35]);

    const clusters = extractPerimeterClusters(rgba, w, h, 4);
    expect(clusters[0]).toEqual([245, 245, 245]);

    const res = computeBackgroundRemovalMask(rgba, w, h, {
      mode: 'smart-matting',
      sensitivity: 34,
      edgeSoftness: 0,
      despillStrength: 35,
      edgeProtect: 45,
    });

    // Corner pixel (background) should be removed (alpha = 0)
    expect(res.alphaMask[0]).toBe(0);
    // Center pixel (red subject) should be preserved (alpha = 255)
    const centerIdx = Math.floor(h / 2) * w + Math.floor(w / 2);
    expect(res.alphaMask[centerIdx]).toBe(255);
    expect(res.foregroundRatio).toBeGreaterThan(0.15);
    expect(res.foregroundRatio).toBeLessThan(0.45);
  });

  it('supports global chroma key, feathering, erase/restore brushes, and halo despill', () => {
    const w = 40;
    const h = 40;
    const rgba = makeSyntheticSubjectRgba(w, h, [0, 220, 40], [30, 30, 180]);

    const res = computeBackgroundRemovalMask(rgba, w, h, {
      mode: 'chroma-global',
      sensitivity: 35,
      edgeSoftness: 1,
      despillStrength: 50,
      edgeProtect: 0,
      chromaColor: '#00DC28',
    });
    expect(res.alphaMask[0]).toBe(0);
    const centerIdx = 20 * w + 20;
    expect(res.alphaMask[centerIdx]).toBe(255);

    const feathered = featherAlphaMask(res.alphaMask, w, h, 2);
    expect(feathered.length).toBe(w * h);

    // Erase at center, then restore
    applyMaskBrushStroke(res.alphaMask, w, h, 20, 20, 4, 'erase');
    expect(res.alphaMask[centerIdx]).toBe(0);
    applyMaskBrushStroke(res.alphaMask, w, h, 20, 20, 4, 'restore');
    expect(res.alphaMask[centerIdx]).toBe(255);

    const cutout = buildCutoutImageData(rgba, res.alphaMask, [0, 220, 40], 60, w, h);
    expect(cutout[3]).toBe(0);
    expect(cutout[centerIdx * 4 + 3]).toBe(255);
  });

  it('cleanly removes two-tone studio gradient backdrop while keeping interior white & black subject panels intact', () => {
    const w = 120;
    const h = 120;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const cx = 60;
    const cy = 62;
    const radius = 34;

    for (let y = 0; y < h; y++) {
      // Top studio wall (#C0C0C0) fading smoothly across rows 42..64 into dark studio floor (#0A0A0A)
      let bgVal = 192;
      if (y >= 42 && y <= 64) {
        const t = (y - 42) / 22;
        bgVal = Math.round(192 * (1 - t) + 10 * t);
      } else if (y > 64) {
        bgVal = 10;
      }

      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);

        if (dist <= radius) {
          // Patterned ball: dark rim contour + interior white panel + interior black panel + yellow/red band
          if (dist >= radius - 2.5) {
            rgba[p] = 35;
            rgba[p + 1] = 35;
            rgba[p + 2] = 40;
          } else if (dx < -6 && Math.abs(dy) < 12) {
            // Interior white panel (similar luminance to upper studio wall)
            rgba[p] = 236;
            rgba[p + 1] = 232;
            rgba[p + 2] = 224;
          } else if (dx > 6 && Math.abs(dy) < 12) {
            // Interior black panel (similar luminance to lower studio floor)
            rgba[p] = 18;
            rgba[p + 1] = 18;
            rgba[p + 2] = 20;
          } else if (Math.abs(dx) <= 6) {
            // Bright yellow/gold graphic strip
            rgba[p] = 235;
            rgba[p + 1] = 200;
            rgba[p + 2] = 25;
          } else {
            // Textured grey/silver ball body
            const tex = ((x * 7 + y * 13) % 3) * 18;
            rgba[p] = 135 + tex;
            rgba[p + 1] = 135 + tex;
            rgba[p + 2] = 140 + tex;
          }
        } else {
          rgba[p] = bgVal;
          rgba[p + 1] = bgVal;
          rgba[p + 2] = bgVal;
        }
        rgba[p + 3] = 255;
      }
    }

    const res = computeBackgroundRemovalMask(rgba, w, h, {
      mode: 'smart-matting',
      sensitivity: 36,
      edgeSoftness: 0,
      despillStrength: 40,
      edgeProtect: 55,
    });

    // Top grey studio wall removed (corner & top-center above ball)
    expect(res.alphaMask[2 * w + 2]).toBe(0);
    expect(res.alphaMask[8 * w + 60]).toBe(0);
    // Mid gradient band left/right removed
    expect(res.alphaMask[52 * w + 6]).toBe(0);
    expect(res.alphaMask[52 * w + 112]).toBe(0);
    // Bottom dark studio floor removed
    expect(res.alphaMask[115 * w + 10]).toBe(0);
    expect(res.alphaMask[115 * w + 110]).toBe(0);

    // Interior white panel, black panel, and center yellow stripe ALL preserved 100% opaque
    expect(res.alphaMask[cy * w + (cx - 14)]).toBe(255);
    expect(res.alphaMask[cy * w + (cx + 14)]).toBe(255);
    expect(res.alphaMask[cy * w + cx]).toBe(255);
  });

  it('preserves 100% of a white circle interior with a thin light-gray border on pure white background and flags low edge contrast', () => {
    const w = 160;
    const h = 160;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const cx = 80;
    const cy = 80;
    const radius = 44;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);

        // Pure white background AND pure white circle interior, separated only by a thin 1.5px gray outline
        // (with a tiny 1px faint gap at the right edge to stress-test pre-flood morphological barrier sealing)
        const isTinyGap = Math.abs(dy) < 0.8 && dx > 0;
        const isThinBorder = !isTinyGap && Math.abs(dist - radius) <= 1.1;

        if (isThinBorder) {
          rgba[p] = 195;
          rgba[p + 1] = 195;
          rgba[p + 2] = 198;
        } else {
          rgba[p] = 255;
          rgba[p + 1] = 255;
          rgba[p + 2] = 255;
        }
        rgba[p + 3] = 255;
      }
    }

    const res = computeBackgroundRemovalMask(rgba, w, h, {
      mode: 'smart-matting',
      sensitivity: 36,
      edgeSoftness: 0,
      despillStrength: 40,
      edgeProtect: 55,
    });

    // Outer white corners must be cleanly removed
    expect(res.alphaMask[2 * w + 2]).toBe(0);
    expect(res.alphaMask[2 * w + (w - 3)]).toBe(0);
    expect(res.alphaMask[(h - 3) * w + 2]).toBe(0);
    expect(res.alphaMask[(h - 3) * w + (w - 3)]).toBe(0);

    // Every single pixel safely inside the white circle (r <= radius - 4) must remain 100% opaque (zero leaked holes)
    let interiorPixels = 0;
    let intactPixels = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist <= radius - 4) {
          interiorPixels++;
          if (res.alphaMask[y * w + x] === 255) intactPixels++;
        }
      }
    }
    expect(interiorPixels).toBeGreaterThan(4000);
    expect(intactPixels).toBe(interiorPixels);
    expect(res.lowEdgeContrast).toBe(true);
  });

  it('cleanly isolates a normal dark-on-light asset without triggering low edge contrast warning', () => {
    const w = 480;
    const h = 320;
    const rgba = makeSyntheticSubjectRgba(w, h, [248, 248, 245], [24, 28, 36]);

    const res = computeBackgroundRemovalMask(rgba, w, h, {
      mode: 'smart-matting',
      sensitivity: 36,
      edgeSoftness: 1,
      despillStrength: 40,
      edgeProtect: 55,
    });

    expect(res.alphaMask[2 * w + 2]).toBe(0);
    expect(res.alphaMask[Math.floor(h / 2) * w + Math.floor(w / 2)]).toBe(255);
    expect(res.lowEdgeContrast).toBe(false);
    expect(res.boundaryContrastScore).toBeGreaterThan(50);
  });
});

describe('Screenshot Mockup & Collage Engines', () => {
  it('computes deterministic mockup canvas dimensions for fixed aspect ratios and @2x', () => {
    const d1 = computeMockupCanvasSize(1200, 800, {
      ...DEFAULT_MOCKUP_CONFIG,
      aspect: '16:9',
      scaleMultiplier: 1,
    });
    expect(Math.abs(d1.width / d1.height - 16 / 9)).toBeLessThan(0.02);

    const d2 = computeMockupCanvasSize(1200, 800, {
      ...DEFAULT_MOCKUP_CONFIG,
      aspect: '1:1',
      scaleMultiplier: 2,
    });
    expect(d2.width).toBe(d2.height);
  });

  it('solves horizontal, vertical, grid-2x2, and bento collage cell rects cleanly', () => {
    const dims = [
      { width: 800, height: 600 },
      { width: 800, height: 600 },
      { width: 800, height: 600 },
      { width: 800, height: 600 },
    ];
    const hLayout = computeCollageLayout(dims, { ...DEFAULT_COLLAGE_CONFIG, layout: 'horizontal' });
    expect(hLayout.cells).toHaveLength(4);
    expect(hLayout.cells[1].x).toBeGreaterThan(hLayout.cells[0].x);

    const vLayout = computeCollageLayout(dims, { ...DEFAULT_COLLAGE_CONFIG, layout: 'vertical' });
    expect(vLayout.cells[1].y).toBeGreaterThan(vLayout.cells[0].y);

    const gLayout = computeCollageLayout(dims, { ...DEFAULT_COLLAGE_CONFIG, layout: 'grid-2x2' });
    expect(gLayout.cells[2].y).toBeGreaterThan(gLayout.cells[0].y);

    const bento = computeCollageLayout(dims, { ...DEFAULT_COLLAGE_CONFIG, layout: 'bento' });
    expect(bento.cells).toHaveLength(4);
    expect(bento.cells[0].w).toBeGreaterThan(bento.cells[1].w);
  });
});

describe('SVG Optimizer & React JSX Converter', () => {
  it('sanitizes scripts, strips metadata/comments/empty groups, rounds precision, and recolors', () => {
    const dirty = `<?xml version="1.0"?>
      <svg viewBox="0 0 64 64">
        <!-- editor note -->
        <metadata>author</metadata>
        <script>alert(1)</script>
        <g></g>
        <path d="M1.123456 2.987654 L60.0001 60.0001" fill="#123456" onclick="evil()"/>
      </svg>`;
    const res = optimizeSvgMarkup(dirty, {
      ...DEFAULT_SVG_OPTIONS,
      precision: 1,
      overrideFill: '#FFFFFF',
    });

    expect(res.optimizedSvg).not.toContain('<script');
    expect(res.optimizedSvg).not.toContain('onclick');
    expect(res.optimizedSvg).not.toContain('editor note');
    expect(res.optimizedSvg).not.toContain('<metadata');
    expect(res.optimizedSvg).not.toContain('<g></g>');
    expect(res.optimizedSvg).toContain('fill="#FFFFFF"');
    expect(res.optimizedSvg).toContain('1.1');
    expect(res.width).toBe(64);
    expect(res.height).toBe(64);
    expect(res.savedPercent).toBeGreaterThan(30);
    expect(parseSvgDimensions(res.optimizedSvg)).toEqual({ width: 64, height: 64 });
  });

  it('converts SVG attributes into valid React TSX component syntax', () => {
    const jsx = svgToReactJsx(
      '<svg viewBox="0 0 24 24"><path stroke-width="2" fill-rule="evenodd" class="icon"/></svg>',
      'bolt-mark'
    );
    expect(jsx).toContain('export const Boltmark');
    expect(jsx).toContain('strokeWidth="2"');
    expect(jsx).toContain('fillRule="evenodd"');
    expect(jsx).toContain('className="icon"');
    expect(jsx).toContain('{...props}');
  });
});

describe('Color Palette Extractor Engine', () => {
  it('converts RGB accurately to Hex, HSL, OKLCH, and WCAG contrast', () => {
    expect(rgbToHex(25, 26, 29)).toBe('#191A1D');
    expect(rgbToHsl(255, 0, 0)).toEqual([0, 100, 50]);
    const [okL, okC] = rgbToOklch(255, 255, 255);
    expect(okL).toBeCloseTo(1, 2);
    expect(okC).toBeCloseTo(0, 2);
    expect(wcagContrastRatio(1, 0)).toBe(21);
  });

  it('extracts dominant swatches and formats CSS & Tailwind @theme blocks', () => {
    const rgba = makeSyntheticSubjectRgba(40, 40, [20, 22, 26], [235, 95, 45]);
    const swatches = extractPaletteFromRgba(rgba, 4);
    expect(swatches.length).toBeGreaterThanOrEqual(2);
    const hexes = swatches.map((s) => s.hex);
    expect(hexes).toContain('#14161A');
    expect(formatPaletteAsCss(swatches)).toContain(':root {');
    expect(formatPaletteAsTailwindTheme(swatches)).toContain('@theme {');
  });
});

describe('Motion Lab Engines (Timed Text, Storyboard, PiP/Split, Waveform)', () => {
  it('builds valid FFmpeg timed caption overlay filter_complex expressions', () => {
    const res = buildTimedTextFilterComplex([
      { startSec: 0, endSec: 2.5 },
      { startSec: 3, endSec: 6.2 },
    ]);
    expect(res.outLabel).toBe('[vout]');
    expect(res.filterComplex).toContain("enable='between(t,0.00,2.50)'");
    expect(res.filterComplex).toContain("enable='between(t,3.00,6.20)'");
  });

  it('computes evenly spaced storyboard timestamps and timecodes', () => {
    const ts = computeStoryboardTimestamps(10, 4);
    expect(ts).toEqual([2, 4, 6, 8]);
    expect(formatTimecodeShort(65.4)).toBe('01:05.4');
  });

  it('builds PiP and horizontal/vertical split-screen filter_complex graphs with audio mixing', () => {
    const pip = buildPipSplitFilterComplex({
      layout: 'pip-br',
      pipScalePct: 30,
      pipMarginPx: 20,
      outputHeight: 720,
      audioMix: 'mix',
      outputFormat: 'MP4',
    });
    expect(pip.filterComplex).toContain('overlay=W-w-20:H-h-20:shortest=1[vout]');
    expect(pip.filterComplex).toContain('amix=inputs=2');
    expect(pip.mapArgs).toContain('[aout]');

    const splitH = buildPipSplitFilterComplex({
      layout: 'split-h',
      pipScalePct: 30,
      pipMarginPx: 20,
      outputHeight: 720,
      audioMix: 'main',
      outputFormat: 'MP4',
    });
    expect(splitH.filterComplex).toContain('hstack=inputs=2');

    const splitV = buildPipSplitFilterComplex({
      layout: 'split-v',
      pipScalePct: 30,
      pipMarginPx: 20,
      outputHeight: 720,
      audioMix: 'mute',
      outputFormat: 'WEBM',
    });
    expect(splitV.filterComplex).toContain('vstack=inputs=2');
  });

  it('extracts per-frame audio amplitude bands and aspect dimensions for waveform video', () => {
    expect(getWaveformCanvasDims('16:9')).toEqual({ width: 960, height: 540 });
    expect(getWaveformCanvasDims('1:1')).toEqual({ width: 720, height: 720 });
    expect(getWaveformCanvasDims('9:16')).toEqual({ width: 540, height: 960 });

    const sr = 8000;
    const pcm = new Float32Array(sr * 2);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.5;
    const bands = extractAudioFrameBands(pcm, sr, 15, 2, 24);
    expect(bands.length).toBe(30);
    expect(bands[0].length).toBe(24);
    expect(bands[0][0]).toBeGreaterThan(0.5);
  });
});

describe('Audio Workshop Engines (Pitch/Tempo, Seamless Loop, WAV Encoder)', () => {
  it('constructs independent pitch + tempo filter chains cleanly', () => {
    expect(buildPitchTempoFilterChain(0, 1.0, 44100)).toBe('anull');
    const up = buildPitchTempoFilterChain(12, 1.0, 44100);
    expect(up).toContain('asetrate=88200');
    expect(up).toContain('aresample=44100');
    expect(up).toContain('atempo=0.5');

    const nightcore = buildPitchTempoFilterChain(3, 1.25, 48000);
    expect(nightcore).toContain('asetrate=');
    expect(nightcore).toContain('atempo=');
  });

  it('applies equal-power crossfade loop and encodes valid 16-bit PCM WAV header', async () => {
    const sr = 16000;
    const ch = new Float32Array(sr); // 1 second
    ch.fill(0.5);
    const looped = applySeamlessCrossfadeLoop([ch], sr, 200); // 3200 samples folded
    expect(looped[0].length).toBe(sr - 3200);
    expect(looped[0][0]).toBeCloseTo(0.5, 1);

    const wav = encodePcmChannelsToWavBlob(looped, sr);
    expect(wav.type).toBe('audio/wav');
    const buf = new Uint8Array(await wav.arrayBuffer());
    const riff = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
    const wave = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
    expect(riff).toBe('RIFF');
    expect(wave).toBe('WAVE');
    expect(buf.byteLength).toBe(44 + looped[0].length * 2);
  });
});

describe('PDF Toolkit & Developer Lab Engines', () => {
  it('parses page range expressions reliably', () => {
    expect(parsePageRangeExpression('1-3, 5, 8-6', 10)).toEqual([1, 2, 3, 5, 6, 7, 8]);
    expect(parsePageRangeExpression('', 4)).toEqual([1, 2, 3, 4]);
  });

  it('merges and rebuilds real PDF documents with page extraction and rotation', async () => {
    const docA = await PDFDocument.create();
    docA.addPage([200, 300]);
    docA.addPage([200, 300]);
    const bytesA = await docA.save();

    const docB = await PDFDocument.create();
    docB.addPage([200, 300]);
    const bytesB = await docB.save();

    const fileA = new File([bytesA.buffer as ArrayBuffer], 'a.pdf', { type: 'application/pdf' });
    const fileB = new File([bytesB.buffer as ArrayBuffer], 'b.pdf', { type: 'application/pdf' });

    const merged = await mergePdfFiles([fileA, fileB]);
    expect(merged.totalPages).toBe(3);

    const mergedFile = new File([await merged.blob.arrayBuffer()], 'merged.pdf', {
      type: 'application/pdf',
    });
    const edited = await rebuildPdfPages(mergedFile, [
      { pageIndex: 2, rotationDeg: 90 },
      { pageIndex: 0, rotationDeg: 180 },
    ]);
    expect(edited.pageCount).toBe(2);
    const verifyDoc = await PDFDocument.load(await edited.blob.arrayBuffer());
    expect(verifyDoc.getPage(0).getRotation().angle).toBe(90);
    expect(verifyDoc.getPage(1).getRotation().angle).toBe(180);
  });

  it('parses EBU R128 loudness logs, extended video stream details, and PCM dynamics', () => {
    const sampleLogs = [
      '  Duration: 00:01:25.50, start: 0.000000, bitrate: 3420 kb/s',
      '  Stream #0:0(und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1920x1080, 30 fps',
      '  Integrated loudness:',
      '    I:         -14.2 LUFS',
      '  Loudness range:',
      '    LRA:         6.8 LU',
      '  True peak:',
      '    Peak:       -1.1 dBFS',
    ];
    const ebur = parseEbur128Logs(sampleLogs);
    expect(ebur.integratedLufs).toBe(-14.2);
    expect(ebur.loudnessRangeLu).toBe(6.8);
    expect(ebur.truePeakDbtp).toBe(-1.1);

    const ext = parseExtendedStreamDetails(sampleLogs);
    expect(ext.durationSec).toBeCloseTo(85.5, 2);
    expect(ext.pixelFormat).toBe('yuv420p');
    expect(ext.colorSpace).toBe('BT709');
    expect(ext.codecProfile).toContain('h264');

    const tone = new Float32Array(4096);
    for (let i = 0; i < tone.length; i++) tone[i] = Math.sin((2 * Math.PI * 1000 * i) / 48000) * 0.5;
    const pcm = computePcmLoudnessMetrics([tone], 48000);
    expect(pcm.peakDbfs).toBeCloseTo(-6.02, 1);
    expect(pcm.rmsDbfs).toBeCloseTo(-9.03, 1);
    expect(pcm.crestFactorDb).toBeCloseTo(3.01, 1);
  });
});

describe('Video Cleanup FFmpeg Filters & WebCodecs Routing', () => {
  it('injects yadif and deshake into FFmpeg video args and disables remux', () => {
    const built = buildFFmpegTranscodeArgs({
      inputName: 'in.mov',
      outputName: 'out.mp4',
      inputExt: 'mov',
      targetFormat: 'MP4',
      threads: 4,
      preset: {
        ...DEFAULT_PRESET_SETTINGS,
        videoDeinterlace: true,
        videoStabilize: true,
      },
    });
    expect(built.remuxArgs).toBeNull();
    const vfIdx = built.transcodeArgs.indexOf('-vf');
    expect(vfIdx).toBeGreaterThan(-1);
    expect(built.transcodeArgs[vfIdx + 1]).toContain('yadif');
    expect(built.transcodeArgs[vfIdx + 1]).toContain('deshake');
  });

  it('routes videoDeinterlace/videoStabilize jobs away from WebCodecs to FFmpeg', () => {
    const check = canUseWebCodecsForJob('MP4', {
      ...DEFAULT_PRESET_SETTINGS,
      videoStabilize: true,
    });
    expect(check.eligible).toBe(false);
  });
});
