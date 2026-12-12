import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BATCH_RENAME_RULE,
  normalizeTargetExtension,
  resolveBatchOutputFilename,
} from '../utils/batchRename.ts';
import { DEFAULT_PRESET_SETTINGS, QueueItem } from '../types/queue.ts';

function makeItem(overrides: Partial<QueueItem> = {}): QueueItem {
  return {
    id: 'item-1',
    name: 'Hero Shot Final.png',
    sizeFormatted: '1.2 MB',
    typeCategory: 'image',
    formatBadge: 'PNG',
    targetFormat: 'WEBP',
    status: 'ready',
    progress: 0,
    dimensions: '1920 × 1080',
    presetSettings: { ...DEFAULT_PRESET_SETTINGS, imageQuality: 82 },
    ...overrides,
  };
}

describe('batchRename', () => {
  it('normalizes target extensions including JPEG -> jpg', () => {
    expect(normalizeTargetExtension('JPEG')).toBe('jpg');
    expect(normalizeTargetExtension('WEBP (Lossy)')).toBe('webp');
    expect(normalizeTargetExtension('MP4')).toBe('mp4');
    expect(normalizeTargetExtension('')).toBe('bin');
  });

  it('renders all tokens with dynamic zero-padding and reference date', () => {
    const refDate = new Date(2026, 11, 12); // 2026-12-12
    const name = resolveBatchOutputFilename(
      makeItem(),
      0,
      {
        ...DEFAULT_BATCH_RENAME_RULE,
        pattern: '{index}_{name}_{width}x{height}_{quality}_{date}',
        startIndex: 1,
      },
      120,
      refDate
    );
    expect(name).toBe('001_Hero Shot Final_1920x1080_q82_2026-12-12.webp');
  });

  it('applies prefix, suffix, find/replace, and case modes cleanly', () => {
    const kebab = resolveBatchOutputFilename(
      makeItem({ name: 'ProductHero_v2.png', targetFormat: 'AVIF' }),
      2,
      {
        pattern: '{name}-{index}',
        prefix: 'web-',
        suffix: '-opt',
        findText: '_v2',
        replaceText: '_final',
        caseMode: 'kebab',
        startIndex: 10,
      },
      15
    );
    expect(kebab).toBe('web-product-hero-final-12-opt.avif');

    const snake = resolveBatchOutputFilename(
      makeItem({ name: 'Hero Banner 01.jpg', targetFormat: 'PNG' }),
      0,
      {
        ...DEFAULT_BATCH_RENAME_RULE,
        caseMode: 'snake',
      },
      1
    );
    expect(snake).toBe('hero_banner_01.png');
  });

  it('sanitizes path traversal and illegal filename characters', () => {
    const safe = resolveBatchOutputFilename(
      makeItem({ name: '..\\..\\secret/photo:01?.png', targetFormat: 'JPEG' }),
      0,
      {
        ...DEFAULT_BATCH_RENAME_RULE,
        prefix: '../',
        suffix: '*bad*',
      },
      1
    );
    expect(safe).not.toContain('/');
    expect(safe).not.toContain('\\');
    expect(safe).not.toContain(':');
    expect(safe).not.toContain('?');
    expect(safe).not.toContain('*');
    expect(safe.endsWith('.jpg')).toBe(true);
  });
});
