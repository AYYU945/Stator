/**
 * Local media sanitization, FFmpeg argument validation, & URL-scheme validation helpers.
 * Ensures untrusted SVGs, FFmpeg filter inputs, and imported project JSON payloads cannot
 * execute scripts, inject filter expressions, or trigger external network requests.
 */

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,[A-Za-z0-9+/=\r\n]+$/i;

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=\r\n]+$/i;

const MAX_LOCAL_DATA_URL_LENGTH = 5 * 1024 * 1024; // 5 MB base64 ceiling

const BLOCKED_SVG_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'applet',
  'meta',
  'link',
  'base',
  'frame',
  'frameset',
  'handler',
  'listener',
]);

const SMIL_ANIMATION_TAGS = new Set([
  'animate',
  'set',
  'animatemotion',
  'animatetransform',
  'animatecolor',
]);

const URL_ATTR_NAMES = new Set([
  'href',
  'xlink:href',
  'src',
  'action',
  'formaction',
  'poster',
  'data',
]);

function decodeHtmlEntitiesForCheck(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;|&newline;/gi, '');
}

function normalizeUrlSchemeCandidate(raw: string): string {
  // Strip ASCII control chars, whitespace, and decode numeric entities before checking scheme
  return decodeHtmlEntitiesForCheck(raw)
    .replace(/[\u0000-\u0020\u007f]+/g, '')
    .toLowerCase();
}

function isSafeSvgHrefValue(tagName: string, rawValue: string): boolean {
  const normalized = normalizeUrlSchemeCandidate(rawValue);
  if (!normalized) return false;
  // Local fragment references (#clip0, #grad1) are always safe
  if (normalized.startsWith('#')) return true;
  // On <image>, allow safe local raster base64 data URLs only (never SVG/HTML/remote)
  if (tagName === 'image' && SAFE_RASTER_DATA_URL_RE.test(rawValue.trim())) {
    return true;
  }
  // Reject javascript:, vbscript:, data:, http:, https:, //, file:, blob:, etc.
  return false;
}

