import { encodeJson, execute, getNullableString, getNumber, getString, queryRows } from '@/data/localDb';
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
  async listPending(): Promise<SyncQueueItem[]> {
    const rows = await queryRows<SyncQueueRow>(
      `SELECT * FROM sync_queue
       WHERE retry_count < 5
       ORDER BY created_at ASC`,
    );
    return rows.map(mapSyncQueueItem);
  },

  async listFailed(): Promise<SyncQueueItem[]> {
    const rows = await queryRows<SyncQueueRow>(
      `SELECT * FROM sync_queue
       WHERE retry_count >= 5
       ORDER BY created_at ASC`,
    );
    return rows.map(mapSyncQueueItem);
  },

  async getPendingCount(): Promise<number> {
    const rows = await queryRows<{ count: number }>(
      'SELECT COUNT(*) as count FROM sync_queue WHERE retry_count < 5',
    );
    return rows.at(0)?.count ?? 0;
  },

  async getFailedCount(): Promise<number> {
    const rows = await queryRows<{ count: number }>(
      'SELECT COUNT(*) as count FROM sync_queue WHERE retry_count >= 5',
    );
    return rows.at(0)?.count ?? 0;
  },

  async resetFailed(): Promise<void> {
    await execute(
      'UPDATE sync_queue SET retry_count = 0, last_error = null WHERE retry_count >= 5'
    );
  },

  async enqueue(item: SyncQueueItem): Promise<void> {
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
    await execute('DELETE FROM sync_queue WHERE id = ?', [id]);
  },

  async markFailed(id: string, message: string): Promise<void> {
    await execute(
      `UPDATE sync_queue
       SET retry_count = retry_count + 1,
           last_error = ?
       WHERE id = ?`,
      [message, id],
    );
  },

  async getMetadata(key: string): Promise<string | null> {
    const rows = await queryRows<{ value: string }>('SELECT value FROM sync_metadata WHERE key = ?', [key]);
    return rows.at(0)?.value ?? null;
  },

  async setMetadata(key: string, value: string): Promise<void> {
    await execute(
      `INSERT INTO sync_metadata (key, value)
       VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, value],
    );
  },
};
