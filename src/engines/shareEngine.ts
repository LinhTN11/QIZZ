import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import {
  assertFirebaseConfigured,
  firebaseAuth,
  firestoreDb,
  stripUndefined,
} from '@/data/firebaseClient';
import { questionRepository } from '@/data/repositories/questionRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import {
  AnswerOption,
  FillInBlankAnswer,
  Question,
  QuizSet,
  QuizVisibility,
  SyncStatus,
} from '@/types/models';

type SharedQuizPayload = {
  quiz_set: Record<string, unknown>;
  questions?: Record<string, unknown>[];
  answer_options?: Record<string, unknown>[];
  fill_in_blank_answers?: Record<string, unknown>[];
};

const SHARE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const UNAVAILABLE_QUIZ_ERROR =
  'Bộ đề này đã được chuyển sang riêng tư hoặc không còn khả dụng.';

function isPermissionDeniedError(err: unknown): boolean {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code: unknown }).code).toLowerCase();
    if (code === 'permission-denied' || code.endsWith('/permission-denied')) {
      return true;
    }
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes('permission') || msg.includes('insufficient');
}

function createRandomShareCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += SHARE_CODE_ALPHABET[Math.floor(Math.random() * SHARE_CODE_ALPHABET.length)];
  }
  return code;
}

function mapRemoteQuizSet(id: string, data: Record<string, unknown>): QuizSet {
  return {
    id,
    user_id: String(data.user_id || ''),
    title: String(data.title || 'Untitled Quiz'),
    description: typeof data.description === 'string' ? data.description : null,
    visibility: data.visibility as QuizVisibility,
    timer_mode: data.timer_mode as QuizSet['timer_mode'],
    timer_seconds: typeof data.timer_seconds === 'number' ? data.timer_seconds : null,
    timer_expiry_action: data.timer_expiry_action as QuizSet['timer_expiry_action'],
    requeue_strategy: data.requeue_strategy as QuizSet['requeue_strategy'],
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    question_count: Number(data.question_count || 0),
    attempt_count: Number(data.attempt_count || 0),
    cover_image_url: typeof data.cover_image_url === 'string' ? data.cover_image_url : null,
    is_cloned: Boolean(data.is_cloned),
    source_quiz_id: typeof data.source_quiz_id === 'string' ? data.source_quiz_id : null,
    parent_quiz_id: typeof data.parent_quiz_id === 'string' ? data.parent_quiz_id : null,
    sync_status: SyncStatus.SYNCED,
    local_updated_at: String(data.updated_at || new Date().toISOString()),
    created_at: String(data.created_at || new Date().toISOString()),
    updated_at: String(data.updated_at || new Date().toISOString()),
  };
}

export async function generateShareCode(quizId: string): Promise<string> {
  assertFirebaseConfigured();
  const currentUser = firebaseAuth.currentUser;
  if (!currentUser) {
    throw new Error('Bạn cần đăng nhập để tạo mã chia sẻ.');
  }

  let quizSet = await quizRepository.findById(quizId);
  let questions: Question[] = [];
  let answerOptions: AnswerOption[] = [];
  let fillInBlankAnswers: FillInBlankAnswer[] = [];

  if (quizSet) {
    questions = await questionRepository.listByQuizSet(quizId);
    for (const q of questions) {
      const opts = await questionRepository.listAnswerOptions(q.id);
      answerOptions.push(...opts);
      const fib = await questionRepository.findFillInBlankAnswer(q.id);
      if (fib) fillInBlankAnswers.push(fib);
    }
  } else {
    const remote = await fetchRemoteQuizData(quizId);
    quizSet = remote.quizSet;
    questions = remote.questions;
    answerOptions = remote.answerOptions;
    fillInBlankAnswers = remote.fillInBlankAnswers;
  }

  if (!quizSet) {
    throw new Error('Không tìm thấy bộ đề để tạo mã chia sẻ.');
  }

  // Deactivate previous active codes for this quiz
  const existingCodesSnap = await getDocs(
    query(
      collection(firestoreDb, 'qizz_share_codes'),
      where('quiz_set_id', '==', quizId),
      where('owner_id', '==', currentUser.uid),
      where('is_active', '==', true),
    ),
  );
  for (const existingDoc of existingCodesSnap.docs) {
    await updateDoc(existingDoc.ref, { is_active: false }).catch(() => undefined);
  }

  let code = createRandomShareCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await getDoc(doc(firestoreDb, 'qizz_share_codes', code));
    if (!existing.exists()) break;
    code = createRandomShareCode();
  }

  const snapshot: SharedQuizPayload = {
    quiz_set: stripUndefined({ ...quizSet }),
    questions: questions.map((q) => stripUndefined({ ...q })),
    answer_options: answerOptions.map((o) => stripUndefined({ ...o })),
    fill_in_blank_answers: fillInBlankAnswers.map((f) => stripUndefined({ ...f })),
  };

  await setDoc(doc(firestoreDb, 'qizz_share_codes', code), {
    code,
    quiz_set_id: quizId,
    owner_id: currentUser.uid,
    is_active: true,
    use_count: 0,
    created_at: new Date().toISOString(),
    snapshot,
  });

  return code;
}

