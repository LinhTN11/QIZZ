import styles from './BrandLogo.module.css';

interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      className={className ? `${styles.markSvg} ${className}` : styles.markSvg}
      aria-hidden="true"
    >
      <circle cx="18.5" cy="18.5" r="11.2" stroke="currentColor" strokeWidth="4.9" />
      <path d="M22.2 22.2 L33.2 33.2" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round" />
    </svg>
  );
}

interface BrandLogoProps {
  variant?: 'mark' | 'compact' | 'wordmark';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ variant = 'compact', size = 'md', className }: BrandLogoProps) {
  const sizeClass =
    size === 'sm' ? styles.sizeSm : size === 'lg' ? styles.sizeLg : styles.sizeMd;

  if (variant === 'mark') {
    return (
      <span className={`${styles.logoRoot} ${sizeClass} ${className ?? ''}`} aria-label="QIZZ">
        <BrandMark className={styles.markOnly} />
      </span>
    );
  }

  return (
    <span
      className={`${styles.logoRoot} ${sizeClass} ${
        variant === 'wordmark' ? styles.variantWordmark : styles.variantCompact
      } ${className ?? ''}`}
      aria-label="QIZZ"
    >
      <BrandMark className={styles.wordmarkQ} />
      <span className={styles.wordmarkRest}>IZZ</span>
    </span>
  );
}
