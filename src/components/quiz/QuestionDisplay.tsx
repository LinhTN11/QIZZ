import React from 'react';
import { Question } from '@/types/models';
import { TranslationMode } from '@/hooks/useQuestionTranslator';
import styles from './QuestionDisplay.module.css';

interface QuestionDisplayProps {
  question: Question;
  children?: React.ReactNode;
  isDrawerOpen?: boolean;
  translatedText?: string;
  translationMode?: TranslationMode;
}

export function QuestionDisplay({
  question,
  children,
  isDrawerOpen,
  translatedText,
  translationMode = 'off',
}: QuestionDisplayProps) {
  const showOriginal = translationMode !== 'translated';
  const showTranslation = translationMode !== 'off' && Boolean(translatedText);

  const isLong = (showOriginal ? question.question_text : translatedText || '').length > 100;
  const hasImage = Boolean(question.image_url);

  return (
    <div
      className={`${styles.bezel} ${hasImage ? styles.hasImage : ''} ${
        isDrawerOpen ? styles.drawerOpenCard : ''
      }`}
    >
      <div className={styles.questionCard}>
        {hasImage && question.image_url && (
          <div className={styles.imageSection}>
            <img src={question.image_url} alt="Minh họa câu hỏi" className={styles.image} />
          </div>
        )}
        <div className={styles.contentSection}>
          <div className={`${styles.questionText} ${isLong ? styles.textLong : ''}`}>
            {showOriginal && <div>{question.question_text}</div>}
            {showTranslation && (
              <div className={`${styles.translationText} ${showOriginal ? styles.bilingual : ''}`}>
                {translatedText}
              </div>
            )}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
