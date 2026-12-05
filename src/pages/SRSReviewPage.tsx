import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useSRSStore } from '@/stores/srsStore';
import { useAuthStore } from '@/stores/authStore';
import { questionRepository } from '@/data/repositories/questionRepository';
import { QuestionDisplay } from '@/components/quiz/QuestionDisplay';
import { AnswerOption } from '@/components/quiz/AnswerOption';
import { FillInBlank } from '@/components/quiz/FillInBlank';
import { OpenEndedInput } from '@/components/quiz/OpenEndedInput';
import { SRSRatingButtons } from '@/components/quiz/SRSRatingButtons';
import { scoreAnswer } from '@/engines/scoringEngine';
import { Question, AnswerOption as OptionType, FillInBlankAnswer, QuestionType, SRSRating } from '@/types/models';
import { useQuestionTranslator } from '@/hooks/useQuestionTranslator';
import { TranslationControl } from '@/components/quiz/TranslationControl';
import styles from './SRSReviewPage.module.css';

export function SRSReviewPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const dueCards = useSRSStore((state) => state.dueCards);
  const fetchDueCards = useSRSStore((state) => state.fetchDueCards);
  const submitReview = useSRSStore((state) => state.submitReview);
  const isLoading = useSRSStore((state) => state.isLoading);

  const [cardIndex, setCardIndex] = useState(0);
  const [activeQuestion, setActiveQuestion] = useState<Question | null>(null);
  const [options, setOptions] = useState<OptionType[]>([]);
  const [fibAnswer, setFibAnswer] = useState<FillInBlankAnswer | null>(null);

  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [isAnswerRevealed, setIsAnswerRevealed] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);

  const {
    mode: translationMode,
    setMode: setTranslationMode,
    getTranslationOnly,
    isLoading: isTranslating,
  } = useQuestionTranslator(
    activeQuestion?.question_text || '',
    activeQuestion?.explanation || null,
    options
  );

  // Fetch due cards on mount
  useEffect(() => {
    if (user) {
      void fetchDueCards(user.id);
    }
  }, [user, fetchDueCards]);

  // Load question and answers for active card
  useEffect(() => {
    if (cardIndex >= dueCards.length) return;

    const activeCard = dueCards[cardIndex];
    const loadQuestionData = async () => {
      try {
        const q = await questionRepository.findQuestionById(activeCard.question_id);
        if (q) {
          const opts = await questionRepository.listAnswerOptions(q.id);
          const fib = await questionRepository.findFillInBlankAnswer(q.id);
          setActiveQuestion(q);
          setOptions(opts);
          setFibAnswer(fib);
        }
      } catch (err) {
        console.error('Failed to load card question data:', err);
      }
    };

    void loadQuestionData();
    setIsAnswerRevealed(false);
    setSelectedOptionIds([]);
    setTextAnswer('');
  }, [cardIndex, dueCards]);

  if (isLoading && dueCards.length === 0) {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.body}>Loading due cards...</div>
      </div>
    );
  }

  // Handle Quit
  const handleQuit = () => {
    navigate('/dashboard');
  };

  const handleChoiceSelect = (optionId: string) => {
    if (isAnswerRevealed || !activeQuestion) return;

    if (activeQuestion.type === QuestionType.SINGLE_CHOICE) {
      setSelectedOptionIds([optionId]);
      // Auto score single choice on selection
      const opts = options || [];
      const score = scoreAnswer(activeQuestion, opts, null, {
        selectedOptionIds: [optionId],
        textAnswer: null,
      });
      setIsCorrect(score.isCorrect);
      setIsAnswerRevealed(true);
    } else {
      setSelectedOptionIds((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
      );
    }
  };

  const handleCheckAnswer = () => {
    if (!activeQuestion) return;

    if (activeQuestion.type === QuestionType.MULTIPLE_CHOICE) {
      const score = scoreAnswer(activeQuestion, options, null, {
        selectedOptionIds,
        textAnswer: null,
      });
      setIsCorrect(score.isCorrect);
    } else if (activeQuestion.type === QuestionType.FILL_IN_BLANK) {
      const score = scoreAnswer(activeQuestion, [], fibAnswer, {
        selectedOptionIds: [],
        textAnswer,
      });
      setIsCorrect(score.isCorrect);
    } else {
      // Open ended is self-evaluated, automatically "correct" for scoring mechanics
      setIsCorrect(true);
    }

    setIsAnswerRevealed(true);
  };

  const handleSelectRating = async (rating: SRSRating) => {
    if (!user || cardIndex >= dueCards.length) return;

    const activeCard = dueCards[cardIndex];
    await submitReview(user.id, activeCard, rating);
    setCardIndex((prev) => prev + 1);
  };

  // 1. Completion view
  if (dueCards.length === 0 || cardIndex >= dueCards.length) {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.body}>
          <div className={styles.summaryContainer}>
            <h1 className={styles.summaryTitle}>🎉 Review Completed!</h1>
            <p className={styles.summaryText}>
              All caught up! You have reviewed all due cards in your spaced-repetition library.
            </p>
            <button type="button" className={styles.summaryBtn} onClick={handleQuit}>
              Go to Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeCard = dueCards[cardIndex];

  return (
    <div className={styles.fullscreenContainer}>
      <header className={styles.header}>
        <button type="button" className={styles.quitBtn} onClick={handleQuit}>
          Quit
        </button>
        <span className={styles.progressLabel}>
          Card {cardIndex + 1} of {dueCards.length}
        </span>
        <TranslationControl mode={translationMode} onChange={setTranslationMode} isLoading={isTranslating} />
      </header>

      <main className={styles.body}>
        {activeQuestion && (
          <QuestionDisplay
            question={activeQuestion}
            translatedText={getTranslationOnly(activeQuestion.question_text)}
            translationMode={translationMode}
          >
            <div className={styles.answerArea}>
              {/* Choices */}
              {(activeQuestion.type === QuestionType.SINGLE_CHOICE ||
                activeQuestion.type === QuestionType.MULTIPLE_CHOICE) && (
                <>
                  {options.map((opt, optIdx) => {
                    const isSelected = selectedOptionIds.includes(opt.id);
                    let isCorrectFeedback: boolean | undefined = undefined;
                    let isIncorrectFeedback: boolean | undefined = undefined;

                    if (isAnswerRevealed) {
                      if (opt.is_correct) {
                        isCorrectFeedback = true;
                      } else if (isSelected && !opt.is_correct) {
                        isIncorrectFeedback = true;
                      }
                    }

                    return (
                      <AnswerOption
                        key={opt.id}
                        optionText={opt.option_text}
                        labelIndex={optIdx}
                        isSelected={isSelected}
                        isCorrectFeedback={isCorrectFeedback}
                        isIncorrectFeedback={isIncorrectFeedback}
                        isDisabled={isAnswerRevealed}
                        onClick={() => handleChoiceSelect(opt.id)}
                        translatedText={getTranslationOnly(opt.option_text)}
                        translationMode={translationMode}
                      />
                    );
                  })}

                  {activeQuestion.type === QuestionType.MULTIPLE_CHOICE && !isAnswerRevealed && (
                    <button
                      type="button"
                      className={styles.revealBtn}
                      onClick={handleCheckAnswer}
                      disabled={selectedOptionIds.length === 0}
                    >
                      Check Answer
                    </button>
                  )}
                </>
              )}

              {/* Fill in the Blank */}
              {activeQuestion.type === QuestionType.FILL_IN_BLANK && (
                <FillInBlank
                  value={textAnswer}
                  onChange={setTextAnswer}
                  onSubmit={handleCheckAnswer}
                  isCorrectFeedback={isAnswerRevealed ? isCorrect : undefined}
                  isIncorrectFeedback={isAnswerRevealed ? !isCorrect : undefined}
                  isDisabled={isAnswerRevealed}
                />
              )}

              {/* Open Ended */}
              {activeQuestion.type === QuestionType.OPEN_ENDED && (
                <OpenEndedInput
                  value={textAnswer}
                  onChange={setTextAnswer}
                  onSubmit={handleCheckAnswer}
                  isFeedbackMode={isAnswerRevealed}
                  isDisabled={isAnswerRevealed}
                />
              )}
            </div>

            {/* Answer Revealed details */}
            {isAnswerRevealed && (
              <>
                {activeQuestion.type !== QuestionType.OPEN_ENDED && (
                  <div
                    className={`${styles.feedbackBox} ${
                      isCorrect ? styles.feedbackCorrect : styles.feedbackWrong
                    }`}
                  >
                    <div className={styles.feedbackTitle}>
                      {isCorrect ? (
                        <span className={styles.feedbackTitleContent}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={styles.feedbackSvg}>
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                          Correct!
                        </span>
                      ) : (
                        <span className={styles.feedbackTitleContent}>
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={styles.feedbackSvg}>
                            <line x1="18" y1="6" x2="6" y2="18"></line>
                            <line x1="6" y1="6" x2="18" y2="18"></line>
                          </svg>
                          Incorrect
                        </span>
                      )}
                    </div>
                     {Boolean(activeQuestion.explanation?.trim()) && (
                      <div className={styles.explanation}>
                        <strong>Explanation:</strong>
                        {translationMode !== 'translated' && <div>{activeQuestion.explanation}</div>}
                        {translationMode !== 'off' && getTranslationOnly(activeQuestion.explanation) && (
                          <div style={{
                            marginTop: translationMode === 'bilingual' ? 'var(--space-2)' : '0',
                            paddingTop: translationMode === 'bilingual' ? 'var(--space-2)' : '0',
                            borderTop: translationMode === 'bilingual' ? '1px dashed rgba(128, 128, 128, 0.15)' : 'none',
                            color: translationMode === 'bilingual' ? 'var(--color-text-secondary)' : 'inherit',
                            fontStyle: translationMode === 'bilingual' ? 'italic' : 'normal'
                          }}>
                            {getTranslationOnly(activeQuestion.explanation)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeQuestion.type === QuestionType.OPEN_ENDED && Boolean(activeQuestion.explanation?.trim()) && (
                  <div className={styles.feedbackBox} style={{ background: 'var(--color-bg-secondary)' }}>
                    <div className={styles.feedbackTitle} style={{ color: 'var(--color-text-primary)' }}>
                      Reference Answer & Explanation:
                    </div>
                    <div className={styles.explanation}>
                      {translationMode !== 'translated' && <div>{activeQuestion.explanation}</div>}
                      {translationMode !== 'off' && getTranslationOnly(activeQuestion.explanation) && (
                        <div style={{
                          marginTop: translationMode === 'bilingual' ? 'var(--space-2)' : '0',
                          paddingTop: translationMode === 'bilingual' ? 'var(--space-2)' : '0',
                          borderTop: translationMode === 'bilingual' ? '1px dashed rgba(128, 128, 128, 0.15)' : 'none',
                          color: translationMode === 'bilingual' ? 'var(--color-text-secondary)' : 'inherit',
                          fontStyle: translationMode === 'bilingual' ? 'italic' : 'normal'
                        }}>
                          {getTranslationOnly(activeQuestion.explanation)}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Rating buttons */}
                <div className={styles.ratingSection}>
                  <div className={styles.ratingTitle}>Rate your recall:</div>
                  <SRSRatingButtons card={activeCard} onSelectRating={handleSelectRating} />
                </div>
              </>
            )}
          </QuestionDisplay>
        )}
      </main>
    </div>
  );
}
