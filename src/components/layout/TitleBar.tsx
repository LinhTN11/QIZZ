import { FormEvent, MouseEvent, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import {
  CaretLeft,
  CaretRight,
  CopySimple,
  House,
  MagnifyingGlass,
  Minus,
  Moon,
  Square,
  Sun,
  UserCircle,
  X,
} from '@phosphor-icons/react';
import { useAuthStore } from '@/stores/authStore';
import { useTheme } from '@/hooks/useTheme';
import styles from './TitleBar.module.css';

declare global {
  interface Window {
    __QIZZ_SHOW_WINDOW_CONTROLS__?: boolean;
  }
}

export function TitleBar() {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { resolvedTheme, setTheme } = useTheme();

  const [isMaximized, setIsMaximized] = useState(false);
  const [searchValue, setSearchValue] = useState('');

  const inTauri = isTauri();
  const showWindowControls =
    inTauri || (typeof window !== 'undefined' && Boolean(window.__QIZZ_SHOW_WINDOW_CONTROLS__));

  const isStudyFocusRoute =
    location.pathname.startsWith('/quiz/session') ||
    location.pathname.startsWith('/review/session') ||
    location.pathname.startsWith('/pk/room');

  const showHistoryNav = isAuthenticated && location.pathname !== '/login';
  const showCenterCluster = isAuthenticated && location.pathname !== '/login' && !isStudyFocusRoute;

  useEffect(() => {
    if (location.pathname === '/quizzes') {
      const q = new URLSearchParams(location.search).get('q') ?? '';
      setSearchValue(q);
    }
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!inTauri) return;
    const appWindow = getCurrentWindow();
    let unlisten: (() => void) | undefined;

    void appWindow
      .isMaximized()
      .then((max) => setIsMaximized(max))
      .catch(() => undefined);

    void appWindow
      .onResized(() => {
        void appWindow
          .isMaximized()
          .then((max) => setIsMaximized(max))
          .catch(() => undefined);
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => undefined);

    return () => {
      if (unlisten) unlisten();
    };
  }, [inTauri]);

  const handleBarMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (!inTauri || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a, [role="button"]')) return;
    void getCurrentWindow().startDragging().catch(() => undefined);
  };

  const handleBarDoubleClick = (e: MouseEvent<HTMLElement>) => {
    if (!inTauri) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a, [role="button"]')) return;
    void getCurrentWindow().toggleMaximize().catch(() => undefined);
  };

  const handleSearchChange = (value: string) => {
    setSearchValue(value);
    const trimmed = value.trim();
    if (location.pathname === '/quizzes') {
      navigate(trimmed ? `/quizzes?q=${encodeURIComponent(value)}` : '/quizzes', { replace: true });
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchValue.trim();
    navigate(trimmed ? `/quizzes?q=${encodeURIComponent(trimmed)}` : '/quizzes');
  };

  const userInitial = (user?.display_name || user?.email || 'Q').charAt(0).toUpperCase();

  return (
    <header
      className={styles.titlebar}
      data-tauri-drag-region
      onMouseDown={handleBarMouseDown}
      onDoubleClick={handleBarDoubleClick}
      aria-label="Thanh tiêu đề ứng dụng"
    >
      {/* Left Cluster: Brand + History Navigation */}
      <div className={styles.leftCluster} data-tauri-drag-region>
        <div className={styles.brandMark} data-tauri-drag-region>
          <span className={styles.brandCircle} aria-hidden="true">
            Q
          </span>
          <span className={styles.brandTitle}>QIZZ</span>
        </div>

        {showHistoryNav && (
          <div className={styles.historyGroup}>
            <button
              type="button"
              className={styles.navCircleBtn}
              onClick={() => navigate(-1)}
              aria-label="Quay lại trang trước"
              title="Quay lại"
            >
              <CaretLeft size={15} weight="bold" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.navCircleBtn}
              onClick={() => navigate(1)}
              aria-label="Đi tới trang sau"
              title="Tiến tới"
            >
              <CaretRight size={15} weight="bold" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Center Cluster: Spotify-inspired Home + Pill Search */}
      <div className={styles.centerCluster} data-tauri-drag-region>
        {showCenterCluster ? (
          <div className={styles.spotifyNavPill}>
            <button
              type="button"
              className={`${styles.homeCircleBtn} ${
                location.pathname === '/dashboard' ? styles.homeCircleActive : ''
              }`}
              onClick={() => navigate('/dashboard')}
              aria-label="Tổng quan"
              title="Tổng quan"
            >
              <House
                size={16}
                weight={location.pathname === '/dashboard' ? 'fill' : 'regular'}
                aria-hidden="true"
              />
            </button>

            <form className={styles.searchPill} onSubmit={handleSearchSubmit}>
              <MagnifyingGlass size={15} weight="regular" className={styles.searchIcon} aria-hidden="true" />
              <input
                type="search"
                className={styles.searchInput}
                placeholder="Tìm bộ đề, chủ đề..."
                value={searchValue}
                onChange={(e) => handleSearchChange(e.target.value)}
                aria-label="Tìm kiếm nhanh bộ đề"
              />
              {searchValue && (
                <button
                  type="button"
                  className={styles.clearSearchBtn}
                  onClick={() => handleSearchChange('')}
                  aria-label="Xóa từ khóa"
                >
                  <X size={12} weight="bold" aria-hidden="true" />
                </button>
              )}
            </form>
          </div>
        ) : (
          <div className={styles.dragSpacer} data-tauri-drag-region />
        )}
      </div>

      {/* Right Cluster: Theme + Avatar + Window Controls */}
      <div className={styles.rightCluster} data-tauri-drag-region>
        <button
          type="button"
          className={styles.utilCircleBtn}
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          title={resolvedTheme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
        >
          {resolvedTheme === 'dark' ? (
            <Sun size={16} weight="regular" aria-hidden="true" />
          ) : (
            <Moon size={16} weight="regular" aria-hidden="true" />
          )}
        </button>

        {isAuthenticated && (
          <button
            type="button"
            className={styles.avatarCircleBtn}
            onClick={() => navigate('/profile')}
            aria-label="Hồ sơ cá nhân"
            title={user?.display_name || 'Hồ sơ'}
          >
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt={user.display_name || 'Ảnh đại diện'} className={styles.avatarImg} />
            ) : user ? (
              <span className={styles.avatarInitial}>{userInitial}</span>
            ) : (
              <UserCircle size={17} weight="regular" aria-hidden="true" />
            )}
          </button>
        )}

        {showWindowControls && (
          <div className={styles.windowControls}>
            <button
              type="button"
              className={styles.winBtn}
              onClick={() => {
                if (inTauri) void getCurrentWindow().minimize().catch(() => undefined);
              }}
              aria-label="Thu nhỏ cửa sổ"
              title="Thu nhỏ"
            >
              <Minus size={14} weight="regular" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={styles.winBtn}
              onClick={() => {
                if (inTauri) void getCurrentWindow().toggleMaximize().catch(() => undefined);
              }}
              aria-label={isMaximized ? 'Khôi phục cửa sổ' : 'Phóng to cửa sổ'}
              title={isMaximized ? 'Thu gọn' : 'Phóng to'}
            >
              {isMaximized ? (
                <CopySimple size={13} weight="regular" aria-hidden="true" />
              ) : (
                <Square size={13} weight="regular" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className={`${styles.winBtn} ${styles.winCloseBtn}`}
              onClick={() => {
                if (inTauri) void getCurrentWindow().close().catch(() => undefined);
              }}
              aria-label="Đóng ứng dụng"
              title="Đóng"
            >
              <X size={14} weight="regular" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
