import { lazy, ReactNode, Suspense, useEffect } from 'react';
import { Navigate, Route, HashRouter as Router, Routes } from 'react-router';
import { Sidebar } from '@/components/layout/Sidebar';
import { useTheme } from '@/hooks/useTheme';
import { useAuthDeepLinks } from '@/hooks/useAuthDeepLinks';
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
import { checkAndNotifyDueCards } from '@/engines/notificationEngine';
import styles from './App.module.css';

const AuthCallbackPage = lazy(() =>
  import('@/pages/AuthCallbackPage').then((module) => ({ default: module.AuthCallbackPage })),
);
const LoginPage = lazy(() => import('@/pages/LoginPage').then((module) => ({ default: module.LoginPage })));

function ProtectedRoute({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);

  if (isLoading) {
    return <div className={styles.loading}>Loading QIZZ...</div>;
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
        <Route path="/statistics" element={<StatisticsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Routes>
    </div>
  );
}

export function App() {
  useTheme();
  useAuthDeepLinks();
  const restoreSession = useAuthStore((state) => state.restoreSession);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  return (
    <Router>
      <Suspense fallback={<div className={styles.loading}>Loading QIZZ...</div>}>
        {window.location.pathname === '/auth/callback' ? (
          <AuthCallbackPage />
        ) : (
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
              path="/*"
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            />
          </Routes>
        )}
      </Suspense>
    </Router>
  );
}