async function cloneQuizSetFromPayload(
  originalQuiz: Record<string, unknown>,
  originalQuestions: Record<string, unknown>[],
  originalOptions: Record<string, unknown>[],
  originalFibs: Record<string, unknown>[],
  userId: string,
): Promise<string> {
  const newQuizSetId = uuidv4();
  const now = new Date().toISOString();
  const originalQuizSetId = String(originalQuiz.id || '');

  const clonedQuizSet: QuizSet = {
    id: newQuizSetId,
    user_id: userId,
    title: String(originalQuiz.title || 'Cloned Quiz'),
    description: originalQuiz.description ? String(originalQuiz.description) : null,
    visibility: QuizVisibility.PRIVATE,
    timer_mode: originalQuiz.timer_mode as QuizSet['timer_mode'],
    timer_seconds: typeof originalQuiz.timer_seconds === 'number' ? originalQuiz.timer_seconds : null,
    timer_expiry_action: originalQuiz.timer_expiry_action as QuizSet['timer_expiry_action'],
    requeue_strategy: originalQuiz.requeue_strategy as QuizSet['requeue_strategy'],
    tags: Array.isArray(originalQuiz.tags) ? originalQuiz.tags.map(String) : [],
    question_count: originalQuestions.length,
    attempt_count: 0,
    cover_image_url: originalQuiz.cover_image_url ? String(originalQuiz.cover_image_url) : null,
    is_cloned: true,
    source_quiz_id: originalQuizSetId || null,
    sync_status: SyncStatus.PENDING,
    local_updated_at: now,
    created_at: now,
    updated_at: now,
  };

  await quizRepository.upsert(clonedQuizSet);

  for (const origQ of originalQuestions) {
    const newQuestionId = uuidv4();
    const clonedQuestion: Question = {
      id: newQuestionId,
      quiz_set_id: newQuizSetId,
      type: origQ.type as Question['type'],
      order_index: Number(origQ.order_index || 0),
      question_text: String(origQ.question_text || ''),
      explanation: origQ.explanation ? String(origQ.explanation) : null,
      image_url: origQ.image_url ? String(origQ.image_url) : null,
      created_at: now,
      updated_at: now,
    };

    await questionRepository.upsertQuestion(clonedQuestion);

    const qOptions = originalOptions.filter((o) => o.question_id === origQ.id);
    for (const origOpt of qOptions) {
      const clonedOption: AnswerOption = {
        id: uuidv4(),
        question_id: newQuestionId,
        option_text: String(origOpt.option_text || ''),
        is_correct: Boolean(origOpt.is_correct),
        order_index: Number(origOpt.order_index || 0),
      };
      await questionRepository.upsertAnswerOption(clonedOption, { quizSetId: newQuizSetId });
    }

    const origFib = originalFibs.find((f) => f.question_id === origQ.id);
    if (origFib) {
      const clonedFib: FillInBlankAnswer = {
        id: uuidv4(),
        question_id: newQuestionId,
        acceptable_answers: Array.isArray(origFib.acceptable_answers)
          ? origFib.acceptable_answers.map(String)
          : [],
        is_case_sensitive: Boolean(origFib.is_case_sensitive),
      };
      await questionRepository.upsertFillInBlankAnswer(clonedFib, { quizSetId: newQuizSetId });
    }
  }

  window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
  return newQuizSetId;
}

export async function fetchRemoteChildQuizzes(parentQuizId: string): Promise<QuizSet[]> {
  try {
    assertFirebaseConfigured();
    const snap = await getDocs(
      query(
        collection(firestoreDb, 'qizz_quiz_sets'),
        where('visibility', '==', 'public'),
        where('parent_quiz_id', '==', parentQuizId),
      ),
    );
    return snap.docs
      .map((d) => mapRemoteQuizSet(d.id, d.data()))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  } catch {
    return [];
  }
}

