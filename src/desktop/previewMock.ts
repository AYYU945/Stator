import type {
  AgentActivityPayload,
  DesktopDiagnostics,
  LocalDirectoryEntry,
  McpClientStatus,
} from '../lib/runtimeAdapter.ts';

export const PREVIEW_DIAGNOSTICS: DesktopDiagnostics = {
  platform: 'windows',
  arch: 'x86_64',
  cpuCores: 12,
  appVersion: '2.1.1',
  nativeFfmpegAvailable: true,
  nativeFfmpegPath: 'ffmpeg',
  nativeFfmpegVersion: 'ffmpeg version 7.1-full_build',
  hardwareEncoders: ['h264_nvenc', 'h264_qsv'],
  recommendedEncoder: 'h264_nvenc',
};

export const PREVIEW_LIBRARY_DIR = 'C:/Projects/Stator/media';

export const PREVIEW_LIBRARY_FILES: LocalDirectoryEntry[] = [
  {
    path: 'C:/Projects/Stator/media/hero-capture.png',
    name: 'hero-capture.png',
    ext: 'png',
    sizeBytes: 1_842_120,
    modifiedMs: 1734541200000,
    hasExifHeader: true,
  },
  {
    path: 'C:/Projects/Stator/media/studio-demo.mp4',
    name: 'studio-demo.mp4',
    ext: 'mp4',
    sizeBytes: 24_610_550,
    modifiedMs: 1734541100000,
    hasExifHeader: false,
  },
  {
    path: 'C:/Projects/Stator/media/darkroom-portrait.jpg',
    name: 'darkroom-portrait.jpg',
    ext: 'jpg',
    sizeBytes: 2_391_040,
    modifiedMs: 1734540900000,
    hasExifHeader: true,
  },
  {
    path: 'C:/Projects/Stator/media/icon-source.webp',
    name: 'icon-source.webp',
    ext: 'webp',
    sizeBytes: 318_420,
    modifiedMs: 1734540600000,
    hasExifHeader: false,
  },
  {
    path: 'C:/Projects/Stator/media/brand-pack.stator.json',
    name: 'brand-pack.stator.json',
    ext: 'json',
    sizeBytes: 2_180,
    modifiedMs: 1734540200000,
    hasExifHeader: false,
  },
];

export const PREVIEW_AGENT_ACTIVITY: AgentActivityPayload = {
  stateDir: 'C:/Users/dev/AppData/Local/Stator/agent',
  sessions: [
    {
      pid: 48210,
      clientName: 'Antigravity',
      clientVersion: '1.4.2',
      workspaceDir: 'C:/Projects/Stator',
      startedAt: '2026-12-18T18:22:00.000Z',
      updatedAt: '2026-12-18T18:30:10.000Z',
      activeTool: 'stator_visual_qa',
    },
  ],
  pendingHandoffs: [
    {
      schema: 'stator.handoff.pending.v1',
      id: 'hf-210',
      imagePath: 'C:/Projects/Stator/media/hero-capture.png',
      workspaceDir: 'C:/Projects/Stator',
      instruction: 'Refine background edge cutout on the left hardware bevel before shipping.',
      mode: 'bg-remover',
      createdAt: '2026-12-18T18:28:12.000Z',
    },
  ],
  events: [
    {
      id: 'ev-101',
      timestamp: '2026-12-18T18:30:10.000Z',
      pid: 48210,
      clientName: 'Antigravity',
      tool: 'stator_visual_qa',
      status: 'started',
      durationMs: 0,
      workspaceDir: 'C:/Projects/Stator',
      inputPaths: [
        'C:/Projects/Stator/qa/before.png',
        'C:/Projects/Stator/qa/after.png',
      ],
      outputPaths: [],
      previewPath: null,
      metrics: null,
      args: { beforePath: 'qa/before.png', afterPath: 'qa/after.png', outDir: 'qa' },
    },
    {
      id: 'ev-100',
      timestamp: '2026-12-18T18:29:44.000Z',
      pid: 48210,
      clientName: 'Antigravity',
      tool: 'stator_visual_qa',
      status: 'completed',
      durationMs: 312,
      workspaceDir: 'C:/Projects/Stator',
      inputPaths: ['qa/baseline.png', 'qa/candidate.png'],
      outputPaths: ['C:/Projects/Stator/qa/vision-diff-strip.png'],
      previewPath: 'C:/Projects/Stator/qa/vision-diff-strip.png',
      metrics: { pass: true, psnrDb: 41.2, mse: 4.91, changedPct: 0.18, regionCount: 2 },
      args: { maxChangedPct: 0.5, minPsnrDb: 32 },
    },
    {
      id: 'ev-099',
      timestamp: '2026-12-18T18:27:19.000Z',
      pid: 47904,
      clientName: 'Claude Code',
      tool: 'stator_video_to_frames',
      status: 'completed',
      durationMs: 1480,
      workspaceDir: 'C:/Projects/Stator',
      inputPaths: ['media/studio-demo.mp4'],
      outputPaths: ['C:/Projects/Stator/.frames/keyframes-sheet.png'],
      previewPath: 'C:/Projects/Stator/.frames/keyframes-sheet.png',
      metrics: { keptFrameCount: 8, totalSampledFrames: 42, sampleFps: 4 },
      args: { deltaThreshold: 0.02, maxFrames: 12 },
    },
    {
      id: 'ev-098',
      timestamp: '2026-12-18T18:25:02.000Z',
      pid: 47904,
      clientName: 'Claude Code',
      tool: 'stator_extract_tokens',
      status: 'completed',
      durationMs: 128,
      workspaceDir: 'C:/Projects/Stator',
      inputPaths: ['media/hero-capture.png'],
      outputPaths: [],
      previewPath: null,
      metrics: {
        count: 4,
        tokens: [
          { token: '--surface', hex: '#F3F2EE', oklchCss: 'oklch(0.96 0.005 90)' },
          { token: '--ink', hex: '#18181B', oklchCss: 'oklch(0.21 0.006 286)' },
          { token: '--panel', hex: '#27272A', oklchCss: 'oklch(0.27 0.006 286)' },
          { token: '--muted', hex: '#71717A', oklchCss: 'oklch(0.55 0.015 286)' },
        ],
        tailwindThemeCss: '@theme {\n  --color-surface: oklch(0.96 0.005 90);\n  --color-ink: oklch(0.21 0.006 286);\n}',
      },
      args: { count: 4 },
    },
    {
      id: 'ev-097',
      timestamp: '2026-12-18T18:23:11.000Z',
      pid: 47904,
      clientName: 'Claude Code',
      tool: 'stator_ship_web_assets',
      status: 'completed',
      durationMs: 890,
      workspaceDir: 'C:/Projects/Stator',
      inputPaths: ['media/hero-capture.png'],
      outputPaths: ['C:/Projects/Stator/public/hero'],
      previewPath: null,
      metrics: {
        mode: 'all',
        iconCount: 6,
        responsiveCount: 6,
        telemetry: { savedPctWebp: 74.2, savedPctAvif: 83.6 },
      },
      args: { mode: 'all' },
    },
    {
      id: 'ev-096',
      timestamp: '2026-12-18T18:21:40.000Z',
      pid: 47904,
      clientName: 'Antigravity',
      tool: 'stator_scrub_exif',
      status: 'completed',
      durationMs: 64,
      workspaceDir: 'C:/Projects/Stator',
      inputPaths: ['media/darkroom-portrait.jpg'],
      outputPaths: ['media/darkroom-portrait.jpg'],
      previewPath: null,
      metrics: { scannedCount: 1, dirtyCount: 1, scrubbedCount: 1, verifiedCleanCount: 1 },
      args: { inPlace: true },
    },
  ],
};

