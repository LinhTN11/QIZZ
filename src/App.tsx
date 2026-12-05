import { lazy, ReactNode, Suspense, useEffect } from 'react';
import { Navigate, Route, HashRouter as Router, Routes } from 'react-router';
import { MotionConfig } from 'framer-motion';
import { Sidebar } from '@/components/layout/Sidebar';
import { TitleBar } from '@/components/layout/TitleBar';
import { UpdateBanner } from '@/components/common/UpdateBanner';
import { useTheme } from '@/hooks/useTheme';
import { useSyncScheduler } from '@/hooks/useSyncScheduler';
import { DashboardPage } from '@/pages/DashboardPage';
import { ExplorePage } from '@/pages/ExplorePage';
import { ProfilePage } from '@/pages/ProfilePage';
import { QuizzesPage } from '@/pages/QuizzesPage';
import { QuizDetailPage } from '@/pages/QuizDetailPage';
import { QuizCreatePage } from '@/pages/QuizCreatePage';
import { QuizSessionPage } from '@/pages/QuizSessionPage';
import { ResultsPage } from '@/pages/ResultsPage';
import { ReviewPage } from '@/pages/ReviewPage';
import { SRSReviewPage } from '@/pages/SRSReviewPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { StatisticsPage } from '@/pages/StatisticsPage';
import { useAuthStore } from '@/stores/authStore';
import { useSRSStore } from '@/stores/srsStore';
import { useSyncStore } from '@/stores/syncStore';
import { checkAndNotifyDueCards } from '@/engines/notificationEngine';
import styles from './App.module.css';

const LoginPage = lazy(() => import('@/pages/LoginPage').then((module) => ({ default: module.LoginPage })));
const PKArenaPage = lazy(() => import('@/pages/PKArenaPage').then((module) => ({ default: module.PKArenaPage })));
const PKRoomPage = lazy(() => import('@/pages/PKRoomPage').then((module) => ({ default: module.PKRoomPage })));

function ProtectedRoute({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  if (isLoading) {
    return <div className={styles.loading}>Đang tải QIZZ...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function AppShell() {
  useSyncScheduler();
  const user = useAuthStore((state) => state.user);
  const fetchDueCards = useSRSStore((state) => state.fetchDueCards);

  useEffect(() => {
    if (user) {
      if (navigator.onLine) {
        void useSyncStore.getState().triggerSync();
      }
      void fetchDueCards(user.id);
      void checkAndNotifyDueCards(user.id);

      const handleFocus = () => {
        if (user) {
          void checkAndNotifyDueCards(user.id);
        }
      };

      window.addEventListener('focus', handleFocus);
      return () => {
        window.removeEventListener('focus', handleFocus);
      };
    }
  }, [user, fetchDueCards]);

  return (
    <div className={styles.shell}>
      <Sidebar />
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/quizzes" element={<QuizzesPage />} />
        <Route path="/quizzes/create" element={<QuizCreatePage />} />
        <Route path="/quizzes/:id" element={<QuizDetailPage />} />
        <Route path="/quizzes/:id/edit" element={<QuizCreatePage />} />
        <Route path="/review" element={<ReviewPage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/pk" element={<PKArenaPage />} />
        <Route path="/statistics" element={<StatisticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Routes>
    </div>
  );
}

export function App() {
  useTheme();
  const restoreSession = useAuthStore((state) => state.restoreSession);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  return (
    <MotionConfig reducedMotion="user">
      <Router>
        <div className={styles.appFrame}>
          <TitleBar />
          <div className={styles.appViewport}>
            <UpdateBanner />
            <Suspense fallback={<div className={styles.loading}>Đang tải QIZZ...</div>}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route
                  path="/quiz/session/:id"
                  element={
                    <ProtectedRoute>
                      <QuizSessionPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/quiz/results/:attemptId"
                  element={
                    <ProtectedRoute>
                      <ResultsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/review/session"
                  element={
                    <ProtectedRoute>
                      <SRSReviewPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/pk/room/:roomId"
                  element={
                    <ProtectedRoute>
                      <PKRoomPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/*"
                  element={
                    <ProtectedRoute>
                      <AppShell />
                    </ProtectedRoute>
                  }
                />
              </Routes>
            </Suspense>
          </div>
        </div>
      </Router>
    </MotionConfig>
  );
}
