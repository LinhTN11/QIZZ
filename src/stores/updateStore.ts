import { create } from 'zustand';
import { isTauri } from '@tauri-apps/api/core';
import { check, DownloadEvent, Update } from '@tauri-apps/plugin-updater';
import { getDisplayReleaseNotes } from '@/utils/releaseNotes';

export type UpdatePhase = 'idle' | 'available' | 'downloading' | 'installing' | 'done' | 'error';

const AUTO_CHECK_COOLDOWN_MS = 2 * 60 * 1000;

interface UpdateState {
  availableUpdate: Update | null;
  version: string | null;
  currentVersion: string | null;
  releaseNotes: string[];
  phase: UpdatePhase;
  progressPct: number | null;
  isChecking: boolean;
  isMinimized: boolean;
  lastCheckedAt: number | null;
  statusMessage: string | null;
  errorMessage: string | null;

  checkForUpdates: (options?: { manual?: boolean }) => Promise<void>;
  installUpdate: () => Promise<void>;
  setMinimized: (minimized: boolean) => void;
}

function closeUpdateSilently(update: Update | null): void {
  if (update) {
    void update.close().catch(() => undefined);
  }
}

function createProgressHandler(
  set: (partial: Partial<UpdateState>) => void,
): (event: DownloadEvent) => void {
  let totalBytes = 0;
  let downloadedBytes = 0;

  return (event: DownloadEvent) => {
    if (event.event === 'Started') {
      totalBytes = event.data.contentLength ?? 0;
      downloadedBytes = 0;
      set({ phase: 'downloading', progressPct: totalBytes > 0 ? 0 : null });
    } else if (event.event === 'Progress') {
      downloadedBytes += event.data.chunkLength;
      if (totalBytes > 0) {
        set({ progressPct: Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) });
      }
    } else if (event.event === 'Finished') {
      set({ progressPct: 100, phase: 'installing' });
    }
  };
}

export const useUpdateStore = create<UpdateState>((set, get) => ({
  availableUpdate: null,
  version: null,
  currentVersion: null,
  releaseNotes: [],
  phase: 'idle',
  progressPct: null,
  isChecking: false,
  isMinimized: false,
  lastCheckedAt: null,
  statusMessage: null,
  errorMessage: null,

  async checkForUpdates(options) {
    const manual = Boolean(options?.manual);
    if (!isTauri()) {
      if (manual) {
        set({
          statusMessage: 'Kiểm tra cập nhật chỉ khả dụng trên ứng dụng desktop.',
          errorMessage: null,
        });
      }
      return;
    }

    const { isChecking, phase, lastCheckedAt } = get();
    if (isChecking || phase === 'downloading' || phase === 'installing' || phase === 'done') {
      return;
    }

    if (!manual && lastCheckedAt !== null && Date.now() - lastCheckedAt < AUTO_CHECK_COOLDOWN_MS) {
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (manual) {
        set({ errorMessage: 'Không có kết nối mạng để kiểm tra cập nhật.', statusMessage: null });
      }
      return;
    }

    set({ isChecking: true, errorMessage: null, ...(manual ? { statusMessage: null } : {}) });

    try {
      const found = await check();
      if (!found) {
        set({
          isChecking: false,
          lastCheckedAt: Date.now(),
          ...(manual ? { statusMessage: 'QIZZ đang ở phiên bản mới nhất.' } : {}),
        });
        return;
      }

      const prev = get().availableUpdate;
      if (prev && prev.version === found.version) {
        closeUpdateSilently(found);
        set({ isChecking: false, lastCheckedAt: Date.now(), ...(manual ? { isMinimized: false } : {}) });
        return;
      }

      closeUpdateSilently(prev);
      set({
        availableUpdate: found,
        version: found.version,
        currentVersion: found.currentVersion,
        releaseNotes: getDisplayReleaseNotes(found.body, found.version),
        phase: 'available',
        progressPct: null,
        isMinimized: false,
        isChecking: false,
        lastCheckedAt: Date.now(),
        statusMessage: null,
        errorMessage: null,
      });
    } catch (err) {
      set({
        isChecking: false,
        lastCheckedAt: Date.now(),
        ...(manual
          ? { errorMessage: err instanceof Error ? err.message : 'Không thể kiểm tra cập nhật lúc này.' }
          : {}),
      });
    }
  },

  async installUpdate() {
    const { availableUpdate, phase } = get();
    if (!availableUpdate || phase === 'downloading' || phase === 'installing' || phase === 'done') {
      return;
    }

    set({
      isMinimized: false,
      phase: 'downloading',
      progressPct: null,
      errorMessage: null,
      statusMessage: null,
    });

    try {
      await availableUpdate.downloadAndInstall(createProgressHandler(set));
      set({
        availableUpdate: null,
        phase: 'done',
        progressPct: 100,
        statusMessage: 'Đã cài đặt bản cập nhật. Vui lòng đóng và mở lại QIZZ.',
      });
    } catch {
      set({
        phase: 'error',
        errorMessage: 'Không thể tải hoặc cài đặt bản cập nhật. Vui lòng thử lại.',
      });
    }
  },

  setMinimized(minimized) {
    const { phase } = get();
    if (phase === 'downloading' || phase === 'installing' || phase === 'done') {
      return;
    }
    set({ isMinimized: minimized });
  },
}));
