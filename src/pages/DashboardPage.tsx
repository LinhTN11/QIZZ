import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  Clock,
  Compass,
  Lightning,
  Plus,
} from '@phosphor-icons/react';
import { useAuthStore } from '@/stores/authStore';
import { useSRSStore } from '@/stores/srsStore';
import { quizRepository } from '@/data/repositories/quizRepository';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { QuizAttempt, QuizSet } from '@/types/models';
import { resolveAttemptQuizTitles } from '@/utils/quizTitleResolver';
import { staggerContainerVariants, staggerItemVariants } from '@/styles/motion';
import styles from './DashboardPage.module.css';

interface DashboardStats {
  quizSetCount: number;
  totalAttempts: number;
  averageScore: number;
  averageTimeSpent: number;
}

interface WeekDayItem {
  dayLabel: string;
  dayNumber: number;
  active: boolean;
  isToday: boolean;
  isFuture: boolean;
}

type AttemptWithTitle = QuizAttempt & { quiz_title: string };

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;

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
  const [quizSets, setQuizSets] = useState<QuizSet[]>([]);
  const [streak, setStreak] = useState(0);
  const [weekStatus, setWeekStatus] = useState<WeekDayItem[]>([]);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const loadDashboardData = async (silent = false) => {
      try {
        if (!silent) {
          setIsLoading(true);
          void fetchDueCards(userId);
        }

        const loadedQuizSets = await quizRepository.listByUser(userId);
        if (!active) return;
        setQuizSets(loadedQuizSets.filter((q) => !q.parent_quiz_id));

        const allAttempts = await attemptRepository.listAllAttempts(userId);
        if (!active) return;
        const completedAttempts = allAttempts.filter((a) => a.completed_at !== null);

        let averageScore = 0;
        let averageTimeSpent = 0;

        if (completedAttempts.length > 0) {
          const totalScore = completedAttempts.reduce((acc, a) => acc + a.score, 0);
          averageScore = totalScore / completedAttempts.length;

          const totalTime = completedAttempts.reduce((acc, a) => acc + a.time_spent_seconds, 0);
          averageTimeSpent = totalTime / completedAttempts.length;
        }

        setStats({
          quizSetCount: loadedQuizSets.length,
          totalAttempts: allAttempts.length,
          averageScore,
          averageTimeSpent,
        });

        const recent = await attemptRepository.listRecentAttemptsWithQuizTitle(userId, 8, true);
        const resolvedRecent = await resolveAttemptQuizTitles(recent);
        if (!active) return;
        setRecentAttempts(resolvedRecent.filter((a) => a.completed_at !== null));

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

        const weekStatusList: WeekDayItem[] = [];
        const dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
        const todayDay = today.getDay();
        const mondayOffset = todayDay === 0 ? -6 : 1 - todayDay;

        for (let i = 0; i < 7; i++) {
          const d = new Date(today);
          d.setDate(today.getDate() + mondayOffset + i);
          const dateStr = getLocalDateStr(d);

          const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
          const startOfD = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

          weekStatusList.push({
            dayLabel: dayLabels[i],
            dayNumber: d.getDate(),
            active: attemptDates.has(dateStr),
            isToday: dateStr === todayStr,
            isFuture: startOfD > startOfToday,
          });
        }

        setStreak(currentStreak);
        setWeekStatus(weekStatusList);
      } catch (err) {
        console.error('Failed to load dashboard data:', err);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void useAuthStore.getState().refreshProfile();
    void loadDashboardData(false);
    const handleSynced = () => void loadDashboardData(true);
    window.addEventListener('qizz:data-synced', handleSynced);
    return () => {
      active = false;
      window.removeEventListener('qizz:data-synced', handleSynced);
    };
  }, [userId, fetchDueCards]);

  const dateReadout = useMemo(() => {
    const now = new Date();
    const dayNum = String(now.getDate()).padStart(2, '0');
    const rawWeekday = now.toLocaleDateString('vi-VN', { weekday: 'long' });
    const weekday = rawWeekday.charAt(0).toUpperCase() + rawWeekday.slice(1);
    const monthNum = now.getMonth() + 1;
    return {
      dayNum,
      weekday,
      monthLabel: `Tháng ${monthNum}`,
    };
  }, []);

  const sparkline = useMemo(() => {
    const scores =
      recentAttempts.length >= 2
        ? [...recentAttempts].reverse().map((a) => Math.max(8, Math.min(100, Math.round(a.score))))
        : recentAttempts.length === 1
        ? [Math.round(recentAttempts[0].score * 0.78), Math.round(recentAttempts[0].score)]
        : [38, 52, 46, 74, 68];

    const w = 240;
    const h = 84;
    const padX = 12;
    const padY = 14;
    const step = (w - padX * 2) / Math.max(1, scores.length - 1);

    const rawMin = Math.min(...scores);
    const rawMax = Math.max(...scores);
    const domainMin = Math.max(0, rawMin - 14);
    const domainMax = Math.min(100, rawMax + 10);
    const span = Math.max(20, domainMax - domainMin);

    const points = scores.map((val, idx) => ({
      x: padX + idx * step,
      y: padY + ((domainMax - val) / span) * (h - padY * 2),
    }));

    let pathD = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      pathD += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }

    const lastPt = points[points.length - 1];
    const areaD = `${pathD} L ${lastPt.x.toFixed(1)} ${h} L ${points[0].x.toFixed(1)} ${h} Z`;

    const peakPt = points.reduce((best, p) => (p.y < best.y ? p : best), points[0]);
    const peakPct = Math.min(80, Math.max(20, (peakPt.x / w) * 100));
    return { pathD, areaD, peakPt, peakPct };
  }, [recentAttempts]);

  const formatDurationDisplay = (seconds: number) => {
    const rounded = Math.max(0, Math.round(seconds));
    if (rounded >= 60) {
      return { value: String(Math.round(rounded / 60)), unit: 'phút' };
    }
    return { value: String(rounded), unit: 'giây' };
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.bentoGrid}>
          <div className={`${styles.skeletonHero} skeleton`} />
          <div className={`${styles.skeletonWeek} skeleton`} />
          <div className={`${styles.skeletonRoadmap} skeleton`} />
          <div className={`${styles.skeletonCol} skeleton`} />
          <div className={`${styles.skeletonCol} skeleton`} />
        </div>
      </div>
    );
  }

  const displayName = user?.display_name || user?.email || 'Học viên';
  const avatarInitial = displayName.charAt(0).toUpperCase();
  const avgScoreRounded = Math.round(stats.averageScore);
  const durationDisplay = formatDurationDisplay(stats.averageTimeSpent);
  const roadmapItems = recentAttempts.slice(0, 4);

  return (
    <motion.div
      className={styles.container}
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
    >
      <div className={styles.bentoGrid}>
        {/* Tile A: Luminous Chartreuse Focal Tile */}
        <motion.section
          className={styles.heroTile}
          aria-label="Tâm điểm ôn luyện"
          variants={staggerItemVariants}
        >
          <div className={styles.heroTopRow}>
            <div className={styles.identityCluster}>
              <div className={styles.avatarCircle} aria-hidden="true">
                {user?.avatar_url ? (
                  <img src={user.avatar_url} alt={displayName} className={styles.avatarImg} />
                ) : (
                  avatarInitial
                )}
              </div>
              <div className={styles.identityText}>
                <span className={styles.identityName}>{displayName}</span>
                <span className={styles.identityRole}>Không gian học tập</span>
              </div>
            </div>

            <div className={styles.heroCircles}>
              <button
                type="button"
                className={styles.whiteCircleBtn}
                onClick={() => navigate('/quizzes/create')}
                aria-label="Tạo bộ đề mới"
                title="Tạo bộ đề mới"
              >
                <Plus size={18} weight="regular" aria-hidden="true" />
              </button>
              <button
                type="button"
                className={styles.whiteCircleBtn}
                onClick={() => navigate('/pk')}
                aria-label="Mở đấu trường PK"
                title="Đấu trường PK"
              >
                <Lightning size={18} weight="regular" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className={styles.heroBody}>
            <h1 className={styles.heroTitle}>
              {dueCount > 0 ? `${dueCount} thẻ cần ôn tập` : 'Sẵn sàng cho phiên mới'}
            </h1>
            <p className={styles.heroMeta}>
              Kho lưu trữ: {stats.quizSetCount} bộ câu hỏi
            </p>

            <div className={styles.heroProgressBlock}>
              <div className={styles.heroProgressTrack} aria-hidden="true">
                <div
                  className={styles.heroProgressFill}
                  style={{ width: `${Math.max(8, Math.min(100, avgScoreRounded))}%` }}
                />
              </div>
              <div className={styles.heroProgressLabels}>
                <span>Độ chính xác tích lũy</span>
                <span className={styles.tabularNum}>{avgScoreRounded}%</span>
              </div>
            </div>
          </div>

          <div className={styles.heroFooter}>
            <button
              type="button"
              className={styles.frostedActionPill}
              onClick={() => navigate(dueCount > 0 ? '/review' : '/quizzes')}
            >
              <span>{dueCount > 0 ? 'Bắt đầu ôn tập FSRS' : 'Chọn bộ đề luyện tập'}</span>
              <ArrowRight size={15} weight="regular" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.obsidianSendBtn}
              onClick={() => navigate('/quizzes')}
              aria-label="Mở thư viện bộ đề"
              title="Thư viện bộ đề"
            >
              <ArrowUpRight size={18} weight="regular" aria-hidden="true" />
            </button>
          </div>
        </motion.section>

        {/* Tile B: Editorial Weekly Cadence (Porcelain) */}
        <motion.section
          className={styles.weekTile}
          aria-label="Nhịp độ học tập theo tuần"
          variants={staggerItemVariants}
        >
          <div className={styles.weekHeader}>
            <div>
              <h2 className={styles.tileHeadline}>Nhịp độ học tập</h2>
              <p className={styles.weekSubline}>
                <CalendarCheck size={15} weight="regular" aria-hidden="true" />
                <span>
                  {streak} ngày liên tiếp · {stats.totalAttempts} lượt làm bài
                </span>
              </p>
            </div>
            <span className={styles.monthPill}>{dateReadout.monthLabel}</span>
          </div>

          <div className={styles.weekCapsulesGrid}>
            {weekStatus.map((day, idx) => (
              <div key={idx} className={styles.weekCapsuleCol}>
                <div
                  className={`${styles.weekCapsule} ${day.isToday ? styles.weekCapsuleToday : ''} ${
                    day.active && !day.isToday ? styles.weekCapsuleActive : ''
                  } ${day.isFuture ? styles.weekCapsuleFuture : ''}`}
                  title={day.active ? 'Có hoạt động học tập' : 'Chưa ghi nhận phiên học'}
                >
                  <span className={styles.capsuleNumber}>{day.dayNumber}</span>
                  <span className={styles.capsuleDay}>{day.dayLabel}</span>
                </div>
                <span
                  className={`${styles.timelineDot} ${day.isToday ? styles.timelineDotToday : ''} ${
                    day.active && !day.isToday ? styles.timelineDotActive : ''
                  }`}
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
        </motion.section>

        {/* Tile C: Progression Roadmap (Porcelain, Bottom-Left 6 cols) */}
        <motion.section
          className={styles.roadmapTile}
          aria-label="Lộ trình gần đây"
          variants={staggerItemVariants}
        >
          <div className={styles.roadmapHeader}>
            <h2 className={styles.tileHeadline}>Lộ trình gần đây</h2>
            <button
              type="button"
              className={styles.obsidianPillBtn}
              onClick={() => navigate('/quizzes/create')}
            >
              <Plus size={14} weight="bold" aria-hidden="true" />
              <span>Tạo bộ đề</span>
            </button>
          </div>

          {roadmapItems.length > 0 ? (
            <div className={styles.roadmapList}>
              {roadmapItems.map((attempt, idx) => {
                const pct = Math.max(0, Math.min(100, Math.round(attempt.score)));
                const barWidth = Math.max(38, pct);
                const toneClass =
                  idx % 3 === 0
                    ? styles.barMineral
                    : idx % 3 === 1
                    ? styles.barStone
                    : styles.barLuminous;

                return (
                  <button
                    key={attempt.id}
                    type="button"
                    className={styles.roadmapTrack}
                    onClick={() => navigate(`/quiz/results/${attempt.id}`)}
                  >
                    <div
                      className={`${styles.roadmapFill} ${toneClass}`}
                      style={{ width: `${barWidth}%` }}
                    >
                      <span className={styles.roadmapTitle}>{attempt.quiz_title}</span>
                      <span className={styles.roadmapPct}>{pct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : quizSets.length > 0 ? (
            <div className={styles.roadmapList}>
              {quizSets.slice(0, 3).map((quiz, idx) => {
                const toneClass =
                  idx === 0 ? styles.barLuminous : idx === 1 ? styles.barMineral : styles.barStone;
                return (
                  <button
                    key={quiz.id}
                    type="button"
                    className={styles.roadmapTrack}
                    onClick={() => navigate(`/quizzes/${quiz.id}`)}
                  >
                    <div
                      className={`${styles.roadmapFill} ${toneClass}`}
                      style={{ width: `${Math.max(46, 86 - idx * 14)}%` }}
                    >
                      <span className={styles.roadmapTitle}>{quiz.title}</span>
                      <span className={styles.roadmapPct}>{quiz.question_count} câu</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyRoadmap}>
              <p>Chưa có lượt làm bài nào. Tạo bộ câu hỏi đầu tiên để theo dõi tiến trình.</p>
              <button
                type="button"
                className={styles.frostedInsetBtn}
                onClick={() => navigate('/quizzes')}
              >
                <span>Mở thư viện bộ đề</span>
                <ArrowRight size={14} weight="regular" aria-hidden="true" />
              </button>
            </div>
          )}
        </motion.section>

        {/* Column D: Date Capsule + Matte Obsidian Efficiency Sparkline (3 cols) */}
        <motion.div className={styles.stackCol} variants={staggerItemVariants}>
          <div className={styles.dateCapsuleTile}>
            <div className={styles.dateCircle}>{dateReadout.dayNum}</div>
            <div className={styles.dateCaption}>
              <span className={styles.dateCaptionMain}>{dateReadout.weekday},</span>
              <span className={styles.dateCaptionSub}>{dateReadout.monthLabel}</span>
            </div>
          </div>

          <section
            className={styles.obsidianTile}
            aria-label="Hiệu suất ghi nhớ"
            onClick={() => navigate('/statistics')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate('/statistics');
              }
            }}
          >
            <div className={styles.obsidianTop}>
              <span className={styles.obsidianTitle}>Hiệu suất</span>
              <span className={styles.obsidianSub}>Điểm trung bình</span>
            </div>

            <div className={styles.sparklineStage}>
              <span
                className={styles.peakPill}
                style={{ left: `${sparkline.peakPct}%` }}
              >
                {avgScoreRounded}%
              </span>
              <svg
                viewBox="0 0 240 84"
                className={styles.sparklineSvg}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="qizzEfficiencyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#DFF866" stopOpacity="0.30" />
                    <stop offset="100%" stopColor="#DFF866" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path d={sparkline.areaD} fill="url(#qizzEfficiencyGrad)" />
                <path
                  d={sparkline.pathD}
                  fill="none"
                  stroke="#DFF866"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <circle
                  cx={sparkline.peakPt.x}
                  cy={sparkline.peakPt.y}
                  r="4.5"
                  fill="#0A0C0B"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                />
              </svg>
            </div>
          </section>
        </motion.div>

        {/* Column E: Mineral Olive-Sage Time Tile + Shortcuts Tile (3 cols) */}
        <motion.div className={styles.stackCol} variants={staggerItemVariants}>
          <section className={styles.mineralTile} aria-label="Thời gian làm bài trung bình">
            <div className={styles.mineralTop}>
              <span className={styles.mineralCircleIcon} aria-hidden="true">
                <Clock size={18} weight="regular" />
              </span>
              <span className={styles.mineralLabel}>Thời gian trung bình mỗi phiên</span>
            </div>
            <div className={styles.mineralReadout}>
              <span className={styles.mineralValue}>{durationDisplay.value}</span>
              <span className={styles.mineralUnit}>{durationDisplay.unit}</span>
            </div>
          </section>

          <section className={styles.shortcutsTile} aria-label="Lối tắt điều hướng">
            <div className={styles.shortcutsTop}>
              <span className={styles.luminousCircleBadge} aria-hidden="true">
                <ArrowUpRight size={17} weight="regular" />
              </span>
              <span className={styles.shortcutsHeading}>Khám phá &amp; Thi đấu</span>
            </div>
            <div className={styles.shortcutPills}>
              <button
                type="button"
                className={styles.shortcutPill}
                onClick={() => navigate('/explore')}
              >
                <Compass size={15} weight="regular" aria-hidden="true" />
                <span>Khám phá bộ đề</span>
              </button>
              <button
                type="button"
                className={styles.shortcutPill}
                onClick={() => navigate('/pk')}
              >
                <Lightning size={15} weight="regular" aria-hidden="true" />
                <span>Đấu trường PK</span>
              </button>
            </div>
          </section>
        </motion.div>
      </div>
    </motion.div>
  );
}
