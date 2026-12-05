import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuthStore } from '@/stores/authStore';
import { useSRSStore } from '@/stores/srsStore';
import { quizRepository } from '@/data/repositories/quizRepository';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { QuizAttempt } from '@/types/models';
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
  const [weekStatus, setWeekStatus] = useState<{ dayLabel: string; active: boolean; isToday: boolean; isFuture: boolean }[]>([]);

  useEffect(() => {
    if (!user) return;

    const loadDashboardData = async () => {
      try {
        setIsLoading(true);
        // Load SRS due count
        void fetchDueCards(user.id);

        // Load quiz sets
        const quizSets = await quizRepository.listByUser(user.id);
        const quizSetCount = quizSets.length;

        // Load attempts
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

        // Load 5 recent attempts with quiz set titles
        const recent = await attemptRepository.listRecentAttemptsWithQuizTitle(user.id, 5);
        setRecentAttempts(recent);

        // Calculate Study Streak (local timezone-safe)
        const getLocalDateStr = (date: Date) => {
          const y = date.getFullYear();
          const m = String(date.getMonth() + 1).padStart(2, '0');
          const d = String(date.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        };

        const attemptDates = new Set(
          allAttempts.map((a) => getLocalDateStr(new Date(a.started_at)))
        );

        let currentStreak = 0;
        const today = new Date();
        const todayStr = getLocalDateStr(today);

        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = getLocalDateStr(yesterday);

        let checkDate = new Date(today);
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
        const todayDay = today.getDay(); // 0 is Sunday, 1 is Monday, etc.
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
    if (hours < 12) return 'Good Morning';
    if (hours < 18) return 'Good Afternoon';
    return 'Good Evening';
  };

  const formatRelativeTime = (isoString: string) => {
    const date = new Date(isoString);
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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
        <div style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)' }}>
          Loading dashboard data...
        </div>
      </div>
    );
  }

  const displayName = user?.display_name || user?.email || 'Learner';

  return (
    <div className={styles.container}>
      {/* Greeting Banner */}
      <section className={styles.banner}>
        {/* Animated clouds background */}
        <div className={styles.bannerClouds}>
          <svg className={styles.cloudOne} width="120" height="40" viewBox="0 0 120 40" fill="rgba(255, 255, 255, 0.12)">
            <path d="M20,30 Q30,15 45,20 Q55,5 75,12 Q90,10 100,25 Q110,25 105,35 L20,35 Z" />
          </svg>
          <svg className={styles.cloudTwo} width="80" height="30" viewBox="0 0 80 30" fill="rgba(255, 255, 255, 0.1)">
            <path d="M10,22 Q18,10 30,15 Q38,5 50,10 Q60,8 68,18 Q75,18 72,25 L10,25 Z" />
          </svg>
        </div>

        <div className={styles.bannerContent}>
          <h1 className={styles.bannerTitle}>
            {getGreeting()}, {displayName}!
          </h1>
          <p className={styles.bannerSubtitle}>
            Welcome back to QIZZ. What would you like to master today?
          </p>

          {dueCount > 0 && (
            <div className={styles.bannerActions}>
              <div className={styles.srsCta}>
                <span className={styles.srsCtaText}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: '6px' }}>
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
                    <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
                  </svg>
                  You have{" "}<strong>{dueCount}</strong>{" "}review card{dueCount > 1 ? 's' : ''} due!
                </span>
                <button
                  type="button"
                  className={styles.srsCtaBtn}
                  onClick={() => navigate('/review')}
                >
                  Review Now
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Mascot Column */}
        <div className={styles.mascotContainer}>
          <svg className={styles.mascotSvg} width="160" height="160" viewBox="0 0 160 160">
            {/* Sparkles */}
            <polygon className={styles.sparkleOne} points="30,40 33,47 40,50 33,53 30,60 27,53 20,50 27,47" fill="#fef08a" />
            <polygon className={styles.sparkleTwo} points="135,115 137,120 142,122 137,124 135,129 133,124 128,122 133,120" fill="#fef08a" />

            {/* Mascot Legs/Feet */}
            <path d="M60 138 Q65 146 70 138" fill="none" stroke="#f97316" strokeWidth="4" strokeLinecap="round"/>
            <path d="M90 138 Q95 146 100 138" fill="none" stroke="#f97316" strokeWidth="4" strokeLinecap="round"/>
            
            {/* Mascot Body group for floating */}
            <g className={styles.mascotBody}>
              {/* Ears / Feather tufts */}
              <polygon points="45,55 35,35 60,45" fill="#06b6d4" />
              <polygon points="115,55 125,35 100,45" fill="#06b6d4" />

              {/* Main Body */}
              <ellipse cx="80" cy="95" rx="46" ry="50" fill="#06b6d4" />
              
              {/* Belly */}
              <ellipse cx="80" cy="105" rx="30" ry="34" fill="#e0f2fe" />
              
              {/* Belly feather detail */}
              <path d="M72 100 Q80 108 88 100" fill="none" stroke="#bae6fd" strokeWidth="3" strokeLinecap="round" />
              <path d="M72 112 Q80 120 88 112" fill="none" stroke="#bae6fd" strokeWidth="3" strokeLinecap="round" />

              {/* Left Eye */}
              <circle cx="58" cy="78" r="16" fill="#ffffff" />
              {/* Right Eye */}
              <circle cx="102" cy="78" r="16" fill="#ffffff" />
              
              {/* Animated Eyes Group */}
              <g className={styles.mascotEyes}>
                {/* Pupils */}
                <circle cx="58" cy="78" r="7" fill="#1e293b" />
                <circle cx="102" cy="78" r="7" fill="#1e293b" />
                
                {/* Highlights */}
                <circle cx="56" cy="75" r="2.5" fill="#ffffff" />
                <circle cx="100" cy="75" r="2.5" fill="#ffffff" />
              </g>
              
              {/* Cute cheeks */}
              <circle cx="44" cy="90" r="5" fill="#f43f5e" opacity="0.4" />
              <circle cx="116" cy="90" r="5" fill="#f43f5e" opacity="0.4" />

              {/* Beak */}
              <polygon points="80,84 72,94 88,94" fill="#f97316" />

              {/* Left Wing */}
              <path d="M36 95 Q20 102 28 114 Q38 118 42 106" fill="#0891b2" />
              
              {/* Right Wing (Animated Wave) */}
              <path className={styles.mascotWingRight} d="M124 95 Q140 102 132 114 Q122 118 118 106" fill="#0891b2" />

              {/* Graduation Cap */}
              {/* Cap diamond */}
              <polygon points="80,24 112,34 80,44 48,34" fill="#1e293b" />
              {/* Cap base band */}
              <path d="M62,35 L62,42 Q80,47 98,42 L98,35" fill="#1e293b" />
              {/* Tassel line */}
              <path d="M80,34 L105,44 L104,54" fill="none" stroke="#eab308" strokeWidth="2.5" strokeLinecap="round" />
              {/* Tassel circle */}
              <circle cx="104" cy="54" r="3" fill="#eab308" />
            </g>
          </svg>
        </div>
      </section>

      {/* Stats Cards */}
      <section className={styles.statsGrid} aria-label="Learning Statistics">
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Bộ câu hỏi</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--color-accent-primary)' }}>
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="3" y1="9" x2="21" y2="9"></line>
              <line x1="9" y1="21" x2="9" y2="9"></line>
            </svg>
          </div>
          <span className={styles.statVal}>{stats.quizSetCount}</span>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Lượt làm bài</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--color-accent-success)' }}>
              <polygon points="5 3 19 12 5 21 5 3"></polygon>
            </svg>
          </div>
          <span className={styles.statVal}>{stats.totalAttempts}</span>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Điểm trung bình</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--color-accent-warning)' }}>
              <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path>
              <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path>
              <path d="M4 22h16"></path>
              <path d="M10 14.66V17c0 .55-.45 1-1 1H4v2h16v-2h-5c-.55 0-1-.45-1-1v-2.34"></path>
              <path d="M12 2a5 5 0 0 0-5 5v3c0 3 2.5 4.66 5 4.66s5-1.66 5-4.66V7a5 5 0 0 0-5-5z"></path>
            </svg>
          </div>
          <span className={styles.statVal}>{Math.round(stats.averageScore)}%</span>
        </div>
        <div className={styles.statCard}>
          <div className={styles.statHeader}>
            <span className={styles.statLabel}>Thời gian trung bình</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--color-accent-error)' }}>
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
          </div>
          <span className={styles.statVal}>{formatTimeSpent(stats.averageTimeSpent)}</span>
        </div>
      </section>

      {/* Main Grid Section */}
      <div className={styles.contentLayout}>
        {/* Recent Activity */}
        <section className={styles.sectionCard} aria-label="Recent Attempts">
          <h2 className={styles.sectionTitle}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            <span>Hoạt động gần đây</span>
          </h2>
          {recentAttempts.length === 0 ? (
            <div className={styles.emptyStateContainer}>
              <div className={styles.emptyStateIllustration}>
                <svg width="120" height="120" viewBox="0 0 120 120">
                  <circle cx="60" cy="45" r="15" fill="#fef08a" className={styles.emptyGlow} />
                  <path d="M60 25 C50 25 48 35 48 42 C48 50 54 53 54 58 L66 58 C66 53 72 50 72 42 C72 35 70 25 60 25 Z" fill="#fef08a" stroke="#eab308" strokeWidth="3" />
                  <path d="M56 58 L64 58 L62 65 L58 65 Z" fill="#94a3b8" />
                  <line x1="60" y1="12" x2="60" y2="18" stroke="#eab308" strokeWidth="3" strokeLinecap="round" className={styles.ray} />
                  <line x1="30" y1="42" x2="36" y2="42" stroke="#eab308" strokeWidth="3" strokeLinecap="round" className={styles.ray} />
                  <line x1="90" y1="42" x2="84" y2="42" stroke="#eab308" strokeWidth="3" strokeLinecap="round" className={styles.ray} />
                  <line x1="39" y1="21" x2="44" y2="26" stroke="#eab308" strokeWidth="3" strokeLinecap="round" className={styles.ray} />
                  <line x1="81" y1="21" x2="76" y2="26" stroke="#eab308" strokeWidth="3" strokeLinecap="round" className={styles.ray} />
                  
                  <path d="M20 90 C35 85 55 90 60 95 C65 90 85 85 100 90 L100 70 C85 65 65 70 60 75 C55 70 35 65 20 70 Z" fill="#ffffff" stroke="#334155" strokeWidth="3" />
                  <path d="M60 75 L60 95" stroke="#334155" strokeWidth="3" />
                  <path d="M25 78 C35 75 45 77 52 80" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
                  <path d="M68 80 C75 77 85 75 95 78" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </div>
              <div className={styles.emptyState}>
                Chưa có lượt làm bài nào. Hãy chọn một bộ câu hỏi để bắt đầu luyện tập!
              </div>
            </div>
          ) : (
            <div className={styles.attemptsList}>
              {recentAttempts.map((attempt) => (
                <div key={attempt.id} className={styles.attemptRow}>
                  <div className={styles.attemptInfo}>
                    <span className={styles.attemptTitle}>{attempt.quiz_title}</span>
                    <span className={styles.attemptMeta}>
                      <span>Thời gian: {formatTimeSpent(attempt.time_spent_seconds)}</span>
                      <span>•</span>
                      <span>{formatRelativeTime(attempt.started_at)}</span>
                    </span>
                  </div>
                  <div className={getScoreBadgeClass(attempt.score)}>
                    {Math.round(attempt.score)}%
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Sidebar Column: Streak & Actions */}
        <div className={styles.sidebarColumn}>
          {/* Study Streak */}
          <section className={styles.sectionCard} aria-label="Học tập hằng ngày">
            <h2 className={styles.sectionTitle}>
              <svg className={styles.streakFlame} width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
              </svg>
              <span>Chuỗi học tập</span>
            </h2>
            
            <div className={styles.streakCardBody}>
              <div className={styles.streakTextSide}>
                <div className={styles.streakSummary}>
                  <span className={styles.streakCount}>{streak}</span>
                  <span className={styles.streakLabel}>ngày liên tiếp</span>
                </div>
                <p className={styles.streakHint}>
                  {streak > 0 
                    ? 'Tuyệt vời! Hãy duy trì ngọn lửa học tập mỗi ngày nhé.' 
                    : 'Làm bài ôn tập hôm nay để bắt đầu chuỗi ngày học!'}
                </p>
              </div>
              <div className={styles.streakMascotSide}>
                <svg className={styles.streakMascot} width="80" height="80" viewBox="0 0 100 100">
                  {/* Feet */}
                  <path d="M38 82 Q42 88 45 82" fill="none" stroke="#ea580c" strokeWidth="3" strokeLinecap="round"/>
                  <path d="M55 82 Q58 88 61 82" fill="none" stroke="#ea580c" strokeWidth="3" strokeLinecap="round"/>
                  
                  {/* Body */}
                  <ellipse cx="50" cy="55" rx="28" ry="32" fill="#ff781e" />
                  <ellipse cx="50" cy="61" rx="18" ry="20" fill="#fff7ed" />
                  
                  {/* Eyes */}
                  <circle cx="38" cy="45" r="10" fill="#ffffff" />
                  <circle cx="62" cy="45" r="10" fill="#ffffff" />
                  
                  <g className={styles.streakMascotEyes}>
                    <circle cx="38" cy="45" r="4.5" fill="#1e293b" />
                    <circle cx="62" cy="45" r="4.5" fill="#1e293b" />
                    <circle cx="36" cy="43" r="1.5" fill="#ffffff" />
                    <circle cx="60" cy="43" r="1.5" fill="#ffffff" />
                  </g>
                  
                  <polygon points="50,50 45,56 55,56" fill="#ea580c" />
                  
                  {/* Left Wing */}
                  <path d="M22 55 Q10 58 16 66 Q26 68 28 60" fill="#ea580c" />

                  {/* Right Wing & Torch Group (waving together) */}
                  <g className={styles.streakMascotWingGroup}>
                    {/* Wing */}
                    <path d="M78 55 Q90 58 84 66 Q74 68 72 60" fill="#ea580c" />
                    
                    {/* Torch Stick */}
                    <path d="M78 60 L86 44 L82 42 L74 58 Z" fill="#d97706" />
                    
                    {/* Torch Cup */}
                    <polygon points="82,42 88,45 92,38 86,35" fill="#64748b" />
                    
                    {/* Flame */}
                    <g className={styles.streakTorchFlame}>
                      <path d="M89 35 C85 30 89 20 91 15 C95 22 99 28 97 35 Z" fill="#ef4444" />
                      <path d="M91 35 C88 32 91 25 92 22 C95 26 97 30 95 35 Z" fill="#f97316" />
                    </g>
                  </g>
                </svg>
              </div>
            </div>

            <div className={styles.weekStreakRow}>
              {weekStatus.map((day, idx) => (
                <div 
                  key={idx} 
                  className={`${styles.weekDayBubble} ${day.active ? styles.dayActive : ''} ${day.isToday ? styles.dayToday : ''}`}
                  title={day.active ? 'Đã hoàn thành bài ôn tập' : 'Chưa ôn tập'}
                >
                  <span className={styles.weekDayLabel}>{day.dayLabel}</span>
                  <div className={styles.weekDayStatusIndicator}>
                    {day.active ? (
                      <svg className={styles.flameIndicator} viewBox="0 0 24 24" fill="currentColor">
                        <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
                      </svg>
                    ) : (
                      <span className={styles.dotIndicator} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Quick Actions */}
          <section className={styles.sectionCard} aria-label="Quick Actions">
            <h2 className={styles.sectionTitle}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
              </svg>
              <span>Thao tác nhanh</span>
            </h2>
            <div className={styles.quickActionsGrid}>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/quizzes/create')}
              >
                <span className={styles.actionIcon}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19"></line>
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                  </svg>
                </span>
                <div>
                  <div style={{ fontWeight: 700 }}>Tạo bộ đề mới</div>
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontWeight: 400 }}>
                    Xây dựng câu hỏi & câu trả lời
                  </div>
                </div>
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/explore')}
              >
                <span className={styles.actionIcon}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>
                  </svg>
                </span>
                <div>
                  <div style={{ fontWeight: 700 }}>Khám phá bộ đề</div>
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontWeight: 400 }}>
                    Sao chép các bộ đề công khai
                  </div>
                </div>
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/pk')}
              >
                <span className={styles.actionIcon}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14.5 17.5 3 6V3h3l11.5 11.5"></path>
                    <path d="m13 19 6-6"></path>
                    <path d="m16 16 4 4"></path>
                    <path d="m19 21 2-2"></path>
                  </svg>
                </span>
                <div>
                  <div style={{ fontWeight: 700 }}>Đấu PK 1v1 & Nhóm</div>
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontWeight: 400 }}>
                    Thách đấu thời gian thực với người khác
                  </div>
                </div>
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => navigate('/review')}
              >
                <span className={styles.actionIcon}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
                    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
                  </svg>
                </span>
                <div>
                  <div style={{ fontWeight: 700 }}>Luyện tập thông minh</div>
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontWeight: 400 }}>
                    Học lặp lại ngắt quãng (SRS)
                  </div>
                </div>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
