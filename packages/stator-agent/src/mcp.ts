#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  appendAgentEvent,
  buildEventId,
  getActiveSessionClientName,
  getActiveSessionWorkspaceDir,
  setActiveTool,
  startSessionHeartbeat,
} from './telemetry.js';
import {
  statorDesktopHandoff,
  statorExtractTokens,
  statorScrubExif,
  statorShipWebAssets,
  statorVideoToFrames,
  statorVisualQa,
} from './tools.js';

function textResult(data: unknown, isError = false) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

function collectPaths(obj: Record<string, unknown> | null, keys: string[]): string[] {
  if (!obj) return [];
  const out: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) out.push(val);
  }
  return out;
}

function pickPreviewPath(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  for (const key of ['stripPath', 'contactSheetPath', 'handoffPath', 'resultPath']) {
    if (typeof r[key] === 'string' && r[key]) return r[key] as string;
  }
  return null;
}

function pickMetrics(tool: string, result: unknown): Record<string, unknown> | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  switch (tool) {
    case 'stator_visual_qa':
      return {
        pass: r.pass,
        psnrDb: r.psnrDb,
        mse: r.mse,
        changedPct: r.changedPct,
        regionCount: Array.isArray(r.diffRegions) ? r.diffRegions.length : 0,
      };
    case 'stator_video_to_frames':
      return {
        keptFrameCount: r.keptFrameCount,
        totalSampledFrames: r.totalSampledFrames,
        sampleFps: r.sampleFps,
      };
    case 'stator_ship_web_assets':
      return {
        mode: r.mode,
        iconCount: Array.isArray(r.icons) ? r.icons.length : 0,
        responsiveCount: Array.isArray(r.responsive) ? r.responsive.length : 0,
        telemetry: r.telemetry,
      };
    case 'stator_extract_tokens':
      return {
        count: r.count,
        tokens: Array.isArray(r.tokens)
          ? (r.tokens as Array<{ token?: string; hex?: string; oklchCss?: string }>).map((t) => ({
              token: t.token,
              hex: t.hex,
              oklchCss: t.oklchCss,
            }))
          : [],
        tailwindThemeCss: typeof r.tailwindThemeCss === 'string' ? r.tailwindThemeCss : undefined,
      };
    case 'stator_scrub_exif':
      return {
        scannedCount: r.scannedCount,
        dirtyCount: r.dirtyCount,
        scrubbedCount: r.scrubbedCount,
        verifiedCleanCount: r.verifiedCleanCount,
      };
    case 'stator_desktop_handoff':
      return {
        status: r.status,
        handoffPath: r.handoffPath,
        resultPath: r.resultPath,
      };
    default:
      return null;
  }
}

