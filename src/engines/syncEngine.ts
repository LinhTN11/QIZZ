import { PostgrestError } from '@supabase/supabase-js';
import { assertSupabaseConfigured, supabase } from '@/data/supabaseClient';
import { syncRepository } from '@/data/repositories/syncRepository';
import { queueSyncOperation, SyncTableName } from '@/data/syncQueue';
import { SyncQueueItem } from '@/types/models';

const LOCAL_ONLY_FIELDS = new Set(['sync_status', 'local_updated_at']);
const LAST_SYNC_KEY = 'last_sync_at';

export interface ConflictRecord {
  table: string;
  recordId: string;
  localValue: Record<string, unknown>;
  serverValue: Record<string, unknown>;
  resolution: 'local_wins' | 'server_wins' | 'merged';
}

export interface SyncResult {
  processed: number;
  succeeded: number;
  failed: number;
  conflicts: ConflictRecord[];
}

interface SyncOperation {
  tableName: SyncTableName;
  recordId: string;
  operation: SyncQueueItem['operation'];
  payload: Record<string, unknown>;
}

function sanitizeRemotePayload(payload: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(payload).filter((entry) => {
      const [key, value] = entry;
      return !LOCAL_ONLY_FIELDS.has(key) && value !== undefined;
    }),
  );
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  const postgrestError = error as Partial<PostgrestError>;
  return postgrestError.message ?? 'Sync failed.';
}

export function fieldLevelMerge<T extends Record<string, unknown>>(
  base: T,
  local: T,
  server: T,
): { merged: T; conflicts: string[] } {
  const merged = { ...server } as T;
  const conflicts: string[] = [];
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(server)]);

  for (const key of keys) {
    if (LOCAL_ONLY_FIELDS.has(key)) {
      continue;
    }

    const baseValue = base[key];
    const localValue = local[key];
    const serverValue = server[key];
    const localChanged = JSON.stringify(baseValue) !== JSON.stringify(localValue);
    const serverChanged = JSON.stringify(baseValue) !== JSON.stringify(serverValue);

    if (key === 'updated_at') {
      merged[key as keyof T] = String(localValue) > String(serverValue) ? localValue as T[keyof T] : serverValue as T[keyof T];
    } else if (localChanged && serverChanged) {
      merged[key as keyof T] = localValue as T[keyof T];
      conflicts.push(key);
    } else if (localChanged) {
      merged[key as keyof T] = localValue as T[keyof T];
    }
  }

  return { merged, conflicts };
}

interface SyncBatch {
  table_name: SyncTableName;
  operation: SyncQueueItem['operation'];
  items: SyncQueueItem[];
}

export const syncEngine = {
  async enqueueOperation(operation: SyncOperation): Promise<void> {
    await queueSyncOperation(operation);
  },

  async processQueue(): Promise<SyncResult> {
    assertSupabaseConfigured();

    const items = await syncRepository.listPending();
    const result: SyncResult = { processed: 0, succeeded: 0, failed: 0, conflicts: [] };

    if (items.length === 0) {
      return result;
    }

    // Group contiguous queue items by table_name and operation
    const batches: SyncBatch[] = [];
    for (const item of items) {
      const lastBatch = batches[batches.length - 1];
      if (
        lastBatch &&
        lastBatch.table_name === item.table_name &&
        lastBatch.operation === item.operation
      ) {
        lastBatch.items.push(item);
      } else {
        batches.push({
          table_name: item.table_name as SyncTableName,
          operation: item.operation,
          items: [item],
        });
      }
    }

    for (const batch of batches) {
      result.processed += batch.items.length;

      try {
        // Attempt batch operation
        if (batch.operation === 'DELETE') {
          const ids = batch.items.map((i) => i.record_id);
          const { error } = await supabase
            .from(batch.table_name)
            .delete()
            .in('id', ids);
          if (error) throw error;
        } else {
          const payloads = batch.items.map((i) => sanitizeRemotePayload(i.payload));
          const { error } = await supabase
            .from(batch.table_name)
            .upsert(payloads);
          if (error) throw error;
        }

        // Batch succeeded: remove all items in the batch
        for (const item of batch.items) {
          await syncRepository.remove(item.id);
          result.succeeded += 1;
        }
      } catch (batchError) {
        // Fallback: process sequentially to isolate any bad items
        for (const item of batch.items) {
          try {
            if (item.operation === 'DELETE') {
              const { error } = await supabase
                .from(item.table_name)
                .delete()
                .eq('id', item.record_id);
              if (error) throw error;
            } else {
              const payload = sanitizeRemotePayload(item.payload);
              const { error } = await supabase
                .from(item.table_name)
                .upsert(payload);
              if (error) throw error;
            }

            await syncRepository.remove(item.id);
            result.succeeded += 1;
          } catch (itemError) {
            result.failed += 1;
            await syncRepository.markFailed(item.id, getErrorMessage(itemError));
          }
        }
      }
    }

    await syncRepository.setMetadata(LAST_SYNC_KEY, new Date().toISOString());
    return result;
  },

  async pullRemoteChanges(): Promise<void> {
    assertSupabaseConfigured();
    await syncRepository.setMetadata(LAST_SYNC_KEY, new Date().toISOString());
  },

  async getSyncStatus(): Promise<{ pendingCount: number; failedCount: number; lastSyncAt: string | null }> {
    const [pendingCount, failedCount, lastSyncAt] = await Promise.all([
      syncRepository.getPendingCount(),
      syncRepository.getFailedCount(),
      syncRepository.getMetadata(LAST_SYNC_KEY),
    ]);
    return { pendingCount, failedCount, lastSyncAt };
  },
};
