import { useState, useEffect, useRef, useCallback } from 'react';
import JSZip from 'jszip';
import {
  QueueItem,
  FileTypeCategory,
  PresetSettings,
  DEFAULT_PRESET_SETTINGS,
  detectTypeCategory,
  formatFileSize,
  getPresetLabel,
} from '../types/queue.ts';
import { HistoryEntry } from '../types/history.ts';
import {
  loadHistoryRecords,
  saveHistoryRecord,
  deleteHistoryRecord,
  clearAllHistoryRecords,
  isEphemeralPrivacyMode,
  setEphemeralPrivacyMode,
  wipeAllLocalData,
  revokeHistoryUrls,
} from '../utils/historyStorage.ts';
import {
  convertClientImage,
  calculateReductionBadge,
} from '../utils/converter.ts';
import { ffmpegManager, WasmStatus } from '../utils/ffmpegManager.ts';
import { imageWorkerPool } from '../utils/imageWorkerPool.ts';
import {
  exportFilesToDirectory,
  isDesktopRuntime,
  pickExportDirectory,
} from '../lib/runtimeAdapter.ts';
import {
  getStoredGlobalPreset,
  saveGlobalPreset,
  globalPresetToSettings,
  settingsToGlobalPreset,
  resolutionToResizeKey,
  resizeKeyToResolution,
  decodePresetRecipeFromHash,
} from '../lib/presets.ts';
import { extractFileMetadata } from '../utils/metadataExtractor.ts';
import {
  validateIncomingFile,
  buildOutputFilename,
  isAnimatedImageFile,
} from '../utils/formatCapabilities.ts';
import { generateSampleMediaFiles } from '../utils/sampleGenerator.ts';
import { applyFilenameTemplate } from '../lib/settingsStore.ts';
import { applyCompressionGoalToPreset } from '../utils/compressionEngine.ts';
import { useHistoryStack } from './useHistoryStack.ts';
import {
  canUseWebCodecsForJob,
  transcodeWithWebCodecs,
  WebCodecsFallbackError,
} from '../utils/webCodecsEngine.ts';
import {
  buildArchiveEntryPath,
  DroppedMediaFile,
  sanitizeArchiveRelativePath,
} from '../utils/folderDrop.ts';
import { decodeHeicToBitmap, isHeicFile } from '../utils/wasmImageCodecs.ts';
import { buildPresetSignature } from '../lib/studioFeedback.ts';
import {
  BatchRenameRule,
  DEFAULT_BATCH_RENAME_RULE,
  resolveBatchOutputFilename,
} from '../utils/batchRename.ts';

export type IncomingMediaInput = File | DroppedMediaFile;

export interface ConversionQueueOptions {
  filenameTemplate?: string;
  maxImageWorkers?: number;
  defaultCompressionGoal?: 'smaller' | 'balanced' | 'highest';
  defaultNormalizeAudio?: boolean;
  defaultStripMetadata?: boolean;
  preferredVideoEngine?: 'auto' | 'webcodecs' | 'ffmpeg';
}

interface PresetEditAction {
  itemId: string;
  preset: PresetSettings;
}

