import { HistoryEntry } from '../types/history.ts';
import { HISTORY_STORE_NAME, openStatorDB } from './dbSchema.ts';

const STORAGE_KEY = 'stator_conversion_history';
const FALLBACK_STORAGE_KEY = 'omniconvert_history_v1';
const EPHEMERAL_MODE_KEY = 'stator_ephemeral_privacy';
const STORE_NAME = HISTORY_STORE_NAME;

export const HISTORY_BLOB_QUOTA_BYTES = 250 * 1024 * 1024; // 250 MB LRU cap
export const HISTORY_MAX_ENTRIES = 50;

interface StoredHistoryRow {
  id: string;
  originalName: string;
  convertedName: string;
  originalSizeFormatted: string;
  outputSizeFormatted: string;
  savingsPercent: number;
  typeCategory: HistoryEntry['typeCategory'];
  timestamp: number;
  blob?: Blob;
}

/**
 * Serializes all history write/delete/clear operations so parallel batch workers
 * never race or clobber each other's IndexedDB or localStorage records.
 */
let historyWriteQueue: Promise<void> = Promise.resolve();

function enqueueHistoryMutation(task: () => Promise<void>): Promise<void> {
  const next = historyWriteQueue.then(task, task);
  historyWriteQueue = next.catch(() => {});
  return next;
}

export function isEphemeralPrivacyMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(EPHEMERAL_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setEphemeralPrivacyMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EPHEMERAL_MODE_KEY, enabled ? 'true' : 'false');
  } catch {}
}

/**
 * Explicitly revokes Blob URLs owned by HistoryEntry records.
 */
export function revokeHistoryUrls(entries: HistoryEntry[]): void {
  for (const entry of entries) {
    if (entry.outputBlobUrl && entry.outputBlobUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(entry.outputBlobUrl);
      } catch {}
    }
  }
}

/**
 * Pure chronological LRU quota enforcement for cached history blobs.
 * Retains newest entries whose cached blobs fit inside maxBytes, evicting blob payloads from older entries.
 */
export function enforceHistoryBlobQuota(
  entries: HistoryEntry[],
  maxBytes: number = HISTORY_BLOB_QUOTA_BYTES
): { retained: HistoryEntry[]; evictedIds: string[]; totalBlobBytes: number } {
  const sorted = [...entries].sort((a, b) => b.timestamp - a.timestamp).slice(0, HISTORY_MAX_ENTRIES);
  let runningBytes = 0;
  let quotaReached = false;
  const evictedIds: string[] = [];

  const retained = sorted.map((entry) => {
    const blobSize = entry.blob ? entry.blob.size : 0;
    if (blobSize > 0 && (quotaReached || runningBytes + blobSize > maxBytes)) {
      quotaReached = true;
      evictedIds.push(entry.id);
      if (entry.outputBlobUrl && entry.outputBlobUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(entry.outputBlobUrl);
        } catch {}
      }
      return {
        ...entry,
        blob: undefined,
        outputBlobUrl: undefined,
      };
    }
    if (blobSize > 0) {
      runningBytes += blobSize;
    }
    return entry;
  });

  return { retained, evictedIds, totalBlobBytes: runningBytes };
}

function readLocalStorageMirror(): StoredHistoryRow[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r): r is StoredHistoryRow => Boolean(r && typeof r === 'object' && typeof r.id === 'string'))
      .sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

function writeLocalStorageMirror(rows: Array<Omit<StoredHistoryRow, 'blob'>>): void {
  if (typeof window === 'undefined') return;
  try {
    const mirror = rows.slice(0, HISTORY_MAX_ENTRIES).map((r) => ({
      id: r.id,
      originalName: r.originalName,
      convertedName: r.convertedName,
      originalSizeFormatted: r.originalSizeFormatted,
      outputSizeFormatted: r.outputSizeFormatted,
      savingsPercent: r.savingsPercent,
      typeCategory: r.typeCategory,
      timestamp: r.timestamp,
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mirror));
  } catch (e) {
    console.warn('Failed to save history mirror to localStorage:', e);
  }
}

async function readRawHistoryRows(db: IDBDatabase | null): Promise<StoredHistoryRow[]> {
  if (db) {
    try {
      const rows = await new Promise<StoredHistoryRow[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result || []) as StoredHistoryRow[]);
        req.onerror = () => reject(req.error);
      });
      if (rows.length > 0) return rows;
    } catch (e) {
      console.warn('Failed to read from IndexedDB:', e);
    }
  }
  return readLocalStorageMirror();
}

/**
 * Loads history records from IndexedDB or localStorage.
 * Clean empty state on first visit (never injects fake seed records).
 * Callers are responsible for revoking returned Blob URLs via revokeHistoryUrls when discarded.
 */
export async function loadHistoryRecords(): Promise<HistoryEntry[]> {
  if (isEphemeralPrivacyMode()) {
    return [];
  }

  const db = await openStatorDB();
  const rows = await readRawHistoryRows(db);
  if (rows.length === 0) return [];

  // Enforce quota BEFORE creating any Blob URLs so evicted rows never leak URLs
  const { retained } = enforceHistoryBlobQuota(
    rows.map((item) => ({
      id: item.id,
      originalName: item.originalName,
      convertedName: item.convertedName,
      originalSizeFormatted: item.originalSizeFormatted,
      outputSizeFormatted: item.outputSizeFormatted,
      savingsPercent: item.savingsPercent,
      typeCategory: item.typeCategory,
      timestamp: item.timestamp,
      blob: item.blob,
    }))
  );

  return retained.map((entry) => ({
    ...entry,
    outputBlobUrl: entry.blob ? URL.createObjectURL(entry.blob) : undefined,
  }));
}

