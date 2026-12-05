import { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import { Handshake, Sword, Trophy } from '@phosphor-icons/react';
import { rankPKPlayers } from '@/engines/pkEngine';
import { PKPlayer, PKQuestion, PKRoom } from '@/types/pk';
import styles from './PKResultView.module.css';

interface PKResultViewProps {
  room: PKRoom;
  players: PKPlayer[];
  questions: PKQuestion[];
  currentUserId: string;
  onRematch: () => void;
  onBackToArena: () => void;
}

export function PKResultView({
  room,
  players,
  questions,
  currentUserId,
  onRematch,
  onBackToArena,
}: PKResultViewProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const ranked = useMemo(() => rankPKPlayers(players), [players]);
  const isHost = room.host_id === currentUserId;
  const isWinner = room.winner_id === currentUserId;
  const isDraw = room.winner_id === null && ranked.length >= 2;

  useEffect(() => {
    if (isWinner) {
      void confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
    }
  }, [isWinner]);

  const headline = isDraw
    ? 'Hòa điểm kịch tính!'
    : isWinner
    ? 'Chiến thắng!'
    : 'Hoàn thành trận đấu!';

  return (
    <div className={styles.container}>
      <div className={styles.heroCard}>
        <div className={styles.trophy} aria-hidden="true">
          {isWinner ? (
            <Trophy size={36} weight="regular" />
          ) : isDraw ? (
            <Handshake size={36} weight="regular" />
          ) : (
            <Sword size={36} weight="regular" />
          )}
        </div>
        <h1 className={styles.title}>{headline}</h1>
        <p className={styles.subtitle}>
          {room.quiz_title} · {room.subset_label}
        </p>

        <div className={styles.standings}>
          {ranked.map((p, idx) => {
            const isMe = p.user_id === currentUserId;
            const accuracy =
              room.total_questions > 0
                ? Math.round((p.correct_count / room.total_questions) * 100)
                : 0;
            const avgTimeSec =
              p.correct_count > 0 || Object.keys(p.answers).length > 0
                ? (p.total_time_ms / Math.max(1, Object.keys(p.answers).length) / 1000).toFixed(1)
                : '0.0';

            return (
              <div
                key={p.user_id}
                className={`${styles.rankRow} ${isMe ? styles.rankRowMe : ''} ${
                  idx === 0 ? styles.rankFirst : ''
                }`}
              >
                <div className={styles.rankPos}>#{idx + 1}</div>
                <div className={styles.rankInfo}>
                  <div className={styles.rankName}>
                    {p.display_name} {isMe ? '(Bạn)' : ''}
                  </div>
                  <div className={styles.rankMeta}>
                    {p.correct_count}/{room.total_questions} đúng ({accuracy}%) • Chuỗi tối đa{' '}
                    {p.max_streak} • TB {avgTimeSec}s/câu
                  </div>
                </div>
                <div className={styles.rankScore}>{p.score} điểm</div>
              </div>
            );
          })}
        </div>

        <div className={styles.actions}>
          {isHost && (
            <button type="button" className={styles.primaryBtn} onClick={onRematch}>
              Đấu lại (Rematch)
            </button>
          )}
          <button type="button" className={styles.secondaryBtn} onClick={onBackToArena}>
            Quay lại Sảnh PK
          </button>
        </div>
      </div>

      {/* Question-by-question comparison */}
      <div className={styles.reviewCard}>
        <h2 className={styles.reviewTitle}>So sánh từng câu hỏi</h2>
        <div className={styles.reviewList}>
          {questions.map((q, idx) => {
            const isOpen = expandedIndex === idx;
            const myAns = players.find((p) => p.user_id === currentUserId)?.answers[String(idx)];

            return (
              <div key={q.id} className={styles.qRow}>
                <button
                  type="button"
                  className={styles.qHeader}
                  onClick={() => setExpandedIndex(isOpen ? null : idx)}
                >
                  <span className={styles.qTitle}>
                    {idx + 1}. {q.question_text}
                  </span>
                  <span
                    className={`${styles.qBadge} ${
                      myAns?.is_correct ? styles.qBadgeOk : styles.qBadgeBad
                    }`}
                  >
                    {myAns?.is_correct ? `+${myAns.points_earned}` : '+0'}
                  </span>
                </button>

                {isOpen && (
                  <div className={styles.qBody}>
                    {q.options.length > 0 && (
                      <div className={styles.correctLine}>
                        Đáp án đúng:{' '}
                        <strong>
                          {q.options
                            .filter((o) => o.is_correct)
                            .map((o) => o.option_text)
                            .join(', ')}
                        </strong>
                      </div>
                    )}
                    {q.fill_in_blank && (
                      <div className={styles.correctLine}>
                        Đáp án đúng:{' '}
                        <strong>{q.fill_in_blank.acceptable_answers.join(' / ')}</strong>
                      </div>
                    )}

                    <div className={styles.playerCompareList}>
                      {ranked.map((p) => {
                        const ans = p.answers[String(idx)];
                        const text = ans
                          ? ans.text_answer ||
                            q.options
                              .filter((o) => ans.selected_option_ids.includes(o.id))
                              .map((o) => o.option_text)
                              .join(', ') ||
                            '(Chưa chọn)'
                          : '(Không trả lời)';
                        return (
                          <div key={p.user_id} className={styles.compareRow}>
                            <span>{p.display_name}:</span>
                            <strong
                              className={ans?.is_correct ? styles.textOk : styles.textBad}
                            >
                              {text} ({ans ? `${(ans.time_ms / 1000).toFixed(1)}s` : '-'})
                            </strong>
                          </div>
                        );
                      })}
                    </div>

                    {q.explanation && (
                      <p className={styles.explanation}>Giải thích: {q.explanation}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
