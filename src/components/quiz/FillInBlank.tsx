import styles from './FillInBlank.module.css';

interface FillInBlankProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isCorrectFeedback?: boolean;
  isIncorrectFeedback?: boolean;
  isDisabled?: boolean;
}

export function FillInBlank({
  value,
  onChange,
  onSubmit,
  isCorrectFeedback,
  isIncorrectFeedback,
  isDisabled = false,
}: FillInBlankProps) {
  let statusClass = '';
  if (isCorrectFeedback) {
    statusClass = styles.correct;
  } else if (isIncorrectFeedback) {
    statusClass = styles.incorrect;
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !isDisabled && value.trim()) {
      onSubmit();
    }
  };

  return (
    <div className={styles.container}>
      <input
        type="text"
        className={`${styles.input} ${statusClass}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Nhập câu trả lời của bạn..."
        disabled={isDisabled}
        autoFocus
      />
      {!isCorrectFeedback && !isIncorrectFeedback && (
        <button
          type="button"
          className={styles.submitBtn}
          onClick={onSubmit}
          disabled={isDisabled || !value.trim()}
        >
          Xác nhận
        </button>
      )}
    </div>
  );
}
