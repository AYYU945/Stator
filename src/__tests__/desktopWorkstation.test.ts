import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildFfmpegArgs,
  buildFfmpegCliPreview,
  computeByteDelta,
  formatElapsedShort,
  getBuiltInPresets,
  parseCustomPresets,
  reorderItems,
  serializeCustomPresets,
} from '../desktop/desktopPresets.ts';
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
