import type { LandingLaunchTarget } from './landingData.ts';

export type DemoCodecFormat = 'avif' | 'webp';

export interface SplitCompressionMetrics {
  sourceKb: number;
  outputKb: number;
  savedPct: number;
  quality: number;
  ssim: number;
  formatLabel: string;
}

export const SYNTHETIC_SOURCE_KB = 4280;

/**
 * Pure deterministic model for the Launch Page Interactive Compression Split Card.
 * Sweeping the split handle (10..90%) adjusts the active compression target curve
 * across AVIF and WebP so visitors see realistic KB, delta %, quality, and SSIM updates.
 */
export function computeSplitCompressionMetrics(
  format: DemoCodecFormat,
  splitPct: number
): SplitCompressionMetrics {
  const clamped = Math.max(10, Math.min(90, Number.isFinite(splitPct) ? splitPct : 58));
  const t = (clamped - 10) / 80; // 0 (gentle Q92) -> 1 (tight Q54)

  const quality = Math.round(92 - t * 38);

  const minKb = format === 'avif' ? 196 : 348;
  const maxKb = format === 'avif' ? 540 : 890;
  const outputKb = Math.round(maxKb - t * (maxKb - minKb));

  const rawSaved = ((SYNTHETIC_SOURCE_KB - outputKb) / SYNTHETIC_SOURCE_KB) * 100;
  const savedPct = Math.round(rawSaved * 10) / 10;

  const baseSsim = format === 'avif' ? 0.996 : 0.994;
  const ssimDrop = format === 'avif' ? 0.014 : 0.019;
  const ssim = Math.round((baseSsim - t * ssimDrop) * 1000) / 1000;

  return {
    sourceKb: SYNTHETIC_SOURCE_KB,
    outputKb,
    savedPct,
    quality,
    ssim,
    formatLabel: format === 'avif' ? 'AVIF' : 'WebP',
  };
}

export interface SampleExifRow {
  id: string;
  field: string;
  rawValue: string;
  bytes: number;
  sensitive: boolean;
}

export const SAMPLE_EXIF_ROWS: ReadonlyArray<SampleExifRow> = [
  {
    id: 'gps',
    field: 'GPS Coordinates',
    rawValue: '37.7749° N, 122.4194° W',
    bytes: 612,
    sensitive: true,
  },
  {
    id: 'camera',
    field: 'Camera Model',
    rawValue: 'Leica Q3 · 28mm f/1.7',
    bytes: 488,
    sensitive: false,
  },
  {
    id: 'lens',
    field: 'Lens & Serial',
    rawValue: 'Summilux #4928104',
    bytes: 540,
    sensitive: true,
  },
  {
    id: 'software',
    field: 'Software Tag',
    rawValue: 'Firmware 2.1.0 · ICC',
    bytes: 760,
    sensitive: false,
  },
];

export interface ExifScrubSummary {
  remainingTags: number;
  totalBytes: number;
  statusLabel: string;
}

export function getExifScrubSummary(scrubbed: boolean): ExifScrubSummary {
  if (scrubbed) {
    return {
      remainingTags: 0,
      totalBytes: 0,
      statusLabel: '0 tags verified',
    };
  }
  const totalBytes = SAMPLE_EXIF_ROWS.reduce((acc, row) => acc + row.bytes, 0);
  return {
    remainingTags: SAMPLE_EXIF_ROWS.length,
    totalBytes,
    statusLabel: `${SAMPLE_EXIF_ROWS.length} tags detected`,
  };
}

export type CommandStripKeyId = 'cmd-k' | 'ctrl-v' | 'jkl' | 'backslash';

export interface CommandStripWorkflow {
  id: CommandStripKeyId;
  keycap: string;
  secondaryKeycaps?: string[];
  label: string;
  queryPreview: string;
  workspaceLabel: string;
  summary: string;
  actions: ReadonlyArray<{
    title: string;
    detail: string;
    shortcut: string;
    highlighted?: boolean;
  }>;
  launchLabel: string;
  launchTarget: LandingLaunchTarget;
}

