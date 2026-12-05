import React, { useRef, useState } from 'react';
import styles from './ShareCodeInput.module.css';

interface ShareCodeInputProps {
  onRedeem: (code: string) => Promise<void>;
  isLoading?: boolean;
}

export function ShareCodeInput({ onRedeem, isLoading = false }: ShareCodeInputProps) {
  const [code, setCode] = useState<string[]>(Array(6).fill(''));
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const handleChange = (index: number, val: string) => {
    // Only allow alphanumeric characters
    const cleanVal = val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (cleanVal === '') {
      const newCode = [...code];
      newCode[index] = '';
      setCode(newCode);
      return;
    }

    const lastChar = cleanVal[cleanVal.length - 1];
    const newCode = [...code];
    newCode[index] = lastChar;
    setCode(newCode);

    // Focus next input
    if (index < 5 && lastChar) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (code[index] === '' && index > 0) {
        // Clear previous box and focus it
        const newCode = [...code];
        newCode[index - 1] = '';
        setCode(newCode);
        inputRefs.current[index - 1]?.focus();
      } else {
        const newCode = [...code];
        newCode[index] = '';
        setCode(newCode);
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedText = e.clipboardData.getData('text').trim().toUpperCase();
    const cleanText = pastedText.replace(/[^A-Z0-9]/g, '').slice(0, 6);

    if (cleanText.length > 0) {
      const newCode = [...code];
      for (let i = 0; i < 6; i++) {
        newCode[i] = cleanText[i] || '';
      }
      setCode(newCode);
      
      // Focus the last filled input or the last input
      const targetIndex = Math.min(cleanText.length, 5);
      inputRefs.current[targetIndex]?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const finalCode = code.join('');

    if (finalCode.length < 6) {
      setError('Vui lòng nhập đủ 6 ký tự của mã chia sẻ.');
      return;
    }

    try {
      await onRedeem(finalCode);
      // Clear inputs upon success
      setCode(Array(6).fill(''));
      inputRefs.current[0]?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi mã chia sẻ');
    }
  };

  const isComplete = code.join('').length === 6;

  return (
    <form className={styles.container} onSubmit={handleSubmit} aria-label="Nhập mã chia sẻ">
      <h3 className={styles.title}>Nhập mã chia sẻ</h3>
      <p className={styles.subtitle}>Nhập mã gồm 6 ký tự để sao chép bộ đề được chia sẻ vào thư viện của bạn</p>

      <div className={styles.otpRow}>
        {code.map((char, index) => (
          <input
            key={index}
            type="text"
            className={styles.otpInput}
            maxLength={6} // allow paste handling
            value={char}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            disabled={isLoading}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            aria-label={`Ký tự thứ ${index + 1}`}
          />
        ))}
      </div>

      {error && <div className={styles.errorText} role="alert">{error}</div>}

      <button
        type="submit"
        className={styles.redeemBtn}
        disabled={!isComplete || isLoading}
      >
        {isLoading ? 'Đang nhập...' : 'Nhập bộ đề'}
      </button>
    </form>
  );
}
