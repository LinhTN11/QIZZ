# Spec 06 — Offline/Online Sync Engine

> **Target files:**  
> - `src/engines/syncEngine.ts` — Sync logic  
> - `src/data/repositories/syncRepository.ts` — Queue persistence  
> - `src/stores/syncStore.ts` — Sync status state  
> - `src/hooks/useOnlineStatus.ts` — Network detection

## Architecture: Hybrid Offline/Online

| Data Type | Storage | Offline? |
|-----------|---------|----------|
| Quiz Sets (owned) | SQLite + Supabase | ✅ Yes |
| Questions & Answers | SQLite + Supabase | ✅ Yes |
| SRS Cards | SQLite + Supabase | ✅ Yes |
| Quiz Attempts | SQLite + Supabase | ✅ Yes |
| Public Feed | Supabase only | ❌ Online only |
| Global Search | Supabase only | ❌ Online only |
| Share Codes | Supabase only | ❌ Online only |
| Auth / Login | Supabase only | ❌ Online only |

## Sync Strategy: Queue-Based with Field-Level Merge

### How It Works

1. **Every local write** (create, update, delete) is recorded in `sync_queue` table
2. **When online**, the sync engine processes the queue FIFO:
   - INSERT → upsert to Supabase
   - UPDATE → fetch server version, compare timestamps, merge field-by-field
   - DELETE → soft-delete on server
3. **After processing**, remove item from queue
4. **On app launch**, pull all changes from server since `last_sync_at`

### Sync Engine Interface

```typescript
interface SyncEngine {
  processQueue(): Promise<SyncResult>;
  pullRemoteChanges(): Promise<void>;
  enqueueOperation(op: SyncOperation): Promise<void>;
  getSyncStatus(): Promise<{ pendingCount: number; lastSyncAt: string | null }>;
}

interface SyncResult {
  processed: number;
  succeeded: number;
  failed: number;
  conflicts: ConflictRecord[];
}

interface ConflictRecord {
  table: string;
  recordId: string;
  localValue: Record<string, unknown>;
  serverValue: Record<string, unknown>;
  resolution: 'local_wins' | 'server_wins' | 'merged';
}
```

## Field-Level Merge Algorithm

```typescript
function fieldLevelMerge<T extends Record<string, unknown>>(
  base: T,      // last known synced version
  local: T,     // current local version
  server: T     // current server version
): { merged: T; conflicts: string[] }
```

### Rules:
1. If **only local** changed a field → use local value
2. If **only server** changed a field → use server value
3. If **both changed** same field → **local wins** (user intent preserved)
4. `updated_at` always takes the latest value
5. `sync_status` and `local_updated_at` are local-only, never merged

### Base Version Tracking
- Store a `_base_snapshot` JSON column in local SQLite for each synced record
- Updated after each successful sync
- Used as the "base" for three-way merge

## Sync Triggers

| Trigger | Action |
|---------|--------|
| App launch | `pullRemoteChanges()` then `processQueue()` |
| Network reconnect | `processQueue()` |
| After any local write | `enqueueOperation()` → if online, `processQueue()` |
| Manual "Sync Now" button | `pullRemoteChanges()` then `processQueue()` |
| Every 5 minutes (if online) | `processQueue()` for any remaining items |

## Error Handling

- Failed sync items stay in queue with `retry_count` incremented
- Max retries: 5. After 5 failures, item is marked with `last_error` and skipped
- User sees sync status indicator in sidebar (✅ synced / 🔄 syncing / ⚠️ error)
- Clicking error status shows details and "Retry" button

## Sync Store

```typescript
interface SyncState {
  status: 'idle' | 'syncing' | 'error';
  pendingCount: number;
  lastSyncAt: string | null;
  lastError: string | null;

  // Actions
  triggerSync(): Promise<void>;
  retryFailed(): Promise<void>;
}
```

## Online Status Hook

```typescript
// src/hooks/useOnlineStatus.ts
function useOnlineStatus(): {
  isOnline: boolean;
  wasOffline: boolean;  // true if was offline and just came back
}
```

Use `navigator.onLine` + `online`/`offline` events. When transitioning from offline → online, automatically trigger sync.
