import { spawn, spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  enforceAgentPolicy,
  loadAllPresets,
  PolicyBlockedError,
} from './config.js';
import {
  buildContactSheetFilter,
  buildTrimCropArgs,
  findPresetByIdOrName,
  parseProbeOutput,
} from './extraTools.js';
import {
  appendAgentEvent,
  endSessionHeartbeat,
  resolveAgentStateDir,
  setActiveTool,
  startSessionHeartbeat,
} from './telemetry.js';
import {
  runDoctor,
  statorDesktopHandoff,
  statorExtractTokens,
  statorScrubExif,
  statorShipWebAssets,
  statorVideoToFrames,
  statorVisualQa,
} from './tools.js';

let tmpDir = '';
let beforePng = '';
let afterPng = '';
let blankPng = '';
let palettePng = '';
let dirtyJpg = '';

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'stator-agent-test-'));

  // Synthetic UI baseline: light canvas with a dark button box at (40,40,80,40)
  beforePng = path.join(tmpDir, 'before.png');
  await sharp({
    create: { width: 320, height: 200, channels: 4, background: { r: 248, g: 247, b: 244, alpha: 1 } },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 80, height: 40, channels: 4, background: { r: 25, g: 26, b: 29, alpha: 1 } },
        })
          .png()
          .toBuffer(),
        left: 40,
        top: 40,
      },
    ])
    .png()
    .toFile(beforePng);

  // Shifted UI box at (64,52,80,40) + edge-touching bar at bottom edge
  afterPng = path.join(tmpDir, 'after.png');
  await sharp({
    create: { width: 320, height: 200, channels: 4, background: { r: 248, g: 247, b: 244, alpha: 1 } },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 80, height: 40, channels: 4, background: { r: 25, g: 26, b: 29, alpha: 1 } },
        })
          .png()
          .toBuffer(),
        left: 64,
        top: 52,
      },
    ])
    .png()
    .toFile(afterPng);

  // Blank canvas (>92% solid)
  blankPng = path.join(tmpDir, 'blank.png');
  await sharp({
    create: { width: 200, height: 150, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  })
    .png()
    .toFile(blankPng);

  // Two-tone palette fixture (graphite + ivory + crimson accent)
  palettePng = path.join(tmpDir, 'palette.png');
  await sharp({
    create: { width: 240, height: 120, channels: 4, background: { r: 16, g: 17, b: 18, alpha: 1 } },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 100, height: 120, channels: 4, background: { r: 248, g: 247, b: 244, alpha: 1 } },
        })
          .png()
          .toBuffer(),
        left: 100,
        top: 0,
      },
      {
        input: await sharp({
          create: { width: 40, height: 120, channels: 4, background: { r: 220, g: 38, b: 38, alpha: 1 } },
        })
          .png()
          .toBuffer(),
        left: 200,
        top: 0,
      },
    ])
    .png()
    .toFile(palettePng);

  // JPEG with embedded EXIF metadata
  dirtyJpg = path.join(tmpDir, 'dirty.jpg');
  await sharp({
    create: { width: 160, height: 120, channels: 3, background: { r: 40, g: 80, b: 120 } },
  })
    .withExif({
      IFD0: {
        Artist: 'Stator QA Test',
        Copyright: 'Test Fixture',
        Make: 'TestCam',
      },
    })
    .jpeg({ quality: 90 })
    .toFile(dirtyJpg);
});

