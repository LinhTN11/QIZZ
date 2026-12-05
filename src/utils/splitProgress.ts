const STORAGE_KEY = 'qizz_chunk_progress_v1';

export interface CompletedChunkRecord {
  score: number;
  completedAt: string;
}

type ProgressStoreMap = Record<string, Record<number, CompletedChunkRecord>>;

function makeProgressKey(quizSetId: string, chunkSize: number): string {
  return `${quizSetId}::${chunkSize}`;
}

function readStore(): ProgressStoreMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    return parsed as ProgressStoreMap;
  } catch {
    return {};
  }
}

export function getCompletedChunks(
  quizSetId: string,
  chunkSize: number,
): Record<number, CompletedChunkRecord> {
  if (!quizSetId || chunkSize <= 0) return {};
  const store = readStore();
  return store[makeProgressKey(quizSetId, chunkSize)] ?? {};
}

export function markChunkCompleted(
  quizSetId: string,
  chunkSize: number,
  chunkIndex: number,
  score: number,
): void {
  if (!quizSetId || chunkSize <= 0 || chunkIndex < 0) return;
  try {
    const store = readStore();
    const key = makeProgressKey(quizSetId, chunkSize);
    const existing = store[key] ?? {};
    store[key] = {
      ...existing,
      [chunkIndex]: {
        score,
        completedAt: new Date().toISOString(),
      },
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or restricted context errors
  }
}
