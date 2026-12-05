import { isTauri } from '@tauri-apps/api/core';
import { decodeJsonArray, encodeJson, execute, getNullableString, getNumber, getString, queryFirst, queryRows, toBoolean } from '@/data/localDb';
import { readWebDb, updateWebDb } from '@/data/webLocalStore';
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';
import { AttemptAnswer, QuizAttempt, RequeueStrategy } from '@/types/models';

type AttemptRow = Record<string, unknown>;
type AttemptAnswerRow = Record<string, unknown>;
interface WriteOptions {
  skipSync?: boolean;
}

function mapAttempt(row: AttemptRow): QuizAttempt {
  return {
    id: getString(row, 'id'),
    user_id: getString(row, 'user_id'),
    quiz_set_id: getString(row, 'quiz_set_id'),
    started_at: getString(row, 'started_at'),
    completed_at: getNullableString(row, 'completed_at'),
    score: getNumber(row, 'score'),
    correct_count: getNumber(row, 'correct_count'),
    total_count: getNumber(row, 'total_count'),
    time_spent_seconds: getNumber(row, 'time_spent_seconds'),
    requeue_strategy_used: getString(row, 'requeue_strategy_used') as RequeueStrategy,
  };
}

function mapAttemptAnswer(row: AttemptAnswerRow): AttemptAnswer {
  return {
    id: getString(row, 'id'),
    attempt_id: getString(row, 'attempt_id'),
    question_id: getString(row, 'question_id'),
    selected_option_ids: decodeJsonArray(row.selected_option_ids),
    text_answer: getNullableString(row, 'text_answer'),
    is_correct: toBoolean(row.is_correct),
    time_spent_seconds: getNumber(row, 'time_spent_seconds'),
    answered_at: getString(row, 'answered_at'),
  };
}

export const attemptRepository = {
  async listByQuizSet(quizSetId: string): Promise<QuizAttempt[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().quiz_attempts)
        .filter((a) => a.quiz_set_id === quizSetId)
        .sort((a, b) => b.started_at.localeCompare(a.started_at));
    }

    const rows = await queryRows<AttemptRow>(
      'SELECT * FROM quiz_attempts WHERE quiz_set_id = ? ORDER BY started_at DESC',
      [quizSetId],
    );
    return rows.map(mapAttempt);
  },

  async listAllAttempts(userId: string): Promise<QuizAttempt[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().quiz_attempts)
        .filter((a) => a.user_id === userId)
        .sort((a, b) => b.started_at.localeCompare(a.started_at));
    }

    const rows = await queryRows<AttemptRow>(
      'SELECT * FROM quiz_attempts WHERE user_id = ? ORDER BY started_at DESC',
      [userId],
    );
    return rows.map(mapAttempt);
  },

  async listRecentAttemptsWithQuizTitle(
    userId: string,
    limit: number,
    completedOnly = false,
  ): Promise<(QuizAttempt & { quiz_title: string })[]> {
    if (!isTauri()) {
      const db = readWebDb();
      return Object.values(db.quiz_attempts)
        .filter((a) => a.user_id === userId && (!completedOnly || a.completed_at !== null))
        .sort((a, b) => b.started_at.localeCompare(a.started_at))
        .slice(0, limit)
        .map((attempt) => ({
          ...attempt,
          quiz_title: db.quiz_sets[attempt.quiz_set_id]?.title || '',
        }));
    }

    const whereClause = completedOnly
      ? 'WHERE qa.user_id = ? AND qa.completed_at IS NOT NULL'
      : 'WHERE qa.user_id = ?';

    const rows = await queryRows<Record<string, unknown>>(
      `SELECT qa.*, qs.title as quiz_title
       FROM quiz_attempts qa
       LEFT JOIN quiz_sets qs ON qa.quiz_set_id = qs.id
       ${whereClause}
       ORDER BY qa.started_at DESC
       LIMIT ?`,
      [userId, limit],
    );
    return rows.map((row) => ({
      ...mapAttempt(row),
      quiz_title: typeof row.quiz_title === 'string' ? row.quiz_title : '',
    }));
  },

  async listAnswers(attemptId: string): Promise<AttemptAnswer[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().attempt_answers)
        .filter((a) => a.attempt_id === attemptId)
        .sort((a, b) => a.answered_at.localeCompare(b.answered_at));
    }

    const rows = await queryRows<AttemptAnswerRow>(
      'SELECT * FROM attempt_answers WHERE attempt_id = ? ORDER BY answered_at ASC',
      [attemptId],
    );
    return rows.map(mapAttemptAnswer);
  },

  async upsertAttempt(attempt: QuizAttempt, options: WriteOptions = {}): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.quiz_attempts[attempt.id] = attempt;
      });
    } else {
      await execute(
        `INSERT INTO quiz_attempts
         (id, user_id, quiz_set_id, started_at, completed_at, score, correct_count,
          total_count, time_spent_seconds, requeue_strategy_used)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          completed_at = excluded.completed_at,
          score = excluded.score,
          correct_count = excluded.correct_count,
          total_count = excluded.total_count,
          time_spent_seconds = excluded.time_spent_seconds`,
        [
          attempt.id,
          attempt.user_id,
          attempt.quiz_set_id,
          attempt.started_at,
          attempt.completed_at,
          attempt.score,
          attempt.correct_count,
          attempt.total_count,
          attempt.time_spent_seconds,
          attempt.requeue_strategy_used,
        ],
      );
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'quiz_attempts',
        recordId: attempt.id,
        operation: 'UPDATE',
        payload: toSyncPayload(attempt),
      });
    }
  },

  async upsertAttemptAnswer(answer: AttemptAnswer, options: WriteOptions = {}): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.attempt_answers[answer.id] = answer;
      });
    } else {
      await execute(
        `INSERT INTO attempt_answers
         (id, attempt_id, question_id, selected_option_ids, text_answer, is_correct, time_spent_seconds, answered_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          selected_option_ids = excluded.selected_option_ids,
          text_answer = excluded.text_answer,
          is_correct = excluded.is_correct,
          time_spent_seconds = excluded.time_spent_seconds,
          answered_at = excluded.answered_at`,
        [
          answer.id,
          answer.attempt_id,
          answer.question_id,
          encodeJson(answer.selected_option_ids),
          answer.text_answer,
          answer.is_correct ? 1 : 0,
          answer.time_spent_seconds,
          answer.answered_at,
        ],
      );
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'attempt_answers',
        recordId: answer.id,
        operation: 'UPDATE',
        payload: toSyncPayload(answer),
      });
    }
  },

  async findAttemptById(id: string): Promise<QuizAttempt | null> {
    if (!isTauri()) {
      return readWebDb().quiz_attempts[id] ?? null;
    }

    const row = await queryFirst<AttemptRow>('SELECT * FROM quiz_attempts WHERE id = ?', [id]);
    return row ? mapAttempt(row) : null;
  },
};
