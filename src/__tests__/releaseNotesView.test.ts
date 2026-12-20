import { describe, expect, it } from 'vitest';
import {
  parseInlineTokens,
  parseReleaseNotesBlocks,
} from '../desktop/ReleaseNotesView.tsx';
import { isSafeHttpsUrl } from '../lib/runtimeAdapter.ts';

describe('ReleaseNotesView safe Markdown parser', () => {
  it('parses headings, bullet lists, and paragraphs cleanly', () => {
    const md = `
## Release 2.2.1
### What's Changed
- **Updater:** Safe renderer added
* Inline \`code\` chip
See full notes here.
    `.trim();

    const blocks = parseReleaseNotesBlocks(md);
    expect(blocks).toEqual([
      { type: 'heading', level: 2, text: 'Release 2.2.1' },
      { type: 'heading', level: 3, text: "What's Changed" },
      {
        type: 'list',
        items: ['**Updater:** Safe renderer added', 'Inline `code` chip'],
      },
      { type: 'paragraph', text: 'See full notes here.' },
    ]);
  });

  it('parses bold, inline code, and valid https links without raw URL display', () => {
    const tokens = parseInlineTokens(
      'See **bold** and `v2.2.1` in [CHANGELOG.md](https://github.com/AYYU945/Stator/blob/main/CHANGELOG.md).'
    );
    expect(tokens).toEqual([
      { type: 'text', value: 'See ' },
      { type: 'bold', value: 'bold' },
      { type: 'text', value: ' and ' },
      { type: 'code', value: 'v2.2.1' },
      { type: 'text', value: ' in ' },
      {
        type: 'link',
        label: 'CHANGELOG.md',
        href: 'https://github.com/AYYU945/Stator/blob/main/CHANGELOG.md',
      },
      { type: 'text', value: '.' },
    ]);
  });

  it('blocks javascript:, data:, and http: links by degrading to plain text', () => {
    expect(parseInlineTokens('[Click](javascript:alert(1))')).toEqual([
      { type: 'text', value: 'Click' },
    ]);
    expect(parseInlineTokens('[Open](http://example.com/a)')).toEqual([
      { type: 'text', value: 'Open' },
    ]);
    expect(parseInlineTokens('[Data](data:text/html,<script>alert(1)</script>)')).toEqual([
      { type: 'text', value: 'Data' },
    ]);
  });

  it('keeps raw HTML tags as plain literal text tokens (no HTML parsing)', () => {
    const raw = 'Note <script>alert(1)</script> and <img src=x onerror=alert(1)>';
    const blocks = parseReleaseNotesBlocks(raw);
    expect(blocks).toEqual([{ type: 'paragraph', text: raw }]);
    expect(parseInlineTokens(raw)).toEqual([{ type: 'text', value: raw }]);
  });

  it('validates https URLs strictly in runtimeAdapter helper', () => {
    expect(isSafeHttpsUrl('https://github.com/AYYU945/Stator/releases/latest')).toBe(true);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('http://github.com')).toBe(false);
    expect(isSafeHttpsUrl('https://github.com/a b')).toBe(false);
    expect(isSafeHttpsUrl('https://')).toBe(false);
  });
});
