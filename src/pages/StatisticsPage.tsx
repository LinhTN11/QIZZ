import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { ArrowRight, Brain, ChartBar, CheckCircle, Clock, Sword, Trophy } from '@phosphor-icons/react';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { FSRSChart } from '@/components/srs/FSRSChart';
import { firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { pkHistoryRepository } from '@/data/repositories/pkHistoryRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import { srsRepository } from '@/data/repositories/srsRepository';
import { useAuthStore } from '@/stores/authStore';
import { staggerContainerVariants, staggerItemVariants } from '@/styles/motion';
import { FSRSCardState, QuizAttempt, QuizSet, SRSCard } from '@/types/models';
import { PKMatchHistoryItem } from '@/types/pk';
import { resolveAttemptQuizTitles } from '@/utils/quizTitleResolver';
import styles from './StatisticsPage.module.css';

type AttemptWithTitle = QuizAttempt & { quiz_title: string };

export function StatisticsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;

  const [isLoading, setIsLoading] = useState(true);
  const [quizSets, setQuizSets] = useState<QuizSet[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [recentAttempts, setRecentAttempts] = useState<AttemptWithTitle[]>([]);
  const [srsCards, setSrsCards] = useState<SRSCard[]>([]);
  const [pkHistory, setPkHistory] = useState<PKMatchHistoryItem[]>([]);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const load = async (silent = false) => {
      try {
        if (!silent) setIsLoading(true);
        const [quizzesRes, attemptsRes, recentRes, cardsRes, pkRes] = await Promise.allSettled([
          quizRepository.listByUser(userId),
          attemptRepository.listAllAttempts(userId),
          attemptRepository.listRecentAttemptsWithQuizTitle(userId, 8, true),
          srsRepository.listAll(userId),
          pkHistoryRepository.listByUser(userId, 30),
        ]);

        if (!active) return;

        if (quizzesRes.status === 'fulfilled') {
          setQuizSets(quizzesRes.value);
        }
        if (attemptsRes.status === 'fulfilled') {
          setAttempts(attemptsRes.value);
        }
        if (recentRes.status === 'fulfilled') {
          const resolvedRecent = await resolveAttemptQuizTitles(recentRes.value);
          if (active) setRecentAttempts(resolvedRecent);
        }
        if (pkRes.status === 'fulfilled') {
          setPkHistory(pkRes.value);
        }

        let resolvedCards = cardsRes.status === 'fulfilled' ? cardsRes.value : [];
        if (resolvedCards.length === 0 && isFirebaseConfigured() && navigator.onLine) {
          try {
            const snap = await getDocs(
              query(collection(firestoreDb, 'qizz_srs_cards'), where('user_id', '==', userId)),
            );
            resolvedCards = snap.docs.map((d) => {
              const sd = d.data();
              return {
                id: d.id,
                user_id: String(sd.user_id || userId),
                question_id: String(sd.question_id || ''),
                quiz_set_id: String(sd.quiz_set_id || ''),
                stability: Number(sd.stability || 0),
                difficulty: Number(sd.difficulty || 5),
                elapsed_days: Number(sd.elapsed_days || 0),
                scheduled_days: Number(sd.scheduled_days || 0),
                reps: Number(sd.reps || 0),
                lapses: Number(sd.lapses || 0),
                state: Number(sd.state || 0) as FSRSCardState,
                last_review_at: typeof sd.last_review_at === 'string' ? sd.last_review_at : null,
                next_review_at: String(sd.next_review_at || ''),
                created_at: String(sd.created_at || ''),
                updated_at: String(sd.updated_at || ''),
              };
            });
          } catch (remoteErr) {
            console.error('Failed to fetch remote SRS cards fallback:', remoteErr);
          }
        }

        if (active) {
          setSrsCards(resolvedCards);
        }
      } catch (err) {
        console.error('Failed to load statistics:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void useAuthStore.getState().refreshProfile();
    void load(false);
    const handleSynced = () => void load(true);
    window.addEventListener('qizz:data-synced', handleSynced);
    return () => {
      active = false;
      window.removeEventListener('qizz:data-synced', handleSynced);
    };
  }, [userId]);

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

    const histWins = pkHistory.filter((m) => m.outcome === 'win').length;
    const histDraws = pkHistory.filter((m) => m.outcome === 'draw').length;
    const histLosses = pkHistory.filter((m) => m.outcome === 'loss').length;
    const pkWins = Math.max(user?.pk_wins ?? 0, histWins);
    const pkDraws = Math.max(user?.pk_draws ?? 0, histDraws);
    const pkLosses = Math.max(user?.pk_losses ?? 0, histLosses);
    const pkTotalMatches = pkWins + pkDraws + pkLosses;
    const pkWinRate = pkTotalMatches > 0 ? Math.round((pkWins / pkTotalMatches) * 100) : 0;

    return {
      deckCount: quizSets.length,
      totalAttempts,
      avgScore,
      bestScore,
      totalMinutes,
      totalQuestionsAnswered,
      srsTotal: srsCards.length,
      srsBreakdown,
      pkStats: {
        wins: pkWins,
        draws: pkDraws,
        losses: pkLosses,
        totalMatches: pkTotalMatches,
        winRate: pkWinRate,
      },
    };
  }, [attempts, quizSets.length, srsCards, pkHistory, user?.pk_wins, user?.pk_draws, user?.pk_losses]);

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

            <FSRSChart cards={srsCards} />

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

        {/* PK Arena Summary Strip */}
        <motion.section className={styles.porcelainCard} variants={staggerItemVariants}>
          <div className={styles.cardHeader}>
            <div>
              <h2 className={styles.cardTitle}>Thành tích đấu trường PK</h2>
              <p className={styles.cardSubtitle}>
                Tổng hợp {metrics.pkStats.totalMatches} trận đấu thời gian thực ({pkHistory.length} trận đã lưu gần đây)
              </p>
            </div>
            <button
              type="button"
              className={styles.pillLink}
              onClick={() => navigate('/pk')}
            >
              <Sword size={14} weight="regular" aria-hidden="true" />
              <span>Vào đấu trường PK</span>
              <ArrowRight size={14} weight="regular" aria-hidden="true" />
            </button>
          </div>

          <div className={styles.pkMetricsGrid}>
            <div className={styles.srsStatBox}>
              <span className={styles.srsNum}>{metrics.pkStats.totalMatches}</span>
              <span className={styles.srsLabel}>Tổng trận</span>
            </div>
            <div className={`${styles.srsStatBox} ${styles.pkWinBox}`}>
              <span className={styles.srsNum}>{metrics.pkStats.wins}</span>
              <span className={styles.srsLabel}>Thắng</span>
            </div>
            <div className={styles.srsStatBox}>
              <span className={styles.srsNum}>{metrics.pkStats.draws}</span>
              <span className={styles.srsLabel}>Hòa</span>
            </div>
            <div className={styles.srsStatBox}>
              <span className={styles.srsNum}>{metrics.pkStats.losses}</span>
              <span className={styles.srsLabel}>Thua</span>
            </div>
            <div className={styles.srsStatBox}>
              <span className={styles.srsNum}>{metrics.pkStats.winRate}%</span>
              <span className={styles.srsLabel}>Tỉ lệ thắng</span>
            </div>
          </div>
        </motion.section>
      </motion.div>
    </ContentLayout>
  );
}
