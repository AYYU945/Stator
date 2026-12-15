import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FileTypeCategory, QueueItem, detectTypeCategory } from '../types/queue.ts';
import { NavToolId } from '../types/settings.ts';

export type UnifiedStudioMode =
  | 'core'
  | 'gif-studio'
  | 'design-lab'
  | 'motion-lab'
  | 'audio-lab'
  | 'pdf-dev-lab';

export interface SharedMediaAsset {
  id: string;
  file: File;
  name: string;
  size: number;
  category: FileTypeCategory;
  mimeType: string;
  isSvg: boolean;
  isPdf: boolean;
  previewUrl?: string;
  source: 'queue' | 'session';
}

export interface SharedMediaContextValue {
  assets: SharedMediaAsset[];
  activeAssetId: string | null;
  activeAsset: SharedMediaAsset | null;
  selectAsset: (id: string) => void;
  registerFiles: (files: File[], selectFirst?: boolean) => void;
  addOutputToTray: (file: File, options?: { switchToMode?: UnifiedStudioMode }) => void;
  removeAsset: (id: string) => void;
  clearAssets: () => void;
  findCompatibleAsset: (accept: SharedAssetFilter) => SharedMediaAsset | null;
  findCompatibleAssets: (accept: SharedAssetFilter) => SharedMediaAsset[];
  switchStudioMode: (mode: UnifiedStudioMode) => void;
}

export interface SharedAssetFilter {
  categories?: FileTypeCategory[];
  svgOnly?: boolean;
  pdfOnly?: boolean;
  excludeSvg?: boolean;
}

export function classifySharedAsset(file: File): {
  category: FileTypeCategory;
  isSvg: boolean;
  isPdf: boolean;
} {
  const lowerName = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();
  const isSvg = mime.includes('svg') || lowerName.endsWith('.svg');
  const isPdf = mime === 'application/pdf' || lowerName.endsWith('.pdf');
  if (isPdf) {
    return { category: 'document', isSvg: false, isPdf: true };
  }
  if (isSvg) {
    return { category: 'image', isSvg: true, isPdf: false };
  }
  const detected = detectTypeCategory(file);
  return { category: detected.typeCategory, isSvg: false, isPdf: false };
}

export function matchesAssetFilter(asset: SharedMediaAsset, filter: SharedAssetFilter): boolean {
  if (filter.pdfOnly) return asset.isPdf;
  if (filter.svgOnly) return asset.isSvg;
  if (filter.excludeSvg && asset.isSvg) return false;
  if (filter.categories && filter.categories.length > 0) {
    return filter.categories.includes(asset.category);
  }
  return true;
}

export function findCompatibleSharedAsset(
  assets: SharedMediaAsset[],
  activeAssetId: string | null,
  filter: SharedAssetFilter
): SharedMediaAsset | null {
  if (assets.length === 0) return null;
  const active = activeAssetId ? assets.find((a) => a.id === activeAssetId) : null;
  if (active && matchesAssetFilter(active, filter)) {
    return active;
  }
  for (let i = assets.length - 1; i >= 0; i--) {
    if (matchesAssetFilter(assets[i], filter)) {
      return assets[i];
    }
  }
  return null;
}

const SharedMediaContext = createContext<SharedMediaContextValue | null>(null);

export interface SharedMediaProviderProps {
  queue: QueueItem[];
  activeStageItemId: string | null;
  onSelectStageItem: (id: string | null) => void;
  onIncomingMediaFiles: (files: File[]) => Promise<void> | void;
  onRemoveQueueItem: (id: string) => void;
  onClearQueue?: () => void;
  onUndoClearQueue?: () => void;
  onSwitchStudioMode: (mode: UnifiedStudioMode) => void;
  onToast: (msg: string) => void;
  onShowUndoToast?: (message: string, onUndo: () => void, undoLabel?: string) => void;
  children: React.ReactNode;
}

