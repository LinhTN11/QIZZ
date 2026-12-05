import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ArrowRight,
  Handshake,
  Lightning,
  Plus,
  Sword,
  TrendDown,
  Trophy,
} from '@phosphor-icons/react';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { useAuthStore } from '@/stores/authStore';
import { useFeedStore } from '@/stores/feedStore';
import { usePKStore } from '@/stores/pkStore';
import { useQuizStore } from '@/stores/quizStore';
import { QuizSet } from '@/types/models';
import { PKQuizSource } from '@/types/pk';
import styles from './PKArenaPage.module.css';

export function PKArenaPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const myQuizzes = useQuizStore((state) => state.quizSets);
  const fetchMyQuizSets = useQuizStore((state) => state.fetchMyQuizSets);
  const publicQuizzes = useFeedStore((state) => state.publicQuizSets);
  const fetchFeed = useFeedStore((state) => state.fetchFeed);

  const publicRooms = usePKStore((state) => state.publicRooms);
  const subscribePublicRooms = usePKStore((state) => state.subscribePublicRooms);
  const unsubscribePublicRooms = usePKStore((state) => state.unsubscribePublicRooms);
  const joinRoom = usePKStore((state) => state.joinRoom);
  const joinRoomByCode = usePKStore((state) => state.joinRoomByCode);
  const error = usePKStore((state) => state.error);
  const clearError = usePKStore((state) => state.clearError);

  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const [isSetupOpen, setIsSetupOpen] = useState(false);
  const [presetQuiz, setPresetQuiz] = useState<QuizSet | null>(null);
  const [presetSource, setPresetSource] = useState<PKQuizSource>('local');

  useEffect(() => {
    subscribePublicRooms();
    if (user?.id) {
      void fetchMyQuizSets(user.id);
    }
    if (publicQuizzes.length === 0) {
      void fetchFeed(true);
    }
    return () => {
      unsubscribePublicRooms();
    };
  }, [
    user?.id,
    subscribePublicRooms,
    unsubscribePublicRooms,
    fetchMyQuizSets,
    publicQuizzes.length,
    fetchFeed,
  ]);

  const handleOpenCreateModal = (quiz: QuizSet | null = null, source: PKQuizSource = 'local') => {
    clearError();
    setLocalError(null);
    setPresetQuiz(quiz);
    setPresetSource(source);
    setIsSetupOpen(true);
  };

  const handleJoinRoom = async (roomId: string) => {
    if (!user) return;
    setLocalError(null);
    setJoiningId(roomId);
    try {
      await joinRoom(user, roomId);
      navigate(`/pk/room/${roomId}`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể tham gia phòng.');
    } finally {
      setJoiningId(null);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLocalError(null);
    setJoiningId('code');
    try {
      const roomId = await joinRoomByCode(user, roomCodeInput);
      navigate(`/pk/room/${roomId}`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể tìm phòng với mã này.');
    } finally {
      setJoiningId(null);
    }
  };

  const handleQuickMatch = async () => {
    if (!user) return;
    const available = publicRooms.find((r) => r.host_id !== user.id);
    if (available) {
      await handleJoinRoom(available.id);
    } else {
      handleOpenCreateModal(null, 'local');
    }
  };

  const displayedError = localError || error;
  const openRoomsCount = publicRooms.filter((r) => r.host_id !== user?.id).length;

  return (
    <ContentLayout title="Đấu trường PK">
      <div className={styles.container}>
        {/* Asymmetric Hero Bento: Luminous Chartreuse + Porcelain Code Entry */}
        <div className={styles.topRow}>
          <section className={styles.hero}>
            <div className={styles.heroText}>
              <span className={styles.heroBadge}>
                <Sword size={14} weight="regular" aria-hidden="true" />
                <span>Thời gian thực</span>
              </span>
              <h2 className={styles.heroTitle}>Đấu tay đôi &amp; Đấu nhóm</h2>
              <p className={styles.heroSub}>
                Chọn bất kỳ bộ đề nào, chia phần hoặc chọn khoảng câu rồi thách đấu trực tiếp.
              </p>

              <div className={styles.heroStats}>
                <span className={styles.statPill}>
                  <Trophy size={14} weight="regular" aria-hidden="true" />
                  <span>Thắng</span>
                  <strong>{user?.pk_wins ?? 0}</strong>
                </span>
                <span className={styles.statPill}>
                  <Handshake size={14} weight="regular" aria-hidden="true" />
                  <span>Hòa</span>
                  <strong>{user?.pk_draws ?? 0}</strong>
                </span>
                <span className={styles.statPill}>
                  <TrendDown size={14} weight="regular" aria-hidden="true" />
                  <span>Thua</span>
                  <strong>{user?.pk_losses ?? 0}</strong>
                </span>
              </div>
            </div>

            <div className={styles.heroActions}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => handleOpenCreateModal(null, 'local')}
              >
                <Plus size={15} weight="bold" aria-hidden="true" />
                <span>Tạo phòng PK</span>
              </button>
              <button
                type="button"
                className={styles.quickBtn}
                onClick={handleQuickMatch}
                disabled={joiningId !== null}
              >
                <Lightning size={15} weight="regular" aria-hidden="true" />
                <span>Ghép trận nhanh ({openRoomsCount})</span>
              </button>
            </div>
          </section>

          <section className={styles.codeSection} aria-label="Vào phòng bằng mã">
            <h2 className={styles.codeHeading}>Tham gia bằng mã phòng</h2>
            <p className={styles.codeSub}>Nhập mã 6 ký tự từ bạn bè để vào sảnh chờ.</p>
            <form onSubmit={handleJoinByCode} className={styles.codeForm}>
              <input
                id="pk-room-code"
                type="text"
                className={styles.codeInput}
                placeholder="VD: A7K9Q2"
                aria-label="Mã phòng 6 ký tự"
                maxLength={6}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              />
              <button
                type="submit"
                className={styles.joinCodeBtn}
                disabled={!roomCodeInput.trim() || joiningId !== null}
                aria-label="Vào phòng"
              >
                <span>{joiningId === 'code' ? 'Đang vào...' : 'Vào phòng'}</span>
                <span className={styles.joinCircle} aria-hidden="true">
                  <ArrowRight size={14} weight="bold" />
                </span>
              </button>
            </form>
          </section>
        </div>

        {displayedError && <div className={styles.errorBox}>{displayedError}</div>}

        {/* Open Public Rooms */}
        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Phòng công khai đang chờ ({publicRooms.length})</h2>
          </div>

          {publicRooms.length === 0 ? (
            <div className={styles.emptyCard}>
              Hiện chưa có phòng công khai nào đang chờ. Tạo phòng mới hoặc chọn một bộ đề bên dưới để mời đối thủ.
            </div>
          ) : (
            <div className={styles.roomsGrid}>
              {publicRooms.map((room) => (
                <article key={room.id} className={styles.roomCard}>
                  <div className={styles.roomTop}>
                    <span className={styles.roomMode}>
                      {room.mode === '1v1' ? '1 vs 1' : `Nhóm ${room.max_players}`}
                    </span>
                    <span className={styles.roomCount}>
                      {room.player_count}/{room.max_players} người
                    </span>
                  </div>
                  <h3 className={styles.roomTitle}>{room.quiz_title}</h3>
                  <div className={styles.roomMeta}>
                    <span>{room.subset_label}</span>
                    <span>{room.total_questions} câu · {room.time_per_question}s</span>
                  </div>
                  <div className={styles.roomFooter}>
                    <span className={styles.hostName}>Chủ phòng: {room.host_name}</span>
                    <button
                      type="button"
                      className={styles.joinBtn}
                      disabled={joiningId !== null}
                      onClick={() => void handleJoinRoom(room.id)}
                    >
                      {joiningId === room.id ? 'Đang vào...' : 'Vào đấu'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Quick pick from My Quizzes */}
        {myQuizzes.length > 0 && (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Chọn nhanh từ bộ đề của bạn</h2>
            <div className={styles.quickQuizGrid}>
              {myQuizzes.slice(0, 6).map((q) => (
                <div key={q.id} className={styles.quickQuizCard}>
                  <div className={styles.quickQuizInfo}>
                    <div className={styles.quickQuizTitle}>{q.title}</div>
                    <div className={styles.quickQuizMeta}>{q.question_count} câu hỏi</div>
                  </div>
                  <button
                    type="button"
                    className={styles.challengeBtn}
                    onClick={() => handleOpenCreateModal(q, 'local')}
                  >
                    Đấu PK
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <PKSetupModal
        isOpen={isSetupOpen}
        onClose={() => setIsSetupOpen(false)}
        initialQuizSet={presetQuiz}
        initialSource={presetSource}
        hideMerge={presetSource === 'public'}
      />
    </ContentLayout>
  );
}
