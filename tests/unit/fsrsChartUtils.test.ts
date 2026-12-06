import { FSRSCardState, SRSCard } from '../../src/types/models';
import { computeFSRSChartSummary } from '../../src/utils/fsrsChartUtils';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

function makeCard(
  id: string,
  state: FSRSCardState,
  stability: number,
  nextReviewAt: string,
): SRSCard {
  return {
    id,
    user_id: 'u1',
    question_id: `q-${id}`,
    quiz_set_id: 'quiz-1',
    stability,
    difficulty: 5,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 1,
    lapses: 0,
    state,
    last_review_at: '2026-12-01T00:00:00.000Z',
    next_review_at: nextReviewAt,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };
}

function runTests() {
  console.log('Running fsrsChartUtils unit tests...');

  const empty = computeFSRSChartSummary([], Date.parse('2026-12-06T12:00:00.000Z'));
  assert(empty.total === 0, 'Empty cards gives total 0');
  assert(empty.reviewPct === 0 && empty.learningPct === 0 && empty.newPct === 0, 'Empty percentages are 0');
  assert(empty.dueTodayCount === 0 && empty.avgStabilityDays === 0, 'Empty due and avg stability are 0');
  assert(empty.buckets.length === 4 && empty.buckets.every((b) => b.count === 0 && b.ratio === 0), 'Empty buckets all 0');

  const nowMs = Date.parse('2026-12-06T12:00:00.000Z');
  const cards: SRSCard[] = [
    makeCard('1', FSRSCardState.NEW, 0, '2026-12-06T10:00:00.000Z'),
    makeCard('2', FSRSCardState.LEARNING, 0.4, '2026-12-06T11:00:00.000Z'),
    makeCard('3', FSRSCardState.RELEARNING, 3, '2026-12-07T00:00:00.000Z'),
    makeCard('4', FSRSCardState.REVIEW, 14, '2026-12-20T00:00:00.000Z'),
    makeCard('5', FSRSCardState.REVIEW, 45, '2027-01-15T00:00:00.000Z'),
  ];

  const summary = computeFSRSChartSummary(cards, nowMs);
  assert(summary.total === 5, 'Total is 5 cards');
  assert(summary.newCount === 1 && summary.learningCount === 2 && summary.reviewCount === 2, 'Counts new=1, learning=2, review=2');
  assert(summary.newPct === 20 && summary.learningPct === 40 && summary.reviewPct === 40, 'Percentages are 20/40/40');
  assert(summary.dueTodayCount === 2, '2 cards are due on or before nowMs');
  // Average of positive stabilities: (0.4 + 3 + 14 + 45) / 4 = 62.4 / 4 = 15.6
  assert(summary.avgStabilityDays === 15.6, `Average positive stability is 15.6 (got ${summary.avgStabilityDays})`);

  assert(summary.buckets[0]?.key === 'under1d' && summary.buckets[0]?.count === 2 && summary.buckets[0]?.ratio === 1, '< 1 day bucket has 2 cards (ratio 1)');
  assert(summary.buckets[1]?.key === 'd1to7' && summary.buckets[1]?.count === 1 && summary.buckets[1]?.ratio === 0.5, '1-7 day bucket has 1 card (ratio 0.5)');
  assert(summary.buckets[2]?.key === 'd7to30' && summary.buckets[2]?.count === 1 && summary.buckets[2]?.ratio === 0.5, '7-30 day bucket has 1 card (ratio 0.5)');
  assert(summary.buckets[3]?.key === 'over30d' && summary.buckets[3]?.count === 1 && summary.buckets[3]?.ratio === 0.5, '> 30 day bucket has 1 card (ratio 0.5)');

  console.log('All fsrsChartUtils tests completed successfully!');
}

try {
  runTests();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