export function useConversionQueue(options?: ConversionQueueOptions) {
  const filenameTemplate = options?.filenameTemplate || '{name}';
  const maxImageWorkers = options?.maxImageWorkers || 4;
  const defaultCompressionGoal = options?.defaultCompressionGoal || 'balanced';
  const defaultNormalizeAudio = options?.defaultNormalizeAudio ?? false;
  const defaultStripMetadata = options?.defaultStripMetadata;
  const preferredVideoEngine = options?.preferredVideoEngine || 'auto';

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [wasmStatus, setWasmStatus] = useState<WasmStatus>('idle');
  const [wasmLoadProgress, setWasmLoadProgress] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [ephemeralMode, setEphemeralModeState] = useState<boolean>(() => isEphemeralPrivacyMode());
  const [isPaused, setIsPaused] = useState<boolean>(false);

  const [globalPreset, setGlobalPreset] = useState<PresetSettings>(() =>
    globalPresetToSettings(getStoredGlobalPreset())
  );
  const [itemPresets, setItemPresets] = useState<Record<string, PresetSettings>>({});

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [canUndoClear, setCanUndoClear] = useState(false);

  const undoQueueRef = useRef<QueueItem[] | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const isPausedRef = useRef<boolean>(false);
  const queueRef = useRef<QueueItem[]>([]);
  queueRef.current = queue;
  const gestureBaselineRef = useRef<{ itemId: string; preset: PresetSettings } | null>(null);
  const [batchRenameRule, setBatchRenameRule] = useState<BatchRenameRule>(DEFAULT_BATCH_RENAME_RULE);
  const activeRenameRuleRef = useRef<BatchRenameRule | null>(null);

  const editStack = useHistoryStack<PresetEditAction>(40);
  const [exportedSignatures, setExportedSignatures] = useState<Record<string, string>>({});
  const lastCompletedOutputRef = useRef<Map<string, string>>(new Map());
  const [lastStudioHudEvent, setLastStudioHudEvent] = useState<{
    key: number;
    label: string;
    detail?: string;
  } | null>(null);

  const emitHudEvent = useCallback((label: string, detail?: string) => {
    setLastStudioHudEvent({ key: Date.now() + Math.random(), label, detail });
  }, []);

  // Automatically record the exact format+preset signature whenever an item finishes encoding
  useEffect(() => {
    const nextUpdates: Record<string, string> = {};
    let changed = false;
    for (const item of queue) {
      if (item.status === 'completed' && item.outputUrl) {
        const prevUrl = lastCompletedOutputRef.current.get(item.id);
        if (prevUrl !== item.outputUrl) {
          lastCompletedOutputRef.current.set(item.id, item.outputUrl);
          nextUpdates[item.id] = buildPresetSignature(item.targetFormat, item.presetSettings);
          changed = true;
        }
      }
    }
    if (changed) {
      setExportedSignatures((prev) => ({ ...prev, ...nextUpdates }));
    }
  }, [queue]);

  useEffect(() => {
    imageWorkerPool.setMaxWorkers(maxImageWorkers);
  }, [maxImageWorkers]);

  const computeFormattedOutputName = useCallback(
    (sourceName: string, targetFormat: string, resolution?: string) => {
      if (filenameTemplate && filenameTemplate !== '{name}') {
        return applyFilenameTemplate(sourceName, targetFormat, filenameTemplate, resolution);
      }
      return buildOutputFilename(sourceName, targetFormat);
    },
    [filenameTemplate]
  );

  const revokeQueueUrls = (items: QueueItem[]) => {
    items.forEach((item) => {
      if (item.outputUrl && item.outputUrl.startsWith('blob:')) {
        URL.revokeObjectURL(item.outputUrl);
      }
      if (
        item.previewUrl &&
        item.previewUrl.startsWith('blob:') &&
        item.previewUrl !== item.outputUrl
      ) {
        URL.revokeObjectURL(item.previewUrl);
      }
    });
  };

  const revokeUnretainedUndoUrls = useCallback((snapshot: QueueItem[]) => {
    const activeIds = new Set(queueRef.current.map((item) => item.id));
    const orphaned = snapshot.filter((item) => !activeIds.has(item.id));
    if (orphaned.length > 0) {
      revokeQueueUrls(orphaned);
    }
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (undoQueueRef.current) {
      revokeUnretainedUndoUrls(undoQueueRef.current);
      undoQueueRef.current = null;
    }
    setToastMessage(null);
    setCanUndoClear(false);
  }, [revokeUnretainedUndoUrls]);

  const showToast = useCallback((message: string, allowUndo = false) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    if (!allowUndo && undoQueueRef.current) {
      revokeUnretainedUndoUrls(undoQueueRef.current);
      undoQueueRef.current = null;
    }
    setToastMessage(message);
    setCanUndoClear(allowUndo);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      setCanUndoClear(false);
      if (undoQueueRef.current) {
        revokeUnretainedUndoUrls(undoQueueRef.current);
        undoQueueRef.current = null;
      }
    }, allowUndo ? 5000 : 3500);
  }, [revokeUnretainedUndoUrls]);

  // Synchronize ready items with GlobalPreset changes
  useEffect(() => {
    const syncWithGlobalPreset = () => {
      const currentGlobal = getStoredGlobalPreset();
      const settings = globalPresetToSettings(currentGlobal);
      setGlobalPreset(settings);

      setQueue((prev) =>
        prev.map((item) => {
          if (item.status !== 'ready') return item;
          const resizeKey = resolutionToResizeKey(currentGlobal.targetResolution);
          const updatedSettings: PresetSettings = {
            ...(item.presetSettings || settings),
            imageQuality: currentGlobal.imageQuality,
            imageResize: resizeKey,
            videoResolution: resizeKey === 'custom' ? 'original' : (resizeKey as any),
            stripMetadata: currentGlobal.stripExif,
          };
          return {
            ...item,
            quality: currentGlobal.imageQuality,
            resolution: currentGlobal.targetResolution,
            stripExif: currentGlobal.stripExif,
            presetSettings: updatedSettings,
            preset: getPresetLabel(updatedSettings, item.typeCategory),
          };
        })
      );
    };

    syncWithGlobalPreset();
    window.addEventListener('stator_preset_changed', syncWithGlobalPreset);
    window.addEventListener('omniconvert_preset_changed', syncWithGlobalPreset);
    window.addEventListener('storage', syncWithGlobalPreset);
    return () => {
      window.removeEventListener('stator_preset_changed', syncWithGlobalPreset);
      window.removeEventListener('omniconvert_preset_changed', syncWithGlobalPreset);
      window.removeEventListener('storage', syncWithGlobalPreset);
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadHistoryRecords().then((records) => {
      if (!active) {
        revokeHistoryUrls(records);
        return;
      }
      setHistory((prev) => {
        if (prev.length > 0) revokeHistoryUrls(prev);
        return records;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubStatus = ffmpegManager.subscribe((status) => setWasmStatus(status));
    const unsubProg = ffmpegManager.subscribeLoadProgress((msg) => setWasmLoadProgress(msg));
    return () => {
      unsubStatus();
      unsubProg();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const recipe = decodePresetRecipeFromHash(window.location.hash);
    if (!recipe) return;

    const merged: PresetSettings = {
      ...DEFAULT_PRESET_SETTINGS,
      ...recipe.settings,
    };
    const newGlobal = settingsToGlobalPreset(merged);
    saveGlobalPreset(newGlobal);
    setGlobalPreset(merged);
    showToast(`Loaded shared preset: ${recipe.name || 'Creator Recipe'}`);
  }, [showToast]);

  const recordHistory = useCallback(
    (item: QueueItem, updates: Partial<QueueItem>) => {
      if (ephemeralMode) return;
      const originalBytes = item.sizeBytes || 0;
      const outputBytes = updates.outputSizeBytes || 0;
      const savingsPercent =
        originalBytes > 0 && outputBytes > 0
          ? Math.max(0, Math.round(((originalBytes - outputBytes) / originalBytes) * 100))
          : 0;

      const newRecord: HistoryEntry = {
        id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        originalName: item.name,
        convertedName:
          updates.outputName ||
          item.outputName ||
          computeFormattedOutputName(item.name, item.targetFormat, item.resolution),
        originalSizeFormatted: item.sizeFormatted,
        outputSizeFormatted: updates.outputSizeFormatted || formatFileSize(outputBytes),
        savingsPercent,
        typeCategory: item.typeCategory,
        timestamp: Date.now(),
        // Own an independent Blob URL for history so revoking a queue item's outputUrl never breaks History downloads
        outputBlobUrl: updates.outputBlob ? URL.createObjectURL(updates.outputBlob) : undefined,
        blob: updates.outputBlob,
      };

      void saveHistoryRecord(newRecord);
      setHistory((prev) => [newRecord, ...prev.filter((r) => r.id !== newRecord.id)]);
    },
    [ephemeralMode, computeFormattedOutputName]
  );

  const handleToggleEphemeralMode = useCallback(
    async (enabled: boolean) => {
      setEphemeralPrivacyMode(enabled);
      setEphemeralModeState(enabled);
      if (enabled) {
        await clearAllHistoryRecords();
        setHistory((prev) => {
          revokeHistoryUrls(prev);
          return [];
        });
        showToast('Ephemeral Privacy Mode enabled. History will not persist.');
      } else {
        showToast('Persistent IndexedDB history enabled');
      }
    },
    [showToast]
  );

  const handleDeleteHistoryEntry = useCallback(async (id: string) => {
    await deleteHistoryRecord(id);
    setHistory((prev) => {
      const removed = prev.filter((r) => r.id === id);
      if (removed.length > 0) revokeHistoryUrls(removed);
      return prev.filter((r) => r.id !== id);
    });
  }, []);

  const handleClearAllHistory = useCallback(async () => {
    await clearAllHistoryRecords();
    setHistory((prev) => {
      revokeHistoryUrls(prev);
      return [];
    });
  }, []);

  const handleWipeAllData = useCallback(async () => {
    await wipeAllLocalData();
    setHistory((prev) => {
      revokeHistoryUrls(prev);
      return [];
    });
    setEphemeralModeState(false);
    const resetGlobal = globalPresetToSettings(getStoredGlobalPreset());
    setGlobalPreset(resetGlobal);
    showToast('All local IndexedDB & browser preferences wiped');
  }, [showToast]);

  const handleFilesSelected = useCallback(
    (incomingInputs: IncomingMediaInput[], openSingleInspector = true): QueueItem[] => {
      if (!incomingInputs || incomingInputs.length === 0) return [];

      const currentGlobalPreset = getStoredGlobalPreset();
      const globalSettings = globalPresetToSettings(currentGlobalPreset);
      const acceptedItems: QueueItem[] = [];
      const rejectedReasons: string[] = [];

      for (const rawInput of incomingInputs) {
        const file = rawInput instanceof File ? rawInput : rawInput.file;
        const rawRelPath =
          rawInput instanceof File
            ? ((rawInput as any).webkitRelativePath as string | undefined)
            : rawInput.relativePath;
        const sanitizedRelPath = rawRelPath
          ? sanitizeArchiveRelativePath(rawRelPath, file.name)
          : undefined;
        const relativePath =
          sanitizedRelPath && sanitizedRelPath.includes('/') ? sanitizedRelPath : undefined;

        const validation = validateIncomingFile(file);
        if (!validation.valid) {
          rejectedReasons.push(validation.reason || `Unsupported file: ${file.name}`);
          continue;
        }

        const { typeCategory, formatBadge, defaultTarget } = detectTypeCategory(file);
        const id =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const sizeFormatted = formatFileSize(file.size);
        const resizeKey = resolutionToResizeKey(currentGlobalPreset.targetResolution);
        const stripMeta =
          typeof defaultStripMetadata === 'boolean'
            ? defaultStripMetadata
            : currentGlobalPreset.stripExif;
        const baseSettings: PresetSettings = {
          ...globalSettings,
          imageQuality: currentGlobalPreset.imageQuality,
          imageResize: resizeKey,
          videoResolution: resizeKey === 'custom' ? 'original' : (resizeKey as any),
          stripMetadata: stripMeta,
          normalizeAudio: defaultNormalizeAudio,
        };
        const smartPresetSettings = applyCompressionGoalToPreset(
          baseSettings,
          defaultCompressionGoal,
          typeCategory
        );

        const isHeic = isHeicFile(file, file.name);

        const newItemIndex = queueRef.current.length + acceptedItems.length;
        const draftItem: QueueItem = {
          id,
          file,
          name: file.name,
          relativePath,
          sizeFormatted,
          sizeBytes: file.size,
          typeCategory,
          formatBadge,
          metadata: file.type || `${typeCategory.toUpperCase()} asset`,
          technicalTag: sizeFormatted,
          targetFormat: defaultTarget,
          quality: smartPresetSettings.imageQuality,
          resolution: currentGlobalPreset.targetResolution,
          stripExif: stripMeta,
          preset: getPresetLabel(smartPresetSettings, typeCategory),
          presetSettings: smartPresetSettings,
          status: 'ready',
          progress: 0,
          outputName: computeFormattedOutputName(file.name, defaultTarget),
          warningMessage: validation.warning,
          previewUrl:
            !isHeic && file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined,
          needsReconnect: false,
        };
        if (activeRenameRuleRef.current) {
          draftItem.outputName = resolveBatchOutputFilename(
            draftItem,
            newItemIndex,
            activeRenameRuleRef.current,
            newItemIndex + 1
          );
        }
        acceptedItems.push(draftItem);
      }

      if (rejectedReasons.length > 0) {
        showToast(rejectedReasons[0]);
      }
      if (acceptedItems.length === 0) return [];

      setQueue((prev) => [...prev, ...acceptedItems]);

      acceptedItems.forEach((item) => {
        if (!item.file) return;
        const sourceFile = item.file;
        if (isHeicFile(sourceFile, sourceFile.name)) {
          void decodeHeicToBitmap(sourceFile)
            .then(async (bmp) => {
              try {
                const canvas = document.createElement('canvas');
                canvas.width = bmp.width;
                canvas.height = bmp.height;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                ctx.drawImage(bmp, 0, 0);
                const pngBlob = await new Promise<Blob | null>((res) =>
                  canvas.toBlob(res, 'image/png')
                );
                if (!pngBlob) return;
                const previewUrl = URL.createObjectURL(pngBlob);
                setQueue((prev) => {
                  const found = prev.find((i) => i.id === item.id);
                  if (!found) {
                    URL.revokeObjectURL(previewUrl);
                    return prev;
                  }
                  if (found.previewUrl && found.previewUrl.startsWith('blob:')) {
                    URL.revokeObjectURL(found.previewUrl);
                  }
                  return prev.map((i) => (i.id === item.id ? { ...i, previewUrl } : i));
                });
              } finally {
                bmp.close();
              }
            })
            .catch(() => {});
        }
        extractFileMetadata(sourceFile).then((meta) => {
          setQueue((prev) =>
            prev.map((i) =>
              i.id === item.id
                ? {
                    ...i,
                    dimensions: meta.dimensions || i.dimensions,
                    duration: meta.duration || i.duration,
                    durationSeconds: meta.durationSeconds || i.durationSeconds,
                    technicalTag: meta.technicalTag,
                  }
                : i
            )
          );
        });
      });

      return acceptedItems;
    },
    [
      showToast,
      computeFormattedOutputName,
      defaultCompressionGoal,
      defaultNormalizeAudio,
      defaultStripMetadata,
    ]
  );

  const handleReconnectItemFile = useCallback(
    (itemId: string, file: File) => {
      const validation = validateIncomingFile(file);
      if (!validation.valid) {
        showToast(validation.reason || `Cannot reconnect unsupported file ${file.name}`);
        return;
      }
      setQueue((prev) =>
        prev.map((item) => {
          if (item.id !== itemId) return item;
          const nextPreviewUrl = file.type.startsWith('image/')
            ? URL.createObjectURL(file)
            : item.previewUrl;
          if (
            nextPreviewUrl !== item.previewUrl &&
            item.previewUrl &&
            item.previewUrl.startsWith('blob:')
          ) {
            URL.revokeObjectURL(item.previewUrl);
          }
          return {
            ...item,
            file,
            name: file.name,
            sizeBytes: file.size,
            sizeFormatted: formatFileSize(file.size),
            previewUrl: nextPreviewUrl,
            needsReconnect: false,
            errorMessage: undefined,
            status: 'ready',
          };
        })
      );
      extractFileMetadata(file).then((meta) => {
        setQueue((prev) =>
          prev.map((i) =>
            i.id === itemId
              ? {
                  ...i,
                  dimensions: meta.dimensions || i.dimensions,
                  duration: meta.duration || i.duration,
                  durationSeconds: meta.durationSeconds || i.durationSeconds,
                  technicalTag: meta.technicalTag,
                }
              : i
          )
        );
      });
      showToast(`Reconnected ${file.name}`);
    },
    [showToast]
  );

  const handleLoadSampleFiles = useCallback(async () => {
    try {
      const sampleFiles = await generateSampleMediaFiles();
      const items = handleFilesSelected(sampleFiles, false);
      showToast('Loaded 3 local sample files (PNG & WAV)');
      return items;
    } catch (err: any) {
      showToast(err?.message || 'Unable to synthesize sample files');
      return [];
    }
  }, [handleFilesSelected, showToast]);

  const handleRemoveItem = useCallback((id: string) => {
    const controller = abortControllersRef.current.get(id);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(id);
    }
    const snapshot = queueRef.current;
    const target = snapshot.find((i) => i.id === id);
    if (!target) return;
    if (undoQueueRef.current) {
      revokeUnretainedUndoUrls(undoQueueRef.current);
    }
    undoQueueRef.current = snapshot;
    setQueue((prev) => prev.filter((item) => item.id !== id));
    showToast(`Removed ${target.name} from queue`, true);
  }, [revokeUnretainedUndoUrls, showToast]);

  const handleReorderItem = useCallback((id: string, direction: 'up' | 'down') => {
    setQueue((prev) => {
      const idx = prev.findIndex((i) => i.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  }, []);

  const handleReorderQueue = useCallback((nextQueue: QueueItem[]) => {
    setQueue(nextQueue);
  }, []);

  const handleClearQueue = useCallback(() => {
    if (queueRef.current.length === 0) return;
    abortControllersRef.current.forEach((c) => c.abort());
    abortControllersRef.current.clear();

    if (undoQueueRef.current) {
      revokeUnretainedUndoUrls(undoQueueRef.current);
    }
    const snapshot = queueRef.current;
    undoQueueRef.current = snapshot;
    setQueue([]);
    editStack.clearHistory();
    showToast(
      `Cleared ${snapshot.length} item${snapshot.length === 1 ? '' : 's'} from queue`,
      true
    );
  }, [showToast, editStack, revokeUnretainedUndoUrls]);

  const handleUndoClearQueue = useCallback(() => {
    if (!undoQueueRef.current) return;
    setQueue(undoQueueRef.current);
    undoQueueRef.current = null;
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(null);
    setCanUndoClear(false);
  }, []);

  const handleUpdateTargetFormat = useCallback(
    (id: string, targetFormat: string) => {
      setQueue((prev) =>
        prev.map((item, idx) => {
          if (item.id !== id) return item;
          const nextItem = { ...item, targetFormat };
          return {
            ...nextItem,
            outputName: activeRenameRuleRef.current
              ? resolveBatchOutputFilename(nextItem, idx, activeRenameRuleRef.current, prev.length)
              : computeFormattedOutputName(item.name, targetFormat, item.resolution),
          };
        })
      );
    },
    [computeFormattedOutputName]
  );

  const handleBatchUpdateFormat = useCallback(
    (category: FileTypeCategory, targetFormat: string) => {
      let count = 0;
      setQueue((prev) =>
        prev.map((item, idx) => {
          if (item.typeCategory !== category || item.status !== 'ready') return item;
          count += 1;
          const nextItem = { ...item, targetFormat };
          return {
            ...nextItem,
            outputName: activeRenameRuleRef.current
              ? resolveBatchOutputFilename(nextItem, idx, activeRenameRuleRef.current, prev.length)
              : computeFormattedOutputName(item.name, targetFormat, item.resolution),
          };
        })
      );
      if (count > 0) {
        showToast(`Updated ${count} ${category} file${count === 1 ? '' : 's'} to ${targetFormat}`);
      }
    },
    [showToast, computeFormattedOutputName]
  );

  const handleApplyBatchRename = useCallback(
    (rule: BatchRenameRule) => {
      setBatchRenameRule(rule);
      activeRenameRuleRef.current = rule;
      const count = queueRef.current.length;
      setQueue((prev) =>
        prev.map((item, idx) => ({
          ...item,
          outputName: resolveBatchOutputFilename(item, idx, rule, prev.length),
        }))
      );
      if (count > 0) {
        emitHudEvent('Batch Rename', `${count} ${count === 1 ? 'file' : 'files'}`);
        showToast(`Applied rename rules to ${count} ${count === 1 ? 'file' : 'files'}`);
      }
    },
    [emitHudEvent, showToast]
  );

  const handleBulkSetFormatForItems = useCallback(
    (ids: string[], targetFormat: string) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      let updated = 0;
      setQueue((prev) =>
        prev.map((item, idx) => {
          if (!idSet.has(item.id)) return item;
          updated += 1;
          const nextItem = { ...item, targetFormat };
          return {
            ...nextItem,
            outputName: activeRenameRuleRef.current
              ? resolveBatchOutputFilename(nextItem, idx, activeRenameRuleRef.current, prev.length)
              : computeFormattedOutputName(item.name, targetFormat, item.resolution),
          };
        })
      );
      if (updated > 0) {
        showToast(`Set format to ${targetFormat} for ${updated} selected ${updated === 1 ? 'file' : 'files'}`);
      }
    },
    [computeFormattedOutputName, showToast]
  );

  const handleApplyPresetToSelectedItems = useCallback(
    (sourceItemId: string, targetIds: string[]) => {
      const source = queueRef.current.find((i) => i.id === sourceItemId);
      if (!source || targetIds.length === 0) return;
      const sourcePreset = itemPresets[source.id] || source.presetSettings || globalPreset;
      const targetSet = new Set(targetIds);
      let count = 0;

      setQueue((prev) =>
        prev.map((item, idx) => {
          if (
            !targetSet.has(item.id) ||
            item.id === source.id ||
            item.typeCategory !== source.typeCategory
          ) {
            return item;
          }
          count += 1;
          const copied: PresetSettings = {
            ...sourcePreset,
            trimStart: item.presetSettings?.trimStart ?? 0,
            trimEnd: item.presetSettings?.trimEnd,
          };
          const nextItem: QueueItem = {
            ...item,
            targetFormat: source.targetFormat,
            presetSettings: copied,
            preset: getPresetLabel(copied, item.typeCategory),
            quality: copied.imageQuality,
            resolution: resizeKeyToResolution(
              item.typeCategory === 'video' ? copied.videoResolution : copied.imageResize
            ),
            stripExif: copied.stripMetadata,
          };
          return {
            ...nextItem,
            outputName: activeRenameRuleRef.current
              ? resolveBatchOutputFilename(nextItem, idx, activeRenameRuleRef.current, prev.length)
              : computeFormattedOutputName(item.name, source.targetFormat, source.resolution),
          };
        })
      );

      if (count > 0) {
        showToast(
          `Applied active preset to ${count} selected ${source.typeCategory} ${count === 1 ? 'file' : 'files'}`
        );
      } else {
        showToast(`No other matching ${source.typeCategory} files in current selection.`);
      }
    },
    [computeFormattedOutputName, globalPreset, itemPresets, showToast]
  );

  const handleRemoveSelected = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      ids.forEach((id) => {
        const controller = abortControllersRef.current.get(id);
        if (controller) {
          controller.abort();
          abortControllersRef.current.delete(id);
        }
      });
      const snapshot = queueRef.current;
      if (undoQueueRef.current) {
        revokeUnretainedUndoUrls(undoQueueRef.current);
      }
      undoQueueRef.current = snapshot;
      setQueue((prev) => prev.filter((item) => !idSet.has(item.id)));
      showToast(`Removed ${ids.length} selected ${ids.length === 1 ? 'file' : 'files'}`, true);
    },
    [revokeUnretainedUndoUrls, showToast]
  );

  const writeItemPresetState = useCallback((id: string, settings: PresetSettings) => {
    setItemPresets((prev) => ({ ...prev, [id]: settings }));
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              presetSettings: settings,
              preset: getPresetLabel(settings, item.typeCategory),
              quality: settings.imageQuality,
              resolution: resizeKeyToResolution(
                item.typeCategory === 'video' ? settings.videoResolution : settings.imageResize
              ),
              stripExif: settings.stripMetadata,
            }
          : item
      )
    );
  }, []);

  const applyPresetMutation = useCallback(
    (id: string, settings: PresetSettings, pushToUndo: boolean, label: string = 'Edit preset') => {
      const existingItem = queueRef.current.find((i) => i.id === id);
      if (pushToUndo && existingItem) {
        const beforePreset =
          gestureBaselineRef.current?.itemId === id
            ? gestureBaselineRef.current.preset
            : itemPresets[id] || existingItem.presetSettings || globalPreset;
        gestureBaselineRef.current = null;
        // Fast preset diff that avoids JSON.stringify on multi-MB watermark logoDataUrl blobs
        const hasChanged = (() => {
          if (beforePreset === settings) return false;
          const beforeLogo = beforePreset.watermark?.logoDataUrl;
          const afterLogo = settings.watermark?.logoDataUrl;
          if (beforeLogo !== afterLogo) return true;
          const stripLogo = (p: PresetSettings) =>
            p.watermark?.logoDataUrl
              ? { ...p, watermark: { ...p.watermark, logoDataUrl: `len:${p.watermark.logoDataUrl.length}` } }
              : p;
          return JSON.stringify(stripLogo(beforePreset)) !== JSON.stringify(stripLogo(settings));
        })();
        if (hasChanged) {
          editStack.pushSnapshot(
            label,
            { itemId: id, preset: beforePreset },
            { itemId: id, preset: settings }
          );
        }
      }

      writeItemPresetState(id, settings);
    },
    [editStack, globalPreset, itemPresets, writeItemPresetState]
  );

  /**
   * Live preview mutation for continuous slider / crop pointer drags.
   * Captures the pre-gesture baseline once without polluting the undo stack.
   */
  const handlePreviewPresetSettings = useCallback(
    (id: string, settings: PresetSettings) => {
      if (!gestureBaselineRef.current || gestureBaselineRef.current.itemId !== id) {
        const existingItem = queueRef.current.find((i) => i.id === id);
        const baseline = itemPresets[id] || existingItem?.presetSettings || globalPreset;
        gestureBaselineRef.current = { itemId: id, preset: baseline };
      }
      writeItemPresetState(id, settings);
    },
    [globalPreset, itemPresets, writeItemPresetState]
  );

  /**
   * Commits an in-progress slider or crop drag as a single atomic undo entry.
   */
  const handleCommitPresetGesture = useCallback(
    (id: string, settings: PresetSettings, label: string = 'Studio adjustment') => {
      applyPresetMutation(id, settings, true, label);
    },
    [applyPresetMutation]
  );

  const handleUpdatePresetSettings = useCallback(
    (id: string, settings: PresetSettings, label: string = 'Studio adjustment') => {
      applyPresetMutation(id, settings, true, label);
    },
    [applyPresetMutation]
  );

  const handleApplyPresetToCategory = useCallback(
    (sourceItemId: string) => {
      const source = queueRef.current.find((i) => i.id === sourceItemId);
      if (!source) return;
      const sourcePreset = itemPresets[source.id] || source.presetSettings || globalPreset;
      let count = 0;

      setQueue((prev) =>
        prev.map((item) => {
          if (item.id === source.id || item.typeCategory !== source.typeCategory || item.status !== 'ready') {
            return item;
          }
          count += 1;
          const copied: PresetSettings = {
            ...sourcePreset,
            // Preserve each item's own trim markers when syncing across clips
            trimStart: item.presetSettings?.trimStart ?? 0,
            trimEnd: item.presetSettings?.trimEnd,
          };
          return {
            ...item,
            targetFormat: source.targetFormat,
            outputName: computeFormattedOutputName(item.name, source.targetFormat, source.resolution),
            presetSettings: copied,
            preset: getPresetLabel(copied, item.typeCategory),
            quality: copied.imageQuality,
            resolution: resizeKeyToResolution(
              item.typeCategory === 'video' ? copied.videoResolution : copied.imageResize
            ),
            stripExif: copied.stripMetadata,
          };
        })
      );

      if (count > 0) {
        showToast(
          `Applied ${source.name}'s format & settings to ${count} other ${source.typeCategory} file${
            count === 1 ? '' : 's'
          }`
        );
      } else {
        showToast(`No other ready ${source.typeCategory} files in queue to update.`);
      }
    },
    [computeFormattedOutputName, globalPreset, itemPresets, showToast]
  );

  const handleUndoEdit = useCallback(() => {
    gestureBaselineRef.current = null;
    const entry = editStack.undo();
    if (!entry) return;
    applyPresetMutation(entry.before.itemId, entry.before.preset, false);
    emitHudEvent('Undid', entry.label);
    showToast(`Undid: ${entry.label}`);
  }, [editStack, applyPresetMutation, emitHudEvent, showToast]);

  const handleRedoEdit = useCallback(() => {
    gestureBaselineRef.current = null;
    const entry = editStack.redo();
    if (!entry) return;
    applyPresetMutation(entry.after.itemId, entry.after.preset, false);
    emitHudEvent('Redid', entry.label);
    showToast(`Redid: ${entry.label}`);
  }, [editStack, applyPresetMutation, emitHudEvent, showToast]);

  const handleJumpToPastEdit = useCallback(
    (targetIndex: number) => {
      gestureBaselineRef.current = null;
      const undone = editStack.jumpToPastIndex(targetIndex);
      if (undone.length === 0) return;
      for (const snap of undone) {
        applyPresetMutation(snap.before.itemId, snap.before.preset, false);
      }
      const msg =
        targetIndex < 0
          ? 'Reverted to original state'
          : `Jumped back ${undone.length} step${undone.length === 1 ? '' : 's'}`;
      emitHudEvent('History', msg);
      showToast(msg);
    },
    [editStack, applyPresetMutation, emitHudEvent, showToast]
  );

  const handleJumpToFutureEdit = useCallback(
    (targetIndex: number) => {
      gestureBaselineRef.current = null;
      const redone = editStack.jumpToFutureIndex(targetIndex);
      if (redone.length === 0) return;
      for (const snap of redone) {
        applyPresetMutation(snap.after.itemId, snap.after.preset, false);
      }
      const msg = `Restored ${redone.length} edit${redone.length === 1 ? '' : 's'}`;
      emitHudEvent('History', msg);
      showToast(msg);
    },
    [editStack, applyPresetMutation, emitHudEvent, showToast]
  );

  const handleApplyPreset = useCallback(
    (settings: PresetSettings, itemId: string | null) => {
      if (itemId === null) {
        const newGlobal = settingsToGlobalPreset(settings);
        saveGlobalPreset(newGlobal);
        setGlobalPreset(settings);

        setQueue((prev) =>
          prev.map((item) => {
            if (item.status !== 'ready') return item;
            const resizeKey = resolutionToResizeKey(newGlobal.targetResolution);
            const updatedSettings: PresetSettings = {
              ...(item.presetSettings || settings),
              ...settings,
              imageQuality: newGlobal.imageQuality,
              imageResize: resizeKey,
              videoResolution:
                settings.videoResolution || (resizeKey === 'custom' ? 'original' : (resizeKey as any)),
              stripMetadata: newGlobal.stripExif,
            };
            return {
              ...item,
              quality: newGlobal.imageQuality,
              resolution: newGlobal.targetResolution,
              stripExif: newGlobal.stripExif,
              presetSettings: updatedSettings,
              preset: getPresetLabel(updatedSettings, item.typeCategory),
            };
          })
        );

        showToast('Global preset applied');
      } else {
        handleUpdatePresetSettings(itemId, settings, 'Apply preset');
        showToast('Preset applied');
      }
    },
    [handleUpdatePresetSettings, showToast]
  );

  const handleSplitItemSegment = useCallback(
    (itemId: string, splitSec: number) => {
      const target = queueRef.current.find((i) => i.id === itemId);
      if (!target || !target.durationSeconds || splitSec <= 0.2 || splitSec >= target.durationSeconds - 0.2) {
        showToast('Move the playhead cleanly inside the clip before splitting.');
        return;
      }
      const roundedSplit = Number(splitSec.toFixed(2));
      const basePreset = target.presetSettings || globalPreset;
      const origStart = basePreset.trimStart ?? 0;
      const origEnd = basePreset.trimEnd ?? target.durationSeconds;
      if (roundedSplit <= origStart + 0.1 || roundedSplit >= origEnd - 0.1) {
        showToast('Split point must lie between current In and Out trim markers.');
        return;
      }

      const part1Preset: PresetSettings = { ...basePreset, trimStart: origStart, trimEnd: roundedSplit };
      const part2Preset: PresetSettings = { ...basePreset, trimStart: roundedSplit, trimEnd: origEnd };
      const stem = target.name.replace(/\.[^/.]+$/, '');
      const ext = target.name.split('.').pop() || 'mp4';

      const secondClip: QueueItem = {
        ...target,
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${stem}_part2.${ext}`,
        outputName: computeFormattedOutputName(`${stem}_part2.${ext}`, target.targetFormat, target.resolution),
        presetSettings: part2Preset,
        preset: getPresetLabel(part2Preset, target.typeCategory),
        status: 'ready',
        progress: 0,
        outputBlob: undefined,
        outputUrl: undefined,
      };

      setQueue((prev) => {
        const idx = prev.findIndex((i) => i.id === itemId);
        if (idx === -1) return prev;
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          name: `${stem}_part1.${ext}`,
          outputName: computeFormattedOutputName(`${stem}_part1.${ext}`, target.targetFormat, target.resolution),
          presetSettings: part1Preset,
          preset: getPresetLabel(part1Preset, target.typeCategory),
        };
        updated.splice(idx + 1, 0, secondClip);
        return updated;
      });
      showToast(`Split clip at ${roundedSplit.toFixed(1)}s into 2 non-destructive parts`);
    },
    [globalPreset, computeFormattedOutputName, showToast]
  );

  const handleMergeClips = useCallback(
    async (itemIds: string[], mode: 'video' | 'audio', targetFormat: string) => {
      const files = itemIds
        .map((id) => queueRef.current.find((i) => i.id === id)?.file)
        .filter((f): f is File => Boolean(f));
      if (files.length < 2) {
        showToast('Select at least 2 active files in memory to merge.');
        return null;
      }
      const res = await ffmpegManager.mergeMediaClips(files, mode, targetFormat);
      const mergedFile = new File([res.blob], res.outputName, { type: res.blob.type });
      handleFilesSelected([mergedFile], true);
      showToast(`Merged ${files.length} clips into ${res.outputName}`);
      return res;
    },
    [handleFilesSelected, showToast]
  );

  const handleReplaceVideoAudio = useCallback(
    async (itemId: string, audioFile: File) => {
      const target = queueRef.current.find((i) => i.id === itemId);
      if (!target || !target.file || target.typeCategory !== 'video') {
        showToast('Select a video with source media loaded to replace audio.');
        return;
      }
      const out = await ffmpegManager.replaceVideoAudio(target.file, audioFile, 'MP4');
      const { badge } = calculateReductionBadge(target.file.size, out.sizeBytes);
      setQueue((prev) =>
        prev.map((i) => {
          if (i.id !== itemId) return i;
          if (i.outputUrl && i.outputUrl.startsWith('blob:') && i.outputUrl !== out.url) {
            URL.revokeObjectURL(i.outputUrl);
          }
          return {
            ...i,
            status: 'completed',
            progress: 100,
            outputBlob: out.blob,
            outputUrl: out.url,
            outputName: out.outputName,
            outputSizeBytes: out.sizeBytes,
            outputSizeFormatted: formatFileSize(out.sizeBytes),
            reductionBadge: badge,
          };
        })
      );
      showToast(`Replaced audio track on ${target.name}`);
    },
    [showToast]
  );

  const processItemConversion = useCallback(
    async (item: QueueItem, signal: AbortSignal): Promise<Partial<QueueItem>> => {
      if (!item.file) {
        return {
          status: 'error',
          progress: 0,
          needsReconnect: true,
          errorMessage: 'Source media is not cached locally. Use Reconnect Source File to attach it.',
        };
      }

      const effectivePreset = item.presetSettings || itemPresets[item.id] || globalPreset;
      const itemIdx = Math.max(0, queueRef.current.findIndex((q) => q.id === item.id));
      const outName = activeRenameRuleRef.current
        ? resolveBatchOutputFilename(
            item,
            itemIdx,
            activeRenameRuleRef.current,
            queueRef.current.length
          )
        : computeFormattedOutputName(item.name, item.targetFormat, item.resolution);

      if (item.typeCategory === 'image') {
        const cleanFmt = item.targetFormat.toUpperCase().split(' ')[0];
        const wantsFfmpegAnimationRoute =
          ['GIF', 'APNG', 'MP4', 'WEBM'].includes(cleanFmt) ||
          (await isAnimatedImageFile(item.file));

        if (wantsFfmpegAnimationRoute && ['GIF', 'APNG', 'WEBP', 'AVIF', 'MP4', 'WEBM'].includes(cleanFmt)) {
          try {
            const reportProgress = (
              progress: number,
              telemetry?: { speed?: string; eta?: string; workers?: number }
            ) => {
              if (signal.aborted) return;
              setQueue((prev) =>
                prev.map((i) =>
                  i.id === item.id && i.status === 'converting'
                    ? {
                        ...i,
                        progress,
                        speed: telemetry?.speed || i.speed,
                        eta: telemetry?.eta || i.eta,
                        workers: telemetry?.workers || i.workers,
                      }
                    : i
                )
              );
            };
            const res = await ffmpegManager.transcodeMedia(
              item.file,
              cleanFmt,
              reportProgress,
              effectivePreset,
              signal,
              item.durationSeconds
            );
            const engineUsed: QueueItem['engineUsed'] =
              ffmpegManager.getCoreVariant() === 'mt' ? 'ffmpeg-mt' : 'ffmpeg-st';
            return {
              status: 'completed',
              progress: 100,
              outputBlob: res.blob,
              outputUrl: res.url,
              outputName: outName,
              outputSizeBytes: res.sizeBytes,
              outputSizeFormatted: formatFileSize(res.sizeBytes),
              reductionBadge: res.reductionBadge,
              conversionTime: res.duration,
              streamMetadata: res.streamMetadata,
              workers: ffmpegManager.getAllocatedThreads(),
              engineUsed,
              codecDetail: `${cleanFmt} (FFmpeg WASM)`,
              errorMessage: undefined,
            };
          } catch (err: any) {
            if (err?.name === 'AbortError' || signal.aborted) {
              return { status: 'ready', progress: 0, speed: undefined, eta: undefined };
            }
            return {
              status: 'error',
              errorMessage: err?.message || `Failed to encode animated ${cleanFmt}.`,
              progress: 0,
            };
          }
        }

        try {
          const startedAt = performance.now();
          const result = await convertClientImage(
            item.file,
            item.targetFormat,
            effectivePreset,
            signal,
            item.id
          );
          const { badge } = calculateReductionBadge(item.file.size, result.sizeBytes);
          const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
          const engineUsed = result.engineUsed || 'canvas';
          if (engineUsed === 'wasm-codec') {
            ffmpegManager.pushEngineLog(
              'codec',
              'info',
              `Encoded ${outName} (${formatFileSize(result.sizeBytes)}) via self-hosted WASM image codec in ${elapsedSec}s`
            );
          }

          return {
            status: 'completed',
            progress: 100,
            outputBlob: result.blob,
            outputUrl: result.url,
            outputName: outName,
            outputSizeBytes: result.sizeBytes,
            outputSizeFormatted: formatFileSize(result.sizeBytes),
            reductionBadge: badge,
            outputDimensions: `${result.width} × ${result.height}`,
            conversionTime: `${elapsedSec}s`,
            workers: 1,
            engineUsed,
            codecDetail:
              engineUsed === 'wasm-codec'
                ? `${item.targetFormat} (WASM Codec)`
                : `${item.targetFormat} (OffscreenCanvas)`,
            errorMessage: undefined,
          };
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal.aborted) {
            return { status: 'ready', progress: 0, speed: undefined, eta: undefined };
          }
          return {
            status: 'error',
            errorMessage: err?.message || 'Failed to encode image output.',
            progress: 0,
          };
        }
      }

      if (item.typeCategory === 'video' || item.typeCategory === 'audio') {
        const reportProgress = (
          progress: number,
          telemetry?: { speed?: string; eta?: string; workers?: number }
        ) => {
          if (signal.aborted) return;
          setQueue((prev) =>
            prev.map((i) =>
              i.id === item.id && i.status === 'converting'
                ? {
                    ...i,
                    progress,
                    speed: telemetry?.speed || i.speed,
                    eta: telemetry?.eta || i.eta,
                    workers: telemetry?.workers || i.workers,
                  }
                : i
            )
          );
        };

        try {
          let transcodeResult: Awaited<ReturnType<typeof ffmpegManager.transcodeMedia>> | null =
            null;
          let engineUsed: QueueItem['engineUsed'] =
            ffmpegManager.getCoreVariant() === 'mt' ? 'ffmpeg-mt' : 'ffmpeg-st';

          if (item.typeCategory === 'video') {
            const wcCheck = canUseWebCodecsForJob(
              item.targetFormat,
              effectivePreset,
              preferredVideoEngine
            );
            if (wcCheck.eligible) {
              try {
                const wcResult = await transcodeWithWebCodecs(
                  item.file,
                  item.targetFormat,
                  reportProgress,
                  effectivePreset,
                  signal,
                  item.durationSeconds
                );
                transcodeResult = wcResult;
                engineUsed = 'webcodecs';
              } catch (wcErr: any) {
                if (wcErr?.name === 'AbortError' || signal.aborted) {
                  throw wcErr;
                }
                if (!(wcErr instanceof WebCodecsFallbackError)) {
                  ffmpegManager.pushEngineLog(
                    'webcodecs',
                    'warn',
                    `WebCodecs skipped (${wcErr?.message || 'unknown error'}); falling back to FFmpeg WASM.`
                  );
                }
              }
            }
          }

          if (!transcodeResult) {
            transcodeResult = await ffmpegManager.transcodeMedia(
              item.file,
              item.targetFormat,
              reportProgress,
              effectivePreset,
              signal,
              item.durationSeconds
            );
            engineUsed = ffmpegManager.getCoreVariant() === 'mt' ? 'ffmpeg-mt' : 'ffmpeg-st';
          }

          return {
            status: 'completed',
            progress: 100,
            outputBlob: transcodeResult.blob,
            outputUrl: transcodeResult.url,
            outputName: outName || transcodeResult.outputName,
            outputSizeBytes: transcodeResult.sizeBytes,
            outputSizeFormatted: formatFileSize(transcodeResult.sizeBytes),
            reductionBadge: transcodeResult.reductionBadge,
            conversionTime: transcodeResult.duration,
            streamMetadata: transcodeResult.streamMetadata,
            engineUsed,
            codecDetail:
              engineUsed === 'webcodecs'
                ? `${item.targetFormat} (WebCodecs)`
                : item.targetFormat.toUpperCase().includes('MP4')
                ? `H.264 / AAC (${effectivePreset.videoBitrate.toUpperCase()})`
                : `${item.targetFormat} Engine`,
            errorMessage: undefined,
          };
        } catch (err: any) {
          if (err?.name === 'AbortError' || signal.aborted) {
            return { status: 'ready', progress: 0, speed: undefined, eta: undefined };
          }
          return {
            status: 'error',
            errorMessage: err?.message || 'Failed to transcode media stream.',
            progress: 0,
          };
        }
      }

      return {
        status: 'error',
        progress: 0,
        errorMessage: `Unsupported media category "${item.typeCategory}".`,
      };
    },
    [globalPreset, itemPresets, computeFormattedOutputName, preferredVideoEngine]
  );

  const runSingleItem = useCallback(
    async (
      id: string,
      overrideFormat?: string,
      overrideSettings?: PresetSettings
    ) => {
      if (overrideSettings) {
        setItemPresets((prev) => ({ ...prev, [id]: overrideSettings }));
      }

      const existing = queueRef.current.find((i) => i.id === id);
      if (!existing) return;

      const targetFormat = overrideFormat || existing.targetFormat;
      const presetSettings = overrideSettings || existing.presetSettings || globalPreset;
      const existingIdx = Math.max(0, queueRef.current.findIndex((q) => q.id === id));
      const previewNextItem: QueueItem = { ...existing, targetFormat, presetSettings };
      const updatedItem: QueueItem = {
        ...existing,
        targetFormat,
        presetSettings,
        preset: getPresetLabel(presetSettings, existing.typeCategory),
        outputName: activeRenameRuleRef.current
          ? resolveBatchOutputFilename(
              previewNextItem,
              existingIdx,
              activeRenameRuleRef.current,
              queueRef.current.length
            )
          : computeFormattedOutputName(existing.name, targetFormat, existing.resolution),
        status: 'converting',
        errorMessage: undefined,
        progress: existing.typeCategory === 'image' ? 25 : 5,
        speed: 'Starting...',
        eta: 'Calculating...',
        workers:
          existing.typeCategory === 'image'
            ? 1
            : ffmpegManager.getAllocatedThreads(),
      };

      const controller = new AbortController();
      abortControllersRef.current.set(id, controller);

      setQueue((prev) => prev.map((i) => (i.id === id ? updatedItem : i)));

      const updates = await processItemConversion(updatedItem, controller.signal);
      abortControllersRef.current.delete(id);

      setQueue((prev) => {
        const exists = prev.some((i) => i.id === id);
        if (!exists) {
          if (updates.outputUrl && updates.outputUrl.startsWith('blob:')) {
            URL.revokeObjectURL(updates.outputUrl);
          }
          return prev;
        }
        return prev.map((i) => {
          if (i.id !== id) return i;
          if (
            updates.outputUrl &&
            i.outputUrl &&
            i.outputUrl.startsWith('blob:') &&
            i.outputUrl !== updates.outputUrl
          ) {
            URL.revokeObjectURL(i.outputUrl);
          }
          return { ...i, ...updates };
        });
      });

      if (updates.status === 'completed') {
        recordHistory(updatedItem, updates);
      }
    },
    [globalPreset, processItemConversion, recordHistory, computeFormattedOutputName]
  );

  const handleCancelConversion = useCallback((id: string) => {
    const controller = abortControllersRef.current.get(id);
    if (controller) {
      controller.abort();
      abortControllersRef.current.delete(id);
    }
    imageWorkerPool.cancelJob(id);
    setQueue((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: 'ready', progress: 0, speed: undefined, eta: undefined }
          : item
      )
    );
  }, []);

  const handleTogglePause = useCallback(() => {
    isPausedRef.current = !isPausedRef.current;
    setIsPaused(isPausedRef.current);
  }, []);

  const handleConvertAll = useCallback(async () => {
    isPausedRef.current = false;
    setIsPaused(false);

    const pending = queueRef.current.filter(
      (item) => (item.status === 'ready' || item.status === 'error') && !item.needsReconnect
    );
    if (pending.length === 0) return;

    const imageItems = pending.filter((i) => i.typeCategory === 'image');
    const avItems = pending.filter((i) => i.typeCategory !== 'image');

    const concurrency = imageWorkerPool.getPoolSize();
    let imageIdx = 0;
    const runNextImage = async (): Promise<void> => {
      while (imageIdx < imageItems.length) {
        if (isPausedRef.current) return;
        const item = imageItems[imageIdx++];
        await runSingleItem(item.id);
      }
    };

    if (imageItems.length > 0) {
      await Promise.all(
        Array.from({ length: Math.min(concurrency, imageItems.length) }, () => runNextImage())
      );
    }

    for (const item of avItems) {
      if (isPausedRef.current) break;
      await runSingleItem(item.id);
    }
  }, [runSingleItem]);

  const handleConvertSelected = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      isPausedRef.current = false;
      setIsPaused(false);
      const idSet = new Set(ids);
      const pending = queueRef.current.filter(
        (item) =>
          idSet.has(item.id) &&
          (item.status === 'ready' || item.status === 'error') &&
          !item.needsReconnect
      );
      if (pending.length === 0) return;

      const imageItems = pending.filter((i) => i.typeCategory === 'image');
      const avItems = pending.filter((i) => i.typeCategory !== 'image');

      const concurrency = imageWorkerPool.getPoolSize();
      let imageIdx = 0;
      const runNextImage = async (): Promise<void> => {
        while (imageIdx < imageItems.length) {
          if (isPausedRef.current) return;
          const item = imageItems[imageIdx++];
          await runSingleItem(item.id);
        }
      };

      if (imageItems.length > 0) {
        await Promise.all(
          Array.from({ length: Math.min(concurrency, imageItems.length) }, () => runNextImage())
        );
      }

      for (const item of avItems) {
        if (isPausedRef.current) break;
        await runSingleItem(item.id);
      }
    },
    [runSingleItem]
  );

  const exportOutputsZip = useCallback(
    async (itemIds?: string[], preserveFolderStructure = true) => {
      const candidates = queueRef.current.filter(
        (i) => i.status === 'completed' && i.outputBlob && (!itemIds || itemIds.includes(i.id))
      );
      if (candidates.length === 0) {
        showToast('No completed exports ready to bundle.');
        return;
      }
      const zip = new JSZip();
      const usedPaths = new Set<string>();
      for (const item of candidates) {
        const leafName = item.outputName || computeFormattedOutputName(item.name, item.targetFormat);
        let entryPath = buildArchiveEntryPath(leafName, item.relativePath, preserveFolderStructure);
        if (usedPaths.has(entryPath)) {
          const dotIdx = entryPath.lastIndexOf('.');
          const base = dotIdx > 0 ? entryPath.slice(0, dotIdx) : entryPath;
          const ext = dotIdx > 0 ? entryPath.slice(dotIdx) : '';
          let counter = 2;
          while (usedPaths.has(`${base}_${counter}${ext}`)) counter += 1;
          entryPath = `${base}_${counter}${ext}`;
        }
        usedPaths.add(entryPath);
        zip.file(entryPath, await item.outputBlob!.arrayBuffer());
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stator_exports_${candidates.length}_files.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Exported ${candidates.length} file${candidates.length === 1 ? '' : 's'} as ZIP`);
    },
    [computeFormattedOutputName, showToast]
  );

  const exportOutputsToFolder = useCallback(
    async (itemIds?: string[], preserveFolderStructure = true) => {
      const candidates = queueRef.current.filter(
        (i) => i.status === 'completed' && i.outputBlob && (!itemIds || itemIds.includes(i.id))
      );
      if (candidates.length === 0) {
        showToast('No completed exports ready to save.');
        return;
      }

      if (isDesktopRuntime()) {
        try {
          const dir = await pickExportDirectory();
          if (!dir) return;
          const filesToWrite = await Promise.all(
            candidates.map(async (item) => {
              const leafName = item.outputName || computeFormattedOutputName(item.name, item.targetFormat);
              const bytes = new Uint8Array(await item.outputBlob!.arrayBuffer());
              return { filename: leafName, bytes };
            })
          );
          const result = await exportFilesToDirectory(dir, filesToWrite);
          showToast(
            `Saved ${result.writtenCount} converted file${result.writtenCount === 1 ? '' : 's'} to ${dir}`
          );
          return;
        } catch (err: any) {
          showToast(err?.message || 'Native folder write failed. Falling back to ZIP download.');
          await exportOutputsZip(itemIds, preserveFolderStructure);
          return;
        }
      }

      const picker = (window as any).showDirectoryPicker;
      if (typeof picker !== 'function') {
        showToast('Directory Picker unavailable in this browser. Packaging ZIP instead.');
        await exportOutputsZip(itemIds, preserveFolderStructure);
        return;
      }

      try {
        const rootHandle = await picker({ mode: 'readwrite' });
        for (const item of candidates) {
          const leafName = item.outputName || computeFormattedOutputName(item.name, item.targetFormat);
          const entryPath = buildArchiveEntryPath(leafName, item.relativePath, preserveFolderStructure);
          const segments = entryPath.split('/').filter(Boolean);
          let targetDir = rootHandle;
          for (let s = 0; s < segments.length - 1; s++) {
            targetDir = await targetDir.getDirectoryHandle(segments[s], { create: true });
          }
          const finalFileName = segments[segments.length - 1] || leafName;
          const fileHandle = await targetDir.getFileHandle(finalFileName, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(item.outputBlob!);
          await writable.close();
        }
        showToast(`Saved ${candidates.length} converted file${candidates.length === 1 ? '' : 's'} to folder`);
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        showToast('Folder write declined. Falling back to ZIP download.');
        await exportOutputsZip(itemIds, preserveFolderStructure);
      }
    },
    [computeFormattedOutputName, exportOutputsZip, showToast]
  );

  return {
    queue,
    setQueue,
    wasmStatus,
    wasmLoadProgress,
    history,
    ephemeralMode,
    isPaused,
    globalPreset,
    itemPresets,
    toastMessage,
    canUndoClear,
    showToast,
    dismissToast,
    canUndoEdit: editStack.canUndo,
    canRedoEdit: editStack.canRedo,
    undoEditLabel: editStack.undoLabel,
    redoEditLabel: editStack.redoLabel,
    editHistoryPast: editStack.pastEntries,
    editHistoryFuture: editStack.futureEntries,
    clearEditHistory: editStack.clearHistory,
    handleUndoEdit,
    handleRedoEdit,
    handleJumpToPastEdit,
    handleJumpToFutureEdit,
    exportedSignatures,
    lastStudioHudEvent,
    emitHudEvent,
    handleToggleEphemeralMode,
    handleDeleteHistoryEntry,
    handleClearAllHistory,
    handleWipeAllData,
    handleFilesSelected,
    handleReconnectItemFile,
    handleLoadSampleFiles,
    handleRemoveItem,
    handleReorderItem,
    handleReorderQueue,
    handleClearQueue,
    handleUndoClearQueue,
    handleUpdateTargetFormat,
    handleBatchUpdateFormat,
    batchRenameRule,
    setBatchRenameRule,
    handleApplyBatchRename,
    handleBulkSetFormatForItems,
    handleApplyPresetToSelectedItems,
    handleConvertSelected,
    handleRemoveSelected,
    handleUpdatePresetSettings,
    handlePreviewPresetSettings,
    handleCommitPresetGesture,
    handleApplyPresetToCategory,
    handleApplyPreset,
    handleSplitItemSegment,
    handleMergeClips,
    handleReplaceVideoAudio,
    handleStartConversion: runSingleItem,
    handleCancelConversion,
    handleTogglePause,
    handleConvertAll,
    exportOutputsZip,
    exportOutputsToFolder,
  };
}
