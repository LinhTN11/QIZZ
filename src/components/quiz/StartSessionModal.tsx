import { useState, useEffect, useMemo } from 'react';
import { ArrowRight, Check, MagnifyingGlass, X } from '@phosphor-icons/react';
import { QuizSet } from '@/types/models';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { SplitModeSelector } from '@/components/quiz/SplitModeSelector';
import { getSequentialChunks, SessionSplitConfig } from '@/engines/sessionSplitEngine';
import styles from './StartSessionModal.module.css';

export interface StartSessionConfirmConfig {
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  questionLimit: number | null;
  splitConfig: SessionSplitConfig;
  mergeQuizIds: string[];
  selectedChildIds?: string[];
}

interface StartSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (config: StartSessionConfirmConfig) => void | Promise<void>;
  currentQuizSet: QuizSet;
  currentQuestionsCount: number;
  otherQuizSets: QuizSet[];
  childQuizSets?: QuizSet[];
  hideMerge?: boolean;
  isStarting?: boolean;
}

const EMPTY_QUIZ_SETS: QuizSet[] = [];

export function StartSessionModal({
  isOpen,
  onClose,
  onConfirm,
  currentQuizSet,
  currentQuestionsCount,
  otherQuizSets,
  childQuizSets = EMPTY_QUIZ_SETS,
  hideMerge = false,
  isStarting = false,
}: StartSessionModalProps) {
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleAnswers, setShuffleAnswers] = useState(false);
  const [splitConfig, setSplitConfig] = useState<SessionSplitConfig>({ mode: 'all' });
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [selectedChildIds, setSelectedChildIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const childIdSet = useMemo(() => new Set(childQuizSets.map((c) => c.id)), [childQuizSets]);

  const availableOtherQuizzes = useMemo(
    () => otherQuizSets.filter((q) => q.id !== currentQuizSet.id && !childIdSet.has(q.id) && q.question_count > 0),
    [otherQuizSets, currentQuizSet.id, childIdSet],
  );

  const filteredOtherQuizzes = useMemo(
    () => availableOtherQuizzes.filter((q) => q.title.toLowerCase().includes(searchQuery.toLowerCase())),
    [availableOtherQuizzes, searchQuery],
  );

  const childIdsKey = childQuizSets.map((c) => c.id).join(',');

  useEffect(() => {
    if (isOpen) {
      setShuffleQuestions(false);
      setShuffleAnswers(false);
      setSplitConfig({ mode: 'all' });
      setSelectedMergeIds([]);
      setSearchQuery('');
    }
  }, [isOpen, currentQuizSet.id]);

  useEffect(() => {
    if (isOpen) {
      setSelectedChildIds(childIdsKey ? childIdsKey.split(',') : []);
    }
  }, [isOpen, childIdsKey]);

  const selectedChildrenCount = childQuizSets
    .filter((c) => selectedChildIds.includes(c.id))
    .reduce((sum, c) => sum + c.question_count, 0);
  const baseQuestionsCount = childQuizSets.length > 0 ? selectedChildrenCount : currentQuestionsCount;

  const additionalQuestionsCount = availableOtherQuizzes
    .filter((q) => selectedMergeIds.includes(q.id))
    .reduce((sum, q) => sum + q.question_count, 0);
  const totalAvailableQuestions = baseQuestionsCount + additionalQuestionsCount;

  // Compute live summary count & label
  const { finalCount, summaryBadgeText } = useMemo(() => {
    if (totalAvailableQuestions <= 0) {
      return { finalCount: 0, summaryBadgeText: '0 câu' };
    }
    if (splitConfig.mode === 'sequential_chunk') {
      const size = Math.max(1, splitConfig.chunkSize ?? 20);
      const chunks = getSequentialChunks(totalAvailableQuestions, size);
      const idx = Math.max(0, Math.min(splitConfig.chunkIndex ?? 0, chunks.length - 1));
      const chunk = chunks[idx];
      if (chunk) {
        return {
          finalCount: chunk.count,
          summaryBadgeText: `${chunk.label} · ${chunk.count} câu (${chunk.rangeText})`,
        };
      }
    }
    if (splitConfig.mode === 'sequential_range') {
      const start = Math.max(1, Math.min(splitConfig.rangeStart ?? 1, totalAvailableQuestions));
      const end = Math.max(start, Math.min(splitConfig.rangeEnd ?? totalAvailableQuestions, totalAvailableQuestions));
      const count = end - start + 1;
      return {
        finalCount: count,
        summaryBadgeText: `Câu ${start}–${end} · ${count} câu`,
      };
    }
    if (splitConfig.mode === 'random_subset') {
      const count = Math.max(1, Math.min(splitConfig.randomCount ?? 10, totalAvailableQuestions));
      return {
        finalCount: count,
        summaryBadgeText: `Ngẫu nhiên ${count} câu`,
      };
    }
    return {
      finalCount: totalAvailableQuestions,
      summaryBadgeText: `Tất cả ${totalAvailableQuestions} câu`,
    };
  }, [splitConfig, totalAvailableQuestions]);

  const handleStart = () => {
    const legacyLimit =
      splitConfig.mode === 'random_subset' && finalCount < totalAvailableQuestions
        ? finalCount
        : null;

    onConfirm({
      shuffleQuestions,
      shuffleAnswers,
      questionLimit: legacyLimit,
      splitConfig,
      mergeQuizIds: hideMerge ? [] : selectedMergeIds,
      selectedChildIds: childQuizSets.length > 0 ? selectedChildIds : undefined,
    });
  };

  const toggleChildQuiz = (quizId: string) => {
    setSelectedChildIds((prev) =>
      prev.includes(quizId) ? prev.filter((id) => id !== quizId) : [...prev, quizId],
    );
  };

  const toggleMergeQuiz = (quizId: string) => {
    setSelectedMergeIds((prev) =>
      prev.includes(quizId) ? prev.filter((id) => id !== quizId) : [...prev, quizId],
    );
  };

  return (
    <AnimatedModal isOpen={isOpen} onClose={onClose} maxWidth="md" ariaLabel="Cấu hình bài kiểm tra">
      <div className={styles.header}>
        <div className={styles.headerTitleGroup}>
          <h2 className={styles.title}>Cấu hình phiên học</h2>
          <p className={styles.subtitle}>{currentQuizSet.title}</p>
        </div>
        <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Đóng">
          <X size={18} weight="bold" aria-hidden="true" />
        </button>
      </div>

      <div className={styles.body}>
        {/* Sub-decks Selector */}
        {childQuizSets.length > 0 && (
          <div className={styles.section}>
            <div className={styles.subDeckHeader}>
              <h3 className={styles.sectionTitle}>
                Bộ đề con ({selectedChildIds.length}/{childQuizSets.length})
              </h3>
              <button
                type="button"
                className={styles.selectAllBtn}
                onClick={() =>
                  setSelectedChildIds(
                    selectedChildIds.length === childQuizSets.length ? [] : childQuizSets.map((c) => c.id),
                  )
                }
              >
                {selectedChildIds.length === childQuizSets.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
              </button>
            </div>
            <div className={styles.quizListContainer}>
              <div className={styles.quizList}>
                {childQuizSets.map((child) => {
                  const isSelected = selectedChildIds.includes(child.id);
                  return (
                    <button
                      key={child.id}
                      type="button"
                      className={`${styles.quizRow} ${isSelected ? styles.quizRowSelected : ''}`}
                      onClick={() => toggleChildQuiz(child.id)}
                    >
                      <span className={styles.quizCheckbox}>
                        {isSelected && <Check size={11} weight="bold" aria-hidden="true" />}
                      </span>
                      <span className={styles.quizInfo}>
                        <span className={styles.quizTitle}>{child.title}</span>
                        <span className={styles.quizMeta}>{child.question_count} câu hỏi</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Splitting Mode Studio */}
        <SplitModeSelector
          quizSetId={currentQuizSet.id}
          totalAvailableQuestions={totalAvailableQuestions}
          splitConfig={splitConfig}
          onChangeSplitConfig={setSplitConfig}
          shuffleQuestions={shuffleQuestions}
          onSuggestDisableShuffle={() => setShuffleQuestions(false)}
        />

        {/* Shuffling Options */}
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Thứ tự & Đáp án</h3>
          <div className={styles.toggleGrid}>
            <label className={styles.toggleRow}>
              <div className={styles.toggleLabel}>
                <div className={styles.toggleTitle}>Xáo trộn câu hỏi</div>
                <div className={styles.toggleDesc}>Tắt để giữ nguyên thứ tự gốc của bộ đề</div>
              </div>
              <span className={styles.switch}>
                <input
                  type="checkbox"
                  checked={shuffleQuestions}
                  onChange={(e) => setShuffleQuestions(e.target.checked)}
                />
                <span className={styles.slider} />
              </span>
            </label>

            <label className={styles.toggleRow}>
              <div className={styles.toggleLabel}>
                <div className={styles.toggleTitle}>Xáo trộn đáp án</div>
                <div className={styles.toggleDesc}>Đổi thứ tự lựa chọn A, B, C, D ngẫu nhiên</div>
              </div>
              <span className={styles.switch}>
                <input
                  type="checkbox"
                  checked={shuffleAnswers}
                  onChange={(e) => setShuffleAnswers(e.target.checked)}
                />
                <span className={styles.slider} />
              </span>
            </label>
          </div>
        </div>

        {/* Merging Options */}
        {!hideMerge && availableOtherQuizzes.length > 0 && (
          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>Gộp thêm bộ đề khác</h3>
            <div className={styles.searchWrapper}>
              <MagnifyingGlass size={15} weight="bold" className={styles.searchIcon} aria-hidden="true" />
              <input
                type="text"
                placeholder="Tìm bộ đề để gộp..."
                className={styles.searchInput}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className={styles.quizListContainer}>
              {filteredOtherQuizzes.length > 0 ? (
                <div className={styles.quizList}>
                  {filteredOtherQuizzes.map((quiz) => {
                    const isSelected = selectedMergeIds.includes(quiz.id);
                    return (
                      <button
                        key={quiz.id}
                        type="button"
                        className={`${styles.quizRow} ${isSelected ? styles.quizRowSelected : ''}`}
                        onClick={() => toggleMergeQuiz(quiz.id)}
                      >
                        <span className={styles.quizCheckbox}>
                          {isSelected && <Check size={11} weight="bold" aria-hidden="true" />}
                        </span>
                        <span className={styles.quizInfo}>
                          <span className={styles.quizTitle}>{quiz.title}</span>
                          <span className={styles.quizMeta}>{quiz.question_count} câu hỏi</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className={styles.noQuizzes}>Không tìm thấy bộ đề phù hợp.</div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className={styles.footer}>
        <div className={styles.footerSummary}>
          <span className={styles.summaryCaption}>Phạm vi chọn</span>
          <strong className={styles.summaryPill}>{summaryBadgeText}</strong>
        </div>
        <div className={styles.footerActions}>
          <button type="button" className={styles.cancelBtn} onClick={onClose} disabled={isStarting}>
            Hủy
          </button>
          <button
            type="button"
            className={styles.startBtn}
            onClick={handleStart}
            disabled={isStarting || totalAvailableQuestions === 0 || finalCount === 0}
          >
            <span>{isStarting ? 'Đang chuẩn bị...' : 'Bắt đầu'}</span>
            <span className={styles.startBtnIcon}>
              <ArrowRight size={14} weight="bold" aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>
    </AnimatedModal>
  );
}
