import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Books,
  Brain,
  CaretLeft,
  CaretRight,
  ChartBar,
  Compass,
  Lightning,
  Moon,
  SignOut,
  SlidersHorizontal,
  SquaresFour,
  Sun,
  UserCircle,
} from '@phosphor-icons/react';
import { SidebarItem } from '@/components/layout/SidebarItem';
import { SyncStatus } from '@/components/layout/SyncStatus';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { useTheme } from '@/hooks/useTheme';
import { useSRSStore } from '@/stores/srsStore';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import styles from './Sidebar.module.css';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Tổng quan', icon: <SquaresFour size={19} weight="regular" /> },
  { to: '/quizzes', label: 'Bộ đề', icon: <Books size={19} weight="regular" /> },
  { to: '/review', label: 'Ôn tập SRS', icon: <Brain size={19} weight="regular" /> },
  { to: '/explore', label: 'Khám phá', icon: <Compass size={19} weight="regular" /> },
  { to: '/pk', label: 'Đấu PK', icon: <Lightning size={19} weight="regular" /> },
  { to: '/statistics', label: 'Thống kê', icon: <ChartBar size={19} weight="regular" /> },
  { to: '/settings', label: 'Cài đặt', icon: <SlidersHorizontal size={19} weight="regular" /> },
];

export function Sidebar() {
  const isExpanded = useUIStore((state) => state.isSidebarExpanded);
  const setSidebarExpanded = useUIStore((state) => state.setSidebarExpanded);
  const dueCount = useSRSStore((state) => state.dueCount);
  const signOut = useAuthStore((state) => state.signOut);
  const { resolvedTheme, setTheme } = useTheme();
  const navigate = useNavigate();

  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const sidebarClassName = `${styles.sidebar} ${isExpanded ? styles.expanded : ''}`;
  const utilityBtnClassName = `${styles.utilityBtn} ${!isExpanded ? styles.collapsedUtilityBtn : ''}`;
  const logoutBtnClassName = `${styles.logoutBtn} ${!isExpanded ? styles.collapsedUtilityBtn : ''}`;

  const handleToggleTheme = () => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  const handleLogout = async () => {
    try {
      await signOut();
      navigate('/login');
    } catch (err) {
      console.error('Sidebar logout failed:', err);
    }
  };

  return (
    <>
      <aside className={sidebarClassName} aria-label="Điều hướng chính">
        <div className={styles.brandRow}>
          <div className={styles.brand}>
            <div className={styles.logo} aria-hidden="true">
              Q
            </div>
            {isExpanded ? <span className={styles.brandText}>QIZZ</span> : null}
          </div>

          <button
            className={styles.toggle}
            type="button"
            aria-label={isExpanded ? 'Thu gọn thanh bên' : 'Mở rộng thanh bên'}
            onClick={() => setSidebarExpanded(!isExpanded)}
          >
            {isExpanded ? (
              <CaretLeft size={14} weight="bold" aria-hidden="true" />
            ) : (
              <CaretRight size={14} weight="bold" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className={styles.nav}>
          {NAV_ITEMS.map((item) => (
            <SidebarItem
              key={item.to}
              to={item.to}
              icon={item.icon}
              label={item.label}
              isExpanded={isExpanded}
              badge={item.to === '/review' ? dueCount : undefined}
            />
          ))}
        </nav>

        <div className={styles.profile}>
          {isExpanded ? <SyncStatus /> : null}
          <button
            type="button"
            className={utilityBtnClassName}
            onClick={handleToggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            title={!isExpanded ? (resolvedTheme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối') : undefined}
          >
            <span className={styles.icon} aria-hidden="true">
              {resolvedTheme === 'dark' ? <Sun size={19} weight="regular" /> : <Moon size={19} weight="regular" />}
            </span>
            {isExpanded ? (
              <span className={styles.label}>
                {resolvedTheme === 'dark' ? 'Chế độ sáng' : 'Chế độ tối'}
              </span>
            ) : null}
          </button>

          <SidebarItem
            to="/profile"
            icon={<UserCircle size={19} weight="regular" />}
            label="Hồ sơ"
            isExpanded={isExpanded}
          />

          <button
            type="button"
            className={logoutBtnClassName}
            onClick={() => setShowLogoutModal(true)}
            aria-label="Đăng xuất"
            title={!isExpanded ? 'Đăng xuất' : undefined}
          >
            <span className={styles.icon} aria-hidden="true">
              <SignOut size={19} weight="regular" />
            </span>
            {isExpanded ? <span className={styles.label}>Đăng xuất</span> : null}
          </button>
        </div>
      </aside>

      <AnimatedModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        maxWidth="sm"
        ariaLabel="Xác nhận đăng xuất"
      >
        <div className={styles.modalBody}>
          <h3 className={styles.modalTitle}>Xác nhận đăng xuất</h3>
          <p className={styles.modalDesc}>
            Bạn có chắc chắn muốn đăng xuất khỏi QIZZ? Quá trình lưu đệm ngoại tuyến và đồng bộ đám mây sẽ tạm dừng.
          </p>
          <div className={styles.modalActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => setShowLogoutModal(false)}
            >
              Hủy
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnDangerSolid}`}
              onClick={handleLogout}
            >
              Đăng xuất
            </button>
          </div>
        </div>
      </AnimatedModal>
    </>
  );
}
