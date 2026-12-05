import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Check, CheckCircle, X } from '@phosphor-icons/react';
import { useSRSStore } from '@/stores/srsStore';
import { useAuthStore } from '@/stores/authStore';
import { questionRepository } from '@/data/repositories/questionRepository';
import { isFirebaseConfigured } from '@/data/firebaseClient';
import { fetchRemoteQuizData } from '@/engines/shareEngine';
import { cacheRemoteQuizLocally } from '@/utils/srsReconciler';
import { QuestionDisplay } from '@/components/quiz/QuestionDisplay';
import { AnswerOption } from '@/components/quiz/AnswerOption';
import { FillInBlank } from '@/components/quiz/FillInBlank';
import { OpenEndedInput } from '@/components/quiz/OpenEndedInput';
import { SRSRatingButtons } from '@/components/quiz/SRSRatingButtons';
import { scoreAnswer } from '@/engines/scoringEngine';
import {
  Question,
  AnswerOption as OptionType,
  FillInBlankAnswer,
  QuestionType,
  SRSRating,
} from '@/types/models';
import { useQuestionTranslator } from '@/hooks/useQuestionTranslator';
import { TranslationControl } from '@/components/quiz/TranslationControl';
import { feedbackRevealVariants, questionSlideVariants } from '@/styles/motion';
import styles from './SRSReviewPage.module.css';

