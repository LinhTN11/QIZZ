import { isTauri } from '@tauri-apps/api/core';
import {
  decodeJsonArray,
  encodeJson,
  execute,
  getNullableString,
  getNumber,
  getString,
  queryFirst,
  queryRows,
  toBoolean,
} from '@/data/localDb';
import { readWebDb, updateWebDb } from '@/data/webLocalStore';
import { syncRepository } from '@/data/repositories/syncRepository';
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';
import {
  QuizSet,
  QuizVisibility,
  RequeueStrategy,
  SyncStatus,
  TimerExpiryAction,
  TimerMode,
} from '@/types/models';

type QuizSetRow = Record<string, unknown>;
interface WriteOptions {
  skipSync?: boolean;
}

const QUIZ_COLUMNS = `
  id, user_id, title, description, visibility, timer_mode, timer_seconds,
  timer_expiry_action, requeue_strategy, tags, question_count, attempt_count,
  cover_image_url, is_cloned, source_quiz_id, parent_quiz_id, sync_status, local_updated_at,
  created_at, updated_at
`;

function mapQuizSet(row: QuizSetRow): QuizSet {
  return {
    id: getString(row, 'id'),
    user_id: getString(row, 'user_id'),
    title: getString(row, 'title'),
    description: getNullableString(row, 'description'),
    visibility: getString(row, 'visibility') as QuizVisibility,
    timer_mode: getString(row, 'timer_mode') as TimerMode,
    timer_seconds: row.timer_seconds === null ? null : getNumber(row, 'timer_seconds'),
    timer_expiry_action: getString(row, 'timer_expiry_action') as TimerExpiryAction,
    requeue_strategy: getString(row, 'requeue_strategy') as RequeueStrategy,
    tags: decodeJsonArray(row.tags),
    question_count: getNumber(row, 'question_count'),
    attempt_count: getNumber(row, 'attempt_count'),
    cover_image_url: getNullableString(row, 'cover_image_url'),
    is_cloned: toBoolean(row.is_cloned),
    source_quiz_id: getNullableString(row, 'source_quiz_id'),
    parent_quiz_id: getNullableString(row, 'parent_quiz_id'),
    sync_status: getString(row, 'sync_status') as SyncStatus,
    local_updated_at: getString(row, 'local_updated_at'),
    created_at: getString(row, 'created_at'),
    updated_at: getString(row, 'updated_at'),
  };
}