async function runTrackedTool<T>(
  tool: string,
  args: Record<string, unknown>,
  fn: () => Promise<T>
) {
  const id = buildEventId(tool);
  const start = Date.now();
  const clientName = getActiveSessionClientName();
  const workspaceDir =
    (typeof args.workspaceDir === 'string' && args.workspaceDir.trim()) ||
    getActiveSessionWorkspaceDir();
  const inputPaths = collectPaths(args, ['beforePath', 'afterPath', 'videoPath', 'inputPath', 'imagePath', 'targetPath']);

  setActiveTool(tool);
  appendAgentEvent({
    id,
    timestamp: new Date().toISOString(),
    pid: process.pid,
    clientName,
    tool,
    status: 'started',
    durationMs: 0,
    workspaceDir,
    inputPaths,
    outputPaths: [],
    previewPath: null,
    metrics: null,
    args,
  });

  try {
    const result = await fn();
    const resObj = (result && typeof result === 'object' ? result : null) as Record<string, unknown> | null;
    const outputPaths = collectPaths(resObj, ['stripPath', 'contactSheetPath', 'metadataPath', 'outDir', 'handoffPath', 'resultPath']);
    appendAgentEvent({
      id,
      timestamp: new Date().toISOString(),
      pid: process.pid,
      clientName,
      tool,
      status: 'completed',
      durationMs: Date.now() - start,
      workspaceDir,
      inputPaths,
      outputPaths,
      previewPath: pickPreviewPath(result),
      metrics: pickMetrics(tool, result),
      args,
    });
    return textResult(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendAgentEvent({
      id,
      timestamp: new Date().toISOString(),
      pid: process.pid,
      clientName,
      tool,
      status: 'failed',
      durationMs: Date.now() - start,
      workspaceDir,
      inputPaths,
      outputPaths: [],
      previewPath: null,
      metrics: null,
      args,
      error: message,
    });
    return textResult({ error: message }, true);
  } finally {
    setActiveTool(null);
  }
}

export function createStatorMcpServer(): McpServer {
  const server = new McpServer({
    name: 'stator-mcp',
    version: '2.1.0',
  });

  server.server.oninitialized = () => {
    const client = server.server.getClientVersion();
    startSessionHeartbeat({
      clientName: client?.name || 'mcp-client',
      clientVersion: client?.version ?? null,
      workspaceDir: process.cwd(),
    });
  };

  server.registerTool(
    'stator_visual_qa',
    {
      description:
        'Compare before/after UI screenshots locally. Computes PSNR, MSE, changedPct, clustered diffRegions, blank-canvas and edge-clipping heuristics, and writes vision-diff-strip.png.',
      inputSchema: {
        beforePath: z.string().describe('Absolute or relative path to baseline screenshot'),
        afterPath: z.string().describe('Absolute or relative path to candidate screenshot'),
        outDir: z.string().describe('Output directory for vision-diff-strip.png'),
        maxChangedPct: z.number().min(0).max(100).optional().describe('Pass threshold for changed area % (default 0.5)'),
        minPsnrDb: z.number().min(0).optional().describe('Pass threshold for PSNR in dB (default 32)'),
      },
    },
    async (args) => runTrackedTool('stator_visual_qa', args, () => statorVisualQa(args))
  );

  server.registerTool(
    'stator_video_to_frames',
    {
      description:
        'Sample a local screen recording with ffmpeg, drop duplicate static frames below deltaThreshold, and emit keyframes-sheet.png + keyframes.json.',
      inputSchema: {
        videoPath: z.string().describe('Path to local .mp4 or .webm video'),
        outDir: z.string().describe('Output directory for keyframes-sheet.png and keyframes.json'),
        deltaThreshold: z.number().min(0).max(1).optional().describe('Mean frame delta to keep keyframe (default 0.02)'),
        maxFrames: z.number().int().min(1).max(36).optional().describe('Max keyframes in contact sheet (default 12)'),
        sampleFps: z.number().min(0.5).max(30).optional().describe('Sampling fps (default 4)'),
      },
    },
    async (args) => runTrackedTool('stator_video_to_frames', args, () => statorVideoToFrames(args))
  );

  server.registerTool(
    'stator_ship_web_assets',
    {
      description:
        'Strip EXIF/IPTC/XMP/GPS metadata and generate favicon/PWA icons (including favicon.ico), responsive WebP + AVIF ladders (480/960/1440), LQIP data URI, HTML snippets, and byte savings.',
      inputSchema: {
        inputPath: z.string().describe('Path to source image'),
        outDir: z.string().describe('Output directory for generated assets'),
        mode: z.enum(['icons', 'responsive', 'all']).optional().describe('Asset pack mode (default all)'),
      },
    },
    async (args) => runTrackedTool('stator_ship_web_assets', args, () => statorShipWebAssets(args))
  );

  server.registerTool(
    'stator_extract_tokens',
    {
      description:
        'Extract dominant palette colors from a local image as Hex/RGB/OKLCH with pairwise WCAG AA/AAA contrast matrix and Tailwind v4 @theme CSS.',
      inputSchema: {
        imagePath: z.string().describe('Path to source image'),
        count: z.number().int().min(2).max(12).optional().describe('Number of dominant swatches (default 6)'),
      },
    },
    async (args) => runTrackedTool('stator_extract_tokens', args, () => statorExtractTokens(args))
  );

  server.registerTool(
    'stator_scrub_exif',
    {
      description:
        'Inspect and strip EXIF/IPTC/XMP/GPS metadata from a local image or directory, verify 0 residual tags, and return an audit report. Supports checkOnly CI mode.',
      inputSchema: {
        targetPath: z.string().describe('Single image path or directory'),
        outDir: z.string().optional().describe('Optional output directory when inPlace is false'),
        inPlace: z.boolean().optional().describe('Overwrite files atomically in place (default false)'),
        checkOnly: z.boolean().optional().describe('Inspect only without writing (default false)'),
      },
    },
    async (args) => runTrackedTool('stator_scrub_exif', args, () => statorScrubExif(args))
  );

  server.registerTool(
    'stator_desktop_handoff',
    {
      description:
        'Write a local .stator/handoff/pending.json task for human refinement in Stator Desktop Studio and optionally poll for result.json.',
      inputSchema: {
        imagePath: z.string().describe('Path to the local image for human review/edit'),
        workspaceDir: z.string().describe('Workspace directory holding .stator/handoff/'),
        instruction: z.string().describe('Short instruction shown inside Stator Desktop Studio'),
        mode: z.enum(['markup', 'bg-remover', 'studio']).optional().describe('Target studio mode (default studio)'),
        timeoutSec: z.number().min(0).max(600).optional().describe('Seconds to wait for result.json (default 0 = return immediately)'),
      },
    },
    async (args) => runTrackedTool('stator_desktop_handoff', args, () => statorDesktopHandoff(args))
  );

  return server;
}

async function main(): Promise<void> {
  const server = createStatorMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  process.stderr.write(`stator-mcp fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
