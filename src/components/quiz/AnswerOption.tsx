import { motion } from 'framer-motion';
import { Check, X } from '@phosphor-icons/react';
import { TranslationMode } from '@/hooks/useQuestionTranslator';
import { SPRING_TACTILE } from '@/styles/motion';
import styles from './AnswerOption.module.css';

interface AnswerOptionProps {
  optionText: string;
  labelIndex: number;
  isSelected: boolean;
  isCorrectFeedback?: boolean;
  isIncorrectFeedback?: boolean;
  isDisabled?: boolean;
  onClick: () => void;
  translatedText?: string;
  translationMode?: TranslationMode;
}

export function AnswerOption({
  optionText,
  labelIndex,
  isSelected,
  isCorrectFeedback,
  isIncorrectFeedback,
  isDisabled = false,
  onClick,
  translatedText,
  translationMode = 'off',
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

  const showOriginal = translationMode !== 'translated';
  const showTranslation = translationMode !== 'off' && Boolean(translatedText);

  return (
    <motion.button
      type="button"
      className={`${styles.optionBtn} ${statusClass}`}
      onClick={onClick}
      disabled={isDisabled}
      whileTap={isDisabled ? undefined : { scale: 0.992 }}
      animate={isIncorrectFeedback ? { x: [0, -5, 4, -2, 0] } : { x: 0 }}
      transition={isIncorrectFeedback ? { duration: 0.28 } : SPRING_TACTILE}
    >
      <span className={styles.badge}>{labelLetter}</span>
      <span className={styles.text}>
        {showOriginal && <div>{optionText}</div>}
        {showTranslation && (
          <div className={`${styles.translationText} ${showOriginal ? styles.bilingual : ''}`}>
            {translatedText}
          </div>
        )}
      </span>
      {(isCorrectFeedback || isIncorrectFeedback) && (
        <span className={styles.statusIcon} aria-hidden="true">
          {isCorrectFeedback ? (
            <Check size={16} weight="bold" />
          ) : (
            <X size={16} weight="bold" />
          )}
        </span>
      )}
    </motion.button>
  );
}
