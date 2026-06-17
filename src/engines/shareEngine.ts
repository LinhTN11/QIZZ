import { assertSupabaseConfigured, supabase } from '@/data/supabaseClient';
import { quizRepository } from '@/data/repositories/quizRepository';
import { questionRepository } from '@/data/repositories/questionRepository';
import { QuizSet, Question, AnswerOption, FillInBlankAnswer, QuizVisibility, SyncStatus } from '@/types/models';
import { v4 as uuidv4 } from 'uuid';

type SharedQuizPayload = {
  quiz_set: Record<string, any>;
  questions?: Record<string, any>[];
  answer_options?: Record<string, any>[];
  fill_in_blank_answers?: Record<string, any>[];
};

export async function generateShareCode(quizId: string): Promise<string> {
  assertSupabaseConfigured();
  
  const { data, error } = await supabase.rpc('generate_share_code', {
    p_quiz_set_id: quizId,
  });

  if (error) {
    throw new Error(error.message || 'Failed to generate share code');
  }

  return data as string;
}

async function cloneQuizSetFromPayload(
  originalQuiz: Record<string, any>,
  originalQuestions: Record<string, any>[],
  originalOptions: Record<string, any>[],
  originalFibs: Record<string, any>[],
  userId: string,
): Promise<string> {
  // 4. Clone and generate new UUIDs
  const newQuizSetId = uuidv4();
  const now = new Date().toISOString();
  const originalQuizSetId = String(originalQuiz.id);

  const clonedQuizSet: QuizSet = {
    id: newQuizSetId,
    user_id: userId,
    title: String(originalQuiz.title),
    description: originalQuiz.description ? String(originalQuiz.description) : null,
    visibility: QuizVisibility.PRIVATE, // cloned sets are private in the user's library
    timer_mode: originalQuiz.timer_mode,
    timer_seconds: originalQuiz.timer_seconds,
    timer_expiry_action: originalQuiz.timer_expiry_action,
    requeue_strategy: originalQuiz.requeue_strategy,
    tags: Array.isArray(originalQuiz.tags) ? originalQuiz.tags : [],
    question_count: originalQuestions.length,
    attempt_count: 0,
    cover_image_url: originalQuiz.cover_image_url ? String(originalQuiz.cover_image_url) : null,
    is_cloned: true,
    source_quiz_id: originalQuizSetId,
    sync_status: SyncStatus.PENDING,
    local_updated_at: now,
    created_at: now,
    updated_at: now,
  };

  // Save quiz set locally (this also queues sync)
  await quizRepository.upsert(clonedQuizSet);

  // Map original question ID to new question ID
  for (const origQ of originalQuestions) {
    const newQuestionId = uuidv4();
    const clonedQuestion: Question = {
      id: newQuestionId,
      quiz_set_id: newQuizSetId,
      type: origQ.type,
      order_index: origQ.order_index,
      question_text: String(origQ.question_text),
      explanation: origQ.explanation ? String(origQ.explanation) : null,
      image_url: origQ.image_url ? String(origQ.image_url) : null,
      created_at: now,
      updated_at: now,
    };

    await questionRepository.upsertQuestion(clonedQuestion);

    // Filter and map options for this question
    const qOptions = originalOptions.filter((o) => o.question_id === origQ.id);
    for (const origOpt of qOptions) {
      const clonedOption: AnswerOption = {
        id: uuidv4(),
        question_id: newQuestionId,
        option_text: String(origOpt.option_text),
        is_correct: Boolean(origOpt.is_correct),
        order_index: Number(origOpt.order_index),
      };
      await questionRepository.upsertAnswerOption(clonedOption);
    }

    // Filter and map fib answer for this question
    const origFib = originalFibs.find((f) => f.question_id === origQ.id);
    if (origFib) {
      const clonedFib: FillInBlankAnswer = {
        id: uuidv4(),
        question_id: newQuestionId,
        acceptable_answers: Array.isArray(origFib.acceptable_answers) ? origFib.acceptable_answers : [],
        is_case_sensitive: Boolean(origFib.is_case_sensitive),
      };
      await questionRepository.upsertFillInBlankAnswer(clonedFib);
    }
  }

  // Trigger window event to start sync runner for the newly cloned quiz
  window.dispatchEvent(new CustomEvent('qizz:sync-requested'));

  return newQuizSetId;
}

export async function cloneQuizSet(originalQuizSetId: string, userId: string): Promise<string> {
  assertSupabaseConfigured();

  // 1. Fetch original quiz set from Supabase
  const { data: originalQuiz, error: fetchQuizError } = await supabase
    .from('quiz_sets')
    .select('*')
    .eq('id', originalQuizSetId)
    .single();

  if (fetchQuizError || !originalQuiz) {
    throw new Error(fetchQuizError?.message || 'Failed to fetch the shared quiz details');
  }

  // 2. Fetch original questions
  const { data: originalQuestions, error: fetchQuestionsError } = await supabase
    .from('questions')
    .select('*')
    .eq('quiz_set_id', originalQuizSetId);

  if (fetchQuestionsError || !originalQuestions) {
    throw new Error(fetchQuestionsError?.message || 'Failed to fetch questions for the shared quiz');
  }

  const questionIds = originalQuestions.map((q) => q.id);

  // 3. Fetch original options and fill-in-blanks
  let originalOptions: any[] = [];
  let originalFibs: any[] = [];

  if (questionIds.length > 0) {
    const [optionsRes, fibsRes] = await Promise.all([
      supabase.from('answer_options').select('*').in('question_id', questionIds),
      supabase.from('fill_in_blank_answers').select('*').in('question_id', questionIds),
    ]);

    if (optionsRes.error) throw new Error(optionsRes.error.message || 'Failed to fetch options for the shared quiz');
    if (fibsRes.error) throw new Error(fibsRes.error.message || 'Failed to fetch blanks for the shared quiz');

    originalOptions = optionsRes.data || [];
    originalFibs = fibsRes.data || [];
  }

  return cloneQuizSetFromPayload(originalQuiz, originalQuestions, originalOptions, originalFibs, userId);
}