export const SharedMediaProvider: React.FC<SharedMediaProviderProps> = ({
  queue,
  activeStageItemId,
  onSelectStageItem,
  onIncomingMediaFiles,
  onRemoveQueueItem,
  onClearQueue,
  onUndoClearQueue,
  onSwitchStudioMode,
  onToast,
  onShowUndoToast,
  children,
}) => {
  const [sessionExtras, setSessionExtras] = useState<SharedMediaAsset[]>([]);
  const [selectedExtraId, setSelectedExtraId] = useState<string | null>(null);
  const createdUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const queueAssets = useMemo<SharedMediaAsset[]>(() => {
    return queue
      .filter((item): item is QueueItem & { file: File } => Boolean(item.file))
      .map((item) => {
        const meta = classifySharedAsset(item.file);
        return {
          id: item.id,
          file: item.file,
          name: item.name,
          size: item.file.size,
          category: meta.category,
          mimeType: item.file.type || '',
          isSvg: meta.isSvg,
          isPdf: meta.isPdf,
          previewUrl: item.previewUrl,
          source: 'queue' as const,
        };
      });
  }, [queue]);

  const assets = useMemo<SharedMediaAsset[]>(() => {
    // Deduplicate extras against queue by name + size
    const queueKeys = new Set(queueAssets.map((a) => `${a.name}::${a.size}`));
    const filteredExtras = sessionExtras.filter((e) => !queueKeys.has(`${e.name}::${e.size}`));
    return [...queueAssets, ...filteredExtras];
  }, [queueAssets, sessionExtras]);

  const activeAssetId = useMemo(() => {
    if (selectedExtraId && assets.some((a) => a.id === selectedExtraId)) {
      return selectedExtraId;
    }
    if (activeStageItemId && assets.some((a) => a.id === activeStageItemId)) {
      return activeStageItemId;
    }
    return assets[0]?.id ?? null;
  }, [selectedExtraId, activeStageItemId, assets]);

  const activeAsset = useMemo(
    () => (activeAssetId ? assets.find((a) => a.id === activeAssetId) || null : null),
    [assets, activeAssetId]
  );

  const selectAsset = useCallback(
    (id: string) => {
      const inQueue = queueAssets.some((a) => a.id === id);
      if (inQueue) {
        setSelectedExtraId(null);
        onSelectStageItem(id);
      } else {
        setSelectedExtraId(id);
      }
    },
    [queueAssets, onSelectStageItem]
  );

  const addExtras = useCallback((files: File[], selectFirst = true) => {
    if (files.length === 0) return;
    const nextItems: SharedMediaAsset[] = files.map((file, idx) => {
      const meta = classifySharedAsset(file);
      let previewUrl: string | undefined;
      if (meta.category === 'image') {
        previewUrl = URL.createObjectURL(file);
        createdUrlsRef.current.add(previewUrl);
      }
      return {
        id: `session_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        file,
        name: file.name,
        size: file.size,
        category: meta.category,
        mimeType: file.type || '',
        isSvg: meta.isSvg,
        isPdf: meta.isPdf,
        previewUrl,
        source: 'session',
      };
    });

    setSessionExtras((prev) => {
      const existingKeys = new Set(prev.map((p) => `${p.name}::${p.size}`));
      const unique = nextItems.filter((item) => !existingKeys.has(`${item.name}::${item.size}`));
      if (unique.length === 0) {
        if (selectFirst) {
          const match = prev.find(
            (p) => p.name === nextItems[0].name && p.size === nextItems[0].size
          );
          if (match) setSelectedExtraId(match.id);
        }
        return prev;
      }
      if (selectFirst) {
        setSelectedExtraId(unique[0].id);
      }
      return [...prev, ...unique];
    });
  }, []);

  const registerFiles = useCallback(
    (files: File[], selectFirst = true) => {
      if (!files || files.length === 0) return;
      const queueEligible: File[] = [];
      const extraOnly: File[] = [];
      for (const f of files) {
        const meta = classifySharedAsset(f);
        if (meta.isPdf || meta.category === 'document' || meta.category === 'other') {
          extraOnly.push(f);
        } else {
          queueEligible.push(f);
        }
      }
      if (extraOnly.length > 0) {
        addExtras(extraOnly, selectFirst);
      }
      if (queueEligible.length > 0) {
        // Also mirror into session extras immediately so labs get instant synchronous access
        // while the conversion queue validates & builds previews asynchronously.
        addExtras(queueEligible, selectFirst && extraOnly.length === 0);
        void onIncomingMediaFiles(queueEligible);
      }
    },
    [addExtras, onIncomingMediaFiles]
  );

  const addOutputToTray = useCallback(
    (file: File, options?: { switchToMode?: UnifiedStudioMode }) => {
      registerFiles([file], true);
      if (options?.switchToMode) {
        onSwitchStudioMode(options.switchToMode);
      }
      onToast(`Added ${file.name} to Shared Media Tray`);
    },
    [registerFiles, onSwitchStudioMode, onToast]
  );

  const removeAsset = useCallback(
    (id: string) => {
      const isQueue = queueAssets.some((a) => a.id === id);
      if (isQueue) {
        onRemoveQueueItem(id);
      } else {
        setSessionExtras((prev) => {
          const target = prev.find((p) => p.id === id);
          if (target?.previewUrl && createdUrlsRef.current.has(target.previewUrl)) {
            URL.revokeObjectURL(target.previewUrl);
            createdUrlsRef.current.delete(target.previewUrl);
          }
          return prev.filter((p) => p.id !== id);
        });
        setSelectedExtraId((curr) => (curr === id ? null : curr));
      }
    },
    [queueAssets, onRemoveQueueItem]
  );

  const clearAssets = useCallback(() => {
    const totalCount = assets.length;
    if (totalCount === 0) return;
    const prevExtras = sessionExtras;
    const hadQueue = queueAssets.length > 0;
    setSessionExtras([]);
    setSelectedExtraId(null);
    if (hadQueue) {
      onClearQueue?.();
    }
    const label = `Cleared ${totalCount} item${totalCount === 1 ? '' : 's'} from Shared Media Tray`;
    if (onShowUndoToast) {
      onShowUndoToast(label, () => {
        if (prevExtras.length > 0) setSessionExtras(prevExtras);
        if (hadQueue) onUndoClearQueue?.();
      });
    } else if (!hadQueue) {
      onToast(label);
    }
  }, [assets.length, sessionExtras, queueAssets.length, onClearQueue, onUndoClearQueue, onShowUndoToast, onToast]);

  const findCompatibleAsset = useCallback(
    (accept: SharedAssetFilter) => findCompatibleSharedAsset(assets, activeAssetId, accept),
    [assets, activeAssetId]
  );

  const findCompatibleAssets = useCallback(
    (accept: SharedAssetFilter) => assets.filter((a) => matchesAssetFilter(a, accept)),
    [assets]
  );

  const value = useMemo<SharedMediaContextValue>(
    () => ({
      assets,
      activeAssetId,
      activeAsset,
      selectAsset,
      registerFiles,
      addOutputToTray,
      removeAsset,
      clearAssets,
      findCompatibleAsset,
      findCompatibleAssets,
      switchStudioMode: onSwitchStudioMode,
    }),
    [
      assets,
      activeAssetId,
      activeAsset,
      selectAsset,
      registerFiles,
      addOutputToTray,
      removeAsset,
      clearAssets,
      findCompatibleAsset,
      findCompatibleAssets,
      onSwitchStudioMode,
    ]
  );

  return <SharedMediaContext.Provider value={value}>{children}</SharedMediaContext.Provider>;
};

export function useSharedMedia(): SharedMediaContextValue | null {
  return useContext(SharedMediaContext);
}

/**
 * Automatically hydrates a lab tool with the active compatible file from the Shared Media Tray
 * on mount or whenever the user explicitly selects a different compatible item in the tray.
 */
export function useAutoSyncSharedFile(
  filter: SharedAssetFilter,
  onReceiveFile: (file: File) => void,
  enabled = true
): {
  compatibleAsset: SharedMediaAsset | null;
  syncNow: () => void;
  registerLocalFile: (file: File) => void;
  sendOutputToTray: (file: File, switchToMode?: UnifiedStudioMode) => void;
} {
  const ctx = useSharedMedia();
  const lastSyncedKeyRef = useRef<string | null>(null);
  const onReceiveRef = useRef(onReceiveFile);
  onReceiveRef.current = onReceiveFile;

  const filterKey = JSON.stringify(filter);
  const compatibleAsset = useMemo(
    () => (ctx ? ctx.findCompatibleAsset(filter) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ctx, filterKey]
  );

  useEffect(() => {
    if (!enabled || !compatibleAsset) return;
    const key = `${compatibleAsset.id}:${compatibleAsset.name}:${compatibleAsset.size}`;
    if (lastSyncedKeyRef.current === key) return;
    lastSyncedKeyRef.current = key;
    onReceiveRef.current(compatibleAsset.file);
  }, [compatibleAsset, enabled]);

  const syncNow = useCallback(() => {
    if (!compatibleAsset) return;
    lastSyncedKeyRef.current = `${compatibleAsset.id}:${compatibleAsset.name}:${compatibleAsset.size}`;
    onReceiveRef.current(compatibleAsset.file);
  }, [compatibleAsset]);

  const registerLocalFile = useCallback(
    (file: File) => {
      if (!ctx) return;
      lastSyncedKeyRef.current = `local:${file.name}:${file.size}`;
      ctx.registerFiles([file], true);
    },
    [ctx]
  );

  const sendOutputToTray = useCallback(
    (file: File, switchToMode?: UnifiedStudioMode) => {
      ctx?.addOutputToTray(file, { switchToMode });
    },
    [ctx]
  );

  return { compatibleAsset, syncNow, registerLocalFile, sendOutputToTray };
}

export function navToolToUnifiedMode(nav: NavToolId): UnifiedStudioMode | null {
  switch (nav) {
    case 'converter':
    case 'compressor':
    case 'video':
    case 'images':
    case 'audio':
    case 'batch':
      return 'core';
    case 'gif-studio':
      return 'gif-studio';
    case 'design-lab':
      return 'design-lab';
    case 'motion-lab':
      return 'motion-lab';
    case 'audio-lab':
      return 'audio-lab';
    case 'pdf-dev-lab':
      return 'pdf-dev-lab';
    default:
      return null;
  }
}

export function unifiedModeToDefaultNav(mode: UnifiedStudioMode): NavToolId {
  switch (mode) {
    case 'core':
      return 'converter';
    case 'gif-studio':
      return 'gif-studio';
    case 'design-lab':
      return 'design-lab';
    case 'motion-lab':
      return 'motion-lab';
    case 'audio-lab':
      return 'audio-lab';
    case 'pdf-dev-lab':
      return 'pdf-dev-lab';
  }
}
