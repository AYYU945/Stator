import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFfmpegArgs,
  buildFfmpegCliPreview,
  computeByteDelta,
  formatElapsedShort,
  getBuiltInPresets,
  getQualityLabel,
  parseCustomPresets,
  reorderItems,
  resolveSafeOutputPath,
  restoreRemovedItems,
  serializeCustomPresets,
} from '../desktop/desktopPresets.ts';
import { mapFfmpegError } from '../desktop/ffmpegErrorMap.ts';
import { createLaunchAutoDismiss } from '../desktop/motionTokens.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('desktopPresets', () => {
  it('provides 6 built-in presets using the recommended encoder', () => {
    const presets = getBuiltInPresets('h264_nvenc');
    expect(presets).toHaveLength(6);
    const social = presets.find((p) => p.id === 'social-h264');
    expect(social?.settings.encoder).toBe('h264_nvenc');
    expect(presets.every((p) => p.builtIn)).toBe(true);
  });

  it('builds hardware-specific video and image FFmpeg args', () => {
    const nvenc = buildFfmpegArgs({
      encoder: 'h264_nvenc',
      targetExt: 'mp4',
      qualityCrf: 22,
      scalePct: 75,
      fps: 30,
      stripAudio: true,
      stripMetadata: true,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
    });
    expect(nvenc).toEqual([
      '-map_metadata', '-1',
      '-c:v', 'h264_nvenc',
      '-cq', '22',
      '-vf', 'scale=iw*0.75:-2',
      '-r', '30',
      '-an',
    ]);

    const qsv = buildFfmpegArgs({
      encoder: 'h264_qsv',
      targetExt: 'mp4',
      qualityCrf: 24,
      scalePct: 100,
      fps: null,
      stripAudio: false,
      stripMetadata: false,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
    });
    expect(qsv).toEqual(['-c:v', 'h264_qsv', '-global_quality', '24', '-c:a', 'copy']);

    const amf = buildFfmpegArgs({
      encoder: 'h264_amf',
      targetExt: 'mp4',
      qualityCrf: 20,
      scalePct: 100,
      fps: null,
      stripAudio: false,
      stripMetadata: false,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
    });
    expect(amf).toContain('-qp_i');
    expect(amf).toContain('-qp_p');

    const vt = buildFfmpegArgs({
      encoder: 'h264_videotoolbox',
      targetExt: 'mp4',
      qualityCrf: 20,
      scalePct: 100,
      fps: null,
      stripAudio: false,
      stripMetadata: false,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
    });
    expect(vt).toContain('-q:v');

    const webp = buildFfmpegArgs({
      encoder: 'libx264',
      targetExt: 'webp',
      qualityCrf: 20,
      scalePct: 50,
      fps: null,
      stripAudio: false,
      stripMetadata: true,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
    });
    expect(webp).toContain('-quality');
    expect(webp).toContain('scale=iw*0.50:-1');

    const frames = buildFfmpegArgs({
      encoder: 'libx264',
      targetExt: 'png',
      qualityCrf: 18,
      scalePct: 100,
      fps: 2,
      stripAudio: true,
      stripMetadata: true,
      extractFrames: true,
      outputTemplate: '{dir}/frames/{name}_%04d.{ext}',
    });
    expect(frames).toEqual(['-map_metadata', '-1', '-vf', 'fps=2', '-an']);
  });

  it('quotes paths with spaces in CLI preview', () => {
    const cmd = buildFfmpegCliPreview(
      'C:/My Media/clip 1.mov',
      'C:/My Media/out/clip 1.mp4',
      ['-c:v', 'libx264', '-crf', '23']
    );
    expect(cmd).toBe(
      'ffmpeg -y -hide_banner -i "C:/My Media/clip 1.mov" -c:v libx264 -crf 23 "C:/My Media/out/clip 1.mp4"'
    );
  });

  it('serializes and parses custom presets safely', () => {
    const presets = getBuiltInPresets();
    const custom = {
      id: 'custom-1',
      name: 'My WebP',
      description: 'Tight WebP',
      builtIn: false,
      settings: { targetExt: 'webp', qualityCrf: 26 },
    };
    const json = serializeCustomPresets([...presets, custom]);
    const parsed = parseCustomPresets(json);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe('My WebP');
    expect(parsed[0].builtIn).toBe(false);
    expect(parseCustomPresets('{invalid')).toEqual([]);
    expect(parseCustomPresets(null)).toEqual([]);
  });

  it('reorders queue items, computes byte deltas, and formats elapsed time', () => {
    expect(reorderItems(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(reorderItems(['a', 'b'], -1, 1)).toEqual(['a', 'b']);
    expect(computeByteDelta(1000, 250)).toEqual({ pctLabel: '-75%', improved: true });
    expect(computeByteDelta(1000, 1200)).toEqual({ pctLabel: '+20%', improved: false });
    expect(computeByteDelta(0, 100)).toBeNull();
    expect(formatElapsedShort(4200)).toBe('4s');
    expect(formatElapsedShort(75000)).toBe('1m 15s');
  });
});

