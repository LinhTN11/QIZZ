import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { X } from '@phosphor-icons/react';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Checkbox } from '@/components/ui/Checkbox';
import { Select } from '@/components/ui/Select';
import { NumberInput } from '@/components/ui/NumberInput';
import { buildPKQuestionSet, getPKChunkRanges } from '@/engines/pkEngine';
import { useAuthStore } from '@/stores/authStore';
import { useFeedStore } from '@/stores/feedStore';
import { usePKStore } from '@/stores/pkStore';
import { useQuizStore } from '@/stores/quizStore';
import { QuizSet } from '@/types/models';
import { PKQuizSource, PKRangeMode, PKRoomMode, PKSetupConfig } from '@/types/pk';
import styles from './PKSetupModal.module.css';

interface PKSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuizSet?: QuizSet | null;
  initialSource?: PKQuizSource;
  hideMerge?: boolean;
}

const CHUNK_SIZES = [10, 20, 30, 50];
const TIME_OPTIONS = [10, 15, 20, 30, 45, 60];

export function PKSetupModal({
  isOpen,
  onClose,
  initialQuizSet = null,
  initialSource = 'local',
  hideMerge = false,
}: PKSetupModalProps) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const myQuizzes = useQuizStore((state) => state.quizSets);
  const fetchMyQuizSets = useQuizStore((state) => state.fetchMyQuizSets);
  const publicQuizzes = useFeedStore((state) => state.publicQuizSets);
  const fetchFeed = useFeedStore((state) => state.fetchFeed);

  const loadQuizBundle = usePKStore((state) => state.loadQuizBundle);
  const createRoom = usePKStore((state) => state.createRoom);
  const findOrCreateMatchForQuiz = usePKStore((state) => state.findOrCreateMatchForQuiz);

  const [sourceTab, setSourceTab] = useState<PKQuizSource>(initialSource);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizSet | null>(initialQuizSet);
  const [quizSearch, setQuizSearch] = useState('');

  // Subset & quiz options
  const [rangeMode, setRangeMode] = useState<PKRangeMode>('all');
  const [chunkSize, setChunkSize] = useState<number>(20);
  const [chunkIndex, setChunkIndex] = useState<number>(0);
  const [customStart, setCustomStart] = useState<number>(1);
  const [customEnd, setCustomEnd] = useState<number>(20);
  const [limitType, setLimitType] = useState<string>('all');
  const [customLimit, setCustomLimit] = useState<number>(10);
  const [selectedChildIds, setSelectedChildIds] = useState<string[]>([]);
  const [mergeQuizIds, setMergeQuizIds] = useState<string[]>([]);
  const [mergeSearch, setMergeSearch] = useState('');
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleAnswers, setShuffleAnswers] = useState(true);

  // PK Room options
  const [mode, setMode] = useState<PKRoomMode>('1v1');
  const [maxPlayers, setMaxPlayers] = useState<number>(2);
  const [timePerQuestion, setTimePerQuestion] = useState<number>(20);

  const [submittingAction, setSubmittingAction] = useState<'match' | 'private' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const childQuizSets = useMemo(() => {
    if (!selectedQuiz) return [];
    const pool = sourceTab === 'local' ? myQuizzes : publicQuizzes;
    return pool
      .filter((q) => q.parent_quiz_id === selectedQuiz.id)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }, [myQuizzes, publicQuizzes, selectedQuiz, sourceTab]);

  useEffect(() => {
    if (!isOpen) return;
    setSourceTab(initialSource);
    setSelectedQuiz(initialQuizSet);
    setQuizSearch('');
    setRangeMode('all');
    setChunkSize(20);
    setChunkIndex(0);
    setCustomStart(1);
    setCustomEnd(Math.max(1, initialQuizSet?.question_count || 20));
    setLimitType('all');
    setCustomLimit(10);
    setMergeQuizIds([]);
    setMergeSearch('');
    setShuffleQuestions(true);
    setShuffleAnswers(true);
    setMode('1v1');
    setMaxPlayers(2);
    setTimePerQuestion(20);
    setErrorMsg(null);
    setSubmittingAction(null);
  }, [isOpen, initialQuizSet?.id, initialSource]);

  useEffect(() => {
    if (!isOpen) return;
    if (user?.id && myQuizzes.length === 0) {
      void fetchMyQuizSets(user.id);
    }
    if (!initialQuizSet && publicQuizzes.length === 0) {
      void fetchFeed(true);
    }
  }, [isOpen, initialQuizSet, user?.id, myQuizzes.length, publicQuizzes.length, fetchMyQuizSets, fetchFeed]);

  useEffect(() => {
    if (isOpen && childQuizSets.length > 0) {
      setSelectedChildIds(childQuizSets.map((c) => c.id));
    } else if (isOpen) {
      setSelectedChildIds([]);
    }
  }, [isOpen, selectedQuiz?.id, childQuizSets.length]);

  const pickerPool = useMemo(() => {
    const list = sourceTab === 'local' ? myQuizzes : publicQuizzes;
    const q = quizSearch.trim().toLowerCase();
    if (!q) return list.filter((item) => !item.parent_quiz_id);
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [sourceTab, myQuizzes, publicQuizzes, quizSearch]);

  const availableMergeQuizzes = useMemo(() => {
    if (!selectedQuiz || sourceTab !== 'local' || hideMerge) return [];
    const childIdSet = new Set(childQuizSets.map((c) => c.id));
    const q = mergeSearch.trim().toLowerCase();
    return myQuizzes
      .filter((item) => item.id !== selectedQuiz.id && !childIdSet.has(item.id) && item.question_count > 0)
      .filter((item) => !q || item.title.toLowerCase().includes(q));
  }, [myQuizzes, selectedQuiz, sourceTab, hideMerge, mergeSearch, childQuizSets]);

  const mergedExtraCount = useMemo(() => {
    return myQuizzes
      .filter((q) => mergeQuizIds.includes(q.id))
      .reduce((sum, q) => sum + q.question_count, 0);
  }, [myQuizzes, mergeQuizIds]);

  const selectedChildrenCount = useMemo(() => {
    if (childQuizSets.length === 0) return selectedQuiz?.question_count ?? 0;
    return childQuizSets
      .filter((c) => selectedChildIds.includes(c.id))
      .reduce((sum, c) => sum + c.question_count, 0);
  }, [childQuizSets, selectedChildIds, selectedQuiz?.question_count]);

  const totalPoolQuestions = selectedChildrenCount + mergedExtraCount;
  const chunkRanges = useMemo(
    () => getPKChunkRanges(totalPoolQuestions, chunkSize),
    [totalPoolQuestions, chunkSize],
  );

  useEffect(() => {
    if (chunkIndex >= chunkRanges.length && chunkRanges.length > 0) {
      setChunkIndex(0);
    }
  }, [chunkIndex, chunkRanges.length]);

  const activeRangeCount = (() => {
    if (totalPoolQuestions <= 0) return 0;
    if (rangeMode === 'chunk' && chunkRanges[chunkIndex]) {
      const r = chunkRanges[chunkIndex];
      return r.end - r.start + 1;
    }
    if (rangeMode === 'custom') {
      const s = Math.max(1, Math.min(customStart, totalPoolQuestions));
      const e = Math.max(s, Math.min(customEnd, totalPoolQuestions));
      return e - s + 1;
    }
    return totalPoolQuestions;
  })();

  const finalLimit = (() => {
    if (limitType === 'all') return null;
    const parsed = limitType === 'custom' ? Math.max(1, customLimit) : parseInt(limitType, 10);
    return Math.min(parsed, Math.max(1, activeRangeCount));
  })();

  const effectiveQuestionCount = finalLimit ?? activeRangeCount;

  const handleToggleMerge = (quizId: string) => {
    setMergeQuizIds((prev) =>
      prev.includes(quizId) ? prev.filter((id) => id !== quizId) : [...prev, quizId],
    );
  };

  const handleToggleChild = (childId: string) => {
    setSelectedChildIds((prev) =>
      prev.includes(childId) ? prev.filter((id) => id !== childId) : [...prev, childId],
    );
  };

  const handleStartPK = async (isPublicMatchmaking: boolean) => {
    if (!user) {
      setErrorMsg('Bạn cần đăng nhập để đấu PK.');
      return;
    }
    if (!selectedQuiz) {
      setErrorMsg('Vui lòng chọn một bộ đề trước khi bắt đầu.');
      return;
    }
    if (childQuizSets.length > 0 && selectedChildIds.length === 0) {
      setErrorMsg('Vui lòng chọn ít nhất 1 bộ đề con để đấu PK.');
      return;
    }

    setErrorMsg(null);
    setSubmittingAction(isPublicMatchmaking ? 'match' : 'private');

    try {
      const effectiveMerge = sourceTab === 'local' && !hideMerge ? mergeQuizIds : [];
      const effectiveChildren = childQuizSets.length > 0 ? selectedChildIds : [];
      const bundle = await loadQuizBundle(
        selectedQuiz.id,
        sourceTab,
        effectiveMerge,
        effectiveChildren,
      );

      const config: PKSetupConfig = {
        quizSetId: selectedQuiz.id,
        quizSource: sourceTab,
        rangeMode,
        chunkSize,
        chunkIndex,
        customStart,
        customEnd,
        questionLimit: finalLimit,
        mergeQuizIds: effectiveMerge,
        shuffleQuestions,
        shuffleAnswers,
        mode,
        maxPlayers: mode === '1v1' ? 2 : maxPlayers,
        timePerQuestion,
        isPublic: isPublicMatchmaking,
      };

      const { pkQuestions, subsetLabel } = buildPKQuestionSet(
        bundle.questions,
        bundle.answerOptions,
        bundle.fillInBlankAnswers,
        config,
      );

      const chosenSubTitle =
        effectiveChildren.length === 1
          ? childQuizSets.find((c) => c.id === effectiveChildren[0])?.title
          : effectiveChildren.length > 1 && effectiveChildren.length < childQuizSets.length
          ? `${effectiveChildren.length}/${childQuizSets.length} bộ đề con`
          : null;
      const finalSubsetLabel = chosenSubTitle ? `${chosenSubTitle} • ${subsetLabel}` : subsetLabel;

      if (pkQuestions.length === 0) {
        throw new Error('Bộ đề này chỉ có câu tự luận hoặc không có câu hỏi hợp lệ để đấu PK.');
      }

      if (isPublicMatchmaking) {
        const { roomId } = await findOrCreateMatchForQuiz(
          user,
          bundle.quizSet,
          pkQuestions,
          finalSubsetLabel,
          config,
        );
        onClose();
        navigate(`/pk/room/${roomId}`);
      } else {
        const roomId = await createRoom(user, bundle.quizSet, pkQuestions, finalSubsetLabel, config);
        onClose();
        navigate(`/pk/room/${roomId}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể khởi tạo phòng PK.');
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <AnimatedModal isOpen={isOpen} onClose={onClose} maxWidth="lg" ariaLabel="Thiết lập đấu PK">
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>Thiết lập đấu PK</h2>
          <p className={styles.subtitle}>
            Chọn bộ đề, tách bộ đề con hoặc giới hạn số câu và tìm đối thủ thời gian thực
          </p>
        </div>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Đóng">
          <X size={18} weight="bold" aria-hidden="true" />
        </button>
      </div>

        <div className={styles.body}>
          {/* 1. Quiz Picker (shown when no initialQuizSet or user clicks Đổi bộ đề) */}
          {!initialQuizSet && (
            <div className={styles.section}>
              <div className={styles.sectionHeaderRow}>
                <h3 className={styles.sectionTitle}>1. Chọn bộ đề</h3>
                <div className={styles.sourceTabs}>
                  <button
                    type="button"
                    className={`${styles.sourceTab} ${sourceTab === 'local' ? styles.sourceTabActive : ''}`}
                    onClick={() => {
                      setSourceTab('local');
                      setSelectedQuiz(null);
                      setMergeQuizIds([]);
                    }}
                  >
                    Của tôi ({myQuizzes.length})
                  </button>
                  <button
                    type="button"
                    className={`${styles.sourceTab} ${sourceTab === 'public' ? styles.sourceTabActive : ''}`}
                    onClick={() => {
                      setSourceTab('public');
                      setSelectedQuiz(null);
                      setMergeQuizIds([]);
                    }}
                  >
                    Công khai ({publicQuizzes.length})
                  </button>
                </div>
              </div>

              <input
                type="search"
                className={styles.searchInput}
                placeholder="Tìm tên bộ đề hoặc nhãn..."
                value={quizSearch}
                onChange={(e) => setQuizSearch(e.target.value)}
              />

              <div className={styles.quizPickerList}>
                {pickerPool.length === 0 ? (
                  <div className={styles.emptyNotice}>Không có bộ đề phù hợp.</div>
                ) : (
                  pickerPool.map((q) => {
                    const isPicked = selectedQuiz?.id === q.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        className={`${styles.quizPickItem} ${isPicked ? styles.quizPickItemActive : ''}`}
                        onClick={() => {
                          setSelectedQuiz(q);
                          setRangeMode('all');
                          setChunkIndex(0);
                          setCustomStart(1);
                          setCustomEnd(Math.max(1, q.question_count));
                          setMergeQuizIds([]);
                        }}
                      >
                        <div className={styles.quizPickTitle}>{q.title}</div>
                        <div className={styles.quizPickMeta}>{q.question_count} câu</div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {selectedQuiz && (
            <>
              <div className={styles.summaryCard}>
                <div>
                  <div className={styles.summaryLabel}>Bộ đề thi đấu</div>
                  <div className={styles.summaryTitle}>{selectedQuiz.title}</div>
                </div>
                <div className={styles.summaryBadge}>
                  {totalPoolQuestions} câu khả dụng
                </div>
              </div>

              {/* Sub-deck picker when selectedQuiz is a parent deck */}
              {childQuizSets.length > 0 && (
                <div className={styles.section}>
                  <div className={styles.sectionHeaderRow}>
                    <h3 className={styles.sectionTitle}>
                      Chọn bộ đề con ({selectedChildIds.length}/{childQuizSets.length})
                    </h3>
                    <button
                      type="button"
                      className={styles.selectAllLink}
                      onClick={() =>
                        setSelectedChildIds(
                          selectedChildIds.length === childQuizSets.length
                            ? []
                            : childQuizSets.map((c) => c.id),
                        )
                      }
                    >
                      {selectedChildIds.length === childQuizSets.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                    </button>
                  </div>
                  <div className={styles.mergeList}>
                    {childQuizSets.map((child) => {
                      const checked = selectedChildIds.includes(child.id);
                      return (
                        <div
                          key={child.id}
                          className={`${styles.mergeItem} ${checked ? styles.mergeItemActive : ''}`}
                          onClick={() => handleToggleChild(child.id)}
                        >
                          <span onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={checked}
                              onChange={() => handleToggleChild(child.id)}
                              onLuminous={checked}
                              ariaLabel={`Chọn bộ đề con ${child.title}`}
                            />
                          </span>
                          <span className={styles.mergeTitle}>{child.title}</span>
                          <span className={styles.mergeCount}>{child.question_count} câu</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2. Subset / Sub-deck selector */}
              <div className={styles.section}>
                <h3 className={styles.sectionTitle}>Chọn bộ đề con / Phạm vi câu hỏi</h3>
                <div className={styles.segmentedRow}>
                  <button
                    type="button"
                    className={`${styles.segBtn} ${rangeMode === 'all' ? styles.segBtnActive : ''}`}
                    onClick={() => setRangeMode('all')}
                  >
                    Tất cả ({totalPoolQuestions})
                  </button>
                  <button
                    type="button"
                    className={`${styles.segBtn} ${rangeMode === 'chunk' ? styles.segBtnActive : ''}`}
                    onClick={() => setRangeMode('chunk')}
                  >
                    Chia bộ đề con
                  </button>
                  <button
                    type="button"
                    className={`${styles.segBtn} ${rangeMode === 'custom' ? styles.segBtnActive : ''}`}
                    onClick={() => setRangeMode('custom')}
                  >
                    Khoảng câu tùy chỉnh
                  </button>
                </div>

                {rangeMode === 'chunk' && (
                  <div className={styles.subPanel}>
                    <div className={styles.chunkSizeRow}>
                      <span className={styles.inlineLabel}>Số câu mỗi phần:</span>
                      <div className={styles.chipRow}>
                        {CHUNK_SIZES.map((size) => (
                          <button
                            key={size}
                            type="button"
                            className={`${styles.chip} ${chunkSize === size ? styles.chipActive : ''}`}
                            onClick={() => {
                              setChunkSize(size);
                              setChunkIndex(0);
                            }}
                          >
                            {size} câu
                          </button>
                        ))}
                      </div>
                    </div>
                    {chunkRanges.length > 0 && (
                      <div className={styles.chunkGrid}>
                        {chunkRanges.map((range) => (
                          <button
                            key={range.index}
                            type="button"
                            className={`${styles.chunkBtn} ${chunkIndex === range.index ? styles.chunkBtnActive : ''}`}
                            onClick={() => setChunkIndex(range.index)}
                          >
                            {range.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {rangeMode === 'custom' && (
                  <div className={styles.customRangeRow}>
                    <div className={styles.rangeField}>
                      <span className={styles.inlineLabel}>Từ câu</span>
                      <NumberInput
                        min={1}
                        max={Math.max(1, totalPoolQuestions)}
                        value={customStart}
                        onChange={(v) => setCustomStart(Math.max(1, v))}
                      />
                    </div>
                    <div className={styles.rangeField}>
                      <span className={styles.inlineLabel}>Đến câu</span>
                      <NumberInput
                        min={customStart}
                        max={Math.max(1, totalPoolQuestions)}
                        value={customEnd}
                        onChange={(v) => setCustomEnd(Math.max(customStart, v))}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Question limit & shuffle */}
              <div className={styles.section}>
                <h3 className={styles.sectionTitle}>Giới hạn số câu & Xáo trộn</h3>
                <div className={styles.limitRow}>
                  <Select
                    className={styles.select}
                    value={limitType}
                    onChange={setLimitType}
                    options={[
                      { value: 'all', label: `Lấy toàn bộ phạm vi (${activeRangeCount} câu)` },
                      { value: '10', label: 'Ngẫu nhiên 10 câu' },
                      { value: '20', label: 'Ngẫu nhiên 20 câu' },
                      { value: '30', label: 'Ngẫu nhiên 30 câu' },
                      { value: '50', label: 'Ngẫu nhiên 50 câu' },
                      { value: 'custom', label: 'Số câu tùy chỉnh...' },
                    ]}
                  />
                  {limitType === 'custom' && (
                    <div className={styles.customLimitBox}>
                      <NumberInput
                        min={1}
                        max={Math.max(1, activeRangeCount)}
                        value={customLimit}
                        onChange={setCustomLimit}
                      />
                      <span className={styles.inlineLabel}>câu</span>
                    </div>
                  )}
                </div>

                <div className={styles.toggleGrid}>
                  <div className={styles.toggleItem}>
                    <Checkbox
                      checked={shuffleQuestions}
                      onChange={setShuffleQuestions}
                      label="Xáo trộn thứ tự câu hỏi"
                    />
                  </div>
                  <div className={styles.toggleItem}>
                    <Checkbox
                      checked={shuffleAnswers}
                      onChange={setShuffleAnswers}
                      label="Xáo trộn đáp án A/B/C/D"
                    />
                  </div>
                </div>
              </div>

              {/* 4. Optional Merge (local library only) */}
              {sourceTab === 'local' && !hideMerge && myQuizzes.length > 1 && (
                <div className={styles.section}>
                  <h3 className={styles.sectionTitle}>Gộp thêm bộ đề của bạn (tuỳ chọn)</h3>
                  <input
                    type="search"
                    className={styles.searchInput}
                    placeholder="Tìm bộ đề để gộp..."
                    value={mergeSearch}
                    onChange={(e) => setMergeSearch(e.target.value)}
                  />
                  <div className={styles.mergeList}>
                    {availableMergeQuizzes.map((q) => {
                      const checked = mergeQuizIds.includes(q.id);
                      return (
                        <div
                          key={q.id}
                          className={`${styles.mergeItem} ${checked ? styles.mergeItemActive : ''}`}
                          onClick={() => handleToggleMerge(q.id)}
                        >
                          <span onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={checked}
                              onChange={() => handleToggleMerge(q.id)}
                              onLuminous={checked}
                              ariaLabel={`Gộp bộ đề ${q.title}`}
                            />
                          </span>
                          <span className={styles.mergeTitle}>{q.title}</span>
                          <span className={styles.mergeCount}>{q.question_count} câu</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 5. Battle Mode & Timer */}
              <div className={styles.section}>
                <h3 className={styles.sectionTitle}>Thể thức & Thời gian mỗi câu</h3>
                <div className={styles.chipRow}>
                  <button
                    type="button"
                    className={`${styles.modeCard} ${mode === '1v1' ? styles.modeCardActive : ''}`}
                    onClick={() => {
                      setMode('1v1');
                      setMaxPlayers(2);
                    }}
                  >
                    <strong>1 vs 1</strong>
                    <span>Đấu tay đôi (2 người)</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.modeCard} ${mode === 'multiplayer' && maxPlayers === 4 ? styles.modeCardActive : ''}`}
                    onClick={() => {
                      setMode('multiplayer');
                      setMaxPlayers(4);
                    }}
                  >
                    <strong>Đấu nhóm 4</strong>
                    <span>Tối đa 4 người</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.modeCard} ${mode === 'multiplayer' && maxPlayers === 8 ? styles.modeCardActive : ''}`}
                    onClick={() => {
                      setMode('multiplayer');
                      setMaxPlayers(8);
                    }}
                  >
                    <strong>Đấu nhóm 8</strong>
                    <span>Tối đa 8 người</span>
                  </button>
                </div>

                <div className={styles.timerRow}>
                  <span className={styles.inlineLabel}>Thời gian/câu:</span>
                  <div className={styles.chipRow}>
                    {TIME_OPTIONS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        className={`${styles.chip} ${timePerQuestion === sec ? styles.chipActive : ''}`}
                        onClick={() => setTimePerQuestion(sec)}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {errorMsg && <div className={styles.errorBox}>{errorMsg}</div>}
        </div>

        <div className={styles.footer}>
          <div className={styles.footerInfo}>
            <span>
              Số câu đấu: <strong>{effectiveQuestionCount}</strong>
            </span>
            <span>•</span>
            <span>
              {mode === '1v1' ? '1v1 (2 người)' : `Nhóm (${maxPlayers} người)`} • {timePerQuestion}s/câu
            </span>
          </div>
          <div className={styles.footerActions}>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={!selectedQuiz || submittingAction !== null}
              onClick={() => handleStartPK(false)}
            >
              {submittingAction === 'private' ? 'Đang tạo...' : 'Tạo phòng riêng (Mã)'}
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={!selectedQuiz || submittingAction !== null}
              onClick={() => handleStartPK(true)}
            >
              {submittingAction === 'match' ? 'Đang tìm đối thủ...' : 'Tìm đối thủ (Công khai)'}
            </button>
          </div>
        </div>
    </AnimatedModal>
  );
}
