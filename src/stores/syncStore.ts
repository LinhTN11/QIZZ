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

const SYNC_TIMEOUT_MS = 60_000;

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Sync failed.';
}

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error(message)), ms);
      }),
    ]);
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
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
    if (get().status === 'syncing') {
      return;
    }

    if (!get().isOnline) {
      await get().refreshStatus().catch(() => undefined);
      return;
    }

    set({ status: 'syncing', lastError: null });

    try {
      await withTimeout(
        (async () => {
          await syncEngine.processQueue();
          await syncEngine.pullRemoteChanges();
          await useAuthStore.getState().refreshProfile();

          const uid = useAuthStore.getState().user?.id;
          if (uid) {
            await Promise.all([
              useSRSStore.getState().fetchDueCards(uid, { silent: true }),
              useSRSStore.getState().fetchAllCards(uid, { silent: true }),
            ]).catch(() => undefined);
          }
        })(),
        SYNC_TIMEOUT_MS,
        'Đồng bộ quá thời gian chờ.',
      );

      const status = await syncEngine.getSyncStatus().catch(() => ({
        pendingCount: get().pendingCount,
        failedCount: get().failedCount,
        lastSyncAt: get().lastSyncAt,
      }));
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
      const status = await syncEngine.getSyncStatus().catch(() => ({
        pendingCount: get().pendingCount,
        failedCount: get().failedCount,
        lastSyncAt: get().lastSyncAt,
      }));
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
