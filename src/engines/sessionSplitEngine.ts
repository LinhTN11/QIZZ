import { Question } from '@/types/models';

export type SplitMode = 'all' | 'sequential_chunk' | 'sequential_range' | 'random_subset';

export interface QuestionChunk {
  index: number;
  partNumber: number;
  start: number;
  end: number;
  count: number;
  label: string;
  rangeText: string;
}

export interface SessionSplitConfig {
  mode: SplitMode;
  chunkSize?: number;
  chunkIndex?: number;
  rangeStart?: number;
  rangeEnd?: number;
  randomCount?: number;
}

export interface SplitQuestionOptions {
  splitConfig?: SessionSplitConfig;
  shuffleQuestions?: boolean;
  questionLimit?: number | null;
}

export interface SplitQuestionResult {
  questions: Question[];
  label: string;
  mode: SplitMode;
  startIndex1Based: number | null;
  endIndex1Based: number | null;
  totalSourceCount: number;
  nextChunkConfig: SessionSplitConfig | null;
  nextChunkLabel: string | null;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Keeps questions grouped by their source deck appearance order and sorted
 * ascending by order_index within each deck so merged/sub-deck sessions never
 * interleave questions with identical order_index values.
 */
export function normalizeQuestionOrder(questions: Question[]): Question[] {
  const deckRankMap = new Map<string, number>();
  for (const q of questions) {
    if (!deckRankMap.has(q.quiz_set_id)) {
      deckRankMap.set(q.quiz_set_id, deckRankMap.size);
    }
  }

  return [...questions].sort((a, b) => {
    const rankDiff = (deckRankMap.get(a.quiz_set_id) ?? 0) - (deckRankMap.get(b.quiz_set_id) ?? 0);
    if (rankDiff !== 0) return rankDiff;
    return a.order_index - b.order_index;
  });
}

export function getSequentialChunks(totalCount: number, chunkSize: number): QuestionChunk[] {
  if (totalCount <= 0 || chunkSize <= 0) return [];

  const safeSize = Math.max(1, Math.floor(chunkSize));
  const count = Math.ceil(totalCount / safeSize);
  const chunks: QuestionChunk[] = [];

  for (let i = 0; i < count; i++) {
    const start = i * safeSize + 1;
    const end = Math.min((i + 1) * safeSize, totalCount);
    const partNumber = i + 1;
    chunks.push({
      index: i,
      partNumber,
      start,
      end,
      count: end - start + 1,
      label: `Phần ${partNumber}`,
      rangeText: `${start}–${end}`,
    });
  }

  return chunks;
}

function resolveEffectiveSplitConfig(
  totalCount: number,
  options: SplitQuestionOptions,
): SessionSplitConfig {
  if (options.splitConfig) {
    return options.splitConfig;
  }

  const limit = options.questionLimit;
  if (typeof limit === 'number' && limit > 0 && limit < totalCount) {
    return {
      mode: 'random_subset',
      randomCount: limit,
    };
  }

  return { mode: 'all' };
}

export function applySessionSplit(
  questions: Question[],
  options: SplitQuestionOptions = {},
): SplitQuestionResult {
  const normalized = normalizeQuestionOrder(questions);
  const total = normalized.length;

  if (total === 0) {
    return {
      questions: [],
      label: '0 câu',
      mode: options.splitConfig?.mode ?? 'all',
      startIndex1Based: null,
      endIndex1Based: null,
      totalSourceCount: 0,
      nextChunkConfig: null,
      nextChunkLabel: null,
    };
  }

  const effective = resolveEffectiveSplitConfig(total, options);
  const shouldShuffle = Boolean(options.shuffleQuestions);

  if (effective.mode === 'sequential_chunk') {
    const safeSize = Math.max(1, Math.floor(effective.chunkSize ?? 20));
    const chunks = getSequentialChunks(total, safeSize);
    const safeIdx = Math.max(0, Math.min(Math.floor(effective.chunkIndex ?? 0), chunks.length - 1));
    const chunk = chunks[safeIdx];
    const sliced = normalized.slice(chunk.start - 1, chunk.end);
    const selected = shouldShuffle ? shuffleArray(sliced) : sliced;

    const nextChunk = safeIdx + 1 < chunks.length ? chunks[safeIdx + 1] : null;
    return {
      questions: selected,
      label: `${chunk.label} (${chunk.rangeText})`,
      mode: 'sequential_chunk',
      startIndex1Based: chunk.start,
      endIndex1Based: chunk.end,
      totalSourceCount: total,
      nextChunkConfig: nextChunk
        ? { mode: 'sequential_chunk', chunkSize: safeSize, chunkIndex: nextChunk.index }
        : null,
      nextChunkLabel: nextChunk ? `${nextChunk.label} (${nextChunk.rangeText})` : null,
    };
  }

  if (effective.mode === 'sequential_range') {
    const start = Math.max(1, Math.min(Math.floor(effective.rangeStart ?? 1), total));
    const end = Math.max(start, Math.min(Math.floor(effective.rangeEnd ?? total), total));
    const sliced = normalized.slice(start - 1, end);
    const selected = shouldShuffle ? shuffleArray(sliced) : sliced;

    const hasNext = end < total;
    const nextStart = end + 1;
    const nextEnd = Math.min(total, end + sliced.length);

    return {
      questions: selected,
      label: `Câu ${start}–${end} (${sliced.length} câu)`,
      mode: 'sequential_range',
      startIndex1Based: start,
      endIndex1Based: end,
      totalSourceCount: total,
      nextChunkConfig: hasNext
        ? { mode: 'sequential_range', rangeStart: nextStart, rangeEnd: nextEnd }
        : null,
      nextChunkLabel: hasNext ? `Câu ${nextStart}–${nextEnd}` : null,
    };
  }

  if (effective.mode === 'random_subset') {
    const count = Math.max(1, Math.min(Math.floor(effective.randomCount ?? total), total));
    let picked = shuffleArray(normalized).slice(0, count);

    if (!shouldShuffle) {
      const orderMap = new Map(normalized.map((q, idx) => [q.id, idx]));
      picked = picked.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
    }

    return {
      questions: picked,
      label: `Ngẫu nhiên ${picked.length}/${total} câu`,
      mode: 'random_subset',
      startIndex1Based: null,
      endIndex1Based: null,
      totalSourceCount: total,
      nextChunkConfig: null,
      nextChunkLabel: null,
    };
  }

  const selected = shouldShuffle ? shuffleArray(normalized) : normalized;
  return {
    questions: selected,
    label: `Tất cả (${total} câu)`,
    mode: 'all',
    startIndex1Based: 1,
    endIndex1Based: total,
    totalSourceCount: total,
    nextChunkConfig: null,
    nextChunkLabel: null,
  };
}
