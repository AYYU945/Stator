import { describe, expect, it } from 'vitest';
import { DEFAULT_MEDIA_EFFECTS, DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';
import {
  applyChromaBgRemoval,
  applyPixelEffectsBuffer,
  buildEffectsCssFilter,
  detectAutoCropBounds,
  hasActiveMediaEffects,
} from '../utils/pixelEffects.ts';
import {
  computeSpriteCutCells,
  cullDuplicateAnimationFrames,
} from '../utils/spriteAndFrameTools.ts';
import {
  buildFFmpegTranscodeArgs,
  buildGifOptimizeArgs,
  buildRepairMediaArgs,
} from '../utils/ffmpegArgs.ts';

function makeSolidRgba(w: number, h: number, r: number, g: number, b: number, a: number = 255) {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = r;
    buf[i + 1] = g;
    buf[i + 2] = b;
    buf[i + 3] = a;
  }
  return buf;
}

describe('Ezgif Pixel Effects Engine', () => {
  it('detects active media effects accurately', () => {
    expect(hasActiveMediaEffects(DEFAULT_MEDIA_EFFECTS)).toBe(false);
    expect(
      hasActiveMediaEffects({ ...DEFAULT_MEDIA_EFFECTS, colorMode: 'grayscale' })
    ).toBe(true);
    expect(
      hasActiveMediaEffects({ ...DEFAULT_MEDIA_EFFECTS, pixelArtSize: 8 })
    ).toBe(true);
    expect(
      hasActiveMediaEffects({ ...DEFAULT_MEDIA_EFFECTS, borderRadiusPx: 16 })
    ).toBe(true);
  });

  it('builds combined CSS preview filters for tone and effects', () => {
    const css = buildEffectsCssFilter(
      { exposure: 10, contrast: 0, saturation: 0, temperature: 0, sharpen: 0, blur: 0 },
      { ...DEFAULT_MEDIA_EFFECTS, colorMode: 'sepia', hueRotate: 45 }
    );
    expect(css).toContain('brightness(1.10)');
    expect(css).toContain('sepia(1)');
    expect(css).toContain('hue-rotate(45deg)');
  });

  it('auto-crops transparent padding margins', () => {
    const w = 20;
    const h = 20;
    const buf = makeSolidRgba(w, h, 0, 0, 0, 0);
    // Draw opaque center square from (4,5) to (15,14)
    for (let y = 5; y < 15; y++) {
      for (let x = 4; x < 16; x++) {
        const i = (y * w + x) * 4;
        buf[i] = 200;
        buf[i + 1] = 80;
        buf[i + 2] = 40;
        buf[i + 3] = 255;
      }
    }
    const bounds = detectAutoCropBounds(buf, w, h, 10);
    expect(bounds).not.toBeNull();
    expect(bounds).toEqual({ x: 4, y: 5, w: 12, h: 10 });
  });

  it('auto-crops solid white margins', () => {
    const w = 20;
    const h = 20;
    const buf = makeSolidRgba(w, h, 255, 255, 255, 255);
    for (let y = 4; y < 16; y++) {
      for (let x = 6; x < 14; x++) {
        const i = (y * w + x) * 4;
        buf[i] = 20;
        buf[i + 1] = 20;
        buf[i + 2] = 20;
        buf[i + 3] = 255;
      }
    }
    const bounds = detectAutoCropBounds(buf, w, h, 16);
    expect(bounds).not.toBeNull();
    expect(bounds).toEqual({ x: 6, y: 4, w: 8, h: 12 });
  });

  it('removes matching chroma background color while preserving foreground', () => {
    const buf = new Uint8ClampedArray([
      0, 255, 0, 255, // green screen pixel
      200, 30, 30, 255, // red foreground pixel
    ]);
    applyChromaBgRemoval(buf, {
      enabled: true,
      targetColor: '#00FF00',
      tolerance: 20,
      feather: 4,
    });
    expect(buf[3]).toBe(0);
    expect(buf[7]).toBe(255);
  });

  it('applies invert, pixel art, distortion, and selective censor regions cleanly', () => {
    const w = 16;
    const h = 16;
    const buf = makeSolidRgba(w, h, 100, 150, 200, 255);
    // Add high-contrast stripe to observe pixelate/blur/swirl without throwing
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if ((x + y) % 2 === 0) {
          const i = (y * w + x) * 4;
          buf[i] = 240;
          buf[i + 1] = 10;
          buf[i + 2] = 20;
        }
      }
    }

    const inverted = new Uint8ClampedArray(buf);
    applyPixelEffectsBuffer(inverted, w, h, {
      ...DEFAULT_MEDIA_EFFECTS,
      colorMode: 'invert',
    });
    expect(inverted[0]).toBe(255 - buf[0]);
    expect(inverted[1]).toBe(255 - buf[1]);

    const pixelated = new Uint8ClampedArray(buf);
    applyPixelEffectsBuffer(pixelated, w, h, {
      ...DEFAULT_MEDIA_EFFECTS,
      pixelArtSize: 4,
    });
    // Pixels within the same 4x4 block must be uniform
    expect(pixelated[0]).toBe(pixelated[4]);
    expect(pixelated[1]).toBe(pixelated[5]);

    const censored = new Uint8ClampedArray(buf);
    applyPixelEffectsBuffer(censored, w, h, {
      ...DEFAULT_MEDIA_EFFECTS,
      distortion: 'swirl',
      distortionStrength: 40,
      censorRegions: [
        { id: 'r1', x: 0.25, y: 0.25, w: 0.5, h: 0.5, mode: 'pixelate', strength: 8 },
        { id: 'r2', x: 0, y: 0, w: 0.25, h: 0.25, mode: 'blur', strength: 6 },
      ],
    });
    expect(censored.length).toBe(buf.length);
  });
});