function sanitizeCssText(css: string): string {
  return css
    .replace(/@import\b[^;{}]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, 'none')
    .replace(/-moz-binding\s*:[^;{}]+;?/gi, '')
    .replace(/behavior\s*:[^;{}]+;?/gi, '')
    .replace(/url\(\s*(['"]?)([^)]*?)\1\s*\)/gi, (_full, _q, target: string) => {
      const candidate = normalizeUrlSchemeCandidate(target);
      return candidate.startsWith('#') ? `url(${target.trim()})` : 'none';
    });
}

function sanitizeSvgWithDomParser(rawSvg: string): string | null {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined') {
    return null;
  }
  try {
    const parser = new DOMParser();
    let doc = parser.parseFromString(rawSvg, 'image/svg+xml');
    let root: Element | null = doc.documentElement;

    // If malformed XML (e.g. `</script >` or unquoted attributes), fall back to inert HTML parser
    if (!root || root.tagName.toLowerCase() === 'parsererror' || doc.querySelector('parsererror')) {
      const htmlDoc = parser.parseFromString(rawSvg, 'text/html');
      const svgEl = htmlDoc.querySelector('svg');
      if (!svgEl) return '';
      doc = htmlDoc;
      root = svgEl;
    }

    const walk = (node: Element): void => {
      const children = Array.from(node.children);
      for (const child of children) {
        const tag = (child.localName || child.tagName || '').toLowerCase();
        if (BLOCKED_SVG_TAGS.has(tag)) {
          child.remove();
          continue;
        }

        if (SMIL_ANIMATION_TAGS.has(tag)) {
          const attrTarget = (child.getAttribute('attributeName') || '').trim().toLowerCase();
          const hasDangerousTarget =
            attrTarget === 'href' ||
            attrTarget === 'xlink:href' ||
            attrTarget === 'src' ||
            attrTarget === 'style' ||
            attrTarget.startsWith('on');
          const valueAttrs = ['to', 'from', 'values', 'by']
            .map((k) => child.getAttribute(k) || '')
            .join(' ');
          const normalizedVals = normalizeUrlSchemeCandidate(valueAttrs);
          const hasDangerousVal =
            normalizedVals.includes('javascript:') ||
            normalizedVals.includes('vbscript:') ||
            normalizedVals.includes('data:') ||
            normalizedVals.includes('http:') ||
            normalizedVals.includes('https:');
          if (hasDangerousTarget || hasDangerousVal) {
            child.remove();
            continue;
          }
        }

        if (tag === 'style') {
          child.textContent = sanitizeCssText(child.textContent || '');
        }

        const attrs = Array.from(child.attributes);
        for (const attr of attrs) {
          const attrName = attr.name.toLowerCase();
          if (attrName.startsWith('on')) {
            child.removeAttribute(attr.name);
            continue;
          }
          if (URL_ATTR_NAMES.has(attrName) || attrName.endsWith(':href')) {
            if (!isSafeSvgHrefValue(tag, attr.value)) {
              child.removeAttribute(attr.name);
            }
            continue;
          }
          if (attrName === 'style') {
            const cleanStyle = sanitizeCssText(attr.value);
            if (cleanStyle.trim()) {
              child.setAttribute(attr.name, cleanStyle);
            } else {
              child.removeAttribute(attr.name);
            }
          }
        }

        walk(child);
      }
    };

    // Sanitize root <svg> attributes as well
    const rootTag = (root.localName || root.tagName || '').toLowerCase();
    if (BLOCKED_SVG_TAGS.has(rootTag)) return '';
    for (const attr of Array.from(root.attributes)) {
      const attrName = attr.name.toLowerCase();
      if (attrName.startsWith('on')) {
        root.removeAttribute(attr.name);
      } else if (URL_ATTR_NAMES.has(attrName) || attrName.endsWith(':href')) {
        if (!isSafeSvgHrefValue(rootTag, attr.value)) {
          root.removeAttribute(attr.name);
        }
      } else if (attrName === 'style') {
        const cleanStyle = sanitizeCssText(attr.value);
        if (cleanStyle.trim()) root.setAttribute(attr.name, cleanStyle);
        else root.removeAttribute(attr.name);
      }
    }

    walk(root);

    if (rootTag === 'svg' && !root.getAttribute('xmlns')) {
      root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }

    return new XMLSerializer().serializeToString(root).trim();
  } catch {
    return null;
  }
}

/**
 * Fixed-point fallback sanitizer for non-DOM environments (Node/Vitest) and defense-in-depth post-pass.
 * Loops until convergence to defeat nested-tag or whitespace-in-closing-tag bypasses.
 */
function sanitizeSvgFallbackLoop(rawSvg: string): string {
  let clean = rawSvg;
  for (let pass = 0; pass < 8; pass++) {
    const prev = clean;
    clean = clean
      // Strip dangerous container elements even with whitespace before `>` in closing tags (`</script >`)
      .replace(
        /<(script|foreignObject|iframe|object|embed|applet|meta|link|base|frame|frameset|handler|listener)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
        ''
      )
      // Strip self-closing or unclosed dangerous elements
      .replace(
        /<\/?(script|foreignObject|iframe|object|embed|applet|meta|link|base|frame|frameset|handler|listener)\b[^>]*\/?>/gi,
        ''
      )
      // Strip SMIL animations targeting href/src/style/on* or injecting schemes
      .replace(
        /<(animate|set|animateMotion|animateTransform|animateColor)\b[^>]*(?:attributeName\s*=\s*(?:"[^"]*(?:href|src|style|on[a-z]+)[^"]*"|'[^']*(?:href|src|style|on[a-z]+)[^']*'|[^\s>]*(?:href|src|style|on[a-z]+)[^\s>]*)|(?:javascript|vbscript|data|https?):)[^>]*>(?:[\s\S]*?<\/\1\s*>)?/gi,
        ''
      )
      .replace(
        /<(animate|set|animateMotion|animateTransform|animateColor)\b[^>]*(?:attributeName\s*=\s*(?:"[^"]*(?:href|src|style|on[a-z]+)[^"]*"|'[^']*(?:href|src|style|on[a-z]+)[^']*'|[^\s>]*(?:href|src|style|on[a-z]+)[^\s>]*)|(?:javascript|vbscript|data|https?):)[^>]*\/?>/gi,
        ''
      )
      // Strip inline event handler attributes (quoted, single-quoted, backtick, or unquoted)
      .replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|`[^`]*`|[^\s>]+)/gi, '')
      // Strip dangerous or external href / xlink:href / src / action / formaction attributes (quoted OR unquoted)
      .replace(
        /\s+(?:[a-z0-9_-]+:)?(?:href|src|action|formaction|poster|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
        (fullMatch, dq?: string, sq?: string, uq?: string) => {
          const val = dq ?? sq ?? uq ?? '';
          const norm = normalizeUrlSchemeCandidate(val);
          if (norm.startsWith('#')) return fullMatch;
          if (SAFE_RASTER_DATA_URL_RE.test(val.trim())) return fullMatch;
          return '';
        }
      );

    // Sanitize CSS rules inside style blocks and style attributes
    clean = sanitizeCssText(clean);

    if (clean === prev) break;
  }
  return clean.trim();
}

/**
 * Strips active scripts, event handlers, SMIL URL mutations, embedded HTML/objects,
 * and external URL references from untrusted SVG markup while preserving static vector geometry.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';

  const domCleaned = sanitizeSvgWithDomParser(rawSvg);
  const base = domCleaned !== null ? domCleaned : rawSvg;
  return sanitizeSvgFallbackLoop(base);
}

/**
 * Strictly validates a hex color or `'transparent'` for safe interpolation into FFmpeg `-vf` graphs.
 * Blocks filter-graph injection (`black,drawtext=...`, `0xFFFFFF:foo=bar`, etc.).
 */
export function sanitizeFfmpegColor(
  value: unknown,
  fallback: string = '0x000000'
): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (trimmed.toLowerCase() === 'transparent') return 'black@0';
  if (/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return `0x${trimmed.slice(1).toUpperCase()}`;
  }
  if (/^#([0-9a-fA-F]{3})$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `0x${`${r}${r}${g}${g}${b}${b}`.toUpperCase()}`;
  }
  if (/^0x([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/i.test(trimmed)) {
    return `0x${trimmed.slice(2).toUpperCase()}`;
  }
  return fallback;
}

/**
 * Strictly validates a hex CSS color (`#RGB`, `#RRGGBB`, `#RRGGBBAA`) or `'transparent'`.
 */
export function sanitizeHexColor(
  value: unknown,
  fallback: string = '#FFFFFF',
  allowTransparent: boolean = false
): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (allowTransparent && trimmed.toLowerCase() === 'transparent') return 'transparent';
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

/**
 * Strictly sanitizes a file extension before writing to the FFmpeg virtual filesystem.
 */
export function sanitizeFfmpegExtension(ext: unknown, fallback: string = 'bin'): string {
  if (typeof ext !== 'string') return fallback;
  const clean = ext
    .trim()
    .replace(/^\.+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 10);
  return clean || fallback;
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
    const withoutXmlns = decoded.replace(
      /\s+xmlns(?::[a-z0-9_-]+)?\s*=\s*(?:"https?:\/\/www\.w3\.org\/[^"]*"|'https?:\/\/www\.w3\.org\/[^']*')/gi,
      ''
    );
    const entityDecoded = decodeHtmlEntitiesForCheck(withoutXmlns);
    if (
      /<(script|foreignObject|iframe|object|embed|applet|meta|link|base|handler|listener)\b/i.test(entityDecoded) ||
      /\son[a-z0-9_-]+\s*=/i.test(entityDecoded) ||
      /(?:javascript:|vbscript:|data:text\/html|data:image\/svg\+xml|https?:\/\/|\/\/[a-z0-9])/i.test(entityDecoded)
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
