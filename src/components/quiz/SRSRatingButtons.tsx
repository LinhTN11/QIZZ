import { reviewCard } from '@/engines/fsrsEngine';
import { SRSCard, SRSRating } from '@/types/models';
import styles from './SRSRatingButtons.module.css';

interface SRSRatingButtonsProps {
  card: SRSCard;
  onSelectRating: (rating: SRSRating) => void;
  isDisabled?: boolean;
}

export function SRSRatingButtons({ card, onSelectRating, isDisabled = false }: SRSRatingButtonsProps) {
  const getForecastLabel = (rating: SRSRating) => {
    try {
      const { updatedCard } = reviewCard(card, rating, new Date());
      const days = updatedCard.scheduled_days;
      if (days === 0) {
        return '10 phút';
      }
      return `${days} ngày`;
    } catch {
      return '';
    }
  };

  return (
    <div className={styles.container}>
      {/* Again */}
      <button
        type="button"
        className={`${styles.ratingBtn} ${styles.again}`}
        onClick={() => onSelectRating(SRSRating.AGAIN)}
        disabled={isDisabled}
      >
        <span className={styles.label}>Quên</span>
        <span className={styles.interval}>{getForecastLabel(SRSRating.AGAIN)}</span>
      </button>

      {/* Hard */}
      <button
        type="button"
        className={`${styles.ratingBtn} ${styles.hard}`}
        onClick={() => onSelectRating(SRSRating.HARD)}
        disabled={isDisabled}
      >
        <span className={styles.label}>Khó</span>
        <span className={styles.interval}>{getForecastLabel(SRSRating.HARD)}</span>
      </button>

      {/* Good */}
      <button
        type="button"
        className={`${styles.ratingBtn} ${styles.good}`}
        onClick={() => onSelectRating(SRSRating.GOOD)}
        disabled={isDisabled}
      >
        <span className={styles.label}>Tốt</span>
        <span className={styles.interval}>{getForecastLabel(SRSRating.GOOD)}</span>
      </button>

      {/* Easy */}
      <button
        type="button"
        className={`${styles.ratingBtn} ${styles.easy}`}
        onClick={() => onSelectRating(SRSRating.EASY)}
        disabled={isDisabled}
      >
        <span className={styles.label}>Dễ</span>
        <span className={styles.interval}>{getForecastLabel(SRSRating.EASY)}</span>
      </button>
    </div>
  );
}
