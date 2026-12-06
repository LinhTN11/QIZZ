import { v4 as uuidv4 } from 'uuid';
import { syncRepository } from '@/data/repositories/syncRepository';
import { SyncQueueItem } from '@/types/models';

export type SyncTableName =
  | 'quiz_sets'
  | 'questions'
  | 'answer_options'
  | 'fill_in_blank_answers'
  | 'srs_cards'
  | 'srs_review_logs'
  | 'quiz_attempts'
  | 'attempt_answers'
  | 'quiz_attempt_increments';

interface QueueOperationInput {
  tableName: SyncTableName;
  recordId: string;
  operation: SyncQueueItem['operation'];
  payload: Record<string, unknown>;
}

export function toSyncPayload<T extends object>(value: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value));
}

export async function queueSyncOperation(input: QueueOperationInput): Promise<void> {
  await syncRepository.enqueue({
    id: uuidv4(),
    table_name: input.tableName,
    record_id: input.recordId,
    operation: input.operation,
    payload: input.payload,
    created_at: new Date().toISOString(),
    retry_count: 0,
    last_error: null,
  });

  window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
}
