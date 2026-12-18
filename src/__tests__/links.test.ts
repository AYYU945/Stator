import { describe, it, expect } from 'vitest';
import {
  GITHUB_DMCA_POLICY_URL,
  STATOR_ISSUES_URL,
  STATOR_LICENSE_URL,
  STATOR_MAINTAINER,
  STATOR_MAINTAINER_URL,
  STATOR_RELEASES_URL,
  STATOR_REPO_URL,
  STATOR_SECURITY_URL,
  STATOR_THIRD_PARTY_NOTICES_URL,
  STATOR_VERSION,
  legalRouteToPath,
  parseLegalRoute,
  resolvePublicAsset,
} from '../lib/links.ts';

describe('legal routing and repository links', () => {
  it('parses /privacy, /terms, /dmca, /copyright, and legacy #dmca-notice routes accurately', () => {
    expect(parseLegalRoute('/')).toBe('none');
    expect(parseLegalRoute('/privacy')).toBe('privacy');
    expect(parseLegalRoute('/privacy/')).toBe('privacy');
    expect(parseLegalRoute('/terms')).toBe('terms');
    expect(parseLegalRoute('/terms', '#dmca-notice')).toBe('dmca');
    expect(parseLegalRoute('/dmca')).toBe('dmca');
    expect(parseLegalRoute('/copyright')).toBe('dmca');
    expect(parseLegalRoute('/unknown')).toBe('none');
  });

  it('parses and formats subpath-hosted GitHub Pages (/Stator/) legal routes and assets', () => {
    expect(parseLegalRoute('/Stator/', '', '/Stator/')).toBe('none');
    expect(parseLegalRoute('/Stator/privacy', '', '/Stator/')).toBe('privacy');
    expect(parseLegalRoute('/Stator/terms/', '', '/Stator/')).toBe('terms');
    expect(parseLegalRoute('/Stator/dmca', '', '/Stator/')).toBe('dmca');
    expect(legalRouteToPath('none', '/Stator/')).toBe('/Stator/');
    expect(legalRouteToPath('privacy', '/Stator/')).toBe('/Stator/privacy');
    expect(legalRouteToPath('terms', '/Stator/')).toBe('/Stator/terms');
    expect(legalRouteToPath('dmca', '/Stator/')).toBe('/Stator/dmca');
    expect(resolvePublicAsset('wasm/codecs/avif_enc.wasm', '/')).toBe('/wasm/codecs/avif_enc.wasm');
    expect(resolvePublicAsset('/wasm/codecs/avif_enc.wasm', '/Stator/')).toBe(
      '/Stator/wasm/codecs/avif_enc.wasm'
    );
    expect(resolvePublicAsset('THIRD_PARTY_NOTICES.md', '/Stator/')).toBe(
      '/Stator/THIRD_PARTY_NOTICES.md'
    );
  });

  it('maps legal routes back to canonical paths', () => {
    expect(legalRouteToPath('none')).toBe('/');
    expect(legalRouteToPath('privacy')).toBe('/privacy');
    expect(legalRouteToPath('terms')).toBe('/terms');
    expect(legalRouteToPath('dmca')).toBe('/dmca');
  });

  it('exposes valid AYYU945/Stator, maintainer, version, and GitHub DMCA policy URLs', () => {
    expect(STATOR_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(STATOR_MAINTAINER).toBe('AYYU945');
    expect(STATOR_MAINTAINER_URL).toBe('https://github.com/AYYU945');
    expect(STATOR_REPO_URL).toBe('https://github.com/AYYU945/Stator');
    expect(STATOR_LICENSE_URL).toBe('https://github.com/AYYU945/Stator/blob/main/LICENSE');
    expect(STATOR_THIRD_PARTY_NOTICES_URL).toBe(
      'https://github.com/AYYU945/Stator/blob/main/THIRD_PARTY_NOTICES.md'
    );
    expect(STATOR_SECURITY_URL).toBe('https://github.com/AYYU945/Stator/blob/main/SECURITY.md');
    expect(STATOR_ISSUES_URL).toBe('https://github.com/AYYU945/Stator/issues/new/choose');
    expect(STATOR_RELEASES_URL).toBe('https://github.com/AYYU945/Stator/releases');
    expect(GITHUB_DMCA_POLICY_URL).toMatch(/^https:\/\/docs\.github\.com\//);
  });
});