/**
 * Fetch quiz data directly from Supabase for remote play (no cloning).
 * Returns quiz set, questions, answer options, and fill-in-blank answers
 * loaded entirely from the remote database.
 */
export async function fetchRemoteQuizData(quizSetId: string): Promise<{
  quizSet: QuizSet;
  questions: Question[];
  answerOptions: AnswerOption[];
  fillInBlankAnswers: FillInBlankAnswer[];
}> {
  assertSupabaseConfigured();

  // 1. Fetch quiz set
  const { data: quizData, error: quizError } = await supabase
    .from('quiz_sets')
    .select('*')
    .eq('id', quizSetId)
    .single();

  if (quizError || !quizData) {
    throw new Error('Failed to fetch quiz set details');
  }

  const quizSet: QuizSet = {
    id: quizData.id,
    user_id: quizData.user_id,
    title: String(quizData.title),
    description: quizData.description ? String(quizData.description) : null,
    visibility: quizData.visibility,
    timer_mode: quizData.timer_mode,
    timer_seconds: quizData.timer_seconds,
    timer_expiry_action: quizData.timer_expiry_action,
    requeue_strategy: quizData.requeue_strategy,
    tags: Array.isArray(quizData.tags) ? quizData.tags : [],
    question_count: quizData.question_count,
    attempt_count: quizData.attempt_count,
    cover_image_url: quizData.cover_image_url ? String(quizData.cover_image_url) : null,
    is_cloned: false,
    source_quiz_id: null,
    sync_status: 'synced' as any,
    local_updated_at: quizData.updated_at,
    created_at: quizData.created_at,
    updated_at: quizData.updated_at,
  };

  // 2. Fetch questions
  const { data: questionsData, error: questionsError } = await supabase
    .from('questions')
    .select('*')
    .eq('quiz_set_id', quizSetId)
    .order('order_index', { ascending: true });

  if (questionsError || !questionsData) {
    throw new Error('Failed to fetch questions');
  }

  const questions: Question[] = questionsData.map((q: any) => ({
    id: q.id,
    quiz_set_id: q.quiz_set_id,
    type: q.type,
    order_index: q.order_index,
    question_text: String(q.question_text),
    explanation: q.explanation ? String(q.explanation) : null,
    image_url: q.image_url ? String(q.image_url) : null,
    created_at: q.created_at,
    updated_at: q.updated_at,
  }));

  const questionIds = questions.map((q) => q.id);

  // 3. Fetch answer options & fill-in-blanks
  let answerOptions: AnswerOption[] = [];
  let fillInBlankAnswers: FillInBlankAnswer[] = [];

  if (questionIds.length > 0) {
    const [optionsRes, fibsRes] = await Promise.all([
      supabase.from('answer_options').select('*').in('question_id', questionIds),
      supabase.from('fill_in_blank_answers').select('*').in('question_id', questionIds),
    ]);

    if (optionsRes.error) throw new Error('Failed to fetch answer options');
    if (fibsRes.error) throw new Error('Failed to fetch fill-in-blank answers');

    answerOptions = (optionsRes.data || []).map((o: any) => ({
      id: o.id,
      question_id: o.question_id,
      option_text: String(o.option_text),
      is_correct: Boolean(o.is_correct),
      order_index: Number(o.order_index),
    }));

    fillInBlankAnswers = (fibsRes.data || []).map((f: any) => ({
      id: f.id,
      question_id: f.question_id,
      acceptable_answers: Array.isArray(f.acceptable_answers) ? f.acceptable_answers : [],
      is_case_sensitive: Boolean(f.is_case_sensitive),
    }));
  }

  return { quizSet, questions, answerOptions, fillInBlankAnswers };
}

export async function redeemShareCode(code: string, userId: string): Promise<string> {
  assertSupabaseConfigured();

  const { data: payload, error: redeemError } = await supabase.rpc('redeem_share_code_payload', {
    p_code: code.trim().toUpperCase(),
  });

  if (redeemError) {
    if (redeemError.message.includes('redeem_share_code_payload')) {
      throw new Error('Share-code database function is missing. Please apply the latest Supabase migration and try again.');
    }

    throw new Error(redeemError.message || 'Invalid or expired share code');
  }

  if (!payload || typeof payload !== 'object') {
    throw new Error('No quiz set found for this share code');
  }

  const sharedPayload = payload as SharedQuizPayload;

  if (!sharedPayload.quiz_set) {
    throw new Error('No quiz set found for this share code');
  }

  return cloneQuizSetFromPayload(
    sharedPayload.quiz_set,
    sharedPayload.questions || [],
    sharedPayload.answer_options || [],
    sharedPayload.fill_in_blank_answers || [],
    userId,
  );
}
