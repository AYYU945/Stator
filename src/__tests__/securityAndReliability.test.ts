import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  isSafeLocalImageDataUrl,
  sanitizeFfmpegColor,
  sanitizeFfmpegExtension,
  sanitizeSvgMarkup,
} from '../utils/mediaSecurity.ts';
import { optimizeSvgMarkup, svgToReactJsx } from '../utils/svgToolsEngine.ts';
import { buildFFmpegTranscodeArgs } from '../utils/ffmpegArgs.ts';
import { migrateProjectRecord } from '../utils/projectStorage.ts';
import {
  clearAllHistoryRecords,
  loadHistoryRecords,
  saveHistoryRecord,
} from '../utils/historyStorage.ts';
import { isQuotaExceededError } from '../utils/storageQuota.ts';
import { DEFAULT_PRESET_SETTINGS } from '../types/queue.ts';

describe('Adversarial SVG sanitization & mediaSecurity', () => {
  it('strips script tags with whitespace in closing tags and nested script tags', () => {
    const payload =
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script   ><scr<script>ipt>alert(2)</scr</script>ipt><rect width="10" height="10"/></svg>';
    const clean = sanitizeSvgMarkup(payload);
    expect(clean.toLowerCase()).not.toContain('<script');
    expect(clean.toLowerCase()).not.toContain('alert(');
    expect(clean).toContain('<rect');
  });

  it('strips foreignObject, unquoted event handlers, and unquoted javascript: hrefs', () => {
    const payload =
      '<svg onload=alert(1)><foreignObject><body onerror=alert(2)>hi</body></foreignObject><a href=javascript:alert(3)><path d="M0 0h10v10H0z"/></a></svg>';
    const clean = sanitizeSvgMarkup(payload);
    expect(clean.toLowerCase()).not.toContain('onload');
    expect(clean.toLowerCase()).not.toContain('onerror');
    expect(clean.toLowerCase()).not.toContain('foreignobject');
    expect(clean.toLowerCase()).not.toContain('javascript:');
    expect(clean).toContain('<path');
  });

  it('strips SMIL animate/set targeting href or event handlers and blocks <use href="data:...">', () => {
    const payload =
      '<svg xmlns="http://www.w3.org/2000/svg"><a xlink:href="#safe"><animate attributeName="href" to="javascript:alert(1)"/><set attributeName="onmouseover" to="alert(2)"/></a><use href="data:image/svg+xml;base64,PHN2Zz4=" /><use href="#icon-1" /></svg>';
    const clean = sanitizeSvgMarkup(payload);
    expect(clean.toLowerCase()).not.toContain('<animate');
    expect(clean.toLowerCase()).not.toContain('<set');
    expect(clean.toLowerCase()).not.toContain('data:image/svg+xml');
    expect(clean).toContain('#icon-1');
  });

  it('strips CSS @import, expression(), and external url() while keeping local url(#grad)', () => {
    const payload =
      '<svg><style>@import url("https://evil.test/x.css"); .a { fill: url(#grad1); background: url(https://evil.test/bg.png); }</style><rect class="a"/></svg>';
    const clean = sanitizeSvgMarkup(payload);
    expect(clean.toLowerCase()).not.toContain('@import');
    expect(clean.toLowerCase()).not.toContain('https://evil.test');
    expect(clean).toContain('url(#grad1)');
  });

  it('sanitizes SVGs inside optimizeSvgMarkup and svgToReactJsx', () => {
    const malicious =
      '<svg viewBox="0 0 24 24"><script>alert(1)</script ><a href="&#x6a;avascript:alert(2)"><circle cx="12" cy="12" r="8" onclick=alert(3) /></a></svg>';
    const opt = optimizeSvgMarkup(malicious);
    expect(opt.optimizedSvg.toLowerCase()).not.toContain('script');
    expect(opt.optimizedSvg.toLowerCase()).not.toContain('javascript');
    expect(opt.optimizedSvg.toLowerCase()).not.toContain('onclick');
    expect(opt.optimizedSvg).toContain('<circle');

    const jsx = svgToReactJsx(malicious, 'SafeIcon');
    expect(jsx.toLowerCase()).not.toContain('script');
    expect(jsx.toLowerCase()).not.toContain('onclick');
    expect(jsx).toContain('export const SafeIcon');
  });

  it('rejects entity-obfuscated active SVG data URLs in isSafeLocalImageDataUrl', () => {
    const evilSvg = '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)"/></svg>';
    const encoded = `data:image/svg+xml;base64,${Buffer.from(evilSvg, 'utf8').toString('base64')}`;
    expect(isSafeLocalImageDataUrl(encoded)).toBe(false);
  });
});

