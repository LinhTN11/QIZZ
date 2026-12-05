import { useState, useEffect } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Image as ImageIcon,
  LinkSimple,
  X,
} from '@phosphor-icons/react';
import { QuestionType } from '@/types/models';
import styles from './QuestionEditor.module.css';
import { compressToWebP } from '@/utils/imageUtils';
import { Checkbox } from '@/components/ui/Checkbox';
import { Select } from '@/components/ui/Select';

const questionTypeOptions = [
  { value: QuestionType.SINGLE_CHOICE, label: 'Một đáp án' },
  { value: QuestionType.MULTIPLE_CHOICE, label: 'Nhiều đáp án' },
  { value: QuestionType.FILL_IN_BLANK, label: 'Điền vào chỗ trống' },
  { value: QuestionType.OPEN_ENDED, label: 'Tự luận' },
];

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  [QuestionType.SINGLE_CHOICE]: 'Một đáp án',
  [QuestionType.MULTIPLE_CHOICE]: 'Nhiều đáp án',
  [QuestionType.FILL_IN_BLANK]: 'Điền vào chỗ trống',
  [QuestionType.OPEN_ENDED]: 'Tự luận',
};

export interface EditableQuestion {
  id?: string;
  type: QuestionType;
  order_index: number;
  question_text: string;
  explanation: string | null;
  image_url: string | null;
  options?: { id?: string; option_text: string; is_correct: boolean; order_index: number }[];
  fillInBlank?: { id?: string; acceptable_answers: string[]; is_case_sensitive: boolean };
}

interface QuestionEditorProps {
  questions: EditableQuestion[];
  onChange: (questions: EditableQuestion[]) => void;
}

