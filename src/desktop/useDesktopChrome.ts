import { useEffect } from 'react';
import {
  isDesktopRuntime,
  readClipboardImageNative,
  showDesktopWindow,
} from '../lib/runtimeAdapter.ts';

export interface UseDesktopChromeOptions {
  onOpenCommandPalette: () => void;
  onToggleSidebars: () => void;
  onPeekOriginalChange: (peeking: boolean) => void;
  onDropLocalPaths: (paths: string[]) => void;
  onPasteClipboardImage: (file: File) => void;
  onCopyActiveImage?: () => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useDesktopChrome({
  onOpenCommandPalette,
  onToggleSidebars,
  onPeekOriginalChange,
  onDropLocalPaths,
  onPasteClipboardImage,
  onCopyActiveImage,
}: UseDesktopChromeOptions): void {
  // Show hidden-until-first-paint native window after React mounts
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      void showDesktopWindow();
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Lock overscroll / selection hygiene while Desktop Workstation is mounted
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

  // Suppress default browser shortcuts & wire workstation keybindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (key === 'f5' || (mod && (key === 'r' || key === 'p'))) {
        e.preventDefault();
        return;
      }

      if (mod && key === 'k') {
        e.preventDefault();
        onOpenCommandPalette();
        return;
      }

      if (mod && key === 'v' && !isEditableElement(e.target)) {
        if (isDesktopRuntime()) {
          e.preventDefault();
          void readClipboardImageNative().then((file) => {
            if (file) onPasteClipboardImage(file);
          });
        }
        return;
      }

      if (mod && key === 'c' && !isEditableElement(e.target) && onCopyActiveImage) {
        const sel = window.getSelection()?.toString();
        if (!sel) {
          onCopyActiveImage();
        }
        return;
      }

      if (e.key === 'Tab' && !mod && !e.altKey && !isEditableElement(e.target)) {
        if (!(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          onToggleSidebars();
        }
        return;
      }

      if (e.code === 'Space' && !e.repeat && !mod && !isEditableElement(e.target)) {
        if (!(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          onPeekOriginalChange(true);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        onPeekOriginalChange(false);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) return;
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        const img = Array.from(files).find((f) => f.type.startsWith('image/'));
        if (img) {
          e.preventDefault();
          onPasteClipboardImage(img);
        }
      }
    };

    const onWindowBlur = () => onPeekOriginalChange(false);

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
  }, [
    onOpenCommandPalette,
    onToggleSidebars,
    onPeekOriginalChange,
    onPasteClipboardImage,
    onCopyActiveImage,
  ]);

  // Native Tauri drag/drop for zero-copy local paths
  useEffect(() => {
    if (!isDesktopRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    void (async () => {
      try {
        const { getCurrentWebview } = await import('@tauri-apps/api/webview');
        const fn = await getCurrentWebview().onDragDropEvent((event) => {
          if (!active) return;
          if (event.payload.type === 'drop' && event.payload.paths.length > 0) {
            onDropLocalPaths(event.payload.paths);
          }
        });
        if (active) unlisten = fn;
        else fn();
      } catch {
        // Ignore if webview API unavailable
      }
    })();

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [onDropLocalPaths]);
}
