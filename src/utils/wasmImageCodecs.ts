/**
 * Self-hosted lazy-loaded WASM image codecs for Stator:
 * - AVIF encoding via @jsquash/avif (/wasm/codecs/avif_enc.wasm)
 * - PNG optimization via @jsquash/oxipng (/wasm/codecs/squoosh_oxipng_bg.wasm)
 * - HEIC/HEIF decoding via libheif-js (/wasm/codecs/libheif.wasm)
 *
 * Every binary is fetched strictly from same-origin /wasm/codecs/ on first use
 * and cached via Workbox CacheFirst runtime caching + Cache Storage fallback.
 */

import { resolvePublicAsset } from '../lib/links.ts';

export interface WasmCodecAssetInfo {
  id: 'avif' | 'oxipng' | 'heif';
  label: string;
  role: string;
  path: string;
}

const AVIF_WASM_PATH = resolvePublicAsset('wasm/codecs/avif_enc.wasm');
const OXIPNG_WASM_PATH = resolvePublicAsset('wasm/codecs/squoosh_oxipng_bg.wasm');
const HEIF_WASM_PATH = resolvePublicAsset('wasm/codecs/libheif.wasm');

export const WASM_CODEC_ASSETS: WasmCodecAssetInfo[] = [
  {
    id: 'avif',
    label: 'AVIF Encoder (libaom)',
    role: 'Universal AVIF export fallback',
    path: AVIF_WASM_PATH,
  },
  {
    id: 'oxipng',
    label: 'OxiPNG Optimizer',
    role: 'Lossless PNG recompression',
    path: OXIPNG_WASM_PATH,
  },
  {
    id: 'heif',
    label: 'HEIC / HEIF Decoder (libheif)',
    role: 'Apple HEIC/HEIF decode',
    path: HEIF_WASM_PATH,
  },
];

export interface WasmCodecCacheStatus extends WasmCodecAssetInfo {
  cached: boolean;
  loadedInSession: boolean;
  sizeBytes?: number;
}

const CODEC_CACHE_NAME = 'stator-wasm-codecs-v1';

let avifModulePromise: Promise<any> | null = null;
let oxipngReadyPromise: Promise<{
  optimise: (
    data: Uint8Array,
    level: number,
    interlace: boolean,
    optimizeAlpha: boolean
  ) => Uint8Array;
}> | null = null;
let heifModulePromise: Promise<any> | null = null;

export function isHeicFile(file: File | Blob, fileName?: string): boolean {
  const mime = (file.type || '').toLowerCase();
  if (
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    mime === 'image/heic-sequence' ||
    mime === 'image/heif-sequence'
  ) {
    return true;
  }
  const name = fileName || ('name' in file && typeof file.name === 'string' ? file.name : '');
  return /\.(heic|heif)$/i.test(name);
}

export function hasValidWasmMagicBytes(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < 8) return false;
  const header = new Uint8Array(buffer, 0, 4);
  return header[0] === 0x00 && header[1] === 0x61 && header[2] === 0x73 && header[3] === 0x6d;
}

function formatCodecOfflineError(url: string, detail?: string): Error {
  const asset = WASM_CODEC_ASSETS.find((a) => a.path === url);
  const label = asset ? asset.label : url;
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (isOffline) {
    return new Error(
      `Offline: ${label} has not been cached yet. Reconnect once to download it for offline use.`
    );
  }
  return new Error(
    `Unable to load ${label} (${detail || 'network error'}). If you are offline, reconnect once to cache it locally.`
  );
}

/**
 * Fetches a self-hosted WASM binary with explicit magic-byte verification and Cache Storage
 * write-through so lazy codecs remain available offline after first use without caching HTML fallbacks.
 */
async function fetchSelfHostedWasmBytes(url: string): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  if (typeof caches !== 'undefined') {
    try {
      cache = await caches.open(CODEC_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        const cachedBytes = await cached.arrayBuffer();
        if (hasValidWasmMagicBytes(cachedBytes)) {
          return cachedBytes;
        }
        // Evict corrupted or HTML fallback entry if present
        await cache.delete(url).catch(() => {});
      }
    } catch {
      cache = null;
    }
  }

  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin' });
  } catch (err: any) {
    throw formatCodecOfflineError(url, err?.message);
  }

  if (!response.ok) {
    throw formatCodecOfflineError(url, `HTTP ${response.status}`);
  }

  const cloneForCache = response.clone();
  const bytes = await response.arrayBuffer();
  if (!hasValidWasmMagicBytes(bytes)) {
    throw formatCodecOfflineError(url, 'invalid WebAssembly payload');
  }

  if (cache) {
    void cache.put(url, cloneForCache).catch(() => {});
  }
  return bytes;
}