describe('FFmpeg filter & extension hardening', () => {
  it('validates colors strictly and blocks filter-graph injection in rotateFillColor and borderColor', () => {
    expect(sanitizeFfmpegColor('#abc')).toBe('0xAABBCC');
    expect(sanitizeFfmpegColor('#1f2e3d')).toBe('0x1F2E3D');
    expect(sanitizeFfmpegColor('transparent')).toBe('black@0');
    expect(sanitizeFfmpegColor('black,drawtext=text=pwned', 'black@0')).toBe('black@0');
    expect(sanitizeFfmpegColor('#FFFFFF:extra=1', '0xFFFFFF')).toBe('0xFFFFFF');

    const built = buildFFmpegTranscodeArgs({
      inputName: 'in.mp4',
      outputName: 'out.mp4',
      inputExt: 'mp4',
      targetFormat: 'MP4',
      threads: 2,
      preset: {
        ...DEFAULT_PRESET_SETTINGS,
        customAngle: 12,
        rotateFillColor: 'black,scale=1:1',
        effects: {
          ...DEFAULT_PRESET_SETTINGS.effects!,
          borderWidthPx: 10,
          borderColor: '#FFFFFF,negate',
        },
      },
    });
    const vfIdx = built.transcodeArgs.indexOf('-vf');
    expect(vfIdx).toBeGreaterThan(-1);
    const vf = built.transcodeArgs[vfIdx + 1];
    expect(vf).toContain('fillcolor=black@0');
    expect(vf).toContain(':0xFFFFFF');
    expect(vf).not.toContain('scale=1:1');
    expect(vf).not.toContain('negate');
  });

  it('sanitizes FFmpeg VFS extensions safely', () => {
    expect(sanitizeFfmpegExtension('mp4')).toBe('mp4');
    expect(sanitizeFfmpegExtension('..mp4;rm -rf /')).toBe('mp4rmrf');
    expect(sanitizeFfmpegExtension('   ', 'bin')).toBe('bin');
  });

  it('sanitizes untrusted presetSettings during project migration', () => {
    const migrated = migrateProjectRecord({
      id: 'proj-test-1',
      name: 'Imported Project',
      type: 'video',
      assets: [
        {
          id: 'asset-1',
          name: 'clip.mp4',
          typeCategory: 'video',
          targetFormat: 'MP4',
          presetSettings: {
            imageQuality: 999,
            rotateFillColor: 'red,drawtext=evil',
            effects: {
              borderWidthPx: 20,
              borderColor: 'javascript:evil',
            },
            watermark: {
              enabled: true,
              text: 'Brand',
              position: 'center',
              opacity: 5,
              logoDataUrl: 'https://evil.example/logo.png',
            },
          },
        },
      ],
    });

    expect(migrated).not.toBeNull();
    const ps = migrated!.assets[0].presetSettings;
    expect(ps.imageQuality).toBe(100);
    expect(ps.rotateFillColor).toBe('transparent');
    expect(ps.effects?.borderColor).toBe('#FFFFFF');
    expect(ps.watermark?.opacity).toBe(1);
    expect(ps.watermark?.logoDataUrl).toBeUndefined();
  });
});

describe('History storage concurrency & URL lifecycle', () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('window', { localStorage: mockLocalStorage });
    vi.stubGlobal('localStorage', mockLocalStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('serializes concurrent saveHistoryRecord calls without losing records or allocating Blob URLs', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    await clearAllHistoryRecords();

    const writes = Array.from({ length: 12 }, (_, idx) =>
      saveHistoryRecord({
        id: `hist-concurrent-${idx}`,
        originalName: `photo_${idx}.png`,
        convertedName: `photo_${idx}.webp`,
        originalSizeFormatted: '1.2 MB',
        outputSizeFormatted: '320 KB',
        savingsPercent: 73,
        typeCategory: 'image',
        timestamp: 1_700_000_000_000 + idx * 10,
      })
    );

    await Promise.all(writes);
    expect(createUrlSpy).not.toHaveBeenCalled();

    const loaded = await loadHistoryRecords();
    expect(loaded).toHaveLength(12);
    expect(new Set(loaded.map((r) => r.id)).size).toBe(12);
    createUrlSpy.mockRestore();
  });

  it('detects QuotaExceededError variants cleanly', () => {
    expect(isQuotaExceededError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaExceededError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true);
    expect(isQuotaExceededError({ code: 22 })).toBe(true);
    expect(isQuotaExceededError(new Error('Network error'))).toBe(false);
  });
});
