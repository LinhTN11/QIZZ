import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import { QuizSet, Question, AnswerOption, FillInBlankAnswer, SyncStatus } from '@/types/models';
import { quizRepository } from '@/data/repositories/quizRepository';
import { questionRepository } from '@/data/repositories/questionRepository';
import { isFirebaseConfigured } from '@/data/firebaseClient';
import { fetchRemoteQuizData } from '@/engines/shareEngine';
import { cacheRemoteQuizLocally } from '@/utils/srsReconciler';
import { useAuthStore } from '@/stores/authStore';
import { useSRSStore } from '@/stores/srsStore';
import { useFeedStore } from '@/stores/feedStore';

interface QuizState {
  quizSets: QuizSet[];
  selectedQuizSet: QuizSet | null;
  questions: Question[];
  answerOptions: AnswerOption[];
  fillInBlankAnswers: FillInBlankAnswer[];
  isLoading: boolean;
  isDetailLoading: boolean;
  error: string | null;

  fetchMyQuizSets: (userId: string, options?: { silent?: boolean }) => Promise<void>;
  fetchQuizSetById: (quizSetId: string) => Promise<{
    quizSet: QuizSet;
    questions: Question[];
    answerOptions: AnswerOption[];
    fillInBlankAnswers: FillInBlankAnswer[];
  } | null>;
  createQuizSet: (
    quizData: Omit<QuizSet, 'id' | 'user_id' | 'sync_status' | 'local_updated_at' | 'created_at' | 'updated_at' | 'question_count' | 'attempt_count'>,
    questionsData: {
      type: Question['type'];
      order_index: number;
      question_text: string;
      explanation: string | null;
      image_url: string | null;
      options?: Omit<AnswerOption, 'id' | 'question_id'>[];
      fillInBlank?: Omit<FillInBlankAnswer, 'id' | 'question_id'>;
    }[]
  ) => Promise<string>;
  updateQuizSet: (
    quizSet: QuizSet,
    questionsData: {
      id?: string;
      type: Question['type'];
      order_index: number;
      question_text: string;
      explanation: string | null;
      image_url: string | null;
      options?: { id?: string; option_text: string; is_correct: boolean; order_index: number }[];
      fillInBlank?: { id?: string; acceptable_answers: string[]; is_case_sensitive: boolean };
    }[]
  ) => Promise<void>;
  deleteQuizSet: (quizSetId: string) => Promise<void>;
}

