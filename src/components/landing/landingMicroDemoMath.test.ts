import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMMAND_STRIP_WORKFLOWS,
  SAMPLE_EXIF_ROWS,
  SYNTHETIC_SOURCE_KB,
  computeSplitCompressionMetrics,
  getExifScrubSummary,
} from './landingMicroDemoMath.ts';

test('computeSplitCompressionMetrics produces smaller AVIF output than WebP at same split', () => {
  const avif = computeSplitCompressionMetrics('avif', 58);
  const webp = computeSplitCompressionMetrics('webp', 58);

  assert.equal(avif.sourceKb, SYNTHETIC_SOURCE_KB);
  assert.ok(avif.outputKb < webp.outputKb);
  assert.ok(avif.savedPct > webp.savedPct);
  assert.equal(avif.formatLabel, 'AVIF');
  assert.equal(webp.formatLabel, 'WebP');
});

test('computeSplitCompressionMetrics clamps extremes and lowers output KB as split increases', () => {
  const gentle = computeSplitCompressionMetrics('avif', 0);
  const tight = computeSplitCompressionMetrics('avif', 100);

  assert.ok(tight.outputKb < gentle.outputKb);
  assert.ok(tight.savedPct > gentle.savedPct);
  assert.ok(tight.quality < gentle.quality);
  assert.ok(tight.ssim <= gentle.ssim && tight.ssim > 0.95);
});

test('getExifScrubSummary reports all sample tags before scrub and 0 tags verified after scrub', () => {
  const dirty = getExifScrubSummary(false);
  const clean = getExifScrubSummary(true);

  assert.equal(dirty.remainingTags, SAMPLE_EXIF_ROWS.length);
  assert.ok(dirty.totalBytes > 0);
  assert.equal(clean.remainingTags, 0);
  assert.equal(clean.totalBytes, 0);
  assert.equal(clean.statusLabel, '0 tags verified');
});

test('COMMAND_STRIP_WORKFLOWS covers all four required shortcut keycaps', () => {
  const keycaps = COMMAND_STRIP_WORKFLOWS.map((w) => w.keycap);
  assert.deepEqual(keycaps, ['⌘K', 'Ctrl+V', 'J/K/L', '\\']);
});
