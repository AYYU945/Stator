import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import exifr from 'exifr';
import sharp, { type OverlayOptions } from 'sharp';

// ---------------------------------------------------------------------------
// Shared Types & Geometry / Color Helpers
// ---------------------------------------------------------------------------

export interface DiffRegionBox {
  x: number;
  y: number;
  w: number;
  h: number;
  changedPct: number;
}

export interface VisualQaInput {
  beforePath: string;
  afterPath: string;
  outDir: string;
  maxChangedPct?: number;
  minPsnrDb?: number;
  tolerance?: number;
}

export interface VisualQaHeuristics {
  blankCanvas: boolean;
  uniformCoveragePct: number;
  edgeClipped: boolean;
  clippedEdges: Array<'right' | 'bottom'>;
  rightEdgeContentPct: number;
  bottomEdgeContentPct: number;
}

export interface VisualQaResult {
  pass: boolean;
  beforePath: string;
  afterPath: string;
  stripPath: string;
  width: number;
  height: number;
  resizedCandidate: boolean;
  psnrDb: number;
  mse: number;
  changedPct: number;
  changedPixels: number;
  maxChannelDelta: number;
  thresholds: { maxChangedPct: number; minPsnrDb: number; tolerance: number };
  diffRegions: DiffRegionBox[];
  heuristics: VisualQaHeuristics;
}

export interface VideoToFramesInput {
  videoPath: string;
  outDir: string;
  deltaThreshold?: number;
  maxFrames?: number;
  sampleFps?: number;
}

export interface KeyframeEntry {
  index: number;
  frameNumber: number;
  timestampSec: number;
  timestampLabel: string;
  deltaFromPrev: number;
}

export interface VideoToFramesResult {
  videoPath: string;
  contactSheetPath: string;
  metadataPath: string;
  sampleFps: number;
  deltaThreshold: number;
  totalSampledFrames: number;
  keptFrameCount: number;
  keyframes: KeyframeEntry[];
}

export interface ShipWebAssetsInput {
  inputPath: string;
  outDir: string;
  mode?: 'icons' | 'responsive' | 'all';
}

export interface ShipWebAssetsResult {
  inputPath: string;
  outDir: string;
  mode: 'icons' | 'responsive' | 'all';
  originalBytes: number;
  width: number;
  height: number;
  icons: Array<{ file: string; width: number; height: number; bytes: number }>;
  responsive: Array<{
    file: string;
    format: 'webp' | 'avif';
    width: number;
    height: number;
    bytes: number;
  }>;
  lqipDataUri: string;
  headTags: string;
  pictureSnippet: string;
  telemetry: {
    originalBytes: number;
    totalIconBytes: number;
    totalResponsiveBytes: number;
    bestWebpBytes: number | null;
    bestAvifBytes: number | null;
    savedPctWebp: number | null;
    savedPctAvif: number | null;
  };
}

export interface ExtractTokensInput {
  imagePath: string;
  count?: number;
}

export interface PaletteSwatch {
  token: string;
  role: 'surface' | 'surface-alt' | 'accent' | 'palette';
  hex: string;
  rgb: [number, number, number];
  rgbCss: string;
  oklch: [number, number, number];
  oklchCss: string;
  coveragePct: number;
  contrastWhite: number;
  contrastBlack: number;
  suggestedTextOnBg: '#FFFFFF' | '#111214';
}

export interface ContrastMatrixEntry {
  fgToken: string;
  bgToken: string;
  fg: string;
  bg: string;
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
}

export interface ExtractTokensResult {
  imagePath: string;
  count: number;
  tokens: PaletteSwatch[];
  wcagMatrix: ContrastMatrixEntry[];
  tailwindThemeCss: string;
}

export interface ScrubExifInput {
  targetPath: string;
  outDir?: string;
  inPlace?: boolean;
  checkOnly?: boolean;
}

export interface ScrubFileAudit {
  file: string;
  outputFile: string | null;
  beforeTagCount: number;
  beforeTags: string[];
  hasGpsBefore: boolean;
  afterTagCount: number;
  verifiedClean: boolean;
  status: 'clean' | 'scrubbed' | 'dirty' | 'error';
  bytesBefore: number;
  bytesAfter: number;
  error?: string;
}

export interface ScrubExifResult {
  targetPath: string;
  checkOnly: boolean;
  inPlace: boolean;
  scannedCount: number;
  dirtyCount: number;
  scrubbedCount: number;
  verifiedCleanCount: number;
  files: ScrubFileAudit[];
}

