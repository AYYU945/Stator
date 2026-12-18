#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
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

export function createStatorMcpServer(): McpServer {
  const server = new McpServer({
    name: 'stator-mcp',
    version: '2.0.0',
  });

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
    async (args) => {
      try {
        return textResult(await statorVisualQa(args));
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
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
    async (args) => {
      try {
        return textResult(await statorVideoToFrames(args));
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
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
    async (args) => {
      try {
        return textResult(await statorShipWebAssets(args));
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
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
    async (args) => {
      try {
        return textResult(await statorExtractTokens(args));
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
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
    async (args) => {
      try {
        return textResult(await statorScrubExif(args));
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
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
    async (args) => {
      try {
        return textResult(await statorDesktopHandoff(args));
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    }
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
