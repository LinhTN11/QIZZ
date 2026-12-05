import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import { questionRepository } from '@/data/repositories/questionRepository';
import { QuizAttempt, AttemptAnswer, QuizSet, Question, AnswerOption, FillInBlankAnswer, QuestionType } from '@/types/models';
import { useQuizSessionStore } from '@/stores/quizSessionStore';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { firebaseAuth, firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';
import { fetchRemoteQuizData } from '@/engines/shareEngine';
import confetti from 'canvas-confetti';
import styles from './ResultsPage.module.css';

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
        // Tier 1: In-memory exact completed session result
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

          if (cachedResult.attempt.score >= 80) {
            void confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
          }
          return;
        }

        // Tier 2: Try local first
        let attemptData = await attemptRepository.findAttemptById(attemptId);

        if (attemptData) {
          let answersList = await attemptRepository.listAnswers(attemptId);
          const quizData = await quizRepository.findById(attemptData.quiz_set_id);

          if (!quizData && isFirebaseConfigured()) {
            // Synced remote attempt whose public quiz set is not in local library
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
              void confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
            }
            return;
          }

          if (quizData) {
            let questionsList = await questionRepository.listByQuizSet(attemptData.quiz_set_id);

            // If parent container quiz has no direct questions, include child sub-decks
            if (questionsList.length === 0) {
              const childQuizzes = await quizRepository.listChildren(attemptData.quiz_set_id);
              for (const child of childQuizzes) {
                const childQuestions = await questionRepository.listByQuizSet(child.id);
                questionsList.push(...childQuestions);
              }
            }

            // Ensure any answered questions from merged/sub-deck quizzes are also included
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
              void confetti({
                particleCount: 100,
                spread: 70,
                origin: { y: 0.6 },
              });
            }
            return;
          }
        }

        // Tier 3: Fallback to Firestore (remote session)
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
            completed_at: typeof remoteAttempt.completed_at === 'string' ? remoteAttempt.completed_at : null,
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
            void confetti({ particleCount: 100, spread: 70, origin: { y: 0.6 } });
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
      <ContentLayout title="Quiz Results">
        <div>Loading results...</div>
      </ContentLayout>
    );
  }

  if (!attempt || !quizSet) {
    return (
      <ContentLayout title="Quiz Results" showBackButton>
        <div>Attempt or Quiz not found.</div>
      </ContentLayout>
    );
  }

  const handleRetry = async () => {
    // Re-initialize session using state data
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
    });
    navigate(`/quiz/session/${quizSet.id}`);
  };

  const handleBack = () => {
    navigate(isRemoteResult ? '/explore' : `/quizzes/${quizSet.id}`);
  };

  const formatTime = (totalSeconds: number) => {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}m ${seconds}s`;
  };

  const toggleExpand = (qId: string) => {
    setExpandedQId(expandedQId === qId ? null : qId);
  };

  const QUESTIONS_PER_PAGE = 6;
  const totalPages = Math.ceil(questions.length / QUESTIONS_PER_PAGE);
  const paginatedQuestions = questions.slice(
    (currentPage - 1) * QUESTIONS_PER_PAGE,
    currentPage * QUESTIONS_PER_PAGE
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
      if (currentPage > 3) {
        pages.push('...');
      }
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }
      if (currentPage < totalPages - 2) {
        pages.push('...');
      }
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <ContentLayout title="Quiz Results">
      <div className={styles.container}>
        {/* Score summary card */}
        <div className={styles.card}>
          <div className={styles.scoreCircle}>
            <div>
              <div className={styles.scoreText}>{attempt.score}%</div>
              <div className={styles.scorePct}>Score</div>
            </div>
          </div>

          <div className={styles.resultHeader}>
            <div className={styles.headerIcon}>
              {attempt.score >= 80 ? (
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={styles.trophyIcon}>
                  <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path>
                  <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path>
                  <path d="M4 22h16"></path>
                  <path d="M10 14.66V17c0 .55-.45 1-1 1H4v2h16v-2h-5c-.55 0-1-.45-1-1v-2.34"></path>
                  <path d="M12 2a15 15 0 0 1 6 12H6A15 15 0 0 1 12 2z"></path>
                </svg>
              ) : attempt.score >= 50 ? (
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={styles.medalIcon}>
                  <path d="M12 2v10"></path>
                  <path d="M18 8a6 6 0 0 1-12 0 6 6 0 0 1 12 0z"></path>
                  <path d="m9 12 2 2 4-4"></path>
                </svg>
              ) : (
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={styles.targetIcon}>
                  <circle cx="12" cy="12" r="10"></circle>
                  <circle cx="12" cy="12" r="6"></circle>
                  <circle cx="12" cy="12" r="2"></circle>
                </svg>
              )}
            </div>
            <h1 className={styles.title}>
              {attempt.score >= 80
                ? 'Outstanding Job!'
                : attempt.score >= 50
                ? 'Well Done!'
                : 'Keep Practicing!'}
            </h1>
          </div>

          <div className={styles.breakdown}>
            <div className={styles.breakdownItem}>
              <span className={`${styles.breakdownVal} ${styles.breakdownValCorrect}`}>
                {attempt.correct_count}
              </span>
              <span className={styles.breakdownLbl}>Correct</span>
            </div>
            <div className={styles.breakdownItem}>
              <span className={`${styles.breakdownVal} ${styles.breakdownValWrong}`}>
                {Math.max(0, attempt.total_count - attempt.correct_count)}
              </span>
              <span className={styles.breakdownLbl}>Incorrect</span>
            </div>
            <div className={styles.breakdownItem}>
              <span className={styles.breakdownVal}>
                {formatTime(attempt.time_spent_seconds)}
              </span>
              <span className={styles.breakdownLbl}>Time Spent</span>
            </div>
          </div>

          <div className={styles.actions}>
            <button type="button" className={styles.retryBtn} onClick={handleRetry}>
              Retry Quiz
            </button>
            <button type="button" className={styles.backBtn} onClick={handleBack}>
              Back to Quiz Info
            </button>
          </div>
        </div>

        {/* Question-by-question review */}
        <div className={styles.reviewSection}>
          <h2 id="review-list-header" className={styles.reviewTitle}>Review Questions</h2>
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
                  onClick={() => toggleExpand(q.id)}
                >
                  <div className={styles.reviewCardHeader}>
                    <span className={styles.reviewQText}>
                      {globalIdx}. {q.question_text}
                    </span>
                    <span
                      className={`${styles.reviewStatus} ${
                        isCorrect ? styles.statusCorrect : styles.statusWrong
                      }`}
                    >
                      {!qAnswer ? 'Unanswered' : isCorrect ? 'Correct' : 'Incorrect'}
                    </span>
                  </div>

                  {isExpanded && (
                    <div className={styles.reviewBody} onClick={(e) => e.stopPropagation()}>
                      {/* Choices feedback display */}
                      {(q.type === QuestionType.SINGLE_CHOICE ||
                        q.type === QuestionType.MULTIPLE_CHOICE) && (
                        <div className={styles.answerDetail}>
                          <span className={styles.answerDetailTitle}>Options:</span>
                          <div className={styles.optionsList}>
                            {(answerOptionsMap[q.id] || []).map((opt) => {
                              const isSelected = qAnswer?.selected_option_ids.includes(opt.id) ?? false;
                              
                              let optionClass = styles.optionRow;
                              let badgeText = '';
                              let badgeClass = '';

                              if (opt.is_correct && isSelected) {
                                optionClass += ` ${styles.optionCorrect}`;
                                badgeText = 'Correct & Your Choice';
                                badgeClass = styles.badgeCorrectSelected;
                              } else if (opt.is_correct) {
                                optionClass += ` ${styles.optionCorrectOuter}`;
                                badgeText = 'Correct Answer';
                                badgeClass = styles.badgeCorrect;
                              } else if (isSelected) {
                                optionClass += ` ${styles.optionWrong}`;
                                badgeText = 'Your Choice';
                                badgeClass = styles.badgeWrong;
                              } else {
                                optionClass += ` ${styles.optionNeutral}`;
                              }

                              return (
                                <div key={opt.id} className={optionClass}>
                                  <div className={styles.optionIconWrapper}>
                                    {opt.is_correct ? (
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                                        <polyline points="20 6 9 17 4 12"></polyline>
                                      </svg>
                                    ) : isSelected ? (
                                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                                        <line x1="18" y1="6" x2="6" y2="18"></line>
                                        <line x1="6" y1="6" x2="18" y2="18"></line>
                                      </svg>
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

                      {/* FIB feedback display */}
                      {q.type === QuestionType.FILL_IN_BLANK && (
                        <div className={styles.answerDetail}>
                          <div className={styles.answerGrid}>
                            <div className={styles.answerBlock}>
                              <span className={styles.answerBlockLabel}>Your Answer</span>
                              <div className={`${styles.answerBlockVal} ${isCorrect ? styles.answerCorrectVal : styles.answerWrongVal}`}>
                                {qAnswer?.text_answer || '[No Answer]'}
                              </div>
                            </div>
                            <div className={styles.answerBlock}>
                              <span className={styles.answerBlockLabel}>Acceptable Answers</span>
                              <div className={styles.answerBlockValCorrect}>
                                {(fillInBlankMap[q.id]?.acceptable_answers || []).join(', ')}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Open ended feedback display */}
                      {q.type === QuestionType.OPEN_ENDED && (
                        <div className={styles.answerDetail}>
                          <div className={styles.answerBlock}>
                            <span className={styles.answerBlockLabel}>Your Response</span>
                            <div className={styles.answerBlockValNeutral}>
                              {qAnswer?.text_answer || '[No Answer]'}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Explanation */}
                      {q.explanation && (
                        <div className={styles.explanation}>
                          <div className={styles.explanationHeader}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={styles.explanationIcon}>
                              <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"></path>
                              <path d="M9 18h6"></path>
                              <path d="M10 22h4"></path>
                            </svg>
                            <span>Explanation</span>
                          </div>
                          <p className={styles.explanationText}>{q.explanation}</p>
                        </div>
                      )}
                    </div>
                  )}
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
                aria-label="Previous Page"
              >
                &laquo;
              </button>

              {getPageNumbers().map((page, idx) => {
                if (typeof page === 'number') {
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`${styles.pageBtn} ${
                        currentPage === page ? styles.pageBtnActive : ''
                      }`}
                      onClick={() => handlePageChange(page)}
                    >
                      {page}
                    </button>
                  );
                } else {
                  return (
                    <span key={idx} className={styles.pageEllipsis}>
                      {page}
                    </span>
                  );
                }
              })}

              <button
                type="button"
                className={styles.pageBtn}
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                aria-label="Next Page"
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
