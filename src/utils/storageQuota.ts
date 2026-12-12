/**
 * Browser local storage quota inspection and error diagnostics helpers.
 * Runs 100% locally via navigator.storage.estimate() when available.
 */

export interface StorageEstimateSummary {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  availableBytes: number;
  percentUsed: number;
  isLowSpace: boolean;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

export async function getBrowserStorageEstimate(): Promise<StorageEstimateSummary> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
      percentUsed: 0,
      isLowSpace: false,
    };
  }

  try {
    const est = await navigator.storage.estimate();
    const usageBytes = Math.max(0, est.usage || 0);
    const quotaBytes = Math.max(0, est.quota || 0);
    const availableBytes = Math.max(0, quotaBytes - usageBytes);
    const percentUsed =
      quotaBytes > 0 ? Math.min(100, Math.round((usageBytes / quotaBytes) * 100)) : 0;
    const isLowSpace =
      quotaBytes > 0 && (percentUsed >= 90 || availableBytes < 50 * 1024 * 1024);

    return {
      supported: true,
      usageBytes,
      quotaBytes,
      availableBytes,
      percentUsed,
      isLowSpace,
    };
  } catch {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
      percentUsed: 0,
      isLowSpace: false,
    };
  }
}

export async function hasStorageHeadroomFor(requiredBytes: number): Promise<boolean> {
  if (!Number.isFinite(requiredBytes) || requiredBytes <= 0) return true;
  const est = await getBrowserStorageEstimate();
  if (!est.supported || est.quotaBytes <= 0) return true;
  // Keep at least a 25 MB safety margin so localStorage/IndexedDB metadata writes never fail
  return est.availableBytes > requiredBytes + 25 * 1024 * 1024;
}
