import { useSyncStore } from '@/stores/syncStore';
import styles from './SyncStatus.module.css';

function getStatusLabel(
  status: 'idle' | 'syncing' | 'error',
  pendingCount: number,
  failedCount: number,
): string {
  if (status === 'syncing') {
    return 'Đang đồng bộ';
  }

  if (failedCount > 0) {
    return `${failedCount} lỗi đồng bộ`;
  }

  if (status === 'error') {
    return 'Lỗi kết nối';
  }

  return pendingCount > 0 ? `${pendingCount} chờ đồng bộ` : 'Đã đồng bộ';
}

export function SyncStatus() {
  const status = useSyncStore((state) => state.status);
  const pendingCount = useSyncStore((state) => state.pendingCount);
  const failedCount = useSyncStore((state) => state.failedCount);
  const isOnline = useSyncStore((state) => state.isOnline);
  const triggerSync = useSyncStore((state) => state.triggerSync);
  const retryFailed = useSyncStore((state) => state.retryFailed);

  const label = isOnline ? getStatusLabel(status, pendingCount, failedCount) : 'Ngoại tuyến';

  const buttonClass = `${styles.status} ${styles[status]} ${
    failedCount > 0 ? styles.error : ''
  }`;

  const handleClick = () => {
    if (failedCount > 0) {
      void retryFailed();
    } else {
      void triggerSync();
    }
  };

  return (
    <button
      className={buttonClass}
      type="button"
      aria-label={`Trạng thái đồng bộ: ${label}`}
      onClick={handleClick}
    >
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.label}>{label}</span>
    </button>
  );
}