describe('Ezgif Sprite Sheet & Frame Deduplication Tools', () => {
  it('computes grid sprite cells with margin and spacing', () => {
    const cells = computeSpriteCutCells(264, 134, {
      mode: 'grid',
      cols: 4,
      rows: 2,
      tileWidth: 64,
      tileHeight: 64,
      marginX: 2,
      marginY: 2,
      spacingX: 2,
      spacingY: 2,
    });
    expect(cells).toHaveLength(8);
    expect(cells[0]).toMatchObject({ x: 2, y: 2, w: 63, h: 64, col: 0, row: 0 });
    expect(cells[7]).toMatchObject({ col: 3, row: 1 });
  });

  it('computes tileSize sprite cells accurately', () => {
    const cells = computeSpriteCutCells(128, 64, {
      mode: 'tileSize',
      cols: 1,
      rows: 1,
      tileWidth: 32,
      tileHeight: 32,
    });
    expect(cells).toHaveLength(8);
    expect(cells[1]).toMatchObject({ x: 32, y: 0, w: 32, h: 32 });
    expect(cells[4]).toMatchObject({ x: 0, y: 32, w: 32, h: 32 });
  });

  it('culls near-duplicate frames and folds dropped durations into predecessor', () => {
    const red = makeSolidRgba(8, 8, 220, 20, 20, 255);
    const almostRed = makeSolidRgba(8, 8, 221, 20, 20, 255);
    const blue = makeSolidRgba(8, 8, 20, 40, 220, 255);

    const { retained, droppedCount } = cullDuplicateAnimationFrames(
      [
        { durationMs: 100, rgba: red },
        { durationMs: 100, rgba: almostRed },
        { durationMs: 100, rgba: blue },
        { durationMs: 100, rgba: blue },
      ],
      4
    );
    expect(droppedCount).toBe(2);
    expect(retained).toHaveLength(2);
    expect(retained[0].durationMs).toBe(200);
    expect(retained[1].durationMs).toBe(200);
  });
});

