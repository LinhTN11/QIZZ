import { useEffect, useState } from 'react';
import { getQuizCoverMonogram, getQuizCoverToneIndex } from '@/utils/quizCoverUtils';
import styles from './QuizCover.module.css';

export interface QuizCoverProps {
  coverUrl?: string | null;
  title: string;
  seed?: string;
  size?: 'default' | 'compact';
  className?: string;
}

const TONE_CLASSES = [
  styles.tone0,
  styles.tone1,
  styles.tone2,
  styles.tone3,
  styles.tone4,
  styles.tone5,
] as const;

export function QuizCover({
  coverUrl,
  title,
  seed,
  size = 'default',
  className,
}: QuizCoverProps) {
  const [hasImageError, setHasImageError] = useState(false);

  useEffect(() => {
    setHasImageError(false);
  }, [coverUrl]);

  const normalizedUrl = coverUrl?.trim() ?? '';
  const rootClassName = [
    styles.cover,
    size === 'compact' ? styles.compact : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  if (normalizedUrl && !hasImageError) {
    return (
      <div className={rootClassName}>
        <img
          src={normalizedUrl}
          alt={title}
          className={styles.image}
          onError={() => setHasImageError(true)}
        />
      </div>
    );
  }

  const toneIndex = getQuizCoverToneIndex(seed || title);
  const toneClass = TONE_CLASSES[toneIndex] ?? styles.tone0;
  const monogram = getQuizCoverMonogram(title);

  return (
    <div className={`${rootClassName} ${toneClass}`} aria-hidden="true">
      <div className={styles.orb} />
      <div className={styles.frame} />
      <div className={styles.monogramBadge}>
        <span className={styles.monogramText}>{monogram}</span>
      </div>
    </div>
  );
}