export function SRSReviewPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;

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
  const [isCardQuestionMissing, setIsCardQuestionMissing] = useState(false);
  const [isLoadingQuestion, setIsLoadingQuestion] = useState(false);

  const {
    mode: translationMode,
    setMode: setTranslationMode,
    getTranslationOnly,
    isLoading: isTranslating,
  } = useQuestionTranslator(
    activeQuestion?.question_text || '',
    activeQuestion?.explanation || null,
    options,
  );

  useEffect(() => {
    if (userId) {
      void fetchDueCards(userId);
    }
  }, [userId, fetchDueCards]);

  useEffect(() => {
    if (cardIndex >= dueCards.length) return;

    let isCancelled = false;
    const activeCard = dueCards[cardIndex];
    const loadQuestionData = async () => {
      setIsLoadingQuestion(true);
      setIsCardQuestionMissing(false);
      setActiveQuestion(null);
      try {
        let q = await questionRepository.findQuestionById(activeCard.question_id);

        if (
          !q &&
          activeCard.quiz_set_id &&
          isFirebaseConfigured() &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          try {
            const remote = await fetchRemoteQuizData(activeCard.quiz_set_id);
            await cacheRemoteQuizLocally(
              remote.quizSet,
              remote.questions,
              remote.answerOptions,
              remote.fillInBlankAnswers,
              user?.id ?? null,
            );
            q = await questionRepository.findQuestionById(activeCard.question_id);
          } catch {
            // Remote quiz may be unavailable or deleted
          }
        }

        if (isCancelled) return;
        if (q) {
          const [opts, fib] = await Promise.all([
            questionRepository.listAnswerOptions(q.id),
            questionRepository.findFillInBlankAnswer(q.id),
          ]);
          if (isCancelled) return;
          setActiveQuestion(q);
          setOptions(opts);
          setFibAnswer(fib);
        } else {
          setIsCardQuestionMissing(true);
        }
      } catch (err) {
        console.error('Failed to load card question data:', err);
        if (!isCancelled) setIsCardQuestionMissing(true);
      } finally {
        if (!isCancelled) setIsLoadingQuestion(false);
      }
    };

    void loadQuestionData();
    setIsAnswerRevealed(false);
    setSelectedOptionIds([]);
    setTextAnswer('');

    return () => {
      isCancelled = true;
    };
  }, [cardIndex, dueCards, user?.id]);

  if (isLoading && dueCards.length === 0) {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.body}>Đang tải thẻ ôn tập...</div>
      </div>
    );
  }

  const handleQuit = () => {
    navigate('/dashboard');
  };

  const handleChoiceSelect = (optionId: string) => {
    if (isAnswerRevealed || !activeQuestion) return;

    if (activeQuestion.type === QuestionType.SINGLE_CHOICE) {
      setSelectedOptionIds([optionId]);
      const opts = options || [];
      const score = scoreAnswer(activeQuestion, opts, null, {
        selectedOptionIds: [optionId],
        textAnswer: null,
      });
      setIsCorrect(score.isCorrect);
      setIsAnswerRevealed(true);
    } else {
      setSelectedOptionIds((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId],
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

  if (dueCards.length === 0 || cardIndex >= dueCards.length) {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.body}>
          <div className={styles.summaryContainer}>
            <div className={styles.summaryIconBox}>
              <CheckCircle size={32} weight="duotone" aria-hidden="true" />
            </div>
            <h1 className={styles.summaryTitle}>Hoàn tất ôn tập</h1>
            <p className={styles.summaryText}>
              Bạn đã xử lý toàn bộ thẻ đến hạn trong thư viện lặp lại ngắt quãng.
            </p>
            <button type="button" className={styles.summaryBtn} onClick={handleQuit}>
              Quay về Tổng quan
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
          <ArrowLeft size={14} weight="bold" aria-hidden="true" />
          <span>Thoát</span>
        </button>
        <span className={styles.progressLabel}>
          Thẻ {cardIndex + 1} / {dueCards.length}
        </span>
        <TranslationControl mode={translationMode} onChange={setTranslationMode} isLoading={isTranslating} />
      </header>

      <main className={styles.body}>
        {isLoadingQuestion && !activeQuestion ? (
          <div className={styles.summaryContainer}>
            <p className={styles.summaryText}>Đang tải nội dung thẻ...</p>
          </div>
        ) : isCardQuestionMissing ? (
          <div className={styles.summaryContainer}>
            <h2 className={styles.summaryTitle}>Không tìm thấy câu hỏi gốc</h2>
            <p className={styles.summaryText}>
              Câu hỏi của thẻ này có thể đã bị xóa khỏi bộ đề nguồn hoặc cần kết nối mạng để tải lại.
            </p>
            <button
              type="button"
              className={styles.summaryBtn}
              onClick={() => setCardIndex((prev) => prev + 1)}
            >
              Bỏ qua thẻ này
            </button>
          </div>
        ) : null}

        <AnimatePresence mode="wait" custom={1}>
          {activeQuestion && (
            <motion.div
              key={`${activeCard.id}-${cardIndex}`}
              custom={1}
              variants={questionSlideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              className={styles.motionCardWrap}
            >
              <QuestionDisplay
                question={activeQuestion}
                translatedText={getTranslationOnly(activeQuestion.question_text)}
                translationMode={translationMode}
              >
                <div className={styles.answerArea}>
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
                          Kiểm tra đáp án
                        </button>
                      )}
                    </>
                  )}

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

                {isAnswerRevealed && (
                  <motion.div
                    variants={feedbackRevealVariants}
                    initial="hidden"
                    animate="visible"
                    className={styles.revealedStack}
                  >
                    {activeQuestion.type !== QuestionType.OPEN_ENDED && (
                      <div
                        className={`${styles.feedbackBox} ${
                          isCorrect ? styles.feedbackCorrect : styles.feedbackWrong
                        }`}
                      >
                        <div className={styles.feedbackTitle}>
                          <span className={styles.feedbackTitleContent}>
                            {isCorrect ? (
                              <>
                                <Check size={17} weight="bold" aria-hidden="true" />
                                <span>Chính xác</span>
                              </>
                            ) : (
                              <>
                                <X size={17} weight="bold" aria-hidden="true" />
                                <span>Chưa đúng</span>
                              </>
                            )}
                          </span>
                        </div>
                        {Boolean(activeQuestion.explanation?.trim()) && (
                          <div className={styles.explanation}>
                            <strong>Giải thích:</strong>
                            {translationMode !== 'translated' && <div>{activeQuestion.explanation}</div>}
                            {translationMode !== 'off' && getTranslationOnly(activeQuestion.explanation) && (
                              <div
                                className={
                                  translationMode === 'bilingual'
                                    ? styles.bilingualExplanation
                                    : undefined
                                }
                              >
                                {getTranslationOnly(activeQuestion.explanation)}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {activeQuestion.type === QuestionType.OPEN_ENDED &&
                      Boolean(activeQuestion.explanation?.trim()) && (
                        <div className={`${styles.feedbackBox} ${styles.feedbackNeutral}`}>
                          <div className={`${styles.feedbackTitle} ${styles.feedbackNeutralTitle}`}>
                            Đáp án tham khảo & Giải thích
                          </div>
                          <div className={styles.explanation}>
                            {translationMode !== 'translated' && <div>{activeQuestion.explanation}</div>}
                            {translationMode !== 'off' && getTranslationOnly(activeQuestion.explanation) && (
                              <div
                                className={
                                  translationMode === 'bilingual'
                                    ? styles.bilingualExplanation
                                    : undefined
                                }
                              >
                                {getTranslationOnly(activeQuestion.explanation)}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                    <div className={styles.ratingSection}>
                      <div className={styles.ratingTitle}>Đánh giá mức độ ghi nhớ</div>
                      <SRSRatingButtons card={activeCard} onSelectRating={handleSelectRating} />
                    </div>
                  </motion.div>
                )}
              </QuestionDisplay>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
