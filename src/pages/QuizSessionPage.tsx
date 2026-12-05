import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkSimple,
  CaretLeft,
  CaretRight,
  Check,
  Clock,
  ListBullets,
  PaperPlaneTilt,
  Pause,
  Play,
  X,
} from '@phosphor-icons/react';
import { useQuizSessionStore } from '@/stores/quizSessionStore';
import { QuestionDisplay } from '@/components/quiz/QuestionDisplay';
import { AnswerOption } from '@/components/quiz/AnswerOption';
import { FillInBlank } from '@/components/quiz/FillInBlank';
import { OpenEndedInput } from '@/components/quiz/OpenEndedInput';
import { TimerDisplay } from '@/components/quiz/TimerDisplay';
import { ProgressBar } from '@/components/quiz/ProgressBar';
import { AnswerOption as AnswerOptionModel, QuestionType, TimerMode } from '@/types/models';
import { useQuestionTranslator } from '@/hooks/useQuestionTranslator';
import { TranslationControl } from '@/components/quiz/TranslationControl';
import {
  EASE_EMPHASIZED,
  feedbackRevealVariants,
  modalOverlayVariants,
  modalPanelVariants,
  questionSlideVariants,
  SPRING_SURFACE,
} from '@/styles/motion';
import styles from './QuizSessionPage.module.css';

const EMPTY_OPTIONS: AnswerOptionModel[] = [];

