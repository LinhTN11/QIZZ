import { fsrs, Card, Rating, State, generatorParameters } from 'ts-fsrs';
import { v4 as uuidv4 } from 'uuid';
import { SRSCard, SRSReviewLog, FSRSCardState, SRSRating } from '@/types/models';

const FSRS_PARAMS = generatorParameters({
  request_retention: 0.9,  // target 90% recall rate
  maximum_interval: 365,   // max 1 year between reviews
  w: [  // FSRS-5 default weights
    0.4072, 1.1829, 3.1262, 15.4722,
    7.2102, 0.5316, 1.0651, 0.0589,
    1.5330, 0.1544, 1.0071, 1.8098,
    0.0600, 0.3240, 2.1535, 0.2846,
    2.8989, 0.5463, 0.6062,
  ],
});

export function createNewCard(
  userId: string,
  questionId: string,
  quizSetId: string
): SRSCard {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    user_id: userId,
    question_id: questionId,
    quiz_set_id: quizSetId,
    stability: 0,
    difficulty: 5,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    state: FSRSCardState.NEW,
    last_review_at: null,
    next_review_at: now,
    created_at: now,
    updated_at: now,
  };
}

export function reviewCard(
  card: SRSCard,
  rating: SRSRating,
  now: Date = new Date()
): { updatedCard: SRSCard; reviewLog: SRSReviewLog; nextReviewDate: Date } {
  const f = fsrs(FSRS_PARAMS);
  const tsCard: Card = {
    due: new Date(card.next_review_at),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state as unknown as State,
    last_review: card.last_review_at ? new Date(card.last_review_at) : undefined,
  };

  const results = f.repeat(tsCard, now);
  const ratingKey = String(rating) as '1' | '2' | '3' | '4';
  const result = results[ratingKey];

  if (!result) {
    throw new Error(`Invalid FSRS rating: ${rating}`);
  }

  const updatedTsCard = result.card;
  const tsLog = result.log;
  const nowIso = now.toISOString();

  const updatedCard: SRSCard = {
    ...card,
    stability: updatedTsCard.stability,
    difficulty: updatedTsCard.difficulty,
    elapsed_days: updatedTsCard.elapsed_days,
    scheduled_days: updatedTsCard.scheduled_days,
    reps: updatedTsCard.reps,
    lapses: updatedTsCard.lapses,
    state: updatedTsCard.state as unknown as FSRSCardState,
    last_review_at: updatedTsCard.last_review ? updatedTsCard.last_review.toISOString() : nowIso,
    next_review_at: updatedTsCard.due.toISOString(),
    updated_at: nowIso,
  };

  const reviewLog: SRSReviewLog = {
    id: uuidv4(),
    card_id: card.id,
    rating,
    state_before: card.state,
    state_after: updatedCard.state,
    stability_before: card.stability,
    stability_after: updatedCard.stability,
    difficulty_before: card.difficulty,
    difficulty_after: updatedCard.difficulty,
    elapsed_days: tsLog.elapsed_days,
    scheduled_days: tsLog.scheduled_days,
    reviewed_at: nowIso,
  };

  return {
    updatedCard,
    reviewLog,
    nextReviewDate: updatedTsCard.due,
  };
}

export function getDueCards(cards: SRSCard[], now: Date = new Date()): SRSCard[] {
  return cards
    .filter((card) => new Date(card.next_review_at) <= now)
    .sort((a, b) => new Date(a.next_review_at).getTime() - new Date(b.next_review_at).getTime());
}

export function getReviewForecast(
  cards: SRSCard[],
  days: number,
  now: Date = new Date()
): { date: string; dueCount: number }[] {
  const forecast: Record<string, number> = {};

  for (let i = 0; i < days; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().split('T')[0];
    forecast[dateStr] = 0;
  }

  cards.forEach((card) => {
    const dueTime = new Date(card.next_review_at).getTime();

    Object.keys(forecast).forEach((dateStr) => {
      const dayEnd = new Date(dateStr + 'T23:59:59.999Z').getTime();
      if (dueTime <= dayEnd) {
        forecast[dateStr] += 1;
      }
    });
  });

  return Object.entries(forecast)
    .map(([date, dueCount]) => ({
      date,
      dueCount,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
