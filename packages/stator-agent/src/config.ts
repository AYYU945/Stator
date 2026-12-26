import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AgentPolicy {
  schema: 'stator.agent.policy.v1';
  tools: Record<string, boolean>;
  allowedRoots: string[];
  alwaysScrubExif: boolean;
  neverOverwriteSource: boolean;
  maxOutputMb: number | null;
}

export interface SharedPreset {
  id: string;
  name: string;
  tag?: string;
  description: string;
  builtIn: boolean;
  settings: {
    encoder?: string;
    targetExt?: string;
    qualityCrf?: number;
    scalePct?: number;
    fps?: number | null;
    stripAudio?: boolean;
    stripMetadata?: boolean;
    extractFrames?: boolean;
    outputTemplate?: string;
  };
}

export const BUILT_IN_PRESETS: SharedPreset[] = [
  {
    id: 'webp-ship',
    name: 'WebP Ship',
    tag: 'WEBP',
    description: 'Small web asset, preserves transparency',
    builtIn: true,
    settings: { targetExt: 'webp', qualityCrf: 22, scalePct: 100, stripMetadata: true },
  },
  {
    id: 'avif-tight',
    name: 'AVIF Tight',
    tag: 'AVIF',
    description: 'Smallest modern photo archive',
    builtIn: true,
    settings: { targetExt: 'avif', qualityCrf: 30, scalePct: 100, stripMetadata: true },
  },
  {
    id: 'social-h264',
    name: 'Social H.264 HW',
    tag: 'X264',
    description: 'Fast video encode for Discord and social',
    builtIn: true,
    settings: { encoder: 'libx264', targetExt: 'mp4', qualityCrf: 22, scalePct: 100, fps: 30, stripMetadata: true },
  },
  {
    id: 'lossless-clean',
    name: 'Lossless Clean Metadata',
    tag: 'PNG',
    description: 'Strip EXIF/GPS without re-encoding',
    builtIn: true,
    settings: { targetExt: 'png', qualityCrf: 18, scalePct: 100, stripMetadata: true },
  },
  {
    id: 'extract-frames',
    name: 'Extract Frames',
    tag: 'FRAMES',
    description: 'Save 1 PNG frame every second',
    builtIn: true,
    settings: { targetExt: 'png', qualityCrf: 18, scalePct: 100, fps: 1, stripAudio: true, stripMetadata: true, extractFrames: true },
  },
  {
    id: 'quick-loop-mp4',
    name: 'Quick GIF/MP4',
    tag: 'LOOP',
    description: 'Silent 24fps loop at 75% scale',
    builtIn: true,
    settings: { encoder: 'libx264', targetExt: 'mp4', qualityCrf: 26, scalePct: 75, fps: 24, stripAudio: true, stripMetadata: true },
  },
];

/** Resolves the shared local Stator config directory readable by Desktop and stator-agent. */
export function resolveConfigDir(): string {
  const override = process.env.STATOR_CONFIG_DIR?.trim();
  if (override) return override;

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA?.trim();
    if (appData) return path.join(appData, 'Stator');
    return path.join(os.homedir(), 'AppData', 'Roaming', 'Stator');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Stator');
  }
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  return path.join(xdg || path.join(os.homedir(), '.config'), 'stator');
}

export function loadAgentPolicy(): AgentPolicy {
  const defaults: AgentPolicy = {
    schema: 'stator.agent.policy.v1',
    tools: {},
    allowedRoots: [],
    alwaysScrubExif: false,
    neverOverwriteSource: true,
    maxOutputMb: null,
  };
  try {
    const file = path.join(resolveConfigDir(), 'agent-policy.json');
    if (!fs.existsSync(file)) return defaults;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<AgentPolicy>;
    return {
      schema: 'stator.agent.policy.v1',
      tools: raw.tools && typeof raw.tools === 'object' ? (raw.tools as Record<string, boolean>) : {},
      allowedRoots: Array.isArray(raw.allowedRoots)
        ? raw.allowedRoots.filter((r): r is string => typeof r === 'string' && Boolean(r.trim()))
        : [],
      alwaysScrubExif: Boolean(raw.alwaysScrubExif),
      neverOverwriteSource: raw.neverOverwriteSource !== false,
      maxOutputMb:
        typeof raw.maxOutputMb === 'number' && Number.isFinite(raw.maxOutputMb) && raw.maxOutputMb > 0
          ? raw.maxOutputMb
          : null,
    };
  } catch {
    return defaults;
  }
}

