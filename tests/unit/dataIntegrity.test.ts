import module from 'node:module';

// Register a tiny Vite `?raw` SQL loader shim before dynamically importing localDb-backed repositories
(module as unknown as { registerHooks?: (hooks: unknown) => void }).registerHooks?.({
  load(url: string, context: unknown, nextLoad: (u: string, c: unknown) => unknown) {
    if (url.includes('.sql')) {
      return { format: 'module', shortCircuit: true, source: 'export default "";' };
    }
    return nextLoad(url, context);
  },
});

function setupMockWindow() {
  const storageMap = new Map<string, string>();
  const mockStorage = {
    getItem(key: string) {
      return storageMap.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      storageMap.set(key, value);
    },
    removeItem(key: string) {
      storageMap.delete(key);
    },
    clear() {
      storageMap.clear();
    },
  };
  (globalThis as unknown as { window: Record<string, unknown> }).window = {
    localStorage: mockStorage,
    dispatchEvent: () => true,
  };
}

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

async function runTests() {
  setupMockWindow();

  const {
    buildDeterministicSRSCardId,
    createNewCard,
    getReviewForecast,
    reviewCard,
  } = await import('../../src/engines/fsrsEngine');
  const { srsRepository } = await import('../../src/data/repositories/srsRepository');
  const { attemptRepository } = await import('../../src/data/repositories/attemptRepository');
  const { questionRepository } = await import('../../src/data/repositories/questionRepository');
  const { pkHistoryRepository } = await import('../../src/data/repositories/pkHistoryRepository');
  const { reconcileSRSCardsFromAttempts } = await import('../../src/utils/srsReconciler');
  const { writeWebDb } = await import('../../src/data/webLocalStore');
  const { QuestionType, RequeueStrategy, SRSRating } = await import('../../src/types/models');

  writeWebDb({
    quiz_sets: {},
    questions: {},
    answer_options: {},
    fill_in_blank_answers: {},
    quiz_attempts: {},
    attempt_answers: {},
    srs_cards: {},
    pk_match_history: {},
    sync_queue: {},
    sync_metadata: {},
  });

  // 1. Deterministic SRS ID & WebDb deduplication
  const detId = buildDeterministicSRSCardId('u1', 'q-remote-1');
  const card = createNewCard('u1', 'q-remote-1', 'quiz-remote-1');
  assert(card.id === detId, 'createNewCard uses deterministic id userId__questionId');

  // Even when a legacy random-UUID card exists for same (user, question), upsert replaces it cleanly
  await srsRepository.upsert({ ...card, id: 'legacy-random-uuid' }, { skipSync: true });
  await srsRepository.upsert(card, { skipSync: true });
  const allCardsAfterDedup = await srsRepository.listAll('u1');
  assert(allCardsAfterDedup.length === 1, 'srsRepository.upsert deduplicates by (user_id, question_id)');
  assert(allCardsAfterDedup[0].id === detId, 'srsRepository retains latest deterministic card');

  // 2. listAll & listDue DO NOT drop remote SRS cards lacking local questions/quiz_sets
  const dueCards = await srsRepository.listDue('u1', new Date(Date.now() + 60_000).toISOString());
  assert(dueCards.length === 1, 'srsRepository.listDue includes remote card without local question row');

  // 3. reconcileSRSCardsFromAttempts backfills missing SRS cards without overwriting existing ones
  const rev = reviewCard(card, SRSRating.GOOD, new Date('2026-12-06T01:00:00.000Z'));
  await srsRepository.upsert(rev.updatedCard, { skipSync: true });

  await attemptRepository.upsertAttempt(
    {
      id: 'att-1',
      user_id: 'u1',
      quiz_set_id: 'quiz-remote-1',
      started_at: '2026-12-06T01:00:00.000Z',
      completed_at: '2026-12-06T01:05:00.000Z',
      score: 50,
      correct_count: 1,
      total_count: 2,
      time_spent_seconds: 300,
      requeue_strategy_used: RequeueStrategy.AGGRESSIVE,
    },
    { skipSync: true },
  );

  // Answer for existing q-remote-1 + missed q-remote-2
  await attemptRepository.upsertAttemptAnswer(
    {
      id: 'ans-1',
      attempt_id: 'att-1',
      question_id: 'q-remote-1',
      selected_option_ids: ['opt-1'],
      text_answer: null,
      is_correct: true,
      time_spent_seconds: 10,
      answered_at: '2026-12-06T01:01:00.000Z',
    },
    { skipSync: true },
  );
  await attemptRepository.upsertAttemptAnswer(
    {
      id: 'ans-2',
      attempt_id: 'att-1',
      question_id: 'q-remote-2',
      selected_option_ids: ['opt-2'],
      text_answer: null,
      is_correct: false,
      time_spent_seconds: 12,
      answered_at: '2026-12-06T01:02:00.000Z',
    },
    { skipSync: true },
  );

  const created = await reconcileSRSCardsFromAttempts('u1');
  assert(created === 1, 'reconcileSRSCardsFromAttempts created only missing card for q-remote-2');
  const cardsAfterBackfill = await srsRepository.listAll('u1');
  assert(cardsAfterBackfill.length === 2, 'Total SRS cards after backfill equals 2');
  const q1Card = await srsRepository.findByUserAndQuestion('u1', 'q-remote-1');
  assert(q1Card?.reps === 1, 'Existing SRS card for q-remote-1 was not overwritten');

  // 4. Batch questionRepository.loadQuizBundleByQuizSets
  await questionRepository.upsertQuestion(
    {
      id: 'bq-1',
      quiz_set_id: 'deck-a',
      type: QuestionType.SINGLE_CHOICE,
      order_index: 0,
      question_text: 'Question A1',
      explanation: null,
      image_url: null,
      created_at: '2026-12-06T00:00:00.000Z',
      updated_at: '2026-12-06T00:00:00.000Z',
    },
    { skipSync: true },
  );
  await questionRepository.upsertAnswerOption(
    {
      id: 'bo-1',
      question_id: 'bq-1',
      option_text: 'Opt 1',
      is_correct: true,
      order_index: 0,
    },
    { skipSync: true, quizSetId: 'deck-a' },
  );
  const batchBundle = await questionRepository.loadQuizBundleByQuizSets(['deck-a']);
  assert(
    batchBundle.questions.length === 1 && batchBundle.answerOptions.length === 1,
    'Batch bundle loader returns questions and options',
  );

  // 5. pkHistoryRepository upsert & reverse chronological ordering
  await pkHistoryRepository.upsert({
    id: 'm1',
    user_id: 'u1',
    room_id: 'r1',
    quiz_set_id: 'deck-a',
    quiz_title: 'Quiz A',
    subset_label: 'Phần 1',
    mode: '1v1',
    outcome: 'win',
    my_score: 1200,
    my_correct: 8,
    total_questions: 10,
    accuracy: 80,
    rank: 1,
    player_count: 2,
    opponents: [{ display_name: 'Peer', score: 900 }],
    finished_at: '2026-12-06T02:00:00.000Z',
  });
  await pkHistoryRepository.upsert({
    id: 'm2',
    user_id: 'u1',
    room_id: 'r2',
    quiz_set_id: 'deck-a',
    quiz_title: 'Quiz A',
    subset_label: null,
    mode: 'multiplayer',
    outcome: 'loss',
    my_score: 800,
    my_correct: 5,
    total_questions: 10,
    accuracy: 50,
    rank: 2,
    player_count: 3,
    opponents: [{ display_name: 'Top', score: 1500 }],
    finished_at: '2026-12-06T03:00:00.000Z',
  });
  const pkList = await pkHistoryRepository.listByUser('u1', 10);
  assert(pkList.length === 2 && pkList[0].id === 'm2', 'pkHistoryRepository orders newest matches first');

  // 6. getReviewForecast local calendar date key check
  const localNow = new Date();
  const expectedTodayKey = `${localNow.getFullYear()}-${String(localNow.getMonth() + 1).padStart(2, '0')}-${String(localNow.getDate()).padStart(2, '0')}`;
  const forecast = getReviewForecast(cardsAfterBackfill, 3, localNow);
  assert(forecast[0].date === expectedTodayKey, 'getReviewForecast first bucket matches local calendar date');

  console.log('All dataIntegrity tests completed successfully!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
