import { create } from 'zustand';
import { syncEngine } from '@/engines/syncEngine';
import { syncRepository } from '@/data/repositories/syncRepository';
import { useAuthStore } from '@/stores/authStore';
import { useSRSStore } from '@/stores/srsStore';

interface SyncState {
  status: 'idle' | 'syncing' | 'error';
  pendingCount: number;
  failedCount: number;
  isOnline: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  setOnlineStatus: (isOnline: boolean) => void;
  refreshStatus: () => Promise<void>;
  triggerSync: () => Promise<void>;
  retryFailed: () => Promise<void>;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Sync failed.';
}

export const useSyncStore = create<SyncState>((set, get) => ({
  status: 'idle',
  pendingCount: 0,
  failedCount: 0,
  isOnline: navigator.onLine,
  lastSyncAt: null,
  lastError: null,

  setOnlineStatus(isOnline) {
    set({ isOnline });
  },

  async refreshStatus() {
    const status = await syncEngine.getSyncStatus();
    set({
      pendingCount: status.pendingCount,
      failedCount: status.failedCount,
      lastSyncAt: status.lastSyncAt,
    });
  },

  async triggerSync() {
    if (!get().isOnline || get().status === 'syncing') {
      await get().refreshStatus();
      return;
    }

    set({ status: 'syncing', lastError: null });

    try {
      await syncEngine.processQueue();
      await syncEngine.pullRemoteChanges();
      await useAuthStore.getState().refreshProfile();

      const uid = useAuthStore.getState().user?.id;
      if (uid) {
        await Promise.all([
          useSRSStore.getState().fetchDueCards(uid),
          useSRSStore.getState().fetchAllCards(uid),
        ]).catch(() => undefined);
      }

      const status = await syncEngine.getSyncStatus();
      set({
        status: 'idle',
        pendingCount: status.pendingCount,
        failedCount: status.failedCount,
        lastSyncAt: status.lastSyncAt,
      });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('qizz:data-synced'));
      }
    } catch (error) {
      const status = await syncEngine.getSyncStatus();
      set({
        status: 'error',
        pendingCount: status.pendingCount,
        failedCount: status.failedCount,
        lastSyncAt: status.lastSyncAt,
        lastError: getErrorMessage(error),
      });
    }
  },

  async retryFailed() {
    await syncRepository.resetFailed();
    await get().triggerSync();
  },
}));