afterAll(async () => {
  if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('stator-agent tools', () => {
  it('detects shifted UI box, clusters diffRegions, flags blank canvas, and writes vision-diff-strip.png', async () => {
    const outDir = path.join(tmpDir, 'qa-out');
    const res = await statorVisualQa({ beforePath: beforePng, afterPath: afterPng, outDir });
    expect(res.pass).toBe(false);
    expect(res.changedPct).toBeGreaterThan(1);
    expect(res.diffRegions.length).toBeGreaterThanOrEqual(1);
    const stat = await fs.stat(res.stripPath);
    expect(stat.size).toBeGreaterThan(100);

    const blankRes = await statorVisualQa({ beforePath: beforePng, afterPath: blankPng, outDir });
    expect(blankRes.heuristics.blankCanvas).toBe(true);
    expect(blankRes.pass).toBe(false);
  });

  it('ships icons (including favicon.ico), responsive WebP/AVIF, LQIP, and HTML snippets', async () => {
    const outDir = path.join(tmpDir, 'web-assets');
    const res = await statorShipWebAssets({ inputPath: palettePng, outDir, mode: 'all' });
    expect(res.icons.some((i) => i.file === 'favicon.ico')).toBe(true);
    expect(res.icons.some((i) => i.file === 'pwa-512x512.png')).toBe(true);
    expect(res.responsive.some((r) => r.format === 'webp')).toBe(true);
    expect(res.responsive.some((r) => r.format === 'avif')).toBe(true);
    expect(res.lqipDataUri).toMatch(/^data:image\/webp;base64,/);
    expect(res.headTags).toContain('apple-touch-icon');
    expect(res.pictureSnippet).toContain('<picture>');
    const icoBuf = await fs.readFile(path.join(outDir, 'favicon.ico'));
    expect(icoBuf.readUInt16LE(2)).toBe(1); // ICO header magic
  });

  it('extracts OKLCH tokens, Tailwind v4 @theme CSS, and WCAG matrix', async () => {
    const res = await statorExtractTokens({ imagePath: palettePng, count: 3 });
    expect(res.tokens.length).toBe(3);
    expect(res.tokens[0].oklchCss).toMatch(/^oklch\(/);
    expect(res.tailwindThemeCss).toContain('@theme {');
    expect(res.wcagMatrix.length).toBe(3);
    expect(res.wcagMatrix.some((p) => p.aaaNormal)).toBe(true);
  });

  it('scrubs embedded EXIF metadata and verifies 0 residual tags', async () => {
    const checkBefore = await statorScrubExif({ targetPath: dirtyJpg, checkOnly: true });
    expect(checkBefore.dirtyCount).toBe(1);
    expect(checkBefore.files[0].status).toBe('dirty');

    const scrubbedDir = path.join(tmpDir, 'scrubbed');
    const scrubbed = await statorScrubExif({ targetPath: dirtyJpg, outDir: scrubbedDir });
    expect(scrubbed.scrubbedCount).toBe(1);
    expect(scrubbed.verifiedCleanCount).toBe(1);
    expect(scrubbed.files[0].afterTagCount).toBe(0);
    expect(scrubbed.files[0].verifiedClean).toBe(true);
  });

  it('extracts keyframes from synthetic video when ffmpeg is available', async () => {
    const doc = await runDoctor();
    if (!doc.ffmpeg.ok) return;

    const vidPath = path.join(tmpDir, 'sample.mp4');
    const gen = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=white:s=320x180:d=1.5:r=10',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=320x180:d=1.5:r=10',
        '-filter_complex',
        '[0:v][1:v]concat=n=2:v=1:a=0',
        '-pix_fmt',
        'yuv420p',
        vidPath,
      ],
      { encoding: 'utf8', windowsHide: true }
    );
    expect(gen.status).toBe(0);

    const outDir = path.join(tmpDir, 'frames-out');
    const res = await statorVideoToFrames({ videoPath: vidPath, outDir, sampleFps: 4, maxFrames: 6 });
    expect(res.keptFrameCount).toBeGreaterThanOrEqual(2);
    expect((await fs.stat(res.contactSheetPath)).size).toBeGreaterThan(200);
    expect((await fs.stat(res.metadataPath)).size).toBeGreaterThan(20);
  });

  it('stator doctor CLI exits cleanly with structured JSON', () => {
    const cliPath = path.resolve(process.cwd(), 'dist/cli.js');
    const run = spawnSync(process.execPath, [cliPath, 'doctor', '--json'], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    const parsed = JSON.parse(run.stdout) as { ok: boolean; sharp: { ok: boolean } };
    expect(parsed.ok).toBe(true);
    expect(parsed.sharp.ok).toBe(true);
  });

  it('writes .stator/handoff/pending.json and resolves when result.json appears', async () => {
    const ws = path.join(tmpDir, 'handoff-ws');
    const pendingRes = await statorDesktopHandoff({
      imagePath: palettePng,
      workspaceDir: ws,
      instruction: 'Refine edge feathering',
      mode: 'bg-remover',
      timeoutSec: 0,
    });
    expect(pendingRes.status).toBe('pending');
    const rawPending = JSON.parse(await fs.readFile(pendingRes.handoffPath, 'utf8')) as {
      id: string;
      instruction: string;
      mode: string;
    };
    expect(rawPending.instruction).toBe('Refine edge feathering');
    expect(rawPending.mode).toBe('bg-remover');

    // Simulate Stator Desktop Studio writing result.json concurrently while polling
    const waitPromise = statorDesktopHandoff({
      imagePath: palettePng,
      workspaceDir: ws,
      instruction: 'Check cutout',
      mode: 'studio',
      timeoutSec: 3,
    });
    await new Promise((r) => setTimeout(r, 150));
    const activePending = JSON.parse(await fs.readFile(pendingRes.handoffPath, 'utf8')) as { id: string };
    await fs.writeFile(
      pendingRes.resultPath,
      JSON.stringify({
        schema: 'stator.handoff.result.v1',
        id: activePending.id,
        status: 'completed',
        note: 'Done',
      }),
      'utf8'
    );
    const doneRes = await waitPromise;
    expect(doneRes.status).toBe('completed');
    expect(doneRes.result?.note).toBe('Done');
  });

  it('stator-mcp responds over stdio to tools/list and tools/call', async () => {
    const mcpPath = path.resolve(process.cwd(), 'dist/mcp.js');
    const child = spawn(process.execPath, [mcpPath], { stdio: ['pipe', 'pipe', 'pipe'] });

    const responses: Array<Record<string, unknown>> = [];
    let buffer = '';
    const waitForId = (id: number) =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timeout waiting for MCP response ${id}`)), 10000);
        const check = () => {
          const hit = responses.find((r) => r.id === id);
          if (hit) {
            clearTimeout(timer);
            resolve(hit);
            return true;
          }
          return false;
        };
        if (check()) return;
        const onData = () => {
          if (check()) child.stdout.off('data', onData);
        };
        child.stdout.on('data', onData);
      });

    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          responses.push(JSON.parse(line) as Record<string, unknown>);
        } catch {
          // ignore non-JSON lines
        }
      }
    });

    const send = (obj: Record<string, unknown>) => {
      child.stdin.write(`${JSON.stringify(obj)}\n`);
    };

    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'vitest', version: '1.0.0' },
        },
      });
      const initRes = await waitForId(1);
      expect(initRes.result).toBeTruthy();

      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      const listRes = await waitForId(2);
      const tools = ((listRes.result as { tools?: Array<{ name: string }> }).tools ?? []).map((t) => t.name);
      expect(tools).toEqual(
        expect.arrayContaining([
          'stator_visual_qa',
          'stator_video_to_frames',
          'stator_ship_web_assets',
          'stator_extract_tokens',
          'stator_scrub_exif',
          'stator_desktop_handoff',
          'stator_probe_media',
          'stator_trim_crop',
          'stator_contact_sheet',
          'stator_list_presets',
          'stator_run_preset',
        ])
      );

      send({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'stator_extract_tokens',
          arguments: { imagePath: palettePng, count: 3 },
        },
      });
      const callRes = await waitForId(3);
      const text = ((callRes.result as { content?: Array<{ text: string }> }).content ?? [])[0]?.text;
      expect(text).toContain('@theme {');
      expect(text).toContain('oklch(');
    } finally {
      child.kill();
    }
  });

  it('writes and cleans up session heartbeat and records events.jsonl via STATOR_AGENT_STATE_DIR', async () => {
    const stateDir = path.join(tmpDir, 'agent-state');
    const prevEnv = process.env.STATOR_AGENT_STATE_DIR;
    process.env.STATOR_AGENT_STATE_DIR = stateDir;

    try {
      expect(resolveAgentStateDir()).toBe(stateDir);
      startSessionHeartbeat({ clientName: 'antigravity', clientVersion: '1.0.0', workspaceDir: tmpDir });
      const sessionPath = path.join(stateDir, 'sessions', `${process.pid}.json`);
      const initial = JSON.parse(await fs.readFile(sessionPath, 'utf8')) as {
        pid: number;
        clientName: string;
        activeTool: string | null;
      };
      expect(initial.pid).toBe(process.pid);
      expect(initial.clientName).toBe('antigravity');
      expect(initial.activeTool).toBeNull();

      setActiveTool('stator_visual_qa');
      const updated = JSON.parse(await fs.readFile(sessionPath, 'utf8')) as { activeTool: string | null };
      expect(updated.activeTool).toBe('stator_visual_qa');

      appendAgentEvent({
        id: 'evt-1',
        timestamp: new Date().toISOString(),
        pid: process.pid,
        clientName: 'antigravity',
        tool: 'stator_visual_qa',
        status: 'completed',
        durationMs: 42,
        workspaceDir: tmpDir,
        inputPaths: [beforePng, afterPng],
        outputPaths: [path.join(tmpDir, 'vision-diff-strip.png')],
        previewPath: path.join(tmpDir, 'vision-diff-strip.png'),
        metrics: { pass: false, psnrDb: 28.4, changedPct: 1.9 },
        args: { beforePath: beforePng },
      });

      const lines = (await fs.readFile(path.join(stateDir, 'events.jsonl'), 'utf8'))
        .trim()
        .split(/\r?\n/);
      expect(lines.length).toBe(1);
      const parsed = JSON.parse(lines[0]) as { tool: string; status: string; metrics: { psnrDb: number } };
      expect(parsed.tool).toBe('stator_visual_qa');
      expect(parsed.status).toBe('completed');
      expect(parsed.metrics.psnrDb).toBe(28.4);

      endSessionHeartbeat();
      await expect(fs.stat(sessionPath)).rejects.toThrow();
    } finally {
      if (prevEnv === undefined) delete process.env.STATOR_AGENT_STATE_DIR;
      else process.env.STATOR_AGENT_STATE_DIR = prevEnv;
    }
  });

  it('parses ffprobe output, builds trim/crop & contact-sheet filters, reads shared presets, and enforces policy', async () => {
    const sample = JSON.stringify({
      streams: [
        { codec_type: 'video', codec_name: 'vp9', pix_fmt: 'yuva420p', width: 1280, height: 720, avg_frame_rate: '30/1' },
        { codec_type: 'audio', codec_name: 'opus' },
      ],
      format: { duration: '15.25', bit_rate: '2400000', size: '4575000' },
    });
    const probe = parseProbeOutput(sample, palettePng, 100, true);
    expect(probe.width).toBe(1280);
    expect(probe.height).toBe(720);
    expect(probe.hasAlpha).toBe(true);
    expect(probe.audioStreams).toBe(1);
    expect(probe.hasExif).toBe(true);
    expect(probe.fps).toBe(30);

    const copyArgs = buildTrimCropArgs(
      { inputPath: 'in.mp4', outputPath: 'out.mp4', startSec: 1, endSec: 5, streamCopy: true },
      { width: 1280, height: 720, durationSec: 15, audioStreams: 1 }
    );
    expect(copyArgs.streamCopyUsed).toBe(true);
    expect(copyArgs.args).toContain('copy');

    const croppedArgs = buildTrimCropArgs(
      { inputPath: 'in.mp4', outputPath: 'out.mp4', startSec: 1, endSec: 5, streamCopy: true, aspect: '1:1', targetMb: 8 },
      { width: 1280, height: 720, durationSec: 15, audioStreams: 1 },
      { alwaysScrubExif: true }
    );
    expect(croppedArgs.streamCopyUsed).toBe(false);
    expect(croppedArgs.args).toContain('-map_metadata');
    expect(croppedArgs.args).toContain('-b:v');
    expect(croppedArgs.computedBitrateKbps).toBeGreaterThan(120);

    const sheetFilter = buildContactSheetFilter({
      durationSec: 24,
      columns: 4,
      rows: 3,
      tileWidth: 320,
      drawTimestamps: true,
    });
    expect(sheetFilter).toContain('fps=0.5000');
    expect(sheetFilter).toContain('scale=320:-1');
    expect(sheetFilter).toContain('drawtext=');
    expect(sheetFilter).toContain('tile=4x3');

    // Shared config dir presets + policy enforcement
    const cfgDir = path.join(tmpDir, 'shared-cfg');
    await fs.mkdir(cfgDir, { recursive: true });
    await fs.writeFile(
      path.join(cfgDir, 'presets.json'),
      JSON.stringify([
        { id: 'custom-thumb', name: 'Thumb WebP', description: 'Test', builtIn: false, settings: { targetExt: 'webp', qualityCrf: 24 } },
      ]),
      'utf8'
    );
    const prevCfg = process.env.STATOR_CONFIG_DIR;
    process.env.STATOR_CONFIG_DIR = cfgDir;
    try {
      const allPresets = loadAllPresets();
      expect(findPresetByIdOrName('Thumb WebP', allPresets)?.id).toBe('custom-thumb');

      expect(() =>
        enforceAgentPolicy(
          'stator_probe_media',
          { inputPath: palettePng },
          {
            schema: 'stator.agent.policy.v1',
            tools: { stator_probe_media: false },
            allowedRoots: [],
            alwaysScrubExif: false,
            neverOverwriteSource: true,
            maxOutputMb: null,
          }
        )
      ).toThrow(PolicyBlockedError);

      expect(() =>
        enforceAgentPolicy(
          'stator_trim_crop',
          { inputPath: path.join(tmpDir, '..', 'escape.mp4'), outputPath: path.join(tmpDir, 'out.mp4') },
          {
            schema: 'stator.agent.policy.v1',
            tools: {},
            allowedRoots: [tmpDir],
            alwaysScrubExif: false,
            neverOverwriteSource: true,
            maxOutputMb: null,
          }
        )
      ).toThrow(PolicyBlockedError);

      expect(() =>
        enforceAgentPolicy(
          'stator_trim_crop',
          { inputPath: palettePng, outputPath: palettePng },
          {
            schema: 'stator.agent.policy.v1',
            tools: {},
            allowedRoots: [tmpDir],
            alwaysScrubExif: false,
            neverOverwriteSource: true,
            maxOutputMb: null,
          }
        )
      ).toThrow(PolicyBlockedError);
    } finally {
      if (prevCfg === undefined) delete process.env.STATOR_CONFIG_DIR;
      else process.env.STATOR_CONFIG_DIR = prevCfg;
    }
  });
});
