import { useMemo, useState } from 'react';
import { Navigate } from 'react-router';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  At,
  Eye,
  EyeSlash,
  LockSimple,
  Sparkle,
  User as UserIcon,
} from '@phosphor-icons/react';
import { isFirebaseConfigured } from '@/data/firebaseClient';
import { useAuthStore } from '@/stores/authStore';
import { pageTransitionVariants } from '@/styles/motion';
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

  const editorialDate = useMemo(() => {
    const now = new Date();
    const weekday = now.toLocaleDateString('vi-VN', { weekday: 'long' });
    const formattedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return { weekday: formattedWeekday, dayMonth: `${day}/${month}` };
  }, []);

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
      <div className={styles.ambientOrbBack} aria-hidden="true" />
      <motion.div
        className={styles.stage}
        variants={pageTransitionVariants}
        initial="hidden"
        animate="visible"
      >
        {/* Left: Frosted Architectural Glass Auth Form */}
        <section className={styles.glassPanel} aria-labelledby="login-title">
          <div className={styles.panelGlow} aria-hidden="true" />

          <div className={styles.topBar}>
            <span className={styles.studioName}>QIZZ Atelier</span>
            <button
              type="button"
              className={styles.modeSwitchLink}
              onClick={() => handleModeSwitch(mode === 'login' ? 'register' : 'login')}
            >
              {mode === 'login' ? 'Đăng ký' : 'Đăng nhập'}
            </button>
          </div>

          <div className={styles.headingRow}>
            <h1 id="login-title" className={styles.title}>
              {mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
            </h1>
            <button
              className={styles.googlePill}
              type="button"
              onClick={signInWithGoogle}
              disabled={isLoading}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.9-5.4 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                />
              </svg>
              <span>Google</span>
            </button>
          </div>

          <p className={styles.leadCopy}>
            Không gian luyện đề, chia phần tuần tự và ghi nhớ FSRS.
          </p>

          {!isFirebaseConfigured() ? (
            <p className={styles.configNotice}>
              Firebase chưa được cấu hình. Hãy thêm VITE_FIREBASE_* vào .env.local.
            </p>
          ) : null}

          <form onSubmit={handleSubmit} className={styles.form}>
            {mode === 'register' && (
              <div className={styles.pillField}>
                <span className={styles.fieldIconCircle} aria-hidden="true">
                  <UserIcon size={15} weight="regular" />
                </span>
                <input
                  id="auth-name"
                  type="text"
                  className={styles.pillInput}
                  placeholder="Tên hiển thị"
                  aria-label="Tên hiển thị"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={50}
                  disabled={isLoading}
                  required
                />
              </div>
            )}

            <div className={styles.pillField}>
              <span className={styles.fieldIconCircle} aria-hidden="true">
                <At size={15} weight="regular" />
              </span>
              <input
                id="auth-email"
                type="email"
                className={styles.pillInput}
                placeholder="Địa chỉ email"
                aria-label="Địa chỉ email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isLoading}
                required
              />
            </div>

            <div className={styles.pillField}>
              <span className={styles.fieldIconCircle} aria-hidden="true">
                <LockSimple size={15} weight="regular" />
              </span>
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                className={styles.pillInput}
                placeholder="Mật khẩu"
                aria-label="Mật khẩu"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
                required
              />
              <button
                type="button"
                className={styles.eyeBtn}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              >
                {showPassword ? (
                  <EyeSlash size={15} weight="regular" aria-hidden="true" />
                ) : (
                  <Eye size={15} weight="regular" aria-hidden="true" />
                )}
              </button>
              {mode === 'login' && (
                <button
                  type="button"
                  className={styles.forgotPill}
                  onClick={handleForgotPassword}
                  disabled={isLoading}
                >
                  Quên mật khẩu
                </button>
              )}
            </div>

            {mode === 'register' && (
              <div className={styles.pillField}>
                <span className={styles.fieldIconCircle} aria-hidden="true">
                  <LockSimple size={15} weight="regular" />
                </span>
                <input
                  id="auth-confirm"
                  type={showPassword ? 'text' : 'password'}
                  className={styles.pillInput}
                  placeholder="Xác nhận mật khẩu"
                  aria-label="Xác nhận mật khẩu"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isLoading}
                  required
                />
              </div>
            )}

            <div className={styles.submitRow}>
              <p className={styles.legalCopy}>
                Đồng bộ dữ liệu ngoại tuyến qua SQLite cục bộ và sao lưu đám mây khi trực tuyến.
              </p>
              <button
                className={styles.coupledSubmit}
                type="submit"
                disabled={isLoading}
                aria-label={mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
              >
                <span className={styles.coupledLabel}>
                  {isLoading ? 'Đang xử lý...' : mode === 'login' ? 'Vào học' : 'Đăng ký'}
                </span>
                <span className={styles.coupledCircle} aria-hidden="true">
                  <ArrowRight size={16} weight="bold" />
                </span>
              </button>
            </div>
          </form>

          {infoMessage ? <p className={styles.info}>{infoMessage}</p> : null}
          {displayedError ? <p className={styles.error}>{displayedError}</p> : null}
        </section>

        {/* Right: Porcelain Editorial Showcase + James Turrell Optical Orb */}
        <aside className={styles.showcasePanel} aria-label="Giới thiệu không gian QIZZ">
          <div className={styles.turrellOrb} aria-hidden="true" />
          <div className={styles.glassVeil} aria-hidden="true" />

          <div className={styles.showcaseTop}>
            <div className={styles.dateStack}>
              <span className={styles.dateWeekday}>{editorialDate.weekday}</span>
              <span className={styles.dateNumber}>{editorialDate.dayMonth}</span>
            </div>
            <div className={styles.studioMeta}>
              <span>Không gian tập trung</span>
              <span>Chia đề &amp; FSRS</span>
            </div>
          </div>

          <div className={styles.showcaseEmblem}>
            <Sparkle size={22} weight="thin" aria-hidden="true" />
            <span>QIZZ</span>
          </div>

          <div className={styles.obsidianDrawer}>
            <div className={styles.drawerTitle}>Học chủ động</div>
            <div className={styles.drawerSubtitle}>
              Chia nhỏ bộ đề theo thứ tự, ghi nhớ ngắt quãng FSRS và đấu trường PK.
            </div>
          </div>
        </aside>
      </motion.div>
    </main>
  );
}
