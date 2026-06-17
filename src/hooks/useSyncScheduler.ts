import { useEffect } from 'react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useSyncStore } from '@/stores/syncStore';

const SYNC_INTERVAL_MS = 5 * 60 * 1000;
const SYNC_REQUESTED_EVENT = 'qizz:sync-requested';

export function useSyncScheduler(): void {
  const { isOnline, wasOffline } = useOnlineStatus();
  const setOnlineStatus = useSyncStore((state) => state.setOnlineStatus);
  const triggerSync = useSyncStore((state) => state.triggerSync);
  const refreshStatus = useSyncStore((state) => state.refreshStatus);

  useEffect(() => {
    setOnlineStatus(isOnline);
  }, [isOnline, setOnlineStatus]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (isOnline && wasOffline) {
      void triggerSync();
    }
  }, [isOnline, triggerSync, wasOffline]);

  useEffect(() => {
    if (!isOnline) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      void triggerSync();
    }, SYNC_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [isOnline, triggerSync]);

  useEffect(() => {
    const handleSyncRequested = () => {
      if (navigator.onLine) {
        void triggerSync();
      }
    };

    window.addEventListener(SYNC_REQUESTED_EVENT, handleSyncRequested);
    return () => window.removeEventListener(SYNC_REQUESTED_EVENT, handleSyncRequested);
  }, [triggerSync]);
}
