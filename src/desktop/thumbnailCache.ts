const MAX_THUMB_W = 72;
const MAX_THUMB_H = 56;
const MAX_CACHE_ENTRIES = 64;

const thumbCache = new Map<string, string>();
const inflight = new Map<string, Promise<string | null>>();

/**
 * Generates and caches a lightweight data-URL thumbnail (max 72x56) for tiny queue rows
 * so full-resolution images are never decoded and scaled directly inside list cells.
 */
export async function getOrCreateRowThumbnail(sourceUrl: string): Promise<string | null> {
  if (!sourceUrl) return null;
  if (sourceUrl.startsWith('data:image/svg+xml')) {
    return sourceUrl;
  }
  const cached = thumbCache.get(sourceUrl);
  if (cached) return cached;

  const existing = inflight.get(sourceUrl);
  if (existing) return existing;

  const promise = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const w = img.naturalWidth || MAX_THUMB_W;
        const h = img.naturalHeight || MAX_THUMB_H;
        const ratio = Math.min(MAX_THUMB_W / w, MAX_THUMB_H / h, 1);
        const tw = Math.max(1, Math.round(w * ratio));
        const th = Math.max(1, Math.round(h * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, tw, th);
        const dataUrl = canvas.toDataURL('image/webp', 0.72);
        if (thumbCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = thumbCache.keys().next().value;
          if (oldestKey) thumbCache.delete(oldestKey);
        }
        thumbCache.set(sourceUrl, dataUrl);
        resolve(dataUrl);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = sourceUrl;
  }).finally(() => {
    inflight.delete(sourceUrl);
  });

  inflight.set(sourceUrl, promise);
  return promise;
}

export function evictRowThumbnail(sourceUrl: string): void {
  thumbCache.delete(sourceUrl);
}