export function loadAllPresets(): SharedPreset[] {
  const custom: SharedPreset[] = [];
  try {
    const file = path.join(resolveConfigDir(), 'presets.json');
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (p && typeof p.id === 'string' && typeof p.name === 'string' && p.settings && typeof p.settings === 'object') {
            custom.push({
              id: p.id,
              name: p.name,
              tag: typeof p.tag === 'string' ? p.tag : undefined,
              description: typeof p.description === 'string' ? p.description : 'Custom preset',
              builtIn: false,
              settings: p.settings,
            });
          }
        }
      }
    }
  } catch {
    // Ignore malformed custom presets file and still serve built-ins
  }
  return [...BUILT_IN_PRESETS, ...custom];
}

function canonicalizeForContainment(target: string): string {
  const abs = path.resolve(target);
  try {
    return fs.realpathSync.native(abs);
  } catch {
    // Walk up until an existing parent is found so symlink escapes on new output paths are still caught
    const tail: string[] = [];
    let cur = abs;
    while (true) {
      const parent = path.dirname(cur);
      if (parent === cur) return abs;
      tail.unshift(path.basename(cur));
      cur = parent;
      try {
        const realParent = fs.realpathSync.native(cur);
        return path.join(realParent, ...tail);
      } catch {
        // Keep walking up
      }
    }
  }
}

function normalizeCmp(p: string): string {
  const s = p.replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'win32' || /^[A-Za-z]:/.test(s) ? s.toLowerCase() : s;
}

export function isPathInsideRoots(targetPath: string, allowedRoots: string[]): boolean {
  if (allowedRoots.length === 0) return true;
  if (targetPath.replace(/\\/g, '/').split('/').includes('..')) return false;
  const resolvedTarget = normalizeCmp(canonicalizeForContainment(targetPath));
  for (const root of allowedRoots) {
    const resolvedRoot = normalizeCmp(canonicalizeForContainment(root));
    if (resolvedTarget === resolvedRoot || resolvedTarget.startsWith(`${resolvedRoot}/`)) {
      return true;
    }
  }
  return false;
}

export class PolicyBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PolicyBlockedError';
  }
}

export function enforceAgentPolicy(
  tool: string,
  args: Record<string, unknown>,
  policy: AgentPolicy = loadAgentPolicy()
): AgentPolicy {
  if (policy.tools[tool] === false) {
    throw new PolicyBlockedError(`Tool "${tool}" is disabled by agent-policy.json.`);
  }

  const pathsToCheck: string[] = [];
  for (const key of ['inputPath', 'outputPath', 'videoPath', 'imagePath', 'beforePath', 'afterPath', 'targetPath', 'outDir', 'workspaceDir']) {
    const v = args[key];
    if (typeof v === 'string' && v.trim()) pathsToCheck.push(v.trim());
  }
  if (Array.isArray(args.inputPaths)) {
    for (const v of args.inputPaths) {
      if (typeof v === 'string' && v.trim()) pathsToCheck.push(v.trim());
    }
  }

  for (const p of pathsToCheck) {
    if (!isPathInsideRoots(p, policy.allowedRoots)) {
      throw new PolicyBlockedError(`Path "${p}" is outside allowed workspace roots in agent-policy.json.`);
    }
  }

  if (policy.neverOverwriteSource) {
    if (
      typeof args.inputPath === 'string' &&
      typeof args.outputPath === 'string' &&
      normalizeCmp(canonicalizeForContainment(args.inputPath)) ===
        normalizeCmp(canonicalizeForContainment(args.outputPath))
    ) {
      throw new PolicyBlockedError('Overwrite blocked by agent-policy.json (neverOverwriteSource=true).');
    }
    if (tool === 'stator_scrub_exif' && args.inPlace === true && args.checkOnly !== true) {
      throw new PolicyBlockedError('In-place EXIF overwrite blocked by agent-policy.json (neverOverwriteSource=true).');
    }
  }

  if (
    policy.maxOutputMb !== null &&
    typeof args.targetMb === 'number' &&
    args.targetMb > policy.maxOutputMb
  ) {
    throw new PolicyBlockedError(
      `Requested targetMb (${args.targetMb} MB) exceeds policy limit (${policy.maxOutputMb} MB).`
    );
  }

  return policy;
}