describe('Ezgif FFmpeg Argument Builders', () => {
  it('builds granular GIF args with 2-256 colors, loop count, frame drop, and Floyd-Steinberg dither', () => {
    const { transcodeArgs } = buildFFmpegTranscodeArgs({
      inputName: 'in.mp4',
      outputName: 'out.gif',
      inputExt: 'mp4',
      targetFormat: 'GIF',
      threads: 1,
      preset: {
        ...DEFAULT_PRESET_SETTINGS,
        gifFps: '12',
        gifMaxColors: 64,
        gifLoopCount: 3,
        gifDither: 'floyd_steinberg',
        gifFrameDrop: 'every2',
        gifTransparencyOpt: true,
      },
    });
    const vf = transcodeArgs[transcodeArgs.indexOf('-vf') + 1];
    expect(vf).toContain('fps=12');
    expect(vf).toContain("select='not(mod(n,2))'");
    expect(vf).toContain('palettegen=max_colors=64:reserve_transparent=1:stats_mode=diff');
    expect(vf).toContain('paletteuse=dither=floyd_steinberg:diff_mode=rectangle');
    expect(transcodeArgs[transcodeArgs.indexOf('-loop') + 1]).toBe('3');
  });

  it('builds APNG, Animated WebP, and Animated AVIF pipelines from video', () => {
    const apng = buildFFmpegTranscodeArgs({
      inputName: 'clip.mp4',
      outputName: 'clip.apng',
      inputExt: 'mp4',
      targetFormat: 'APNG',
      threads: 1,
      preset: { ...DEFAULT_PRESET_SETTINGS, gifLoopCount: 2 },
    });
    expect(apng.transcodeArgs).toContain('apng');
    expect(apng.transcodeArgs[apng.transcodeArgs.indexOf('-plays') + 1]).toBe('2');

    const webp = buildFFmpegTranscodeArgs({
      inputName: 'clip.mp4',
      outputName: 'clip.webp',
      inputExt: 'mp4',
      targetFormat: 'WEBP',
      threads: 1,
      preset: { ...DEFAULT_PRESET_SETTINGS, imageQuality: 78 },
    });
    expect(webp.transcodeArgs).toContain('libwebp');
    expect(webp.transcodeArgs[webp.transcodeArgs.indexOf('-q:v') + 1]).toBe('78');

    const avif = buildFFmpegTranscodeArgs({
      inputName: 'clip.mp4',
      outputName: 'clip.avif',
      inputExt: 'mp4',
      targetFormat: 'AVIF',
      threads: 1,
      preset: { ...DEFAULT_PRESET_SETTINGS, imageQuality: 75 },
    });
    expect(avif.transcodeArgs).toContain('libaom-av1');
    expect(avif.transcodeArgs).toContain('-still-picture');
  });

  it('builds flipV, custom angle, reverse playback, and 4x audio speed chain for MP4', () => {
    const { transcodeArgs } = buildFFmpegTranscodeArgs({
      inputName: 'in.mp4',
      outputName: 'out.mp4',
      inputExt: 'mp4',
      targetFormat: 'MP4',
      threads: 1,
      preset: {
        ...DEFAULT_PRESET_SETTINGS,
        flipV: true,
        customAngle: 15,
        rotateFillColor: '#112233',
        reversePlayback: true,
        playbackSpeed: 4,
      },
    });
    const vf = transcodeArgs[transcodeArgs.indexOf('-vf') + 1];
    const af = transcodeArgs[transcodeArgs.indexOf('-af') + 1];
    expect(vf).toContain('vflip');
    expect(vf).toContain('rotate=');
    expect(vf).toContain('0x112233');
    expect(vf).toContain('reverse');
    expect(af).toContain('atempo=2.0,atempo=2.0');
    expect(af).toContain('areverse');
  });

  it('builds optimizer and repair FFmpeg args cleanly', () => {
    const optArgs = buildGifOptimizeArgs({
      inputName: 'in.gif',
      outputName: 'opt.gif',
      outputFormat: 'GIF',
      maxColors: 96,
      lossyLevel: 100,
      dither: 'bayer',
      frameDrop: 'every3',
      transparencyOpt: true,
      maxWidth: 480,
      loopCount: 0,
    });
    const optVf = optArgs[optArgs.indexOf('-vf') + 1];
    expect(optVf).toContain("select='not(mod(n,3))'");
    expect(optVf).toContain('hqdn3d=');
    expect(optVf).toContain('max_colors=96');
    expect(optVf).toContain('diff_mode=rectangle');

    const repairArgs = buildRepairMediaArgs('broken.gif', 'fixed.gif', 'GIF');
    expect(repairArgs).toContain('-err_detect');
    expect(repairArgs).toContain('ignore_err');
    expect(repairArgs).toContain('+genpts+igndts+discardcorrupt');
  });
});