export const useQuizStore = create<QuizState>((set, get) => ({
  quizSets: [],
  selectedQuizSet: null,
  questions: [],
  answerOptions: [],
  fillInBlankAnswers: [],
  isLoading: false,
  isDetailLoading: false,
  error: null,

  async fetchMyQuizSets(userId: string, options?: { silent?: boolean }) {
    const silent = Boolean(options?.silent);
    if (!silent) {
      set({ isLoading: true, error: null });
    }
    try {
      const quizSets = await quizRepository.listByUser(userId);
      set((state) => ({
        quizSets,
        isLoading: silent ? state.isLoading : false,
      }));
    } catch (err) {
      set((state) => ({
        error: err instanceof Error ? err.message : 'Failed to fetch quizzes',
        isLoading: silent ? state.isLoading : false,
      }));
    }
  },

  async fetchQuizSetById(quizSetId: string) {
    set({
      selectedQuizSet: null,
      questions: [],
      answerOptions: [],
      fillInBlankAnswers: [],
      isDetailLoading: true,
      error: null,
    });
    try {
      let quizSet = await quizRepository.findById(quizSetId);
      if (!quizSet) {
        if (isFirebaseConfigured() && (typeof navigator === 'undefined' || navigator.onLine)) {
          try {
            const remote = await fetchRemoteQuizData(quizSetId);
            const currentUserId = useAuthStore.getState().user?.id ?? null;
            await cacheRemoteQuizLocally(
              remote.quizSet,
              remote.questions,
              remote.answerOptions,
              remote.fillInBlankAnswers,
              currentUserId,
            );
            quizSet = remote.quizSet;
          } catch {
            set({ isDetailLoading: false });
            return null;
          }
        } else {
          set({ isDetailLoading: false });
          return null;
        }
      }

      let bundle = await questionRepository.loadQuizBundleByQuizSets([quizSetId]);

      // Self-heal missing local question bundle when cloud metadata exists and user is online
      if (
        quizSet.question_count > 0 &&
        bundle.questions.length === 0 &&
        isFirebaseConfigured() &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        try {
          const remote = await fetchRemoteQuizData(quizSetId);
          if (remote.questions.length > 0) {
            const currentUserId = useAuthStore.getState().user?.id ?? null;
            await cacheRemoteQuizLocally(
              remote.quizSet,
              remote.questions,
              remote.answerOptions,
              remote.fillInBlankAnswers,
              currentUserId,
            );
            bundle = {
              questions: remote.questions,
              answerOptions: remote.answerOptions,
              fillInBlankAnswers: remote.fillInBlankAnswers,
            };
          }
        } catch {
          // Keep empty bundle gracefully if offline or inaccessible
        }
      }

      set({
        selectedQuizSet: quizSet,
        questions: bundle.questions,
        answerOptions: bundle.answerOptions,
        fillInBlankAnswers: bundle.fillInBlankAnswers,
        isDetailLoading: false,
      });

      return {
        quizSet,
        questions: bundle.questions,
        answerOptions: bundle.answerOptions,
        fillInBlankAnswers: bundle.fillInBlankAnswers,
      };
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to fetch quiz details', isDetailLoading: false });
      return null;
    }
  },

  async createQuizSet(quizData, questionsData) {
    set({ isLoading: true, error: null });
    const user = useAuthStore.getState().user;
    if (!user) {
      set({ error: 'User must be logged in to create a quiz', isLoading: false });
      throw new Error('User not authenticated');
    }

    try {
      const quizSetId = uuidv4();
      const now = new Date().toISOString();

      const newQuizSet: QuizSet = {
        ...quizData,
        id: quizSetId,
        user_id: user.id,
        question_count: questionsData.length,
        attempt_count: 0,
        sync_status: SyncStatus.PENDING,
        local_updated_at: now,
        created_at: now,
        updated_at: now,
      };

      await quizRepository.upsert(newQuizSet);

      for (const qData of questionsData) {
        const questionId = uuidv4();
        const newQuestion: Question = {
          id: questionId,
          quiz_set_id: quizSetId,
          type: qData.type,
          order_index: qData.order_index,
          question_text: qData.question_text,
          explanation: qData.explanation,
          image_url: qData.image_url,
          created_at: now,
          updated_at: now,
        };

        await questionRepository.upsertQuestion(newQuestion);

        if (qData.options) {
          for (const optData of qData.options) {
            const newOption: AnswerOption = {
              ...optData,
              id: uuidv4(),
              question_id: questionId,
            };
            await questionRepository.upsertAnswerOption(newOption);
          }
        }

        if (qData.fillInBlank) {
          const newFib: FillInBlankAnswer = {
            ...qData.fillInBlank,
            id: uuidv4(),
            question_id: questionId,
          };
          await questionRepository.upsertFillInBlankAnswer(newFib);
        }
      }

      await get().fetchMyQuizSets(user.id);
      set({ isLoading: false });
      return quizSetId;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to create quiz', isLoading: false });
      throw err;
    }
  },

  async updateQuizSet(quizSet, questionsData) {
    set({ isLoading: true, error: null });
    const user = useAuthStore.getState().user;
    if (!user) {
      set({ error: 'User must be logged in to update a quiz', isLoading: false });
      throw new Error('User not authenticated');
    }

    try {
      const now = new Date().toISOString();

      // 1. Fetch existing questions, options, fibs to see what needs deleting
      const existingQuestions = await questionRepository.listByQuizSet(quizSet.id);
      const existingQuestionIds = existingQuestions.map((q) => q.id);
      const incomingQuestionIds = questionsData.map((q) => q.id).filter((id): id is string => !!id);

      // Find questions that were deleted
      const deletedQuestionIds = existingQuestionIds.filter((id) => !incomingQuestionIds.includes(id));
      for (const qId of deletedQuestionIds) {
        await questionRepository.deleteQuestion(qId);
      }

      // 2. Update the main quiz set info
      const updatedQuizSet: QuizSet = {
        ...quizSet,
        question_count: questionsData.length,
        sync_status: SyncStatus.PENDING,
        local_updated_at: now,
      };
      await quizRepository.upsert(updatedQuizSet);

      // 3. Process questions
      for (const qData of questionsData) {
        const questionId = qData.id || uuidv4();
        const existingQuestion = existingQuestions.find((eq) => eq.id === questionId);

        const updatedQuestion: Question = {
          id: questionId,
          quiz_set_id: quizSet.id,
          type: qData.type,
          order_index: qData.order_index,
          question_text: qData.question_text,
          explanation: qData.explanation,
          image_url: qData.image_url,
          created_at: existingQuestion ? existingQuestion.created_at : now,
          updated_at: now,
        };

        await questionRepository.upsertQuestion(updatedQuestion);

        // Options
        if (qData.options) {
          const existingOptions = existingQuestion
            ? await questionRepository.listAnswerOptions(questionId)
            : [];
          const existingOptionIds = existingOptions.map((o) => o.id);
          const incomingOptionIds = qData.options
            .map((o) => o.id)
            .filter((id): id is string => !!id);

          const deletedOptionIds = existingOptionIds.filter((id) => !incomingOptionIds.includes(id));
          for (const optId of deletedOptionIds) {
            await questionRepository.deleteAnswerOption(optId);
          }

          for (const optData of qData.options) {
            const optionId = optData.id || uuidv4();
            const updatedOption: AnswerOption = {
              id: optionId,
              question_id: questionId,
              option_text: optData.option_text,
              is_correct: optData.is_correct,
              order_index: optData.order_index,
            };
            await questionRepository.upsertAnswerOption(updatedOption);
          }
        }

        // Fill in Blank
        if (qData.fillInBlank) {
          const existingFib = existingQuestion
            ? await questionRepository.findFillInBlankAnswer(questionId)
            : null;

          if (existingFib && existingFib.id !== qData.fillInBlank.id) {
            // Delete old one if ID changed
            await questionRepository.deleteFillInBlankAnswer(questionId);
          }

          const fibId = qData.fillInBlank.id || uuidv4();
          const updatedFib: FillInBlankAnswer = {
            id: fibId,
            question_id: questionId,
            acceptable_answers: qData.fillInBlank.acceptable_answers,
            is_case_sensitive: qData.fillInBlank.is_case_sensitive,
          };
          await questionRepository.upsertFillInBlankAnswer(updatedFib);
        } else {
          // If question is not FIB but previously was, remove the FIB record
          if (existingQuestion) {
            await questionRepository.deleteFillInBlankAnswer(questionId);
          }
        }
      }

      // Refresh current states
      await get().fetchMyQuizSets(user.id);
      await get().fetchQuizSetById(quizSet.id);

      // If visibility changed away from public, remove from Explore feed immediately
      if (quizSet.visibility !== 'public') {
        useFeedStore.getState().removeFromFeed(quizSet.id);
      }

      set({ isLoading: false });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to update quiz', isLoading: false });
      throw err;
    }
  },

  async deleteQuizSet(quizSetId) {
    set({ isLoading: true, error: null });
    const user = useAuthStore.getState().user;
    if (!user) {
      set({ error: 'User must be logged in to delete a quiz', isLoading: false });
      return;
    }

    try {
      await quizRepository.remove(quizSetId);
      await get().fetchMyQuizSets(user.id);

      // Refresh SRS store so that the deleted quiz's review cards disappear immediately
      void useSRSStore.getState().fetchDueCards(user.id);
      void useSRSStore.getState().fetchAllCards(user.id);

      // Optimistically remove from Explore feed so deleted quiz disappears immediately
      useFeedStore.getState().removeFromFeed(quizSetId);

      set({ selectedQuizSet: null, isLoading: false });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to delete quiz', isLoading: false });
    }
  },
}));
