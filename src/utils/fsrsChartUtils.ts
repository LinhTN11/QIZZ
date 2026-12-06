import { FSRSCardState, SRSCard } from '@/types/models';

export interface FSRSStabilityBucket {
  key: 'under1d' | 'd1to7' | 'd7to30' | 'over30d';
  label: string;
  count: number;
  ratio: number;
}

export interface FSRSChartSummary {
  total: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  newPct: number;
  learningPct: number;
  reviewPct: number;
  dueTodayCount: number;
  avgStabilityDays: number;
  buckets: FSRSStabilityBucket[];
}

function buildStabilityBuckets(cards: SRSCard[]): FSRSStabilityBucket[] {
  let under1d = 0;
  let d1to7 = 0;
  let d7to30 = 0;
  let over30d = 0;

  for (const card of cards) {
    const s = Number.isFinite(card.stability) ? card.stability : 0;
    if (s < 1) {
      under1d += 1;
    } else if (s < 7) {
      d1to7 += 1;
    } else if (s < 30) {
      d7to30 += 1;
    } else {
      over30d += 1;
    }
  }

  const maxCount = Math.max(under1d, d1to7, d7to30, over30d, 0);
  const toRatio = (count: number) => (maxCount > 0 ? count / maxCount : 0);

  return [
    { key: 'under1d', label: '< 1 ngày', count: under1d, ratio: toRatio(under1d) },
    { key: 'd1to7', label: '1–7 ngày', count: d1to7, ratio: toRatio(d1to7) },
    { key: 'd7to30', label: '7–30 ngày', count: d7to30, ratio: toRatio(d7to30) },
    { key: 'over30d', label: '> 30 ngày', count: over30d, ratio: toRatio(over30d) },
  ];
}

/**
 * Computes FSRS distribution, maturity percentages, due count, and stability buckets for charting.
 */
export function computeFSRSChartSummary(cards: SRSCard[], nowMs = Date.now()): FSRSChartSummary {
  const total = cards.length;
  let newCount = 0;
  let learningCount = 0;
  let reviewCount = 0;
  let dueTodayCount = 0;
  let stabilitySum = 0;
  let stabilitySamples = 0;

  for (const card of cards) {
    if (card.state === FSRSCardState.NEW) {
      newCount += 1;
    } else if (card.state === FSRSCardState.REVIEW) {
      reviewCount += 1;
    } else {
      learningCount += 1;
    }

    const dueMs = Date.parse(card.next_review_at);
    if (Number.isFinite(dueMs) && dueMs <= nowMs) {
      dueTodayCount += 1;
    }

    if (Number.isFinite(card.stability) && card.stability > 0) {
      stabilitySum += card.stability;
      stabilitySamples += 1;
    }
  }

  const toPct = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

  return {
    total,
    newCount,
    learningCount,
    reviewCount,
    newPct: toPct(newCount),
    learningPct: toPct(learningCount),
    reviewPct: toPct(reviewCount),
    dueTodayCount,
    avgStabilityDays:
      stabilitySamples > 0 ? Math.round((stabilitySum / stabilitySamples) * 10) / 10 : 0,
    buckets: buildStabilityBuckets(cards),
  };
}
