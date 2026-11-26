import { sanitizeFilename } from './formatCapabilities.ts';

export interface DroppedMediaFile {
  file: File;
  relativePath?: string;
}

/**
 * Sanitizes a relative archive path while preserving nested directory hierarchy.
 * Strips path traversal (`..`), leading slashes, and illegal OS filename characters.
 */
export function sanitizeArchiveRelativePath(rawPath: string, fallbackName: string): string {
  const normalized = (rawPath || '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/\\/g, '/')
    .replace(/^[a-zA-Z]:+/, '')
    .trim();
  const segments = normalized
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..' && !/^[a-zA-Z]:$/.test(seg))
    .map((seg) => sanitizeFilename(seg))
    .filter((seg) => seg.length > 0 && seg !== 'media_file');

  if (segments.length === 0) {
    return sanitizeFilename(fallbackName);
  }
  return segments.join('/');
}

/**
 * Computes the final archive/folder entry path for a converted item.
 * Replaces the original leaf filename with `outputName` while preserving any folder prefix.
 */
export function buildArchiveEntryPath(
  outputName: string,
  relativePath?: string,
  preserveFolders = true
): string {
  const safeOutName = sanitizeFilename(outputName);
  if (!preserveFolders || !relativePath) {
    return safeOutName;
  }
  const safeRel = sanitizeArchiveRelativePath(relativePath, safeOutName);
  const parts = safeRel.split('/');
  if (parts.length <= 1) {
    return safeOutName;
  }
  parts[parts.length - 1] = safeOutName;
  return parts.join('/');
}

async function readAllDirectoryEntries(reader: any): Promise<any[]> {
  const allEntries: any[] = [];
  while (true) {
    const batch: any[] = await new Promise((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch || batch.length === 0) break;
    allEntries.push(...batch);
  }
  return allEntries;
}

async function traverseFileSystemEntry(
  entry: any,
  prefix: string,
  results: DroppedMediaFile[],
  depth = 0
): Promise<void> {
  if (!entry || depth > 12) return;
  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) => {
      entry.file(
        (f: File) => resolve(f),
        () => resolve(null)
      );
    });
    if (file) {
      const fullPath = prefix ? `${prefix}/${file.name}` : file.name;
      const sanitized = sanitizeArchiveRelativePath(fullPath, file.name);
      results.push({
        file,
        relativePath: sanitized.includes('/') ? sanitized : undefined,
      });
    }
    return;
  }

  if (entry.isDirectory) {
    const dirName = sanitizeFilename(entry.name || 'folder');
    const nextPrefix = prefix ? `${prefix}/${dirName}` : dirName;
    const reader = entry.createReader();
    const children = await readAllDirectoryEntries(reader);
    for (const child of children) {
      await traverseFileSystemEntry(child, nextPrefix, results, depth + 1);
    }
  }
}

/**
 * Recursively extracts dropped files AND folders from a DataTransfer event using
 * `webkitGetAsEntry()` when available, with automatic fallback to `dataTransfer.files`.
 */
export async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined
): Promise<DroppedMediaFile[]> {
  if (!dataTransfer) return [];

  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries = items
    .map((item) => (typeof (item as any).webkitGetAsEntry === 'function' ? (item as any).webkitGetAsEntry() : null))
    .filter(Boolean);

  if (entries.length > 0) {
    const results: DroppedMediaFile[] = [];
    for (const entry of entries) {
      await traverseFileSystemEntry(entry, '', results, 0);
    }
    if (results.length > 0) {
      return results;
    }
  }

  const rawFiles = dataTransfer.files ? Array.from(dataTransfer.files) : [];
  return rawFiles.map((file) => {
    const rel = (file as any).webkitRelativePath as string | undefined;
    const sanitized = rel ? sanitizeArchiveRelativePath(rel, file.name) : undefined;
    return {
      file,
      relativePath: sanitized && sanitized.includes('/') ? sanitized : undefined,
    };
  });
}

/**
 * Normalizes a plain File[] (for example from `<input webkitdirectory>`) into DroppedMediaFile[].
 */
export function normalizeFilesWithRelativePaths(files: File[]): DroppedMediaFile[] {
  return files.map((file) => {
    const rel = (file as any).webkitRelativePath as string | undefined;
    const sanitized = rel ? sanitizeArchiveRelativePath(rel, file.name) : undefined;
    return {
      file,
      relativePath: sanitized && sanitized.includes('/') ? sanitized : undefined,
    };
  });
}
