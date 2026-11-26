import { describe, it, expect } from 'vitest';
import { DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';
import {
  buildArchiveEntryPath,
  sanitizeArchiveRelativePath,
} from '../utils/folderDrop.ts';
import {
  computeAdaptiveImageScaleStep,
  computeAdaptiveVideoBudget,
} from '../utils/compressionEngine.ts';
import { canUseWebCodecsForJob } from '../utils/webCodecsEngine.ts';
import { isHeicFile, quantizeRgbaForPngQuality } from '../utils/wasmImageCodecs.ts';
import { validateIncomingFile, verifyOutputBlob } from '../utils/formatCapabilities.ts';
import { buildFFmpegTranscodeArgs } from '../utils/ffmpegArgs.ts';

describe('Phase 3: Folder Drop & Archive Hierarchy Sanitization', () => {
  it('sanitizes nested paths and strips traversal or illegal characters', () => {
    expect(sanitizeArchiveRelativePath('/album/2026/../day1/photo.png', 'fallback.png')).toBe(
      'album/2026/day1/photo.png'
    );
    expect(sanitizeArchiveRelativePath('..\\raw\\sub\\clip:01.mp4', 'clip.mp4')).toBe(
      'raw/sub/clip_01.mp4'
    );
    expect(sanitizeArchiveRelativePath('../../', 'safe.webp')).toBe('safe.webp');
  });

  it('replaces leaf filename with converted outputName while preserving folders when enabled', () => {
    expect(buildArchiveEntryPath('shot_01.webp', 'shoot/day1/shot_01.heic', true)).toBe(
      'shoot/day1/shot_01.webp'
    );
    expect(buildArchiveEntryPath('shot_01.webp', 'shoot/day1/shot_01.heic', false)).toBe(
      'shot_01.webp'
    );
    expect(buildArchiveEntryPath('flat.png', undefined, true)).toBe('flat.png');
  });
});

describe('Phase 3: Adaptive Target-MB Budgeting & Smart Downscaling', () => {
  it('computes proportional image downscale steps clamped within safe bounds', () => {
    const next = computeAdaptiveImageScaleStep(4_000_000, 1_000_000, 1);
    expect(next).toBeGreaterThanOrEqual(0.55);
    expect(next).toBeLessThanOrEqual(0.86);

    const unchanged = computeAdaptiveImageScaleStep(500_000, 1_000_000, 0.8);
    expect(unchanged).toBe(0.8);
  });

  it('steps down video audio bitrate and triggers 720p/480p downscale under tight Target MB budgets', () => {
    const tight = computeAdaptiveVideoBudget(3, 60, {
      requestedAudioBitrate: '192k',
      requestedResolution: 'original',
    });
    expect(tight.audioBitrateLabel).toBe('64k');
    expect(tight.downscaleResolution).toBe('480p');
    expect(tight.videoBitrateKbps).toBeGreaterThanOrEqual(150);

    const medium = computeAdaptiveVideoBudget(8, 60, {
      requestedAudioBitrate: '192k',
      requestedResolution: 'original',
    });
    expect(medium.audioBitrateLabel).toBe('128k');
    expect(medium.downscaleResolution).toBe('720p');

    const roomy = computeAdaptiveVideoBudget(50, 60, {
      requestedAudioBitrate: '192k',
      requestedResolution: 'original',
    });
    expect(roomy.audioBitrateLabel).toBe('192k');
    expect(roomy.downscaleResolution).toBeUndefined();
  });

  it('emits adaptive downscale and stepped audio bitrate in buildFFmpegTranscodeArgs', () => {
    const built = buildFFmpegTranscodeArgs({
      inputName: 'input.mp4',
      outputName: 'output.mp4',
      inputExt: 'mp4',
      targetFormat: 'MP4',
      threads: 4,
      durationSeconds: 60,
      preset: {
        ...DEFAULT_PRESET_SETTINGS,
        compressionGoal: 'target-size',
        targetMaxSizeMb: 3,
        videoResolution: 'original',
        videoAudioBitrate: '192k',
      },
    });
    const vfIdx = built.transcodeArgs.indexOf('-vf');
    expect(vfIdx).toBeGreaterThan(-1);
    expect(built.transcodeArgs[vfIdx + 1]).toContain('scale=854:480');
    const baIdx = built.transcodeArgs.indexOf('-b:a');
    expect(baIdx).toBeGreaterThan(-1);
    expect(built.transcodeArgs[baIdx + 1]).toBe('64k');
  });
});

describe('Phase 3: WebCodecs Eligibility & Universal WASM Codecs', () => {
  it('defers FFmpeg-only operations and explicit ffmpeg preference away from WebCodecs', () => {
    expect(canUseWebCodecsForJob('MP4', DEFAULT_PRESET_SETTINGS, 'ffmpeg').eligible).toBe(false);
    expect(canUseWebCodecsForJob('GIF', DEFAULT_PRESET_SETTINGS, 'auto').eligible).toBe(false);
    expect(
      canUseWebCodecsForJob(
        'MP4',
        { ...DEFAULT_PRESET_SETTINGS, normalizeAudio: true },
        'auto'
      ).eligible
    ).toBe(false);
    expect(
      canUseWebCodecsForJob(
        'MP4',
        { ...DEFAULT_PRESET_SETTINGS, playbackSpeed: 1.5 },
        'auto'
      ).eligible
    ).toBe(false);
  });

  it('recognizes HEIC/HEIF images and validates AVIF ISO BMFF magic headers', async () => {
    const heicFile = new File([new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70])], 'IMG_001.HEIC', {
      type: 'image/heic',
    });
    expect(isHeicFile(heicFile)).toBe(true);
    expect(validateIncomingFile(heicFile).valid).toBe(true);

    const validAvifBytes = new Uint8Array([
      0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66,
    ]);
    const validAvifBlob = new Blob([validAvifBytes], { type: 'image/avif' });
    expect((await verifyOutputBlob(validAvifBlob, 'AVIF')).ok).toBe(true);

    const fakePngAsAvif = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0])], {
      type: 'image/avif',
    });
    expect((await verifyOutputBlob(fakePngAsAvif, 'AVIF')).ok).toBe(false);
  });

  it('quantizes RGBA pixel entropy when PNG quality slider is lowered below 95%', () => {
    const pixels = new Uint8ClampedArray([123, 211, 47, 255, 10, 20, 30, 0]);
    quantizeRgbaForPngQuality(pixels, 50);
    // Transparent pixel RGB is zeroed for optimal PNG deflate compression
    expect(pixels[4]).toBe(0);
    expect(pixels[5]).toBe(0);
    expect(pixels[6]).toBe(0);
    expect(pixels[7]).toBe(0);
    // Opaque pixel remains valid 0..255 with alpha intact
    expect(pixels[3]).toBe(255);
  });
});
