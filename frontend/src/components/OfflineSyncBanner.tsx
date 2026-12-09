import React, { useCallback, useEffect, useState } from 'react';
import { CloudOff, RefreshCw, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  OFFLINE_QUEUE_EVENT,
  listOfflineQueue,
  removeOfflineItem,
  syncOfflineQueue,
  type OfflineQueueItem,
} from '../utils/offlineSync';

export const OfflineSyncBanner: React.FC = () => {
  const toast = useToast();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [queue, setQueue] = useState<OfflineQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);

  const refreshQueue = useCallback(async () => {
    const items = await listOfflineQueue();
    setQueue(items);
  }, []);

  const runSync = useCallback(
    async (retryFailed = false) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      setSyncing(true);
      try {
        const res = await syncOfflineQueue(retryFailed);
        await refreshQueue();
        if (res.synced > 0) {
          toast.success(
            'Offline registrations synced',
            `${res.synced} queued submission${res.synced === 1 ? '' : 's'} uploaded.`
          );
        }
        if (res.failed > 0) {
          toast.error(
            'Some offline items need attention',
            `${res.failed} submission${res.failed === 1 ? '' : 's'} returned an error.`
          );
        }
      } finally {
        setSyncing(false);
      }
    },
    [refreshQueue, toast]
  );

  useEffect(() => {
    refreshQueue();
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      runSync(false);
    }

    const onOnline = () => {
      setIsOnline(true);
      runSync(false);
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    const onQueueChange = () => {
      refreshQueue();
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueChange);
    };
  }, [refreshQueue, runSync]);

  if (isOnline && queue.length === 0) {
    return null;
  }

  const failedItems = queue.filter((item) => item.status === 'failed');
  const pendingCount = queue.length - failedItems.length;

  return (
    <div className="fixed bottom-4 left-4 z-50 max-w-sm rounded-xl border border-stone-200 bg-white/95 p-3.5 text-xs shadow-lg backdrop-blur">
      <div className="flex items-start gap-2.5">
        <div
          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
            !isOnline
              ? 'bg-amber-100 text-amber-800'
              : failedItems.length > 0
                ? 'bg-rose-100 text-rose-700'
                : 'bg-emerald-100 text-emerald-700'
          }`}
        >
          {!isOnline ? (
            <CloudOff className="h-4 w-4" />
          ) : (
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-semibold text-stone-900">
            {!isOnline
              ? 'You are offline'
              : syncing
                ? 'Syncing queued registrations...'
                : failedItems.length > 0
                  ? `${failedItems.length} sync error${failedItems.length === 1 ? '' : 's'}`
                  : `${pendingCount} queued to sync`}
          </p>
          <p className="mt-0.5 text-stone-500">
            {!isOnline
              ? queue.length > 0
                ? `${queue.length} saved locally — will auto-sync when back online.`
                : 'Drafts & submissions will be saved locally until online.'
              : failedItems.length > 0
                ? failedItems[0].error || 'Check item and retry.'
                : 'Waiting to upload to server.'}
          </p>

          {isOnline && queue.length > 0 && (
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => runSync(true)}
                disabled={syncing}
                className="rounded-md bg-[#8f4e0c] px-2.5 py-1 font-medium text-white transition hover:bg-[#76400a] disabled:opacity-60"
              >
                {syncing ? 'Syncing...' : 'Sync Now'}
              </button>
              {failedItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => removeOfflineItem(failedItems[0].id)}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 px-2 py-1 text-stone-600 hover:bg-stone-50"
                >
                  <X className="h-3 w-3" />
                  Dismiss
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
