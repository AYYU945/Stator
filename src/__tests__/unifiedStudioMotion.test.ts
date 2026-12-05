import { describe, it, expect } from 'vitest';
import {
  classifySharedAsset,
  findCompatibleSharedAsset,
  navToolToUnifiedMode,
  SharedMediaAsset,
  unifiedModeToDefaultNav,
} from '../lib/sharedMediaContext.tsx';
import { getUnifiedModeDirection, UNIFIED_STUDIO_MODES } from '../components/studio/UnifiedStudioBar.tsx';

function makeAsset(
  id: string,
  name: string,
  mime: string,
  size = 1024
): SharedMediaAsset {
  const file = new File([new Uint8Array(size)], name, { type: mime });
  const meta = classifySharedAsset(file);
  return {
    id,
    file,
    name,
    size,
    category: meta.category,
    mimeType: mime,
    isSvg: meta.isSvg,
    isPdf: meta.isPdf,
    source: 'session',
  };
}

describe('Unified Studio Mode Mapping & Direction', () => {
  it('maps core studio and all 5 specialized labs into unified modes', () => {
    expect(navToolToUnifiedMode('video')).toBe('core');
    expect(navToolToUnifiedMode('images')).toBe('core');
    expect(navToolToUnifiedMode('audio')).toBe('core');
    expect(navToolToUnifiedMode('converter')).toBe('core');
    expect(navToolToUnifiedMode('gif-studio')).toBe('gif-studio');
    expect(navToolToUnifiedMode('design-lab')).toBe('design-lab');
    expect(navToolToUnifiedMode('motion-lab')).toBe('motion-lab');
    expect(navToolToUnifiedMode('audio-lab')).toBe('audio-lab');
    expect(navToolToUnifiedMode('pdf-dev-lab')).toBe('pdf-dev-lab');

    // Non-studio workspace views return null
    expect(navToolToUnifiedMode('home')).toBeNull();
    expect(navToolToUnifiedMode('settings')).toBeNull();
    expect(navToolToUnifiedMode('history')).toBeNull();
  });

  it('round-trips every unified mode cleanly to its default nav route', () => {
    for (const mode of UNIFIED_STUDIO_MODES) {
      const nav = unifiedModeToDefaultNav(mode.id);
      expect(navToolToUnifiedMode(nav)).toBe(mode.id);
    }
  });

  it('computes directional slide vectors accurately between unified modes', () => {
    expect(getUnifiedModeDirection('core', 'design-lab')).toBe(1);
    expect(getUnifiedModeDirection('pdf-dev-lab', 'gif-studio')).toBe(-1);
    expect(getUnifiedModeDirection('motion-lab', 'motion-lab')).toBe(0);
    expect(getUnifiedModeDirection(null, 'core')).toBe(0);
  });
});

describe('Shared Media Tray Asset Classification & Auto-Sync Matching', () => {
  it('classifies raster images, SVGs, PDFs, videos, and audio accurately', () => {
    expect(classifySharedAsset(new File(['x'], 'photo.png', { type: 'image/png' }))).toEqual({
      category: 'image',
      isSvg: false,
      isPdf: false,
    });
    expect(classifySharedAsset(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }))).toEqual({
      category: 'image',
      isSvg: true,
      isPdf: false,
    });
    expect(classifySharedAsset(new File(['%PDF'], 'deck.pdf', { type: 'application/pdf' }))).toEqual({
      category: 'document',
      isSvg: false,
      isPdf: true,
    });
    expect(classifySharedAsset(new File(['v'], 'clip.mp4', { type: 'video/mp4' }))).toEqual({
      category: 'video',
      isSvg: false,
      isPdf: false,
    });
    expect(classifySharedAsset(new File(['a'], 'voice.wav', { type: 'audio/wav' }))).toEqual({
      category: 'audio',
      isSvg: false,
      isPdf: false,
    });
  });

  it('prefers the active asset when compatible and falls back to the latest compatible asset otherwise', () => {
    const png1 = makeAsset('a1', 'hero.png', 'image/png');
    const svg1 = makeAsset('a2', 'icon.svg', 'image/svg+xml');
    const pdf1 = makeAsset('a3', 'spec.pdf', 'application/pdf');
    const png2 = makeAsset('a4', 'cutout.png', 'image/png');
    const assets = [png1, svg1, pdf1, png2];

    // Active asset is png1 -> raster image filter returns active png1
    expect(
      findCompatibleSharedAsset(assets, 'a1', { categories: ['image'], excludeSvg: true })?.id
    ).toBe('a1');

    // Active asset is pdf1 -> raster image filter falls back to latest raster image (png2)
    expect(
      findCompatibleSharedAsset(assets, 'a3', { categories: ['image'], excludeSvg: true })?.id
    ).toBe('a4');

    // svgOnly filter resolves icon.svg even when pdf1 is selected
    expect(findCompatibleSharedAsset(assets, 'a3', { svgOnly: true })?.id).toBe('a2');

    // pdfOnly filter resolves spec.pdf even when png1 is selected
    expect(findCompatibleSharedAsset(assets, 'a1', { pdfOnly: true })?.id).toBe('a3');

    // Video filter returns null when no video is present
    expect(findCompatibleSharedAsset(assets, 'a1', { categories: ['video'] })).toBeNull();
  });
});
