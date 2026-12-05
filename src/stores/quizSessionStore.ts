import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import {
  QuizSet,
  Question,
  AnswerOption,
  FillInBlankAnswer,
  QuizAttempt,
  AttemptAnswer,
  TimerMode,
  TimerExpiryAction,
  RequeueStrategy,
  SyncStatus,
  QuestionType,
  SRSRating,
} from '@/types/models';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import { srsRepository } from '@/data/repositories/srsRepository';
import { useAuthStore } from '@/stores/authStore';
import { scoreAnswer } from '@/engines/scoringEngine';
import { getRequeuePosition } from '@/engines/requeueEngine';
import { createNewCard, reviewCard } from '@/engines/fsrsEngine';
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';
import { doc, setDoc } from 'firebase/firestore';
import { firebaseAuth, firestoreDb, isFirebaseConfigured, stripUndefined } from '@/data/firebaseClient';
import { applySessionSplit, SessionSplitConfig, shuffleArray } from '@/engines/sessionSplitEngine';
import { markChunkCompleted } from '@/utils/splitProgress';

type SessionState = 'idle' | 'countdown' | 'active' | 'paused' | 'timer_expired' | 'results';
type FeedbackState = 'none' | 'correct' | 'wrong';

export interface SessionConfig {
  shuffleQuestions?: boolean;
  shuffleAnswers?: boolean;
  questionLimit?: number | null;
  splitConfig?: SessionSplitConfig;
}

export interface SessionSourceInput {
  questions: Question[];
  options: AnswerOption[];
  fibs: FillInBlankAnswer[];
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  isRemoteSession: boolean;
}

export interface CompletedSessionResult {
  attempt: QuizAttempt;
  quizSet: QuizSet;
  questions: Question[];
  answerOptionsMap: Record<string, AnswerOption[]>;
  fillInBlankMap: Record<string, FillInBlankAnswer | null>;
  attemptAnswers: AttemptAnswer[];
  isRemoteSession: boolean;
  splitLabel: string | null;
  splitConfig: SessionSplitConfig | null;
  nextChunkConfig: SessionSplitConfig | null;
  nextChunkLabel: string | null;
  sourceSessionInput: SessionSourceInput | null;
}

interface QuizSessionState {
  // Identity
  sessionId: string | null;
  quizSet: QuizSet | null;
  questions: Question[];
  answerOptionsMap: Record<string, AnswerOption[]>;
  fillInBlankMap: Record<string, FillInBlankAnswer | null>;
  startedAt: string | null;

  // Remote session flag (direct play from Explore, no clone)
  isRemoteSession: boolean;

  // Split Metadata
  splitLabel: string | null;
  splitConfig: SessionSplitConfig | null;
  nextChunkConfig: SessionSplitConfig | null;
  nextChunkLabel: string | null;
  sourceSessionInput: SessionSourceInput | null;

  // Question Queue
  currentIndex: number;
  questionQueue: string[];            // ordered IDs (includes re-queued)
  answeredMap: Record<string, AttemptAnswer>; // queueIndex → AttemptAnswer
  bookmarkedMap: Record<string, boolean>; // questionId → isBookmarked
  wrongQueue: string[];               // IDs needing re-queue
  wrongCountMap: Record<string, number>; // questionId → consecutive wrong count

  // Timer
  timerMode: TimerMode;
  totalTimeRemaining: number | null;
  questionTimeRemaining: number | null;
  isTimerPaused: boolean;
  isGraceActive: boolean;
  graceSeconds: number;

  // Live Scoring
  correctCount: number;
  totalAnswered: number;

  // State Machine
  sessionState: SessionState;
  feedbackState: FeedbackState;
  lastCompletedResult: CompletedSessionResult | null;

  // Timer reference for cleanup
  timerIntervalId: number | null;

  // Actions
  startSession: (
    quizSet: QuizSet,
    questions: Question[],
    options: AnswerOption[],
    fibs: FillInBlankAnswer[],
    config?: SessionConfig & { isRemoteSession?: boolean }
  ) => void;
  completeCountdown: () => void;
  submitAnswer: (
    questionId: string,
    userAnswer: { selectedOptionIds: string[]; textAnswer: string | null }
  ) => Promise<void>;
  nextQuestion: () => Promise<void>;
  goToQuestion: (index: number) => void;
  toggleBookmark: (questionId: string) => void;
  pauseSession: () => void;
  resumeSession: () => void;
  endSession: () => Promise<QuizAttempt | null>;
  tickTimer: () => void;
  cleanupSession: () => void;
}

