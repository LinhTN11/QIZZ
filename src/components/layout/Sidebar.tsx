import { useState } from 'react';
import { useNavigate } from 'react-router';
import { SidebarItem } from '@/components/layout/SidebarItem';
import { SyncStatus } from '@/components/layout/SyncStatus';
import { useSRSStore } from '@/stores/srsStore';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
import styles from './Sidebar.module.css';

const NAV_ITEMS = [
  { to: '/dashboard', icon: 'D', label: 'Dashboard' },
  { to: '/quizzes', icon: 'Q', label: 'My Quizzes' },
  { to: '/review', icon: 'R', label: 'Review' },
  { to: '/explore', icon: 'E', label: 'Explore' },
  { to: '/pk', icon: '⚔', label: 'Đấu PK' },
  { to: '/statistics', icon: 'S', label: 'Statistics' },
  { to: '/settings', icon: 'T', label: 'Settings' },
];

export function Sidebar() {
  const isExpanded = useUIStore((state) => state.isSidebarExpanded);
  const setSidebarExpanded = useUIStore((state) => state.setSidebarExpanded);
  const dueCount = useSRSStore((state) => state.dueCount);
  const signOut = useAuthStore((state) => state.signOut);
  const navigate = useNavigate();

  const [showLogoutModal, setShowLogoutModal] = useState(false);

  const sidebarClassName = `${styles.sidebar} ${isExpanded ? styles.expanded : ''}`;
  const logoutBtnClassName = `${styles.logoutBtn} ${!isExpanded ? styles.collapsedLogoutBtn : ''}`;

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
      <aside className={sidebarClassName} aria-label="Primary navigation">
        <div className={styles.brand}>
          <div className={styles.logo} aria-hidden="true">
            Q
          </div>
          {isExpanded ? <span className={styles.brandText}>QIZZ</span> : null}
        </div>

        <button
          className={styles.toggle}
          type="button"
          aria-label={isExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
          onClick={() => setSidebarExpanded(!isExpanded)}
        >
          {isExpanded ? '<' : '>'}
        </button>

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
          <SidebarItem to="/profile" icon="P" label="Profile" isExpanded={isExpanded} />
          <button
            type="button"
            className={logoutBtnClassName}
            onClick={() => setShowLogoutModal(true)}
            aria-label="Log Out"
          >
            <span className={styles.icon} aria-hidden="true">
              ⎋
            </span>
            {isExpanded ? <span className={styles.label}>Log Out</span> : null}
          </button>
        </div>
      </aside>

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <div className={styles.modalOverlay} onClick={() => setShowLogoutModal(false)}>
          <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <h3 className={styles.modalTitle}>Confirm Logout</h3>
            <p className={styles.modalDesc}>
              Are you sure you want to log out of QIZZ? Offline caching and cloud synchronization will be paused.
            </p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => setShowLogoutModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDangerSolid}`}
                onClick={handleLogout}
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

