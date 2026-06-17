import { createNewCard, reviewCard, getDueCards, getReviewForecast } from '../../src/engines/fsrsEngine';
import { FSRSCardState, SRSRating } from '../../src/types/models';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`PASS: ${message}`);
}

function runTests() {
  console.log('Running fsrsEngine unit tests...');

  // 1. Test createNewCard
  const card = createNewCard('user123', 'q456', 'quiz789');
  assert(card.user_id === 'user123', 'card userId matches');
  assert(card.question_id === 'q456', 'card questionId matches');
  assert(card.quiz_set_id === 'quiz789', 'card quizSetId matches');
  assert(card.state === FSRSCardState.NEW, 'card state is NEW');
  assert(card.stability === 0, 'card stability is 0');
  assert(card.difficulty === 5, 'card difficulty is 5');
  assert(card.reps === 0, 'card reps is 0');
  assert(card.lapses === 0, 'card lapses is 0');

  // 2. Test reviewCard (First review - rating Good)
  const now = new Date('2026-06-08T12:00:00.000Z');
  const reviewResult = reviewCard(card, SRSRating.GOOD, now);
  
  assert(reviewResult.updatedCard.reps === 1, 'reps incremented to 1');
  assert(reviewResult.updatedCard.state !== FSRSCardState.NEW, 'state changed from NEW');
  assert(reviewResult.reviewLog.rating === SRSRating.GOOD, 'log rating is GOOD');
  assert(reviewResult.reviewLog.reviewed_at === now.toISOString(), 'log reviewed_at matches now');
  assert(new Date(reviewResult.updatedCard.next_review_at).getTime() > now.getTime(), 'next review date is in future');

  // 3. Test getDueCards
  const dueCard = {
    ...card,
    next_review_at: '2026-06-07T12:00:00.000Z', // in the past relative to now
  };
  const futureCard = {
    ...card,
    next_review_at: '2026-06-09T12:00:00.000Z', // in the future relative to now
  };
  
  const dueList = getDueCards([dueCard, futureCard], now);
  assert(dueList.length === 1, 'only one card is due');
  assert(dueList[0].id === dueCard.id, 'the due card is returned');

  // 4. Test getReviewForecast
  const forecast = getReviewForecast([dueCard, futureCard], 3, now);
  assert(forecast.length === 3, 'forecast returned 3 days');
  // Day 0: 2026-06-08 -> dueCard is due (1 due)
  assert(forecast[0].dueCount === 1, 'Day 0 has 1 due card');
  // Day 1: 2026-06-09 -> dueCard is due, futureCard becomes due (2 due)
  assert(forecast[1].dueCount === 2, 'Day 1 has 2 due cards');
  // Day 2: 2026-06-10 -> 2 due cards
  assert(forecast[2].dueCount === 2, 'Day 2 has 2 due cards');

  console.log('All fsrsEngine tests completed successfully!');
}

try {
  runTests();
} catch (e: any) {
  console.error(e.message);
  process.exit(1);
}