export const COMMAND_STRIP_WORKFLOWS: ReadonlyArray<CommandStripWorkflow> = [
  {
    id: 'cmd-k',
    keycap: '⌘K',
    label: 'Command Palette',
    queryPreview: 'avif compress',
    workspaceLabel: 'All 6 Workspaces',
    summary: 'Fuzzy-jump across 28+ local tools, presets, and active-file actions without touching the mouse.',
    actions: [
      {
        title: 'Compress Image to AVIF Q78',
        detail: 'Core Studio · OffscreenCanvas',
        shortcut: '↵',
        highlighted: true,
      },
      {
        title: 'Open EXIF Privacy Scrubber',
        detail: 'PDF & Dev Lab · Zero Residual Tags',
        shortcut: '⌘5',
      },
      {
        title: 'Batch Export Queue as ZIP',
        detail: 'Shared Media Tray · Local RAM',
        shortcut: '⌘E',
      },
    ],
    launchLabel: 'Open Command Palette',
    launchTarget: { kind: 'mode', mode: 'core' },
  },
  {
    id: 'ctrl-v',
    keycap: 'Ctrl+V',
    label: 'Clipboard Intake',
    queryPreview: 'clipboard · screenshot.png',
    workspaceLabel: 'Instant Studio Handoff',
    summary: 'Paste screenshots, images, or audio straight from your clipboard anywhere to open in Core Studio.',
    actions: [
      {
        title: 'Paste Image to Markup Studio',
        detail: 'Design Lab · Annotate & Redact',
        shortcut: '↵',
        highlighted: true,
      },
      {
        title: 'Auto-Route to Smart Workspace',
        detail: 'Image / Video / Audio / PDF',
        shortcut: 'Auto',
      },
      {
        title: 'Stage in Shared Media Tray',
        detail: 'Local RAM · 0 B Uploaded',
        shortcut: 'RAM',
      },
    ],
    launchLabel: 'Open Markup Studio',
    launchTarget: { kind: 'design', tab: 'markup' },
  },
  {
    id: 'jkl',
    keycap: 'J/K/L',
    label: 'Shuttle Transport',
    queryPreview: 'timeline · 00:06.85',
    workspaceLabel: 'Video & Motion Lab',
    summary: 'NLE-grade reverse, pause, and forward shuttle playback paired with I/O trim in and out points.',
    actions: [
      {
        title: 'Shuttle Forward / Reverse (1x–2x)',
        detail: 'Video Editor · WebCodecs Frame Scrub',
        shortcut: 'J / L',
        highlighted: true,
      },
      {
        title: 'Set In / Out Trim Markers',
        detail: 'Lossless Stream Copy or Re-Encode',
        shortcut: 'I / O',
      },
      {
        title: 'Split Clip at Playhead',
        detail: 'Motion Lab · SRT Cue Sync',
        shortcut: 'S',
      },
    ],
    launchLabel: 'Open Video Editor',
    launchTarget: { kind: 'nav', nav: 'video' },
  },
  {
    id: 'backslash',
    keycap: '\\',
    label: 'Split Compare',
    queryPreview: 'loupe · before / after',
    workspaceLabel: 'Image & Color Studio',
    summary: 'Toggle instant original-versus-encoded inspection while tuning AVIF quality, LUT curves, or cutouts.',
    actions: [
      {
        title: 'Hold Original / Output Curtain',
        detail: 'Image Studio · Pixel-Accurate Loupe',
        shortcut: '\\',
        highlighted: true,
      },
      {
        title: 'Inspect Visual Diff (PSNR / SSIM)',
        detail: 'PDF & Dev Lab · Pixel Delta Map',
        shortcut: 'Diff',
      },
      {
        title: 'Zoom Canvas In / Out',
        detail: '100% Native Pixel Mapping',
        shortcut: '+ / -',
      },
    ],
    launchLabel: 'Open Image Studio',
    launchTarget: { kind: 'nav', nav: 'images' },
  },
];
