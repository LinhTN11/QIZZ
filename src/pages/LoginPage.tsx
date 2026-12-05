import { useState } from 'react';
import { Navigate } from 'react-router';
import { motion } from 'framer-motion';
import { Eye, EyeSlash } from '@phosphor-icons/react';
import { isFirebaseConfigured } from '@/data/firebaseClient';
import { useAuthStore } from '@/stores/authStore';
import { pageTransitionVariants, SPRING_SNAPPY } from '@/styles/motion';
import styles from './LoginPage.module.css';

type AuthMode = 'login' | 'register';

export function LoginPage() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isLoading = useAuthStore((state) => state.isLoading);
  const error = useAuthStore((state) => state.error);
  const signInWithEmail = useAuthStore((state) => state.signInWithEmail);
  const signUpWithEmail = useAuthStore((state) => state.signUpWithEmail);
  const signInWithGoogle = useAuthStore((state) => state.signInWithGoogle);
  const sendPasswordReset = useAuthStore((state) => state.sendPasswordReset);
  const clearError = useAuthStore((state) => state.clearError);

  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleModeSwitch = (nextMode: AuthMode) => {
    setMode(nextMode);
    setLocalError(null);
    setInfoMessage(null);
    clearError();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    clearError();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    if (mode === 'register') {
      if (!displayName.trim()) {
        setLocalError('Vui lòng nhập tên hiển thị.');
        return;
      }
      if (password.length < 6) {
        setLocalError('Mật khẩu phải có ít nhất 6 ký tự.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Mật khẩu xác nhận không khớp.');
        return;
      }
      await signUpWithEmail(trimmedEmail, password, displayName.trim());
    } else {
      await signInWithEmail(trimmedEmail, password);
    }
  };

  const handleForgotPassword = async () => {
    setLocalError(null);
    setInfoMessage(null);
    clearError();

    if (!email.trim()) {
      setLocalError('Nhập email của bạn ở ô bên trên trước khi yêu cầu đặt lại mật khẩu.');
      return;
    }

    const ok = await sendPasswordReset(email.trim());
    if (ok) {
      setInfoMessage('Đã gửi email đặt lại mật khẩu. Vui lòng kiểm tra hộp thư của bạn.');
    }
  };

  const displayedError = localError || error;

  return (
    <main className={styles.page}>
      <motion.div
        className={styles.bezel}
        variants={pageTransitionVariants}
        initial="hidden"
        animate="visible"
      >
        <section className={styles.card} aria-labelledby="login-title">
          <div className={styles.brandMark} aria-hidden="true">
            Q
          </div>
          <h1 id="login-title" className={styles.title}>
            {mode === 'login' ? 'Đăng nhập QIZZ' : 'Tạo tài khoản mới'}
          </h1>
          <p className={styles.copy}>
            Học tập ngoại tuyến mọi lúc, đồng bộ bộ đề và đấu PK thời gian thực.
          </p>

          {!isFirebaseConfigured() ? (
            <p className={styles.configNotice}>
              Firebase chưa được cấu hình. Hãy thêm VITE_FIREBASE_* vào .env.local.
            </p>
          ) : null}

          <div className={styles.tabs} role="tablist" aria-label="Chế độ xác thực">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={`${styles.tabBtn} ${mode === 'login' ? styles.tabActive : ''}`}
              onClick={() => handleModeSwitch('login')}
            >
              {mode === 'login' && (
                <motion.span
                  layoutId="loginAuthTab"
                  className={styles.tabIndicator}
                  transition={SPRING_SNAPPY}
                />
              )}
              <span className={styles.tabLabel}>Đăng nhập</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`${styles.tabBtn} ${mode === 'register' ? styles.tabActive : ''}`}
              onClick={() => handleModeSwitch('register')}
            >
              {mode === 'register' && (
                <motion.span
                  layoutId="loginAuthTab"
                  className={styles.tabIndicator}
                  transition={SPRING_SNAPPY}
                />
              )}
              <span className={styles.tabLabel}>Đăng ký</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className={styles.form}>
            {mode === 'register' && (
              <div className={styles.fieldGroup}>
                <label htmlFor="auth-name" className={styles.label}>
                  Tên hiển thị
                </label>
                <input
                  id="auth-name"
                  type="text"
                  className={styles.input}
                  placeholder="VD: Minh Tuấn"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={50}
                  disabled={isLoading}
                  required
                />
              </div>
            )}

            <div className={styles.fieldGroup}>
              <label htmlFor="auth-email" className={styles.label}>
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                className={styles.input}
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>

            <div className={styles.fieldGroup}>
              <div className={styles.labelRow}>
                <label htmlFor="auth-password" className={styles.label}>
                  Mật khẩu
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    className={styles.forgotBtn}
                    onClick={handleForgotPassword}
                    disabled={isLoading}
                  >
                    Quên mật khẩu?
                  </button>
                )}
              </div>
              <div className={styles.passwordWrap}>
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  className={styles.input}
                  placeholder="Tối thiểu 6 ký tự"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  required
                />
                <button
                  type="button"
                  className={styles.togglePwdBtn}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                >
                  {showPassword ? (
                    <EyeSlash size={16} weight="bold" aria-hidden="true" />
                  ) : (
                    <Eye size={16} weight="bold" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div className={styles.fieldGroup}>
                <label htmlFor="auth-confirm" className={styles.label}>
                  Xác nhận mật khẩu
                </label>
                <input
                  id="auth-confirm"
                  type={showPassword ? 'text' : 'password'}
                  className={styles.input}
                  placeholder="Nhập lại mật khẩu"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLoading}
                  required
                />
              </div>
            )}

            <button className={styles.submitButton} type="submit" disabled={isLoading}>
              {isLoading
                ? 'Đang xử lý...'
                : mode === 'login'
                ? 'Đăng nhập'
                : 'Tạo tài khoản'}
            </button>
          </form>

          <div className={styles.divider}>
            <span>hoặc</span>
          </div>

          <button
            className={styles.googleButton}
            type="button"
            onClick={signInWithGoogle}
            disabled={isLoading}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>Tiếp tục với Google</span>
          </button>

          {infoMessage ? <p className={styles.info}>{infoMessage}</p> : null}
          {displayedError ? <p className={styles.error}>{displayedError}</p> : null}
        </section>
      </motion.div>
    </main>
  );
}