export async function fetchRemoteQuizData(quizSetId: string): Promise<{
  quizSet: QuizSet;
  questions: Question[];
  answerOptions: AnswerOption[];
  fillInBlankAnswers: FillInBlankAnswer[];
}> {
  assertFirebaseConfigured();

  try {
    const quizRef = doc(firestoreDb, 'qizz_quiz_sets', quizSetId);
    const quizSnap =
      typeof navigator === 'undefined' || navigator.onLine
        ? await getDocFromServer(quizRef).catch((err) => {
            if (isPermissionDeniedError(err)) throw err;
            return getDoc(quizRef);
          })
        : await getDoc(quizRef);

    if (!quizSnap.exists()) {
      throw new Error('Không tìm thấy bộ đề trên Firebase.');
    }

    const quizSet = mapRemoteQuizSet(quizSnap.id, quizSnap.data());
    if (quizSet.visibility !== QuizVisibility.PUBLIC && quizSet.user_id !== firebaseAuth.currentUser?.uid) {
      throw new Error(UNAVAILABLE_QUIZ_ERROR);
    }

    const bundleSnap = await getDoc(
      doc(firestoreDb, 'qizz_quiz_sets', quizSetId, 'data', 'bundle'),
    ).catch((err) => {
      if (isPermissionDeniedError(err)) throw err;
      return null;
    });

    if (bundleSnap?.exists() && typeof bundleSnap.data()?.payload_json === 'string') {
      const parsed = JSON.parse(bundleSnap.data().payload_json as string) as {
        questions?: Question[];
        answer_options?: AnswerOption[];
        fill_in_blank_answers?: FillInBlankAnswer[];
      };
      return {
        quizSet,
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        answerOptions: Array.isArray(parsed.answer_options) ? parsed.answer_options : [],
        fillInBlankAnswers: Array.isArray(parsed.fill_in_blank_answers)
          ? parsed.fill_in_blank_answers
          : [],
      };
    }

    const [questionsSnap, optionsSnap, fibsSnap] = await Promise.all([
      getDocs(query(collection(firestoreDb, 'qizz_quiz_sets', quizSetId, 'questions'), orderBy('order_index', 'asc'))),
      getDocs(collection(firestoreDb, 'qizz_quiz_sets', quizSetId, 'answer_options')),
      getDocs(collection(firestoreDb, 'qizz_quiz_sets', quizSetId, 'fill_in_blank_answers')),
    ]);

    const questions: Question[] = questionsSnap.docs.map((d) => {
      const q = d.data();
      return {
        id: d.id,
        quiz_set_id: quizSetId,
        type: q.type,
        order_index: Number(q.order_index || 0),
        question_text: String(q.question_text || ''),
        explanation: typeof q.explanation === 'string' ? q.explanation : null,
        image_url: typeof q.image_url === 'string' ? q.image_url : null,
        created_at: String(q.created_at || new Date().toISOString()),
        updated_at: String(q.updated_at || new Date().toISOString()),
      };
    });

    const answerOptions: AnswerOption[] = optionsSnap.docs
      .map((d) => {
        const o = d.data();
        return {
          id: d.id,
          question_id: String(o.question_id),
          option_text: String(o.option_text || ''),
          is_correct: Boolean(o.is_correct),
          order_index: Number(o.order_index || 0),
        };
      })
      .sort((a, b) => a.order_index - b.order_index);

    const fillInBlankAnswers: FillInBlankAnswer[] = fibsSnap.docs.map((d) => {
      const f = d.data();
      return {
        id: d.id,
        question_id: String(f.question_id),
        acceptable_answers: Array.isArray(f.acceptable_answers) ? f.acceptable_answers.map(String) : [],
        is_case_sensitive: Boolean(f.is_case_sensitive),
      };
    });

    return { quizSet, questions, answerOptions, fillInBlankAnswers };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new Error(UNAVAILABLE_QUIZ_ERROR);
    }
    throw err;
  }
}

export async function cloneQuizSet(originalQuizSetId: string, userId: string): Promise<string> {
  const remote = await fetchRemoteQuizData(originalQuizSetId);
  return cloneQuizSetFromPayload(
    { ...remote.quizSet },
    remote.questions.map((q) => ({ ...q })),
    remote.answerOptions.map((o) => ({ ...o })),
    remote.fillInBlankAnswers.map((f) => ({ ...f })),
    userId,
  );
}

export async function redeemShareCode(code: string, userId: string): Promise<string> {
  assertFirebaseConfigured();

  const normalized = code.trim().toUpperCase();
  const codeRef = doc(firestoreDb, 'qizz_share_codes', normalized);
  const codeSnap = await getDoc(codeRef);

  if (!codeSnap.exists()) {
    throw new Error('Mã chia sẻ không tồn tại hoặc đã hết hạn.');
  }

  const data = codeSnap.data();
  if (!data.is_active) {
    throw new Error('Mã chia sẻ này đã bị vô hiệu hóa.');
  }

  const snapshot = data.snapshot as SharedQuizPayload | undefined;
  if (!snapshot?.quiz_set) {
    throw new Error('Dữ liệu bộ đề chia sẻ không hợp lệ.');
  }

  await updateDoc(codeRef, { use_count: increment(1) }).catch(() => undefined);

  return cloneQuizSetFromPayload(
    snapshot.quiz_set,
    snapshot.questions || [],
    snapshot.answer_options || [],
    snapshot.fill_in_blank_answers || [],
    userId,
  );
}
