export const ALL_MCP_TOOLS = [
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
] as const;

export type McpToolName = (typeof ALL_MCP_TOOLS)[number];

export interface AgentPolicy {
  schema: 'stator.agent.policy.v1';
  tools: Record<string, boolean>;
  allowedRoots: string[];
  alwaysScrubExif: boolean;
  neverOverwriteSource: boolean;
  maxOutputMb: number | null;
}

export function createDefaultAgentPolicy(): AgentPolicy {
  const tools: Record<string, boolean> = {};
  for (const name of ALL_MCP_TOOLS) tools[name] = true;
  return {
    schema: 'stator.agent.policy.v1',
    tools,
    allowedRoots: [],
    alwaysScrubExif: false,
    neverOverwriteSource: true,
    maxOutputMb: null,
  };
}

export function parseAgentPolicy(raw: string | null): AgentPolicy {
  const base = createDefaultAgentPolicy();
  if (!raw) return base;
  try {
    const p = JSON.parse(raw) as Partial<AgentPolicy>;
    const tools: Record<string, boolean> = { ...base.tools };
    if (p.tools && typeof p.tools === 'object') {
      for (const [k, v] of Object.entries(p.tools)) {
        if (typeof v === 'boolean') tools[k] = v;
      }
    }
    return {
      schema: 'stator.agent.policy.v1',
      tools,
      allowedRoots: Array.isArray(p.allowedRoots)
        ? p.allowedRoots.filter((r): r is string => typeof r === 'string' && Boolean(r.trim()))
        : [],
      alwaysScrubExif: Boolean(p.alwaysScrubExif),
      neverOverwriteSource: p.neverOverwriteSource !== false,
      maxOutputMb:
        typeof p.maxOutputMb === 'number' && Number.isFinite(p.maxOutputMb) && p.maxOutputMb > 0
          ? p.maxOutputMb
          : null,
    };
  } catch {
    return base;
  }
}

export function normalizeFsPathForCheck(raw: string): string {
  const replaced = raw.replace(/\\/g, '/').replace(/\/+/g, '/');
  const trimmed = replaced.length > 1 ? replaced.replace(/\/+$/, '') : replaced;
  return /^[A-Za-z]:/.test(trimmed) ? trimmed.toLowerCase() : trimmed;
}

export function isPathWithinAllowedRoots(targetPath: string, allowedRoots: string[]): boolean {
  if (allowedRoots.length === 0) return true;
  const segments = targetPath.replace(/\\/g, '/').split('/');
  if (segments.includes('..')) return false;
  const normTarget = normalizeFsPathForCheck(targetPath);
  for (const root of allowedRoots) {
    const normRoot = normalizeFsPathForCheck(root);
    if (!normRoot) continue;
    if (normTarget === normRoot || normTarget.startsWith(`${normRoot}/`)) return true;
  }
  return false;
}

export interface CustomMcpClientProfile {
  id: string;
  name: string;
  configPath: string;
  keyPath: string;
}

export const CUSTOM_MCP_STARTERS: Array<{
  id: string;
  name: string;
  configPath: string;
  keyPath: string;
}> = [
  {
    id: 'opencode',
    name: 'OpenCode',
    configPath: '~/.config/opencode/opencode.json',
    keyPath: 'mcp',
  },
  {
    id: 'cursor',
    name: 'Cursor',
    configPath: '~/.cursor/mcp.json',
    keyPath: 'mcpServers',
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    configPath: '~/.codeium/windsurf/mcp_config.json',
    keyPath: 'mcpServers',
  },
];

export interface PlaygroundToolTemplate {
  tool: McpToolName;
  description: string;
  sampleArgs: Record<string, unknown>;
}