/**
 * Computes current IndexedDB cached blob footprint from loaded entries.
 */
export function getHistoryStorageUsage(entries: HistoryEntry[]): {
  usedBytes: number;
  quotaBytes: number;
  percentUsed: number;
} {
  const usedBytes = entries.reduce((sum, entry) => sum + (entry.blob ? entry.blob.size : 0), 0);
  const percentUsed = Math.min(100, Math.round((usedBytes / HISTORY_BLOB_QUOTA_BYTES) * 100));
  return {
    usedBytes,
    quotaBytes: HISTORY_BLOB_QUOTA_BYTES,
    percentUsed,
  };
}

/**
 * Saves a single history entry incrementally while respecting Ephemeral Privacy Mode,
 * concurrency ordering, and the 250 MB LRU cache cap without allocating Blob URLs.
 */
export function saveHistoryRecord(entry: HistoryEntry): Promise<void> {
  if (isEphemeralPrivacyMode()) {
    return Promise.resolve();
  }

  return enqueueHistoryMutation(async () => {
    if (isEphemeralPrivacyMode()) return;

    const newRow: StoredHistoryRow = {
      id: entry.id,
      originalName: entry.originalName,
      convertedName: entry.convertedName,
      originalSizeFormatted: entry.originalSizeFormatted,
      outputSizeFormatted: entry.outputSizeFormatted,
      savingsPercent: entry.savingsPercent,
      typeCategory: entry.typeCategory,
      timestamp: entry.timestamp,
      blob: entry.blob || undefined,
    };

    const db = await openStatorDB();
    if (db) {
      try {
        const finalMirrorRows = await new Promise<StoredHistoryRow[]>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const getAllReq = store.getAll();

          let retainedSnapshot: StoredHistoryRow[] = [];

          getAllReq.onsuccess = () => {
            const existingRows = (getAllReq.result || []) as StoredHistoryRow[];
            const existingMap = new Map(existingRows.map((r) => [r.id, r]));

            const combined: HistoryEntry[] = [
              newRow,
              ...existingRows.filter((r) => r.id !== newRow.id),
            ];
            const { retained } = enforceHistoryBlobQuota(combined);
            const retainedIds = new Set(retained.map((r) => r.id));

            // 1. Delete entries that fell off the HISTORY_MAX_ENTRIES tail
            for (const oldRow of existingRows) {
              if (!retainedIds.has(oldRow.id)) {
                store.delete(oldRow.id);
              }
            }

            // 2. Write the newly added/updated record
            const retainedNew = retained.find((r) => r.id === newRow.id);
            if (retainedNew) {
              store.put({
                id: retainedNew.id,
                originalName: retainedNew.originalName,
                convertedName: retainedNew.convertedName,
                originalSizeFormatted: retainedNew.originalSizeFormatted,
                outputSizeFormatted: retainedNew.outputSizeFormatted,
                savingsPercent: retainedNew.savingsPercent,
                typeCategory: retainedNew.typeCategory,
                timestamp: retainedNew.timestamp,
                blob: retainedNew.blob || undefined,
              });
            }

            // 3. Only rewrite older entries whose blob was actually evicted for quota
            for (const r of retained) {
              if (r.id === newRow.id) continue;
              const prev = existingMap.get(r.id);
              if (prev?.blob && !r.blob) {
                store.put({
                  id: r.id,
                  originalName: r.originalName,
                  convertedName: r.convertedName,
                  originalSizeFormatted: r.originalSizeFormatted,
                  outputSizeFormatted: r.outputSizeFormatted,
                  savingsPercent: r.savingsPercent,
                  typeCategory: r.typeCategory,
                  timestamp: r.timestamp,
                  blob: undefined,
                });
              }
            }

            retainedSnapshot = retained.map((r) => ({
              id: r.id,
              originalName: r.originalName,
              convertedName: r.convertedName,
              originalSizeFormatted: r.originalSizeFormatted,
              outputSizeFormatted: r.outputSizeFormatted,
              savingsPercent: r.savingsPercent,
              typeCategory: r.typeCategory,
              timestamp: r.timestamp,
            }));
          };

          tx.oncomplete = () => resolve(retainedSnapshot);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
        });

        writeLocalStorageMirror(finalMirrorRows);
        return;
      } catch (e) {
        console.warn('Failed to save history record to IndexedDB:', e);
      }
    }

    // Fallback when IndexedDB is unavailable (e.g., private browsing or Node test env)
    const existingMirror = readLocalStorageMirror();
    const merged = [newRow, ...existingMirror.filter((r) => r.id !== newRow.id)].sort(
      (a, b) => b.timestamp - a.timestamp
    );
    writeLocalStorageMirror(merged);
  });
}

export function deleteHistoryRecord(id: string): Promise<void> {
  return enqueueHistoryMutation(async () => {
    const db = await openStatorDB();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          store.delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {}
    }

    const updatedMirror = readLocalStorageMirror().filter((item) => item.id !== id);
    writeLocalStorageMirror(updatedMirror);
  });
}

export function clearAllHistoryRecords(): Promise<void> {
  return enqueueHistoryMutation(async () => {
    const db = await openStatorDB();
    if (db) {
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          store.clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      } catch {}
    }

    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(FALLBACK_STORAGE_KEY);
      } catch {}
    }
  });
}

/**
 * 1-click full reset wiping IndexedDB history store, presets, brand kit, and preferences.
 */
export async function wipeAllLocalData(): Promise<void> {
  await clearAllHistoryRecords();
  if (typeof window !== 'undefined') {
    try {
      const keysToClear: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('stator_') || k.startsWith('omniconvert_'))) {
          keysToClear.push(k);
        }
      }
      keysToClear.forEach((k) => localStorage.removeItem(k));
    } catch {}
  }
}
