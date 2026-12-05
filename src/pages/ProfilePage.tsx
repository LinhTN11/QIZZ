import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { quizRepository } from '@/data/repositories/quizRepository';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import styles from './ProfilePage.module.css';

// Predefined set of beautiful Dicebear avatars for quick selection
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
  const signOut = useAuthStore((state) => state.signOut);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const authIsLoading = useAuthStore((state) => state.isLoading);
  const authError = useAuthStore((state) => state.error);

  const [isEditing, setIsEditing] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Statistics
  const [stats, setStats] = useState({
    quizzesCount: 0,
    attemptsCount: 0,
  });

  // Load stats and set default input fields
  useEffect(() => {
    if (!user) return;
    setDisplayName(user.display_name || '');
    setAvatarUrl(user.avatar_url || '');

    const loadStats = async () => {
      try {
        const quizzes = await quizRepository.listByUser(user.id);
        const attempts = await attemptRepository.listAllAttempts(user.id);
        setStats({
          quizzesCount: quizzes.length,
          attemptsCount: attempts.length,
        });
      } catch (err) {
        console.error('Failed to load user profile stats:', err);
      }
    };

    void loadStats();
  }, [user]);

  if (!user) {
    return (
      <ContentLayout title="Profile">
        <div className={styles.container}>
          <div className={styles.card}>
            <p className={styles.email}>No user session found.</p>
          </div>
        </div>
      </ContentLayout>
    );
  }

  const handleEditToggle = () => {
    if (isEditing) {
      // Revert changes
      setDisplayName(user.display_name || '');
      setAvatarUrl(user.avatar_url || '');
      setLocalError(null);
    }
    setIsEditing(!isEditing);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setLocalError('Display name cannot be empty.');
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
      setLocalError(err instanceof Error ? err.message : 'Failed to update profile.');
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

  // Extract initial for avatar placeholder
  const getInitial = () => {
    if (user.display_name) return user.display_name.charAt(0).toUpperCase();
    if (user.email) return user.email.charAt(0).toUpperCase();
    return 'U';
  };

  const formattedJoinDate = new Date(user.created_at).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <ContentLayout title="Profile">
      <div className={styles.container}>
        <div className={styles.card}>
          <div className={styles.cardDecoration} />

          {!isEditing ? (
            // View Mode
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
                  <h2 className={styles.displayName}>{user.display_name || 'Learner'}</h2>
                  <p className={styles.email}>{user.email}</p>
                  <div className={styles.badge}>
                    <span>🔥</span> Firebase Account
                  </div>
                </div>
              </div>

              <div className={styles.detailsGrid}>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Quizzes Created</span>
                  <span className={styles.detailValue}>{stats.quizzesCount}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Play Sessions</span>
                  <span className={styles.detailValue}>{stats.attemptsCount}</span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>PK Wins / Draws / Losses</span>
                  <span className={styles.detailValue}>
                    {user.pk_wins ?? 0}W / {user.pk_draws ?? 0}D / {user.pk_losses ?? 0}L
                  </span>
                </div>
                <div className={styles.detailItem}>
                  <span className={styles.detailLabel}>Member Since</span>
                  <span className={styles.detailValue}>{formattedJoinDate}</span>
                </div>
              </div>

              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={handleEditToggle}
                >
                  Edit Profile
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  onClick={() => setShowLogoutModal(true)}
                >
                  Log Out
                </button>
              </div>
            </>
          ) : (
            // Edit Mode
            <form onSubmit={handleSave} className={styles.form}>
              <div className={styles.profileHeader}>
                <div className={styles.avatarWrapper}>
                  {avatarUrl ? (
                    <img src={avatarUrl} alt="Avatar Preview" className={styles.avatar} />
                  ) : (
                    <div className={styles.avatarPlaceholder}>{getInitial()}</div>
                  )}
                </div>
                <span className={styles.badge} style={{ marginTop: 0 }}>Avatar Preview</span>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="displayName" className={styles.label}>
                  Display Name
                </label>
                <input
                  type="text"
                  id="displayName"
                  className={styles.input}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Enter your name"
                  maxLength={50}
                  required
                  disabled={isSaving}
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Choose Avatar</label>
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
                        aria-label="Select avatar preset"
                      >
                        <img src={url} alt="Preset avatar option" className={styles.pickerAvatar} />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="customAvatarUrl" className={styles.label}>
                  Custom Avatar URL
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
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={isSaving}
                >
                  {isSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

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
    </ContentLayout>
  );
}
