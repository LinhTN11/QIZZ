import { useEffect } from 'react';
import {
  ArrowCircleUp,
  CaretDown,
  CheckCircle,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import { UpdatePhase, useUpdateStore } from '@/stores/updateStore';
import styles from './UpdateBanner.module.css';

const INITIAL_CHECK_DELAY_MS = 1000;
const RECURRING_CHECK_INTERVAL_MS = 5 * 60 * 1000;

function getStatusSubtitle(phase: UpdatePhase, progressPct: number | null): string {
  if (phase === 'downloading') {
    return progressPct !== null
      ? `Đang tải bản cập nhật... ${progressPct}%`
      : 'Đang tải bản cập nhật...';
  }
  if (phase === 'installing') {
    return 'Đang cài đặt bản cập nhật...';
  }
  if (phase === 'done') {
    return 'Đã cài đặt xong. Vui lòng đóng và mở lại QIZZ để hoàn tất.';
  }
  return 'Cập nhật ngay để trải nghiệm các cải tiến mới nhất.';
}

export function UpdateBanner() {
  const version = useUpdateStore((state) => state.version);
  const releaseNotes = useUpdateStore((state) => state.releaseNotes);
  const phase = useUpdateStore((state) => state.phase);
  const progressPct = useUpdateStore((state) => state.progressPct);
  const isMinimized = useUpdateStore((state) => state.isMinimized);
  const errorMessage = useUpdateStore((state) => state.errorMessage);
  const checkForUpdates = useUpdateStore((state) => state.checkForUpdates);
  const installUpdate = useUpdateStore((state) => state.installUpdate);
  const setMinimized = useUpdateStore((state) => state.setMinimized);
  const subscribeRealtimeUpdates = useUpdateStore((state) => state.subscribeRealtimeUpdates);

  useEffect(() => {
    const unsubscribeRealtime = subscribeRealtimeUpdates();

    const initialTimer = window.setTimeout(() => {
      void checkForUpdates();
    }, INITIAL_CHECK_DELAY_MS);

    const intervalId = window.setInterval(() => {
      void checkForUpdates();
    }, RECURRING_CHECK_INTERVAL_MS);

    const handleTriggerCheck = () => {
      void checkForUpdates();
    };

    window.addEventListener('focus', handleTriggerCheck);
    window.addEventListener('online', handleTriggerCheck);

    return () => {
      unsubscribeRealtime();
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleTriggerCheck);
      window.removeEventListener('online', handleTriggerCheck);
    };
  }, [checkForUpdates, subscribeRealtimeUpdates]);

  if (!version || phase === 'idle') {
    return null;
  }

  const isBusy = phase === 'downloading' || phase === 'installing';
  const canMinimize = phase === 'available' || phase === 'error';

  if (isMinimized && canMinimize) {
    return (
      <aside className={styles.pill} role="status" aria-live="polite">
        <span className={styles.pillDot} aria-hidden="true" />
        <span className={styles.pillLabel}>Có bản mới v{version}</span>
        <button
          type="button"
          className={styles.pillDetailBtn}
          onClick={() => setMinimized(false)}
        >
          Chi tiết
        </button>
        <button
          type="button"
          className={styles.pillUpdateBtn}
          onClick={() => void installUpdate()}
        >
          Cập nhật
        </button>
      </aside>
    );
  }

  return (
    <aside className={styles.banner} role="status" aria-live="polite">
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <div className={styles.titleWrap}>
            <span className={styles.iconBadge} aria-hidden="true">
              {phase === 'done' ? (
                <CheckCircle size={16} weight="fill" />
              ) : (
                <ArrowCircleUp size={16} weight="fill" />
              )}
            </span>
            <h3 className={styles.title}>Có bản cập nhật mới: QIZZ v{version}</h3>
          </div>
          {canMinimize && (
            <button
              type="button"
              className={styles.minimizeBtn}
              onClick={() => setMinimized(true)}
              aria-label="Thu gọn thông báo cập nhật"
              title="Thu gọn"
            >
              <CaretDown size={14} weight="bold" aria-hidden="true" />
              <span>Thu gọn</span>
            </button>
          )}
        </div>

        <p className={styles.subtitle}>{getStatusSubtitle(phase, progressPct)}</p>
      </div>

      <div className={styles.notesBox}>
        <div className={styles.notesHeader}>
          <Sparkle size={13} weight="fill" aria-hidden="true" />
          <span>Có gì mới?</span>
        </div>
        <ul className={styles.notesList}>
          {releaseNotes.map((line, idx) => (
            <li key={`${idx}-${line}`} className={styles.notesItem}>
              {line}
            </li>
          ))}
        </ul>
      </div>

      {isBusy && (
        <progress
          className={styles.progressBar}
          value={progressPct ?? undefined}
          max={100}
          aria-label="Tiến trình tải bản cập nhật"
        />
      )}

      {phase === 'error' && errorMessage && (
        <div className={styles.errorBox} role="alert">
          <WarningCircle size={15} weight="fill" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {phase !== 'done' && (
        <button
          type="button"
          className={styles.updateBtn}
          onClick={() => void installUpdate()}
          disabled={isBusy}
        >
          {isBusy
            ? 'Đang cập nhật...'
            : phase === 'error'
            ? 'Thử lại cập nhật'
            : 'Cập nhật ngay'}
        </button>
      )}
    </aside>
  );
}
