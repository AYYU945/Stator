import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFfmpegArgs,
  buildFfmpegCliPreview,
  computeAspectCropRect,
  computeByteDelta,
  computeTargetVideoBitrateKbps,
  formatElapsedShort,
  formatTimecodeMs,
  getBuiltInPresets,
  getQualityLabel,
  parseCustomPresets,
  pickNextRunnableJobs,
  reorderItems,
  resolveCropPixels,
  resolveSafeOutputPath,
  restoreRemovedItems,
  serializeCustomPresets,
} from '../desktop/desktopPresets.ts';
import {
  createDefaultAgentPolicy,
  evaluatePlaygroundDryRun,
  isPathWithinAllowedRoots,
} from '../desktop/agentPolicy.ts';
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

describe('v2.2.5 target size, trim/crop, concurrency, and agent policy', () => {
  it('computes target video bitrate subtracting audio and 5% container margin with floor clamp', () => {
    const res = computeTargetVideoBitrateKbps(10, 20, { audioBitrateKbps: 128 });
    // 10 MiB * 0.95 * 8 / 20s ~= 3984 kbps total; minus 128 kbps audio ~= 3856 kbps
    expect(res.overheadMarginPct).toBe(5);
    expect(res.audioBitrateKbps).toBe(128);
    expect(res.videoBitrateKbps).toBeGreaterThan(3800);
    expect(res.videoBitrateKbps).toBeLessThan(3900);
    expect(res.clampedToFloor).toBe(false);

    const muted = computeTargetVideoBitrateKbps(10, 20, { stripAudio: true });
    expect(muted.audioBitrateKbps).toBe(0);
    expect(muted.videoBitrateKbps).toBe(muted.totalBitrateKbps);

    const floored = computeTargetVideoBitrateKbps(0.5, 600, { audioBitrateKbps: 128, minFloorKbps: 120 });
    expect(floored.clampedToFloor).toBe(true);
    expect(floored.videoBitrateKbps).toBe(120);
  });

  it('wires trim, crop, and target-size flags and disables -c copy when crop is active', () => {
    const fastCut = buildFfmpegArgs({
      encoder: 'libx264',
      targetExt: 'mp4',
      qualityCrf: 22,
      scalePct: 100,
      fps: null,
      stripAudio: false,
      stripMetadata: true,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
      sourceDurationSec: 30,
      trim: { enabled: true, startSec: 2.5, endSec: 10.5, streamCopy: true },
    });
    expect(fastCut).toEqual(['-ss', '2.500', '-to', '10.500', '-map_metadata', '-1', '-c', 'copy']);

    const cropped = buildFfmpegArgs({
      encoder: 'libx264',
      targetExt: 'mp4',
      qualityCrf: 22,
      scalePct: 100,
      fps: null,
      stripAudio: false,
      stripMetadata: true,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
      sourceWidth: 1920,
      sourceHeight: 1080,
      trim: { enabled: true, startSec: 1, endSec: 5, streamCopy: true },
      crop: { enabled: true, preset: '1:1', x: 0.25, y: 0, w: 0.5, h: 1 },
    });
    expect(cropped.join(' ')).not.toContain('-c copy');
    expect(cropped).toContain('-c:v');
    expect(cropped).toContain('libx264');
    expect(cropped).toContain('-vf');
    expect(cropped).toContain('crop=960:1080:480:0');

    const targetSized = buildFfmpegArgs({
      encoder: 'libx264',
      targetExt: 'mp4',
      qualityCrf: 22,
      scalePct: 100,
      fps: null,
      stripAudio: false,
      stripMetadata: true,
      extractFrames: false,
      outputTemplate: '{dir}/out/{name}.{ext}',
      qualityMode: 'target-size',
      targetSizeMb: 10,
      sourceDurationSec: 20,
    });
    expect(targetSized).toContain('-b:v');
    expect(targetSized).toContain('-maxrate');
    expect(targetSized).toContain('-bufsize');

    expect(formatTimecodeMs(65.432)).toBe('00:01:05.432');
    const square = computeAspectCropRect('1:1', 1600, 800);
    expect(resolveCropPixels({ enabled: true, preset: '1:1', ...square }, 1600, 800)).toEqual({
      x: 400,
      y: 0,
      width: 800,
      height: 800,
    });
  });

  it('schedules parallel CPU image workers while strictly serializing GPU video jobs', () => {
    const pending = [
      { jobId: 'gpu-1', usesGpuEncoder: true },
      { jobId: 'gpu-2', usesGpuEncoder: true },
      { jobId: 'cpu-1', usesGpuEncoder: false },
      { jobId: 'cpu-2', usesGpuEncoder: false },
    ];
    const picked = pickNextRunnableJobs(pending, [], 2);
    expect(picked.map((j) => j.jobId)).toEqual(['gpu-1', 'cpu-1']);

    const whileGpuRunning = pickNextRunnableJobs(
      [{ jobId: 'gpu-2', usesGpuEncoder: true }, { jobId: 'cpu-2', usesGpuEncoder: false }],
      [{ jobId: 'gpu-1', usesGpuEncoder: true }],
      2
    );
    expect(whileGpuRunning.map((j) => j.jobId)).toEqual(['cpu-2']);

    const cpuOnly = pickNextRunnableJobs(
      [{ jobId: 'c1', usesGpuEncoder: false }, { jobId: 'c2', usesGpuEncoder: false }, { jobId: 'c3', usesGpuEncoder: false }],
      [],
      3
    );
    expect(cpuOnly.map((j) => j.jobId)).toEqual(['c1', 'c2', 'c3']);
  });

  it('enforces allowed workspace roots, rejects traversal, and evaluates playground dry-runs', () => {
    const roots = ['C:/Projects/Stator/media'];
    expect(isPathWithinAllowedRoots('C:/Projects/Stator/media/a.png', roots)).toBe(true);
    expect(isPathWithinAllowedRoots('C:/Projects/Stator/media/../secret.png', roots)).toBe(false);
    expect(isPathWithinAllowedRoots('D:/Other/a.png', roots)).toBe(false);
    expect(isPathWithinAllowedRoots('D:/Other/a.png', [])).toBe(true);

    const policy = createDefaultAgentPolicy();
    policy.tools.stator_trim_crop = false;
    policy.allowedRoots = roots;
    policy.maxOutputMb = 10;

    const blocked = evaluatePlaygroundDryRun(
      'stator_trim_crop',
      {
        inputPath: 'C:/Projects/Stator/media/in.mp4',
        outputPath: 'C:/Outside/out.mp4',
        targetMb: 25,
      },
      policy
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.reasons.length).toBeGreaterThanOrEqual(3);
  });
});
