import { useMemo } from 'react';
import { SRSCard } from '@/types/models';
import { computeFSRSChartSummary, FSRSStabilityBucket } from '@/utils/fsrsChartUtils';
import styles from './FSRSChart.module.css';

export interface FSRSChartProps {
  cards: SRSCard[];
}

const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const BAR_TRACK_HEIGHT = 56;
const BAR_TOP_PAD = 10;
const BAR_WIDTH = 36;
const BAR_CENTERS = [35, 105, 175, 245] as const;

interface DonutSegment {
  key: string;
  length: number;
  offset: number;
  stroke: string;
}

function buildDonutSegments(
  total: number,
  reviewCount: number,
  learningCount: number,
  newCount: number,
): DonutSegment[] {
  if (total <= 0) return [];

  const entries = [
    { key: 'review', count: reviewCount, stroke: 'var(--color-surface-luminous)' },
    { key: 'learning', count: learningCount, stroke: 'var(--color-accent-warning)' },
    { key: 'new', count: newCount, stroke: 'var(--color-surface-mineral)' },
  ];

  const segments: DonutSegment[] = [];
  let consumed = 0;

  for (const entry of entries) {
    if (entry.count <= 0) continue;
    const length = (entry.count / total) * RING_CIRCUMFERENCE;
    segments.push({
      key: entry.key,
      length,
      offset: -consumed,
      stroke: entry.stroke,
    });
    consumed += length;
  }

  return segments;
}

function getBucketFill(key: FSRSStabilityBucket['key']): string {
  if (key === 'over30d' || key === 'd7to30') return 'var(--color-surface-luminous)';
  if (key === 'd1to7') return 'var(--color-accent-warning)';
  return 'var(--color-surface-mineral)';
}

export function FSRSChart({ cards }: FSRSChartProps) {
  const summary = useMemo(() => computeFSRSChartSummary(cards), [cards]);

  const segments = useMemo(
    () =>
      buildDonutSegments(
        summary.total,
        summary.reviewCount,
        summary.learningCount,
        summary.newCount,
      ),
    [summary.total, summary.reviewCount, summary.learningCount, summary.newCount],
  );

  if (summary.total === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.emptyState}>
          <div className={styles.ringWrap}>
            <svg viewBox="0 0 120 120" className={styles.ringSvg} aria-hidden="true">
              <circle
                cx="60"
                cy="60"
                r={RING_RADIUS}
                fill="none"
                stroke="var(--color-surface-card)"
                strokeWidth="11"
              />
            </svg>
            <div className={styles.ringCenter}>
              <span className={styles.ringPct}>0%</span>
              <span className={styles.ringCaption}>Ổn định</span>
            </div>
          </div>
          <p className={styles.emptyText}>
            Hoàn thành một phiên làm bài để bắt đầu xây dựng biểu đồ trí nhớ FSRS.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.overviewRow}>
        <div className={styles.ringWrap}>
          <svg
            viewBox="0 0 120 120"
            className={styles.ringSvg}
            role="img"
            aria-label={`Tỷ lệ thẻ ổn định dài hạn ${summary.reviewPct}%`}
          >
            <circle
              cx="60"
              cy="60"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--color-surface-card)"
              strokeWidth="11"
            />
            <g transform="rotate(-90 60 60)">
              {segments.map((seg) => (
                <circle
                  key={seg.key}
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={seg.stroke}
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray={`${seg.length} ${RING_CIRCUMFERENCE}`}
                  strokeDashoffset={seg.offset}
                />
              ))}
            </g>
          </svg>
          <div className={styles.ringCenter}>
            <span className={styles.ringPct}>{summary.reviewPct}%</span>
            <span className={styles.ringCaption}>Ổn định</span>
          </div>
        </div>

        <div className={styles.legendCol}>
          <div className={styles.legendRow}>
            <span className={`${styles.dot} ${styles.dotReview}`} aria-hidden="true" />
            <span className={styles.legendLabel}>Ổn định dài hạn</span>
            <span className={styles.legendValue}>
              {summary.reviewCount} ({summary.reviewPct}%)
            </span>
          </div>
          <div className={styles.legendRow}>
            <span className={`${styles.dot} ${styles.dotLearning}`} aria-hidden="true" />
            <span className={styles.legendLabel}>Đang ghi nhớ</span>
            <span className={styles.legendValue}>
              {summary.learningCount} ({summary.learningPct}%)
            </span>
          </div>
          <div className={styles.legendRow}>
            <span className={`${styles.dot} ${styles.dotNew}`} aria-hidden="true" />
            <span className={styles.legendLabel}>Thẻ mới</span>
            <span className={styles.legendValue}>
              {summary.newCount} ({summary.newPct}%)
            </span>
          </div>
          <p className={styles.metaLine}>
            Độ bền TB: {summary.avgStabilityDays} ngày · Đến hạn: {summary.dueTodayCount} thẻ
          </p>
        </div>
      </div>

      <div className={styles.barsSection}>
        <p className={styles.barsTitle}>Phân bố theo độ bền trí nhớ</p>
        <svg
          viewBox="0 0 280 76"
          className={styles.barsSvg}
          role="img"
          aria-label="Biểu đồ phân bố thẻ theo độ bền trí nhớ"
        >
          {summary.buckets.map((bucket, idx) => {
            const centerX = BAR_CENTERS[idx] ?? 35;
            const x = centerX - BAR_WIDTH / 2;
            const fillHeight =
              bucket.count > 0 ? Math.max(8, Math.round(bucket.ratio * BAR_TRACK_HEIGHT)) : 0;
            const fillY = BAR_TOP_PAD + (BAR_TRACK_HEIGHT - fillHeight);

            return (
              <g key={bucket.key}>
                <rect
                  x={x}
                  y={BAR_TOP_PAD}
                  width={BAR_WIDTH}
                  height={BAR_TRACK_HEIGHT}
                  rx="10"
                  fill="var(--color-surface-card)"
                />
                {fillHeight > 0 && (
                  <rect
                    x={x}
                    y={fillY}
                    width={BAR_WIDTH}
                    height={fillHeight}
                    rx="10"
                    fill={getBucketFill(bucket.key)}
                  />
                )}
              </g>
            );
          })}
        </svg>
        <div className={styles.barsFooter}>
          {summary.buckets.map((bucket) => (
            <div key={bucket.key} className={styles.bucketFoot}>
              <span className={styles.bucketCount}>{bucket.count}</span>
              <span className={styles.bucketLabel}>{bucket.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
