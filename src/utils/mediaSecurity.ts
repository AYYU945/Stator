/**
 * Local media sanitization & URL-scheme validation helpers.
 * Ensures untrusted SVGs and imported project JSON payloads cannot execute scripts
 * or trigger external network requests during Canvas rasterization, PDF export, or watermarking.
 */

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/=\r\n]+$/i;

const MAX_LOCAL_DATA_URL_LENGTH = 5 * 1024 * 1024; // 5 MB base64 ceiling

/**
 * Strips active scripts, event handlers, embedded HTML/objects, and external URL references
 * from untrusted SVG markup while preserving static vector geometry for local rasterization.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';

  const clean = rawSvg
    // Strip dangerous container elements and their contents
    .replace(/<(script|foreignObject|iframe|object|embed|applet|meta|link)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    // Strip self-closing dangerous elements
    .replace(/<(script|foreignObject|iframe|object|embed|applet|meta|link)\b[^>]*\/?>/gi, '')
    // Strip inline event handler attributes (onload, onerror, onclick, etc.)
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Strip javascript:, vbscript:, data:text/html, and external http(s):// / // URIs in href/xlink:href/src
    .replace(
      /\s+(?:xlink:)?(?:href|src)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html|https?:|\/\/)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html|https?:|\/\/)[^']*')/gi,
      ''
    )
    // Strip CSS @import or external url(...) inside <style> blocks or style attributes
    .replace(/@import\s+[^;]+;?/gi, '')
    .replace(/url\(\s*(['"]?)\s*(?:https?:|\/\/|javascript:|data:text\/html)[^)]*\1\s*\)/gi, 'none');

  return clean.trim();
}

function decodeBase64ToUtf8(b64: string): string {
  try {
    if (typeof atob === 'function') {
      const bin = atob(b64.replace(/\s+/g, ''));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return Buffer.from(b64, 'base64').toString('utf8');
  } catch {
    return '';
  }
}

/**
 * Encodes UTF-8 SVG text into a safe base64 data URL after stripping active/external content.
 */
export function svgMarkupToSafeDataUrl(rawSvg: string): string {
  const sanitized = sanitizeSvgMarkup(rawSvg);
  if (!sanitized) return '';
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(sanitized);
    let bin = '';
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return `data:image/svg+xml;base64,${btoa(bin)}`;
  }
  return `data:image/svg+xml;base64,${Buffer.from(sanitized, 'utf8').toString('base64')}`;
}

/**
 * Strictly validates that a stored or imported thumbnail/watermark URL is a local base64 image data URL
 * (never http(s)://, javascript:, file:, or unsanitized active SVG).
 */
export function isSafeLocalImageDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_LOCAL_DATA_URL_LENGTH) return false;
  if (!SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return false;

  if (/^data:image\/svg\+xml;base64,/i.test(trimmed)) {
    const b64 = trimmed.slice(trimmed.indexOf(',') + 1);
    const decoded = decodeBase64ToUtf8(b64);
    if (!decoded) return false;
    const withoutXmlns = decoded
      .replace(/\s+xmlns(?::[a-z0-9_-]+)?\s*=\s*(?:"https?:\/\/www\.w3\.org\/[^"]*"|'https?:\/\/www\.w3\.org\/[^']*')/gi, '');
    if (
      /<(script|foreignObject|iframe|object|embed|applet|meta|link)\b/i.test(withoutXmlns) ||
      /\son[a-z]+\s*=/i.test(withoutXmlns) ||
      /(?:javascript:|vbscript:|data:text\/html|https?:\/\/|\/\/[a-z0-9])/i.test(withoutXmlns)
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Sanitizes an imported/stored local image data URL, stripping active content from SVG data URLs
 * or returning undefined if the scheme is disallowed.
 */
export function sanitizeLocalImageDataUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_LOCAL_DATA_URL_LENGTH) return undefined;

  if (/^data:image\/svg\+xml;base64,/i.test(trimmed)) {
    const b64 = trimmed.slice(trimmed.indexOf(',') + 1);
    const decoded = decodeBase64ToUtf8(b64);
    if (!decoded) return undefined;
    const safeUrl = svgMarkupToSafeDataUrl(decoded);
    return isSafeLocalImageDataUrl(safeUrl) ? safeUrl : undefined;
  }

  return isSafeLocalImageDataUrl(trimmed) ? trimmed : undefined;
}
