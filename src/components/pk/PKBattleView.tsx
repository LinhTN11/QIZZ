import { useEffect, useMemo, useState } from 'react';
import { Check, Fire } from '@phosphor-icons/react';
import { AnswerOption as AnswerOptionView } from '@/components/quiz/AnswerOption';
import { FillInBlank } from '@/components/quiz/FillInBlank';
import { QuestionDisplay } from '@/components/quiz/QuestionDisplay';
import { rankPKPlayers } from '@/engines/pkEngine';
import { Question, QuestionType } from '@/types/models';
import { PKPlayer, PKQuestion, PKRoom } from '@/types/pk';
import styles from './PKBattleView.module.css';

interface PKBattleViewProps {
  room: PKRoom;
  players: PKPlayer[];
  questions: PKQuestion[];
  currentUserId: string;
  onSubmitAnswer: (
    questionIndex: number,
    userAnswer: { selectedOptionIds: string[]; textAnswer: string | null },
    elapsedMs: number,
  ) => Promise<void>;
  onLeaveRoom: () => void;
}

export function PKBattleView({
  room,
  players,
  questions,
  currentUserId,
  onSubmitAnswer,
  onLeaveRoom,
}: PKBattleViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [textAnswer, setTextAnswer] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    setSelectedOptionIds([]);
    setTextAnswer('');
    setIsSubmitting(false);
  }, [room.current_question_index, room.status]);

  const ranked = useMemo(() => rankPKPlayers(players), [players]);
  const me = players.find((p) => p.user_id === currentUserId);
  const opponent = players.find((p) => p.user_id !== currentUserId);

  const qIdx = room.current_question_index;
  const activeQuestion = questions[qIdx];
  const myAnswer = me?.answers[String(qIdx)];
  const isReveal = room.status === 'question_reveal';
  const isDisabled = isReveal || Boolean(myAnswer) || isSubmitting || room.status !== 'playing';

  const secondsLeft = room.phase_ends_at
    ? Math.max(0, Math.ceil((room.phase_ends_at - nowMs) / 1000))
    : 0;

  const timeProgressPct = (() => {
    if (!room.phase_started_at || !room.phase_ends_at) return 100;
    const total = Math.max(1000, room.phase_ends_at - room.phase_started_at);
    const rem = Math.max(0, room.phase_ends_at - nowMs);
    return Math.min(100, Math.round((rem / total) * 100));
  })();

  if (room.status === 'countdown') {
    return (
      <div className={styles.countdownWrap}>
        <div className={styles.countdownNumber}>{Math.max(1, secondsLeft)}</div>
        <div className={styles.countdownText}>Chuẩn bị đấu PK...</div>
        <div className={styles.countdownSub}>{room.quiz_title}</div>
      </div>
    );
  }

  if (!activeQuestion) {
    return (
      <div className={styles.countdownWrap}>
        <div className={styles.countdownText}>Đang tải câu hỏi...</div>
      </div>
    );
  }

  const questionModel: Question = {
    id: activeQuestion.id,
    quiz_set_id: activeQuestion.quiz_set_id,
    type: activeQuestion.type,
    order_index: activeQuestion.order_index,
    question_text: activeQuestion.question_text,
    explanation: activeQuestion.explanation,
    image_url: activeQuestion.image_url,
    created_at: room.created_at,
    updated_at: room.updated_at,
  };

  const submitNow = async (opts: string[], text: string | null) => {
    if (isDisabled) return;
    setIsSubmitting(true);
    const elapsedMs = room.phase_started_at ? Date.now() - room.phase_started_at : 1000;
    try {
      await onSubmitAnswer(qIdx, { selectedOptionIds: opts, textAnswer: text }, elapsedMs);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOptionClick = (optId: string) => {
    if (isDisabled) return;
    if (activeQuestion.type === QuestionType.SINGLE_CHOICE) {
      setSelectedOptionIds([optId]);
      void submitNow([optId], null);
    } else {
      setSelectedOptionIds((prev) =>
        prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId],
      );
    }
  };

  const displayedSelectedIds = myAnswer ? myAnswer.selected_option_ids : selectedOptionIds;

  return (
    <div className={styles.arena}>
      {/* Top Scoreboard HUD */}
      <header className={styles.hud}>
        <button type="button" className={styles.quitBtn} onClick={onLeaveRoom}>
          Thoát
        </button>

        {room.mode === '1v1' && me && opponent ? (
          <div className={styles.vsHud}>
            <div className={styles.vsSide}>
              <div className={styles.vsName}>{me.display_name} (Bạn)</div>
              <div className={styles.vsScoreRow}>
                <strong className={styles.vsScore}>{me.score}</strong>
                {me.streak >= 2 && (
                  <span className={styles.streakTag}>
                    <Fire size={13} weight="fill" aria-hidden="true" />
                    <span>{me.streak}</span>
                  </span>
                )}
                {me.answers[String(qIdx)] && (
                  <span className={styles.answeredTag} aria-label="Đã trả lời">
                    <Check size={12} weight="bold" aria-hidden="true" />
                  </span>
                )}
              </div>
            </div>
            <div className={styles.vsBadge}>VS</div>
            <div className={`${styles.vsSide} ${styles.vsSideRight}`}>
              <div className={styles.vsName}>{opponent.display_name}</div>
              <div className={styles.vsScoreRow}>
                {opponent.answers[String(qIdx)] && (
                  <span className={styles.answeredTag} aria-label="Đã trả lời">
                    <Check size={12} weight="bold" aria-hidden="true" />
                  </span>
                )}
                {opponent.streak >= 2 && (
                  <span className={styles.streakTag}>
                    <Fire size={13} weight="fill" aria-hidden="true" />
                    <span>{opponent.streak}</span>
                  </span>
                )}
                <strong className={styles.vsScore}>{opponent.score}</strong>
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.multiHud}>
            {ranked.slice(0, 4).map((p, idx) => (
              <div
                key={p.user_id}
                className={`${styles.miniPlayer} ${p.user_id === currentUserId ? styles.miniPlayerMe : ''}`}
              >
                <span>#{idx + 1} {p.display_name}</span>
                <strong>{p.score}</strong>
                {p.answers[String(qIdx)] && (
                  <span className={styles.answeredTag} aria-label="Đã trả lời">
                    <Check size={12} weight="bold" aria-hidden="true" />
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className={styles.qCounter}>
          Câu <strong>{qIdx + 1}</strong> / {room.total_questions}
        </div>
      </header>

      {/* Timer bar */}
      <div className={styles.timerBarWrap}>
        <div
          className={`${styles.timerBarFill} ${secondsLeft <= 5 && room.status === 'playing' ? styles.timerUrgent : ''}`}
          style={{ width: `${timeProgressPct}%` }}
        />
        <span className={styles.timerBadge}>
          {isReveal ? 'Đáp án đúng' : `${secondsLeft}s`}
        </span>
      </div>

      {/* Main Question Area */}
      <main className={styles.main}>
        <QuestionDisplay question={questionModel}>
          <div className={styles.optionsArea}>
            {(activeQuestion.type === QuestionType.SINGLE_CHOICE ||
              activeQuestion.type === QuestionType.MULTIPLE_CHOICE) && (
              <>
                {activeQuestion.options.map((opt, idx) => {
                  const isSel = displayedSelectedIds.includes(opt.id);
                  let isCorrectFeedback: boolean | undefined;
                  let isIncorrectFeedback: boolean | undefined;

                  if (isReveal) {
                    if (opt.is_correct) {
                      isCorrectFeedback = true;
                    } else if (isSel) {
                      isIncorrectFeedback = true;
                    }
                  }

                  return (
                    <AnswerOptionView
                      key={opt.id}
                      optionText={opt.option_text}
                      labelIndex={idx}
                      isSelected={isSel}
                      isCorrectFeedback={isCorrectFeedback}
                      isIncorrectFeedback={isIncorrectFeedback}
                      isDisabled={isDisabled}
                      onClick={() => handleOptionClick(opt.id)}
                    />
                  );
                })}

                {activeQuestion.type === QuestionType.MULTIPLE_CHOICE && !isDisabled && (
                  <button
                    type="button"
                    className={styles.multiSubmitBtn}
                    disabled={selectedOptionIds.length === 0}
                    onClick={() => void submitNow(selectedOptionIds, null)}
                  >
                    Chốt đáp án
                  </button>
                )}
              </>
            )}

            {activeQuestion.type === QuestionType.FILL_IN_BLANK && (
              <FillInBlank
                value={myAnswer?.text_answer ?? textAnswer}
                onChange={setTextAnswer}
                onSubmit={() => void submitNow([], textAnswer)}
                isCorrectFeedback={isReveal && myAnswer ? myAnswer.is_correct : undefined}
                isIncorrectFeedback={isReveal && myAnswer ? !myAnswer.is_correct : undefined}
                isDisabled={isDisabled}
              />
            )}
          </div>

          {myAnswer && !isReveal && (
            <div className={styles.lockedBanner}>
              Đã khóa đáp án! Đang chờ đối thủ hoàn thành...
            </div>
          )}

          {isReveal && (
            <div
              className={`${styles.revealBanner} ${
                myAnswer?.is_correct ? styles.revealCorrect : styles.revealWrong
              }`}
            >
              <div className={styles.revealHeadline}>
                {myAnswer
                  ? myAnswer.is_correct
                    ? `Chính xác! +${myAnswer.points_earned} điểm`
                    : 'Chưa chính xác! (+0 điểm)'
                  : 'Hết giờ! (+0 điểm)'}
              </div>
              {activeQuestion.type === QuestionType.FILL_IN_BLANK && activeQuestion.fill_in_blank && (
                <div className={styles.revealSub}>
                  Đáp án chấp nhận: {activeQuestion.fill_in_blank.acceptable_answers.join(', ')}
                </div>
              )}
              {activeQuestion.explanation && (
                <div className={styles.revealSub}>Giải thích: {activeQuestion.explanation}</div>
              )}
            </div>
          )}
        </QuestionDisplay>
      </main>
    </div>
  );
}
