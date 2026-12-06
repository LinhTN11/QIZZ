import { create } from 'zustand';
import { getVersion } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { check, DownloadEvent, Update } from '@tauri-apps/plugin-updater';
import { doc, onSnapshot, Unsubscribe } from 'firebase/firestore';
import { firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';
import { getDisplayReleaseNotes, isNewerVersion } from '@/utils/releaseNotes';

export type UpdatePhase = 'idle' | 'available' | 'downloading' | 'installing' | 'done' | 'error';

const AUTO_CHECK_COOLDOWN_MS = 30 * 1000;
const CDN_RETRY_INTERVAL_MS = 20 * 1000;
const MAX_CDN_RETRIES = 6;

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

  checkForUpdates: (options?: { manual?: boolean; force?: boolean }) => Promise<void>;
  installUpdate: () => Promise<void>;
  setMinimized: (minimized: boolean) => void;
  subscribeRealtimeUpdates: () => () => void;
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
    const force = Boolean(options?.force);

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

    if (!manual && !force && lastCheckedAt !== null && Date.now() - lastCheckedAt < AUTO_CHECK_COOLDOWN_MS) {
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
        const hasRealtimeNotice = Boolean(get().version) && get().phase === 'available';
        set({
          isChecking: false,
          lastCheckedAt: Date.now(),
          ...(manual && !hasRealtimeNotice
            ? { statusMessage: 'QIZZ đang ở phiên bản mới nhất.' }
            : {}),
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
    const { availableUpdate, version, phase } = get();
    if (phase === 'downloading' || phase === 'installing' || phase === 'done') {
      return;
    }

    let targetUpdate = availableUpdate;
    if (!targetUpdate || (version && targetUpdate.version !== version)) {
      set({ isMinimized: false, errorMessage: null, statusMessage: null });
      try {
        const fresh = await check();
        if (fresh) {
          if (targetUpdate && targetUpdate.version !== fresh.version) {
            closeUpdateSilently(targetUpdate);
          }
          targetUpdate = fresh;
          set({ availableUpdate: fresh });
        }
      } catch {
        targetUpdate = availableUpdate;
      }
    }

    if (!targetUpdate) {
      set({
        phase: 'error',
        errorMessage: 'Bản cập nhật mới đang được đồng bộ, vui lòng bấm thử lại sau vài giây.',
      });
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
      await targetUpdate.downloadAndInstall(createProgressHandler(set));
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

  subscribeRealtimeUpdates() {
    if (!isTauri() || !isFirebaseConfigured()) {
      return () => undefined;
    }

    let disposed = false;
    let snapshotUnsub: Unsubscribe | null = null;
    let retryTimer: number | null = null;

    const clearRetryTimer = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    const scheduleCdnSync = (targetVersion: string, attempt = 0) => {
      if (disposed || attempt >= MAX_CDN_RETRIES) return;
      clearRetryTimer();
      retryTimer = window.setTimeout(() => {
        if (disposed) return;
        const current = get();
        if (current.availableUpdate?.version === targetVersion) return;
        void get()
          .checkForUpdates({ force: true })
          .then(() => {
            if (!disposed && get().availableUpdate?.version !== targetVersion) {
              scheduleCdnSync(targetVersion, attempt + 1);
            }
          });
      }, CDN_RETRY_INTERVAL_MS);
    };

    const setup = async () => {
      const runningVersion =
        get().currentVersion ?? (await getVersion().catch(() => null));
      if (disposed || !runningVersion) return;

      if (!get().currentVersion) {
        set({ currentVersion: runningVersion });
      }

      const metaRef = doc(firestoreDb, 'qizz_app_meta', 'latest_release');
      snapshotUnsub = onSnapshot(
        metaRef,
        (snap) => {
          if (disposed || !snap.exists()) return;
          const data = snap.data();
          const remoteVersion = typeof data.version === 'string' ? data.version.trim() : '';
          const remoteNotes = typeof data.notes === 'string' ? data.notes : '';
          if (!remoteVersion || !isNewerVersion(remoteVersion, runningVersion)) {
            return;
          }

          const { phase, availableUpdate } = get();
          if (phase !== 'downloading' && phase !== 'installing' && phase !== 'done') {
            set({
              version: remoteVersion,
              releaseNotes: getDisplayReleaseNotes(remoteNotes, remoteVersion),
              phase: 'available',
              isMinimized: false,
              statusMessage: null,
              errorMessage: null,
            });
          }

          if (availableUpdate?.version !== remoteVersion) {
            void get()
              .checkForUpdates({ force: true })
              .then(() => {
                if (!disposed && get().availableUpdate?.version !== remoteVersion) {
                  scheduleCdnSync(remoteVersion, 0);
                }
              });
          }
        },
        () => {
          // Non-fatal realtime listener error; periodic fallback check remains active
        },
      );
    };

    void setup();

    return () => {
      disposed = true;
      clearRetryTimer();
      if (snapshotUnsub) {
        snapshotUnsub();
        snapshotUnsub = null;
      }
    };
  },
}));
