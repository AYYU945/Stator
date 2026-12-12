export const STATOR_DB_NAME = 'stator_db';
export const STATOR_DB_VERSION = 3;
export const HISTORY_STORE_NAME = 'history_entries';
export const PROJECTS_STORE_NAME = 'projects';
export const PROJECT_ASSETS_STORE_NAME = 'project_assets';

export const PROJECT_ASSETS_BY_PROJECT_INDEX = 'by_projectId';
export const PROJECT_ASSETS_BY_CACHED_AT_INDEX = 'by_cachedAt';
export const HISTORY_BY_TIMESTAMP_INDEX = 'by_timestamp';

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;
let cachedDbInstance: IDBDatabase | null = null;

function resetDbCache(): void {
  cachedDbPromise = null;
  cachedDbInstance = null;
}

export function closeStatorDB(): void {
  if (cachedDbInstance) {
    try {
      cachedDbInstance.close();
    } catch {}
  }
  resetDbCache();
}

export function openStatorDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }

  if (cachedDbInstance) {
    return Promise.resolve(cachedDbInstance);
  }
  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(STATOR_DB_NAME, STATOR_DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        const tx = request.transaction;

        const historyStore = db.objectStoreNames.contains(HISTORY_STORE_NAME)
          ? tx?.objectStore(HISTORY_STORE_NAME)
          : db.createObjectStore(HISTORY_STORE_NAME, { keyPath: 'id' });
        if (historyStore && !historyStore.indexNames.contains(HISTORY_BY_TIMESTAMP_INDEX)) {
          historyStore.createIndex(HISTORY_BY_TIMESTAMP_INDEX, 'timestamp', { unique: false });
        }

        if (!db.objectStoreNames.contains(PROJECTS_STORE_NAME)) {
          db.createObjectStore(PROJECTS_STORE_NAME, { keyPath: 'id' });
        }

        const assetStore = db.objectStoreNames.contains(PROJECT_ASSETS_STORE_NAME)
          ? tx?.objectStore(PROJECT_ASSETS_STORE_NAME)
          : db.createObjectStore(PROJECT_ASSETS_STORE_NAME, { keyPath: 'key' });
        if (assetStore) {
          if (!assetStore.indexNames.contains(PROJECT_ASSETS_BY_PROJECT_INDEX)) {
            assetStore.createIndex(PROJECT_ASSETS_BY_PROJECT_INDEX, 'projectId', { unique: false });
          }
          if (!assetStore.indexNames.contains(PROJECT_ASSETS_BY_CACHED_AT_INDEX)) {
            assetStore.createIndex(PROJECT_ASSETS_BY_CACHED_AT_INDEX, 'cachedAt', { unique: false });
          }
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        cachedDbInstance = db;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {}
          resetDbCache();
        };
        db.onclose = () => {
          if (cachedDbInstance === db) {
            resetDbCache();
          }
        };
        resolve(db);
      };

      request.onerror = () => {
        resetDbCache();
        resolve(null);
      };

      request.onblocked = () => {
        console.warn('Stator IndexedDB upgrade blocked by another open tab.');
        resetDbCache();
        resolve(null);
      };
    } catch {
      resetDbCache();
      resolve(null);
    }
  });

  return cachedDbPromise;
}
