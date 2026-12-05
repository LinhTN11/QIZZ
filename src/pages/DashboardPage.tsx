import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  BellRinging,
  BookOpenText,
  Books,
  Brain,
  Check,
  Clock,
  Compass,
  Fire,
  Lightning,
  PlayCircle,
  Plus,
  Target,
} from '@phosphor-icons/react';
import { useAuthStore } from '@/stores/authStore';
import { useSRSStore } from '@/stores/srsStore';
import { quizRepository } from '@/data/repositories/quizRepository';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { QuizAttempt } from '@/types/models';
import { staggerContainerVariants, staggerItemVariants } from '@/styles/motion';
import styles from './DashboardPage.module.css';

interface DashboardStats {
  quizSetCount: number;
  totalAttempts: number;
  averageScore: number;
  averageTimeSpent: number;
}

type AttemptWithTitle = QuizAttempt & { quiz_title: string };

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const dueCount = useSRSStore((state) => state.dueCount);
  const fetchDueCards = useSRSStore((state) => state.fetchDueCards);

  const [isLoading, setIsLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({
    quizSetCount: 0,
    totalAttempts: 0,
    averageScore: 0,
    averageTimeSpent: 0,
  });
  const [recentAttempts, setRecentAttempts] = useState<AttemptWithTitle[]>([]);
  const [streak, setStreak] = useState(0);
  const [weekStatus, setWeekStatus] = useState<
    { dayLabel: string; active: boolean; isToday: boolean; isFuture: boolean }[]
  >([]);

  useEffect(() => {
    if (!user) return;

    const loadDashboardData = async () => {
      try {
        setIsLoading(true);
        void fetchDueCards(user.id);

        const quizSets = await quizRepository.listByUser(user.id);
        const quizSetCount = quizSets.length;

        const allAttempts = await attemptRepository.listAllAttempts(user.id);
        const completedAttempts = allAttempts.filter((a) => a.completed_at !== null);
        const totalAttempts = allAttempts.length;

        let averageScore = 0;
        let averageTimeSpent = 0;

        if (completedAttempts.length > 0) {
          const totalScore = completedAttempts.reduce((acc, a) => acc + a.score, 0);
          averageScore = totalScore / completedAttempts.length;

          const totalTime = completedAttempts.reduce((acc, a) => acc + a.time_spent_seconds, 0);
          averageTimeSpent = totalTime / completedAttempts.length;
        }

        setStats({
          quizSetCount,
          totalAttempts,
          averageScore,
          averageTimeSpent,
        });

        const recent = await attemptRepository.listRecentAttemptsWithQuizTitle(user.id, 5);
        setRecentAttempts(recent);

        const getLocalDateStr = (date: Date) => {
          const y = date.getFullYear();
          const m = String(date.getMonth() + 1).padStart(2, '0');
          const d = String(date.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        };

        const attemptDates = new Set(allAttempts.map((a) => getLocalDateStr(new Date(a.started_at))));

        let currentStreak = 0;
        const today = new Date();
        const todayStr = getLocalDateStr(today);

        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = getLocalDateStr(yesterday);

        const checkDate = new Date(today);
        if (attemptDates.has(todayStr)) {
          while (attemptDates.has(getLocalDateStr(checkDate))) {
            currentStreak++;
            checkDate.setDate(checkDate.getDate() - 1);
          }
        } else if (attemptDates.has(yesterdayStr)) {
          checkDate.setDate(checkDate.getDate() - 1);
          while (attemptDates.has(getLocalDateStr(checkDate))) {
            currentStreak++;
            checkDate.setDate(checkDate.getDate() - 1);
          }
        }

        const weekStatusList = [];
        const dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
        const todayDay = today.getDay();
        const mondayOffset = todayDay === 0 ? -6 : 1 - todayDay;

        for (let i = 0; i < 7; i++) {
          const d = new Date(today);
          d.setDate(today.getDate() + mondayOffset + i);
          const dateStr = getLocalDateStr(d);

          const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
          const startOfD = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
          const isFuture = startOfD > startOfToday;

          weekStatusList.push({
            dayLabel: dayLabels[i],
            active: attemptDates.has(dateStr),
            isToday: dateStr === todayStr,
            isFuture,
          });
        }

        setStreak(currentStreak);
        setWeekStatus(weekStatusList);
      } catch (err) {
        console.error('Failed to load dashboard data:', err);
      } finally {
        setIsLoading(false);
      }
    };

    void loadDashboardData();
    const handleSynced = () => void loadDashboardData();
    window.addEventListener('qizz:data-synced', handleSynced);
    return () => window.removeEventListener('qizz:data-synced', handleSynced);
  }, [user, fetchDueCards]);

  const getGreeting = () => {
    const hours = new Date().getHours();
    if (hours < 12) return 'Chào buổi sáng';
    if (hours < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
  };

  const todayFormatted = new Date().toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

  const formatRelativeTime = (isoString: string) => {
    const date = new Date(isoString);
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (seconds < 60) return 'Vừa xong';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} phút trước`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} giờ trước`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} ngày trước`;
    return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
  };

  const formatTimeSpent = (seconds: number) => {
    if (seconds < 60) return `${Math.round(seconds)}s`;
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
  };

  const getScoreBadgeClass = (score: number) => {
    if (score >= 80) return `${styles.attemptBadge} ${styles.badgeHigh}`;
    if (score >= 50) return `${styles.attemptBadge} ${styles.badgeMedium}`;
    return `${styles.attemptBadge} ${styles.badgeLow}`;
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingGrid}>
          <div className={`${styles.skeletonBanner} skeleton`} />
          <div className={styles.statsGrid}>
            <div className={`${styles.skeletonCard} skeleton`} />
            <div className={`${styles.skeletonCard} skeleton`} />
            <div className={`${styles.skeletonCard} skeleton`} />
            <div className={`${styles.skeletonCard} skeleton`} />
          </div>
        </div>
      </div>
    );
  }

  const displayName = user?.display_name || user?.email || 'Học viên';

  return (
    <motion.div
      className={styles.container}
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* Swiss Editorial Command Header */}
      <motion.section className={styles.commandHeader} variants={staggerItemVariants}>
        <div className={styles.commandAccentBar} aria-hidden="true" />
        <div className={styles.commandIdentity}>
          <span className={styles.dateMeta}>{todayFormatted}</span>
          <h1 className={styles.bannerTitle}>
            {getGreeting()}, {displayName}
          </h1>
          <p className={styles.bannerSubtitle}>
            Không gian ôn luyện tập trung. Chia nhỏ lộ trình, ghi nhớ chủ động theo chu kỳ FSRS.
          </p>
        </div>

        <div className={styles.focusModule}>
          {dueCount > 0 ? (
            <div className={styles.srsFocusActive}>
              <div className={styles.srsFocusTop}>
                <BellRinging size={16} weight="duotone" className={styles.srsIcon} aria-hidden="true" />
                <span className={styles.srsLabel}>Ôn tập đến hạn</span>
              </div>
              <div className={styles.srsCountRow}>
                <strong className={styles.srsNumber}>{dueCount}</strong>
                <span className={styles.srsUnit}>thẻ cần củng cố</span>
              </div>
              <button
                type="button"
                className={styles.primaryPillBtn}
                onClick={() => navigate('/review')}
              >
                <span>Ôn tập ngay</span>
                <span className={styles.btnCircleIcon}>
                  <ArrowRight size={13} weight="bold" aria-hidden="true" />
                </span>
              </button>
            </div>
          ) : (
            <div className={styles.srsFocusCalm}>
              <div className={styles.srsFocusTop}>
                <Brain size={16} weight="duotone" className={styles.calmIcon} aria-hidden="true" />
                <span className={styles.srsLabel}>Trạng thái ghi nhớ</span>
              </div>
              <p className={styles.calmText}>Đã hoàn tất toàn bộ thẻ đến hạn hôm nay.</p>
              <button
                type="button"
                className={styles.secondaryPillBtn}
                onClick={() => navigate('/quizzes')}
              >
                <span>Mở thư viện bộ đề</span>
                <ArrowRight size={13} weight="bold" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </motion.section>

      {/* 4-Column KPI Strip */}
      <motion.section
        className={styles.statsGrid}
        aria-label="Thống kê học tập"
        variants={staggerItemVariants}
      >
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Bộ câu hỏi</span>
            <Books size={18} weight="duotone" className={styles.statIconAccent} aria-hidden="true" />
          </div>
          <span className={styles.statVal}>{stats.quizSetCount}</span>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Lượt làm bài</span>
            <PlayCircle size={18} weight="duotone" className={styles.statIconSuccess} aria-hidden="true" />
          </div>
          <span className={styles.statVal}>{stats.totalAttempts}</span>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Điểm trung bình</span>
            <Target size={18} weight="duotone" className={styles.statIconWarning} aria-hidden="true" />
          </div>
          <span className={styles.statVal}>{Math.round(stats.averageScore)}%</span>
        </div>

        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Thời gian trung bình</span>
            <Clock size={18} weight="duotone" className={styles.statIconNeutral} aria-hidden="true" />
          </div>
          <span className={styles.statVal}>{formatTimeSpent(stats.averageTimeSpent)}</span>
        </div>
      </motion.section>

      {/* Main 2-Column Asymmetric Content Grid */}
      <div className={styles.contentLayout}>
        {/* Left: Recent Activity */}
        <motion.section
          className={styles.sectionCard}
          aria-label="Hoạt động gần đây"
          variants={staggerItemVariants}
        >
          <div className={styles.sectionHeaderRow}>
            <h2 className={styles.sectionTitle}>Hoạt động gần đây</h2>
            {recentAttempts.length > 0 && (
              <span className={styles.sectionCount}>{recentAttempts.length} phiên gần nhất</span>
            )}
          </div>

          {recentAttempts.length === 0 ? (
            <div className={styles.emptyStateContainer}>
              <div className={styles.emptyIconBox}>
                <BookOpenText size={24} weight="duotone" aria-hidden="true" />
              </div>
              <p className={styles.emptyState}>
                Chưa có lượt làm bài nào. Chọn một bộ câu hỏi để bắt đầu phiên luyện tập đầu tiên.
              </p>
              <button
                type="button"
                className={styles.secondaryPillBtn}
                onClick={() => navigate('/quizzes')}
              >
                <span>Chọn bộ đề</span>
                <ArrowRight size={13} weight="bold" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className={styles.attemptsList}>
              {recentAttempts.map((attempt) => (
                <button
                  key={attempt.id}
                  type="button"
                  className={styles.attemptRow}
                  onClick={() => navigate(`/quiz/results/${attempt.id}`)}
                >
                  <div className={styles.attemptInfo}>
                    <span className={styles.attemptTitle}>{attempt.quiz_title}</span>
                    <span className={styles.attemptMeta}>
                      <span>{formatTimeSpent(attempt.time_spent_seconds)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(attempt.started_at)}</span>
                    </span>
                  </div>
                  <div className={styles.attemptRight}>
                    <span className={getScoreBadgeClass(attempt.score)}>
                      {Math.round(attempt.score)}%
                    </span>
                    <ArrowUpRight size={14} weight="bold" className={styles.rowArrow} aria-hidden="true" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </motion.section>

        {/* Right Column: Cadence + Quick Actions */}
        <div className={styles.sidebarColumn}>
          <motion.section
            className={styles.sectionCard}
            aria-label="Nhịp độ học tập"
            variants={staggerItemVariants}
          >
            <div className={styles.sectionHeaderRow}>
              <h2 className={styles.sectionTitle}>Nhịp độ học tập</h2>
              <Fire size={18} weight="duotone" className={styles.streakIcon} aria-hidden="true" />
            </div>

            <div className={styles.streakSummary}>
              <span className={styles.streakCount}>{streak}</span>
              <span className={styles.streakLabel}>ngày liên tiếp</span>
            </div>
            <p className={styles.streakHint}>
              {streak > 0
                ? 'Duy trì nhịp độ hằng ngày giúp tăng độ bền trí nhớ dài hạn.'
                : 'Hoàn thành một phiên làm bài hôm nay để khởi tạo chuỗi ngày học.'}
            </p>

            <div className={styles.weekStreakRow}>
              {weekStatus.map((day, idx) => (
                <div
                  key={idx}
                  className={`${styles.weekDayBubble} ${day.active ? styles.dayActive : ''} ${
                    day.isToday ? styles.dayToday : ''
                  } ${day.isFuture ? styles.dayFuture : ''}`}
                  title={day.active ? 'Đã hoàn thành bài ôn tập' : 'Chưa ôn tập'}
                >
                  <span className={styles.weekDayLabel}>{day.dayLabel}</span>
                  <div className={styles.weekDayStatusIndicator}>
                    {day.active ? (
                      <Check size={13} weight="bold" aria-hidden="true" />
                    ) : (
                      <span className={styles.emptyDayDash} aria-hidden="true" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </motion.section>

          <motion.section
            className={styles.sectionCard}
            aria-label="Thao tác nhanh"
            variants={staggerItemVariants}
          >
            <div className={styles.sectionHeaderRow}>
              <h2 className={styles.sectionTitle}>Thao tác nhanh</h2>
            </div>
            <div className={styles.quickActionsGrid}>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/quizzes/create')}
              >
                <span className={styles.actionIcon}>
                  <Plus size={17} weight="bold" aria-hidden="true" />
                </span>
                <div className={styles.actionCopy}>
                  <div className={styles.actionTitle}>Tạo bộ đề mới</div>
                  <div className={styles.actionDesc}>Biên soạn câu hỏi & đáp án</div>
                </div>
                <ArrowUpRight size={15} weight="bold" className={styles.actionArrow} aria-hidden="true" />
              </button>

              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/explore')}
              >
                <span className={styles.actionIcon}>
                  <Compass size={17} weight="duotone" aria-hidden="true" />
                </span>
                <div className={styles.actionCopy}>
                  <div className={styles.actionTitle}>Khám phá bộ đề</div>
                  <div className={styles.actionDesc}>Tìm kiếm & lưu từ cộng đồng</div>
                </div>
                <ArrowUpRight size={15} weight="bold" className={styles.actionArrow} aria-hidden="true" />
              </button>

              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/pk')}
              >
                <span className={styles.actionIcon}>
                  <Lightning size={17} weight="duotone" aria-hidden="true" />
                </span>
                <div className={styles.actionCopy}>
                  <div className={styles.actionTitle}>Đấu PK 1v1 & Nhóm</div>
                  <div className={styles.actionDesc}>Thi đấu phản xạ thời gian thực</div>
                </div>
                <ArrowUpRight size={15} weight="bold" className={styles.actionArrow} aria-hidden="true" />
              </button>

              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/review')}
              >
                <span className={styles.actionIcon}>
                  <Brain size={17} weight="duotone" aria-hidden="true" />
                </span>
                <div className={styles.actionCopy}>
                  <div className={styles.actionTitle}>Ôn tập ngắt quãng</div>
                  <div className={styles.actionDesc}>Thuật toán ghi nhớ FSRS</div>
                </div>
                <ArrowUpRight size={15} weight="bold" className={styles.actionArrow} aria-hidden="true" />
              </button>
            </div>
          </motion.section>
        </div>
      </div>
    </motion.div>
  );
}
