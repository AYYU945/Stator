import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Keyboard, X } from 'lucide-react';
import { STATOR_SPRING, STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface StudioShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutRow[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Navigation & Search',
    items: [
      { keys: ['⌘ / Ctrl', 'K'], label: 'Open Command Palette' },
      { keys: ['?'], label: 'Toggle Shortcuts Reference' },
      { keys: ['⌘ / Ctrl', 'V'], label: 'Paste media directly into Studio' },
      { keys: ['Esc'], label: 'Close active modal or popover' },
    ],
  },
  {
    title: 'Editing & History',
    items: [
      { keys: ['⌘ / Ctrl', 'Z'], label: 'Undo last Studio adjustment' },
      { keys: ['⌘ / Ctrl', '⇧', 'Z'], label: 'Redo Studio adjustment' },
      { keys: ['Double-Click'], label: 'Reset any slider back to neutral' },
    ],
  },
  {
    title: 'Darkroom Canvas',
    items: [
      { keys: ['\\'], label: 'Hold to compare untouched Original' },
      { keys: ['+ / -'], label: 'Zoom canvas in or out' },
      { keys: ['0'], label: 'Reset canvas zoom to Fit' },
      { keys: ['Space', 'Drag'], label: 'Pan around zoomed image' },
    ],
  },
  {
    title: 'Video Timeline',
    items: [
      { keys: ['Space', 'K'], label: 'Play / Pause video preview' },
      { keys: ['J', 'L'], label: 'Seek backward / forward 2 seconds' },
      { keys: ['I', 'O'], label: 'Set Trim In / Out at playhead' },
      { keys: ['S'], label: 'Split clip into two parts at playhead' },
    ],
  },
];

export const StudioShortcutsModal: React.FC<StudioShortcutsModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stator-shortcuts-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={STATOR_TRANSITION.overlay}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-[3px]"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={STATOR_SPRING.editorial}
            className="relative z-10 w-full max-w-2xl rounded-2xl bg-[var(--stator-surface)] border border-[var(--stator-border-strong)] stator-modal-sheet overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--stator-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg)]">
                  <Keyboard className="w-4 h-4" />
                </span>
                <div>
                  <h2
                    id="stator-shortcuts-title"
                    className="text-sm font-semibold text-[var(--stator-fg)]"
                  >
                    Studio Keyboard Shortcuts
                  </h2>
                  <p className="text-xs text-[var(--stator-fg-muted)]">
                    Fast darkroom navigation, A/B comparison, and timeline trimming
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  onClose();
                }}
                aria-label="Close keyboard shortcuts"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6 max-h-[70vh] overflow-y-auto">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-[var(--stator-fg)] pb-1.5 border-b border-[var(--stator-border)]">
                    {group.title}
                  </h3>
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="text-[var(--stator-fg-muted)] leading-snug">
                          {item.label}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="px-1.5 py-0.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-[10px] text-[var(--stator-fg)] whitespace-nowrap"
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)]/40 flex items-center justify-between text-[11px] text-[var(--stator-fg-muted)]">
              <span>Press ? anywhere in Studio to open or close this sheet</span>
              <span className="font-mono">100% Local Session</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