export const quizRepository = {
  async listByUser(userId: string): Promise<QuizSet[]> {
    if (!isTauri()) {
      const db = readWebDb();
      return Object.values(db.quiz_sets)
        .filter((q) => q.user_id === userId)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }

    const rows = await queryRows<QuizSetRow>(
      `SELECT ${QUIZ_COLUMNS} FROM quiz_sets WHERE user_id = ? ORDER BY updated_at DESC`,
      [userId],
    );
    return rows.map(mapQuizSet);
  },

  async listChildren(parentQuizId: string): Promise<QuizSet[]> {
    if (!isTauri()) {
      const db = readWebDb();
      return Object.values(db.quiz_sets)
        .filter((q) => q.parent_quiz_id === parentQuizId)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    }

    const rows = await queryRows<QuizSetRow>(
      `SELECT ${QUIZ_COLUMNS} FROM quiz_sets WHERE parent_quiz_id = ? ORDER BY created_at ASC`,
      [parentQuizId],
    );
    return rows.map(mapQuizSet);
  },

  async findById(id: string): Promise<QuizSet | null> {
    if (!isTauri()) {
      return readWebDb().quiz_sets[id] ?? null;
    }

    const row = await queryFirst<QuizSetRow>(`SELECT ${QUIZ_COLUMNS} FROM quiz_sets WHERE id = ?`, [id]);
    return row ? mapQuizSet(row) : null;
  },

  async upsert(quizSet: QuizSet, options: WriteOptions = {}): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.quiz_sets[quizSet.id] = {
          ...quizSet,
          parent_quiz_id: quizSet.parent_quiz_id ?? null,
        };
      });
    } else {
      await execute(
        `INSERT INTO quiz_sets (${QUIZ_COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          description = excluded.description,
          visibility = excluded.visibility,
          timer_mode = excluded.timer_mode,
          timer_seconds = excluded.timer_seconds,
          timer_expiry_action = excluded.timer_expiry_action,
          requeue_strategy = excluded.requeue_strategy,
          tags = excluded.tags,
          question_count = excluded.question_count,
          attempt_count = excluded.attempt_count,
          cover_image_url = excluded.cover_image_url,
          is_cloned = excluded.is_cloned,
          source_quiz_id = excluded.source_quiz_id,
          parent_quiz_id = excluded.parent_quiz_id,
          sync_status = excluded.sync_status,
          local_updated_at = excluded.local_updated_at,
          updated_at = excluded.updated_at`,
        [
          quizSet.id,
          quizSet.user_id,
          quizSet.title,
          quizSet.description,
          quizSet.visibility,
          quizSet.timer_mode,
          quizSet.timer_seconds,
          quizSet.timer_expiry_action,
          quizSet.requeue_strategy,
          encodeJson(quizSet.tags),
          quizSet.question_count,
          quizSet.attempt_count,
          quizSet.cover_image_url,
          quizSet.is_cloned ? 1 : 0,
          quizSet.source_quiz_id,
          quizSet.parent_quiz_id ?? null,
          quizSet.sync_status,
          quizSet.local_updated_at,
          quizSet.created_at,
          quizSet.updated_at,
        ],
      );
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'quiz_sets',
        recordId: quizSet.id,
        operation: 'UPDATE',
        payload: toSyncPayload(quizSet),
      });
    }
  },

  async remove(id: string, options: WriteOptions = {}): Promise<void> {
    const childSets = await quizRepository.listChildren(id);
    for (const child of childSets) {
      await quizRepository.remove(child.id, options);
    }

    const questionIds = !isTauri()
      ? Object.values(readWebDb().questions)
          .filter((q) => q.quiz_set_id === id)
          .map((q) => q.id)
      : (await queryRows<{ id: string }>('SELECT id FROM questions WHERE quiz_set_id = ?', [id])).map(
          (row) => row.id,
        );

    await syncRepository.removeByQuizSetId(id, questionIds);

    if (!isTauri()) {
      updateWebDb((db) => {
        const questionIdsToDelete = Object.values(db.questions)
          .filter((q) => q.quiz_set_id === id)
          .map((q) => q.id);

        for (const qId of questionIdsToDelete) {
          delete db.questions[qId];
          for (const [optId, opt] of Object.entries(db.answer_options)) {
            if (opt.question_id === qId) delete db.answer_options[optId];
          }
          for (const [fibId, fib] of Object.entries(db.fill_in_blank_answers)) {
            if (fib.question_id === qId) delete db.fill_in_blank_answers[fibId];
          }
        }

        const attemptIdsToDelete = Object.values(db.quiz_attempts)
          .filter((a) => a.quiz_set_id === id)
          .map((a) => a.id);

        for (const aId of attemptIdsToDelete) {
          delete db.quiz_attempts[aId];
          for (const [ansId, ans] of Object.entries(db.attempt_answers)) {
            if (ans.attempt_id === aId) delete db.attempt_answers[ansId];
          }
        }

        for (const [cardId, card] of Object.entries(db.srs_cards)) {
          if (card.quiz_set_id === id) delete db.srs_cards[cardId];
        }

        delete db.quiz_sets[id];
      });
    } else {
      await execute('DELETE FROM attempt_answers WHERE attempt_id IN (SELECT id FROM quiz_attempts WHERE quiz_set_id = ?)', [id]);
      await execute('DELETE FROM quiz_attempts WHERE quiz_set_id = ?', [id]);
      await execute('DELETE FROM srs_cards WHERE quiz_set_id = ?', [id]);
      await execute('DELETE FROM quiz_sets WHERE id = ?', [id]);
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'quiz_sets',
        recordId: id,
        operation: 'DELETE',
        payload: { id },
      });
    }
  },
};
