export const STATOR_VERSION =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim() ? __APP_VERSION__ : '2.0.0';
export const STATOR_REPO_URL = 'https://github.com/AYYU945/Stator';
export const STATOR_REPO_GIT_URL = 'https://github.com/AYYU945/Stator.git';
export const STATOR_LICENSE_URL = 'https://github.com/AYYU945/Stator/blob/main/LICENSE';
export const STATOR_THIRD_PARTY_NOTICES_URL =
  'https://github.com/AYYU945/Stator/blob/main/THIRD_PARTY_NOTICES.md';
export const STATOR_SECURITY_URL = 'https://github.com/AYYU945/Stator/blob/main/SECURITY.md';
export const STATOR_SECURITY_ADVISORIES_URL =
  'https://github.com/AYYU945/Stator/security/advisories';
export const STATOR_ISSUES_URL = 'https://github.com/AYYU945/Stator/issues/new/choose';
export const STATOR_RELEASES_URL = 'https://github.com/AYYU945/Stator/releases';
export const STATOR_MAINTAINER = 'AYYU945';
export const STATOR_MAINTAINER_URL = 'https://github.com/AYYU945';
export const GITHUB_DMCA_POLICY_URL =
  'https://docs.github.com/en/site-policy/copyright-and-dmca-takedown-policy/dmca-takedown-policy';

/**
 * Returns the normalized deployment base URL (always starts and ends with "/"),
 * e.g. "/" locally or "/Stator/" on GitHub Pages.
 */
export function getAppBaseUrl(): string {
  const raw =
    typeof import.meta !== 'undefined' && (import.meta as any).env?.BASE_URL
      ? String((import.meta as any).env.BASE_URL)
      : '/';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

/**
 * Resolves a public/ asset path against import.meta.env.BASE_URL so WASM binaries,
 * icons, and bundled notices load reliably at both "/" and "/Stator/".
 */
export function resolvePublicAsset(relativePath: string, baseUrl: string = getAppBaseUrl()): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const trimmed = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${trimmed}`;
}

export type LegalRoute = 'none' | 'privacy' | 'terms' | 'dmca';

export function parseLegalRoute(
  pathname: string,
  hash: string = '',
  baseUrl: string = getAppBaseUrl()
): LegalRoute {
  const normalizedBase = (baseUrl || '/').toLowerCase().replace(/\/+$/, '');
  let cleanPath = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  if (normalizedBase && normalizedBase !== '/' && cleanPath.startsWith(normalizedBase)) {
    cleanPath = cleanPath.slice(normalizedBase.length) || '/';
  }
  const cleanHash = (hash || '').toLowerCase();

  if (cleanPath === '/privacy') return 'privacy';
  if (cleanPath === '/dmca' || cleanPath === '/copyright') return 'dmca';
  if (cleanPath === '/terms') {
    if (cleanHash === '#dmca-notice' || cleanHash === '#copyright') return 'dmca';
    return 'terms';
  }
  return 'none';
}

export function legalRouteToPath(route: LegalRoute, baseUrl: string = getAppBaseUrl()): string {
  const normalizedBase = (baseUrl || '/').endsWith('/') ? baseUrl || '/' : `${baseUrl}/`;
  switch (route) {
    case 'privacy':
      return `${normalizedBase}privacy`;
    case 'terms':
      return `${normalizedBase}terms`;
    case 'dmca':
      return `${normalizedBase}dmca`;
    default:
      return normalizedBase;
  }
}
