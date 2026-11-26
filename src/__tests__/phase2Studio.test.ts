import { describe, expect, it } from 'vitest';
import { hasActiveWatermark } from '../utils/watermarkRenderer.ts';
import { categorizeExifTags } from '../utils/exifInspector.ts';
import { computePdfPageLayout } from '../utils/pdfExporter.ts';
import {
  buildDiffHeatmapRgba,
  computePSNRFromRgba,
  computeSSIMFromRgba,
} from '../utils/qualityMetrics.ts';
import {
  buildFFmpegTranscodeArgs,
  buildNormalizedConcatArgs,
  getVideoToneFilters,
} from '../utils/ffmpegArgs.ts';
import {
  compilePipelineToPreset,
  createPipelineStepFromKind,
  summarizePipelineStepPatch,
} from '../lib/pipelineRecipes.ts';
import { DEFAULT_ADJUSTMENTS, DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';

describe('Phase 2: Watermark, EXIF, PDF, Quality Lab, FFmpeg & Pipelines', () => {
  it('validates active watermark across text, logo, and tiled modes', () => {
    expect(hasActiveWatermark(undefined)).toBe(false);
    expect(
      hasActiveWatermark({ enabled: false, mode: 'text', text: 'Brand', position: 'center', opacity: 0.7 })
    ).toBe(false);
    expect(
      hasActiveWatermark({ enabled: true, mode: 'text', text: '   ', position: 'center', opacity: 0.7 })
    ).toBe(false);
    expect(
      hasActiveWatermark({ enabled: true, mode: 'text', text: 'Stator', position: 'bottom-right', opacity: 0.7 })
    ).toBe(true);
    expect(
      hasActiveWatermark({ enabled: true, mode: 'logo', text: '', position: 'top-left', opacity: 0.8 })
    ).toBe(false);
    expect(
      hasActiveWatermark({
        enabled: true,
        mode: 'logo',
        text: '',
        logoDataUrl: 'data:image/png;base64,abc',
        position: 'top-left',
        opacity: 0.8,
      })
    ).toBe(true);
    expect(
      hasActiveWatermark({ enabled: true, mode: 'tiled', text: 'PROOF', position: 'center', opacity: 0.4, angle: -30 })
    ).toBe(true);
  });

  it('categorizes EXIF tags and flags GPS and privacy-sensitive fields', () => {
    const report = categorizeExifTags(
      {
        latitude: 37.7749,
        longitude: -122.4194,
        GPSAltitude: 18.5,
        Artist: 'Jane Doe',
        Make: 'Sony',
        Model: 'ILCE-7M4',
        ExposureTime: 0.004,
        FNumber: 2.8,
        ISO: 400,
        ColorSpace: 'sRGB',
      },
      { name: 'photo.jpg', size: 245000, type: 'image/jpeg' }
    );

    expect(report.hasAnyMetadata).toBe(true);
    expect(report.hasGps).toBe(true);
    expect(report.gps?.latitude).toBeCloseTo(37.7749, 4);
    expect(report.groups.privacy.some((t) => t.key === 'GPS' && t.sensitive)).toBe(true);
    expect(report.groups.privacy.some((t) => t.key === 'Artist' && t.sensitive)).toBe(true);
    expect(report.groups.exposure.find((t) => t.key === 'ExposureTime')?.value).toBe('1/250 s');
    expect(report.groups.exposure.find((t) => t.key === 'FNumber')?.value).toBe('f/2.8');

    const empty = categorizeExifTags(null, { name: 'clean.png', size: 1000, type: 'image/png' });
    expect(empty.hasAnyMetadata).toBe(false);
    expect(empty.hasGps).toBe(false);
  });

  it('computes accurate PDF page geometry for A4 auto, landscape, cover, and fit-to-image', () => {
    const landscapeA4 = computePdfPageLayout(1600, 900, {
      pageSize: 'a4',
      orientation: 'auto',
      margin: 'small',
      fitMode: 'contain',
    });
    expect(landscapeA4.pageWidth).toBeGreaterThan(landscapeA4.pageHeight);
    expect(landscapeA4.drawX).toBeGreaterThanOrEqual(24 - 0.1);
    expect(landscapeA4.drawWidth).toBeLessThanOrEqual(landscapeA4.pageWidth - 48 + 0.1);

    const fit = computePdfPageLayout(800, 600, {
      pageSize: 'fit',
      orientation: 'portrait',
      margin: 'none',
      fitMode: 'contain',
    });
    expect(fit.pageWidth).toBe(800);
    expect(fit.pageHeight).toBe(600);
    expect(fit.drawX).toBe(0);
    expect(fit.drawY).toBe(0);
  });

  it('computes mathematical PSNR, SSIM, and Diff Heatmap accurately', () => {
    const w = 16;
    const h = 16;
    const bufA = new Uint8ClampedArray(w * h * 4);
    const bufB = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const val = (i * 7) % 255;
      bufA[i * 4] = val;
      bufA[i * 4 + 1] = (val + 40) % 255;
      bufA[i * 4 + 2] = (val + 90) % 255;
      bufA[i * 4 + 3] = 255;

      bufB[i * 4] = Math.max(0, val - 20);
      bufB[i * 4 + 1] = (val + 40) % 255;
      bufB[i * 4 + 2] = Math.min(255, ((val + 90) % 255) + 15);
      bufB[i * 4 + 3] = 255;
    }

    expect(computePSNRFromRgba(bufA, bufA)).toBe(99.9);
    expect(computeSSIMFromRgba(bufA, bufA, w, h)).toBe(1);
    expect(buildDiffHeatmapRgba(bufA, bufA, 8).meanAbsDiff).toBe(0);

    const psnrDiff = computePSNRFromRgba(bufA, bufB);
    const ssimDiff = computeSSIMFromRgba(bufA, bufB, w, h);
    const heat = buildDiffHeatmapRgba(bufA, bufB, 8);
    expect(psnrDiff).toBeLessThan(35);
    expect(ssimDiff).toBeLessThan(1);
    expect(ssimDiff).toBeGreaterThan(0.5);
    expect(heat.meanAbsDiff).toBeGreaterThan(5);
    expect(heat.rgba.length).toBe(bufA.length);
  });

  it('builds full FFmpeg video tone filters, disables remux for watermark, and builds normalized concat args', () => {
    const filters = getVideoToneFilters({
      ...DEFAULT_PRESET_SETTINGS,
      adjustments: {
        ...DEFAULT_ADJUSTMENTS,
        exposure: 20,
        temperature: 30,
        sharpen: 40,
        blur: 3,
      },
    });
    expect(filters.some((f) => f.startsWith('eq='))).toBe(true);
    expect(filters.some((f) => f.startsWith('colorbalance='))).toBe(true);
    expect(filters.some((f) => f.startsWith('unsharp='))).toBe(true);
    expect(filters.some((f) => f.startsWith('boxblur=3'))).toBe(true);

    const builtWithWm = buildFFmpegTranscodeArgs({
      inputName: 'in.mov',
      outputName: 'out.mp4',
      inputExt: 'mov',
      targetFormat: 'MP4',
      threads: 4,
      preset: {
        ...DEFAULT_PRESET_SETTINGS,
        watermark: { enabled: true, mode: 'text', text: 'Draft', position: 'bottom-right', opacity: 0.7 },
      },
    });
    expect(builtWithWm.remuxArgs).toBeNull();

    const concatVideo = buildNormalizedConcatArgs(['a.mp4', 'b.webm'], 'video', 'mp4', 'out.mp4', true);
    expect(concatVideo).toContain('-filter_complex');
    expect(concatVideo.join(' ')).toContain('concat=n=2:v=1:a=1[vout][aout]');

    const concatAudio = buildNormalizedConcatArgs(['a.wav', 'b.mp3'], 'audio', 'mp3', 'out.mp3');
    expect(concatAudio.join(' ')).toContain('concat=n=2:v=0:a=1[aout]');
  });

  it('creates, summarizes, and compiles custom Smart Pipeline steps into a single-pass preset', () => {
    const resizeStep = createPipelineStepFromKind('resize');
    const wmStep = createPipelineStepFromKind('watermark');
    const summary = summarizePipelineStepPatch('watermark', {
      watermark: { enabled: true, mode: 'tiled', text: 'PROOF', position: 'center', opacity: 0.5 },
    });
    expect(summary).toContain('TILED');
    expect(summary).toContain('PROOF');

    const compiled = compilePipelineToPreset({
      id: 'test-pipe',
      name: 'Test Pipe',
      category: 'image',
      targetFormat: 'WEBP',
      description: '',
      createdAt: Date.now(),
      steps: [resizeStep, wmStep],
    });
    expect(compiled.imageResize).toBe('1080p');
    expect(compiled.watermark?.enabled).toBe(true);
  });
});