export const PREVIEW_MCP_CLIENTS: McpClientStatus[] = [
  {
    id: 'antigravity',
    name: 'Antigravity',
    configPath: 'C:/Users/dev/.gemini/config/mcp_config.json',
    status: 'active_now',
    configuredEntry: {
      command: 'node',
      args: ['C:/Projects/Stator/packages/stator-agent/dist/mcp.js'],
    },
    issueReason: null,
    manualCommand: 'node C:/Projects/Stator/packages/stator-agent/dist/mcp.js',
    manualSnippet:
      '{\n  "mcpServers": {\n    "stator": {\n      "command": "node",\n      "args": ["C:/Projects/Stator/packages/stator-agent/dist/mcp.js"]\n    }\n  }\n}',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    configPath: 'C:/Users/dev/.claude.json',
    status: 'path_issue',
    configuredEntry: {
      command: 'node',
      args: ['C:/OldPath/Stator/packages/stator-agent/dist/mcp.js'],
    },
    issueReason: 'Configured script not found on disk: C:/OldPath/Stator/packages/stator-agent/dist/mcp.js',
    manualCommand: 'claude mcp add stator -- node C:/Projects/Stator/packages/stator-agent/dist/mcp.js',
    manualSnippet:
      '{\n  "mcpServers": {\n    "stator": {\n      "command": "node",\n      "args": ["C:/Projects/Stator/packages/stator-agent/dist/mcp.js"]\n    }\n  }\n}',
  },
  {
    id: 'codex',
    name: 'OpenAI Codex',
    configPath: 'C:/Users/dev/.codex/config.toml',
    status: 'not_configured',
    configuredEntry: null,
    issueReason: null,
    manualCommand: 'codex mcp add stator -- node C:/Projects/Stator/packages/stator-agent/dist/mcp.js',
    manualSnippet:
      '[mcp_servers.stator]\ncommand = "node"\nargs = ["C:/Projects/Stator/packages/stator-agent/dist/mcp.js"]',
  },
];

export interface PreviewExportHistoryItem {
  id: string;
  inputPath: string;
  outputPath: string;
  originalBytes: number;
  outputBytes: number;
  elapsedMs: number;
  encoder: string;
  commandLine: string;
  timestamp: string;
}

export const PREVIEW_EXPORT_HISTORY: PreviewExportHistoryItem[] = [
  {
    id: 'hist-1',
    inputPath: 'C:/Projects/Stator/media/studio-demo.mp4',
    outputPath: 'C:/Projects/Stator/media/out/studio-demo.mp4',
    originalBytes: 24_610_550,
    outputBytes: 6_842_110,
    elapsedMs: 4120,
    encoder: 'h264_nvenc',
    commandLine:
      'ffmpeg -y -hide_banner -i "C:/Projects/Stator/media/studio-demo.mp4" -c:v h264_nvenc -cq 23 -c:a copy "C:/Projects/Stator/media/out/studio-demo.mp4"',
    timestamp: '18:24:11',
  },
  {
    id: 'hist-2',
    inputPath: 'C:/Projects/Stator/media/hero-capture.png',
    outputPath: 'C:/Projects/Stator/media/out/hero-capture.avif',
    originalBytes: 1_842_120,
    outputBytes: 298_440,
    elapsedMs: 640,
    encoder: 'libaom-av1',
    commandLine:
      'ffmpeg -y -hide_banner -i "C:/Projects/Stator/media/hero-capture.png" -c:v libaom-av1 -crf 30 "C:/Projects/Stator/media/out/hero-capture.avif"',
    timestamp: '18:19:02',
  },
];
