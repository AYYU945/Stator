#!/usr/bin/env node
import {
  appendAgentEvent,
  buildEventId,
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

function parseFlags(args: string[]): { positionals: string[]; flags: Record<string, string | boolean> } {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = args[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function flagStr(flags: Record<string, string | boolean>, ...keys: string[]): string | undefined {
  for (const k of keys) {
    if (typeof flags[k] === 'string') return flags[k] as string;
  }
  return undefined;
}

function flagNum(flags: Record<string, string | boolean>, ...keys: string[]): number | undefined {
  const s = flagStr(flags, ...keys);
  if (s === undefined) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

function flagBool(flags: Record<string, string | boolean>, ...keys: string[]): boolean {
  return keys.some((k) => flags[k] === true || flags[k] === 'true');
}

function usage(): string {
  return [
    'stator v2.1.1 - Local media engineering CLI (zero uploads)',
    '',
    'Commands:',
    '  doctor                                        Check Node, sharp/codecs, exifr, and ffmpeg',
    '  visual-qa --before A --after B --out DIR      Diff images + heuristics + vision-diff-strip.png',
    '            [--max-changed 0.5] [--min-psnr 32]',
    '  video-to-frames --video V --out DIR           Extract changed keyframes sheet (requires ffmpeg)',
    '                  [--delta 0.02] [--max-frames 12] [--sample-fps 4]',
    '  ship-web-assets --input IMG --out DIR         Icons, favicon.ico, WebP/AVIF ladder, LQIP, HTML',
    '                  [--mode all|icons|responsive]',
    '  extract-tokens --image IMG [--count 6]        Dominant OKLCH + Tailwind v4 @theme + WCAG matrix',
    '  scrub-exif --target PATH [--out DIR]          Inspect/strip EXIF/IPTC/XMP/GPS & verify 0 tags',
    '             [--in-place] [--check-only]',
    '  handoff --image IMG --workspace DIR           Write .stator/handoff/pending.json for Desktop Studio',
    '          --instruction TEXT [--mode studio|markup|bg-remover] [--timeout 0]',
    '',
    'Global flags:',
    '  --json                                        Emit structured JSON output',
    '  --help                                        Show this help',
  ].join('\n');
}

function emit(data: unknown, asJson: boolean, summary: () => string): void {
  if (asJson) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
  } else {
    process.stdout.write(`${summary()}\n`);
  }
}

async function main(): Promise<void> {
  const [rawCmd, ...rest] = process.argv.slice(2);
  const { flags } = parseFlags(rest);
  const asJson = flagBool(flags, 'json');

  if (!rawCmd || rawCmd === '--help' || rawCmd === '-h' || rawCmd === 'help') {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const cmd = rawCmd.replace(/_/g, '-');

  const startMs = Date.now();
  const trackCli = (tool: string, status: 'completed' | 'failed', inputPaths: string[], outputPaths: string[], metrics: Record<string, unknown> | null, error?: string) => {
    appendAgentEvent({
      id: buildEventId(tool),
      timestamp: new Date().toISOString(),
      pid: process.pid,
      clientName: 'stator-cli',
      tool,
      status,
      durationMs: Date.now() - startMs,
      workspaceDir: process.cwd(),
      inputPaths,
      outputPaths,
      previewPath: outputPaths[0] ?? null,
      metrics,
      args: flags,
      ...(error ? { error } : {}),
    });
  };

  switch (cmd) {
    case 'doctor': {
      const report = await runDoctor();
      emit(report, asJson, () =>
        [
          `Stator Doctor: ${report.ok ? 'READY' : 'ISSUES FOUND'}`,
          `  Node:   ${report.nodeVersion} (${report.platform}/${report.arch})`,
          `  sharp:  ${report.sharp.ok ? 'ok' : 'fail'} v${report.sharp.version} (webp=${report.sharp.webpEncode}, avif=${report.sharp.avifEncode})`,
          `  exifr:  ${report.exifr.ok ? 'ok' : 'fail'}`,
          `  ffmpeg: ${report.ffmpeg.ok ? report.ffmpeg.version : `missing (${report.ffmpeg.hint})`}`,
        ].join('\n')
      );
      if (!report.ok) process.exitCode = 1;
      return;
    }

    case 'visual-qa': {
      const beforePath = flagStr(flags, 'before', 'beforePath');
      const afterPath = flagStr(flags, 'after', 'afterPath');
      const outDir = flagStr(flags, 'out', 'outDir') ?? '.';
      if (!beforePath || !afterPath) throw new Error('Required: --before <path> --after <path>');
      const res = await statorVisualQa({
        beforePath,
        afterPath,
        outDir,
        maxChangedPct: flagNum(flags, 'max-changed', 'maxChangedPct'),
        minPsnrDb: flagNum(flags, 'min-psnr', 'minPsnrDb'),
        tolerance: flagNum(flags, 'tolerance'),
      });
      emit(res, asJson, () =>
        [
          `Visual QA: ${res.pass ? 'PASS' : 'FAIL'}`,
          `  PSNR: ${res.psnrDb} dB | MSE: ${res.mse} | Changed: ${res.changedPct}% | Max Delta: ${res.maxChannelDelta}`,
          `  Regions: ${res.diffRegions.length} | Blank: ${res.heuristics.blankCanvas} | Edge Clipped: ${res.heuristics.edgeClipped}`,
          `  Strip: ${res.stripPath}`,
        ].join('\n')
      );
      trackCli('stator_visual_qa', 'completed', [beforePath, afterPath], [res.stripPath], {
        pass: res.pass,
        psnrDb: res.psnrDb,
        changedPct: res.changedPct,
        regionCount: res.diffRegions.length,
      });
      if (!res.pass) process.exitCode = 1;
      return;
    }

    case 'video-to-frames': {
      const videoPath = flagStr(flags, 'video', 'videoPath');
      const outDir = flagStr(flags, 'out', 'outDir') ?? '.';
      if (!videoPath) throw new Error('Required: --video <path>');
      const res = await statorVideoToFrames({
        videoPath,
        outDir,
        deltaThreshold: flagNum(flags, 'delta', 'deltaThreshold'),
        maxFrames: flagNum(flags, 'max-frames', 'maxFrames'),
        sampleFps: flagNum(flags, 'sample-fps', 'sampleFps'),
      });
      emit(res, asJson, () =>
        [
          `Extracted ${res.keptFrameCount} keyframes from ${res.totalSampledFrames} sampled frames.`,
          `  Sheet: ${res.contactSheetPath}`,
          `  Meta:  ${res.metadataPath}`,
        ].join('\n')
      );
      trackCli('stator_video_to_frames', 'completed', [videoPath], [res.contactSheetPath, res.metadataPath], {
        keptFrameCount: res.keptFrameCount,
        totalSampledFrames: res.totalSampledFrames,
      });
      return;
    }

    case 'ship-web-assets': {
      const inputPath = flagStr(flags, 'input', 'inputPath');
      const outDir = flagStr(flags, 'out', 'outDir') ?? './dist-assets';
      const modeRaw = flagStr(flags, 'mode') ?? 'all';
      if (!inputPath) throw new Error('Required: --input <path>');
      if (modeRaw !== 'icons' && modeRaw !== 'responsive' && modeRaw !== 'all') {
        throw new Error('Invalid --mode: expected icons, responsive, or all.');
      }
      const res = await statorShipWebAssets({ inputPath, outDir, mode: modeRaw });
      emit(res, asJson, () =>
        [
          `Shipped web assets (${res.mode}) to ${res.outDir}`,
          `  Icons: ${res.icons.length} | Responsive variants: ${res.responsive.length}`,
          `  Saved vs original: WebP ${res.telemetry.savedPctWebp ?? 'n/a'}% | AVIF ${res.telemetry.savedPctAvif ?? 'n/a'}%`,
        ].join('\n')
      );
      trackCli('stator_ship_web_assets', 'completed', [inputPath], [res.outDir], {
        mode: res.mode,
        iconCount: res.icons.length,
        responsiveCount: res.responsive.length,
        telemetry: res.telemetry,
      });
      return;
    }

    case 'extract-tokens': {
      const imagePath = flagStr(flags, 'image', 'imagePath');
      if (!imagePath) throw new Error('Required: --image <path>');
      const res = await statorExtractTokens({ imagePath, count: flagNum(flags, 'count') });
      emit(res, asJson, () => `${res.tailwindThemeCss}\nTokens: ${res.tokens.length} | WCAG pairs: ${res.wcagMatrix.length}`);
      trackCli('stator_extract_tokens', 'completed', [imagePath], [], {
        count: res.count,
        tokens: res.tokens.map((t) => ({ token: t.token, hex: t.hex, oklchCss: t.oklchCss })),
      });
      return;
    }

    case 'scrub-exif': {
      const targetPath = flagStr(flags, 'target', 'targetPath');
      if (!targetPath) throw new Error('Required: --target <file-or-dir>');
      const checkOnly = flagBool(flags, 'check-only', 'checkOnly');
      const inPlace = flagBool(flags, 'in-place', 'inPlace');
      const res = await statorScrubExif({
        targetPath,
        outDir: flagStr(flags, 'out', 'outDir'),
        inPlace,
        checkOnly,
      });
      emit(res, asJson, () =>
        `EXIF Audit: scanned=${res.scannedCount}, dirty=${res.dirtyCount}, scrubbed=${res.scrubbedCount}, verifiedClean=${res.verifiedCleanCount}`
      );
      trackCli('stator_scrub_exif', 'completed', [targetPath], [], {
        scannedCount: res.scannedCount,
        dirtyCount: res.dirtyCount,
        scrubbedCount: res.scrubbedCount,
        verifiedCleanCount: res.verifiedCleanCount,
      });
      if (checkOnly && res.dirtyCount > 0) process.exitCode = 1;
      return;
    }

    case 'handoff': {
      const imagePath = flagStr(flags, 'image', 'imagePath');
      const workspaceDir = flagStr(flags, 'workspace', 'workspaceDir') ?? '.';
      const instruction = flagStr(flags, 'instruction') ?? 'Review and refine asset in Stator Desktop Studio';
      const modeRaw = flagStr(flags, 'mode') ?? 'studio';
      if (!imagePath) throw new Error('Required: --image <path>');
      if (modeRaw !== 'markup' && modeRaw !== 'bg-remover' && modeRaw !== 'studio') {
        throw new Error('Invalid --mode: expected markup, bg-remover, or studio.');
      }
      const res = await statorDesktopHandoff({
        imagePath,
        workspaceDir,
        instruction,
        mode: modeRaw,
        timeoutSec: flagNum(flags, 'timeout', 'timeoutSec'),
      });
      emit(res, asJson, () =>
        [`Handoff (${res.status}): ${res.handoffPath}`, `  Result: ${res.resultPath}`, `  ${res.instructions}`].join('\n')
      );
      trackCli('stator_desktop_handoff', 'completed', [imagePath], [res.handoffPath, res.resultPath], {
        status: res.status,
      });
      if (res.status === 'timeout') process.exitCode = 1;
      return;
    }

    default:
      throw new Error(`Unknown command: ${rawCmd}\n\n${usage()}`);
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${JSON.stringify({ error: msg })}\n`);
  process.exitCode = 1;
});
