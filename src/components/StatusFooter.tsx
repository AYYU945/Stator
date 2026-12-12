import React from 'react';
import { STATOR_LICENSE_URL, STATOR_REPO_URL } from '../lib/links.ts';
import { BackToTopButton } from './ui/MotionPrimitives.tsx';

export const StatusFooter: React.FC = () => {
  return (
    <>
      <BackToTopButton />
      <footer className="w-full border-t border-[var(--stator-border)] bg-[var(--stator-surface)] mt-auto shrink-0">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 text-xs text-[var(--stator-fg-muted)]">
          <span className="truncate">Local browser processing</span>
          <div className="flex items-center gap-4 shrink-0">
            <a
              href={STATOR_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] stator-link-underline transition-colors duration-150"
            >
              GitHub
            </a>
            <a
              href={STATOR_LICENSE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] stator-link-underline transition-colors duration-150"
            >
              MIT License
            </a>
          </div>
        </div>
      </footer>
    </>
  );
};
