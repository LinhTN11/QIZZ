import { calculateDashOffset } from '@/engines/timerEngine';
import styles from './TimerDisplay.module.css';

interface TimerDisplayProps {
  timeRemaining: number;
  totalTime: number;
  isGraceActive?: boolean;
}

export function TimerDisplay({ timeRemaining, totalTime, isGraceActive = false }: TimerDisplayProps) {
  const radius = 24;
  const stroke = 4;
  const size = (radius + stroke) * 2;
  const center = size / 2;

  const { strokeDashoffset, strokeDasharray } = calculateDashOffset(timeRemaining, totalTime, radius);

  const ratio = totalTime > 0 ? timeRemaining / totalTime : 0;
  
  let colorClass = styles.success;
  if (isGraceActive || ratio <= 0.2) {
    colorClass = styles.error;
  } else if (ratio <= 0.5) {
    colorClass = styles.warning;
  }

  const isLowTime = timeRemaining <= 10 && !isGraceActive;
  const pulseClass = isLowTime ? styles.pulse : '';

  return (
    <div className={`${styles.container} ${pulseClass}`}>
      <svg width={size} height={size} className={styles.svg}>
        {/* Background Circle */}
        <circle
          className={styles.bgCircle}
          stroke="var(--color-bg-secondary)"
          fill="transparent"
          strokeWidth={stroke}
          r={radius}
          cx={center}
          cy={center}
        />
        {/* Progress Circle */}
        <circle
          className={`${styles.progressCircle} ${colorClass}`}
          stroke="currentColor"
          fill="transparent"
          strokeWidth={stroke}
          strokeDasharray={strokeDasharray}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          r={radius}
          cx={center}
          cy={center}
          transform={`rotate(-90 ${center} ${center})`}
        />
      </svg>
      <div className={`${styles.text} ${colorClass}`}>
        {isGraceActive ? 'Grace' : timeRemaining}
      </div>
    </div>
  );
}