export interface DoctorReport {
  nodeVersion: string;
  platform: string;
  arch: string;
  sharp: { ok: boolean; version: string; webpEncode: boolean; avifEncode: boolean };
  exifr: { ok: boolean };
  ffmpeg: { ok: boolean; version: string | null; hint: string | null };
  ok: boolean;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|avif|tiff?|gif)$/i;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeTextSvg(width: number, height: number, text: string, x: number, y: number, opts?: {
  bg?: string;
  fill?: string;
  fontSize?: number;
  weight?: number;
  align?: 'start' | 'middle' | 'end';
}): Buffer {
  const bg = opts?.bg ? `<rect width="${width}" height="${height}" fill="${opts.bg}"/>` : '';
  const fill = opts?.fill ?? '#E6E7EB';
  const fontSize = opts?.fontSize ?? 12;
  const weight = opts?.weight ?? 600;
  const anchor = opts?.align ?? 'start';
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${bg}<text x="${x}" y="${y}" fill="${fill}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${fontSize}" font-weight="${weight}" text-anchor="${anchor}" dominant-baseline="central">${escapeXml(text)}</text></svg>`
  );
}

function clusterDiffRegions(
  changedMask: Uint8Array,
  width: number,
  height: number,
  cellSize?: number,
  maxRegions: number = 24
): DiffRegionBox[] {
  if (width <= 0 || height <= 0) return [];
  const totalPixels = width * height;
  const cell = Math.max(4, Math.min(16, cellSize ?? Math.max(4, Math.floor(Math.min(width, height) / 64))));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const active = new Uint8Array(cols * rows);

  for (let cy = 0; cy < rows; cy++) {
    const y0 = cy * cell;
    const y1 = Math.min(height, y0 + cell);
    for (let cx = 0; cx < cols; cx++) {
      const x0 = cx * cell;
      const x1 = Math.min(width, x0 + cell);
      let found = false;
      for (let y = y0; y < y1 && !found; y++) {
        const off = y * width;
        for (let x = x0; x < x1; x++) {
          if (changedMask[off + x]) {
            found = true;
            break;
          }
        }
      }
      if (found) active[cy * cols + cx] = 1;
    }
  }

  const visited = new Uint8Array(cols * rows);
  const regions: DiffRegionBox[] = [];
  const queue: number[] = [];

  for (let sy = 0; sy < rows; sy++) {
    for (let sx = 0; sx < cols; sx++) {
      const start = sy * cols + sx;
      if (!active[start] || visited[start]) continue;
      visited[start] = 1;
      queue.length = 0;
      queue.push(start);

      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      let clusterPixels = 0;

      for (let head = 0; head < queue.length; head++) {
        const idx = queue[head];
        const cx = idx % cols;
        const cy = (idx - cx) / cols;
        const x0 = cx * cell;
        const y0 = cy * cell;
        const x1 = Math.min(width, x0 + cell);
        const y1 = Math.min(height, y0 + cell);

        for (let y = y0; y < y1; y++) {
          const off = y * width;
          for (let x = x0; x < x1; x++) {
            if (changedMask[off + x]) {
              clusterPixels++;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= cols) continue;
            const nIdx = ny * cols + nx;
            if (active[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue.push(nIdx);
            }
          }
        }
      }

      if (clusterPixels > 0 && maxX >= minX && maxY >= minY) {
        regions.push({
          x: minX,
          y: minY,
          w: maxX - minX + 1,
          h: maxY - minY + 1,
          changedPct: Number(((clusterPixels / totalPixels) * 100).toFixed(3)),
        });
      }
    }
  }

  regions.sort((a, b) => b.changedPct - a.changedPct);
  return regions.slice(0, maxRegions);
}

function inspectFrameHeuristics(rgba: Buffer, width: number, height: number): VisualQaHeuristics {
  const totalPixels = Math.max(1, width * height);
  // Sample top-left corner as background anchor
  const bgR = rgba[0];
  const bgG = rgba[1];
  const bgB = rgba[2];

  let uniformCount = 0;
  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const d = Math.abs(rgba[p] - bgR) + Math.abs(rgba[p + 1] - bgG) + Math.abs(rgba[p + 2] - bgB);
    if (d <= 6) uniformCount++;
  }
  const uniformCoveragePct = Number(((uniformCount / totalPixels) * 100).toFixed(2));
  const blankCanvas = uniformCoveragePct > 92;

  // Edge-clipping heuristic: non-background high-contrast pixels hugging bottom or right viewport border
  let rightNonBg = 0;
  const rx = Math.max(0, width - 1);
  for (let y = 0; y < height; y++) {
    const p = (y * width + rx) * 4;
    const d = Math.abs(rgba[p] - bgR) + Math.abs(rgba[p + 1] - bgG) + Math.abs(rgba[p + 2] - bgB);
    if (d > 48) rightNonBg++;
  }

  let bottomNonBg = 0;
  const by = Math.max(0, height - 1);
  for (let x = 0; x < width; x++) {
    const p = (by * width + x) * 4;
    const d = Math.abs(rgba[p] - bgR) + Math.abs(rgba[p + 1] - bgG) + Math.abs(rgba[p + 2] - bgB);
    if (d > 48) bottomNonBg++;
  }

  const rightEdgeContentPct = Number(((rightNonBg / Math.max(1, height)) * 100).toFixed(2));
  const bottomEdgeContentPct = Number(((bottomNonBg / Math.max(1, width)) * 100).toFixed(2));
  const clippedEdges: Array<'right' | 'bottom'> = [];
  if (!blankCanvas && rightEdgeContentPct > 12) clippedEdges.push('right');
  if (!blankCanvas && bottomEdgeContentPct > 12) clippedEdges.push('bottom');

  return {
    blankCanvas,
    uniformCoveragePct,
    edgeClipped: clippedEdges.length > 0,
    clippedEdges,
    rightEdgeContentPct,
    bottomEdgeContentPct,
  };
}

// ---------------------------------------------------------------------------
// 1. stator_visual_qa
// ---------------------------------------------------------------------------

export async function statorVisualQa(input: VisualQaInput): Promise<VisualQaResult> {
  const maxChangedPct = input.maxChangedPct ?? 0.5;
  const minPsnrDb = input.minPsnrDb ?? 32;
  const tolerance = input.tolerance ?? 6;

  await fs.mkdir(input.outDir, { recursive: true });

  const beforeImg = await sharp(input.beforePath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const width = beforeImg.info.width;
  const height = beforeImg.info.height;

  const afterMeta = await sharp(input.afterPath).metadata();
  const resizedCandidate = afterMeta.width !== width || afterMeta.height !== height;
  const afterPipeline = sharp(input.afterPath).ensureAlpha();
  if (resizedCandidate) afterPipeline.resize(width, height, { fit: 'fill' });
  const afterImg = await afterPipeline.raw().toBuffer({ resolveWithObject: true });

  const a = beforeImg.data;
  const b = afterImg.data;
  const totalPixels = Math.max(1, width * height);
  const changedMask = new Uint8Array(totalPixels);
  const heatmap = Buffer.alloc(totalPixels * 4);

  let changedPixels = 0;
  let sumSq = 0;
  let maxDelta = 0;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const dr = a[p] - b[p];
    const dg = a[p + 1] - b[p + 1];
    const db = a[p + 2] - b[p + 2];
    const da = a[p + 3] - b[p + 3];
    sumSq += (dr * dr + dg * dg + db * db) / 3;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db + da * da * 0.25);
    if (dist > maxDelta) maxDelta = dist;

    if (dist > tolerance) {
      changedPixels++;
      changedMask[i] = 1;
      const intensity = Math.min(1, 0.45 + (dist / 255) * 0.55);
      heatmap[p] = Math.round(255 * intensity + b[p] * (1 - intensity) * 0.2);
      heatmap[p + 1] = Math.round(46 * intensity + b[p + 1] * (1 - intensity) * 0.2);
      heatmap[p + 2] = Math.round(99 * intensity + b[p + 2] * (1 - intensity) * 0.2);
      heatmap[p + 3] = 255;
    } else {
      const luma = Math.round(0.299 * a[p] + 0.587 * a[p + 1] + 0.114 * a[p + 2]);
      const dim = Math.round(luma * 0.28 + 14);
      heatmap[p] = dim;
      heatmap[p + 1] = dim;
      heatmap[p + 2] = dim;
      heatmap[p + 3] = 255;
    }
  }

  const mse = Number((sumSq / totalPixels).toFixed(3));
  const psnrDb = mse <= 1e-9 ? 99.9 : Number((10 * Math.log10((255 * 255) / mse)).toFixed(2));
  const changedPct = Number(((changedPixels / totalPixels) * 100).toFixed(3));
  const diffRegions = changedPixels > 0 ? clusterDiffRegions(changedMask, width, height) : [];
  const heuristics = inspectFrameHeuristics(b, width, height);

  // Build compact labeled Before | After | Heatmap vision strip
  const panelMaxW = 560;
  const scale = Math.min(1, panelMaxW / Math.max(1, width));
  const pw = Math.max(64, Math.round(width * scale));
  const ph = Math.max(48, Math.round(height * scale));
  const pad = 12;
  const gap = 12;
  const headerH = 28;
  const footerH = 28;
  const stripW = pad * 2 + pw * 3 + gap * 2;
  const stripH = headerH + ph + footerH + pad;

  const [beforePanel, afterPanel, heatPanel] = await Promise.all([
    sharp(a, { raw: { width, height, channels: 4 } }).resize(pw, ph).png().toBuffer(),
    sharp(b, { raw: { width, height, channels: 4 } }).resize(pw, ph).png().toBuffer(),
    sharp(heatmap, { raw: { width, height, channels: 4 } }).resize(pw, ph).png().toBuffer(),
  ]);

  const pass = changedPct <= maxChangedPct && psnrDb >= minPsnrDb && !heuristics.blankCanvas;
  const statusTag = pass ? 'PASS' : 'FAIL';
  const flags = [
    heuristics.blankCanvas ? 'BLANK' : null,
    heuristics.edgeClipped ? `CLIP:${heuristics.clippedEdges.join(',')}` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const footerText = `${statusTag} | PSNR ${psnrDb >= 99 ? 'Identical' : `${psnrDb} dB`} | MSE ${mse} | Changed ${changedPct}% | Regions ${diffRegions.length}${flags ? ` | ${flags}` : ''}`;

  const stripPath = path.join(input.outDir, 'vision-diff-strip.png');
  await sharp({
    create: { width: stripW, height: stripH, channels: 4, background: { r: 16, g: 17, b: 18, alpha: 1 } },
  })
    .composite([
      { input: makeTextSvg(pw, headerH, 'BEFORE', 2, headerH / 2, { fontSize: 11 }), left: pad, top: 0 },
      { input: makeTextSvg(pw, headerH, 'AFTER', 2, headerH / 2, { fontSize: 11 }), left: pad + pw + gap, top: 0 },
      { input: makeTextSvg(pw, headerH, 'DIFF HEATMAP', 2, headerH / 2, { fontSize: 11 }), left: pad + (pw + gap) * 2, top: 0 },
      { input: beforePanel, left: pad, top: headerH },
      { input: afterPanel, left: pad + pw + gap, top: headerH },
      { input: heatPanel, left: pad + (pw + gap) * 2, top: headerH },
      {
        input: makeTextSvg(stripW - pad * 2, footerH, footerText, 0, footerH / 2, {
          fill: pass ? '#A7F3D0' : '#FCA5A5',
          fontSize: 11,
          weight: 500,
        }),
        left: pad,
        top: headerH + ph + 4,
      },
    ])
    .png()
    .toFile(stripPath);

  return {
    pass,
    beforePath: path.resolve(input.beforePath),
    afterPath: path.resolve(input.afterPath),
    stripPath: path.resolve(stripPath),
    width,
    height,
    resizedCandidate,
    psnrDb,
    mse,
    changedPct,
    changedPixels,
    maxChannelDelta: Number(maxDelta.toFixed(1)),
    thresholds: { maxChangedPct, minPsnrDb, tolerance },
    diffRegions,
    heuristics,
  };
}

// ---------------------------------------------------------------------------
// 2. stator_video_to_frames
// ---------------------------------------------------------------------------

function probeFfmpeg(): { ok: boolean; version: string | null; hint: string | null } {
  const res = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', windowsHide: true });
  if (res.error || res.status !== 0) {
    return {
      ok: false,
      version: null,
      hint: 'ffmpeg not found on PATH. Install locally: Windows `scoop install ffmpeg` or `winget install Gyan.FFmpeg`; macOS `brew install ffmpeg`; Linux `sudo apt install ffmpeg`.',
    };
  }
  const firstLine = (res.stdout || '').split(/\r?\n/)[0]?.trim() || 'ffmpeg available';
  return { ok: true, version: firstLine, hint: null };
}

export async function statorVideoToFrames(input: VideoToFramesInput): Promise<VideoToFramesResult> {
  const ff = probeFfmpeg();
  if (!ff.ok) {
    throw new Error(ff.hint || 'ffmpeg is required for stator_video_to_frames.');
  }

  const deltaThreshold = input.deltaThreshold ?? 0.02;
  const maxFrames = Math.max(1, Math.min(36, Math.round(input.maxFrames ?? 12)));
  const sampleFps = Math.max(0.5, Math.min(30, input.sampleFps ?? 4));

  await fs.mkdir(input.outDir, { recursive: true });
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'stator-frames-'));

  try {
    const outPattern = path.join(tmpDir, 'frame_%04d.png');
    const run = spawnSync(
      'ffmpeg',
      ['-y', '-hide_banner', '-loglevel', 'error', '-i', input.videoPath, '-vf', `fps=${sampleFps}`, outPattern],
      { encoding: 'utf8', windowsHide: true }
    );
    if (run.status !== 0) {
      throw new Error(`ffmpeg failed to decode video: ${(run.stderr || '').trim() || 'unknown error'}`);
    }

    const frameFiles = (await fs.readdir(tmpDir))
      .filter((f) => /^frame_\d+\.png$/i.test(f))
      .sort();

    if (frameFiles.length === 0) {
      throw new Error(`No frames extracted from ${input.videoPath}.`);
    }

    const kept: Array<{ file: string; entry: KeyframeEntry }> = [];
    let prevThumb: Buffer | null = null;

    for (let i = 0; i < frameFiles.length; i++) {
      const full = path.join(tmpDir, frameFiles[i]);
      const thumb = await sharp(full)
        .resize(64, 36, { fit: 'fill' })
        .removeAlpha()
        .raw()
        .toBuffer();

      let delta = 1;
      if (prevThumb) {
        let diffSum = 0;
        for (let k = 0; k < thumb.length; k++) {
          diffSum += Math.abs(thumb[k] - prevThumb[k]);
        }
        delta = diffSum / (thumb.length * 255);
      }

      if (i === 0 || delta >= deltaThreshold) {
        const ts = Number((i / sampleFps).toFixed(2));
        kept.push({
          file: full,
          entry: {
            index: kept.length,
            frameNumber: i + 1,
            timestampSec: ts,
            timestampLabel: `${ts.toFixed(2)}s`,
            deltaFromPrev: Number(delta.toFixed(4)),
          },
        });
        prevThumb = thumb;
      }
    }

    // Evenly subsample if more keyframes changed than maxFrames (keeps first & last states)
    let selected = kept;
    if (kept.length > maxFrames) {
      selected = [];
      for (let i = 0; i < maxFrames; i++) {
        const idx = maxFrames === 1 ? 0 : Math.round((i / (maxFrames - 1)) * (kept.length - 1));
        selected.push({
          file: kept[idx].file,
          entry: { ...kept[idx].entry, index: i },
        });
      }
    }

    const cols = Math.min(4, selected.length);
    const rows = Math.ceil(selected.length / cols);
    const firstMeta = await sharp(selected[0].file).metadata();
    const aspect = (firstMeta.height || 9) / Math.max(1, firstMeta.width || 16);
    const tileW = 360;
    const tileH = Math.max(120, Math.min(360, Math.round(tileW * aspect)));
    const pad = 12;
    const gap = 10;
    const headerH = 26;
    const sheetW = pad * 2 + cols * tileW + (cols - 1) * gap;
    const sheetH = pad * 2 + headerH + rows * tileH + (rows - 1) * gap;

    const composites: OverlayOptions[] = [
      {
        input: makeTextSvg(
          sheetW - pad * 2,
          headerH,
          `KEYFRAMES: ${selected.length} / ${frameFiles.length} sampled (${sampleFps} fps, delta >= ${deltaThreshold})`,
          0,
          headerH / 2,
          { fontSize: 12 }
        ),
        left: pad,
        top: pad,
      },
    ];

    for (let i = 0; i < selected.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const lx = pad + col * (tileW + gap);
      const ty = pad + headerH + row * (tileH + gap);

      const tileBuf = await sharp(selected[i].file)
        .resize(tileW, tileH, { fit: 'contain', background: { r: 16, g: 17, b: 18, alpha: 1 } })
        .png()
        .toBuffer();

      composites.push({ input: tileBuf, left: lx, top: ty });
      composites.push({
        input: makeTextSvg(74, 22, selected[i].entry.timestampLabel, 37, 11, {
          bg: 'rgba(16,17,18,0.86)',
          fill: '#EEEDE9',
          fontSize: 11,
          align: 'middle',
        }),
        left: lx + 6,
        top: ty + 6,
      });
    }

    const contactSheetPath = path.join(input.outDir, 'keyframes-sheet.png');
    await sharp({
      create: { width: sheetW, height: sheetH, channels: 4, background: { r: 16, g: 17, b: 18, alpha: 1 } },
    })
      .composite(composites)
      .png()
      .toFile(contactSheetPath);

    const metadataPath = path.join(input.outDir, 'keyframes.json');
    const result: VideoToFramesResult = {
      videoPath: path.resolve(input.videoPath),
      contactSheetPath: path.resolve(contactSheetPath),
      metadataPath: path.resolve(metadataPath),
      sampleFps,
      deltaThreshold,
      totalSampledFrames: frameFiles.length,
      keptFrameCount: selected.length,
      keyframes: selected.map((s) => s.entry),
    };
    await fs.writeFile(metadataPath, JSON.stringify(result, null, 2), 'utf8');
    return result;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// 3. stator_ship_web_assets
// ---------------------------------------------------------------------------

/** Packs PNG-encoded square frames into a valid multi-size Windows/browser .ico container. */
function buildIcoFromPngBuffers(frames: Array<{ size: number; png: Buffer }>): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(frames.length, 4);

  const dirEntries: Buffer[] = [];
  let offset = 6 + frames.length * 16;

  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(frame.size >= 256 ? 0 : frame.size, 0);
    entry.writeUInt8(frame.size >= 256 ? 0 : frame.size, 1);
    entry.writeUInt8(0, 2); // palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(frame.png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += frame.png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...frames.map((f) => f.png)]);
}

export async function statorShipWebAssets(input: ShipWebAssetsInput): Promise<ShipWebAssetsResult> {
  const mode = input.mode ?? 'all';
  await fs.mkdir(input.outDir, { recursive: true });

  const origBuf = await fs.readFile(input.inputPath);
  const originalBytes = origBuf.byteLength;
  const meta = await sharp(origBuf).metadata();
  const width = meta.width || 1;
  const height = meta.height || 1;
  const stem = path.basename(input.inputPath, path.extname(input.inputPath)).replace(/[^a-zA-Z0-9_-]/g, '_') || 'asset';

  const icons: ShipWebAssetsResult['icons'] = [];
  const responsive: ShipWebAssetsResult['responsive'] = [];

  if (mode === 'icons' || mode === 'all') {
    const iconSpecs = [
      { size: 16, file: 'favicon-16x16.png' },
      { size: 32, file: 'favicon-32x32.png' },
      { size: 180, file: 'apple-touch-icon.png' },
      { size: 192, file: 'pwa-192x192.png' },
      { size: 512, file: 'pwa-512x512.png' },
    ];
    const icoFrames: Array<{ size: number; png: Buffer }> = [];

    for (const spec of iconSpecs) {
      // No .withMetadata() -> strips EXIF/IPTC/XMP/GPS automatically
      const png = await sharp(origBuf)
        .resize(spec.size, spec.size, { fit: 'cover' })
        .png({ compressionLevel: 9 })
        .toBuffer();
      const dest = path.join(input.outDir, spec.file);
      await fs.writeFile(dest, png);
      icons.push({ file: spec.file, width: spec.size, height: spec.size, bytes: png.byteLength });
      if (spec.size === 16 || spec.size === 32) {
        icoFrames.push({ size: spec.size, png });
      }
    }

    const icoBuf = buildIcoFromPngBuffers(icoFrames);
    await fs.writeFile(path.join(input.outDir, 'favicon.ico'), icoBuf);
    icons.push({ file: 'favicon.ico', width: 32, height: 32, bytes: icoBuf.byteLength });
  }

  let lqipDataUri = '';
  let headTags = '';
  let pictureSnippet = '';

  if (mode === 'responsive' || mode === 'all') {
    const widths = Array.from(new Set([480, 960, 1440].map((w) => Math.min(width, w)))).sort((a, b) => a - b);
    for (const targetW of widths) {
      const targetH = Math.max(1, Math.round((height / Math.max(1, width)) * targetW));
      const webpFile = `${stem}-${targetW}w.webp`;
      const webpBuf = await sharp(origBuf).resize(targetW).webp({ quality: 82 }).toBuffer();
      await fs.writeFile(path.join(input.outDir, webpFile), webpBuf);
      responsive.push({ file: webpFile, format: 'webp', width: targetW, height: targetH, bytes: webpBuf.byteLength });

      const avifFile = `${stem}-${targetW}w.avif`;
      const avifBuf = await sharp(origBuf).resize(targetW).avif({ quality: 52, effort: 2 }).toBuffer();
      await fs.writeFile(path.join(input.outDir, avifFile), avifBuf);
      responsive.push({ file: avifFile, format: 'avif', width: targetW, height: targetH, bytes: avifBuf.byteLength });
    }

    const lqipBuf = await sharp(origBuf).resize(24).blur(1.2).webp({ quality: 40 }).toBuffer();
    lqipDataUri = `data:image/webp;base64,${lqipBuf.toString('base64')}`;

    const avifSrcset = responsive.filter((r) => r.format === 'avif').map((r) => `${r.file} ${r.width}w`).join(', ');
    const webpSrcset = responsive.filter((r) => r.format === 'webp').map((r) => `${r.file} ${r.width}w`).join(', ');
    const fallback = responsive.filter((r) => r.format === 'webp').slice(-1)[0];

    pictureSnippet = [
      '<picture>',
      `  <source type="image/avif" srcset="${avifSrcset}" sizes="(max-width: 768px) 100vw, 960px" />`,
      `  <source type="image/webp" srcset="${webpSrcset}" sizes="(max-width: 768px) 100vw, 960px" />`,
      `  <img src="${fallback?.file ?? `${stem}.webp`}" width="${width}" height="${height}" loading="lazy" decoding="async" style="background-image:url('${lqipDataUri}');background-size:cover" alt="" />`,
      '</picture>',
    ].join('\n');
  }

  if (mode === 'icons' || mode === 'all') {
    headTags = [
      '<link rel="icon" href="/favicon.ico" sizes="32x32" />',
      '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />',
      '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />',
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    ].join('\n');
  }

  const totalIconBytes = icons.reduce((s, i) => s + i.bytes, 0);
  const totalResponsiveBytes = responsive.reduce((s, r) => s + r.bytes, 0);
  const webpList = responsive.filter((r) => r.format === 'webp');
  const avifList = responsive.filter((r) => r.format === 'avif');
  const bestWebpBytes = webpList.length > 0 ? webpList[webpList.length - 1].bytes : null;
  const bestAvifBytes = avifList.length > 0 ? avifList[avifList.length - 1].bytes : null;

  return {
    inputPath: path.resolve(input.inputPath),
    outDir: path.resolve(input.outDir),
    mode,
    originalBytes,
    width,
    height,
    icons,
    responsive,
    lqipDataUri,
    headTags,
    pictureSnippet,
    telemetry: {
      originalBytes,
      totalIconBytes,
      totalResponsiveBytes,
      bestWebpBytes,
      bestAvifBytes,
      savedPctWebp:
        bestWebpBytes !== null && originalBytes > 0
          ? Number((((originalBytes - bestWebpBytes) / originalBytes) * 100).toFixed(1))
          : null,
      savedPctAvif:
        bestAvifBytes !== null && originalBytes > 0
          ? Number((((originalBytes - bestAvifBytes) / originalBytes) * 100).toFixed(1))
          : null,
    },
  };
}

// ---------------------------------------------------------------------------
// 4. stator_extract_tokens
// ---------------------------------------------------------------------------

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function rgbToOklch(r: number, g: number, b: number): [number, number, number] {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.sqrt(A * A + B * B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [
    Number(Math.max(0, Math.min(1, L)).toFixed(3)),
    Number(Math.max(0, C).toFixed(3)),
    Number((C < 0.0005 ? 0 : H).toFixed(1)),
  ];
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function contrastRatio(lum1: number, lum2: number): number {
  const hi = Math.max(lum1, lum2);
  const lo = Math.min(lum1, lum2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

export async function statorExtractTokens(input: ExtractTokensInput): Promise<ExtractTokensResult> {
  const k = Math.max(2, Math.min(12, Math.round(input.count ?? 6)));
  const { data } = await sharp(input.imagePath)
    .resize(192, 192, { fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPixels = Math.floor(data.length / 4);
  const stride = Math.max(1, Math.floor(totalPixels / 4000));
  const points: Array<[number, number, number]> = [];
  for (let i = 0; i < totalPixels; i += stride) {
    const p = i * 4;
    if (data[p + 3] < 40) continue;
    points.push([data[p], data[p + 1], data[p + 2]]);
  }
  if (points.length === 0) {
    throw new Error(`No opaque pixels found in ${input.imagePath}.`);
  }

  const centroids: Array<[number, number, number]> = [points[0]];
  while (centroids.length < k && centroids.length < points.length) {
    let bestIdx = 0;
    let bestMinD = -1;
    for (let i = 0; i < points.length; i++) {
      const [pr, pg, pb] = points[i];
      let minD = Infinity;
      for (const [cr, cg, cb] of centroids) {
        const d = (pr - cr) ** 2 + (pg - cg) ** 2 + (pb - cb) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > bestMinD) {
        bestMinD = minD;
        bestIdx = i;
      }
    }
    if (bestMinD <= 4) break;
    centroids.push([...points[bestIdx]]);
  }

  const actualK = centroids.length;
  const assignments = new Int32Array(points.length);
  for (let iter = 0; iter < 10; iter++) {
    const sumR = new Float64Array(actualK);
    const sumG = new Float64Array(actualK);
    const sumB = new Float64Array(actualK);
    const counts = new Int32Array(actualK);
    for (let i = 0; i < points.length; i++) {
      const [pr, pg, pb] = points[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < actualK; c++) {
        const [cr, cg, cb] = centroids[c];
        const d = (pr - cr) ** 2 + (pg - cg) ** 2 + (pb - cb) ** 2;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      assignments[i] = bestC;
      sumR[bestC] += pr;
      sumG[bestC] += pg;
      sumB[bestC] += pb;
      counts[bestC]++;
    }
    for (let c = 0; c < actualK; c++) {
      if (counts[c] > 0) {
        centroids[c] = [Math.round(sumR[c] / counts[c]), Math.round(sumG[c] / counts[c]), Math.round(sumB[c] / counts[c])];
      }
    }
  }

  const counts = new Int32Array(actualK);
  for (let i = 0; i < assignments.length; i++) counts[assignments[i]]++;
  const sorted = centroids
    .map((rgb, i) => ({ rgb, count: counts[i] }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);
  const totalAssigned = sorted.reduce((s, x) => s + x.count, 0) || 1;

  const tokens: PaletteSwatch[] = sorted.map(({ rgb, count }, idx) => {
    const [r, g, b] = rgb;
    const oklch = rgbToOklch(r, g, b);
    const lum = relativeLuminance(r, g, b);
    const contrastWhite = contrastRatio(lum, 1);
    const contrastBlack = contrastRatio(lum, 0);
    const role: PaletteSwatch['role'] =
      idx === 0 ? 'surface' : idx === 1 ? 'surface-alt' : idx === 2 ? 'accent' : 'palette';
    return {
      token: `--color-brand-${(idx + 1) * 100}`,
      role,
      hex: rgbToHex(r, g, b),
      rgb,
      rgbCss: `rgb(${r}, ${g}, ${b})`,
      oklch,
      oklchCss: `oklch(${oklch[0]} ${oklch[1]} ${oklch[2]})`,
      coveragePct: Number(((count / totalAssigned) * 100).toFixed(1)),
      contrastWhite,
      contrastBlack,
      suggestedTextOnBg: contrastWhite >= contrastBlack ? '#FFFFFF' : '#111214',
    };
  });

  const wcagMatrix: ContrastMatrixEntry[] = [];
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i + 1; j < tokens.length; j++) {
      const a = tokens[i];
      const b = tokens[j];
      const ratio = contrastRatio(
        relativeLuminance(a.rgb[0], a.rgb[1], a.rgb[2]),
        relativeLuminance(b.rgb[0], b.rgb[1], b.rgb[2])
      );
      wcagMatrix.push({
        fgToken: a.token,
        bgToken: b.token,
        fg: a.hex,
        bg: b.hex,
        ratio,
        aaNormal: ratio >= 4.5,
        aaLarge: ratio >= 3.0,
        aaaNormal: ratio >= 7.0,
        aaaLarge: ratio >= 4.5,
      });
    }
  }

  const lines = tokens.map((t) => `  ${t.token}: ${t.oklchCss}; /* ${t.hex} | ${t.role} | ${t.coveragePct}% */`);
  if (tokens[0]) lines.push(`  --color-surface: ${tokens[0].oklchCss}; /* ${tokens[0].hex} */`);
  if (tokens[2]) lines.push(`  --color-accent: ${tokens[2].oklchCss}; /* ${tokens[2].hex} */`);

  return {
    imagePath: path.resolve(input.imagePath),
    count: tokens.length,
    tokens,
    wcagMatrix,
    tailwindThemeCss: `@theme {\n${lines.join('\n')}\n}\n`,
  };
}

// ---------------------------------------------------------------------------
// 5. stator_scrub_exif
// ---------------------------------------------------------------------------

async function inspectMetadataTags(buf: Buffer): Promise<{ tags: string[]; hasGps: boolean }> {
  const found = new Set<string>();
  let hasGps = false;

  try {
    const meta = await sharp(buf).metadata();
    if (meta.exif && meta.exif.byteLength > 0) found.add('EXIF');
    if (meta.iptc && meta.iptc.byteLength > 0) found.add('IPTC');
    if (meta.xmp && meta.xmp.byteLength > 0) found.add('XMP');
  } catch {
    // Non-sharp-supported metadata still checked via exifr below
  }

  try {
    const parsed = (await exifr.parse(buf, {
      tiff: true,
      exif: true,
      gps: true,
      iptc: true,
      xmp: true,
      icc: false,
      jfif: false,
      ihdr: false,
    })) as Record<string, unknown> | undefined;

    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (v === undefined || v === null) continue;
        if (k === 'latitude' || k === 'longitude' || k.startsWith('GPS')) hasGps = true;
        found.add(k);
      }
    }
  } catch {
    // Clean / metadata-less files may throw in exifr parser
  }

  return { tags: Array.from(found).sort(), hasGps };
}

async function collectImageFiles(targetPath: string): Promise<string[]> {
  const stat = await fs.stat(targetPath);
  if (stat.isFile()) return [targetPath];

  const results: string[] = [];
  const walk = async (dir: string) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && IMAGE_EXT_RE.test(entry.name)) {
        results.push(full);
      }
    }
  };
  await walk(targetPath);
  return results.sort();
}

async function reencodeCleanBuffer(buf: Buffer, ext: string): Promise<Buffer> {
  const lower = ext.toLowerCase();
  const pipeline = sharp(buf); // omit .withMetadata() to strip EXIF/IPTC/XMP/GPS
  if (lower === '.jpg' || lower === '.jpeg') return pipeline.jpeg({ quality: 92, mozjpeg: false }).toBuffer();
  if (lower === '.webp') return pipeline.webp({ quality: 90 }).toBuffer();
  if (lower === '.avif') return pipeline.avif({ quality: 60 }).toBuffer();
  if (lower === '.tif' || lower === '.tiff') return pipeline.tiff({ compression: 'deflate' }).toBuffer();
  return pipeline.png({ compressionLevel: 9 }).toBuffer();
}

export async function statorScrubExif(input: ScrubExifInput): Promise<ScrubExifResult> {
  const checkOnly = input.checkOnly ?? false;
  const inPlace = input.inPlace ?? false;
  const files = await collectImageFiles(input.targetPath);
  const rootStat = await fs.stat(input.targetPath);
  const baseDir = rootStat.isDirectory() ? input.targetPath : path.dirname(input.targetPath);

  if (!checkOnly && !inPlace && input.outDir) {
    await fs.mkdir(input.outDir, { recursive: true });
  }

  const audits: ScrubFileAudit[] = [];
  let dirtyCount = 0;
  let scrubbedCount = 0;
  let verifiedCleanCount = 0;

  for (const file of files) {
    const absFile = path.resolve(file);
    try {
      const origBuf = await fs.readFile(absFile);
      const before = await inspectMetadataTags(origBuf);
      const isDirty = before.tags.length > 0;
      if (isDirty) dirtyCount++;

      if (checkOnly) {
        if (!isDirty) verifiedCleanCount++;
        audits.push({
          file: absFile,
          outputFile: null,
          beforeTagCount: before.tags.length,
          beforeTags: before.tags,
          hasGpsBefore: before.hasGps,
          afterTagCount: before.tags.length,
          verifiedClean: !isDirty,
          status: isDirty ? 'dirty' : 'clean',
          bytesBefore: origBuf.byteLength,
          bytesAfter: origBuf.byteLength,
        });
        continue;
      }

      const ext = path.extname(absFile);
      const rel = path.relative(baseDir, absFile);
      const outFile = inPlace
        ? absFile
        : input.outDir
        ? path.resolve(input.outDir, rel)
        : path.resolve(path.dirname(absFile), `${path.basename(absFile, ext)}_clean${ext}`);

      const cleanBuf = await reencodeCleanBuffer(origBuf, ext);
      const after = await inspectMetadataTags(cleanBuf);

      await fs.mkdir(path.dirname(outFile), { recursive: true });
      if (inPlace) {
        const tmpOut = `${outFile}.stator-tmp`;
        await fs.writeFile(tmpOut, cleanBuf);
        await fs.rename(tmpOut, outFile);
      } else {
        await fs.writeFile(outFile, cleanBuf);
      }

      const verifiedClean = after.tags.length === 0;
      if (verifiedClean) verifiedCleanCount++;
      if (isDirty && verifiedClean) scrubbedCount++;

      audits.push({
        file: absFile,
        outputFile: outFile,
        beforeTagCount: before.tags.length,
        beforeTags: before.tags,
        hasGpsBefore: before.hasGps,
        afterTagCount: after.tags.length,
        verifiedClean,
        status: isDirty ? 'scrubbed' : 'clean',
        bytesBefore: origBuf.byteLength,
        bytesAfter: cleanBuf.byteLength,
      });
    } catch (err) {
      audits.push({
        file: absFile,
        outputFile: null,
        beforeTagCount: 0,
        beforeTags: [],
        hasGpsBefore: false,
        afterTagCount: 0,
        verifiedClean: false,
        status: 'error',
        bytesBefore: 0,
        bytesAfter: 0,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    targetPath: path.resolve(input.targetPath),
    checkOnly,
    inPlace,
    scannedCount: files.length,
    dirtyCount,
    scrubbedCount,
    verifiedCleanCount,
    files: audits,
  };
}

// ---------------------------------------------------------------------------
// 6. stator doctor
// ---------------------------------------------------------------------------

export async function runDoctor(): Promise<DoctorReport> {
  let sharpOk = false;
  let webpEncode = false;
  let avifEncode = false;
  let sharpVersion = 'unknown';

  try {
    sharpVersion = sharp.versions.sharp || 'loaded';
    const base = sharp({
      create: { width: 4, height: 4, channels: 4, background: { r: 24, g: 24, b: 27, alpha: 1 } },
    });
    const [wBuf, aBuf] = await Promise.all([
      base.clone().webp().toBuffer(),
      base.clone().avif({ effort: 0 }).toBuffer(),
    ]);
    webpEncode = wBuf.byteLength > 0;
    avifEncode = aBuf.byteLength > 0;
    sharpOk = webpEncode;
  } catch {
    sharpOk = false;
  }

  const exifrOk = typeof exifr?.parse === 'function';
  const ffmpeg = probeFfmpeg();

  return {
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    sharp: { ok: sharpOk, version: sharpVersion, webpEncode, avifEncode },
    exifr: { ok: exifrOk },
    ffmpeg,
    ok: sharpOk && exifrOk,
  };
}

// ---------------------------------------------------------------------------
// 7. stator_desktop_handoff
// ---------------------------------------------------------------------------

export interface DesktopHandoffInput {
  imagePath: string;
  workspaceDir: string;
  instruction: string;
  mode?: 'markup' | 'bg-remover' | 'studio';
  timeoutSec?: number;
}

export interface DesktopHandoffOutput {
  id: string;
  handoffDir: string;
  handoffPath: string;
  resultPath: string;
  status: 'pending' | 'completed' | 'timeout';
  instructions: string;
  result?: Record<string, unknown>;
}

export async function statorDesktopHandoff(
  input: DesktopHandoffInput
): Promise<DesktopHandoffOutput> {
  const mode = input.mode ?? 'studio';
  const timeoutSec = Math.max(0, input.timeoutSec ?? 0);
  const absImage = path.resolve(input.imagePath);
  const absWorkspace = path.resolve(input.workspaceDir);
  const handoffDir = path.join(absWorkspace, '.stator', 'handoff');
  const handoffPath = path.join(handoffDir, 'pending.json');
  const resultPath = path.join(handoffDir, 'result.json');

  await fs.mkdir(handoffDir, { recursive: true });
  // Remove stale result.json from any previous handoff before writing pending.json
  await fs.rm(resultPath, { force: true });

  const id = `handoff_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const pending = {
    schema: 'stator.handoff.pending.v1',
    id,
    imagePath: absImage,
    workspaceDir: absWorkspace,
    instruction: input.instruction.trim(),
    mode,
    createdAt: new Date().toISOString(),
  };

  await fs.writeFile(handoffPath, JSON.stringify(pending, null, 2), 'utf8');

  const instructions = `Open Stator Desktop Studio, click "Open Handoff", select "${handoffDir}", complete the edit, and click "Return to Agent".`;

  if (timeoutSec <= 0) {
    return {
      id,
      handoffDir,
      handoffPath,
      resultPath,
      status: 'pending',
      instructions,
    };
  }

  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    try {
      const raw = await fs.readFile(resultPath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed.id === id) {
        return {
          id,
          handoffDir,
          handoffPath,
          resultPath,
          status: 'completed',
          instructions,
          result: parsed,
        };
      }
    } catch {
      // Waiting for desktop studio to write result.json
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return {
    id,
    handoffDir,
    handoffPath,
    resultPath,
    status: 'timeout',
    instructions,
  };
}
