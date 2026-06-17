import React from 'react';
import { Question } from '@/types/models';
import styles from './QuestionDisplay.module.css';

interface QuestionDisplayProps {
  question: Question;
  children?: React.ReactNode;
  isDrawerOpen?: boolean;
}

export function QuestionDisplay({ question, children, isDrawerOpen }: QuestionDisplayProps) {
  const isLong = question.question_text.length > 100;
  const hasImage = !!question.image_url;
  
  return (
    <div className={`${styles.questionCard} ${hasImage ? styles.hasImage : ''} ${isDrawerOpen ? styles.drawerOpenCard : ''}`}>
      {hasImage && question.image_url && (
        <div className={styles.imageSection}>
          <img src={question.image_url} alt="Question visual" className={styles.image} />
        </div>
      )}
      <div className={styles.contentSection}>
        <div className={`${styles.questionText} ${isLong ? styles.textLong : ''}`}>
          {question.question_text}
        </div>
        {children}
      </div>
    </div>
  );
}
