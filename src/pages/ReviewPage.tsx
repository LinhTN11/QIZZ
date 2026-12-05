import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { ArrowRight, Brain } from '@phosphor-icons/react';
import { useSRSStore } from '@/stores/srsStore';
import { useAuthStore } from '@/stores/authStore';
import { getReviewForecast } from '@/engines/fsrsEngine';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { SPRING_SURFACE } from '@/styles/motion';
import styles from './ReviewPage.module.css';

export function ReviewPage() {
  const navigate = useNavigate();
  const userId = useAuthStore((state) => state.user?.id);

  const dueCount = useSRSStore((state) => state.dueCount);
  const allCards = useSRSStore((state) => state.allCards);
  const fetchDueCards = useSRSStore((state) => state.fetchDueCards);
  const fetchAllCards = useSRSStore((state) => state.fetchAllCards);
  const isLoading = useSRSStore((state) => state.isLoading);

  useEffect(() => {
    if (!userId) return;
    void fetchDueCards(userId);
    void fetchAllCards(userId);
    const handleSynced = () => {
      void fetchDueCards(userId, { silent: true });
      void fetchAllCards(userId, { silent: true });
    };
    window.addEventListener('qizz:data-synced', handleSynced);
    return () => window.removeEventListener('qizz:data-synced', handleSynced);
  }, [userId, fetchDueCards, fetchAllCards]);

  const handleStartReview = () => {
    navigate('/review/session');
  };

  const forecast = getReviewForecast(allCards, 7);
  const maxDueCount = Math.max(...forecast.map((f) => f.dueCount), 1);

  const formatForecastDate = (dateStr: string) => {
    const d = new Date(`${dateStr}T00:00:00`);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) {
      return 'Hôm nay';
    }
    return d.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' });
  };

  return (
    <ContentLayout title="Ôn tập ngắt quãng (SRS)">
      <div className={styles.container}>
        {/* Due Status Card */}
        <div className={styles.statusBezel}>
          <div className={styles.statusCard}>
            <div className={styles.statusTag}>
              <Brain size={15} weight="duotone" aria-hidden="true" />
              <span>Thuật toán ghi nhớ FSRS</span>
            </div>
            <div className={styles.dueNumber}>{isLoading ? '...' : dueCount}</div>
            <h2 className={styles.dueTitle}>Thẻ đến hạn hôm nay</h2>
            <p className={styles.dueDesc}>
              Ôn lại các câu hỏi đến ngưỡng quên để duy trì độ bền trí nhớ dài hạn.
            </p>
            <button
              type="button"
              className={styles.reviewBtn}
              onClick={handleStartReview}
              disabled={dueCount === 0 || isLoading}
            >
              <span>
                {isLoading
                  ? 'Đang tải...'
                  : dueCount === 0
                  ? 'Đã hoàn tất hôm nay'
                  : 'Bắt đầu ôn tập'}
              </span>
              {dueCount > 0 && !isLoading && <ArrowRight size={15} weight="bold" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* Memory Forecast Card */}
        <div className={styles.forecastCard}>
          <h2 className={styles.forecastTitle}>Dự báo 7 ngày tới</h2>
          <div className={styles.forecastList}>
            {forecast.map((item) => {
              const ratio = Math.min(1, Math.max(0, item.dueCount / maxDueCount));
              return (
                <div key={item.date} className={styles.forecastRow}>
                  <span className={styles.dateLabel}>{formatForecastDate(item.date)}</span>
                  <div className={styles.barTrack}>
                    <motion.div
                      className={styles.barFill}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: ratio }}
                      transition={SPRING_SURFACE}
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