export function QuizSessionPage() {
  const navigate = useNavigate();

  const {
    sessionId,
    quizSet,
    questions,
    answerOptionsMap,
    currentIndex,
    questionQueue,
    answeredMap,
    sessionState,
    feedbackState,
    timerMode,
    totalTimeRemaining,
    questionTimeRemaining,
    isGraceActive,
    correctCount,
    totalAnswered,
    isRemoteSession,
    splitLabel,
    completeCountdown,
    submitAnswer,
    nextQuestion,
    goToQuestion,
    toggleBookmark,
    bookmarkedMap,
    pauseSession,
    resumeSession,
    endSession,
    cleanupSession,
  } = useQuizSessionStore();

  const [localCountdown, setLocalCountdown] = useState(3);
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [direction, setDirection] = useState(1);
  const prevIndexRef = useRef(currentIndex);

  const [breakDuration, setBreakDuration] = useState<number | null>(null);
  const [breakSecondsLeft, setBreakSecondsLeft] = useState(0);
  const [breakSecondsElapsed, setBreakSecondsElapsed] = useState(0);

  useEffect(() => {
    if (currentIndex !== prevIndexRef.current) {
      setDirection(currentIndex > prevIndexRef.current ? 1 : -1);
      prevIndexRef.current = currentIndex;
    }
  }, [currentIndex]);

  useEffect(() => {
    if (sessionState !== 'paused') {
      setBreakDuration(null);
      setBreakSecondsLeft(0);
      setBreakSecondsElapsed(0);
      return;
    }

    const interval = setInterval(() => {
      setBreakSecondsElapsed((prev) => prev + 1);
      if (breakDuration !== null) {
        setBreakSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [sessionState, breakDuration]);

  const formatMMSS = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    if (!sessionId || !quizSet) {
      navigate('/quizzes');
    }
  }, [sessionId, quizSet, navigate]);

  useEffect(() => {
    if (sessionState !== 'countdown') return;

    setLocalCountdown(3);
    const interval = setInterval(() => {
      setLocalCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          completeCountdown();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [sessionState, completeCountdown]);

  useEffect(() => {
    if (sessionState === 'results' && sessionId) {
      navigate(`/quiz/results/${sessionId}`);
    }
  }, [sessionState, sessionId, navigate]);

  useEffect(() => {
    const activeQuestionId = questionQueue[currentIndex];
    if (activeQuestionId) {
      const answer = answeredMap[currentIndex];
      if (answer) {
        setSelectedOptionIds(answer.selected_option_ids || []);
        setTextAnswer(answer.text_answer || '');
        setIsSubmitting(false);
      } else {
        setSelectedOptionIds([]);
        setTextAnswer('');
        setIsSubmitting(false);
      }
    }
  }, [currentIndex, questionQueue, answeredMap]);

  const activeQuestionId = questionQueue[currentIndex];
  const activeQuestion = questions.find((q) => q.id === activeQuestionId);
  const options = activeQuestionId ? answerOptionsMap[activeQuestionId] || EMPTY_OPTIONS : EMPTY_OPTIONS;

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

  const handleAnswerSubmit = useCallback(
    async (optionsToSubmit = selectedOptionIds, textToSubmit: string | null = textAnswer) => {
      if (feedbackState !== 'none' || isSubmitting || !activeQuestion || Boolean(answeredMap[currentIndex])) {
        return;
      }

      setIsSubmitting(true);
      try {
        await submitAnswer(activeQuestion.id, {
          selectedOptionIds: optionsToSubmit,
          textAnswer: textToSubmit,
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [feedbackState, isSubmitting, activeQuestion, answeredMap, currentIndex, selectedOptionIds, textAnswer, submitAnswer],
  );

  const handleChoiceSelect = useCallback(
    (optionId: string) => {
      if (feedbackState !== 'none' || isSubmitting || Boolean(answeredMap[currentIndex])) return;

      if (activeQuestion?.type === QuestionType.SINGLE_CHOICE) {
        setSelectedOptionIds([optionId]);
        void handleAnswerSubmit([optionId], null);
      } else {
        setSelectedOptionIds((prev) =>
          prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId],
        );
      }
    },
    [feedbackState, isSubmitting, answeredMap, currentIndex, activeQuestion?.type, handleAnswerSubmit],
  );

  const handleStepQuestion = useCallback(
    (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= questionQueue.length) return;
      setDirection(targetIdx >= currentIndex ? 1 : -1);
      goToQuestion(targetIdx);
    },
    [currentIndex, goToQuestion, questionQueue.length],
  );

  // Desktop keyboard shortcuts (disabled when typing in inputs/textareas/selects)
  useEffect(() => {
    if (sessionState !== 'active' || !activeQuestion) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (event.key === 'Escape' && isDrawerOpen) {
        setIsDrawerOpen(false);
        return;
      }

      if (event.key === 'ArrowLeft' && currentIndex > 0) {
        event.preventDefault();
        handleStepQuestion(currentIndex - 1);
        return;
      }

      if (event.key === 'ArrowRight' && currentIndex < questionQueue.length - 1) {
        event.preventDefault();
        handleStepQuestion(currentIndex + 1);
        return;
      }

      if (event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        toggleBookmark(activeQuestion.id);
        return;
      }

      const isAnswered = feedbackState !== 'none' || Boolean(answeredMap[currentIndex]);
      if (
        !isAnswered &&
        (activeQuestion.type === QuestionType.SINGLE_CHOICE ||
          activeQuestion.type === QuestionType.MULTIPLE_CHOICE)
      ) {
        const num = parseInt(event.key, 10);
        if (!isNaN(num) && num >= 1 && num <= Math.min(8, options.length)) {
          event.preventDefault();
          handleChoiceSelect(options[num - 1].id);
          return;
        }
      }

      if (event.key === 'Enter') {
        if (isAnswered) {
          event.preventDefault();
          setDirection(1);
          void nextQuestion();
        } else if (
          activeQuestion.type === QuestionType.MULTIPLE_CHOICE &&
          selectedOptionIds.length > 0
        ) {
          event.preventDefault();
          void handleAnswerSubmit();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    sessionState,
    activeQuestion,
    isDrawerOpen,
    currentIndex,
    questionQueue.length,
    feedbackState,
    answeredMap,
    options,
    selectedOptionIds.length,
    handleStepQuestion,
    toggleBookmark,
    handleChoiceSelect,
    nextQuestion,
    handleAnswerSubmit,
  ]);

  if (!sessionId || !quizSet) return null;

  const handleQuit = () => {
    if (confirm('Bạn có chắc muốn thoát phiên học? Tiến độ chưa nộp sẽ không được lưu.')) {
      cleanupSession();
      navigate(isRemoteSession ? '/explore' : `/quizzes/${quizSet.id}`);
    }
  };

  const handleFinish = async () => {
    if (isFinishing) return;
    const unansweredCount = questionQueue.length - Object.keys(answeredMap).length;
    let message = 'Bạn có chắc chắn muốn nộp bài và kết thúc phiên học?';
    if (unansweredCount > 0) {
      message = `Bạn còn ${unansweredCount} câu hỏi chưa trả lời. Bạn có chắc chắn muốn nộp bài?`;
    }
    if (confirm(message)) {
      setIsFinishing(true);
      try {
        await endSession();
      } finally {
        setIsFinishing(false);
      }
    }
  };

  if (sessionState === 'countdown') {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.countdownOverlay}>
          <AnimatePresence mode="wait">
            <motion.span
              key={localCountdown}
              className={styles.countdownDigit}
              initial={{ opacity: 0, y: 12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ duration: 0.22, ease: EASE_EMPHASIZED }}
            >
              {localCountdown}
            </motion.span>
          </AnimatePresence>
          <div className={styles.countdownLabel}>Chuẩn bị bắt đầu...</div>
        </div>
      </div>
    );
  }

  if (sessionState === 'paused') {
    const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;
    const strokeDashoffset =
      breakDuration && breakDuration > 0 ? 314.16 - (314.16 * breakSecondsLeft) / breakDuration : 0;

    return (
      <motion.div
        className={styles.pauseOverlayContainer}
        variants={modalOverlayVariants}
        initial="hidden"
        animate="visible"
      >
        <motion.div className={styles.pauseBezel} variants={modalPanelVariants}>
          <div className={styles.pauseWrapper}>
            <div className={styles.pauseTopBar}>
              <button
                type="button"
                className={styles.backBtnTop}
                onClick={resumeSession}
                aria-label="Quay lại bài học"
              >
                <ArrowLeft size={15} weight="bold" aria-hidden="true" />
                <span>Quay lại bài học</span>
              </button>
              <span className={styles.pauseTag}>TẠM DỪNG</span>
            </div>

            <div className={styles.pauseHeader}>
              <h1 className={styles.pauseTitle}>Nghỉ ngơi chủ động</h1>
              <p className={styles.pauseSubtitle}>
                Giảm tải nhận thức trong vài phút trước khi tiếp tục ghi nhớ.
              </p>
            </div>

            <div className={styles.pauseMain}>
              <div className={styles.pauseLeft}>
                <div className={styles.timerWidget}>
                  {breakDuration === null ? (
                    <div className={styles.manualTimer}>
                      <div className={styles.timerValue}>{formatMMSS(breakSecondsElapsed)}</div>
                      <div className={styles.timerLabel}>Thời gian đã tạm dừng</div>
                    </div>
                  ) : (
                    <div className={styles.countdownTimer}>
                      <div className={styles.svgWrapper}>
                        <svg width="120" height="120" viewBox="0 0 120 120" className={styles.timerSvg}>
                          <circle cx="60" cy="60" r="50" className={styles.timerBgCircle} />
                          <circle
                            cx="60"
                            cy="60"
                            r="50"
                            className={styles.timerProgressCircle}
                            strokeDasharray="314.16"
                            strokeDashoffset={strokeDashoffset}
                            transform="rotate(-90 60 60)"
                          />
                        </svg>
                        <div className={styles.countdownCenter}>
                          <div className={styles.countdownValue}>{formatMMSS(breakSecondsLeft)}</div>
                          <div className={styles.countdownSubLabel}>Nghỉ ngơi</div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className={styles.breakControls}>
                    {breakDuration === null ? (
                      <>
                        <div className={styles.controlHelp}>Đặt hẹn giờ nghỉ ngắn:</div>
                        <div className={styles.breakOptions}>
                          <button
                            type="button"
                            className={styles.breakBtn}
                            onClick={() => {
                              setBreakDuration(60);
                              setBreakSecondsLeft(60);
                            }}
                          >
                            1 phút
                          </button>
                          <button
                            type="button"
                            className={styles.breakBtn}
                            onClick={() => {
                              setBreakDuration(180);
                              setBreakSecondsLeft(180);
                            }}
                          >
                            3 phút
                          </button>
                          <button
                            type="button"
                            className={styles.breakBtn}
                            onClick={() => {
                              setBreakDuration(300);
                              setBreakSecondsLeft(300);
                            }}
                          >
                            5 phút
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={styles.cancelBreakBtn}
                        onClick={() => setBreakDuration(null)}
                      >
                        Chuyển về nghỉ không giới hạn
                      </button>
                    )}
                  </div>
                </div>

                <div className={styles.breathWidget}>
                  <div className={styles.breathPulseContainer}>
                    <div className={styles.breathRingOuter} />
                    <div className={styles.breathRingInner} />
                    <div className={styles.breathText}>Thư giãn</div>
                  </div>
                  <div className={styles.breathCaption}>
                    Hít vào chậm rãi và thả lỏng mắt trong lúc đồng hồ đếm.
                  </div>
                </div>
              </div>

              <div className={styles.pauseRight}>
                <h2 className={styles.statsTitle}>Tiến độ phiên hiện tại</h2>
                <div className={styles.statsGrid}>
                  <div className={styles.statCard}>
                    <div className={styles.statVal}>
                      {currentIndex} / {questionQueue.length}
                    </div>
                    <div className={styles.statLbl}>Vị trí câu</div>
                  </div>
                  <div className={styles.statCard}>
                    <div className={styles.statVal}>{accuracy}%</div>
                    <div className={styles.statLbl}>Chính xác</div>
                  </div>
                  <div className={styles.statCard}>
                    <div className={styles.statVal}>{correctCount}</div>
                    <div className={styles.statLbl}>Câu đúng</div>
                  </div>
                  <div className={styles.statCard}>
                    <div className={styles.statVal}>{totalAnswered - correctCount}</div>
                    <div className={styles.statLbl}>Câu sai</div>
                  </div>
                </div>

                <div className={timerMode !== TimerMode.NONE ? styles.quizTimeCard : styles.quizTimeUntimedCard}>
                  {timerMode !== TimerMode.NONE && totalTimeRemaining !== null ? (
                    <>
                      <div className={styles.quizTimeVal}>{formatMMSS(totalTimeRemaining)}</div>
                      <div className={styles.quizTimeLbl}>Thời gian còn lại</div>
                    </>
                  ) : (
                    <>
                      <div className={styles.quizTimeVal}>Không giới hạn</div>
                      <div className={styles.quizTimeLbl}>Chế độ thời gian</div>
                    </>
                  )}
                </div>

                <button type="button" className={styles.resumeActionBtn} onClick={resumeSession}>
                  <Play size={16} weight="fill" aria-hidden="true" />
                  <span>Tiếp tục làm bài</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </motion.div>
    );
  }

  if (sessionState === 'timer_expired') {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.pausedOverlay}>
          <div className={styles.expiredIcon}>
            <Clock size={32} weight="duotone" aria-hidden="true" />
          </div>
          <h1 className={styles.pausedTitle}>Hết thời gian!</h1>
          <p className={styles.pausedText}>Thời gian quy định cho phiên làm bài đã kết thúc.</p>
          <button type="button" className={styles.resumeBtn} onClick={() => endSession()}>
            Xem kết quả
          </button>
        </div>
      </div>
    );
  }

  if (!activeQuestion) {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.pausedOverlay}>
          <h1 className={styles.pausedTitle}>Không tìm thấy câu hỏi</h1>
          <p className={styles.pausedText}>
            Bộ đề hiện tại chưa có câu hỏi khả dụng để hiển thị trong phiên làm bài.
          </p>
          <button
            type="button"
            className={styles.resumeBtn}
            onClick={() => {
              cleanupSession();
              navigate(isRemoteSession ? '/explore' : `/quizzes/${quizSet.id}`);
            }}
          >
            Quay lại bộ đề
          </button>
        </div>
      </div>
    );
  }

  const submittedAnswer = answeredMap[currentIndex];
  const isFeedbackMode = feedbackState !== 'none' || Boolean(submittedAnswer);
  const isCorrect =
    feedbackState === 'correct' || (submittedAnswer ? submittedAnswer.is_correct : false);
  const hasExplanation = Boolean(activeQuestion.explanation?.trim());

  const timeLimit = quizSet.timer_seconds ?? 0;
  const timeRemaining =
    timerMode === TimerMode.PER_QUIZ ? totalTimeRemaining ?? 0 : questionTimeRemaining ?? 0;

  return (
    <div className={styles.fullscreenContainer}>
      {/* Slide-over Question Navigator Drawer */}
      <AnimatePresence>
        {isDrawerOpen && (
          <motion.div
            className={styles.drawerBackdrop}
            variants={modalOverlayVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => setIsDrawerOpen(false)}
          />
        )}
      </AnimatePresence>

      <aside
        className={`${styles.drawer} ${isDrawerOpen ? styles.drawerOpen : ''}`}
        aria-label="Danh sách câu hỏi"
      >
        <button
          type="button"
          className={styles.drawerToggleBtn}
          onClick={() => setIsDrawerOpen(!isDrawerOpen)}
          aria-label={isDrawerOpen ? 'Đóng danh sách câu hỏi' : 'Mở danh sách câu hỏi'}
        >
          {isDrawerOpen ? (
            <CaretLeft size={16} weight="bold" aria-hidden="true" />
          ) : (
            <CaretRight size={16} weight="bold" aria-hidden="true" />
          )}
        </button>

        <div className={styles.drawerHeader}>
          <span className={styles.drawerTitle}>Mục lục câu hỏi</span>
          <button
            type="button"
            className={styles.drawerCloseIcon}
            onClick={() => setIsDrawerOpen(false)}
            aria-label="Đóng"
          >
            <X size={15} weight="bold" aria-hidden="true" />
          </button>
        </div>

        <div className={styles.drawerStats}>
          <span>Đã trả lời: {Object.keys(answeredMap).length} / {questionQueue.length}</span>
          <span>Đánh dấu: {Object.keys(bookmarkedMap).filter((id) => bookmarkedMap[id]).length}</span>
        </div>

        <div className={styles.questionGrid}>
          {questionQueue.map((qId, idx) => {
            const isQActive = idx === currentIndex;
            const qAnswer = answeredMap[idx];
            const isQBookmarked = bookmarkedMap[qId];

            let itemClass = styles.gridItem;
            if (isQActive) {
              itemClass = `${styles.gridItem} ${styles.gridItemActive}`;
            } else if (qAnswer) {
              itemClass = qAnswer.is_correct
                ? `${styles.gridItem} ${styles.gridItemCorrect}`
                : `${styles.gridItem} ${styles.gridItemIncorrect}`;
            } else if (isQBookmarked) {
              itemClass = `${styles.gridItem} ${styles.gridItemBookmarkedUnanswered}`;
            }

            return (
              <button
                key={`${qId}-${idx}`}
                type="button"
                className={itemClass}
                onClick={() => {
                  handleStepQuestion(idx);
                  if (window.innerWidth < 960) {
                    setIsDrawerOpen(false);
                  }
                }}
              >
                {idx + 1}
                {isQBookmarked && (
                  <span className={styles.bookmarkBadge} aria-hidden="true">
                    <BookmarkSimple size={14} weight="fill" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Session Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <button type="button" className={styles.quitBtn} onClick={handleQuit}>
            <ArrowLeft size={14} weight="bold" aria-hidden="true" />
            <span>Thoát</span>
          </button>
          <button
            type="button"
            className={styles.indexTriggerBtn}
            onClick={() => setIsDrawerOpen((prev) => !prev)}
            aria-label="Mở danh sách câu hỏi"
          >
            <ListBullets size={15} weight="bold" aria-hidden="true" />
          </button>
          <span className={styles.scoreBadge}>
            Đúng: <strong>{correctCount}</strong> / {totalAnswered}
          </span>
          {splitLabel && <span className={styles.splitBadge}>{splitLabel}</span>}
          <TranslationControl mode={translationMode} onChange={setTranslationMode} isLoading={isTranslating} />
        </div>

        <div className={styles.headerCenter}>
          <ProgressBar
            current={currentIndex}
            total={questionQueue.length}
            answeredCount={Object.keys(answeredMap).length}
          />
        </div>

        <div className={styles.headerRight}>
          {(Object.keys(answeredMap).length > 0 ||
            currentIndex > 0 ||
            currentIndex === questionQueue.length - 1) && (
            <button
              type="button"
              className={styles.submitQuizBtn}
              onClick={handleFinish}
              disabled={isFinishing}
            >
              <PaperPlaneTilt size={14} weight="bold" aria-hidden="true" />
              <span>{isFinishing ? 'Đang nộp...' : 'Nộp bài'}</span>
            </button>
          )}
          {timerMode !== TimerMode.NONE ? (
            <div className={styles.timerWrapper}>
              <TimerDisplay
                timeRemaining={timeRemaining}
                totalTime={timeLimit}
                isGraceActive={isGraceActive}
              />
            </div>
          ) : (
            <button type="button" className={styles.quitBtn} onClick={pauseSession}>
              <Pause size={14} weight="bold" aria-hidden="true" />
              <span>Tạm dừng</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Study Area */}
      <main className={styles.body}>
        <div
          className={`${styles.contentLayout} ${
            activeQuestion.image_url ? styles.hasImageContainer : ''
          }`}
        >
          <div className={styles.questionColumn}>
            <AnimatePresence mode="wait" custom={direction}>
              <motion.div
                key={`${activeQuestion.id}-${currentIndex}`}
                custom={direction}
                variants={questionSlideVariants}
                initial="enter"
                animate="center"
                exit="exit"
                className={styles.motionQuestionWrap}
              >
                <QuestionDisplay
                  question={activeQuestion}
                  isDrawerOpen={isDrawerOpen}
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

                          if (isFeedbackMode) {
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
                              isDisabled={isFeedbackMode || isSubmitting}
                              onClick={() => handleChoiceSelect(opt.id)}
                              translatedText={getTranslationOnly(opt.option_text)}
                              translationMode={translationMode}
                            />
                          );
                        })}

                        {activeQuestion.type === QuestionType.MULTIPLE_CHOICE && !isFeedbackMode && (
                          <button
                            type="button"
                            className={styles.multiSubmitBtn}
                            onClick={() => handleAnswerSubmit()}
                            disabled={selectedOptionIds.length === 0 || isSubmitting}
                          >
                            Xác nhận đáp án
                          </button>
                        )}
                      </>
                    )}

                    {activeQuestion.type === QuestionType.FILL_IN_BLANK && (
                      <FillInBlank
                        value={textAnswer}
                        onChange={setTextAnswer}
                        onSubmit={() => handleAnswerSubmit([], textAnswer)}
                        isCorrectFeedback={isFeedbackMode ? isCorrect : undefined}
                        isIncorrectFeedback={isFeedbackMode ? !isCorrect : undefined}
                        isDisabled={isFeedbackMode || isSubmitting}
                      />
                    )}

                    {activeQuestion.type === QuestionType.OPEN_ENDED && (
                      <OpenEndedInput
                        value={textAnswer}
                        onChange={setTextAnswer}
                        onSubmit={() => handleAnswerSubmit([], textAnswer)}
                        isFeedbackMode={isFeedbackMode}
                        isDisabled={isFeedbackMode || isSubmitting}
                      />
                    )}
                  </div>

                  {/* Inline Feedback when no explanation exists */}
                  <AnimatePresence>
                    {isFeedbackMode && !hasExplanation && (
                      <motion.div
                        variants={feedbackRevealVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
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
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Navigation & Bookmarks */}
                  <div className={styles.navigationControls}>
                    <button
                      type="button"
                      className={`${styles.navBtn} ${styles.bookmarkBtn} ${
                        bookmarkedMap[activeQuestion.id] ? styles.bookmarked : ''
                      }`}
                      onClick={() => toggleBookmark(activeQuestion.id)}
                    >
                      <BookmarkSimple
                        size={16}
                        weight={bookmarkedMap[activeQuestion.id] ? 'fill' : 'regular'}
                        aria-hidden="true"
                      />
                      <span>{bookmarkedMap[activeQuestion.id] ? 'Đã đánh dấu' : 'Đánh dấu'}</span>
                    </button>

                    <div className={styles.navArrows}>
                      <button
                        type="button"
                        className={styles.navBtn}
                        disabled={currentIndex === 0}
                        onClick={() => handleStepQuestion(currentIndex - 1)}
                      >
                        <ArrowLeft size={15} weight="bold" aria-hidden="true" />
                        <span>Câu trước</span>
                      </button>

                      <button
                        type="button"
                        className={`${styles.navBtn} ${isFeedbackMode ? styles.navBtnPrimary : ''}`}
                        onClick={() => {
                          if (currentIndex < questionQueue.length - 1) {
                            handleStepQuestion(currentIndex + 1);
                          } else {
                            setDirection(1);
                            void nextQuestion();
                          }
                        }}
                      >
                        <span>
                          {currentIndex === questionQueue.length - 1 ? 'Hoàn thành' : 'Câu sau'}
                        </span>
                        <ArrowRight size={15} weight="bold" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </QuestionDisplay>
              </motion.div>
            </AnimatePresence>

            <div className={styles.shortcutHint}>
              <span>Phím tắt: 1-4 chọn đáp án · ←/→ chuyển câu · Enter xác nhận / tiếp · B đánh dấu</span>
            </div>
          </div>

          {/* Explanation Sidebar Card */}
          <AnimatePresence>
            {isFeedbackMode && hasExplanation && (
              <motion.aside
                key={`explain-${activeQuestion.id}-${currentIndex}`}
                variants={feedbackRevealVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                transition={SPRING_SURFACE}
                className={`${styles.feedbackCard} ${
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
                <div className={styles.explanation}>
                  <div className={styles.explanationHeading}>Giải thích chi tiết</div>
                  {translationMode !== 'translated' && (
                    <div className={styles.explanationText}>{activeQuestion.explanation}</div>
                  )}
                  {translationMode !== 'off' && getTranslationOnly(activeQuestion.explanation) && (
                    <div
                      className={`${styles.explanationTranslated} ${
                        translationMode === 'bilingual' ? styles.explanationBilingual : ''
                      }`}
                    >
                      {getTranslationOnly(activeQuestion.explanation)}
                    </div>
                  )}
                </div>
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
