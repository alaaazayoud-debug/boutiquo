export interface StorageDiagnostics {
  persisted: boolean | null
  persistSupported: boolean
  usageBytes: number | null
  quotaBytes: number | null
}

/**
 * Requests persistent browser storage so IndexedDB data is protected from automatic eviction.
 */
export async function ensurePersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false
  }
  try {
    const alreadyPersisted = await navigator.storage.persisted?.()
    if (alreadyPersisted) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export async function getStorageDiagnostics(): Promise<StorageDiagnostics> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      persisted: null,
      persistSupported: false,
      usageBytes: null,
      quotaBytes: null,
    }
  }

  let persisted: boolean | null = null
  let usageBytes: number | null = null
  let quotaBytes: number | null = null

  try {
    if (navigator.storage.persisted) {
      persisted = await navigator.storage.persisted()
    }
  } catch {
    persisted = null
  }

  try {
    if (navigator.storage.estimate) {
      const estimate = await navigator.storage.estimate()
      usageBytes = typeof estimate.usage === 'number' ? estimate.usage : null
      quotaBytes = typeof estimate.quota === 'number' ? estimate.quota : null
    }
  } catch {
    usageBytes = null
    quotaBytes = null
  }

  return {
    persisted,
    persistSupported: Boolean(navigator.storage.persist),
    usageBytes,
    quotaBytes,
  }
}

