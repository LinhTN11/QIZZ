import { useEffect } from 'react';
import { Navigate } from 'react-router';
import { useAuthStore } from '@/stores/authStore';
import styles from './AuthCallbackPage.module.css';

export function AuthCallbackPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const handleAuthCallback = useAuthStore((state) => state.handleAuthCallback);

  useEffect(() => {
    void handleAuthCallback();
  }, [handleAuthCallback]);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <main className={styles.page}>
      <section className={styles.panel}>
        <h1 className={styles.title}>{isLoading ? 'Completing sign in...' : 'Sign in could not be completed'}</h1>
        {error ? <p className={styles.error}>{error}</p> : null}
      </section>
    </main>
  );
}