export const PLAYGROUND_TOOLS: PlaygroundToolTemplate[] = [
  {
    tool: 'stator_probe_media',
    description: 'Inspect resolution, codec, fps, duration, bitrate, alpha, audio, and EXIF presence.',
    sampleArgs: { inputPath: 'C:/Projects/Stator/media/studio-demo.mp4' },
  },
  {
    tool: 'stator_trim_crop',
    description: 'Trim video/crop image or video with optional lossless stream copy or target MB budget.',
    sampleArgs: {
      inputPath: 'C:/Projects/Stator/media/studio-demo.mp4',
      outputPath: 'C:/Projects/Stator/media/out/studio-demo-cut.mp4',
      startSec: 2,
      endSec: 12,
      streamCopy: false,
      aspect: '16:9',
      targetMb: 10,
    },
  },
  {
    tool: 'stator_contact_sheet',
    description: 'Generate a timestamped NxM contact sheet PNG/WebP from a video for visual agent review.',
    sampleArgs: {
      videoPath: 'C:/Projects/Stator/media/studio-demo.mp4',
      outputPath: 'C:/Projects/Stator/media/out/sheet.png',
      columns: 4,
      rows: 3,
      tileWidth: 320,
      drawTimestamps: true,
    },
  },
  {
    tool: 'stator_list_presets',
    description: 'List built-in and user-saved Desktop presets from shared presets.json.',
    sampleArgs: {},
  },
  {
    tool: 'stator_run_preset',
    description: 'Run any built-in or custom preset by ID or name against one or more local files.',
    sampleArgs: {
      preset: 'webp-ship',
      inputPaths: ['C:/Projects/Stator/media/hero-capture.png'],
      outDir: 'C:/Projects/Stator/media/out',
    },
  },
  {
    tool: 'stator_visual_qa',
    description: 'Diff before/after screenshots with PSNR, MSE, changedPct, and diff heatmap strip.',
    sampleArgs: {
      beforePath: 'qa/before.png',
      afterPath: 'qa/after.png',
      outDir: 'qa',
    },
  },
  {
    tool: 'stator_video_to_frames',
    description: 'Extract deduplicated keyframes sheet + metadata JSON from a screen recording.',
    sampleArgs: {
      videoPath: 'media/studio-demo.mp4',
      outDir: '.frames',
      maxFrames: 12,
    },
  },
  {
    tool: 'stator_ship_web_assets',
    description: 'Generate favicons, PWA icons, responsive WebP/AVIF ladder, and LQIP snippets.',
    sampleArgs: {
      inputPath: 'media/hero-capture.png',
      outDir: 'public/hero',
      mode: 'all',
    },
  },
  {
    tool: 'stator_extract_tokens',
    description: 'Extract dominant OKLCH tokens, WCAG contrast matrix, and Tailwind v4 @theme CSS.',
    sampleArgs: { imagePath: 'media/hero-capture.png', count: 6 },
  },
  {
    tool: 'stator_scrub_exif',
    description: 'Inspect or strip EXIF/IPTC/XMP/GPS metadata with 0-tag verification.',
    sampleArgs: { targetPath: 'media/darkroom-portrait.jpg', checkOnly: true },
  },
  {
    tool: 'stator_desktop_handoff',
    description: 'Write .stator/handoff/pending.json for human editing inside Desktop Studio.',
    sampleArgs: {
      imagePath: 'media/hero-capture.png',
      workspaceDir: '.',
      instruction: 'Refine edge cutout',
      mode: 'bg-remover',
    },
  },
];

