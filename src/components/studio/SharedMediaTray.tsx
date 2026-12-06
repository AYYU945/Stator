import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Music,
  Plus,
  X,
} from 'lucide-react';
import { SharedMediaAsset, useSharedMedia } from '../../lib/sharedMediaContext.tsx';
import { formatFileSize } from '../../types/queue.ts';
import { STATOR_SPRING, STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { NumberRoll } from '../ui/MotionPrimitives.tsx';

function renderAssetIcon(asset: SharedMediaAsset) {
  if (asset.isPdf || asset.category === 'document') {
    return <FileText className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />;
  }
  if (asset.category === 'video') {
    return <Film className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />;
  }
  if (asset.category === 'audio') {
    return <Music className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />;
  }
  return <ImageIcon className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />;
}

/**
 * Persistent Shared Media Tray anchored at the bottom of the Unified Studio Workspace.
 * Files dropped or generated anywhere remain accessible and auto-synced across Studio and all Labs.
 */
export interface SharedMediaTrayProps {
  defaultCollapsed?: boolean;
}

export const SharedMediaTray: React.FC<SharedMediaTrayProps> = ({
  defaultCollapsed = false,
}) => {
  const ctx = useSharedMedia();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setCollapsed(defaultCollapsed);
  }, [defaultCollapsed]);

  if (!ctx) return null;

  const { assets, activeAssetId, activeAsset, selectAsset, registerFiles, removeAsset } = ctx;

  return (
    <section
      aria-label="Shared Media Tray"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          if (!dragOver) setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        const rel = e.relatedTarget as Node | null;
        if (rel && e.currentTarget.contains(rel)) return;
        setDragOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        setDragOver(false);
        const dropped = Array.from(e.dataTransfer.files || []);
        if (dropped.length > 0) {
          playUiSound('click');
          registerFiles(dropped, true);
        }
      }}
      className={`sticky bottom-0 z-20 w-full border-t transition-colors duration-150 ${
        dragOver
          ? 'border-[var(--stator-cta-bg)] bg-[var(--stator-surface-2)] stator-border-flow-active'
          : 'border-[var(--stator-border)] bg-[var(--stator-surface)]/92 backdrop-blur-md'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*,.pdf,.svg,application/pdf,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files || []);
          if (picked.length > 0) {
            playUiSound('click');
            registerFiles(picked, true);
          }
          e.target.value = '';
        }}
      />

      {/* Tray Header Strip */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-9 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] shrink-0" />
          <span className="text-xs font-medium text-[var(--stator-fg)] whitespace-nowrap">
            Shared Media Tray
          </span>
          <span aria-hidden="true" className="text-[var(--stator-fg-muted)] text-xs">
            ·
          </span>
          <span className="text-xs font-mono text-[var(--stator-fg-muted)] whitespace-nowrap">
            <NumberRoll value={assets.length} /> {assets.length === 1 ? 'item' : 'items'}
          </span>
          {activeAsset && (
            <>
              <span aria-hidden="true" className="hidden md:inline text-[var(--stator-fg-muted)] text-xs">
                ·
              </span>
              <span className="hidden md:inline text-xs text-[var(--stator-fg-muted)] truncate max-w-[260px]">
                Active: <strong className="font-medium text-[var(--stator-fg)]">{activeAsset.name}</strong>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              inputRef.current?.click();
            }}
            className="h-6 px-2 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-[0.97]"
          >
            <Plus className="w-3 h-3" />
            <span>Add Media</span>
          </button>
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              setCollapsed((c) => !c);
            }}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand Shared Media Tray' : 'Collapse Shared Media Tray'}
            className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable Asset Filmstrip */}
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={STATOR_TRANSITION.accordion}
            className="overflow-hidden border-t border-[var(--stator-border)]/70"
          >
            <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
              {assets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-lg border border-dashed border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] bg-[var(--stator-bg)]/60 text-xs text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    Drop images, videos, audio, SVGs, or PDFs here — they stay synced automatically across every Studio &amp; Lab tool
                  </span>
                </button>
              ) : (
                assets.map((asset) => {
                  const isSelected = asset.id === activeAssetId;
                  return (
                    <motion.div
                      key={asset.id}
                      layout
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.92 }}
                      transition={STATOR_SPRING.tactile}
                      className={`group relative shrink-0 flex items-center gap-2 pl-1.5 pr-6 py-1 rounded-lg border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--stator-surface-2)] border-[var(--stator-cta-bg)] stator-surface-elevated'
                          : 'bg-[var(--stator-surface)] border-[var(--stator-border)] hover:border-[var(--stator-border-control)]'
                      }`}
                      onClick={() => {
                        playUiSound('tick');
                        selectAsset(asset.id);
                      }}
                    >
                      <div className="w-8 h-8 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border)] overflow-hidden flex items-center justify-center shrink-0">
                        {asset.previewUrl && asset.category === 'image' ? (
                          <img
                            src={asset.previewUrl}
                            alt={asset.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        ) : (
                          renderAssetIcon(asset)
                        )}
                      </div>
                      <div className="min-w-0 max-w-[132px]">
                        <p className="text-[11px] font-medium text-[var(--stator-fg)] truncate leading-tight">
                          {asset.name}
                        </p>
                        <p className="text-[10px] font-mono tabular-nums text-[var(--stator-fg-muted)] leading-tight mt-0.5">
                          {formatFileSize(asset.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playUiSound('tick');
                          removeAsset(asset.id);
                        }}
                        aria-label={`Remove ${asset.name} from tray`}
                        title="Remove from session"
                        className="absolute right-1 top-1/2 -translate-y-1/2 w-4 h-4 rounded flex items-center justify-center text-[var(--stator-fg-muted)] opacity-60 hover:opacity-100 hover:text-[var(--stator-danger)] transition-opacity cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </motion.div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
