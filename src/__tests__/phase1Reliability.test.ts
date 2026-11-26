import { describe, expect, it } from 'vitest';
import {
  applyCropDragDelta,
  projectScreenDeltaToLocalCrop,
} from '../utils/cropGeometry.ts';
import {
  computeEffectiveDurationSeconds,
  evaluateTargetSizeFeasibility,
} from '../utils/compressionEngine.ts';
import { stripThumbnailsForMirror } from '../utils/projectStorage.ts';
import { PROJECT_SCHEMA_VERSION, ProjectRecord } from '../types/project.ts';
import { DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';
import { ffmpegManager } from '../utils/ffmpegManager.ts';

describe('Phase 1 — Crop Geometry Projection', () => {
  it('projects screen deltas identically at 0 deg without flip or zoom', () => {
    const res = projectScreenDeltaToLocalCrop(100, 50, 400, 200, 1, 0, false);
    expect(res.dx).toBeCloseTo(0.25, 5);
    expect(res.dy).toBeCloseTo(0.25, 5);
  });

  it('compensates accurately for 2x zoom', () => {
    const res = projectScreenDeltaToLocalCrop(100, 50, 400, 200, 2, 0, false);
    expect(res.dx).toBeCloseTo(0.125, 5);
    expect(res.dy).toBeCloseTo(0.125, 5);
  });

  it('inverts 90-degree clockwise rotation (screen right -> local up, screen down -> local right)', () => {
    const moveRight = projectScreenDeltaToLocalCrop(100, 0, 400, 200, 1, 90, false);
    expect(moveRight.dx).toBeCloseTo(0, 5);
    expect(moveRight.dy).toBeCloseTo(-0.5, 5);

    const moveDown = projectScreenDeltaToLocalCrop(0, 100, 400, 200, 1, 90, false);
    expect(moveDown.dx).toBeCloseTo(0.25, 5);
    expect(moveDown.dy).toBeCloseTo(0, 5);
  });

  it('inverts 180-degree rotation and horizontal flip combined', () => {
    const res = projectScreenDeltaToLocalCrop(80, 40, 400, 200, 1, 180, true);
    // 180 reverses both -> (-80, -40); flipH negates x -> (+80, -40)
    expect(res.dx).toBeCloseTo(0.2, 5);
    expect(res.dy).toBeCloseTo(-0.2, 5);
  });

  it('clamps crop resize and move cleanly within [0..1]', () => {
    const moved = applyCropDragDelta({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, 'move', 0.9, -0.9);
    expect(moved.x).toBeCloseTo(0.6, 4);
    expect(moved.y).toBeCloseTo(0, 4);

    const resized = applyCropDragDelta({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, 'nw', 0.9, 0.9, 0.1);
    expect(resized.w).toBeCloseTo(0.1, 4);
    expect(resized.h).toBeCloseTo(0.1, 4);
  });
});

describe('Phase 1 — Trim & Speed-Aware Target Size Feasibility', () => {
  it('computes effective duration with trim markers and playback speed', () => {
    expect(computeEffectiveDurationSeconds(120, { trimStart: 10, trimEnd: 40, playbackSpeed: 2 })).toBeCloseTo(
      15,
      3
    );
  });

  it('marks trimmed long video feasible when active clip fits bitrate budget', () => {
    // Full 600s video at 5MB is infeasible (~-60 kbps video), but trimmed to 15s is ~2600 kbps (feasible!)
    const fullCheck = evaluateTargetSizeFeasibility('video', 5, 600, 100 * 1024 * 1024);
    expect(fullCheck.feasible).toBe(false);

    const trimmedCheck = evaluateTargetSizeFeasibility('video', 5, 600, 100 * 1024 * 1024, {
      trimStart: 10,
      trimEnd: 25,
      playbackSpeed: 1,
    });
    expect(trimmedCheck.feasible).toBe(true);
    expect(trimmedCheck.estimatedVideoKbps).toBeGreaterThan(2000);
  });
});

describe('Phase 1 — Project Storage Mirror Hygiene & Live Engine Logs', () => {
  it('strips base64 thumbnails from localStorage mirror records', () => {
    const project: ProjectRecord = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      id: 'proj-test',
      name: 'Demo',
      type: 'image',
      pinned: false,
      createdAt: 1,
      updatedAt: 2,
      lastOpenedAt: 3,
      thumbnailDataUrl: 'data:image/jpeg;base64,AAAA',
      assets: [
        {
          id: 'a1',
          name: 'photo.png',
          mimeType: 'image/png',
          sizeBytes: 100,
          sizeFormatted: '100 B',
          typeCategory: 'image',
          formatBadge: 'PNG',
          targetFormat: 'WEBP',
          presetSettings: { ...DEFAULT_PRESET_SETTINGS },
          hasCachedBlob: true,
          thumbnailDataUrl: 'data:image/jpeg;base64,BBBB',
        },
      ],
      exportSettings: { filenameTemplate: '{name}', batchZipPreferred: false },
      snapshots: [],
    };

    const stripped = stripThumbnailsForMirror(project);
    expect(stripped.thumbnailDataUrl).toBeUndefined();
    expect(stripped.assets[0].thumbnailDataUrl).toBeUndefined();
    expect(stripped.name).toBe('Demo');
    expect(stripped.assets[0].name).toBe('photo.png');
  });

  it('streams and clears structured engine logs via FFmpegManager', () => {
    ffmpegManager.clearLogs();
    let seenCount = 0;
    const unsub = ffmpegManager.subscribeLogs((entries) => {
      seenCount = entries.length;
    });
    ffmpegManager.pushEngineLog('webcodecs', 'info', 'Hardware H.264 encoder ready');
    ffmpegManager.pushEngineLog('codec', 'warn', 'Falling back to WASM AVIF');
    expect(seenCount).toBe(2);
    expect(ffmpegManager.getLogEntries()[0].source).toBe('webcodecs');
    ffmpegManager.clearLogs();
    expect(ffmpegManager.getLogEntries().length).toBe(0);
    unsub();
  });
});
