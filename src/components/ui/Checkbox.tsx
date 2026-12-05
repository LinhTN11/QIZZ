import { ReactNode } from 'react';
import { Check } from '@phosphor-icons/react';
import styles from './Checkbox.module.css';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
  onLuminous?: boolean;
  name?: string;
  variant?: 'checkbox' | 'radio';
  ariaLabel?: string;
  className?: string;
}

export function Checkbox({
  checked,
  onChange,
  label,
  disabled = false,
  onLuminous = false,
  name,
  variant = 'checkbox',
  ariaLabel,
  className,
}: CheckboxProps) {
  return (
    <label
      className={`${styles.root} ${disabled ? styles.disabled : ''} ${className ?? ''}`}
    >
      <input
        type={variant}
        name={name}
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        data-custom-control="true"
        className={styles.nativeInput}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        className={`${styles.circle} ${checked ? styles.checked : ''} ${
          onLuminous ? styles.onLuminous : ''
        }`}
        aria-hidden="true"
      >
        {checked &&
          (variant === 'radio' ? (
            <span className={styles.radioDot} />
          ) : (
            <Check size={11} weight="bold" />
          ))}
      </span>
      {label !== undefined && label !== null && (
        <span className={styles.label}>{label}</span>
      )}
    </label>
  );
}
