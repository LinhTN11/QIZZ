import { isTauri } from '@tauri-apps/api/core';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { questionRepository } from '@/data/repositories/questionRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import { srsRepository } from '@/data/repositories/srsRepository';
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';
import { updateWebDb } from '@/data/webLocalStore';
import { createNewCard, reviewCard } from '@/engines/fsrsEngine';
import {
  AnswerOption,
  AttemptAnswer,
  FillInBlankAnswer,
  Question,
  QuestionType,
  QuizSet,
  SRSCard,
  SRSRating,
  SyncStatus,
} from '@/types/models';

export interface RecordSRSOutcomeParams {
  userId: string;
  questionId: string;
  quizSetId: string;
  questionType?: QuestionType;
  isCorrect: boolean;
  reviewedAt: string;
  skipSync?: boolean;
  existingCard?: SRSCard | null;
}

/**
 * Updates or creates the FSRS card for a single answered question and enqueues
 * review logs when cloud sync is enabled.
 */
export async function recordQuestionSRSOutcome({
  userId,
  questionId,
  quizSetId,
  questionType,
  isCorrect,
  reviewedAt,
  skipSync = false,
  existingCard,
}: RecordSRSOutcomeParams): Promise<SRSCard> {
  const resolvedExisting =
    existingCard !== undefined
      ? existingCard
      : await srsRepository.findByUserAndQuestion(userId, questionId);

  const isNew = !resolvedExisting;
  const baseCard = resolvedExisting ?? createNewCard(userId, questionId, quizSetId);

  if (questionType === QuestionType.OPEN_ENDED) {
    if (isNew) {
      await srsRepository.upsert(baseCard, { skipSync });
    }
    return baseCard;
  }

  const rating = isCorrect ? SRSRating.GOOD : SRSRating.AGAIN;
  const reviewDate = Number.isNaN(new Date(reviewedAt).getTime()) ? new Date() : new Date(reviewedAt);
  const { updatedCard, reviewLog } = reviewCard(baseCard, rating, reviewDate);

  await srsRepository.upsert(updatedCard, { skipSync });

  if (!skipSync) {
    await queueSyncOperation({
      tableName: 'srs_review_logs',
      recordId: reviewLog.id,
      operation: 'INSERT',
      payload: toSyncPayload(reviewLog),
    });
  }

  return updatedCard;
}

/**
 * Safely caches a remote/Explore/PK quiz bundle into the local database with skipSync
 * so SRS Review and Statistics always have questions and quiz titles locally without
 * polluting the user's owned quiz list or overwriting local unsynced edits.
 */
export async function cacheRemoteQuizLocally(
  quizSet: QuizSet,
  questions: Question[],
  answerOptions: AnswerOption[],
  fillInBlankAnswers: FillInBlankAnswer[],
  currentUserId?: string | null,
): Promise<void> {
  const existingQuiz = await quizRepository.findById(quizSet.id);
  const hasUnsyncedOwnedChanges =
    Boolean(existingQuiz) &&
    Boolean(currentUserId) &&
    existingQuiz!.user_id === currentUserId &&
    existingQuiz!.sync_status === SyncStatus.PENDING;

  if (hasUnsyncedOwnedChanges) {
    return;
  }

  if (!existingQuiz) {
    await quizRepository.upsert(
      {
        ...quizSet,
        sync_status: SyncStatus.SYNCED,
      },
      { skipSync: true },
    );
  }

  if (!isTauri()) {
    updateWebDb((db) => {
      for (const q of questions) {
        db.questions[q.id] = q;
      }
      for (const opt of answerOptions) {
        db.answer_options[opt.id] = opt;
      }
      for (const fib of fillInBlankAnswers) {
        db.fill_in_blank_answers[fib.id] = fib;
      }
    });
    return;
  }

  for (const q of questions) {
    await questionRepository.upsertQuestion(q, { skipSync: true });
  }
  for (const opt of answerOptions) {
    await questionRepository.upsertAnswerOption(opt, { skipSync: true });
  }
  for (const fib of fillInBlankAnswers) {
    await questionRepository.upsertFillInBlankAnswer(fib, { skipSync: true });
  }
}

/**
 * Idempotent backfill: inspects completed quiz_attempts + attempt_answers for a user
 * and creates deterministic FSRS cards for any answered question that does not yet have
 * an entry in srs_cards (never overwrites existing SRS cards).
 */
export async function reconcileSRSCardsFromAttempts(userId: string): Promise<number> {
  const [attempts, existingCards] = await Promise.all([
    attemptRepository.listAllAttempts(userId),
    srsRepository.listAll(userId),
  ]);

  const existingQuestionIds = new Set(existingCards.map((c) => c.question_id));
  const completedAttempts = attempts
    .filter((a) => a.completed_at !== null)
    .sort((a, b) => a.started_at.localeCompare(b.started_at));

  if (completedAttempts.length === 0) return 0;

  // Group real attempt_answers chronologically per question_id
  const answersByQuestion = new Map<string, { quizSetId: string; answers: AttemptAnswer[] }>();
  for (const attempt of completedAttempts) {
    const ansList = await attemptRepository.listAnswers(attempt.id);
    for (const ans of ansList) {
      if (existingQuestionIds.has(ans.question_id)) continue;
      let entry = answersByQuestion.get(ans.question_id);
      if (!entry) {
        entry = { quizSetId: attempt.quiz_set_id, answers: [] };
        answersByQuestion.set(ans.question_id, entry);
      }
      entry.quizSetId = attempt.quiz_set_id;
      entry.answers.push(ans);
    }
  }

  let createdCount = 0;
  for (const [questionId, { quizSetId, answers }] of answersByQuestion.entries()) {
    const sorted = [...answers].sort((a, b) => a.answered_at.localeCompare(b.answered_at));
    let currentCard: SRSCard = createNewCard(userId, questionId, quizSetId);

    for (const ans of sorted) {
      const rating = ans.is_correct ? SRSRating.GOOD : SRSRating.AGAIN;
      const reviewDate = Number.isNaN(new Date(ans.answered_at).getTime())
        ? new Date()
        : new Date(ans.answered_at);
      const { updatedCard, reviewLog } = reviewCard(currentCard, rating, reviewDate);
      currentCard = updatedCard;

      await queueSyncOperation({
        tableName: 'srs_review_logs',
        recordId: reviewLog.id,
        operation: 'INSERT',
        payload: toSyncPayload(reviewLog),
      });
    }

    await srsRepository.upsert(currentCard);
    createdCount += 1;
  }

  return createdCount;
}
