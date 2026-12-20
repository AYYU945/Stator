import React from 'react';
import { ExternalLink } from 'lucide-react';
import { isSafeHttpsUrl } from '../lib/runtimeAdapter.ts';

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type ReleaseNoteBlock =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'paragraph'; text: string };

const INLINE_PATTERN =
  /(\[([^\]\n]+)\]\(((?:\([^)\s]*\)|[^)\s])+)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`)/g;

/** Parses inline Markdown (**bold**, `code`, and strict https:// links) without HTML injection. */
export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  INLINE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_PATTERN.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: input.slice(lastIndex, match.index) });
    }

    if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (isSafeHttpsUrl(href)) {
        tokens.push({ type: 'link', label, href });
      } else {
        // Non-https links (e.g. javascript:, data:, http:) render safely as plain text label.
        tokens.push({ type: 'text', value: label });
      }
    } else if (match[4] !== undefined) {
      tokens.push({ type: 'bold', value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: 'code', value: match[5] });
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', value: input.slice(lastIndex) });
  }

  return tokens;
}

/** Parses headings (##, ###), unordered lists (- / *), and paragraphs into safe React blocks. */
export function parseReleaseNotesBlocks(markdown: string): ReleaseNoteBlock[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReleaseNoteBlock[] = [];
  let pendingList: string[] = [];
  let pendingParagraph: string[] = [];

  const flushList = () => {
    if (pendingList.length > 0) {
      blocks.push({ type: 'list', items: pendingList });
      pendingList = [];
    }
  };

  const flushParagraph = () => {
    if (pendingParagraph.length > 0) {
      blocks.push({ type: 'paragraph', text: pendingParagraph.join(' ') });
      pendingParagraph = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      flushParagraph();
      continue;
    }

    const headingMatch = /^(#{2,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushList();
      flushParagraph();
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length === 2 ? 2 : 3,
        text: headingMatch[2].trim(),
      });
      continue;
    }

    const listMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    if (listMatch) {
      flushParagraph();
      pendingList.push(listMatch[1].trim());
      continue;
    }

    flushList();
    pendingParagraph.push(trimmed);
  }

  flushList();
  flushParagraph();
  return blocks;
}

export interface ReleaseNotesViewProps {
  markdown: string;
  onOpenUrl: (url: string) => void;
}

export const ReleaseNotesView: React.FC<ReleaseNotesViewProps> = ({
  markdown,
  onOpenUrl,
}) => {
  const blocks = parseReleaseNotesBlocks(markdown);

  const renderInline = (text: string, keyPrefix: string) => {
    const tokens = parseInlineTokens(text);
    return tokens.map((tok, i) => {
      const key = `${keyPrefix}-${i}`;
      if (tok.type === 'bold') {
        return (
          <strong key={key} className="font-semibold text-[var(--stator-fg)]">
            {tok.value}
          </strong>
        );
      }
      if (tok.type === 'code') {
        return (
          <code
            key={key}
            className="font-mono text-[10.5px] px-1 py-0.5 border border-[var(--stator-border)] bg-[var(--stator-surface-2)] text-[var(--stator-fg)] rounded-[2px] whitespace-nowrap"
          >
            {tok.value}
          </code>
        );
      }
      if (tok.type === 'link') {
        return (
          <a
            key={key}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              e.preventDefault();
              onOpenUrl(tok.href);
            }}
            className="inline-flex items-center gap-0.5 font-medium text-[var(--stator-fg)] underline decoration-[var(--stator-border-control)] underline-offset-2 hover:decoration-[var(--stator-fg)] transition-colors"
          >
            <span>{tok.label}</span>
            <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" aria-hidden="true" />
          </a>
        );
      }
      return <React.Fragment key={key}>{tok.value}</React.Fragment>;
    });
  };

  return (
    <div
      data-testid="release-notes-view"
      className="max-h-64 overflow-y-auto border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-3.5 space-y-3 text-[12px] leading-[1.55] text-[var(--stator-fg-muted)] select-text"
    >
      {blocks.length === 0 ? (
        <p className="text-[var(--stator-fg-subtle)]">No release notes provided.</p>
      ) : (
        blocks.map((block, idx) => {
          if (block.type === 'heading') {
            return (
              <h3
                key={`b-${idx}`}
                className={
                  block.level === 2
                    ? 'text-[12.5px] font-semibold tracking-tight text-[var(--stator-fg)] border-b border-[var(--stator-border)] pb-1 pt-0.5'
                    : 'text-[11px] font-semibold uppercase tracking-[0.06em] font-mono text-[var(--stator-fg)] pt-1'
                }
              >
                {renderInline(block.text, `h-${idx}`)}
              </h3>
            );
          }
          if (block.type === 'list') {
            return (
              <ul key={`b-${idx}`} className="space-y-1.5 pl-4">
                {block.items.map((item, j) => (
                  <li key={`li-${idx}-${j}`} className="relative pl-1">
                    <span
                      aria-hidden="true"
                      className="absolute -left-3.5 top-[0.6em] w-1 h-1 bg-[var(--stator-fg-subtle)]"
                    />
                    {renderInline(item, `li-${idx}-${j}`)}
                  </li>
                ))}
              </ul>
            );
          }
          return (
            <p key={`b-${idx}`} className="text-[var(--stator-fg-muted)]">
              {renderInline(block.text, `p-${idx}`)}
            </p>
          );
        })
      )}
    </div>
  );
};
