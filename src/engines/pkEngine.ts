import { AnswerOption, FillInBlankAnswer, Question, QuestionType } from '@/types/models';
import { PKPlayer, PKQuestion, PKSetupConfig } from '@/types/pk';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface BuildPKQuestionResult {
  pkQuestions: PKQuestion[];
  subsetLabel: string;
  excludedOpenEndedCount: number;
}

export function buildPKQuestionSet(
  questions: Question[],
  options: AnswerOption[],
  fibs: FillInBlankAnswer[],
  config: Pick<
    PKSetupConfig,
    | 'rangeMode'
    | 'chunkSize'
    | 'chunkIndex'
    | 'customStart'
    | 'customEnd'
    | 'questionLimit'
    | 'mergeQuizIds'
    | 'shuffleQuestions'
    | 'shuffleAnswers'
  >,
): BuildPKQuestionResult {
  const sorted = [...questions].sort((a, b) => a.order_index - b.order_index);
  const autoGradable = sorted.filter((q) => q.type !== QuestionType.OPEN_ENDED);
  const excludedOpenEndedCount = sorted.length - autoGradable.length;

  let ranged = autoGradable;
  let rangeLabel = `Tất cả (${autoGradable.length} câu)`;

  if (autoGradable.length > 0) {
    if (config.rangeMode === 'chunk') {
      const safeSize = Math.max(1, config.chunkSize);
      const safeIndex = Math.max(0, config.chunkIndex);
      const startIdx = Math.min(safeIndex * safeSize, Math.max(0, autoGradable.length - 1));
      const endIdx = Math.min(startIdx + safeSize, autoGradable.length);
      ranged = autoGradable.slice(startIdx, endIdx);
      rangeLabel = `Phần ${safeIndex + 1} (Câu ${startIdx + 1}–${endIdx})`;
    } else if (config.rangeMode === 'custom') {
      const rawStart = Math.max(1, Math.min(config.customStart, autoGradable.length));
      const rawEnd = Math.max(rawStart, Math.min(config.customEnd, autoGradable.length));
      ranged = autoGradable.slice(rawStart - 1, rawEnd);
      rangeLabel = `Câu ${rawStart}–${rawEnd}`;
    }
  }

  let selected = [...ranged];
  if (config.shuffleQuestions) {
    selected = shuffleArray(selected);
  }

  if (
    typeof config.questionLimit === 'number' &&
    config.questionLimit > 0 &&
    config.questionLimit < selected.length
  ) {
    if (config.shuffleQuestions) {
      selected = selected.slice(0, config.questionLimit);
    } else {
      const picked = shuffleArray(selected).slice(0, config.questionLimit);
      const orderMap = new Map(ranged.map((q, idx) => [q.id, idx]));
      selected = picked.sort((a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0));
    }
    rangeLabel =
      config.rangeMode === 'all'
        ? `Ngẫu nhiên ${selected.length}/${autoGradable.length} câu`
        : `${rangeLabel} • ${selected.length} câu`;
  }

  if (config.mergeQuizIds.length > 0) {
    rangeLabel = `${rangeLabel} (+${config.mergeQuizIds.length} bộ gộp)`;
  }

  const pkQuestions: PKQuestion[] = selected.map((q, idx) => {
    const qOpts = options
      .filter((o) => o.question_id === q.id)
      .sort((a, b) => a.order_index - b.order_index);
    const finalOpts = config.shuffleAnswers ? shuffleArray(qOpts) : qOpts;
    const fib = fibs.find((f) => f.question_id === q.id) ?? null;

    return {
      id: q.id,
      quiz_set_id: q.quiz_set_id,
      type: q.type,
      order_index: idx,
      question_text: q.question_text,
      explanation: q.explanation,
      image_url: q.image_url,
      options: finalOpts,
      fill_in_blank: fib,
    };
  });

  return {
    pkQuestions,
    subsetLabel: rangeLabel,
    excludedOpenEndedCount,
  };
}

export function calculatePKPoints(
  isCorrect: boolean,
  timeMs: number,
  timeLimitSec: number,
  currentStreak: number,
): { points: number; nextStreak: number } {
  if (!isCorrect) {
    return { points: 0, nextStreak: 0 };
  }

  const limitMs = Math.max(1000, timeLimitSec * 1000);
  const clampedRatio = Math.max(0, Math.min(1, 1 - timeMs / limitMs));
  const speedBonus = Math.round(500 * clampedRatio);
  const streakBonus = Math.min(Math.max(0, currentStreak) * 100, 500);
  const points = 1000 + speedBonus + streakBonus;

  return {
    points,
    nextStreak: Math.max(0, currentStreak) + 1,
  };
}

export function rankPKPlayers(players: PKPlayer[]): PKPlayer[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correct_count !== a.correct_count) return b.correct_count - a.correct_count;
    return a.total_time_ms - b.total_time_ms;
  });
}

export function getPKChunkRanges(
  totalCount: number,
  chunkSize: number,
): { index: number; start: number; end: number; label: string }[] {
  if (totalCount <= 0 || chunkSize <= 0) return [];
  const count = Math.ceil(totalCount / chunkSize);
  const ranges: { index: number; start: number; end: number; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const start = i * chunkSize + 1;
    const end = Math.min((i + 1) * chunkSize, totalCount);
    ranges.push({
      index: i,
      start,
      end,
      label: `Phần ${i + 1} (${start}–${end})`,
    });
  }
  return ranges;
}