export function evaluatePlaygroundDryRun(
  tool: McpToolName,
  args: Record<string, unknown>,
  policy: AgentPolicy
): { allowed: boolean; reasons: string[]; resolvedCommand: string } {
  const reasons: string[] = [];
  if (policy.tools[tool] === false) {
    reasons.push(`Tool "${tool}" is disabled in Agents -> Guardrails.`);
  }

  const pathsToCheck: string[] = [];
  for (const k of ['inputPath', 'outputPath', 'videoPath', 'imagePath', 'beforePath', 'afterPath', 'targetPath', 'outDir', 'workspaceDir']) {
    const v = args[k];
    if (typeof v === 'string' && v.trim()) pathsToCheck.push(v.trim());
  }
  if (Array.isArray(args.inputPaths)) {
    for (const v of args.inputPaths) {
      if (typeof v === 'string' && v.trim()) pathsToCheck.push(v.trim());
    }
  }

  for (const p of pathsToCheck) {
    if (!isPathWithinAllowedRoots(p, policy.allowedRoots)) {
      reasons.push(`Path blocked by Allowed Workspace Roots: ${p}`);
    }
  }

  if (
    policy.neverOverwriteSource &&
    typeof args.inputPath === 'string' &&
    typeof args.outputPath === 'string' &&
    normalizeFsPathForCheck(args.inputPath) === normalizeFsPathForCheck(args.outputPath)
  ) {
    reasons.push('Overwrite blocked: outputPath matches inputPath (Never overwrite original source files is enabled).');
  }
  if (policy.neverOverwriteSource && tool === 'stator_scrub_exif' && args.inPlace === true && args.checkOnly !== true) {
    reasons.push('Overwrite blocked: inPlace scrub is disallowed when Never overwrite original source files is enabled.');
  }

  if (
    policy.maxOutputMb !== null &&
    typeof args.targetMb === 'number' &&
    args.targetMb > policy.maxOutputMb
  ) {
    reasons.push(`targetMb (${args.targetMb} MB) exceeds Max output file size guard (${policy.maxOutputMb} MB).`);
  }

  let resolvedCommand = `stator-mcp call ${tool} '${JSON.stringify(args)}'`;
  if (tool === 'stator_probe_media' && typeof args.inputPath === 'string') {
    resolvedCommand = `ffprobe -v error -print_format json -show_format -show_streams "${args.inputPath}"`;
  } else if (tool === 'stator_trim_crop' && typeof args.inputPath === 'string') {
    const parts = ['ffmpeg', '-y', '-hide_banner'];
    if (typeof args.startSec === 'number' && args.startSec > 0) parts.push('-ss', args.startSec.toFixed(3));
    if (typeof args.endSec === 'number' && args.endSec > 0) parts.push('-to', args.endSec.toFixed(3));
    parts.push('-i', `"${args.inputPath}"`);
    const hasAspect = typeof args.aspect === 'string' && args.aspect.length > 0;
    const hasCrop = args.crop && typeof args.crop === 'object';
    if (args.streamCopy === true && !hasAspect && !hasCrop && !args.targetMb) {
      parts.push('-c', 'copy');
    } else {
      if (hasAspect) parts.push('-vf', `crop=aspect_${args.aspect}`);
      else if (hasCrop) {
        const c = args.crop as Record<string, unknown>;
        parts.push('-vf', `crop=${c.width ?? 0}:${c.height ?? 0}:${c.x ?? 0}:${c.y ?? 0}`);
      }
      if (policy.alwaysScrubExif) parts.push('-map_metadata', '-1');
      if (typeof args.targetMb === 'number') parts.push('-b:v', `<computed_for_${args.targetMb}MB>`);
    }
    parts.push(`"${typeof args.outputPath === 'string' ? args.outputPath : 'out.mp4'}"`);
    resolvedCommand = parts.join(' ');
  } else if (tool === 'stator_contact_sheet' && typeof args.videoPath === 'string') {
    const cols = Number(args.columns ?? 4);
    const rows = Number(args.rows ?? 3);
    const tileW = Number(args.tileWidth ?? 320);
    const out = typeof args.outputPath === 'string' ? args.outputPath : 'sheet.png';
    resolvedCommand = `ffmpeg -y -hide_banner -i "${args.videoPath}" -vf "fps=<${cols * rows}/duration>,scale=${tileW}:-1,tile=${cols}x${rows}" -frames:v 1 "${out}"`;
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    resolvedCommand,
  };
}
