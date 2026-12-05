import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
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
    isTimerPaused,
    isGraceActive,
    graceSeconds,
    correctCount,
    totalAnswered,
    isRemoteSession,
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

  const [breakDuration, setBreakDuration] = useState<number | null>(null);
  const [breakSecondsLeft, setBreakSecondsLeft] = useState(0);
  const [breakSecondsElapsed, setBreakSecondsElapsed] = useState(0);

  // Break timer effect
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
        setBreakSecondsLeft((prev) => {
          if (prev <= 1) {
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [sessionState, breakDuration]);

  const formatMMSS = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // 1. Guard against non-initialized session
  useEffect(() => {
    if (!sessionId || !quizSet) {
      navigate('/quizzes');
    }
  }, [sessionId, quizSet, navigate]);

  // 2. Countdown logic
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

  // 3. Navigation to results when session ends
  useEffect(() => {
    if (sessionState === 'results' && sessionId) {
      navigate(`/quiz/results/${sessionId}`);
    }
  }, [sessionState, sessionId, navigate]);

  // 4. Reset or load options when question changes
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
  const options = activeQuestionId ? (answerOptionsMap[activeQuestionId] || EMPTY_OPTIONS) : EMPTY_OPTIONS;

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

  if (!sessionId || !quizSet) return null;

  const handleChoiceSelect = (optionId: string) => {
    if (feedbackState !== 'none' || isSubmitting || Boolean(answeredMap[currentIndex])) return;

    if (activeQuestion?.type === QuestionType.SINGLE_CHOICE) {
      setSelectedOptionIds([optionId]);
      // Single choice auto-submits on click
      void handleAnswerSubmit([optionId], null);
    } else {
      setSelectedOptionIds((prev) =>
        prev.includes(optionId) ? prev.filter((id) => id !== optionId) : [...prev, optionId]
      );
    }
  };

  const handleAnswerSubmit = async (optionsToSubmit = selectedOptionIds, textToSubmit: string | null = textAnswer) => {
    if (feedbackState !== 'none' || isSubmitting || !activeQuestion || Boolean(answeredMap[currentIndex])) return;

    setIsSubmitting(true);
    try {
      await submitAnswer(activeQuestion.id, {
        selectedOptionIds: optionsToSubmit,
        textAnswer: textToSubmit,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuit = () => {
    if (confirm('Are you sure you want to quit the quiz? Your progress will not be saved.')) {
      cleanupSession();
      navigate(isRemoteSession ? '/explore' : `/quizzes/${quizSet.id}`);
    }
  };

  const handleFinish = async () => {
    if (isFinishing) return;
    const unansweredCount = questionQueue.length - Object.keys(answeredMap).length;
    let message = 'Bạn có chắc chắn muốn nộp bài và kết thúc bài làm?';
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

  // Render elements depending on current state
  if (sessionState === 'countdown') {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.countdownOverlay}>
          {localCountdown}
          <div className={styles.countdownLabel}>Prepare Yourself...</div>
        </div>
      </div>
    );
  }

  if (sessionState === 'paused') {
    const accuracy = totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;
    const strokeDashoffset = breakDuration && breakDuration > 0
      ? 314.16 - (314.16 * breakSecondsLeft) / breakDuration
      : 0;

    return (
      <div className={styles.pauseOverlayContainer}>
        <button
          type="button"
          className={styles.backBtnTop}
          onClick={resumeSession}
          aria-label="Quay lại bài học"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12"></line>
            <polyline points="12 19 5 12 12 5"></polyline>
          </svg>
          Quay lại
        </button>
        <div className={styles.pauseWrapper}>
          {/* Header */}
          <div className={styles.pauseHeader}>
            <h1 className={styles.pauseTitle}>Quiz Paused</h1>
            <p className={styles.pauseSubtitle}>Take a scientific break to rest your mind and restore focus.</p>
          </div>

          <div className={styles.pauseMain}>
            {/* Left column: Mindful break & Timer */}
            <div className={styles.pauseLeft}>
              <div className={styles.timerWidget}>
                {breakDuration === null ? (
                  <div className={styles.manualTimer}>
                    <div className={styles.pulseDot} />
                    <div className={styles.timerValue}>{formatMMSS(breakSecondsElapsed)}</div>
                    <div className={styles.timerLabel}>Paused Time (Elapsed)</div>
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
                        <div className={styles.countdownLabel}>Break Timer</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Break controls */}
                <div className={styles.breakControls}>
                  {breakDuration === null ? (
                    <>
                      <div className={styles.controlHelp}>Set a timed break to prevent over-resting:</div>
                      <div className={styles.breakOptions}>
                        <button
                          type="button"
                          className={styles.breakBtn}
                          onClick={() => {
                            setBreakDuration(60);
                            setBreakSecondsLeft(60);
                          }}
                        >
                          1 Min
                        </button>
                        <button
                          type="button"
                          className={styles.breakBtn}
                          onClick={() => {
                            setBreakDuration(180);
                            setBreakSecondsLeft(180);
                          }}
                        >
                          3 Mins
                        </button>
                        <button
                          type="button"
                          className={styles.breakBtn}
                          onClick={() => {
                            setBreakDuration(300);
                            setBreakSecondsLeft(300);
                          }}
                        >
                          5 Mins
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={styles.cancelBreakBtn}
                      onClick={() => setBreakDuration(null)}
                    >
                      Switch to Unlimited Break
                    </button>
                  )}
                </div>
              </div>

              {/* Breathing visualization */}
              <div className={styles.breathWidget}>
                <div className={styles.breathPulseContainer}>
                  <div className={styles.breathRingOuter} />
                  <div className={styles.breathRingInner} />
                  <div className={styles.breathText}>Relax</div>
                </div>
                <div className={styles.breathCaption}>Follow the breathing indicator to lower cognitive fatigue.</div>
              </div>
            </div>

            {/* Right column: Performance Stats & Actions */}
            <div className={styles.pauseRight}>
              <h2 className={styles.statsTitle}>Session Stats</h2>
              <div className={styles.statsGrid}>
                <div className={styles.statCard}>
                  <div className={styles.statVal}>{currentIndex} / {questionQueue.length}</div>
                  <div className={styles.statLbl}>Progress</div>
                </div>
                <div className={styles.statCard}>
                  <div className={styles.statVal}>{accuracy}%</div>
                  <div className={styles.statLbl}>Accuracy</div>
                </div>
                <div className={styles.statCard}>
                  <div className={styles.statVal}>{correctCount}</div>
                  <div className={styles.statLbl}>Correct Answers</div>
                </div>
                <div className={styles.statCard}>
                  <div className={styles.statVal}>{totalAnswered - correctCount}</div>
                  <div className={styles.statLbl}>Incorrect Answers</div>
                </div>
              </div>

              <div className={timerMode !== TimerMode.NONE ? styles.quizTimeCard : styles.quizTimeUntimedCard}>
                {timerMode !== TimerMode.NONE && totalTimeRemaining !== null ? (
                  <>
                    <div className={styles.quizTimeVal}>{formatMMSS(totalTimeRemaining)}</div>
                    <div className={styles.quizTimeLbl}>Quiz Time Remaining</div>
                  </>
                ) : (
                  <>
                    <div className={styles.quizTimeVal}>Untimed</div>
                    <div className={styles.quizTimeLbl}>Quiz Timer Mode</div>
                  </>
                )}
              </div>

              <button type="button" className={styles.resumeActionBtn} onClick={resumeSession}>
                Resume Quiz
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (sessionState === 'timer_expired') {
    return (
      <div className={styles.fullscreenContainer}>
        <div className={styles.pausedOverlay}>
          <h1 className={styles.pausedTitle}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', display: 'inline-block', verticalAlign: 'middle' }}>
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            Time's Up!
          </h1>
          <p className={styles.pausedText}>The quiz timer has reached zero.</p>
          <button type="button" className={styles.resumeBtn} onClick={() => endSession()}>
            View Results
          </button>
        </div>
      </div>
    );
  }

  if (!activeQuestion) return null;

  // Active question answers check status for feedback
  const submittedAnswer = answeredMap[currentIndex];
  const isFeedbackMode = feedbackState !== 'none' || !!submittedAnswer;
  const isCorrect = feedbackState === 'correct' || (submittedAnswer ? submittedAnswer.is_correct : false);
  const hasExplanation = Boolean(activeQuestion.explanation?.trim());

  // Active timer details
  const timeLimit = quizSet.timer_seconds ?? 0;
  const timeRemaining =
    timerMode === TimerMode.PER_QUIZ
      ? totalTimeRemaining ?? 0
      : questionTimeRemaining ?? 0;

  return (
    <div className={`${styles.fullscreenContainer} ${isDrawerOpen ? styles.containerWithDrawer : ''}`}>
      {/* Left Drawer */}
      <div className={`${styles.drawer} ${isDrawerOpen ? styles.drawerOpen : ''}`}>
        <button
          type="button"
          className={styles.drawerToggleBtn}
          onClick={() => setIsDrawerOpen(!isDrawerOpen)}
          aria-label={isDrawerOpen ? "Đóng danh sách" : "Mở danh sách"}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            {isDrawerOpen ? (
              <polyline points="15 18 9 12 15 6"></polyline>
            ) : (
              <polyline points="9 18 15 12 9 6"></polyline>
            )}
          </svg>
        </button>

        <div className={styles.drawerHeader}>
          <span className={styles.drawerTitle}>Danh sách câu hỏi</span>
        </div>

        <div className={styles.drawerStats}>
          <div>Đã trả lời: {Object.keys(answeredMap).length} / {questionQueue.length}</div>
          <div>Đã đánh dấu: {Object.keys(bookmarkedMap).filter(id => bookmarkedMap[id]).length}</div>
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
              if (qAnswer.is_correct) {
                itemClass = `${styles.gridItem} ${styles.gridItemCorrect}`;
              } else {
                itemClass = `${styles.gridItem} ${styles.gridItemIncorrect}`;
              }
            } else if (isQBookmarked) {
              itemClass = `${styles.gridItem} ${styles.gridItemBookmarkedUnanswered}`;
            }

            return (
              <button
                key={`${qId}-${idx}`}
                type="button"
                className={itemClass}
                onClick={() => {
                  goToQuestion(idx);
                  if (window.innerWidth < 768) {
                    setIsDrawerOpen(false);
                  }
                }}
              >
                {idx + 1}
                {isQBookmarked && (
                  <div className={styles.bookmarkBadge}>
                    <svg width="10" height="13" viewBox="0 0 10 13" fill="currentColor">
                      <path d="M0 2Q0 0 2 0h6Q10 0 10 2v11l-5-3-5 3z" />
                    </svg>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Session Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <button type="button" className={styles.quitBtn} onClick={handleQuit}>
            Quit
          </button>
          <span>Score: {correctCount} / {totalAnswered}</span>
          <TranslationControl mode={translationMode} onChange={setTranslationMode} isLoading={isTranslating} />
        </div>
        <div className={styles.headerCenter}>
          <ProgressBar current={currentIndex} total={questionQueue.length} answeredCount={Object.keys(answeredMap).length} />
        </div>
        <div className={styles.headerRight}>
          {(Object.keys(answeredMap).length > 0 || currentIndex > 0 || currentIndex === questionQueue.length - 1) && (
            <button
              type="button"
              className={styles.submitQuizBtn}
              onClick={handleFinish}
              disabled={isFinishing}
            >
              {isFinishing ? 'Đang nộp...' : 'Nộp bài'}
            </button>
          )}
          {timerMode !== TimerMode.NONE ? (
            <div className={styles.timerWrapper}>
              <TimerDisplay
                timeRemaining={timeRemaining}
                totalTime={timerMode === TimerMode.PER_QUIZ ? timeLimit : timeLimit}
                isGraceActive={isGraceActive}
              />
            </div>
          ) : (
            <button type="button" className={styles.quitBtn} onClick={pauseSession}>
              Pause
            </button>
          )}
        </div>
      </header>

      {/* Main Body */}
      <main className={styles.body}>
        <div className={`${styles.contentLayout} ${activeQuestion.image_url ? styles.hasImageContainer : ''} ${isDrawerOpen ? styles.drawerOpenContainer : ''}`}>
          <QuestionDisplay
            question={activeQuestion}
            isDrawerOpen={isDrawerOpen}
            translatedText={getTranslationOnly(activeQuestion.question_text)}
            translationMode={translationMode}
          >
            <div className={styles.answerArea}>
              {/* 1. Choice Based Questions */}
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
                      Submit Answer
                    </button>
                  )}
                </>
              )}

              {/* 2. Fill In The Blank Questions */}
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

              {/* 3. Open Ended Questions */}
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

            {/* Inline Feedback details (shown only if there is NO explanation) */}
            {isFeedbackMode && !hasExplanation && (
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
              </div>
            )}

            {/* Navigation & Bookmarks Control Panel */}
            <div className={styles.navigationControls}>
              <button
                type="button"
                className={`${styles.navBtn} ${styles.bookmarkBtn} ${bookmarkedMap[activeQuestion.id] ? styles.bookmarked : ''}`}
                onClick={() => toggleBookmark(activeQuestion.id)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill={bookmarkedMap[activeQuestion.id] ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
                </svg>
                {bookmarkedMap[activeQuestion.id] ? 'Đã đánh dấu' : 'Đánh dấu'}
              </button>

              <div className={styles.navArrows}>
                <button
                  type="button"
                  className={styles.navBtn}
                  disabled={currentIndex === 0}
                  onClick={() => goToQuestion(currentIndex - 1)}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="19" y1="12" x2="5" y2="12"></line>
                    <polyline points="12 19 5 12 12 5"></polyline>
                  </svg>
                  Câu trước
                </button>

                <button
                  type="button"
                  className={styles.navBtn}
                  disabled={currentIndex === questionQueue.length - 1}
                  onClick={() => goToQuestion(currentIndex + 1)}
                >
                  Câu sau
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                    <polyline points="12 5 19 12 12 19"></polyline>
                  </svg>
                </button>
              </div>
            </div>
          </QuestionDisplay>

          {/* Sidebar Feedback details (shown only if there IS an explanation) */}
          {isFeedbackMode && hasExplanation && (
            <div
              className={`${styles.feedbackCard} ${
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
              <div className={styles.explanation}>
                <strong>Explanation: </strong>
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
        </div>
      </main>
    </div>
  );
}
