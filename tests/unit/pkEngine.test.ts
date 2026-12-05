import {
  buildPKQuestionSet,
  calculatePKPoints,
  getPKChunkRanges,
  rankPKPlayers,
} from '../../src/engines/pkEngine';
import { AnswerOption, Question, QuestionType } from '../../src/types/models';
import { PKPlayer } from '../../src/types/pk';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

const makeQuestions = (count: number): Question[] => {
  const list: Question[] = [];
  for (let i = 0; i < count; i++) {
    list.push({
      id: `q-${i + 1}`,
      quiz_set_id: 'quiz-1',
      type: i === count - 1 ? QuestionType.OPEN_ENDED : QuestionType.SINGLE_CHOICE,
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

const makeOptions = (questions: Question[]): AnswerOption[] =>
  questions.flatMap((q) => [
    { id: `${q.id}-a`, question_id: q.id, option_text: 'A', is_correct: true, order_index: 0 },
    { id: `${q.id}-b`, question_id: q.id, option_text: 'B', is_correct: false, order_index: 1 },
  ]);

function runTests() {
  console.log('Running pkEngine unit tests...');

  const questions = makeQuestions(25); // 24 single_choice + 1 open_ended
  const options = makeOptions(questions);

  // 1. Filters open_ended and selects chunk 2 (10-size chunk: questions 11..20)
  const chunkRes = buildPKQuestionSet(questions, options, [], {
    rangeMode: 'chunk',
    chunkSize: 10,
    chunkIndex: 1,
    customStart: 1,
    customEnd: 10,
    questionLimit: null,
    mergeQuizIds: [],
    shuffleQuestions: false,
    shuffleAnswers: false,
  });
  assert(chunkRes.excludedOpenEndedCount === 1, 'Excludes 1 open-ended question');
  assert(chunkRes.pkQuestions.length === 10, 'Chunk 2 has 10 questions');
  assert(chunkRes.pkQuestions[0].id === 'q-11', 'Chunk 2 starts at q-11');
  assert(chunkRes.pkQuestions[9].id === 'q-20', 'Chunk 2 ends at q-20');

  // 2. Custom range + random questionLimit
  const customRes = buildPKQuestionSet(questions, options, [], {
    rangeMode: 'custom',
    chunkSize: 10,
    chunkIndex: 0,
    customStart: 5,
    customEnd: 18,
    questionLimit: 6,
    mergeQuizIds: [],
    shuffleQuestions: true,
    shuffleAnswers: true,
  });
  assert(customRes.pkQuestions.length === 6, 'Custom range limited to 6 questions');
  const idsInRange = customRes.pkQuestions.every((q) => {
    const num = Number(q.id.replace('q-', ''));
    return num >= 5 && num <= 18;
  });
  assert(idsInRange, 'All picked questions belong to custom range 5..18');

  // 3. Chunk range helper
  const chunks = getPKChunkRanges(45, 20);
  assert(chunks.length === 3, '45 questions with size 20 yields 3 chunks');
  assert(chunks[2].start === 41 && chunks[2].end === 45, 'Last chunk covers 41..45');

  // 4. Scoring calculation
  const wrong = calculatePKPoints(false, 2000, 20, 4);
  assert(wrong.points === 0 && wrong.nextStreak === 0, 'Wrong answer resets streak and gives 0 points');

  const fast = calculatePKPoints(true, 0, 20, 2);
  const slow = calculatePKPoints(true, 18000, 20, 2);
  assert(fast.points === 1700, 'Fast answer with streak 2 gives 1000+500+200 = 1700');
  assert(slow.points < fast.points && slow.points > 1000, 'Slow answer earns smaller speed bonus');
  assert(fast.nextStreak === 3, 'Correct answer increments streak');

  // 5. Ranking tie-breakers
  const basePlayer: Omit<PKPlayer, 'user_id' | 'score' | 'correct_count' | 'total_time_ms'> = {
    display_name: 'P',
    avatar_url: null,
    is_ready: true,
    is_host: false,
    streak: 0,
    max_streak: 0,
    current_question_index: 0,
    last_answered_index: 0,
    answers: {},
    joined_at: '2026-01-01T00:00:00.000Z',
  };

  const ranked = rankPKPlayers([
    { ...basePlayer, user_id: 'u1', score: 2000, correct_count: 2, total_time_ms: 8000 },
    { ...basePlayer, user_id: 'u2', score: 2000, correct_count: 2, total_time_ms: 5000 },
    { ...basePlayer, user_id: 'u3', score: 2500, correct_count: 2, total_time_ms: 9000 },
  ]);
  assert(ranked[0].user_id === 'u3', 'Highest score ranks #1');
  assert(ranked[1].user_id === 'u2', 'Faster time wins tie-breaker for #2');
  assert(ranked[2].user_id === 'u1', 'Slower time ranks #3');

  console.log('All pkEngine tests completed successfully!');
}

try {
  runTests();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
