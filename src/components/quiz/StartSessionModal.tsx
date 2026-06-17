import { useState, useEffect } from 'react';
import { QuizSet } from '@/types/models';
import { Select } from '@/components/ui/Select';
import { NumberInput } from '@/components/ui/NumberInput';
import styles from './StartSessionModal.module.css';

interface StartSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (config: {
    shuffleQuestions: boolean;
    shuffleAnswers: boolean;
    questionLimit: number | null;
    mergeQuizIds: string[];
  }) => void;
  currentQuizSet: QuizSet;
  currentQuestionsCount: number;
  otherQuizSets: QuizSet[];
  /** When true, hides the merge section entirely and forces mergeQuizIds to [] */
  hideMerge?: boolean;
}

export function StartSessionModal({
  isOpen,
  onClose,
  onConfirm,
  currentQuizSet,
  currentQuestionsCount,
  otherQuizSets,
  hideMerge = false,
}: StartSessionModalProps) {
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [shuffleAnswers, setShuffleAnswers] = useState(false);
  const [limitType, setLimitType] = useState<string>('all');
  const [customLimit, setCustomLimit] = useState<number>(10);
  const [selectedMergeIds, setSelectedMergeIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Filter out the current quiz set from other quiz sets
  const availableOtherQuizzes = otherQuizSets.filter(
    (q) => q.id !== currentQuizSet.id
  );

  // Filter quizzes by search query
  const filteredOtherQuizzes = availableOtherQuizzes.filter((q) =>
    q.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Reset states when modal opens
  useEffect(() => {
    if (isOpen) {
      setShuffleQuestions(false);
      setShuffleAnswers(false);
      setLimitType('all');
      setCustomLimit(10);
      setSelectedMergeIds([]);
      setSearchQuery('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Calculate total questions in current selection
  const selectedQuizzes = availableOtherQuizzes.filter((q) =>
    selectedMergeIds.includes(q.id)
  );
  const additionalQuestionsCount = selectedQuizzes.reduce(
    (sum, q) => sum + q.question_count,
    0
  );
  const totalAvailableQuestions = currentQuestionsCount + additionalQuestionsCount;

  // Determine final limit
  let finalLimit: number | null = null;
  if (limitType === 'custom') {
    finalLimit = Math.max(1, customLimit);
  } else if (limitType !== 'all') {
    finalLimit = parseInt(limitType, 10);
  }

  // Cap final limit to total available questions
  if (finalLimit !== null && finalLimit > totalAvailableQuestions) {
    finalLimit = totalAvailableQuestions;
  }

  const handleStart = () => {
    onConfirm({
      shuffleQuestions,
      shuffleAnswers,
      questionLimit: finalLimit,
      mergeQuizIds: hideMerge ? [] : selectedMergeIds,
    });
  };

  const toggleMergeQuiz = (quizId: string) => {
    setSelectedMergeIds((prev) =>
      prev.includes(quizId) ? prev.filter((id) => id !== quizId) : [...prev, quizId]
    );
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>Cấu hình bài kiểm tra</h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div className={styles.body}>
          {/* Card Info Summary */}
          <div className={styles.summaryCard}>
            <div className={styles.summaryLabel}>Bộ đề chính:</div>
            <div className={styles.summaryTitle}>{currentQuizSet.title}</div>
            <div className={styles.summaryInfo}>
              <span>{currentQuestionsCount} câu hỏi</span>
              {selectedMergeIds.length > 0 && (
                <span className={styles.mergedCount}>
                  + gộp {selectedMergeIds.length} bộ đề ({additionalQuestionsCount} câu)
                </span>
              )}
            </div>
          </div>

          {/* Shuffling Options */}
          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>Xáo trộn câu hỏi & đáp án</h3>
            <div className={styles.toggleGrid}>
              <div className={styles.toggleRow}>
                <div className={styles.toggleLabel}>
                  <div className={styles.toggleTitle}>Xáo trộn câu hỏi</div>
                  <div className={styles.toggleDesc}>Hiển thị câu hỏi theo thứ tự ngẫu nhiên</div>
                </div>
                <label className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={shuffleQuestions}
                    onChange={(e) => setShuffleQuestions(e.target.checked)}
                  />
                  <span className={styles.slider} />
                </label>
              </div>

              <div className={styles.toggleRow}>
                <div className={styles.toggleLabel}>
                  <div className={styles.toggleTitle}>Xáo trộn đáp án</div>
                  <div className={styles.toggleDesc}>Thứ tự các lựa chọn A, B, C, D sẽ thay đổi ngẫu nhiên</div>
                </div>
                <label className={styles.switch}>
                  <input
                    type="checkbox"
                    checked={shuffleAnswers}
                    onChange={(e) => setShuffleAnswers(e.target.checked)}
                  />
                  <span className={styles.slider} />
                </label>
              </div>
            </div>
          </div>

          {/* Splitting Options (Subset Limit) */}
          <div className={styles.section}>
            <h3 className={styles.sectionTitle}>Giới hạn số câu hỏi (Tách bộ đề)</h3>
            <p className={styles.hintText}>
              Thích hợp cho các bộ câu hỏi dài (100 - 200 câu) để tạo bài kiểm tra nhỏ lẻ.
            </p>
            <div className={styles.limitControls}>
              <Select
                className={styles.select}
                value={limitType}
                onChange={setLimitType}
                options={[
                  { value: 'all', label: `Kiểm tra tất cả (${totalAvailableQuestions} câu)` },
                  { value: '10', label: 'Lấy ngẫu nhiên 10 câu' },
                  { value: '20', label: 'Lấy ngẫu nhiên 20 câu' },
                  { value: '50', label: 'Lấy ngẫu nhiên 50 câu' },
                  { value: '100', label: 'Lấy ngẫu nhiên 100 câu' },
                  { value: 'custom', label: 'Số câu tùy chỉnh...' },
                ]}
              />

              {limitType === 'custom' && (
                <div className={styles.customLimitContainer}>
                  <NumberInput
                    min={1}
                    max={totalAvailableQuestions}
                    value={customLimit}
                    onChange={setCustomLimit}
                  />
                  <span className={styles.numberInputSuffix}>câu hỏi</span>
                </div>
              )}
            </div>
          </div>

          {/* Merging Options */}
          {!hideMerge && availableOtherQuizzes.length > 0 && (
            <div className={styles.section}>
              <h3 className={styles.sectionTitle}>Gộp thêm bộ câu hỏi khác</h3>
              <div className={styles.searchWrapper}>
                <svg className={styles.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="11" cy="11" r="8"></circle>
                  <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <input
                  type="text"
                  placeholder="Tìm kiếm bộ đề..."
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
                        <div
                          key={quiz.id}
                          className={`${styles.quizRow} ${isSelected ? styles.quizRowSelected : ''}`}
                          onClick={() => toggleMergeQuiz(quiz.id)}
                        >
                          <div className={styles.quizCheckbox}>
                            {isSelected && (
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4">
                                <polyline points="20 6 9 17 4 12"></polyline>
                              </svg>
                            )}
                          </div>
                          <div className={styles.quizInfo}>
                            <div className={styles.quizTitle}>{quiz.title}</div>
                            <div className={styles.quizMeta}>{quiz.question_count} câu hỏi</div>
                          </div>
                        </div>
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
            Tổng số câu hỏi: <strong className={styles.highlightText}>{finalLimit || totalAvailableQuestions}</strong>
          </div>
          <div className={styles.footerActions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Hủy
            </button>
            <button type="button" className={styles.startBtn} onClick={handleStart}>
              Bắt đầu học
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
