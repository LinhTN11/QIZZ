import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Lightning,
  PencilSimple,
  Play,
  Plus,
  Trash,
  Users,
  X,
} from '@phosphor-icons/react';
import { useQuizStore } from '@/stores/quizStore';
import { useQuizSessionStore } from '@/stores/quizSessionStore';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { collection, getDocs, limit as fsLimit, orderBy, query, where } from 'firebase/firestore';
import { firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';
import { fetchRemoteQuizData, generateShareCode } from '@/engines/shareEngine';
import { questionRepository } from '@/data/repositories/questionRepository';
import { cacheRemoteQuizLocally } from '@/utils/srsReconciler';
import { StartSessionConfirmConfig, StartSessionModal } from '@/components/quiz/StartSessionModal';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { AnswerOption, FillInBlankAnswer, Question, QuizAttempt, QuizSet } from '@/types/models';
import { useQuizDetailTranslator } from '@/hooks/useQuizDetailTranslator';
import { TranslationControl } from '@/components/quiz/TranslationControl';
import styles from './QuizDetailPage.module.css';

interface ParticipantAttempt extends QuizAttempt {
  display_name: string;
  avatar_url: string | null;
}

const EMPTY_QUIZ_SETS: QuizSet[] = [];

const VISIBILITY_LABELS: Record<string, string> = {
  private: 'Riêng tư',
  public: 'Công khai',
  restricted: 'Giới hạn',
};

const REQUEUE_LABELS: Record<string, string> = {
  aggressive: 'Tăng cường',
  interleaved: 'Xen kẽ',
  end_of_session: 'Cuối phiên',
  none: 'Không lặp',
};

const QUESTION_TYPE_LABELS: Record<string, string> = {
  single_choice: 'Một đáp án',
  multiple_choice: 'Nhiều đáp án',
  fill_in_blank: 'Điền chỗ trống',
  open_ended: 'Tự luận',
};

export function QuizDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const selectedQuizSet = useQuizStore((state) => state.selectedQuizSet);
  const questions = useQuizStore((state) => state.questions);
  const answerOptions = useQuizStore((state) => state.answerOptions);
  const fillInBlankAnswers = useQuizStore((state) => state.fillInBlankAnswers);
  const isDetailLoading = useQuizStore((state) => state.isDetailLoading);
  const error = useQuizStore((state) => state.error);

  const fetchQuizSetById = useQuizStore((state) => state.fetchQuizSetById);
  const deleteQuizSet = useQuizStore((state) => state.deleteQuizSet);
  const startSession = useQuizSessionStore((state) => state.startSession);
  const quizSets = useQuizStore((state) => state.quizSets);
  const fetchMyQuizSets = useQuizStore((state) => state.fetchMyQuizSets);

  const [currentPage, setCurrentPage] = useState(1);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [loadingSubDeckId, setLoadingSubDeckId] = useState<string | null>(null);
  const [isPKModalOpen, setIsPKModalOpen] = useState(false);
  const [pkTargetQuiz, setPkTargetQuiz] = useState<QuizSet | null>(null);
  const [practiceSubDeck, setPracticeSubDeck] = useState<{
    quizSet: QuizSet;
    questions: Question[];
    options: AnswerOption[];
    fibs: FillInBlankAnswer[];
  } | null>(null);

  const [isParticipantsOpen, setIsParticipantsOpen] = useState(false);
  const [participants, setParticipants] = useState<ParticipantAttempt[]>([]);
  const [isLoadingParticipants, setIsLoadingParticipants] = useState(false);

  useEffect(() => {
    if (user?.id) {
      void fetchMyQuizSets(user.id);
    }
  }, [user?.id, fetchMyQuizSets]);

  const ITEMS_PER_PAGE = 6;

  useEffect(() => {
    setCurrentPage(1);
  }, [id, questions.length]);

  const totalPages = Math.ceil(questions.length / ITEMS_PER_PAGE);
  const paginatedQuestions = useMemo(
    () => questions.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE),
    [questions, currentPage],
  );

  const {
    mode: translationMode,
    setMode: setTranslationMode,
    getTranslationOnly,
    isLoading: isTranslating,
  } = useQuizDetailTranslator(
    selectedQuizSet?.title || '',
    selectedQuizSet?.description || null,
    paginatedQuestions,
  );

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
      const element = document.getElementById('questions-list');
      if (element) {
        element.scrollTo({ top: 0, behavior: 'smooth' });
      }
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
      if (currentPage > 3) pages.push('...');
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (currentPage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  const isOwner = user?.id === selectedQuizSet?.user_id;

  const [shareCode, setShareCode] = useState<string | null>(null);
  const [isGeneratingShareCode, setIsGeneratingShareCode] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    setShareCode(null);

    if (
      selectedQuizSet?.id === id &&
      selectedQuizSet?.visibility === 'restricted' &&
      isOwner &&
      user?.id &&
      isFirebaseConfigured()
    ) {
      const fetchShareCode = async () => {
        try {
          const snap = await getDocs(
            query(
              collection(firestoreDb, 'qizz_share_codes'),
              where('quiz_set_id', '==', id),
              where('owner_id', '==', user.id),
              where('is_active', '==', true),
              fsLimit(1),
            ),
          );
          if (isCurrent) {
            setShareCode(!snap.empty ? String(snap.docs[0].data().code || snap.docs[0].id) : null);
          }
        } catch (err) {
          console.error('Failed to fetch share code:', err);
          if (isCurrent) setShareCode(null);
        }
      };
      void fetchShareCode();
    }

    return () => {
      isCurrent = false;
    };
  }, [id, selectedQuizSet?.id, selectedQuizSet?.visibility, isOwner, user?.id]);

  const handleGenerateShareCode = async () => {
    if (!selectedQuizSet) return;
    setIsGeneratingShareCode(true);
    try {
      const code = await generateShareCode(selectedQuizSet.id);
      setShareCode(code);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Không thể tạo mã chia sẻ');
    } finally {
      setIsGeneratingShareCode(false);
    }
  };

  useEffect(() => {
    if (id) {
      void fetchQuizSetById(id);
    }
  }, [id, fetchQuizSetById]);

  const childQuizSets = useMemo(
    () =>
      selectedQuizSet
        ? quizSets
            .filter((q) => q.parent_quiz_id === selectedQuizSet.id)
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
        : EMPTY_QUIZ_SETS,
    [selectedQuizSet, quizSets],
  );

  if (isDetailLoading) {
    return (
      <ContentLayout showBackButton>
        <div className={styles.loadingState}>Đang tải chi tiết bộ đề...</div>
      </ContentLayout>
    );
  }

  if (error || !selectedQuizSet) {
    return (
      <ContentLayout showBackButton>
        <div className={styles.loadingState}>Lỗi: {error || 'Không tìm thấy bộ đề'}</div>
      </ContentLayout>
    );
  }

  const parentQuizSet = selectedQuizSet?.parent_quiz_id
    ? quizSets.find((q) => q.id === selectedQuizSet.parent_quiz_id) ?? null
    : null;
  const totalQuestionsAcrossChildren =
    childQuizSets.length > 0
      ? childQuizSets.reduce((sum, c) => sum + c.question_count, 0)
      : questions.length;

  const handleStartQuiz = () => {
    setPracticeSubDeck(null);
    setIsConfigModalOpen(true);
  };

  const loadDecksBundleWithFallback = async (deckIds: string[]) => {
    const uniqueIds = Array.from(new Set(deckIds.filter(Boolean)));
    const bundle = await questionRepository.loadQuizBundleByQuizSets(uniqueIds);
    const loadedQuizSetIds = new Set(bundle.questions.map((q) => q.quiz_set_id));

    const missingIds = uniqueIds.filter((deckId) => {
      if (loadedQuizSetIds.has(deckId)) return false;
      const meta = quizSets.find((q) => q.id === deckId) ?? (selectedQuizSet?.id === deckId ? selectedQuizSet : null);
      return Boolean(meta && meta.question_count > 0);
    });

    if (
      missingIds.length > 0 &&
      isFirebaseConfigured() &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      for (const missingId of missingIds) {
        try {
          const remote = await fetchRemoteQuizData(missingId);
          if (remote.questions.length > 0) {
            await cacheRemoteQuizLocally(
              remote.quizSet,
              remote.questions,
              remote.answerOptions,
              remote.fillInBlankAnswers,
              user?.id ?? null,
            );
            bundle.questions.push(...remote.questions);
            bundle.answerOptions.push(...remote.answerOptions);
            bundle.fillInBlankAnswers.push(...remote.fillInBlankAnswers);
          }
        } catch (err) {
          console.error(`Failed remote fallback load for quiz ${missingId}:`, err);
        }
      }
    }

    return bundle;
  };

  const handlePracticeSubDeck = async (subQuiz: QuizSet) => {
    if (loadingSubDeckId) return;
    setLoadingSubDeckId(subQuiz.id);
    try {
      const bundle = await loadDecksBundleWithFallback([subQuiz.id]);
      if (bundle.questions.length === 0) {
        alert('Bộ đề con này chưa có câu hỏi nào.');
        return;
      }
      setPracticeSubDeck({
        quizSet: subQuiz,
        questions: bundle.questions,
        options: bundle.answerOptions,
        fibs: bundle.fillInBlankAnswers,
      });
      setIsConfigModalOpen(true);
    } catch {
      alert('Không thể tải câu hỏi của bộ đề con.');
    } finally {
      setLoadingSubDeckId(null);
    }
  };

  const handleConfirmStart = async (config: StartSessionConfirmConfig) => {
    if (isStartingSession) return;
    setIsStartingSession(true);

    try {
      if (practiceSubDeck) {
        const combinedQuestions = [...practiceSubDeck.questions];
        const combinedOptions = [...practiceSubDeck.options];
        const combinedFibs = [...practiceSubDeck.fibs];

        if (config.mergeQuizIds.length > 0) {
          const extraBundle = await loadDecksBundleWithFallback(config.mergeQuizIds);
          combinedQuestions.push(...extraBundle.questions);
          combinedOptions.push(...extraBundle.answerOptions);
          combinedFibs.push(...extraBundle.fillInBlankAnswers);
        }

        if (combinedQuestions.length === 0) {
          alert('Không có câu hỏi nào trong phạm vi bạn đã chọn.');
          return;
        }

        setIsConfigModalOpen(false);
        startSession(practiceSubDeck.quizSet, combinedQuestions, combinedOptions, combinedFibs, {
          shuffleQuestions: config.shuffleQuestions,
          shuffleAnswers: config.shuffleAnswers,
          questionLimit: config.questionLimit,
          splitConfig: config.splitConfig,
        });
        navigate(`/quiz/session/${practiceSubDeck.quizSet.id}`);
        return;
      }

      const combinedQuestions = [...questions];
      const combinedOptions = [...answerOptions];
      const combinedFibs = [...fillInBlankAnswers];
      const extraIds = [...(config.selectedChildIds ?? []), ...config.mergeQuizIds];

      if (extraIds.length > 0) {
        const extraBundle = await loadDecksBundleWithFallback(extraIds);
        combinedQuestions.push(...extraBundle.questions);
        combinedOptions.push(...extraBundle.answerOptions);
        combinedFibs.push(...extraBundle.fillInBlankAnswers);
      }

      if (combinedQuestions.length === 0) {
        alert('Không có câu hỏi nào khả dụng để bắt đầu phiên học. Hãy kiểm tra lại kết nối hoặc nội dung bộ đề.');
        return;
      }

      setIsConfigModalOpen(false);
      startSession(selectedQuizSet, combinedQuestions, combinedOptions, combinedFibs, {
        shuffleQuestions: config.shuffleQuestions,
        shuffleAnswers: config.shuffleAnswers,
        questionLimit: config.questionLimit,
        splitConfig: config.splitConfig,
      });
      navigate(`/quiz/session/${selectedQuizSet.id}`);
    } catch (err) {
      console.error('Failed to start quiz session:', err);
      alert('Có lỗi xảy ra khi chuẩn bị bộ câu hỏi. Vui lòng thử lại.');
    } finally {
      setIsStartingSession(false);
    }
  };

  const handleEditQuiz = () => {
    navigate(`/quizzes/${selectedQuizSet.id}/edit`);
  };

  const handleDeleteQuiz = async () => {
    if (confirm('Bạn có chắc chắn muốn xóa bộ đề này? Thao tác này không thể hoàn tác.')) {
      await deleteQuizSet(selectedQuizSet.id);
      navigate('/quizzes');
    }
  };

  const handleOpenParticipants = async () => {
    setIsParticipantsOpen(true);
    if (!isFirebaseConfigured()) return;

    setIsLoadingParticipants(true);
    try {
      const snap = await getDocs(
        query(
          collection(firestoreDb, 'qizz_attempts'),
          where('quiz_set_id', '==', selectedQuizSet.id),
          orderBy('started_at', 'desc'),
        ),
      );

      const mapped: ParticipantAttempt[] = snap.docs
        .map((d) => {
          const row = d.data();
          return {
            id: d.id,
            user_id: String(row.user_id || ''),
            quiz_set_id: String(row.quiz_set_id || selectedQuizSet.id),
            started_at: String(row.started_at || ''),
            completed_at: typeof row.completed_at === 'string' ? row.completed_at : null,
            score: Number(row.score || 0),
            correct_count: Number(row.correct_count || 0),
            total_count: Number(row.total_count || 0),
            time_spent_seconds: Number(row.time_spent_seconds || 0),
            requeue_strategy_used: row.requeue_strategy_used,
            display_name:
              typeof row.display_name === 'string' && row.display_name ? row.display_name : 'Học viên',
            avatar_url: typeof row.avatar_url === 'string' ? row.avatar_url : null,
          };
        })
        .filter((row) => row.user_id !== (user?.id || ''));

      setParticipants(mapped);
    } catch (err) {
      console.error('Failed to load participants:', err);
      setParticipants([]);
    } finally {
      setIsLoadingParticipants(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}p ${s}s`;
  };

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <ContentLayout showBackButton title={selectedQuizSet.title}>
      <div className={styles.container}>
        {/* Left Column: Quiz Details */}
        <div className={styles.detailsCard}>
          {selectedQuizSet.cover_image_url && (
            <div className={styles.cover}>
              <img
                src={selectedQuizSet.cover_image_url}
                alt={selectedQuizSet.title}
                className={styles.coverImage}
              />
            </div>
          )}
          <div className={styles.body}>
            {parentQuizSet && (
              <button
                type="button"
                className={styles.parentBreadcrumb}
                onClick={() => navigate(`/quizzes/${parentQuizSet.id}`)}
              >
                <ArrowLeft size={13} weight="bold" aria-hidden="true" />
                <span>Thuộc bộ đề lớn: {parentQuizSet.title}</span>
              </button>
            )}

            <div className={styles.translationWrap}>
              <TranslationControl
                mode={translationMode}
                onChange={setTranslationMode}
                isLoading={isTranslating}
              />
            </div>

            <h1 className={styles.title}>
              {translationMode !== 'translated' && <div>{selectedQuizSet.title}</div>}
              {translationMode !== 'off' && getTranslationOnly(selectedQuizSet.title) && (
                <div className={translationMode === 'bilingual' ? styles.bilingualTitle : undefined}>
                  {getTranslationOnly(selectedQuizSet.title)}
                </div>
              )}
            </h1>

            <div className={styles.desc}>
              {translationMode !== 'translated' && (
                <div>{selectedQuizSet.description || 'Chưa có mô tả.'}</div>
              )}
              {translationMode !== 'off' && getTranslationOnly(selectedQuizSet.description) && (
                <div className={translationMode === 'bilingual' ? styles.bilingualDesc : undefined}>
                  {getTranslationOnly(selectedQuizSet.description)}
                </div>
              )}
            </div>

            <div>
              <h3 className={styles.sectionTitle}>Thiết lập mặc định</h3>
              <div className={styles.settingsList}>
                <div className={styles.settingItem}>
                  <span>Hiển thị</span>
                  <span className={styles.settingValue}>
                    {VISIBILITY_LABELS[selectedQuizSet.visibility] || selectedQuizSet.visibility}
                  </span>
                </div>
                <div className={styles.settingItem}>
                  <span>Bộ đếm giờ</span>
                  <span className={styles.settingValue}>
                    {selectedQuizSet.timer_mode === 'none'
                      ? 'Tắt'
                      : selectedQuizSet.timer_mode === 'per_quiz'
                      ? 'Theo cả đề'
                      : 'Theo từng câu'}
                  </span>
                </div>
                {selectedQuizSet.timer_mode !== 'none' && (
                  <>
                    <div className={styles.settingItem}>
                      <span>Thời lượng</span>
                      <span className={styles.settingValue}>{selectedQuizSet.timer_seconds}s</span>
                    </div>
                    <div className={styles.settingItem}>
                      <span>Khi hết giờ</span>
                      <span className={styles.settingValue}>
                        {selectedQuizSet.timer_expiry_action === 'auto_submit'
                          ? 'Tự nộp'
                          : selectedQuizSet.timer_expiry_action === 'allow_retry'
                          ? 'Cho làm lại'
                          : 'Gia hạn 15s'}
                      </span>
                    </div>
                  </>
                )}
                <div className={styles.settingItem}>
                  <span>Lặp lại câu sai</span>
                  <span className={styles.settingValue}>
                    {REQUEUE_LABELS[selectedQuizSet.requeue_strategy] || selectedQuizSet.requeue_strategy}
                  </span>
                </div>
              </div>
            </div>

            {selectedQuizSet.visibility === 'restricted' && isOwner && (
              <div>
                <h3 className={styles.sectionTitle}>Mã chia sẻ</h3>
                <div className={styles.shareCodeBox}>
                  {shareCode ? (
                    <div className={styles.shareCodeDisplay}>
                      <span className={styles.shareCodeText}>{shareCode}</span>
                      <button
                        type="button"
                        className={styles.copyBtn}
                        onClick={() => {
                          void navigator.clipboard.writeText(shareCode);
                          alert('Đã sao chép mã chia sẻ!');
                        }}
                      >
                        <Copy size={13} weight="bold" aria-hidden="true" />
                        <span>Sao chép</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={styles.generateCodeBtn}
                      onClick={handleGenerateShareCode}
                      disabled={isGeneratingShareCode}
                    >
                      {isGeneratingShareCode ? 'Đang tạo mã...' : 'Tạo mã chia sẻ'}
                    </button>
                  )}
                  <p className={styles.shareCodeHint}>
                    Chia sẻ mã này để người khác có thể nhập tại trang Khám phá.
                  </p>
                </div>
              </div>
            )}

            {selectedQuizSet.tags.length > 0 && (
              <div>
                <h3 className={styles.sectionTitle}>Nhãn</h3>
                <div className={styles.tags}>
                  {selectedQuizSet.tags.map((tag) => (
                    <span key={tag} className={styles.tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.actions}>
              <button type="button" className={styles.startBtn} onClick={handleStartQuiz}>
                <span className={styles.startBtnLeft}>
                  <Play size={15} weight="fill" aria-hidden="true" />
                  <span>Làm bài / Chia đề</span>
                </span>
                <span className={styles.startBtnCircle} aria-hidden="true">
                  <ArrowRight size={15} weight="bold" />
                </span>
              </button>
              <button
                type="button"
                className={styles.pkBtn}
                onClick={() => {
                  setPkTargetQuiz(selectedQuizSet);
                  setIsPKModalOpen(true);
                }}
              >
                <Lightning size={15} weight="regular" aria-hidden="true" />
                <span>Đấu PK (Tìm đối thủ)</span>
              </button>
              {isOwner && childQuizSets.length > 0 && (
                <button
                  type="button"
                  className={styles.editBtn}
                  onClick={() => navigate(`/quizzes/create?parentId=${selectedQuizSet.id}`)}
                >
                  <Plus size={14} weight="bold" aria-hidden="true" />
                  <span>Thêm bộ đề con</span>
                </button>
              )}
              {isOwner && (
                <div className={styles.utilityActionsRow}>
                  <button type="button" className={styles.utilityPillBtn} onClick={handleEditQuiz} title="Chỉnh sửa bộ đề">
                    <PencilSimple size={14} weight="regular" aria-hidden="true" />
                    <span>Sửa</span>
                  </button>
                  <button
                    type="button"
                    className={styles.utilityPillBtn}
                    onClick={handleOpenParticipants}
                    title="Người tham gia"
                  >
                    <Users size={14} weight="regular" aria-hidden="true" />
                    <span>Lượt thi</span>
                  </button>
                  <button type="button" className={styles.utilityDeleteBtn} onClick={handleDeleteQuiz} title="Xóa bộ đề">
                    <Trash size={14} weight="regular" aria-hidden="true" />
                    <span>Xóa</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Sub-decks or Questions Preview */}
        <div className={styles.previewContainer} id="questions-preview">
          {childQuizSets.length > 0 ? (
            <>
              <div className={styles.subDeckSectionHeader}>
                <h2 className={styles.previewTitle} id="questions-preview-header">
                  Các bộ đề con ({childQuizSets.length} đề · {totalQuestionsAcrossChildren} câu)
                </h2>
              </div>
              <div className={styles.subDeckGrid}>
                {childQuizSets.map((child, idx) => (
                  <div key={child.id} className={styles.subDeckCard}>
                    <div className={styles.subDeckTop}>
                      <span className={styles.qIndex}>{idx + 1}</span>
                      <div className={styles.subDeckInfo}>
                        <div className={styles.subDeckTitle}>{child.title}</div>
                        <div className={styles.subDeckMeta}>
                          {child.question_count} câu hỏi
                          {child.description ? ` · ${child.description}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className={styles.subDeckActions}>
                      <button
                        type="button"
                        className={styles.subDeckViewBtn}
                        onClick={() => navigate(`/quizzes/${child.id}`)}
                      >
                        Xem câu hỏi
                      </button>
                      <button
                        type="button"
                        className={styles.subDeckPracticeBtn}
                        disabled={loadingSubDeckId === child.id}
                        onClick={() => void handlePracticeSubDeck(child)}
                      >
                        {loadingSubDeckId === child.id ? 'Đang tải...' : 'Luyện tập'}
                      </button>
                      <button
                        type="button"
                        className={styles.subDeckPkBtn}
                        onClick={() => {
                          setPkTargetQuiz(child);
                          setIsPKModalOpen(true);
                        }}
                      >
                        <Lightning size={12} weight="fill" aria-hidden="true" />
                        <span>PK</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className={styles.previewTitle} id="questions-preview-header">
                Danh sách câu hỏi ({questions.length})
              </h2>
              {questions.length > 0 ? (
                <>
                  <div className={styles.qList} id="questions-list">
                    {paginatedQuestions.map((q, idx) => {
                      const qOptions = answerOptions.filter((o) => o.question_id === q.id);
                      const globalIdx = (currentPage - 1) * ITEMS_PER_PAGE + idx + 1;
                      return (
                        <div key={q.id} className={styles.qRow}>
                          <div className={styles.qIndex}>{globalIdx}</div>
                          <div className={styles.qInfo}>
                            <div className={styles.qText}>
                              {translationMode !== 'translated' && <div>{q.question_text}</div>}
                              {translationMode !== 'off' && getTranslationOnly(q.question_text) && (
                                <div
                                  className={
                                    translationMode === 'bilingual' ? styles.bilingualQText : undefined
                                  }
                                >
                                  {getTranslationOnly(q.question_text)}
                                </div>
                              )}
                            </div>
                            <div className={styles.qMeta}>
                              <span>{QUESTION_TYPE_LABELS[q.type] || q.type.replace('_', ' ')}</span>
                              {(q.type === 'single_choice' || q.type === 'multiple_choice') && (
                                <span>{qOptions.length} lựa chọn</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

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

                      {getPageNumbers().map((page, idx) =>
                        typeof page === 'number' ? (
                          <button
                            key={idx}
                            type="button"
                            className={`${styles.pageBtn} ${
                              currentPage === page ? styles.pageBtnActive : ''
                            }`}
                            onClick={() => handlePageChange(page)}
                          >
                            {page}
                          </button>
                        ) : (
                          <span key={idx} className={styles.pageEllipsis}>
                            {page}
                          </span>
                        ),
                      )}

                      <button
                        type="button"
                        className={styles.pageBtn}
                        onClick={() => handlePageChange(currentPage + 1)}
                        disabled={currentPage === totalPages}
                        aria-label="Trang sau"
                      >
                        &raquo;
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className={styles.loadingState}>Bộ đề này chưa có câu hỏi nào.</div>
              )}
            </>
          )}
        </div>

        <StartSessionModal
          isOpen={isConfigModalOpen}
          onClose={() => {
            if (isStartingSession) return;
            setIsConfigModalOpen(false);
            setPracticeSubDeck(null);
          }}
          onConfirm={handleConfirmStart}
          currentQuizSet={practiceSubDeck ? practiceSubDeck.quizSet : selectedQuizSet}
          currentQuestionsCount={
            practiceSubDeck ? practiceSubDeck.questions.length : questions.length
          }
          otherQuizSets={quizSets}
          childQuizSets={practiceSubDeck ? EMPTY_QUIZ_SETS : childQuizSets}
          isStarting={isStartingSession}
        />

        <PKSetupModal
          isOpen={isPKModalOpen}
          onClose={() => {
            setIsPKModalOpen(false);
            setPkTargetQuiz(null);
          }}
          initialQuizSet={pkTargetQuiz || selectedQuizSet}
          initialSource={isOwner ? 'local' : 'public'}
          hideMerge={!isOwner}
        />

        {/* Participants / Leaderboard Modal */}
        <AnimatedModal
          isOpen={isParticipantsOpen}
          onClose={() => setIsParticipantsOpen(false)}
          maxWidth="md"
          ariaLabel="Người tham gia"
        >
          <div className={styles.participantsHeader}>
            <h2 className={styles.participantsTitle}>
              <span>Người tham gia</span>
              <span className={styles.participantsCount}>{participants.length}</span>
            </h2>
            <button
              type="button"
              className={styles.participantsCloseBtn}
              onClick={() => setIsParticipantsOpen(false)}
              aria-label="Đóng"
            >
              <X size={18} weight="bold" aria-hidden="true" />
            </button>
          </div>
          <div className={styles.participantsBody}>
            {isLoadingParticipants ? (
              <div className={styles.participantsLoading}>Đang tải dữ liệu...</div>
            ) : participants.length === 0 ? (
              <div className={styles.participantsEmpty}>Chưa có ai tham gia bộ đề này.</div>
            ) : (
              participants.map((p) => {
                const isCompleted = p.completed_at !== null;
                const scoreClass =
                  p.score >= 80
                    ? styles.scoreHigh
                    : p.score >= 50
                    ? styles.scoreMid
                    : styles.scoreLow;
                const initial = (p.display_name || 'U').charAt(0).toUpperCase();

                return (
                  <div key={p.id} className={styles.participantRow}>
                    <div className={styles.participantAvatar}>
                      {p.avatar_url ? <img src={p.avatar_url} alt={p.display_name} /> : initial}
                    </div>
                    <div className={styles.participantInfo}>
                      <div className={styles.participantName}>{p.display_name || 'Học viên'}</div>
                      <div className={styles.participantDate}>{formatDate(p.started_at)}</div>
                    </div>
                    <div className={styles.participantStats}>
                      {isCompleted ? (
                        <>
                          <span className={`${styles.participantScore} ${scoreClass}`}>
                            {p.score}%
                          </span>
                          <div className={styles.participantDetail}>
                            <div>
                              {p.correct_count}/{p.total_count} đúng
                            </div>
                            <div>{formatTime(p.time_spent_seconds)}</div>
                          </div>
                          <span className={`${styles.statusBadge} ${styles.statusCompleted}`}>
                            Hoàn thành
                          </span>
                        </>
                      ) : (
                        <>
                          <div className={styles.participantDetail}>{p.total_count} câu</div>
                          <span className={`${styles.statusBadge} ${styles.statusInProgress}`}>
                            Đang làm
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </AnimatedModal>
      </div>
    </ContentLayout>
  );
}
