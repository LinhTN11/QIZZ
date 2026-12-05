import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crown,
  Globe,
  LockSimple,
  Sword,
  Trophy,
} from '@phosphor-icons/react';
import { PKPlayer, PKRoom } from '@/types/pk';
import styles from './PKLobbyView.module.css';

interface PKLobbyViewProps {
  room: PKRoom;
  players: PKPlayer[];
  currentUserId: string;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
}

export function PKLobbyView({
  room,
  players,
  currentUserId,
  onToggleReady,
  onStartMatch,
  onLeaveRoom,
}: PKLobbyViewProps) {
  const [copied, setCopied] = useState(false);

  const isHost = room.host_id === currentUserId;
  const me = players.find((p) => p.user_id === currentUserId);
  const nonHostPlayers = players.filter((p) => p.user_id !== room.host_id);
  const allReady = nonHostPlayers.length > 0 && nonHostPlayers.every((p) => p.is_ready);
  const canStart = isHost && players.length >= 2 && allReady;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.room_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.headerBar}>
        <button type="button" className={styles.leaveBtn} onClick={onLeaveRoom}>
          <ArrowLeft size={14} weight="regular" aria-hidden="true" />
          <span>Rời phòng</span>
        </button>
        <div className={styles.visibilityBadge}>
          {room.is_public ? (
            <>
              <Globe size={14} weight="regular" aria-hidden="true" />
              <span>Phòng công khai</span>
            </>
          ) : (
            <>
              <LockSimple size={14} weight="regular" aria-hidden="true" />
              <span>Phòng riêng</span>
            </>
          )}
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.topInfo}>
          <div>
            <span className={styles.modeTag}>
              {room.mode === '1v1' ? (
                <>
                  <Sword size={13} weight="regular" aria-hidden="true" />
                  <span>Đấu tay đôi 1v1</span>
                </>
              ) : (
                <>
                  <Trophy size={13} weight="regular" aria-hidden="true" />
                  <span>Đấu nhóm ({room.max_players} người)</span>
                </>
              )}
            </span>
            <h1 className={styles.quizTitle}>{room.quiz_title}</h1>
            <div className={styles.metaRow}>
              <span>{room.subset_label}</span>
              <span>{room.total_questions} câu hỏi</span>
              <span>{room.time_per_question}s / câu</span>
            </div>
          </div>

          <div className={styles.codeBox}>
            <span className={styles.codeLabel}>Mã phòng</span>
            <div className={styles.codeValueRow}>
              <strong className={styles.codeValue}>{room.room_code}</strong>
              <button type="button" className={styles.copyBtn} onClick={handleCopyCode}>
                {copied ? 'Đã chép' : 'Sao chép'}
              </button>
            </div>
          </div>
        </div>

        <div className={styles.playersSection}>
          <div className={styles.playersHeader}>
            <h2 className={styles.sectionTitle}>
              Người chơi ({players.length} / {room.max_players})
            </h2>
            {players.length < 2 && (
              <span className={styles.waitingPulse}>Đang chờ đối thủ tham gia...</span>
            )}
          </div>

          <div className={styles.playersGrid}>
            {players.map((p) => {
              const isMe = p.user_id === currentUserId;
              const initial = p.display_name.charAt(0).toUpperCase();
              return (
                <div
                  key={p.user_id}
                  className={`${styles.playerCard} ${isMe ? styles.playerCardMe : ''}`}
                >
                  <div className={styles.avatar}>
                    {p.avatar_url ? (
                      <img src={p.avatar_url} alt={p.display_name} className={styles.avatarImg} />
                    ) : (
                      <span>{initial}</span>
                    )}
                  </div>
                  <div className={styles.playerInfo}>
                    <div className={styles.playerName}>
                      {p.display_name} {isMe ? '(Bạn)' : ''}
                    </div>
                    <div className={styles.playerRole}>
                      {p.is_host ? (
                        <>
                          <Crown size={13} weight="regular" aria-hidden="true" />
                          <span>Chủ phòng</span>
                        </>
                      ) : (
                        'Thách đấu'
                      )}
                    </div>
                  </div>
                  <span
                    className={`${styles.readyBadge} ${
                      p.is_host || p.is_ready ? styles.readyActive : styles.readyWaiting
                    }`}
                  >
                    {p.is_host ? (
                      'Chủ phòng'
                    ) : p.is_ready ? (
                      <>
                        <span>Sẵn sàng</span>
                        <Check size={12} weight="bold" aria-hidden="true" />
                      </>
                    ) : (
                      'Đang chờ'
                    )}
                  </span>
                </div>
              );
            })}

            {Array.from({ length: Math.max(0, room.max_players - players.length) }).map((_, idx) => (
              <div key={`empty-${idx}`} className={styles.emptySlot}>
                <div className={styles.emptySlotIcon}>?</div>
                <span>Đang chờ người chơi...</span>
              </div>
            ))}
          </div>
        </div>

        <div className={styles.actionsFooter}>
          {isHost ? (
            <button
              type="button"
              className={styles.startBtn}
              disabled={!canStart}
              onClick={onStartMatch}
            >
              {players.length < 2
                ? 'Chờ thêm ít nhất 1 đối thủ...'
                : !allReady
                ? 'Chờ tất cả người chơi Sẵn sàng...'
                : 'Bắt đầu trận đấu!'}
            </button>
          ) : (
            <button
              type="button"
              className={`${styles.readyBtn} ${me?.is_ready ? styles.readyBtnActive : ''}`}
              onClick={onToggleReady}
            >
              {me?.is_ready ? 'Đã sẵn sàng (Hủy)' : 'Sẵn sàng đấu!'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
