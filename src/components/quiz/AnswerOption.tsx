import styles from './AnswerOption.module.css';

interface AnswerOptionProps {
  optionText: string;
  labelIndex: number;
  isSelected: boolean;
  isCorrectFeedback?: boolean;
  isIncorrectFeedback?: boolean;
  isDisabled?: boolean;
  onClick: () => void;
}

export function AnswerOption({
  optionText,
  labelIndex,
  isSelected,
  isCorrectFeedback,
  isIncorrectFeedback,
  isDisabled = false,
  onClick,
}: AnswerOptionProps) {
  const letters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const labelLetter = letters[labelIndex] ?? String(labelIndex + 1);

  let statusClass = '';
  if (isCorrectFeedback) {
    statusClass = styles.correct;
  } else if (isIncorrectFeedback) {
    statusClass = styles.incorrect;
  } else if (isSelected) {
    statusClass = styles.selected;
  }

  return (
    <button
      type="button"
      className={`${styles.optionBtn} ${statusClass}`}
      onClick={onClick}
      disabled={isDisabled}
    >
      <span className={styles.badge}>{labelLetter}</span>
      <span className={styles.text}>{optionText}</span>
    </button>
  );
}
