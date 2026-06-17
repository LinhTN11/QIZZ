import styles from './ProgressBar.module.css';

interface ProgressBarProps {
  current: number;
  total: number;
  answeredCount: number;
}

export function ProgressBar({ current, total, answeredCount }: ProgressBarProps) {
  const percentage = total > 0 ? Math.min(100, (answeredCount / total) * 100) : 0;

  return (
    <div className={styles.wrapper}>
      <div className={styles.label}>
        <span>Question {Math.min(current + 1, total)} of {total}</span>
        <span>{Math.round(percentage)}% Complete</span>
      </div>
      <div className={styles.track}>
        <div className={styles.fill} style={{ width: `${percentage}%` }} />
      </div>
    </div>
  );
}