async function getAvifModule(): Promise<any> {
  if (!avifModulePromise) {
    avifModulePromise = (async () => {
      const [wasmBytes, factoryMod] = await Promise.all([
        fetchSelfHostedWasmBytes(AVIF_WASM_PATH),
        import('@jsquash/avif/codec/enc/avif_enc.js'),
      ]);
      const wasmModule = await WebAssembly.compile(wasmBytes);
      const factory = (factoryMod as any).default || factoryMod;
      return await factory({
        noInitialRun: true,
        instantiateWasm(
          imports: WebAssembly.Imports,
          successCallback: (instance: WebAssembly.Instance) => void
        ) {
          WebAssembly.instantiate(wasmModule, imports).then((instance) => {
            successCallback(instance);
          });
          return {};
        },
      });
    })().catch((err) => {
      avifModulePromise = null;
      throw err;
    });
  }
  return avifModulePromise;
}

/**
 * Encodes an ImageData frame to AVIF using self-hosted libaom WASM (@jsquash/avif).
 */
export async function encodeAvifWasm(
  imageData: ImageData,
  qualityPercent: number
): Promise<Blob> {
  const mod = await getAvifModule();
  const q = Math.max(1, Math.min(100, Math.round(qualityPercent)));
  const options = {
    quality: q,
    qualityAlpha: -1,
    denoiseLevel: 0,
    tileColsLog2: 0,
    tileRowsLog2: 0,
    speed: 6,
    subsample: 1,
    chromaDeltaQ: false,
    sharpness: 0,
    tune: 0,
    enableSharpYUV: false,
    bitDepth: 8,
    lossless: q === 100,
  };
  if (options.lossless) {
    options.subsample = 3;
  }

  const rgba = new Uint8Array(
    imageData.data.buffer,
    imageData.data.byteOffset,
    imageData.data.byteLength
  );
  const encoded: Uint8Array | null = mod.encode(rgba, imageData.width, imageData.height, options);
  if (!encoded || encoded.byteLength === 0) {
    throw new Error('WASM AVIF encoder returned empty output.');
  }
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return new Blob([copy], { type: 'image/avif' });
}

async function getOxipngModule() {
  if (!oxipngReadyPromise) {
    oxipngReadyPromise = (async () => {
      const [wasmBytes, oxiMod] = await Promise.all([
        fetchSelfHostedWasmBytes(OXIPNG_WASM_PATH),
        import('@jsquash/oxipng/codec/pkg/squoosh_oxipng.js'),
      ]);
      const initFn = (oxiMod as any).default;
      await initFn(wasmBytes);
      return {
        optimise: (oxiMod as any).optimise as (
          data: Uint8Array,
          level: number,
          interlace: boolean,
          optimizeAlpha: boolean
        ) => Uint8Array,
      };
    })().catch((err) => {
      oxipngReadyPromise = null;
      throw err;
    });
  }
  return oxipngReadyPromise;
}

/**
 * Optional perceptual channel quantization for PNG when the user lowers the quality slider
 * below 100%, creating dramatic entropy reduction for OxiPNG without breaking transparency.
 */
export function quantizeRgbaForPngQuality(
  data: Uint8ClampedArray,
  qualityPercent: number
): void {
  const q = Math.max(10, Math.min(100, Math.round(qualityPercent)));
  if (q >= 95) return;

  // Map quality 10..94 -> 6..48 quantization levels per channel
  const levels = Math.max(6, Math.min(64, Math.round(6 + ((q - 10) / 84) * 58)));
  const step = 255 / (levels - 1);

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      continue;
    }
    data[i] = Math.round(Math.round(data[i] / step) * step);
    data[i + 1] = Math.round(Math.round(data[i + 1] / step) * step);
    data[i + 2] = Math.round(Math.round(data[i + 2] / step) * step);
  }
}

