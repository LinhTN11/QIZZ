import {
  applySessionSplit,
  getSequentialChunks,
  normalizeQuestionOrder,
} from '../../src/engines/sessionSplitEngine';
import { Question, QuestionType } from '../../src/types/models';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

const makeQuestions = (count: number, quizSetId = 'quiz-1'): Question[] => {
  const list: Question[] = [];
  for (let i = 0; i < count; i++) {
    list.push({
      id: `${quizSetId}-q-${i + 1}`,
      quiz_set_id: quizSetId,
      type: QuestionType.SINGLE_CHOICE,
      order_index: i,
      question_text: `Question ${i + 1}`,
      explanation: null,
      image_url: null,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    });
  }
  return list;
};

function runTests() {
  console.log('Running sessionSplitEngine unit tests...');

  const questions100 = makeQuestions(100, 'deck');

  // 1. Sequential chunking 100 by 20 preserves exact order
  const part1 = applySessionSplit(questions100, {
    splitConfig: { mode: 'sequential_chunk', chunkSize: 20, chunkIndex: 0 },
    shuffleQuestions: false,
  });
  assert(part1.questions.length === 20, 'Part 1 has 20 questions');
  assert(part1.questions[0].id === 'deck-q-1' && part1.questions[19].id === 'deck-q-20', 'Part 1 covers 1..20 in exact order');
  assert(part1.label === 'Phần 1 (1–20)', 'Part 1 label is Phần 1 (1–20)');
  assert(part1.nextChunkConfig?.chunkIndex === 1, 'Part 1 exposes nextChunkConfig for index 1');
  assert(part1.nextChunkLabel === 'Phần 2 (21–40)', 'Part 1 exposes nextChunkLabel Phần 2 (21–40)');

  const part2 = applySessionSplit(questions100, {
    splitConfig: { mode: 'sequential_chunk', chunkSize: 20, chunkIndex: 1 },
    shuffleQuestions: false,
  });
  assert(part2.questions[0].id === 'deck-q-21' && part2.questions[19].id === 'deck-q-40', 'Part 2 covers 21..40 in exact order');

  const part5 = applySessionSplit(questions100, {
    splitConfig: { mode: 'sequential_chunk', chunkSize: 20, chunkIndex: 4 },
    shuffleQuestions: false,
  });
  assert(part5.questions[0].id === 'deck-q-81' && part5.questions[19].id === 'deck-q-100', 'Part 5 covers 81..100');
  assert(part5.nextChunkConfig === null && part5.nextChunkLabel === null, 'Final chunk has no nextChunkConfig');

  // 2. Non-divisible deck chunk ranges
  const chunks45 = getSequentialChunks(45, 20);
  assert(chunks45.length === 3, '45 questions split by 20 produces 3 chunks');
  assert(chunks45[2].start === 41 && chunks45[2].end === 45 && chunks45[2].count === 5, 'Final chunk covers 41..45 with count 5');

  // 3. Sequential custom range with clamping & continuation
  const rangeRes = applySessionSplit(questions100, {
    splitConfig: { mode: 'sequential_range', rangeStart: 15, rangeEnd: 30 },
    shuffleQuestions: false,
  });
  assert(rangeRes.questions.length === 16, 'Range 15..30 has 16 questions');
  assert(rangeRes.questions[0].id === 'deck-q-15' && rangeRes.questions[15].id === 'deck-q-30', 'Range preserves exact boundaries 15..30');
  assert(rangeRes.nextChunkConfig?.rangeStart === 31 && rangeRes.nextChunkConfig?.rangeEnd === 46, 'Range continuation suggests 31..46');

  const clampedRange = applySessionSplit(questions100, {
    splitConfig: { mode: 'sequential_range', rangeStart: -5, rangeEnd: 999 },
    shuffleQuestions: false,
  });
  assert(clampedRange.questions.length === 100 && clampedRange.startIndex1Based === 1 && clampedRange.endIndex1Based === 100, 'Out-of-bounds range clamps cleanly to 1..100');

  // 4. Random subset preserving order vs shuffled
  const randomOrdered = applySessionSplit(questions100, {
    splitConfig: { mode: 'random_subset', randomCount: 15 },
    shuffleQuestions: false,
  });
  assert(randomOrdered.questions.length === 15, 'Random subset returns 15 questions');
  const uniqueIds = new Set(randomOrdered.questions.map((q) => q.id));
  assert(uniqueIds.size === 15, 'Random subset items are unique');
  const isAscending = randomOrdered.questions.every((q, i, arr) => i === 0 || arr[i - 1].order_index < q.order_index);
  assert(isAscending, 'Random subset preserves ascending order when shuffleQuestions is false');
  assert(randomOrdered.nextChunkConfig === null, 'Random subset has no sequential nextChunkConfig');

  // 5. Multi-deck order normalization (no interleaving)
  const deckA = makeQuestions(10, 'deckA').reverse(); // deliberately reversed input
  const deckB = makeQuestions(10, 'deckB').reverse();
  const normalizedMulti = normalizeQuestionOrder([...deckA, ...deckB]);
  assert(normalizedMulti[0].id === 'deckA-q-1' && normalizedMulti[9].id === 'deckA-q-10', 'Deck A stays grouped 1..10');
  assert(normalizedMulti[10].id === 'deckB-q-1' && normalizedMulti[19].id === 'deckB-q-10', 'Deck B follows Deck A 1..10 without interleaving');

  // 6. Legacy questionLimit fallback
  const legacyRes = applySessionSplit(questions100, {
    questionLimit: 12,
    shuffleQuestions: false,
  });
  assert(legacyRes.mode === 'random_subset' && legacyRes.questions.length === 12, 'Legacy questionLimit falls back to random_subset of 12');

  console.log('All sessionSplitEngine tests completed successfully!');
}

try {
  runTests();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