describe('motionTokens launch overlay lifecycle', () => {
  it('auto-dismisses after timeout and respects cleanup', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      matchMedia: () => ({ matches: false }),
    });
    vi.stubGlobal('document', { documentElement: { dataset: {} } });

    const done = vi.fn();
    const cancel = createLaunchAutoDismiss(done, 780);
    vi.advanceTimersByTime(700);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(done).toHaveBeenCalledTimes(1);
    cancel();
  });

  it('skips immediately when reduced motion is enabled', () => {
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      matchMedia: () => ({ matches: true }),
    });
    vi.stubGlobal('document', { documentElement: { dataset: {} } });

    const done = vi.fn();
    createLaunchAutoDismiss(done, 780);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('ffmpegErrorMap', () => {
  it('maps GPU encoder initialization failures to CPU x264 recovery', () => {
    const res = mapFfmpegError(
      '[h264_nvenc @ 0x7f] Cannot load libcuda.so.1 / OpenEncodeSessionEx failed: unsupported device',
      'h264_nvenc'
    );
    expect(res.code).toBe('gpu-encoder');
    expect(res.title).toMatch(/GPU encoder/i);
    expect(res.recovery?.id).toBe('switch-cpu-x264');
  });

  it('maps permission errors to Choose Output Folder recovery', () => {
    const res = mapFfmpegError(
      'C:/Windows/System32/out.mp4: Permission denied',
      'libx264'
    );
    expect(res.code).toBe('permission');
    expect(res.recovery?.id).toBe('choose-output-folder');
  });

  it('maps locked files and invalid args cleanly', () => {
    const locked = mapFfmpegError('The process cannot access the file because it is being used by another process.', 'libx264');
    expect(locked.code).toBe('file-locked');
    expect(locked.recovery?.id).toBe('retry');

    const invalid = mapFfmpegError('Unrecognized option -badflag. Error parsing option.', 'libx264');
    expect(invalid.code).toBe('invalid-args');
  });

  it('provides a clear unknown fallback preserving raw log', () => {
    const raw = 'mystery ffmpeg stderr line 42';
    const gpuFallback = mapFfmpegError(raw, 'h264_qsv');
    expect(gpuFallback.code).toBe('unknown');
    expect(gpuFallback.rawLog).toBe(raw);
    expect(gpuFallback.recovery?.id).toBe('switch-cpu-x264');

    const cpuFallback = mapFfmpegError(raw, 'libx264');
    expect(cpuFallback.code).toBe('unknown');
    expect(cpuFallback.rawLog).toBe(raw);
    expect(cpuFallback.recovery?.id).toBe('retry');
  });
});

describe('safe output path and queue undo helpers', () => {
  it('never overwrites input file and increments _converted suffixes on collision', () => {
    const sameAsInput = resolveSafeOutputPath(
      'C:/media/photo.png',
      'C:/media/photo.png',
      [],
      false
    );
    expect(sameAsInput.collisionAvoided).toBe(true);
    expect(sameAsInput.reason).toBe('matches-input');
    expect(sameAsInput.outputPath).toBe('C:/media/photo_converted.png');

    // Even if allowOverwrite is true, original input file stays protected.
    const protectedInput = resolveSafeOutputPath(
      'C:/media/photo.png',
      'C:/media/photo.png',
      [],
      true
    );
    expect(protectedInput.collisionAvoided).toBe(true);
    expect(protectedInput.outputPath).toBe('C:/media/photo_converted.png');

    const existing = ['C:/media/out/clip.mp4', 'C:/media/out/clip_converted.mp4'];
    const incremented = resolveSafeOutputPath(
      'C:/media/out/clip.mp4',
      'C:/media/clip.mov',
      existing,
      false
    );
    expect(incremented.collisionAvoided).toBe(true);
    expect(incremented.reason).toBe('exists');
    expect(incremented.outputPath).toBe('C:/media/out/clip_converted_2.mp4');

    const overwriteAllowed = resolveSafeOutputPath(
      'C:/media/out/clip.mp4',
      'C:/media/clip.mov',
      existing,
      true
    );
    expect(overwriteAllowed.collisionAvoided).toBe(false);
    expect(overwriteAllowed.outputPath).toBe('C:/media/out/clip.mp4');

    // Frame sequence patterns are preserved untouched.
    const seq = resolveSafeOutputPath('C:/media/frames/clip_%04d.png', 'C:/media/clip.mp4', [], false);
    expect(seq.outputPath).toBe('C:/media/frames/clip_%04d.png');
    expect(seq.collisionAvoided).toBe(false);
  });

  it('restores removed queue items at original indices without duplicates', () => {
    type Row = { id: string; label: string };
    const initial: Row[] = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
      { id: 'c', label: 'C' },
      { id: 'd', label: 'D' },
    ];
    const afterRemove = [initial[0], initial[3]];
    const restored = restoreRemovedItems(
      afterRemove,
      [
        { item: initial[2], index: 2 },
        { item: initial[1], index: 1 },
        { item: initial[0], index: 0 }, // duplicate should be ignored
      ],
      (r) => r.id
    );
    expect(restored.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('maps CRF values to plain-English quality labels', () => {
    expect(getQualityLabel(15)).toBe('High');
    expect(getQualityLabel(23)).toBe('Balanced');
    expect(getQualityLabel(32)).toBe('Smaller');
  });
});
