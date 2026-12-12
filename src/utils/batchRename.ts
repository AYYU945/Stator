import { QueueItem } from '../types/queue.ts';

export type BatchRenameCaseMode = 'original' | 'lowercase' | 'kebab' | 'snake';

export interface BatchRenameRule {
  pattern: string;
  prefix: string;
  suffix: string;
  findText: string;
  replaceText: string;
  caseMode: BatchRenameCaseMode;
  startIndex: number;
}

export const DEFAULT_BATCH_RENAME_RULE: BatchRenameRule = {
  pattern: '{name}',
  prefix: '',
  suffix: '',
  findText: '',
  replaceText: '',
  caseMode: 'original',
  startIndex: 1,
};

export interface RenameTokenDefinition {
  token: string;
  label: string;
  example: string;
}

export const RENAME_TOKENS: RenameTokenDefinition[] = [
  { token: '{name}', label: 'Name', example: 'hero-shot' },
  { token: '{format}', label: 'Format', example: 'webp' },
  { token: '{width}x{height}', label: 'Dimensions', example: '1920x1080' },
  { token: '{index}', label: 'Index', example: '01' },
  { token: '{date}', label: 'Date', example: '2026-12-12' },
  { token: '{quality}', label: 'Quality', example: 'q82' },
];

function sanitizeSegment(value: string): string {
  return value
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/^\.+/, '')
    .trim();
}

function applyCaseTransform(input: string, caseMode: BatchRenameCaseMode): string {
  if (caseMode === 'original') return input;
  if (caseMode === 'lowercase') return input.toLowerCase();
  const normalized = input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, caseMode === 'kebab' ? '-' : '_')
    .replace(/^[-_]+|[-_]+$/g, '');
  return normalized || input.toLowerCase();
}

function parseDimensions(dimensions?: string): { width: string; height: string } {
  if (!dimensions) return { width: 'orig', height: 'orig' };
  const match = dimensions.match(/(\d+)\s*[×xX]\s*(\d+)/);
  if (!match) return { width: 'orig', height: 'orig' };
  return { width: match[1], height: match[2] };
}

function formatIsoDate(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeTargetExtension(targetFormat: string): string {
  const clean = (targetFormat || 'bin')
    .toLowerCase()
    .split(' ')[0]
    .replace(/[^a-z0-9]/g, '');
  if (clean === 'jpeg') return 'jpg';
  return clean || 'bin';
}

export function resolveBatchOutputFilename(
  item: QueueItem,
  index: number,
  rule: BatchRenameRule,
  totalCount = 1,
  referenceDate?: Date
): string {
  const sanitizedSource = sanitizeSegment(item.name || 'media');
  let stem = sanitizedSource.replace(/\.[^/.]+$/, '') || 'output';

  if (rule.findText) {
    stem = stem.split(rule.findText).join(rule.replaceText);
  }

  const ext = normalizeTargetExtension(item.targetFormat);
  const { width, height } = parseDimensions(item.outputDimensions || item.dimensions);
  const start = Number.isFinite(rule.startIndex) ? Math.max(0, Math.floor(rule.startIndex)) : 1;
  const seqNumber = start + index;
  const padWidth = Math.max(2, String(start + Math.max(1, totalCount)).length);
  const paddedIndex = String(seqNumber).padStart(padWidth, '0');
  const dateStr = formatIsoDate(referenceDate);
  const qualityNum = item.presetSettings?.imageQuality ?? item.quality ?? 82;
  const qualityStr = `q${Math.round(qualityNum)}`;

  const pattern = (rule.pattern || '{name}').trim() || '{name}';
  let rendered = pattern
    .replace(/\{name\}/g, stem)
    .replace(/\{format\}/g, ext)
    .replace(/\{width\}/g, width)
    .replace(/\{height\}/g, height)
    .replace(/\{res\}/g, (item.resolution || `${width}x${height}`).replace(/[^a-zA-Z0-9]/g, ''))
    .replace(/\{index\}/g, paddedIndex)
    .replace(/\{date\}/g, dateStr)
    .replace(/\{quality\}/g, qualityStr);

  rendered = `${rule.prefix || ''}${rendered}${rule.suffix || ''}`;
  rendered = sanitizeSegment(applyCaseTransform(rendered, rule.caseMode));

  return `${rendered || stem}.${ext}`;
}
