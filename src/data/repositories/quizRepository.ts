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
  cover_image_url, is_cloned, source_quiz_id, sync_status, local_updated_at,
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
    sync_status: getString(row, 'sync_status') as SyncStatus,
    local_updated_at: getString(row, 'local_updated_at'),
    created_at: getString(row, 'created_at'),
    updated_at: getString(row, 'updated_at'),
  };
}

export const quizRepository = {
  async listByUser(userId: string): Promise<QuizSet[]> {
    const rows = await queryRows<QuizSetRow>(
      `SELECT ${QUIZ_COLUMNS} FROM quiz_sets WHERE user_id = ? ORDER BY updated_at DESC`,
      [userId],
    );
    return rows.map(mapQuizSet);
  },

  async findById(id: string): Promise<QuizSet | null> {
    const row = await queryFirst<QuizSetRow>(`SELECT ${QUIZ_COLUMNS} FROM quiz_sets WHERE id = ?`, [id]);
    return row ? mapQuizSet(row) : null;
  },

  async upsert(quizSet: QuizSet, options: WriteOptions = {}): Promise<void> {
    await execute(
      `INSERT INTO quiz_sets (${QUIZ_COLUMNS})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        quizSet.sync_status,
        quizSet.local_updated_at,
        quizSet.created_at,
        quizSet.updated_at,
      ],
    );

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
    // 1. Delete associated attempts, answers, and SRS cards locally to keep SQLite clean
    await execute('DELETE FROM attempt_answers WHERE attempt_id IN (SELECT id FROM quiz_attempts WHERE quiz_set_id = ?)', [id]);
    await execute('DELETE FROM quiz_attempts WHERE quiz_set_id = ?', [id]);
    await execute('DELETE FROM srs_cards WHERE quiz_set_id = ?', [id]);

    // 2. Delete the quiz set itself
    await execute('DELETE FROM quiz_sets WHERE id = ?', [id]);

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
