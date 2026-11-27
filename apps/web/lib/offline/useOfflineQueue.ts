import { useCallback, useEffect, useState } from 'react';
import { offlineQueue, type QueuedOp, type ReplayOutcome } from './queue';

/** Sync state for the UI: what is waiting, what failed, and a replay that runs on mount and whenever the device comes back online. */
export function useOfflineQueue() {
  const q = offlineQueue();
  const [items, setItems] = useState<QueuedOp[]>([]);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [last, setLast] = useState<ReplayOutcome | null>(null);

  const refresh = useCallback(() => { void q.list().then(setItems); }, [q]);
  const sync = useCallback(async () => {
    setSyncing(true);
    try { setLast(await q.replay()); } finally { setSyncing(false); refresh(); }
  }, [q, refresh]);

  useEffect(() => {
    setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    const un = q.subscribe(refresh);
    refresh();
    const up = () => { setOnline(true); void sync(); };
    const down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    if (navigator.onLine) void sync();
    return () => { un(); window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, [q, refresh, sync]);

  return {
    online, syncing, last,
    pending: items.filter((i) => i.state === 'pending'),
    failed: items.filter((i) => i.state === 'failed'),
    sync, retry: (id: string) => q.retry(id), discard: (id: string) => q.discard(id),
  };
}
