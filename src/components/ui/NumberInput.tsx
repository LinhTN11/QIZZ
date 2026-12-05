import React from 'react';
import { Minus, Plus } from '@phosphor-icons/react';
import styles from './NumberInput.module.css';

interface NumberInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  className?: string;
  id?: string;
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  disabled = false,
  className = '',
  id,
}: NumberInputProps) {
  const handleDecrement = () => {
    if (disabled) return;
    const newValue = value - step;
    onChange(min !== undefined && newValue < min ? min : newValue);
  };

  const handleIncrement = () => {
    if (disabled) return;
    const newValue = value + step;
    onChange(max !== undefined && newValue > max ? max : newValue);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = parseInt(e.target.value, 10);
    if (isNaN(val)) {
      val = min !== undefined ? min : 0;
    }
    if (min !== undefined && val < min) val = min;
    if (max !== undefined && val > max) val = max;
    onChange(val);
  };

  const handleBlur = () => {
    let val = value;
    if (min !== undefined && val < min) val = min;
    if (max !== undefined && val > max) val = max;
    onChange(val);
  };

  const isMinusDisabled = disabled || (min !== undefined && value <= min);
  const isPlusDisabled = disabled || (max !== undefined && value >= max);

  return (
    <div className={`${styles.container} ${disabled ? styles.disabled : ''} ${className}`}>
      <button
        type="button"
        className={styles.stepBtn}
        onClick={handleDecrement}
        disabled={isMinusDisabled}
        aria-label="Giảm"
      >
        <Minus size={13} weight="bold" aria-hidden="true" />
      </button>
      <input
        id={id}
        type="number"
        className={styles.input}
        value={value}
        onChange={handleInputChange}
        onBlur={handleBlur}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
      />
      <button
        type="button"
        className={styles.stepBtn}
        onClick={handleIncrement}
        disabled={isPlusDisabled}
        aria-label="Tăng"
      >
        <Plus size={13} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
}
