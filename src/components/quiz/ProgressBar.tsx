import { motion } from 'framer-motion';
import { SPRING_SURFACE } from '@/styles/motion';
import styles from './ProgressBar.module.css';

interface ProgressBarProps {
  current: number;
  total: number;
  answeredCount: number;
}

export function ProgressBar({ current, total, answeredCount }: ProgressBarProps) {
  const ratio = total > 0 ? Math.min(1, answeredCount / total) : 0;
  const percentage = Math.round(ratio * 100);

  return (
    <div className={styles.wrapper}>
      <div className={styles.label}>
        <span className={styles.counter}>
          Câu {Math.min(current + 1, total)} / {total}
        </span>
        <span className={styles.pct}>{percentage}% hoàn thành</span>
      </div>
      <div className={styles.track} role="progressbar" aria-valuenow={percentage} aria-valuemin={0} aria-valuemax={100}>
        <motion.div
          className={styles.fill}
          initial={false}
          animate={{ scaleX: ratio }}
          transition={SPRING_SURFACE}
        />
      </div>
    </div>
  );
}
