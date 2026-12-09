import { ApiError, api } from '../api/client';
import type { DelegateBatchPayload, DelegateCreate } from '../types';

export type OfflineSubmissionKind =
  | 'delegate'
  | 'delegate_batch'
  | 'prereg_single'
  | 'prereg_batch';

export interface OfflineQueueItem {
  id: string;
  kind: OfflineSubmissionKind;
  payload: Record<string, unknown>;
  fileBlob?: Blob;
  fileName?: string;
  fileType?: string;
  label: string;
  summary: string;
  createdAt: number;
  status: 'pending' | 'syncing' | 'failed';
  error?: string;
}

const DB_NAME = 'sidlak_offline_db';
const STORE_NAME = 'sync_queue';
const DB_VERSION = 1;
export const OFFLINE_QUEUE_EVENT = 'sidlak-offline-queue-changed';

export function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (err instanceof ApiError) return false;
  return true;
}

function notifyQueueChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function listOfflineQueue(): Promise<OfflineQueueItem[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineQueueItem[]) || [];
        items.sort((a, b) => a.createdAt - b.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function enqueueOfflineSubmission(
  input: Omit<OfflineQueueItem, 'id' | 'createdAt' | 'status'>
): Promise<OfflineQueueItem> {
  const item: OfflineQueueItem = {
    ...input,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    status: 'pending',
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyQueueChanged();
  return item;
}

async function updateOfflineItem(
  id: string,
  patch: Partial<OfflineQueueItem>
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as OfflineQueueItem | undefined;
      if (existing) {
        store.put({ ...existing, ...patch });
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyQueueChanged();
}

export async function removeOfflineItem(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyQueueChanged();
}

function buildPreRegFormData(item: OfflineQueueItem): FormData {
  const fd = new FormData();
  Object.entries(item.payload).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      fd.append(k, String(v));
    }
  });
  if (item.fileBlob) {
    const file = new File([item.fileBlob], item.fileName || 'proof.jpg', {
      type: item.fileType || item.fileBlob.type || 'image/jpeg',
    });
    fd.append('proof_of_payment', file);
  }
  return fd;
}

let syncInFlight: Promise<{ synced: number; failed: number; remaining: number }> | null = null;

export async function syncOfflineQueue(
  retryFailed = false
): Promise<{ synced: number; failed: number; remaining: number }> {
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const all = await listOfflineQueue();
      return { synced: 0, failed: 0, remaining: all.length };
    }

    const items = await listOfflineQueue();
    let synced = 0;
    let failed = 0;

    for (const item of items) {
      if (item.status === 'failed' && !retryFailed) {
        continue;
      }
      await updateOfflineItem(item.id, { status: 'syncing', error: undefined });
      try {
        if (item.kind === 'delegate') {
          await api.delegates.create(item.payload as unknown as DelegateCreate);
        } else if (item.kind === 'delegate_batch') {
          await api.delegates.createBatch(item.payload as unknown as DelegateBatchPayload);
        } else if (item.kind === 'prereg_single') {
          await api.public.createPreRegistration(buildPreRegFormData(item));
        } else if (item.kind === 'prereg_batch') {
          await api.public.createPreRegistrationBatch(buildPreRegFormData(item));
        }
        await removeOfflineItem(item.id);
        synced += 1;
      } catch (err) {
        if (err instanceof ApiError) {
          await updateOfflineItem(item.id, { status: 'failed', error: err.message });
          failed += 1;
        } else {
          await updateOfflineItem(item.id, { status: 'pending', error: undefined });
          break;
        }
      }
    }

    const remainingList = await listOfflineQueue();
    return { synced, failed, remaining: remainingList.length };
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

/**
 * Cache-backed GET helper for reference data (zones, circuits, churches, settings)
 * so dropdowns and fee calculations keep working when offline.
 */
export async function cachedGet<T>(cacheKey: string, fetcher: () => Promise<T>): Promise<T> {
  const storageKey = `sidlak_cache_${cacheKey}`;

  const readCache = (): T | null => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const cached = readCache();
    if (cached !== null) return cached;
  }

  try {
    const fresh = await fetcher();
    try {
      localStorage.setItem(storageKey, JSON.stringify(fresh));
    } catch {
      // ignore storage quota errors
    }
    return fresh;
  } catch (err) {
    if (!(err instanceof ApiError)) {
      const cached = readCache();
      if (cached !== null) return cached;
    }
    throw err;
  }
}
