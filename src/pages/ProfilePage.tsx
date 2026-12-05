import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ShieldCheck } from '@phosphor-icons/react';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { quizRepository } from '@/data/repositories/quizRepository';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { pkHistoryRepository } from '@/data/repositories/pkHistoryRepository';
import styles from './ProfilePage.module.css';

const PRESET_AVATARS = [
  'https://api.dicebear.com/7.x/bottts/svg?seed=Qizz1',
  'https://api.dicebear.com/7.x/bottts/svg?seed=Qizz2',
  'https://api.dicebear.com/7.x/bottts/svg?seed=Qizz3',
  'https://api.dicebear.com/7.x/lorelei/svg?seed=Study',
  'https://api.dicebear.com/7.x/lorelei/svg?seed=Memory',
  'https://api.dicebear.com/7.x/lorelei/svg?seed=Smart',
  'https://api.dicebear.com/7.x/adventurer/svg?seed=Explorer',
  'https://api.dicebear.com/7.x/adventurer/svg?seed=Champion',
  'https://api.dicebear.com/7.x/adventurer/svg?seed=Genius',
  'https://api.dicebear.com/7.x/fun-emoji/svg?seed=Smile',
];

export function ProfilePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;
  const signOut = useAuthStore((state) => state.signOut);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const authError = useAuthStore((state) => state.error);

  const [isEditing, setIsEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [stats, setStats] = useState({
    quizzesCount: 0,
    attemptsCount: 0,
    histWins: 0,
    histDraws: 0,
    histLosses: 0,
  });

  useEffect(() => {
    if (!isEditing) {
      setDisplayName(user?.display_name || '');
      setAvatarUrl(user?.avatar_url || '');
    }
  }, [user?.display_name, user?.avatar_url, isEditing]);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const loadStats = async () => {
      try {
        const [quizzes, attempts, pkHistory] = await Promise.all([
          quizRepository.listByUser(userId),
          attemptRepository.listAllAttempts(userId),
          pkHistoryRepository.listByUser(userId, 50),
        ]);
        if (!active) return;
        const histWins = pkHistory.filter((m) => m.outcome === 'win').length;
        const histDraws = pkHistory.filter((m) => m.outcome === 'draw').length;
        const histLosses = pkHistory.filter((m) => m.outcome === 'loss').length;
        setStats({
          quizzesCount: quizzes.length,
          attemptsCount: attempts.length,
          histWins,
          histDraws,
          histLosses,
        });
      } catch (err) {
        console.error('Failed to load user profile stats:', err);
      }
    };

    void useAuthStore.getState().refreshProfile();
    void loadStats();
    const handleSynced = () => void loadStats();
    window.addEventListener('qizz:data-synced', handleSynced);
    return () => {
      active = false;
      window.removeEventListener('qizz:data-synced', handleSynced);
    };
  }, [userId]);

  if (!user) {
    return (
      <ContentLayout title="Hồ sơ">
        <div className={styles.container}>
          <div className={styles.card}>
            <p className={styles.email}>Chưa có phiên đăng nhập.</p>
          </div>
        </div>
      </ContentLayout>
    );
  }

  const pkWins = Math.max(user.pk_wins ?? 0, stats.histWins);
  const pkDraws = Math.max(user.pk_draws ?? 0, stats.histDraws);
  const pkLosses = Math.max(user.pk_losses ?? 0, stats.histLosses);

  const handleEditToggle = () => {
    if (isEditing) {
      setDisplayName(user.display_name || '');
      setAvatarUrl(user.avatar_url || '');
      setLocalError(null);
    }
    setIsEditing(!isEditing);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setLocalError('Tên hiển thị không được để trống.');
      return;
    }

    setIsSaving(true);
    setLocalError(null);

    try {
      await updateProfile({
        display_name: displayName.trim(),
        avatar_url: avatarUrl.trim() || null,
      });
      setIsEditing(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Cập nhật hồ sơ thất bại.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      navigate('/login');
    } catch (err) {
      console.error('Logout failed:', err);
    }
  };

  const getInitial = () => {
    if (user.display_name) return user.display_name.charAt(0).toUpperCase();
    if (user.email) return user.email.charAt(0).toUpperCase();
    return 'U';
  };

  const formattedJoinDate = new Date(user.created_at).toLocaleDateString('vi-VN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <ContentLayout title="Hồ sơ">
      <div className={styles.container}>
        <div className={styles.card}>
          <div className={styles.cardDecoration} />

          {!isEditing ? (
            <>
              <div className={styles.profileHeader}>
                <div className={styles.avatarWrapper}>
                  {user.avatar_url ? (
                    <img src={user.avatar_url} alt={user.display_name} className={styles.avatar} />
                  ) : (
                    <div className={styles.avatarPlaceholder}>{getInitial()}</div>
                  )}
                </div>
                <div className={styles.userInfo}>
                  <h2 className={styles.displayName}>{user.display_name || 'Học viên'}</h2>
                  <p className={styles.email}>{user.email}</p>
                  <div className={styles.badge}>
                    <ShieldCheck size={14} weight="duotone" aria-hidden="true" />
                    <span>Tài khoản đồng bộ Firebase</span>
                  </div>
                </div>
              </div>

              <div className={styles.detailsGrid}>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Bộ đề đã tạo</span>
                  <span className={styles.detailValue}>{stats.quizzesCount}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Phiên luyện tập</span>
                  <span className={styles.detailValue}>{stats.attemptsCount}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Thành tích PK (T/H/B)</span>
                  <span className={styles.detailValue}>
                    {pkWins}T / {pkDraws}H / {pkLosses}B
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Ngày tham gia</span>
                  <span className={styles.detailValue}>{formattedJoinDate}</span>
                </div>
              </div>

              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={handleEditToggle}
                >
                  Chỉnh sửa hồ sơ
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  onClick={() => setShowLogoutModal(true)}
                >
                  Đăng xuất
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleSave} className={styles.form}>
              <div className={styles.profileHeader}>
                <div className={styles.avatarWrapper}>
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Xem trước ảnh đại diện" className={styles.avatar} />
                  ) : (
                    <div className={styles.avatarPlaceholder}>{getInitial()}</div>
                  )}
                </div>
                <span className={`${styles.badge} ${styles.badgeCompact}`}>Xem trước ảnh đại diện</span>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="displayName" className={styles.label}>
                  Tên hiển thị
                </label>
                <input
                  type="text"
                  id="displayName"
                  className={styles.input}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nhập tên hiển thị"
                  maxLength={50}
                  required
                  disabled={isSaving}
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Chọn ảnh đại diện mẫu</label>
                <div className={styles.avatarPickerSection}>
                  <div className={styles.avatarPickerGrid}>
                    {PRESET_AVATARS.map((url) => (
                      <button
                        key={url}
                        type="button"
                        className={`${styles.pickerAvatarWrapper} ${
                          avatarUrl === url ? styles.pickerAvatarSelected : ''
                        }`}
                        onClick={() => setAvatarUrl(url)}
                        aria-label="Chọn ảnh đại diện mẫu"
                      >
                        <img src={url} alt="Ảnh đại diện mẫu" className={styles.pickerAvatar} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="customAvatarUrl" className={styles.label}>
                  URL ảnh đại diện tùy chỉnh
                </label>
                <input
                  type="url"
                  id="customAvatarUrl"
                  className={styles.input}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.jpg"
                  disabled={isSaving}
                />
              </div>

              {(localError || authError) && (
                <div className={styles.errorText}>{localError || authError}</div>
              )}

              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={handleEditToggle}
                  disabled={isSaving}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={isSaving}
                >
                  {isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <AnimatedModal
        isOpen={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        maxWidth="sm"
        ariaLabel="Xác nhận đăng xuất"
      >
        <div className={styles.modalBody}>
          <h3 className={styles.modalTitle}>Xác nhận đăng xuất</h3>
          <p className={styles.modalDesc}>
            Bạn có chắc chắn muốn đăng xuất khỏi QIZZ? Bộ nhớ đệm ngoại tuyến và đồng bộ đám mây sẽ tạm dừng.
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
    </ContentLayout>
  );
}
