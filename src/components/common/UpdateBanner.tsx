import { useEffect, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { check, DownloadEvent, Update } from '@tauri-apps/plugin-updater';
import styles from './UpdateBanner.module.css';

type UpdatePhase = 'idle' | 'downloading' | 'installing' | 'done' | 'error';

export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const updateRef = useRef<Update | null>(null);
  const installedRef = useRef(false);

  useEffect(() => {
    if (!isTauri() || !navigator.onLine) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const found = await check();
        if (cancelled) {
          if (found) {
            void found.close().catch(() => undefined);
          }
          return;
        }
        if (found) {
          updateRef.current = found;
          setUpdate(found);
        }
      } catch {
        // Silently ignore startup update check errors (offline, transient network, etc.)
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (updateRef.current && !installedRef.current) {
        void updateRef.current.close().catch(() => undefined);
        updateRef.current = null;
      }
    };
  }, []);

  if (!update || dismissed) {
    return null;
  }

  const isBusy = phase === 'downloading' || phase === 'installing';

  const handleInstall = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setProgressPct(null);
    setPhase('downloading');

    let totalBytes = 0;
    let downloadedBytes = 0;

    try {
      await update.downloadAndInstall((event: DownloadEvent) => {
        if (event.event === 'Started') {
          totalBytes = event.data.contentLength ?? 0;
          downloadedBytes = 0;
          setPhase('downloading');
          setProgressPct(totalBytes > 0 ? 0 : null);
        } else if (event.event === 'Progress') {
          downloadedBytes += event.data.chunkLength;
          if (totalBytes > 0) {
            setProgressPct(Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
          }
        } else if (event.event === 'Finished') {
          setProgressPct(100);
          setPhase('installing');
        }
      });

      installedRef.current = true;
      updateRef.current = null;
      setPhase('done');
    } catch (err) {
      setPhase('error');
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tải hoặc cài đặt bản cập nhật.');
    }
  };

  const handleDismiss = () => {
    if (isBusy) return;
    const target = update;
    setDismissed(true);
    setUpdate(null);
    updateRef.current = null;
    void target.close().catch(() => undefined);
  };

  const statusText = (() => {
    if (phase === 'downloading') {
      return progressPct !== null
        ? `Đang tải bản cập nhật... ${progressPct}%`
        : 'Đang tải bản cập nhật...';
    }
    if (phase === 'installing') {
      return 'Đang cài đặt bản cập nhật...';
    }
    if (phase === 'done') {
      return 'Đã cài đặt xong. Vui lòng mở lại QIZZ để hoàn tất.';
    }
    return 'Cập nhật ngay để nhận sửa lỗi và tính năng mới nhất.';
  })();

  return (
    <aside className={styles.banner} role="status" aria-live="polite">
      <div className={styles.header}>
        <h3 className={styles.title}>Có bản cập nhật mới: QIZZ v{update.version}</h3>
        {phase === 'error' && errorMsg ? (
          <p className={styles.errorText}>{errorMsg}</p>
        ) : (
          <p className={styles.subtitle}>{statusText}</p>
        )}
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.laterBtn}
          onClick={handleDismiss}
          disabled={isBusy}
        >
          {phase === 'done' ? 'Đóng' : 'Để sau'}
        </button>
        {phase !== 'done' && (
          <button
            type="button"
            className={styles.updateBtn}
            onClick={() => void handleInstall()}
            disabled={isBusy}
          >
            {isBusy ? 'Đang cập nhật...' : phase === 'error' ? 'Thử lại' : 'Cập nhật ngay'}
          </button>
        )}
      </div>
    </aside>
  );
}
