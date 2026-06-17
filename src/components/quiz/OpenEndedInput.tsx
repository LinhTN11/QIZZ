import styles from './OpenEndedInput.module.css';

interface OpenEndedInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isFeedbackMode?: boolean;
  isDisabled?: boolean;
}

export function OpenEndedInput({
  value,
  onChange,
  onSubmit,
  isFeedbackMode = false,
  isDisabled = false,
}: OpenEndedInputProps) {
  return (
    <div className={styles.container}>
      <textarea
        className={styles.textarea}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Type your answer or notes here..."
        disabled={isDisabled || isFeedbackMode}
        rows={6}
        autoFocus
      />
      {!isFeedbackMode && (
        <button
          type="button"
          className={styles.submitBtn}
          onClick={onSubmit}
          disabled={isDisabled || !value.trim()}
        >
          Reveal Answer & Continue
        </button>
      )}
    </div>
  );
}
