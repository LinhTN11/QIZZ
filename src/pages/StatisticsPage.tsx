import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { ArrowRight, Brain, ChartBar, CheckCircle, Clock, Trophy } from '@phosphor-icons/react';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import { srsRepository } from '@/data/repositories/srsRepository';
import { useAuthStore } from '@/stores/authStore';
import { staggerContainerVariants, staggerItemVariants } from '@/styles/motion';
import { FSRSCardState, QuizAttempt, QuizSet, SRSCard } from '@/types/models';
import styles from './StatisticsPage.module.css';

type AttemptWithTitle = QuizAttempt & { quiz_title: string };

export function StatisticsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const [isLoading, setIsLoading] = useState(true);
  const [quizSets, setQuizSets] = useState<QuizSet[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [recentAttempts, setRecentAttempts] = useState<AttemptWithTitle[]>([]);
  const [srsCards, setSrsCards] = useState<SRSCard[]>([]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const load = async () => {
      try {
        setIsLoading(true);
        const [loadedQuizzes, loadedAttempts, loadedRecent, loadedCards] = await Promise.all([
          quizRepository.listByUser(user.id),
          attemptRepository.listAllAttempts(user.id),
          attemptRepository.listRecentAttemptsWithQuizTitle(user.id, 8),
          srsRepository.listAll(user.id),
        ]);
        if (!active) return;
        setQuizSets(loadedQuizzes);
        setAttempts(loadedAttempts);
        setRecentAttempts(loadedRecent);
        setSrsCards(loadedCards);
      } catch (err) {
        console.error('Failed to load statistics:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [user]);

  const metrics = useMemo(() => {
    const completed = attempts.filter((a) => a.completed_at !== null);
    const totalAttempts = attempts.length;
    const avgScore =
      completed.length > 0
        ? Math.round(completed.reduce((sum, a) => sum + a.score, 0) / completed.length)
        : 0;
    const bestScore =
      completed.length > 0 ? Math.round(Math.max(...completed.map((a) => a.score))) : 0;
    const totalMinutes = Math.round(
      completed.reduce((sum, a) => sum + a.time_spent_seconds, 0) / 60,
    );
    const totalQuestionsAnswered = completed.reduce((sum, a) => sum + a.total_count, 0);

    const srsBreakdown = {
      newCount: srsCards.filter((c) => c.state === FSRSCardState.NEW).length,
      learningCount: srsCards.filter(
        (c) => c.state === FSRSCardState.LEARNING || c.state === FSRSCardState.RELEARNING,
      ).length,
      reviewCount: srsCards.filter((c) => c.state === FSRSCardState.REVIEW).length,
    };

    return {
      deckCount: quizSets.length,
      totalAttempts,
      avgScore,
      bestScore,
      totalMinutes,
      totalQuestionsAnswered,
      srsTotal: srsCards.length,
      srsBreakdown,
    };
  }, [attempts, quizSets.length, srsCards]);

  const completedRecent = useMemo(
    () => recentAttempts.filter((a) => a.completed_at !== null),
    [recentAttempts],
  );

  if (isLoading) {
    return (
      <ContentLayout title="Thống kê học tập">
        <div className={styles.loadingState}>Đang tổng hợp dữ liệu học tập...</div>
      </ContentLayout>
    );
  }

  return (
    <ContentLayout title="Thống kê học tập">
      <motion.div
        className={styles.container}
        variants={staggerContainerVariants}
        initial="hidden"
        animate="visible"
      >
        {/* Top Row: Luminous Accuracy Focal Tile + Matte Obsidian Volume Tile + Mineral Time Tile */}
        <motion.div className={styles.topBento} variants={staggerItemVariants}>
          <section className={styles.luminousTile}>
            <div className={styles.tileTop}>
              <span className={styles.tileTag}>Độ chính xác trung bình</span>
              <span className={styles.circleWhite} aria-hidden="true">
                <Trophy size={18} weight="regular" />
              </span>
            </div>
            <div className={styles.heroStatRow}>
              <span className={styles.heroValue}>{metrics.avgScore}</span>
              <span className={styles.heroUnit}>%</span>
            </div>
            <p className={styles.tileCaption}>
              Điểm cao nhất đạt được: <strong>{metrics.bestScore}%</strong> qua{' '}
              {metrics.totalAttempts} phiên làm bài.
            </p>
          </section>

          <section className={styles.obsidianTile}>
            <div className={styles.tileTop}>
              <span className={styles.tileTagDark}>Tổng câu hỏi đã xử lý</span>
              <span className={styles.circleDark} aria-hidden="true">
                <CheckCircle size={18} weight="regular" />
              </span>
            </div>
            <div className={styles.heroStatRow}>
              <span className={styles.heroValue}>{metrics.totalQuestionsAnswered}</span>
              <span className={styles.heroUnitDark}>câu</span>
            </div>
            <p className={styles.tileCaptionDark}>
              Lưu trữ trong {metrics.deckCount} bộ đề học tập.
            </p>
          </section>

          <section className={styles.mineralTile}>
            <div className={styles.tileTop}>
              <span className={styles.tileTagDark}>Tổng thời lượng luyện tập</span>
              <span className={styles.circleWhite} aria-hidden="true">
                <Clock size={18} weight="regular" />
              </span>
            </div>
            <div className={styles.heroStatRow}>
              <span className={styles.heroValue}>{metrics.totalMinutes}</span>
              <span className={styles.heroUnitDark}>phút</span>
            </div>
            <p className={styles.tileCaptionDark}>
              Tính từ dữ liệu cục bộ và phiên đồng bộ đám mây.
            </p>
          </section>
        </motion.div>

        {/* Bottom Asymmetric Split: Score History + FSRS Card Maturity */}
        <motion.div className={styles.bottomGrid} variants={staggerItemVariants}>
          <section className={styles.porcelainCard}>
            <div className={styles.cardHeader}>
              <div>
                <h2 className={styles.cardTitle}>Diễn biến điểm số gần đây</h2>
                <p className={styles.cardSubtitle}>
                  Các phiên kiểm tra gần nhất của bạn
                </p>
              </div>
              <button
                type="button"
                className={styles.pillLink}
                onClick={() => navigate('/quizzes')}
              >
                <span>Thư viện bộ đề</span>
                <ArrowRight size={14} weight="regular" aria-hidden="true" />
              </button>
            </div>

            {completedRecent.length === 0 ? (
              <div className={styles.emptyBox}>
                <ChartBar size={24} weight="regular" aria-hidden="true" />
                <p>Chưa có dữ liệu phiên làm bài hoàn chỉnh để hiển thị biểu đồ.</p>
              </div>
            ) : (
              <div className={styles.historyBars}>
                {completedRecent.map((att) => {
                  const pct = Math.max(0, Math.min(100, Math.round(att.score)));
                  const fillTone =
                    pct >= 80
                      ? styles.barLuminous
                      : pct >= 50
                      ? styles.barMineral
                      : styles.barStone;
                  return (
                    <button
                      key={att.id}
                      type="button"
                      className={styles.historyRow}
                      onClick={() => navigate(`/quiz/results/${att.id}`)}
                    >
                      <div className={styles.historyMeta}>
                        <span className={styles.historyTitle}>{att.quiz_title}</span>
                        <span className={styles.historyPct}>{pct}%</span>
                      </div>
                      <div className={styles.track}>
                        <div
                          className={`${styles.fill} ${fillTone}`}
                          style={{ width: `${Math.max(6, pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className={styles.porcelainCard}>
            <div className={styles.cardHeader}>
              <div>
                <h2 className={styles.cardTitle}>Độ bền trí nhớ FSRS</h2>
                <p className={styles.cardSubtitle}>
                  Phân bố {metrics.srsTotal} thẻ ghi nhớ trong kho SRS
                </p>
              </div>
              <span className={styles.luminousCircle} aria-hidden="true">
                <Brain size={18} weight="regular" />
              </span>
            </div>

            <div className={styles.srsGrid}>
              <div className={styles.srsStatBox}>
                <span className={styles.srsNum}>{metrics.srsBreakdown.newCount}</span>
                <span className={styles.srsLabel}>Thẻ mới</span>
              </div>
              <div className={styles.srsStatBox}>
                <span className={styles.srsNum}>{metrics.srsBreakdown.learningCount}</span>
                <span className={styles.srsLabel}>Đang ghi nhớ</span>
              </div>
              <div className={styles.srsStatBox}>
                <span className={styles.srsNum}>{metrics.srsBreakdown.reviewCount}</span>
                <span className={styles.srsLabel}>Ôn định dài hạn</span>
              </div>
            </div>

            <button
              type="button"
              className={styles.coupledBtn}
              onClick={() => navigate('/review')}
            >
              <span>Đi tới trung tâm ôn tập SRS</span>
              <span className={styles.coupledCircle} aria-hidden="true">
                <ArrowRight size={15} weight="bold" />
              </span>
            </button>
          </section>
        </motion.div>
      </motion.div>
    </ContentLayout>
  );
}
