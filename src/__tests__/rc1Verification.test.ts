import { describe, it, expect } from 'vitest';
import {
  sanitizeSvgMarkup,
  svgMarkupToSafeDataUrl,
  isSafeLocalImageDataUrl,
  sanitizeLocalImageDataUrl,
} from '../utils/mediaSecurity.ts';
import { sanitizeArchiveRelativePath } from '../utils/folderDrop.ts';
import { sanitizeStatorSettings } from '../lib/settingsStore.ts';
import { buildFFmpegTranscodeArgs } from '../utils/ffmpegArgs.ts';
import { migrateProjectRecord, parseProjectBundleJson } from '../utils/projectStorage.ts';
import { hasValidWasmMagicBytes } from '../utils/wasmImageCodecs.ts';
import {
  requiresAacAudioForContainer,
  buildWebCodecsAudioOptions,
} from '../utils/webCodecsEngine.ts';
import { DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';

describe('Stator 1.0 RC1 Security, Persistence & Codec Regression Suite', () => {
  describe('SVG & local data-URL sanitization', () => {
    it('strips scripts, event handlers, foreignObject, and external href/CSS fetches from untrusted SVG', () => {
      const maliciousSvg = `
        <svg xmlns="http://www.w3.org/2000/svg" onload="window.__xss=true" width="100" height="100">
          <script>window.__xss=1;</script>
          <foreignObject><body onload="alert(1)"></body></foreignObject>
          <style>@import url("https://evil.example/a.css"); rect { fill: url(https://evil.example/img.png); }</style>
          <image href="https://evil.example/leak.png" xlink:href="javascript:alert(2)" />
          <rect width="100" height="100" fill="#111111" onclick="evil()" />
        </svg>
      `;

      const cleaned = sanitizeSvgMarkup(maliciousSvg);
      expect(cleaned).not.toMatch(/<script/i);
      expect(cleaned).not.toMatch(/<foreignObject/i);
      expect(cleaned).not.toMatch(/\bonload\s*=/i);
      expect(cleaned).not.toMatch(/\bonclick\s*=/i);
      expect(cleaned).not.toMatch(/evil\.example/i);
      expect(cleaned).not.toMatch(/javascript:/i);
      expect(cleaned).toContain('<rect width="100" height="100" fill="#111111"');

      const safeUrl = svgMarkupToSafeDataUrl(maliciousSvg);
      expect(safeUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
      expect(isSafeLocalImageDataUrl(safeUrl)).toBe(true);
    });

    it('rejects external URLs, javascript: URIs, and unsanitized SVG payloads while accepting safe raster data URLs', () => {
      const validPng =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
      expect(isSafeLocalImageDataUrl(validPng)).toBe(true);
      expect(sanitizeLocalImageDataUrl(validPng)).toBe(validPng);

      expect(isSafeLocalImageDataUrl('https://attacker.example/beacon.png')).toBe(false);
      expect(sanitizeLocalImageDataUrl('https://attacker.example/beacon.png')).toBeUndefined();

      expect(isSafeLocalImageDataUrl('javascript:alert(1)')).toBe(false);
      expect(sanitizeLocalImageDataUrl('javascript:alert(1)')).toBeUndefined();

      const rawEvilSvgB64 = `data:image/svg+xml;base64,${Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>x()</script><rect width="10" height="10"/></svg>',
        'utf8'
      ).toString('base64')}`;

      expect(isSafeLocalImageDataUrl(rawEvilSvgB64)).toBe(false);
      const reSanitized = sanitizeLocalImageDataUrl(rawEvilSvgB64);
      expect(reSanitized).toBeDefined();
      expect(isSafeLocalImageDataUrl(reSanitized)).toBe(true);
    });
  });

  describe('Project bundle migration hardening', () => {
    it('strips external thumbnailDataUrl and watermark logoDataUrl on untrusted JSON project import', () => {
      const untrustedBundle = JSON.stringify({
        schemaVersion: 3,
        project: {
          id: 'proj-sec-1',
          name: 'Untrusted Import',
          type: 'image',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          thumbnailDataUrl: 'https://tracker.example/cover.png',
          assets: [
            {
              id: 'a1',
              name: 'photo.png',
              mimeType: 'image/png',
              sizeBytes: 1024,
              sizeFormatted: '1 KB',
              typeCategory: 'image',
              formatBadge: 'PNG',
              targetFormat: 'WEBP',
              hasCachedBlob: false,
              thumbnailDataUrl: 'https://tracker.example/pixel.gif',
              presetSettings: {
                ...DEFAULT_PRESET_SETTINGS,
                watermark: {
                  ...DEFAULT_PRESET_SETTINGS.watermark,
                  enabled: true,
                  mode: 'logo',
                  logoDataUrl: 'https://tracker.example/logo.png',
                },
              },
            },
          ],
        },
      });

      const migrated = parseProjectBundleJson(untrustedBundle);
      expect(migrated).not.toBeNull();
      expect(migrated?.thumbnailDataUrl).toBeUndefined();
      expect(migrated?.assets[0].thumbnailDataUrl).toBeUndefined();
      expect(migrated?.assets[0].presetSettings?.watermark?.logoDataUrl).toBeUndefined();

      // Also verify direct migrateProjectRecord keeps valid local data URLs intact
      const safePng =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';
      const safeProject = migrateProjectRecord({
        id: 'proj-sec-2',
        name: 'Safe Project',
        type: 'image',
        thumbnailDataUrl: safePng,
        assets: [
          {
            id: 'a2',
            name: 'safe.png',
            mimeType: 'image/png',
            sizeBytes: 128,
            sizeFormatted: '128 B',
            typeCategory: 'image',
            formatBadge: 'PNG',
            targetFormat: 'WEBP',
            hasCachedBlob: false,
            thumbnailDataUrl: safePng,
            presetSettings: {
              ...DEFAULT_PRESET_SETTINGS,
              watermark: {
                ...DEFAULT_PRESET_SETTINGS.watermark,
                enabled: true,
                mode: 'logo',
                logoDataUrl: safePng,
              },
            },
          },
        ],
      });
      expect(safeProject?.thumbnailDataUrl).toBe(safePng);
      expect(safeProject?.assets[0].thumbnailDataUrl).toBe(safePng);
      expect(safeProject?.assets[0].presetSettings?.watermark?.logoDataUrl).toBe(safePng);
    });
  });

  describe('Archive path traversal hardening', () => {
    it('strips Windows drive prefixes, null/control bytes, and ../ segments from ZIP entry paths', () => {
      expect(sanitizeArchiveRelativePath('C:\\Windows\\..\\..\\evil\\photo.png', 'fallback.png')).toBe(
        'Windows/evil/photo.png'
      );
      expect(sanitizeArchiveRelativePath('../../../etc/passwd\x00.png', 'fallback.png')).toBe(
        'etc/passwd.png'
      );
      expect(sanitizeArchiveRelativePath('/album/sub/./image.jpg', 'fallback.jpg')).toBe(
        'album/sub/image.jpg'
      );
      expect(sanitizeArchiveRelativePath('../../', 'safe.png')).toBe('safe.png');
    });
  });

  describe('Settings persistence for preferredVideoEngine', () => {
    it('preserves valid engine selections and falls back to auto on invalid values', () => {
      expect(sanitizeStatorSettings({ preferredVideoEngine: 'ffmpeg' }).preferredVideoEngine).toBe(
        'ffmpeg'
      );
      expect(sanitizeStatorSettings({ preferredVideoEngine: 'webcodecs' }).preferredVideoEngine).toBe(
        'webcodecs'
      );
      expect(sanitizeStatorSettings({ preferredVideoEngine: 'auto' }).preferredVideoEngine).toBe(
        'auto'
      );
      expect(
        sanitizeStatorSettings({ preferredVideoEngine: 'invalid-engine' }).preferredVideoEngine
      ).toBe('auto');
    });
  });

  describe('Audio mastering filter ordering regression', () => {
    it('places loudnorm before silenceremove with -50dB threshold so quiet speech is leveled before silence trimming', () => {
      const built = buildFFmpegTranscodeArgs({
        inputName: 'quiet.wav',
        outputName: 'mastered.mp3',
        inputExt: 'wav',
        targetFormat: 'MP3',
        preset: {
          ...DEFAULT_PRESET_SETTINGS,
          normalizeAudio: true,
          removeSilence: true,
          dynamicCompress: true,
          eqPreset: 'voice',
        },
        threads: 2,
      });

      const afIdx = built.transcodeArgs.indexOf('-af');
      expect(afIdx).toBeGreaterThan(-1);
      const afChain = built.transcodeArgs[afIdx + 1];
      const loudnormPos = afChain.indexOf('loudnorm=');
      const silencePos = afChain.indexOf('silenceremove=');

      expect(loudnormPos).toBeGreaterThan(-1);
      expect(silencePos).toBeGreaterThan(loudnormPos);
      expect(afChain).toContain('-50dB');
    });
  });

  describe('WASM magic byte validation for offline Cache Storage', () => {
    it('accepts valid \\0asm binary headers and rejects HTML/SPA fallback responses', () => {
      const validWasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]).buffer;
      const htmlFallback = new TextEncoder().encode('<!doctype html><html></html>').buffer;
      const tooShort = new Uint8Array([0x00, 0x61]).buffer;

      expect(hasValidWasmMagicBytes(validWasm)).toBe(true);
      expect(hasValidWasmMagicBytes(htmlFallback)).toBe(false);
      expect(hasValidWasmMagicBytes(tooShort)).toBe(false);
    });
  });

  describe('WebCodecs AAC compatibility policy for MP4/MOV', () => {
    it('requires AAC audio for MP4 and MOV containers while allowing Opus in WebM/MKV', () => {
      expect(requiresAacAudioForContainer('MP4')).toBe(true);
      expect(requiresAacAudioForContainer('MOV')).toBe(true);
      expect(requiresAacAudioForContainer('WEBM')).toBe(false);
      expect(requiresAacAudioForContainer('MKV')).toBe(false);
    });

    it('requests codec aac for unmuted MP4/MOV, discards when muted, and leaves WebM unrestricted', () => {
      expect(buildWebCodecsAudioOptions('MP4', DEFAULT_PRESET_SETTINGS, 128_000)).toEqual({
        codec: 'aac',
        bitrate: 128_000,
      });
      expect(buildWebCodecsAudioOptions('MOV', DEFAULT_PRESET_SETTINGS)).toEqual({
        codec: 'aac',
      });
      expect(
        buildWebCodecsAudioOptions('MP4', { ...DEFAULT_PRESET_SETTINGS, videoAudioBitrate: 'mute' })
      ).toEqual({ discard: true });
      expect(buildWebCodecsAudioOptions('WEBM', DEFAULT_PRESET_SETTINGS, 128_000)).toEqual({
        bitrate: 128_000,
      });
    });
  });
});
