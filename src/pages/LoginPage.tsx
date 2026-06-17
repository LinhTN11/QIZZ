import { useState } from 'react';
import { Navigate } from 'react-router';
import { isSupabaseConfigured } from '@/data/supabaseClient';
import { useAuthStore } from '@/stores/authStore';
import { isTauri } from '@tauri-apps/api/core';
import styles from './LoginPage.module.css';

export function LoginPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const signInWithGoogle = useAuthStore((state) => state.signInWithGoogle);
  const handleAuthCallbackUrl = useAuthStore((state) => state.handleAuthCallbackUrl);

  const [pastedUrl, setPastedUrl] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pastedUrl.trim()) {
      let finalUrl = pastedUrl.trim();
      if (!finalUrl.includes('://')) {
        if (finalUrl.startsWith('auth/callback')) {
          finalUrl = 'qizz://' + finalUrl;
        } else {
          finalUrl = 'qizz://auth/callback#' + finalUrl;
        }
      }
      void handleAuthCallbackUrl(finalUrl);
    }
  };

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.logo} aria-hidden="true">
          Q
        </div>
        <p className={styles.kicker}>QIZZ</p>
        <h1 id="login-title" className={styles.title}>
          Study faster, remember longer.
        </h1>
        <p className={styles.copy}>
          Sign in to sync quizzes, review progress, and learning history across devices.
        </p>

        {!isSupabaseConfigured() ? (
          <p className={styles.configNotice}>
            Supabase is not configured. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `.env.local`.
          </p>
        ) : null}

        <button className={styles.googleButton} type="button" onClick={signInWithGoogle} disabled={isLoading}>
          {isLoading ? 'Opening Google...' : 'Continue with Google'}
        </button>

        {isTauri() && (
          <>
            <button
              type="button"
              className={styles.manualToggle}
              onClick={() => setShowManualInput(!showManualInput)}
            >
              Login link issues? Paste link manually
            </button>

            {showManualInput && (
              <form onSubmit={handleManualSubmit} className={styles.manualForm}>
                <input
                  type="text"
                  className={styles.manualInput}
                  placeholder="Paste URL (qizz://auth/callback#...) here"
                  value={pastedUrl}
                  onChange={(e) => setPastedUrl(e.target.value)}
                  required
                />
                <button type="submit" className={styles.manualSubmit} disabled={isLoading}>
                  {isLoading ? 'Processing...' : 'Complete Login'}
                </button>
              </form>
            )}
          </>
        )}

        {error ? <p className={styles.error}>{error}</p> : null}
      </section>
    </main>
  );
}
