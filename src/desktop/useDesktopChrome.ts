import { useEffect, useRef } from 'react';
import {
  isDesktopRuntime,
  readClipboardImageNative,
  showDesktopWindow,
} from '../lib/runtimeAdapter.ts';

export interface UseDesktopChromeOptions {
  onOpenCommandPalette: () => void;
  onOpenFiles: () => void;
  onOpenFolder: () => void;
  onOpenSettings: () => void;
  onStartQueue: () => void;
  onNavigateList: (direction: 'up' | 'down') => void;
  onDeleteSelected: () => void;
  onEscape: () => void;
  onToggleSidebars: () => void;
  onPeekOriginalChange: (peeking: boolean) => void;
  onDropLocalPaths: (paths: string[]) => void;
  onDragOverChange: (dragging: boolean) => void;
  onPasteClipboardImage: (file: File) => void;
  onCopyActiveImage?: () => void;
  onCopyActiveFile?: () => void;
  onWindowRevealed?: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useDesktopChrome(options: UseDesktopChromeOptions): void {
  const optsRef = useRef(options);
  optsRef.current = options;

  // Show hidden-until-first-paint native window after React mounts, with guaranteed fallback.
  useEffect(() => {
    let notified = false;
    let notifyRaf = 0;
    const notifyRevealed = () => {
      if (notified) return;
      notified = true;
      notifyRaf = window.requestAnimationFrame(() => {
        optsRef.current.onWindowRevealed?.();
      });
    };
    const raf = window.requestAnimationFrame(() => {
      void showDesktopWindow().finally(notifyRevealed);
    });
    const fallback = window.setTimeout(() => {
      void showDesktopWindow().finally(notifyRevealed);
    }, 600);
    return () => {
      window.cancelAnimationFrame(raf);
      window.cancelAnimationFrame(notifyRaf);
      window.clearTimeout(fallback);
    };
  }, []);

  // Lock overscroll / selection hygiene while Desktop Workstation is mounted.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    html.style.overscrollBehavior = 'none';
    body.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';

    return () => {
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.overflow = prevBodyOverflow;
    };
  }, []);

  // Keyboard shortcuts wired through latest ref to avoid stale closures.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const opts = optsRef.current;
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const editable = isEditableElement(e.target);

      if (key === 'f5' || (mod && (key === 'r' || key === 'p'))) {
        e.preventDefault();
        return;
      }

      if (e.key === 'Escape') {
        opts.onEscape();
        return;
      }

      if (mod && key === 'k') {
        e.preventDefault();
        opts.onOpenCommandPalette();
        return;
      }

      if (mod && e.key === ',') {
        e.preventDefault();
        opts.onOpenSettings();
        return;
      }

      if (mod && key === 'o') {
        e.preventDefault();
        if (e.shiftKey) opts.onOpenFolder();
        else opts.onOpenFiles();
        return;
      }

      if (mod && e.key === 'Enter') {
        e.preventDefault();
        opts.onStartQueue();
        return;
      }

      if (mod && key === 'v' && !editable) {
        if (isDesktopRuntime()) {
          e.preventDefault();
          void readClipboardImageNative().then((file) => {
            if (file) opts.onPasteClipboardImage(file);
          });
        }
        return;
      }

      if (mod && e.shiftKey && key === 'c' && !editable && opts.onCopyActiveFile) {
        e.preventDefault();
        opts.onCopyActiveFile();
        return;
      }

      if (mod && key === 'c' && !editable && opts.onCopyActiveImage) {
        const sel = window.getSelection()?.toString();
        if (!sel) {
          opts.onCopyActiveImage();
        }
        return;
      }

      if (!mod && !e.altKey && !editable) {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          opts.onNavigateList('up');
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          opts.onNavigateList('down');
          return;
        }
        if (e.key === 'Delete') {
          e.preventDefault();
          opts.onDeleteSelected();
          return;
        }
      }

      if (e.key === 'Tab' && !mod && !e.altKey && !editable) {
        if (!(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          opts.onToggleSidebars();
        }
        return;
      }

      if (e.code === 'Space' && !e.repeat && !mod && !editable) {
        if (!(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLVideoElement)) {
          e.preventDefault();
          opts.onPeekOriginalChange(true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        optsRef.current.onPeekOriginalChange(false);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) return;
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        const img = Array.from(files).find((f) => f.type.startsWith('image/'));
        if (img) {
          e.preventDefault();
          optsRef.current.onPasteClipboardImage(img);
        }
      }
    };

    const onWindowBlur = () => {
      optsRef.current.onPeekOriginalChange(false);
      optsRef.current.onDragOverChange(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('paste', onPaste);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  // Native Tauri drag/drop for zero-copy local paths + visual drag-over reticle state.
  useEffect(() => {
    if (!isDesktopRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const fn = await getCurrentWindow().onDragDropEvent((event) => {
          if (!active) return;
          if (event.payload.type === 'enter' || event.payload.type === 'over') {
            optsRef.current.onDragOverChange(true);
          } else if (event.payload.type === 'leave') {
            optsRef.current.onDragOverChange(false);
          } else if (event.payload.type === 'drop') {
            optsRef.current.onDragOverChange(false);
            if (event.payload.paths.length > 0) {
              optsRef.current.onDropLocalPaths(event.payload.paths);
            }
          }
        });
        if (active) unlisten = fn;
        else fn();
      } catch {
        // Ignore if window API unavailable in non-Tauri environments
      }
    })();

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);
}
