import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowRight,
  CaretDown,
  Check,
  Lightbulb,
  Medal,
  Target,
  Trophy,
  X,
} from '@phosphor-icons/react';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import { questionRepository } from '@/data/repositories/questionRepository';
import {
  QuizAttempt,
  AttemptAnswer,
  QuizSet,
  Question,
  AnswerOption,
  FillInBlankAnswer,
  QuestionType,
} from '@/types/models';
import { CompletedSessionResult, useQuizSessionStore } from '@/stores/quizSessionStore';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { firebaseAuth, firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';
import { fetchRemoteQuizData } from '@/engines/shareEngine';
import confetti from 'canvas-confetti';
import { EASE_EMPHASIZED, feedbackRevealVariants } from '@/styles/motion';
import styles from './ResultsPage.module.css';

function fireCelebrationConfetti() {
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  void confetti({
    particleCount: 80,
    spread: 65,
    origin: { y: 0.6 },
    colors: ['#1D54D8', '#157A54', '#E5A23C'],
  });
}

export function ResultsPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();
  const startSession = useQuizSessionStore((state) => state.startSession);

  const [attempt, setAttempt] = useState<QuizAttempt | null>(null);
  const [quizSet, setQuizSet] = useState<QuizSet | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [attemptAnswers, setAttemptAnswers] = useState<AttemptAnswer[]>([]);
  const [answerOptionsMap, setAnswerOptionsMap] = useState<Record<string, AnswerOption[]>>({});
  const [fillInBlankMap, setFillInBlankMap] = useState<Record<string, FillInBlankAnswer | null>>({});
  const [sessionMeta, setSessionMeta] = useState<Pick<
    CompletedSessionResult,
    'splitLabel' | 'splitConfig' | 'nextChunkConfig' | 'nextChunkLabel' | 'sourceSessionInput'
  > | null>(null);

  const [loading, setLoading] = useState(true);
  const [isRemoteResult, setIsRemoteResult] = useState(false);
  const [expandedQId, setExpandedQId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (!attemptId) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setAttempt(null);
    setQuizSet(null);
    setQuestions([]);
    setAttemptAnswers([]);
    setAnswerOptionsMap({});
    setFillInBlankMap({});
    setSessionMeta(null);
    setIsRemoteResult(false);
    setExpandedQId(null);
    setCurrentPage(1);

    const fetchRemoteAnswers = async (uid: string, targetAttemptId: string): Promise<AttemptAnswer[]> => {
      try {
        const answersSnap = await getDocs(
          query(
            collection(firestoreDb, 'qizz_attempt_answers'),
            where('user_id', '==', uid),
            where('attempt_id', '==', targetAttemptId),
          ),
        );

        return answersSnap.docs
          .map((d) => {
            const a = d.data();
            return {
              id: d.id,
              attempt_id: String(a.attempt_id),
              question_id: String(a.question_id),
              selected_option_ids: Array.isArray(a.selected_option_ids) ? a.selected_option_ids : [],
              text_answer: typeof a.text_answer === 'string' ? a.text_answer : null,
              is_correct: Boolean(a.is_correct),
              time_spent_seconds: Number(a.time_spent_seconds || 0),
              answered_at: String(a.answered_at || ''),
            };
          })
          .sort((a, b) => a.answered_at.localeCompare(b.answered_at));
      } catch (err) {
        console.error('Failed to fetch remote attempt answers:', err);
        return [];
      }
    };

    const loadData = async () => {
      try {
        const cachedResult = useQuizSessionStore.getState().lastCompletedResult;
        if (cachedResult && cachedResult.attempt.id === attemptId) {
          if (cancelled) return;
          setAttempt(cachedResult.attempt);
          setQuizSet(cachedResult.quizSet);
          setQuestions(cachedResult.questions);
          setAttemptAnswers(cachedResult.attemptAnswers);
          setAnswerOptionsMap(cachedResult.answerOptionsMap);
          setFillInBlankMap(cachedResult.fillInBlankMap);
          setIsRemoteResult(cachedResult.isRemoteSession);
          setSessionMeta({
            splitLabel: cachedResult.splitLabel,
            splitConfig: cachedResult.splitConfig,
            nextChunkConfig: cachedResult.nextChunkConfig,
            nextChunkLabel: cachedResult.nextChunkLabel,
            sourceSessionInput: cachedResult.sourceSessionInput,
          });

          if (cachedResult.attempt.score >= 80) {
            fireCelebrationConfetti();
          }
          return;
        }

        let attemptData = await attemptRepository.findAttemptById(attemptId);

        if (attemptData) {
          let answersList = await attemptRepository.listAnswers(attemptId);
          const quizData = await quizRepository.findById(attemptData.quiz_set_id);

          if (!quizData && isFirebaseConfigured()) {
            const remoteQuiz = await fetchRemoteQuizData(attemptData.quiz_set_id);
            if (answersList.length === 0) {
              const authUid =
                firebaseAuth.currentUser?.uid ||
                useAuthStore.getState().user?.id ||
                attemptData.user_id;
              if (authUid) {
                answersList = await fetchRemoteAnswers(authUid, attemptId);
              }
            }

            const optionsMap: Record<string, AnswerOption[]> = {};
            const fibMap: Record<string, FillInBlankAnswer | null> = {};
            for (const q of remoteQuiz.questions) {
              optionsMap[q.id] = remoteQuiz.answerOptions.filter((o) => o.question_id === q.id);
              fibMap[q.id] = remoteQuiz.fillInBlankAnswers.find((f) => f.question_id === q.id) || null;
            }

            if (cancelled) return;
            setIsRemoteResult(true);
            setAttempt(attemptData);
            setQuizSet(remoteQuiz.quizSet);
            setQuestions(remoteQuiz.questions);
            setAttemptAnswers(answersList);
            setAnswerOptionsMap(optionsMap);
            setFillInBlankMap(fibMap);

            if (attemptData.score >= 80) {
              fireCelebrationConfetti();
            }
            return;
          }

          if (quizData) {
            const questionsList = await questionRepository.listByQuizSet(attemptData.quiz_set_id);

            if (questionsList.length === 0) {
              const childQuizzes = await quizRepository.listChildren(attemptData.quiz_set_id);
              for (const child of childQuizzes) {
                const childQuestions = await questionRepository.listByQuizSet(child.id);
                questionsList.push(...childQuestions);
              }
            }

            const knownIds = new Set(questionsList.map((q) => q.id));
            for (const ans of answersList) {
              if (!knownIds.has(ans.question_id)) {
                const extraQ = await questionRepository.findQuestionById(ans.question_id);
                if (extraQ) {
                  questionsList.push(extraQ);
                  knownIds.add(extraQ.id);
                }
              }
            }

            const optionsMap: Record<string, AnswerOption[]> = {};
            const fibMap: Record<string, FillInBlankAnswer | null> = {};

            for (const q of questionsList) {
              optionsMap[q.id] = await questionRepository.listAnswerOptions(q.id);
              fibMap[q.id] = await questionRepository.findFillInBlankAnswer(q.id);
            }

            if (cancelled) return;
            setAttempt(attemptData);
            setQuizSet(quizData);
            setQuestions(questionsList);
            setAttemptAnswers(answersList);
            setAnswerOptionsMap(optionsMap);
            setFillInBlankMap(fibMap);

            if (attemptData.score >= 80) {
              fireCelebrationConfetti();
            }
            return;
          }
        }

        if (!attemptData && isFirebaseConfigured()) {
          const attemptSnap = await getDoc(doc(firestoreDb, 'qizz_attempts', attemptId));
          if (!attemptSnap.exists()) {
            return;
          }

          const remoteAttempt = attemptSnap.data();
          attemptData = {
            id: attemptSnap.id,
            user_id: String(remoteAttempt.user_id || ''),
            quiz_set_id: String(remoteAttempt.quiz_set_id || ''),
            started_at: String(remoteAttempt.started_at || ''),
            completed_at:
              typeof remoteAttempt.completed_at === 'string' ? remoteAttempt.completed_at : null,
            score: Number(remoteAttempt.score || 0),
            correct_count: Number(remoteAttempt.correct_count || 0),
            total_count: Number(remoteAttempt.total_count || 0),
            time_spent_seconds: Number(remoteAttempt.time_spent_seconds || 0),
            requeue_strategy_used: remoteAttempt.requeue_strategy_used,
          };

          const remoteQuiz = await fetchRemoteQuizData(attemptData.quiz_set_id);
          const authUid =
            firebaseAuth.currentUser?.uid ||
            useAuthStore.getState().user?.id ||
            attemptData.user_id;
          const mappedAnswers = authUid ? await fetchRemoteAnswers(authUid, attemptId) : [];

          const optionsMap: Record<string, AnswerOption[]> = {};
          const fibMap: Record<string, FillInBlankAnswer | null> = {};
          for (const q of remoteQuiz.questions) {
            optionsMap[q.id] = remoteQuiz.answerOptions.filter((o) => o.question_id === q.id);
            fibMap[q.id] = remoteQuiz.fillInBlankAnswers.find((f) => f.question_id === q.id) || null;
          }

          if (cancelled) return;
          setIsRemoteResult(true);
          setAttempt(attemptData);
          setQuizSet(remoteQuiz.quizSet);
          setQuestions(remoteQuiz.questions);
          setAttemptAnswers(mappedAnswers);
          setAnswerOptionsMap(optionsMap);
          setFillInBlankMap(fibMap);

          if (attemptData.score >= 80) {
            fireCelebrationConfetti();
          }
        }
      } catch (err) {
        console.error('Failed to load results data:', err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  if (loading) {
    return (
      <ContentLayout title="Kết quả phiên học">
        <div className={styles.loadingState}>Đang tổng hợp kết quả...</div>
      </ContentLayout>
    );
  }

  if (!attempt || !quizSet) {
    return (
      <ContentLayout title="Kết quả phiên học" showBackButton>
        <div className={styles.loadingState}>Không tìm thấy dữ liệu bài làm.</div>
      </ContentLayout>
    );
  }

  const handleRetry = () => {
    const allOptions: AnswerOption[] = [];
    const allFibs: FillInBlankAnswer[] = [];

    questions.forEach((q) => {
      const opts = answerOptionsMap[q.id] || [];
      allOptions.push(...opts);
      const fib = fillInBlankMap[q.id];
      if (fib) allFibs.push(fib);
    });

    startSession(quizSet, questions, allOptions, allFibs, {
      isRemoteSession: isRemoteResult,
      shuffleQuestions: sessionMeta?.sourceSessionInput?.shuffleQuestions ?? false,
      shuffleAnswers: sessionMeta?.sourceSessionInput?.shuffleAnswers ?? false,
    });
    navigate(`/quiz/session/${quizSet.id}`);
  };

  const handleContinueNextChunk = () => {
    const source = sessionMeta?.sourceSessionInput;
    const nextConfig = sessionMeta?.nextChunkConfig;
    if (!source || !nextConfig) return;

    startSession(quizSet, source.questions, source.options, source.fibs, {
      isRemoteSession: source.isRemoteSession,
      shuffleQuestions: source.shuffleQuestions,
      shuffleAnswers: source.shuffleAnswers,
      splitConfig: nextConfig,
    });
    navigate(`/quiz/session/${quizSet.id}`);
  };

  const handleBack = () => {
    navigate(isRemoteResult ? '/explore' : `/quizzes/${quizSet.id}`);
  };

  const formatTime = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}p ${seconds}s`;
  };

  const toggleExpand = (qId: string) => {
    setExpandedQId(expandedQId === qId ? null : qId);
  };

  const QUESTIONS_PER_PAGE = 6;
  const totalPages = Math.ceil(questions.length / QUESTIONS_PER_PAGE);
  const paginatedQuestions = questions.slice(
    (currentPage - 1) * QUESTIONS_PER_PAGE,
    currentPage * QUESTIONS_PER_PAGE,
  );

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    setExpandedQId(null);
    const element = document.getElementById('review-list-header');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('...');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (currentPage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  const ringRadius = 60;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedScore = Math.max(0, Math.min(100, attempt.score));
  const ringOffset = ringCircumference * (1 - clampedScore / 100);
  const scoreToneClass =
    clampedScore >= 80 ? styles.ringHigh : clampedScore >= 50 ? styles.ringMid : styles.ringLow;

  return (
    <ContentLayout title="Kết quả phiên học">
      <div className={styles.container}>
        {/* Score Summary Bezel Card */}
        <div className={styles.cardBezel}>
          <div className={styles.card}>
            {sessionMeta?.splitLabel && (
              <span className={styles.splitMetaChip}>{sessionMeta.splitLabel}</span>
            )}

            <div className={styles.ringWrap}>
              <svg width="144" height="144" viewBox="0 0 144 144" className={styles.ringSvg} aria-hidden="true">
                <circle cx="72" cy="72" r={ringRadius} className={styles.ringTrack} />
                <motion.circle
                  cx="72"
                  cy="72"
                  r={ringRadius}
                  className={`${styles.ringProgress} ${scoreToneClass}`}
                  strokeDasharray={ringCircumference}
                  initial={{ strokeDashoffset: ringCircumference }}
                  animate={{ strokeDashoffset: ringOffset }}
                  transition={{ duration: 0.72, ease: EASE_EMPHASIZED }}
                  transform="rotate(-90 72 72)"
                />
              </svg>
              <div className={styles.ringCenter}>
                <div className={styles.scoreText}>{attempt.score}%</div>
                <div className={styles.scorePct}>Độ chính xác</div>
              </div>
            </div>

            <div className={styles.resultHeader}>
              <div className={`${styles.headerIcon} ${scoreToneClass}`}>
                {attempt.score >= 80 ? (
                  <Trophy size={26} weight="duotone" aria-hidden="true" />
                ) : attempt.score >= 50 ? (
                  <Medal size={26} weight="duotone" aria-hidden="true" />
                ) : (
                  <Target size={26} weight="duotone" aria-hidden="true" />
                )}
              </div>
              <h1 className={styles.title}>
                {attempt.score >= 80
                  ? 'Nắm vững xuất sắc'
                  : attempt.score >= 50
                  ? 'Hoàn thành tốt'
                  : 'Cần củng cố thêm'}
              </h1>
              <p className={styles.quizSubtitle}>{quizSet.title}</p>
            </div>

            <div className={styles.breakdown}>
              <div className={styles.breakdownItem}>
                <span className={`${styles.breakdownVal} ${styles.breakdownValCorrect}`}>
                  {attempt.correct_count}
                </span>
                <span className={styles.breakdownLbl}>Câu đúng</span>
              </div>
              <div className={styles.breakdownItem}>
                <span className={`${styles.breakdownVal} ${styles.breakdownValWrong}`}>
                  {Math.max(0, attempt.total_count - attempt.correct_count)}
                </span>
                <span className={styles.breakdownLbl}>Câu sai</span>
              </div>
              <div className={styles.breakdownItem}>
                <span className={styles.breakdownVal}>{formatTime(attempt.time_spent_seconds)}</span>
                <span className={styles.breakdownLbl}>Thời gian</span>
              </div>
            </div>

            <div className={styles.actions}>
              {sessionMeta?.nextChunkConfig &&
                sessionMeta?.nextChunkLabel &&
                sessionMeta?.sourceSessionInput && (
                  <button
                    type="button"
                    className={styles.continueBtn}
                    onClick={handleContinueNextChunk}
                  >
                    <span>Tiếp tục {sessionMeta.nextChunkLabel}</span>
                    <span className={styles.continueIconCircle}>
                      <ArrowRight size={14} weight="bold" aria-hidden="true" />
                    </span>
                  </button>
                )}

              <div className={styles.secondaryActionsRow}>
                <button type="button" className={styles.retryBtn} onClick={handleRetry}>
                  <ArrowCounterClockwise size={15} weight="bold" aria-hidden="true" />
                  <span>Làm lại phần này</span>
                </button>
                <button type="button" className={styles.backBtn} onClick={handleBack}>
                  <ArrowLeft size={15} weight="bold" aria-hidden="true" />
                  <span>Chi tiết bộ đề</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Question-by-question Review */}
        <div className={styles.reviewSection}>
          <h2 id="review-list-header" className={styles.reviewTitle}>
            Chi tiết từng câu ({questions.length})
          </h2>
          <div className={styles.reviewList}>
            {paginatedQuestions.map((q, idx) => {
              const qAnswer = attemptAnswers.find((ans) => ans.question_id === q.id);
              const isCorrect = qAnswer?.is_correct ?? false;
              const isExpanded = expandedQId === q.id;
              const globalIdx = (currentPage - 1) * QUESTIONS_PER_PAGE + idx + 1;

              return (
                <div
                  key={q.id}
                  className={`${styles.reviewCard} ${isExpanded ? styles.reviewCardExpanded : ''}`}
                >
                  <button
                    type="button"
                    className={styles.reviewCardHeader}
                    onClick={() => toggleExpand(q.id)}
                    aria-expanded={isExpanded}
                  >
                    <span className={styles.reviewIndex}>{globalIdx}</span>
                    <span className={styles.reviewQText}>{q.question_text}</span>
                    <span
                      className={`${styles.reviewStatus} ${
                        !qAnswer
                          ? styles.statusUnanswered
                          : isCorrect
                          ? styles.statusCorrect
                          : styles.statusWrong
                      }`}
                    >
                      {!qAnswer ? 'Chưa làm' : isCorrect ? 'Đúng' : 'Sai'}
                    </span>
                    <CaretDown
                      size={15}
                      weight="bold"
                      className={`${styles.expandCaret} ${isExpanded ? styles.expandCaretOpen : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        className={styles.reviewBody}
                        variants={feedbackRevealVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                      >
                        {(q.type === QuestionType.SINGLE_CHOICE ||
                          q.type === QuestionType.MULTIPLE_CHOICE) && (
                          <div className={styles.answerDetail}>
                            <span className={styles.answerDetailTitle}>Các lựa chọn:</span>
                            <div className={styles.optionsList}>
                              {(answerOptionsMap[q.id] || []).map((opt) => {
                                const isSelected = qAnswer?.selected_option_ids.includes(opt.id) ?? false;

                                let optionClass = styles.optionRow;
                                let badgeText = '';
                                let badgeClass = '';

                                if (opt.is_correct && isSelected) {
                                  optionClass += ` ${styles.optionCorrect}`;
                                  badgeText = 'Đáp án đúng · Bạn đã chọn';
                                  badgeClass = styles.badgeCorrectSelected;
                                } else if (opt.is_correct) {
                                  optionClass += ` ${styles.optionCorrectOuter}`;
                                  badgeText = 'Đáp án đúng';
                                  badgeClass = styles.badgeCorrect;
                                } else if (isSelected) {
                                  optionClass += ` ${styles.optionWrong}`;
                                  badgeText = 'Lựa chọn của bạn';
                                  badgeClass = styles.badgeWrong;
                                } else {
                                  optionClass += ` ${styles.optionNeutral}`;
                                }

                                return (
                                  <div key={opt.id} className={optionClass}>
                                    <div className={styles.optionIconWrapper}>
                                      {opt.is_correct ? (
                                        <Check size={12} weight="bold" aria-hidden="true" />
                                      ) : isSelected ? (
                                        <X size={12} weight="bold" aria-hidden="true" />
                                      ) : (
                                        <div className={styles.optionCircleDot} />
                                      )}
                                    </div>
                                    <span className={styles.optionText}>{opt.option_text}</span>
                                    {badgeText && (
                                      <span className={`${styles.optionBadge} ${badgeClass}`}>
                                        {badgeText}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {q.type === QuestionType.FILL_IN_BLANK && (
                          <div className={styles.answerDetail}>
                            <div className={styles.answerGrid}>
                              <div className={styles.answerBlock}>
                                <span className={styles.answerBlockLabel}>Câu trả lời của bạn</span>
                                <div
                                  className={`${styles.answerBlockVal} ${
                                    isCorrect ? styles.answerCorrectVal : styles.answerWrongVal
                                  }`}
                                >
                                  {qAnswer?.text_answer || '[Chưa nhập]'}
                                </div>
                              </div>
                              <div className={styles.answerBlock}>
                                <span className={styles.answerBlockLabel}>Đáp án chấp nhận</span>
                                <div className={styles.answerBlockValCorrect}>
                                  {(fillInBlankMap[q.id]?.acceptable_answers || []).join(', ')}
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {q.type === QuestionType.OPEN_ENDED && (
                          <div className={styles.answerDetail}>
                            <div className={styles.answerBlock}>
                              <span className={styles.answerBlockLabel}>Nội dung trả lời</span>
                              <div className={styles.answerBlockValNeutral}>
                                {qAnswer?.text_answer || '[Chưa nhập]'}
                              </div>
                            </div>
                          </div>
                        )}

                        {q.explanation && (
                          <div className={styles.explanation}>
                            <div className={styles.explanationHeader}>
                              <Lightbulb size={15} weight="duotone" className={styles.explanationIcon} aria-hidden="true" />
                              <span>Giải thích</span>
                            </div>
                            <p className={styles.explanationText}>{q.explanation}</p>
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className={styles.pagination}>
              <button
                type="button"
                className={styles.pageBtn}
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                aria-label="Trang trước"
              >
                &laquo;
              </button>

              {getPageNumbers().map((page, idx) =>
                typeof page === 'number' ? (
                  <button
                    key={idx}
                    type="button"
                    className={`${styles.pageBtn} ${currentPage === page ? styles.pageBtnActive : ''}`}
                    onClick={() => handlePageChange(page)}
                  >
                    {page}
                  </button>
                ) : (
                  <span key={idx} className={styles.pageEllipsis}>
                    {page}
                  </span>
                ),
              )}

              <button
                type="button"
                className={styles.pageBtn}
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                aria-label="Trang sau"
              >
                &raquo;
              </button>
            </div>
          )}
        </div>
      </div>
    </ContentLayout>
  );
}
