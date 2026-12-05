import { useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router';
import { PKBattleView } from '@/components/pk/PKBattleView';
import { PKLobbyView } from '@/components/pk/PKLobbyView';
import { PKResultView } from '@/components/pk/PKResultView';
import { rankPKPlayers } from '@/engines/pkEngine';
import { useAuthStore } from '@/stores/authStore';
import { usePKStore } from '@/stores/pkStore';
import styles from './PKRoomPage.module.css';

export function PKRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const currentRoom = usePKStore((state) => state.currentRoom);
  const players = usePKStore((state) => state.players);
  const questions = usePKStore((state) => state.questions);
  const error = usePKStore((state) => state.error);
  const subscribeRoom = usePKStore((state) => state.subscribeRoom);
  const unsubscribeRoom = usePKStore((state) => state.unsubscribeRoom);
  const leaveRoom = usePKStore((state) => state.leaveRoom);
  const toggleReady = usePKStore((state) => state.toggleReady);
  const startMatch = usePKStore((state) => state.startMatch);
  const advanceToQuestion = usePKStore((state) => state.advanceToQuestion);
  const revealQuestion = usePKStore((state) => state.revealQuestion);
  const finishMatch = usePKStore((state) => state.finishMatch);
  const submitPKAnswer = usePKStore((state) => state.submitPKAnswer);
  const recordPKOutcome = usePKStore((state) => state.recordPKOutcome);
  const rematch = usePKStore((state) => state.rematch);

  const transitioningRef = useRef<string | null>(null);

  useEffect(() => {
    if (!roomId) {
      navigate('/pk');
      return;
    }
    subscribeRoom(roomId);
    return () => {
      unsubscribeRoom();
    };
  }, [roomId, subscribeRoom, unsubscribeRoom, navigate]);

  // Coordinator loop: advance phases when timers expire or all players answer
  useEffect(() => {
    if (!currentRoom || !user) return;
    if (
      currentRoom.status !== 'countdown' &&
      currentRoom.status !== 'playing' &&
      currentRoom.status !== 'question_reveal'
    ) {
      transitioningRef.current = null;
      return;
    }

    const isHost = currentRoom.host_id === user.id;
    const sortedIds = [...players].map((p) => p.user_id).sort();
    const isFallbackDriver = !isHost && sortedIds[0] === user.id;

    const checkAndAdvance = () => {
      const now = Date.now();
      const phaseKey = `${currentRoom.status}:${currentRoom.current_question_index}:${currentRoom.phase_started_at}`;
      if (transitioningRef.current === phaseKey) return;

      const phaseEndsAt = currentRoom.phase_ends_at ?? 0;
      const canDriveNow = isHost || (isFallbackDriver && now >= phaseEndsAt + 3000);

      if (currentRoom.status === 'countdown' && now >= phaseEndsAt && canDriveNow) {
        transitioningRef.current = phaseKey;
        void advanceToQuestion(0);
        return;
      }

      if (currentRoom.status === 'playing') {
        const qKey = String(currentRoom.current_question_index);
        const allAnswered =
          players.length >= 2 && players.every((p) => Boolean(p.answers[qKey]));
        if ((allAnswered && isHost) || (now >= phaseEndsAt && canDriveNow)) {
          transitioningRef.current = phaseKey;
          void revealQuestion();
          return;
        }
      }

      if (currentRoom.status === 'question_reveal' && now >= phaseEndsAt && canDriveNow) {
        transitioningRef.current = phaseKey;
        const nextIdx = currentRoom.current_question_index + 1;
        if (nextIdx < currentRoom.total_questions) {
          void advanceToQuestion(nextIdx);
        } else {
          void finishMatch();
        }
      }
    };

    checkAndAdvance();
    const timer = window.setInterval(checkAndAdvance, 250);
    return () => window.clearInterval(timer);
  }, [currentRoom, players, user, advanceToQuestion, revealQuestion, finishMatch]);

  // Record PK outcome when match finishes (also handles opponent disconnect wins)
  useEffect(() => {
    if (currentRoom?.status === 'finished' && user) {
      void recordPKOutcome(user, rankPKPlayers(players));
    }
  }, [currentRoom?.status, currentRoom?.phase_started_at, user, players, recordPKOutcome]);

  const handleLeave = async () => {
    if (user) {
      await leaveRoom(user.id);
    }
    navigate('/pk');
  };

  if (!user) return null;

  if (error && !currentRoom) {
    return (
      <div className={styles.fallbackWrap}>
        <div className={styles.fallbackCard}>
          <p className={styles.errorText}>{error}</p>
          <button type="button" className={styles.backBtn} onClick={() => navigate('/pk')}>
            Quay lại Sảnh PK
          </button>
        </div>
      </div>
    );
  }

  if (!currentRoom) {
    return (
      <div className={styles.fallbackWrap}>
        <div className={styles.loadingText}>Đang kết nối phòng PK...</div>
      </div>
    );
  }

  if (currentRoom.status === 'cancelled') {
    return (
      <div className={styles.fallbackWrap}>
        <div className={styles.fallbackCard}>
          <h2>Phòng PK đã đóng</h2>
          <p>Chủ phòng đã hủy trận đấu hoặc tất cả người chơi đã rời phòng.</p>
          <button type="button" className={styles.backBtn} onClick={() => navigate('/pk')}>
            Quay lại Sảnh PK
          </button>
        </div>
      </div>
    );
  }

  if (currentRoom.status === 'waiting') {
    return (
      <PKLobbyView
        room={currentRoom}
        players={players}
        currentUserId={user.id}
        onToggleReady={() => void toggleReady(user.id)}
        onStartMatch={() => void startMatch()}
        onLeaveRoom={() => void handleLeave()}
      />
    );
  }

  if (currentRoom.status === 'finished') {
    return (
      <PKResultView
        room={currentRoom}
        players={players}
        questions={questions}
        currentUserId={user.id}
        onRematch={() => void rematch(user.id)}
        onBackToArena={() => void handleLeave()}
      />
    );
  }

  return (
    <PKBattleView
      room={currentRoom}
      players={players}
      questions={questions}
      currentUserId={user.id}
      onSubmitAnswer={(qIdx, ans, elapsedMs) => submitPKAnswer(user.id, qIdx, ans, elapsedMs)}
      onLeaveRoom={() => {
        if (confirm('Bạn có chắc muốn thoát giữa trận đấu?')) {
          void handleLeave();
        }
      }}
    />
  );
}