let pendingInitialAttemptPromise: Promise<void> | null = null;
let currentInitialAttempt: QuizAttempt | null = null;

export const useQuizSessionStore = create<QuizSessionState>((set, get) => {
  return {
    sessionId: null,
    quizSet: null,
    questions: [],
    answerOptionsMap: {},
    fillInBlankMap: {},
    isRemoteSession: false,
    startedAt: null,
    splitLabel: null,
    splitConfig: null,
    nextChunkConfig: null,
    nextChunkLabel: null,
    sourceSessionInput: null,

    currentIndex: 0,
    questionQueue: [],
    answeredMap: {},
    bookmarkedMap: {},
    wrongQueue: [],
    wrongCountMap: {},

    timerMode: TimerMode.NONE,
    totalTimeRemaining: null,
    questionTimeRemaining: null,
    isTimerPaused: false,
    isGraceActive: false,
    graceSeconds: 0,

    correctCount: 0,
    totalAnswered: 0,

    sessionState: 'idle',
    feedbackState: 'none',
    lastCompletedResult: null,
    timerIntervalId: null,

    startSession(quizSet, questions, options, fibs, config) {
      // Clean up any existing interval
      const { timerIntervalId } = get();
      if (timerIntervalId) {
        clearInterval(timerIntervalId);
      }

      const sessionId = uuidv4();

      // 1 & 2. Order normalization, sequential or random splitting, and optional shuffle
      const splitResult = applySessionSplit(questions, {
        splitConfig: config?.splitConfig,
        shuffleQuestions: config?.shuffleQuestions,
        questionLimit: config?.questionLimit,
      });
      const processedQuestions = splitResult.questions;
      const effectiveSplitConfig: SessionSplitConfig = config?.splitConfig ?? {
        mode: splitResult.mode,
        ...(splitResult.mode === 'random_subset' ? { randomCount: processedQuestions.length } : {}),
      };

      const questionQueue = processedQuestions.map((q) => q.id);
      const answerOptionsMap: Record<string, AnswerOption[]> = {};
      const fillInBlankMap: Record<string, FillInBlankAnswer | null> = {};

      processedQuestions.forEach((q) => {
        let opts = options.filter((o) => o.question_id === q.id);
        if (config?.shuffleAnswers) {
          opts = shuffleArray(opts);
        }
        answerOptionsMap[q.id] = opts;
        fillInBlankMap[q.id] = fibs.find((f) => f.question_id === q.id) || null;
      });

      const timerMode = quizSet.timer_mode;
      const initialSeconds = quizSet.timer_seconds ?? 0;

      const totalTimeRemaining = timerMode === TimerMode.PER_QUIZ ? initialSeconds : null;
      const questionTimeRemaining = timerMode === TimerMode.PER_QUESTION ? initialSeconds : null;

      // Start the interval
      const intervalId = window.setInterval(() => {
        get().tickTimer();
      }, 1000);

      const nowStr = new Date().toISOString();
      const user = useAuthStore.getState().user;
      const isRemote = config?.isRemoteSession ?? false;

      currentInitialAttempt = null;
      pendingInitialAttemptPromise = null;

      if (user) {
        const authUid = isRemote ? (firebaseAuth.currentUser?.uid ?? user.id) : user.id;
        const initialAttempt: QuizAttempt = {
          id: sessionId,
          user_id: authUid,
          quiz_set_id: quizSet.id,
          started_at: nowStr,
          completed_at: null,
          score: 0,
          correct_count: 0,
          total_count: processedQuestions.length,
          time_spent_seconds: 0,
          requeue_strategy_used: quizSet.requeue_strategy,
        };

        currentInitialAttempt = initialAttempt;

        if (isRemote && isFirebaseConfigured()) {
          // Save attempt directly to Firestore for remote sessions
          pendingInitialAttemptPromise = setDoc(
            doc(firestoreDb, 'qizz_attempts', initialAttempt.id),
            stripUndefined({
              id: initialAttempt.id,
              user_id: initialAttempt.user_id,
              display_name: user.display_name,
              avatar_url: user.avatar_url,
              quiz_set_id: initialAttempt.quiz_set_id,
              started_at: initialAttempt.started_at,
              completed_at: initialAttempt.completed_at,
              score: initialAttempt.score,
              correct_count: initialAttempt.correct_count,
              total_count: initialAttempt.total_count,
              time_spent_seconds: initialAttempt.time_spent_seconds,
              requeue_strategy_used: initialAttempt.requeue_strategy_used,
            }),
            { merge: true },
          ).catch((err) => {
            console.error('Failed to persist initial remote attempt:', err);
          });
        } else {
          pendingInitialAttemptPromise = attemptRepository.upsertAttempt(initialAttempt).catch((err) => {
            console.error('Failed to persist initial local attempt:', err);
          });
        }
      }

      set({
        sessionId,
        quizSet,
        questions: processedQuestions,
        answerOptionsMap,
        fillInBlankMap,
        startedAt: nowStr,
        isRemoteSession: isRemote,
        splitLabel: splitResult.label,
        splitConfig: effectiveSplitConfig,
        nextChunkConfig: splitResult.nextChunkConfig,
        nextChunkLabel: splitResult.nextChunkLabel,
        sourceSessionInput: {
          questions,
          options,
          fibs,
          shuffleQuestions: Boolean(config?.shuffleQuestions),
          shuffleAnswers: Boolean(config?.shuffleAnswers),
          isRemoteSession: isRemote,
        },
        currentIndex: 0,
        questionQueue,
        answeredMap: {},
        bookmarkedMap: {},
        wrongQueue: [],
        wrongCountMap: {},
        timerMode,
        totalTimeRemaining,
        questionTimeRemaining,
        isTimerPaused: false,
        isGraceActive: false,
        graceSeconds: 15,
        correctCount: 0,
        totalAnswered: 0,
        sessionState: timerMode !== TimerMode.NONE ? 'countdown' : 'active',
        feedbackState: 'none',
        timerIntervalId: intervalId,
      });
    },

    completeCountdown() {
      if (get().sessionState === 'countdown') {
        set({ sessionState: 'active' });
      }
    },

    async submitAnswer(questionId, userAnswer) {
      const {
        sessionId,
        questions,
        answerOptionsMap,
        fillInBlankMap,
        answeredMap,
        wrongQueue,
        wrongCountMap,
        quizSet,
        currentIndex,
        questionQueue,
        correctCount,
        totalAnswered,
        timerMode,
        timerIntervalId,
      } = get();

      if (!sessionId || !quizSet) return;

      const question = questions.find((q) => q.id === questionId);
      if (!question) return;

      const options = answerOptionsMap[questionId] || [];
      const fib = fillInBlankMap[questionId] || null;

      const scoringResult = scoreAnswer(question, options, fib, userAnswer);

      // Create AttemptAnswer
      const attemptAnswerId = uuidv4();
      const attemptAnswer: AttemptAnswer = {
        id: attemptAnswerId,
        attempt_id: sessionId,
        question_id: questionId,
        selected_option_ids: userAnswer.selectedOptionIds,
        text_answer: userAnswer.textAnswer,
        is_correct: scoringResult.isCorrect,
        time_spent_seconds: 0, // In standard implementation, can track time delta
        answered_at: new Date().toISOString(),
      };

      // Save answer
      const { isRemoteSession } = get();
      const user = useAuthStore.getState().user;
      if (pendingInitialAttemptPromise) {
        await pendingInitialAttemptPromise;
      }

      try {
        if (isRemoteSession && isFirebaseConfigured() && user) {
          const authUid = firebaseAuth.currentUser?.uid ?? user.id;
          // Save directly to Firestore for remote sessions
          await setDoc(
            doc(firestoreDb, 'qizz_attempt_answers', attemptAnswer.id),
            stripUndefined({
              id: attemptAnswer.id,
              user_id: authUid,
              attempt_id: attemptAnswer.attempt_id,
              question_id: attemptAnswer.question_id,
              selected_option_ids: attemptAnswer.selected_option_ids,
              text_answer: attemptAnswer.text_answer,
              is_correct: attemptAnswer.is_correct,
              time_spent_seconds: attemptAnswer.time_spent_seconds,
              answered_at: attemptAnswer.answered_at,
            }),
            { merge: true },
          );
        } else {
          try {
            await attemptRepository.upsertAttemptAnswer(attemptAnswer);
          } catch (firstErr) {
            if (currentInitialAttempt) {
              await attemptRepository.upsertAttempt(currentInitialAttempt);
              await attemptRepository.upsertAttemptAnswer(attemptAnswer);
            } else {
              throw firstErr;
            }
          }
        }
      } catch (err) {
        console.error('Failed to persist attempt answer:', err);
      }

      const nextAnsweredMap = { ...answeredMap, [currentIndex]: attemptAnswer };
      const nextWrongCountMap = { ...wrongCountMap };
      let nextWrongQueue = [...wrongQueue];
      let nextQuestionQueue = [...questionQueue];

      let nextCorrectCount = correctCount;
      const isFirstAttempt = !Object.values(answeredMap).some((ans) => ans.question_id === questionId);
      if (isFirstAttempt && scoringResult.isCorrect) {
        nextCorrectCount += 1;
      }

      if (!scoringResult.isCorrect) {
        // Handle Wrong Answer queue tracking
        const prevWrongCount = wrongCountMap[questionId] || 0;
        const currentWrongCount = prevWrongCount + 1;
        nextWrongCountMap[questionId] = currentWrongCount;

        if (!nextWrongQueue.includes(questionId)) {
          nextWrongQueue.push(questionId);
        }

        // Requeue question based on strategy, unless strategy is NONE
        if (quizSet.requeue_strategy !== RequeueStrategy.NONE) {
          const requeueIndex = getRequeuePosition(
            quizSet.requeue_strategy,
            currentIndex,
            nextQuestionQueue.length,
            currentWrongCount
          );
          nextQuestionQueue.splice(requeueIndex, 0, questionId);
        }
      }

      set({
        answeredMap: nextAnsweredMap,
        wrongCountMap: nextWrongCountMap,
        wrongQueue: nextWrongQueue,
        questionQueue: nextQuestionQueue,
        correctCount: nextCorrectCount,
        totalAnswered: totalAnswered + 1,
        feedbackState: scoringResult.isCorrect ? 'correct' : 'wrong',
        isGraceActive: false, // Reset grace period on submit
      });
    },

    async nextQuestion() {
      const { currentIndex, questionQueue, timerMode, quizSet, answeredMap } = get();
      const nextIndex = currentIndex + 1;

      if (nextIndex < questionQueue.length) {
        set({
          currentIndex: nextIndex,
          feedbackState: 'none',
          questionTimeRemaining: timerMode === TimerMode.PER_QUESTION ? (quizSet?.timer_seconds ?? 0) : null,
          isGraceActive: false,
        });
      } else {
        // Find if there are any unanswered questions in the queue
        const unansweredIndex = questionQueue.findIndex((id, idx) => !answeredMap[idx]);
        if (unansweredIndex !== -1) {
          set({
            currentIndex: unansweredIndex,
            feedbackState: 'none',
            questionTimeRemaining: timerMode === TimerMode.PER_QUESTION ? (quizSet?.timer_seconds ?? 0) : null,
            isGraceActive: false,
          });
        } else {
          await get().endSession();
        }
      }
    },

    goToQuestion(index) {
      const { questionQueue, timerMode, quizSet } = get();
      if (index >= 0 && index < questionQueue.length) {
        set({
          currentIndex: index,
          feedbackState: 'none',
          questionTimeRemaining: timerMode === TimerMode.PER_QUESTION ? (quizSet?.timer_seconds ?? 0) : null,
          isGraceActive: false,
        });
      }
    },

    toggleBookmark(questionId) {
      const { bookmarkedMap } = get();
      set({
        bookmarkedMap: {
          ...bookmarkedMap,
          [questionId]: !bookmarkedMap[questionId],
        },
      });
    },

    pauseSession() {
      const { timerMode } = get();
      if (timerMode === TimerMode.NONE) {
        set({ isTimerPaused: true, sessionState: 'paused' });
      }
    },

    resumeSession() {
      set({ isTimerPaused: false, sessionState: 'active' });
    },

    async endSession() {
      if (get().sessionState === 'results') {
        return get().lastCompletedResult?.attempt ?? null;
      }

      const {
        sessionId,
        quizSet,
        questions,
        answerOptionsMap,
        fillInBlankMap,
        startedAt,
        correctCount,
        timerIntervalId,
        answeredMap,
        wrongCountMap,
        isRemoteSession,
        splitLabel,
        splitConfig,
        nextChunkConfig,
        nextChunkLabel,
        sourceSessionInput,
      } = get();

      if (timerIntervalId) {
        clearInterval(timerIntervalId);
      }

      if (pendingInitialAttemptPromise) {
        await pendingInitialAttemptPromise;
      }

      const user = useAuthStore.getState().user;
      if (!sessionId || !quizSet || !user) {
        set({ sessionState: 'results', timerIntervalId: null });
        return null;
      }

      const completedAt = new Date().toISOString();
      const elapsedSeconds = startedAt
        ? Math.max(0, Math.round((new Date(completedAt).getTime() - new Date(startedAt).getTime()) / 1000))
        : 0;

      const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
      const authUid = isRemoteSession ? (firebaseAuth.currentUser?.uid ?? user.id) : user.id;

      const attempt: QuizAttempt = {
        id: sessionId,
        user_id: authUid,
        quiz_set_id: quizSet.id,
        started_at: startedAt || completedAt,
        completed_at: completedAt,
        score,
        correct_count: correctCount,
        total_count: questions.length,
        time_spent_seconds: elapsedSeconds,
        requeue_strategy_used: quizSet.requeue_strategy,
      };

      const orderedAnswers = Object.values(answeredMap).sort((a, b) =>
        a.answered_at.localeCompare(b.answered_at),
      );

      const completedResult: CompletedSessionResult = {
        attempt,
        quizSet,
        questions,
        answerOptionsMap,
        fillInBlankMap,
        attemptAnswers: orderedAnswers,
        isRemoteSession,
        splitLabel,
        splitConfig,
        nextChunkConfig,
        nextChunkLabel,
        sourceSessionInput,
      };

      if (
        splitConfig?.mode === 'sequential_chunk' &&
        typeof splitConfig.chunkSize === 'number' &&
        typeof splitConfig.chunkIndex === 'number'
      ) {
        markChunkCompleted(quizSet.id, splitConfig.chunkSize, splitConfig.chunkIndex, score);
      }

      if (isRemoteSession && isFirebaseConfigured()) {
        try {
          await setDoc(
            doc(firestoreDb, 'qizz_attempts', attempt.id),
            stripUndefined({
              id: attempt.id,
              user_id: attempt.user_id,
              display_name: user.display_name,
              avatar_url: user.avatar_url,
              quiz_set_id: attempt.quiz_set_id,
              started_at: attempt.started_at,
              completed_at: attempt.completed_at,
              score: attempt.score,
              correct_count: attempt.correct_count,
              total_count: attempt.total_count,
              time_spent_seconds: attempt.time_spent_seconds,
              requeue_strategy_used: attempt.requeue_strategy_used,
            }),
            { merge: true },
          );
        } catch (err) {
          console.error('Failed to save remote quiz attempt:', err);
        }
      } else {
        try {
          await attemptRepository.upsertAttempt(attempt);
        } catch (err) {
          console.error('Failed to save local quiz attempt:', err);
        }

        try {
          const localQuiz = await quizRepository.findById(quizSet.id);
          if (localQuiz) {
            const updatedQuizSet: QuizSet = {
              ...localQuiz,
              attempt_count: localQuiz.attempt_count + 1,
              sync_status: SyncStatus.PENDING,
              local_updated_at: new Date().toISOString(),
            };
            await quizRepository.upsert(updatedQuizSet);
          }
        } catch (err) {
          console.error('Failed to update quiz attempt_count:', err);
        }

        try {
          // 3. Update or create SRS cards for the questions played in this session
          const existingCards = await srsRepository.listAll(user.id);
          const existingCardsMap = new Map(existingCards.map((c) => [c.question_id, c]));

          for (const q of questions) {
            const attemptAnswer = Object.values(answeredMap).find((ans) => ans.question_id === q.id);
            if (!attemptAnswer) continue;

            let card = existingCardsMap.get(q.id);
            let isNew = false;
            if (!card) {
              card = createNewCard(user.id, q.id, q.quiz_set_id);
              isNew = true;
            }

            if (q.type === QuestionType.OPEN_ENDED) {
              if (isNew) {
                await srsRepository.upsert(card);
              }
            } else {
              const firstAttemptWrong = wrongCountMap[q.id] && wrongCountMap[q.id] > 0;
              const rating = firstAttemptWrong ? SRSRating.AGAIN : SRSRating.GOOD;

              const { updatedCard, reviewLog } = reviewCard(card, rating, new Date(completedAt));
              await srsRepository.upsert(updatedCard);

              await queueSyncOperation({
                tableName: 'srs_review_logs',
                recordId: reviewLog.id,
                operation: 'INSERT',
                payload: toSyncPayload(reviewLog),
              });
            }
          }
        } catch (err) {
          console.error('Failed to update SRS cards:', err);
        }
      }

      set({
        sessionState: 'results',
        timerIntervalId: null,
        lastCompletedResult: completedResult,
      });

      return attempt;
    },

    tickTimer() {
      const {
        sessionState,
        isTimerPaused,
        timerMode,
        totalTimeRemaining,
        questionTimeRemaining,
        isGraceActive,
        graceSeconds,
        quizSet,
        currentIndex,
        questionQueue,
      } = get();

      // Only tick if session is active and timer is running
      if (sessionState !== 'active' || isTimerPaused) return;

      if (timerMode === TimerMode.PER_QUIZ) {
        if (totalTimeRemaining !== null && totalTimeRemaining > 0) {
          set({ totalTimeRemaining: totalTimeRemaining - 1 });
        } else {
          // Timer reached 0
          const expiryAction = quizSet?.timer_expiry_action ?? TimerExpiryAction.AUTO_SUBMIT;

          if (expiryAction === TimerExpiryAction.GRACE_PERIOD) {
            if (!isGraceActive) {
              set({ isGraceActive: true, graceSeconds: 15 });
            } else if (graceSeconds > 0) {
              set({ graceSeconds: graceSeconds - 1 });
            } else {
              // Grace period expired
              void get().endSession();
            }
          } else if (expiryAction === TimerExpiryAction.ALLOW_RETRY) {
            set({ sessionState: 'timer_expired' });
            if (get().timerIntervalId) clearInterval(get().timerIntervalId!);
          } else {
            // AUTO_SUBMIT
            void get().endSession();
          }
        }
      } else if (timerMode === TimerMode.PER_QUESTION) {
        if (questionTimeRemaining !== null && questionTimeRemaining > 0) {
          set({ questionTimeRemaining: questionTimeRemaining - 1 });
        } else {
          // Question timer reached 0
          const expiryAction = quizSet?.timer_expiry_action ?? TimerExpiryAction.AUTO_SUBMIT;

          if (expiryAction === TimerExpiryAction.GRACE_PERIOD) {
            if (!isGraceActive) {
              set({ isGraceActive: true, graceSeconds: 15 });
            } else if (graceSeconds > 0) {
              set({ graceSeconds: graceSeconds - 1 });
            } else {
              // Grace period expired, auto submit current question as wrong and proceed
              const currentQuestionId = questionQueue[currentIndex];
              void get().submitAnswer(currentQuestionId, { selectedOptionIds: [], textAnswer: null });
              void get().nextQuestion();
            }
          } else {
            // For auto_submit or allow_retry, per-question expiry auto-submits current as wrong and goes to next
            const currentQuestionId = questionQueue[currentIndex];
            void get().submitAnswer(currentQuestionId, { selectedOptionIds: [], textAnswer: null });
            void get().nextQuestion();
          }
        }
      }
    },

    cleanupSession() {
      const { timerIntervalId } = get();
      if (timerIntervalId) {
        clearInterval(timerIntervalId);
      }
      set({
        sessionId: null,
        quizSet: null,
        questions: [],
        answerOptionsMap: {},
        fillInBlankMap: {},
        startedAt: null,
        isRemoteSession: false,
        splitLabel: null,
        splitConfig: null,
        nextChunkConfig: null,
        nextChunkLabel: null,
        sourceSessionInput: null,
        currentIndex: 0,
        questionQueue: [],
        answeredMap: {},
        bookmarkedMap: {},
        wrongQueue: [],
        wrongCountMap: {},
        timerMode: TimerMode.NONE,
        totalTimeRemaining: null,
        questionTimeRemaining: null,
        isTimerPaused: false,
        isGraceActive: false,
        graceSeconds: 0,
        correctCount: 0,
        totalAnswered: 0,
        sessionState: 'idle',
        feedbackState: 'none',
        timerIntervalId: null,
      });
    },
  };
});
