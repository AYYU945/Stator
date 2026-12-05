import React from 'react';
import { motion } from 'motion/react';
import { Code2 } from 'lucide-react';
import { STATOR_RELEASES_URL, STATOR_REPO_URL } from '../lib/links.ts';
import { STATOR_TRANSITION } from '../lib/motion.ts';
import { BackToTopButton } from './ui/MotionPrimitives.tsx';

export const StatusFooter: React.FC = () => {
  return (
    <>
      <BackToTopButton />
      <motion.footer
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true, amount: 'some' }}
        transition={STATOR_TRANSITION.stage}
        className="w-full border-t border-[var(--stator-border)] bg-[var(--stator-surface)] mt-auto shrink-0"
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3 text-xs text-[var(--stator-fg-muted)]">
          <span className="truncate">100% local in-browser processing</span>
          <div className="flex items-center gap-4 shrink-0">
            <a
              href={STATOR_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Stator GitHub repository"
              className="group inline-flex items-center gap-1.5 text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] transition-colors duration-150"
            >
              <Code2 className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-y-0.5" />
              <span className="stator-link-underline">GitHub</span>
            </a>
            <a
              href={STATOR_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] tabular-nums stator-link-underline transition-colors duration-150"
            >
              v1.0.0
            </a>
          </div>
        </div>
      </motion.footer>
    </>
  );
};