export function QuestionEditor({ questions, onChange }: QuestionEditorProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const [uploadingIndices, setUploadingIndices] = useState<Record<number, boolean>>({});
  const [showUrlInput, setShowUrlInput] = useState<Record<number, boolean>>({});
  const [dragActiveIndex, setDragActiveIndex] = useState<number | null>(null);

  const handleDrag = (e: React.DragEvent, index: number, active: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    if (active) {
      setDragActiveIndex(index);
    } else {
      setDragActiveIndex(null);
    }
  };

  const handleDrop = async (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActiveIndex(null);

    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processAndUploadImage(file, index);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const file = e.target.files?.[0];
    if (file) {
      await processAndUploadImage(file, index);
    }
  };

  const processAndUploadImage = async (file: File, index: number) => {
    setUploadingIndices((prev) => ({ ...prev, [index]: true }));
    try {
      const { base64 } = await compressToWebP(file);
      handleQuestionFieldChange(index, 'image_url', base64);
    } catch (err) {
      console.error('Error processing image:', err);
      alert(`Lỗi xử lý ảnh: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUploadingIndices((prev) => ({ ...prev, [index]: false }));
    }
  };

  const ITEMS_PER_PAGE = 7;
  const [currentPage, setCurrentPage] = useState(1);
  const [jumpPageInput, setJumpPageInput] = useState('');

  const totalPages = Math.ceil(questions.length / ITEMS_PER_PAGE) || 1;

  // Automatically adjust current page if questions count shrinks and currentPage is out of bounds
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [questions.length, totalPages, currentPage]);

  const paginatedQuestions = questions.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
      const element = document.getElementById('question-editor-list');
      if (element) {
        element.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleJumpPage = () => {
    const pageNum = parseInt(jumpPageInput, 10);
    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= totalPages) {
      setCurrentPage(pageNum);
      setJumpPageInput('');
      const element = document.getElementById('question-editor-list');
      if (element) {
        element.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else {
      alert(`Vui lòng nhập trang từ 1 đến ${totalPages}`);
    }
  };

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      if (currentPage > 3) {
        pages.push('...');
      }
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }
      if (currentPage < totalPages - 2) {
        pages.push('...');
      }
      pages.push(totalPages);
    }
    return pages;
  };

  const handleAddQuestion = () => {
    const newQuestion: EditableQuestion = {
      type: QuestionType.SINGLE_CHOICE,
      order_index: questions.length,
      question_text: '',
      explanation: '',
      image_url: null,
      options: [
        { option_text: 'Lựa chọn 1', is_correct: true, order_index: 0 },
        { option_text: 'Lựa chọn 2', is_correct: false, order_index: 1 },
      ],
    };
    onChange([...questions, newQuestion]);

    const nextTotalPages = Math.ceil((questions.length + 1) / ITEMS_PER_PAGE);
    setCurrentPage(nextTotalPages);
    setExpandedIndex(questions.length);
  };

  const handleDeleteQuestion = (index: number) => {
    const nextQuestions = questions
      .filter((_, i) => i !== index)
      .map((q, idx) => ({ ...q, order_index: idx }));
    onChange(nextQuestions);
    setExpandedIndex(null);
  };

  const handleMoveQuestion = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === questions.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const nextQuestions = [...questions];

    const temp = nextQuestions[index];
    nextQuestions[index] = nextQuestions[targetIndex];
    nextQuestions[targetIndex] = temp;

    // Fix order_indexes
    const reordered = nextQuestions.map((q, idx) => ({ ...q, order_index: idx }));
    onChange(reordered);
    setExpandedIndex(targetIndex);
  };

  const handleQuestionFieldChange = (index: number, field: keyof EditableQuestion, value: any) => {
    const nextQuestions = [...questions];
    nextQuestions[index] = { ...nextQuestions[index], [field]: value };
    onChange(nextQuestions);
  };

  const handleTypeChange = (index: number, type: QuestionType) => {
    const nextQuestions = [...questions];
    const currentQ = nextQuestions[index];

    let options = currentQ.options;
    let fillInBlank = currentQ.fillInBlank;

    if (type === QuestionType.SINGLE_CHOICE || type === QuestionType.MULTIPLE_CHOICE) {
      if (!options || options.length === 0) {
        options = [
          { option_text: 'Lựa chọn 1', is_correct: true, order_index: 0 },
          { option_text: 'Lựa chọn 2', is_correct: false, order_index: 1 },
        ];
      }
      fillInBlank = undefined;
    } else if (type === QuestionType.FILL_IN_BLANK) {
      if (!fillInBlank) {
        fillInBlank = { acceptable_answers: [''], is_case_sensitive: false };
      }
      options = undefined;
    } else {
      options = undefined;
      fillInBlank = undefined;
    }

    nextQuestions[index] = {
      ...currentQ,
      type,
      options,
      fillInBlank,
    };
    onChange(nextQuestions);
  };

  // Option actions
  const handleAddOption = (qIndex: number) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.options) {
      q.options = [
        ...q.options,
        { option_text: '', is_correct: false, order_index: q.options.length },
      ];
      onChange(nextQuestions);
    }
  };

  const handleRemoveOption = (qIndex: number, optIndex: number) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.options) {
      q.options = q.options
        .filter((_, idx) => idx !== optIndex)
        .map((opt, idx) => ({ ...opt, order_index: idx }));
      onChange(nextQuestions);
    }
  };

  const handleOptionChange = (qIndex: number, optIndex: number, text: string) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.options) {
      q.options[optIndex] = { ...q.options[optIndex], option_text: text };
      onChange(nextQuestions);
    }
  };

  const handleOptionCorrectToggle = (qIndex: number, optIndex: number) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.options) {
      if (q.type === QuestionType.SINGLE_CHOICE) {
        q.options = q.options.map((opt, idx) => ({
          ...opt,
          is_correct: idx === optIndex,
        }));
      } else {
        q.options[optIndex] = {
          ...q.options[optIndex],
          is_correct: !q.options[optIndex].is_correct,
        };
      }
      onChange(nextQuestions);
    }
  };

  // FIB actions
  const handleAddFibAnswer = (qIndex: number) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.fillInBlank) {
      q.fillInBlank = {
        ...q.fillInBlank,
        acceptable_answers: [...q.fillInBlank.acceptable_answers, ''],
      };
      onChange(nextQuestions);
    }
  };

  const handleRemoveFibAnswer = (qIndex: number, aIndex: number) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.fillInBlank) {
      q.fillInBlank = {
        ...q.fillInBlank,
        acceptable_answers: q.fillInBlank.acceptable_answers.filter((_, idx) => idx !== aIndex),
      };
      onChange(nextQuestions);
    }
  };

  const handleFibAnswerChange = (qIndex: number, aIndex: number, value: string) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.fillInBlank) {
      const answers = [...q.fillInBlank.acceptable_answers];
      answers[aIndex] = value;
      q.fillInBlank = { ...q.fillInBlank, acceptable_answers: answers };
      onChange(nextQuestions);
    }
  };

  const handleFibCaseToggle = (qIndex: number) => {
    const nextQuestions = [...questions];
    const q = nextQuestions[qIndex];
    if (q.fillInBlank) {
      q.fillInBlank = {
        ...q.fillInBlank,
        is_case_sensitive: !q.fillInBlank.is_case_sensitive,
      };
      onChange(nextQuestions);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.qList} id="question-editor-list">
        {paginatedQuestions.map((q, localIdx) => {
          const globalIdx = (currentPage - 1) * ITEMS_PER_PAGE + localIdx;
          const isExpanded = expandedIndex === globalIdx;

          return (
            <div key={globalIdx} className={`${styles.qCard} ${isExpanded ? styles.qCardActive : ''}`}>
              {/* Header */}
              <div
                className={styles.qHeader}
                onClick={() => setExpandedIndex(isExpanded ? null : globalIdx)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setExpandedIndex(isExpanded ? null : globalIdx);
                  }
                }}
              >
                <div className={styles.qHeaderLeft}>
                  <span>Câu {globalIdx + 1}</span>
                  <span className={styles.qTypeBadge}>
                    {QUESTION_TYPE_LABELS[q.type] || q.type}
                  </span>
                  <span className={styles.qHeaderText}>
                    {q.question_text || 'Chưa có nội dung câu hỏi...'}
                  </span>
                </div>
                <div className={styles.qHeaderRight} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    onClick={() => handleMoveQuestion(globalIdx, 'up')}
                    disabled={globalIdx === 0}
                    title="Di chuyển lên"
                    aria-label="Di chuyển lên"
                  >
                    <ArrowUp size={14} weight="bold" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={styles.iconBtn}
                    onClick={() => handleMoveQuestion(globalIdx, 'down')}
                    disabled={globalIdx === questions.length - 1}
                    title="Di chuyển xuống"
                    aria-label="Di chuyển xuống"
                  >
                    <ArrowDown size={14} weight="bold" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.deleteIconBtn}`}
                    onClick={() => handleDeleteQuestion(globalIdx)}
                    title="Xóa câu hỏi"
                    aria-label="Xóa câu hỏi"
                  >
                    <X size={14} weight="bold" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Expandable Body */}
              {isExpanded && (
                <div className={styles.qBody}>
                  {/* Type selector */}
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Loại câu hỏi</label>
                    <Select
                      value={q.type}
                      onChange={(val) => handleTypeChange(globalIdx, val as QuestionType)}
                      options={questionTypeOptions}
                    />
                  </div>

                  {/* Question Text */}
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Nội dung câu hỏi</label>
                    <textarea
                      className={styles.textarea}
                      rows={3}
                      placeholder="Nhập nội dung câu hỏi tại đây..."
                      value={q.question_text}
                      onChange={(e) => handleQuestionFieldChange(globalIdx, 'question_text', e.target.value)}
                    />
                  </div>

                  {/* Question Image Section */}
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Hình ảnh minh họa</label>
                    
                    {q.image_url ? (
                      <div className={styles.imagePreviewContainer}>
                        <img 
                          src={q.image_url} 
                          alt={`Câu ${globalIdx + 1}`} 
                          className={styles.imagePreview}
                        />
                        <div className={styles.imageActions}>
                          <button
                            type="button"
                            className={styles.clearImageBtn}
                            onClick={() => handleQuestionFieldChange(globalIdx, 'image_url', null)}
                          >
                            <X size={13} weight="bold" aria-hidden="true" />
                            <span>Xóa ảnh</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div 
                        className={`${styles.uploadZone} ${dragActiveIndex === globalIdx ? styles.uploadZoneActive : ''}`}
                        onDragOver={(e) => handleDrag(e, globalIdx, true)}
                        onDragLeave={(e) => handleDrag(e, globalIdx, false)}
                        onDrop={(e) => handleDrop(e, globalIdx)}
                      >
                        {uploadingIndices[globalIdx] ? (
                          <div className={styles.uploadSpinnerContainer}>
                            <div className={styles.spinner}></div>
                            <span className={styles.uploadText}>Đang nén và tải ảnh lên...</span>
                          </div>
                        ) : (
                          <>
                            <div className={styles.uploadIcon} aria-hidden="true">
                              <ImageIcon size={24} weight="regular" />
                            </div>
                            <p className={styles.uploadText}>
                              Kéo &amp; thả ảnh vào đây, hoặc{' '}
                              <label className={styles.uploadLink}>
                                chọn tệp
                                <input
                                  type="file"
                                  className={styles.fileInputHidden}
                                  accept="image/*"
                                  onChange={(e) => handleFileChange(e, globalIdx)}
                                />
                              </label>
                            </p>
                            <p className={styles.uploadSubtext}>Hỗ trợ JPG, PNG, WEBP. Tự động tối ưu dung lượng.</p>
                            
                            <div className={styles.urlInputToggle}>
                              <button
                                type="button"
                                className={styles.toggleUrlBtn}
                                onClick={() => setShowUrlInput(prev => ({ ...prev, [globalIdx]: !prev[globalIdx] }))}
                              >
                                {showUrlInput[globalIdx] ? (
                                  <>
                                    <X size={12} weight="bold" aria-hidden="true" />
                                    <span>Ẩn ô nhập URL</span>
                                  </>
                                ) : (
                                  <>
                                    <LinkSimple size={12} weight="bold" aria-hidden="true" />
                                    <span>Hoặc dán đường dẫn ảnh</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {showUrlInput[globalIdx] && !q.image_url && (
                      <div className={styles.manualUrlContainer}>
                        <input
                          type="text"
                          className={styles.input}
                          placeholder="Dán đường dẫn ảnh tại đây (ví dụ: https://example.com/image.jpg)"
                          value={q.image_url || ''}
                          onChange={(e) =>
                            handleQuestionFieldChange(globalIdx, 'image_url', e.target.value || null)
                          }
                        />
                      </div>
                    )}
                  </div>

                  {/* Explanation */}
                  <div className={styles.formGroup}>
                    <label className={styles.label}>Giải thích (không bắt buộc)</label>
                    <textarea
                      className={styles.textarea}
                      rows={2}
                      placeholder="Vì sao đáp án này đúng? Nội dung giải thích sẽ hiển thị sau khi trả lời."
                      value={q.explanation || ''}
                      onChange={(e) =>
                        handleQuestionFieldChange(globalIdx, 'explanation', e.target.value || null)
                      }
                    />
                  </div>

                  {/* Choice Editor */}
                  {(q.type === QuestionType.SINGLE_CHOICE || q.type === QuestionType.MULTIPLE_CHOICE) &&
                    q.options && (
                      <div className={styles.optionsSection}>
                        <label className={styles.label}>Các lựa chọn đáp án</label>
                        {q.options.map((opt, oIdx) => (
                          <div key={oIdx} className={styles.optionRow}>
                            <Checkbox
                              variant={q.type === QuestionType.SINGLE_CHOICE ? 'radio' : 'checkbox'}
                              name={`correct_q_${globalIdx}`}
                              checked={opt.is_correct}
                              onChange={() => handleOptionCorrectToggle(globalIdx, oIdx)}
                              ariaLabel={`Đánh dấu lựa chọn ${oIdx + 1} đúng`}
                            />
                            <input
                              type="text"
                              className={`${styles.input} ${styles.optionInput}`}
                              placeholder={`Lựa chọn ${oIdx + 1}`}
                              value={opt.option_text}
                              onChange={(e) => handleOptionChange(globalIdx, oIdx, e.target.value)}
                            />
                            <button
                              type="button"
                              className={`${styles.iconBtn} ${styles.removeOptBtn}`}
                              onClick={() => handleRemoveOption(globalIdx, oIdx)}
                              disabled={q.options!.length <= 2}
                              aria-label="Xóa lựa chọn"
                            >
                              <X size={13} weight="bold" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className={styles.addOptBtn}
                          onClick={() => handleAddOption(globalIdx)}
                        >
                          + Thêm lựa chọn
                        </button>
                      </div>
                    )}

                  {/* FIB Editor */}
                  {q.type === QuestionType.FILL_IN_BLANK && q.fillInBlank && (
                    <div className={styles.optionsSection}>
                      <div className={styles.fibHeaderRow}>
                        <label className={styles.label}>Đáp án chấp nhận</label>
                        <div className={styles.fibCaseToggle}>
                          <Checkbox
                            checked={q.fillInBlank.is_case_sensitive}
                            onChange={() => handleFibCaseToggle(globalIdx)}
                            label="Phân biệt hoa/thường"
                          />
                        </div>
                      </div>
                      <div className={styles.fibAnswersList}>
                        {q.fillInBlank.acceptable_answers.map((ans, aIdx) => (
                          <div key={aIdx} className={styles.fibRow}>
                            <input
                              type="text"
                              className={`${styles.input} ${styles.optionInput}`}
                              placeholder={`Đáp án ${aIdx + 1}`}
                              value={ans}
                              onChange={(e) => handleFibAnswerChange(globalIdx, aIdx, e.target.value)}
                            />
                            <button
                              type="button"
                              className={`${styles.iconBtn} ${styles.removeOptBtn}`}
                              onClick={() => handleRemoveFibAnswer(globalIdx, aIdx)}
                              disabled={q.fillInBlank!.acceptable_answers.length <= 1}
                              aria-label="Xóa đáp án"
                            >
                              <X size={13} weight="bold" aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className={styles.addOptBtn}
                          onClick={() => handleAddFibAnswer(globalIdx)}
                        >
                          + Thêm đáp án chấp nhận
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className={styles.footer}>
        <button type="button" className={styles.addQBtn} onClick={handleAddQuestion}>
          + Thêm câu hỏi
        </button>

        {totalPages > 1 && (
          <div className={styles.pagination}>
            <button
              type="button"
              className={styles.pageBtn}
              onClick={() => handlePageChange(currentPage - 1)}
              disabled={currentPage === 1}
              aria-label="Trang trước"
            >
              &laquo;
            </button>

            {getPageNumbers().map((page, idx) => {
              if (typeof page === 'number') {
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`${styles.pageBtn} ${currentPage === page ? styles.pageBtnActive : ''
                      }`}
                    onClick={() => handlePageChange(page)}
                  >
                    {page}
                  </button>
                );
              } else {
                return (
                  <span key={idx} className={styles.pageEllipsis}>
                    {page}
                  </span>
                );
              }
            })}

            <button
              type="button"
              className={styles.pageBtn}
              onClick={() => handlePageChange(currentPage + 1)}
              disabled={currentPage === totalPages}
              aria-label="Trang sau"
            >
              &raquo;
            </button>

            <div className={styles.jumpContainer}>
              <span className={styles.jumpLabel}>Đi tới:</span>
              <input
                type="text"
                className={styles.jumpInput}
                value={jumpPageInput}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '');
                  setJumpPageInput(val);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleJumpPage();
                  }
                }}
                placeholder={currentPage.toString()}
              />
              <span className={styles.jumpTotal}>/ {totalPages}</span>
              <button type="button" className={styles.jumpBtn} onClick={handleJumpPage}>
                Đi
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
