import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useSRSStore } from '@/stores/srsStore';
import { useAuthStore } from '@/stores/authStore';
import { getReviewForecast } from '@/engines/fsrsEngine';
import { ContentLayout } from '@/components/layout/ContentLayout';
import styles from './ReviewPage.module.css';

export function ReviewPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  
  const dueCount = useSRSStore((state) => state.dueCount);
  const allCards = useSRSStore((state) => state.allCards);
  const fetchDueCards = useSRSStore((state) => state.fetchDueCards);
  const fetchAllCards = useSRSStore((state) => state.fetchAllCards);
  const isLoading = useSRSStore((state) => state.isLoading);

  useEffect(() => {
    if (user) {
      void fetchDueCards(user.id);
      void fetchAllCards(user.id);
    }
  }, [user, fetchDueCards, fetchAllCards]);

  const handleStartReview = () => {
    navigate('/review/session');
  };

  // Generate 7-day memory forecast
  const forecast = getReviewForecast(allCards, 7);
  const maxDueCount = Math.max(...forecast.map((f) => f.dueCount), 1);

  const formatForecastDate = (dateStr: string) => {
    // Append T00:00:00 to parse as local date
    const d = new Date(`${dateStr}T00:00:00`);
    
    // Check if it is today
    const today = new Date();
    if (d.toDateString() === today.toDateString()) {
      return 'Today';
    }
    
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };

  return (
    <ContentLayout title="Review">
      <div className={styles.container}>
        {/* Due Status Card */}
        <div className={styles.statusCard}>
          <div className={styles.dueNumber}>
            {isLoading ? '...' : dueCount}
          </div>
          <h2 className={styles.dueTitle}>Due Reviews</h2>
          <p className={styles.dueDesc}>
            Review your saved questions to keep them fresh in your active memory.
          </p>
          <button
            type="button"
            className={styles.reviewBtn}
            onClick={handleStartReview}
            disabled={dueCount === 0 || isLoading}
          >
            {isLoading ? 'Loading...' : dueCount === 0 ? 'All Caught Up!' : 'Start Review'}
          </button>
        </div>

        {/* Memory Forecast Card */}
        <div className={styles.forecastCard}>
          <h2 className={styles.forecastTitle}>Memory Forecast</h2>
          <div className={styles.forecastList}>
            {forecast.map((item) => {
              const percentage = (item.dueCount / maxDueCount) * 100;
              return (
                <div key={item.date} className={styles.forecastRow}>
                  <span className={styles.dateLabel}>
                    {formatForecastDate(item.date)}
                  </span>
                  <div className={styles.barTrack}>
                    <div
                      className={styles.barFill}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                  <span className={styles.barVal}>{item.dueCount}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </ContentLayout>
  );
}