/**
 * Runs lossless OxiPNG WASM recompression over PNG bytes.
 * Always returns the smaller buffer so output size never increases.
 */
export async function optimizePngWasm(
  pngBytes: Uint8Array,
  qualityPercent = 90
): Promise<Uint8Array> {
  const { optimise } = await getOxipngModule();
  const level = qualityPercent <= 75 ? 3 : 2;
  const optimized = optimise(pngBytes, level, false, true);
  if (optimized && optimized.byteLength > 0 && optimized.byteLength < pngBytes.byteLength) {
    const copy = new Uint8Array(optimized.byteLength);
    copy.set(optimized);
    return copy;
  }
  return pngBytes;
}

async function getHeifModule(): Promise<any> {
  if (!heifModulePromise) {
    heifModulePromise = (async () => {
      const [wasmBytes, libheifMod] = await Promise.all([
        fetchSelfHostedWasmBytes(HEIF_WASM_PATH),
        import('libheif-js/libheif-wasm/libheif.js'),
      ]);
      const factory = (libheifMod as any).default || libheifMod;
      const instance = factory({ wasmBinary: new Uint8Array(wasmBytes) });
      return instance && typeof instance.then === 'function' ? await instance : instance;
    })().catch((err) => {
      heifModulePromise = null;
      throw err;
    });
  }
  return heifModulePromise;
}

/**
 * Decodes an Apple HEIC/HEIF file into RGBA ImageData using self-hosted libheif WASM.
 */
export async function decodeHeicToImageData(file: File | Blob): Promise<ImageData> {
  const libheif = await getHeifModule();
  const buffer = new Uint8Array(await file.arrayBuffer());
  const decoder = new libheif.HeifDecoder();
  const images = decoder.decode(buffer);
  if (!images || images.length === 0) {
    throw new Error('Could not decode HEIC/HEIF image container.');
  }
  const primary = images.find((img: any) => img.is_primary?.()) || images[0];
  const width: number = primary.get_width();
  const height: number = primary.get_height();
  if (!width || !height) {
    images.forEach((img: any) => img.free?.());
    throw new Error('HEIC image reported invalid dimensions.');
  }

  try {
    const imageData = new ImageData(width, height);
    await new Promise<void>((resolve, reject) => {
      primary.display(imageData, (displayData: ImageData | null) => {
        if (!displayData) {
          reject(new Error('libheif failed to render HEIC pixels to RGBA.'));
          return;
        }
        resolve();
      });
    });
    return imageData;
  } finally {
    images.forEach((img: any) => img.free?.());
  }
}

/**
 * Decodes a HEIC/HEIF file into an ImageBitmap (works in both Workers and Main Thread).
 */
export async function decodeHeicToBitmap(file: File | Blob): Promise<ImageBitmap> {
  const imageData = await decodeHeicToImageData(file);
  return await createImageBitmap(imageData);
}

/**
 * Inspects Cache Storage to report which lazy WASM codecs are cached for offline use.
 */
export async function getWasmCodecCacheStatus(): Promise<WasmCodecCacheStatus[]> {
  const sessionLoaded: Record<WasmCodecAssetInfo['id'], boolean> = {
    avif: avifModulePromise !== null,
    oxipng: oxipngReadyPromise !== null,
    heif: heifModulePromise !== null,
  };

  if (typeof caches === 'undefined') {
    return WASM_CODEC_ASSETS.map((asset) => ({
      ...asset,
      cached: false,
      loadedInSession: sessionLoaded[asset.id],
    }));
  }

  return Promise.all(
    WASM_CODEC_ASSETS.map(async (asset) => {
      try {
        const match = await caches.match(asset.path);
        if (match && match.ok) {
          const contentLen = match.headers.get('content-length');
          const sizeBytes = contentLen ? parseInt(contentLen, 10) : undefined;
          return {
            ...asset,
            cached: true,
            loadedInSession: sessionLoaded[asset.id],
            sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : undefined,
          };
        }
      } catch {
        // Ignore cache query errors
      }
      return {
        ...asset,
        cached: false,
        loadedInSession: sessionLoaded[asset.id],
      };
    })
  );
}
