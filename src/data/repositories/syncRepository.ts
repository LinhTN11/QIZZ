import { isTauri } from '@tauri-apps/api/core';
import { encodeJson, execute, getNullableString, getNumber, getString, queryRows } from '@/data/localDb';
import { readWebDb, updateWebDb } from '@/data/webLocalStore';
import { SyncQueueItem } from '@/types/models';

type SyncQueueRow = Record<string, unknown>;

function decodePayload(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string') {
    return {};
  }

  const parsed: unknown = JSON.parse(value);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
}

function mapSyncQueueItem(row: SyncQueueRow): SyncQueueItem {
  return {
    id: getString(row, 'id'),
    table_name: getString(row, 'table_name'),
    record_id: getString(row, 'record_id'),
    operation: getString(row, 'operation') as SyncQueueItem['operation'],
    payload: decodePayload(row.payload),
    created_at: getString(row, 'created_at'),
    retry_count: getNumber(row, 'retry_count'),
    last_error: getNullableString(row, 'last_error'),
  };
}

export const syncRepository = {
  async listAll(): Promise<SyncQueueItem[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().sync_queue).sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      );
    }

    const rows = await queryRows<SyncQueueRow>(
      `SELECT * FROM sync_queue
       ORDER BY created_at ASC`,
    );
    return rows.map(mapSyncQueueItem);
  },

  async listPending(): Promise<SyncQueueItem[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().sync_queue)
        .filter((item) => item.retry_count < 5)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    }

    const rows = await queryRows<SyncQueueRow>(
      `SELECT * FROM sync_queue
       WHERE retry_count < 5
       ORDER BY created_at ASC`,
    );
    return rows.map(mapSyncQueueItem);
  },

  async listFailed(): Promise<SyncQueueItem[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().sync_queue)
        .filter((item) => item.retry_count >= 5)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
    }

    const rows = await queryRows<SyncQueueRow>(
      `SELECT * FROM sync_queue
       WHERE retry_count >= 5
       ORDER BY created_at ASC`,
    );
    return rows.map(mapSyncQueueItem);
  },

  async getPendingCount(): Promise<number> {
    if (!isTauri()) {
      return Object.values(readWebDb().sync_queue).filter((i) => i.retry_count < 5).length;
    }

    const rows = await queryRows<{ count: number }>(
      'SELECT COUNT(*) as count FROM sync_queue WHERE retry_count < 5',
    );
    return rows.at(0)?.count ?? 0;
  },

  async getFailedCount(): Promise<number> {
    if (!isTauri()) {
      return Object.values(readWebDb().sync_queue).filter((i) => i.retry_count >= 5).length;
    }

    const rows = await queryRows<{ count: number }>(
      'SELECT COUNT(*) as count FROM sync_queue WHERE retry_count >= 5',
    );
    return rows.at(0)?.count ?? 0;
  },

  async resetFailed(): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        for (const item of Object.values(db.sync_queue)) {
          if (item.retry_count >= 5) {
            item.retry_count = 0;
            item.last_error = null;
          }
        }
      });
      return;
    }

    await execute(
      'UPDATE sync_queue SET retry_count = 0, last_error = null WHERE retry_count >= 5'
    );
  },

  async enqueue(item: SyncQueueItem): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.sync_queue[item.id] = item;
      });
      return;
    }

    await execute(
      `INSERT INTO sync_queue
       (id, table_name, record_id, operation, payload, created_at, retry_count, last_error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.id,
        item.table_name,
        item.record_id,
        item.operation,
        encodeJson(item.payload),
        item.created_at,
        item.retry_count,
        item.last_error,
      ],
    );
  },

  async remove(id: string): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        delete db.sync_queue[id];
      });
      return;
    }

    await execute('DELETE FROM sync_queue WHERE id = ?', [id]);
  },

  async removeByIds(ids: string[]): Promise<void> {
    if (ids.length === 0) return;

    if (!isTauri()) {
      updateWebDb((db) => {
        for (const id of ids) {
          delete db.sync_queue[id];
        }
      });
      return;
    }

    const chunkSize = 200;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(', ');
      await execute(`DELETE FROM sync_queue WHERE id IN (${placeholders})`, chunk);
    }
  },

  async removeByQuizSetId(quizSetId: string, questionIds?: Iterable<string>): Promise<void> {
    const questionIdSet = questionIds ? new Set(questionIds) : null;
    const allItems = await syncRepository.listAll();
    const matchingIds: string[] = [];

    for (const item of allItems) {
      if (item.table_name === 'quiz_sets' && item.record_id === quizSetId) {
        matchingIds.push(item.id);
        continue;
      }

      if (
        item.table_name === 'quiz_attempt_increments' &&
        item.payload.quiz_set_id === quizSetId
      ) {
        matchingIds.push(item.id);
        continue;
      }

      if (
        item.table_name === 'questions' ||
        item.table_name === 'answer_options' ||
        item.table_name === 'fill_in_blank_answers'
      ) {
        const matchesQuiz = item.payload.quiz_set_id === quizSetId;
        const matchesQuestion =
          questionIdSet !== null &&
          typeof item.payload.question_id === 'string' &&
          questionIdSet.has(item.payload.question_id);
        if (matchesQuiz || matchesQuestion) {
          matchingIds.push(item.id);
        }
      }
    }

    await syncRepository.removeByIds(matchingIds);
  },

  async markFailed(id: string, message: string): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        const existing = db.sync_queue[id];
        if (existing) {
          existing.retry_count += 1;
          existing.last_error = message;
        }
      });
      return;
    }

    await execute(
      `UPDATE sync_queue
       SET retry_count = retry_count + 1,
           last_error = ?
       WHERE id = ?`,
      [message, id],
    );
  },

  async getMetadata(key: string): Promise<string | null> {
    if (!isTauri()) {
      return readWebDb().sync_metadata[key] ?? null;
    }

    const rows = await queryRows<{ value: string }>('SELECT value FROM sync_metadata WHERE key = ?', [key]);
    return rows.at(0)?.value ?? null;
  },

  async setMetadata(key: string, value: string): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.sync_metadata[key] = value;
      });
      return;
    }

    await execute(
      `INSERT INTO sync_metadata (key, value)
       VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  },
};
