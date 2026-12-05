import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuizStore } from '@/stores/quizStore';
import { useQuizSessionStore } from '@/stores/quizSessionStore';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { collection, getDocs, limit as fsLimit, orderBy, query, where } from 'firebase/firestore';
import { firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';
import { generateShareCode } from '@/engines/shareEngine';
import { questionRepository } from '@/data/repositories/questionRepository';
import { StartSessionModal } from '@/components/quiz/StartSessionModal';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { AnswerOption, FillInBlankAnswer, Question, QuizAttempt, QuizSet } from '@/types/models';
import { useQuizDetailTranslator } from '@/hooks/useQuizDetailTranslator';
import { TranslationControl } from '@/components/quiz/TranslationControl';
import styles from './QuizDetailPage.module.css';

interface ParticipantAttempt extends QuizAttempt {
  display_name: string;
  avatar_url: string | null;
}

const EMPTY_QUIZ_SETS: QuizSet[] = [];

export function QuizDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const selectedQuizSet = useQuizStore((state) => state.selectedQuizSet);
  const questions = useQuizStore((state) => state.questions);
  const answerOptions = useQuizStore((state) => state.answerOptions);
  const fillInBlankAnswers = useQuizStore((state) => state.fillInBlankAnswers);
  const isLoading = useQuizStore((state) => state.isLoading);
  const error = useQuizStore((state) => state.error);
  
  const fetchQuizSetById = useQuizStore((state) => state.fetchQuizSetById);
  const deleteQuizSet = useQuizStore((state) => state.deleteQuizSet);
  const startSession = useQuizSessionStore((state) => state.startSession);
  const quizSets = useQuizStore((state) => state.quizSets);
  const fetchMyQuizSets = useQuizStore((state) => state.fetchMyQuizSets);

  const [currentPage, setCurrentPage] = useState(1);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [isPKModalOpen, setIsPKModalOpen] = useState(false);
  const [pkTargetQuiz, setPkTargetQuiz] = useState<QuizSet | null>(null);
  const [practiceSubDeck, setPracticeSubDeck] = useState<{
    quizSet: QuizSet;
    questions: Question[];
    options: AnswerOption[];
    fibs: FillInBlankAnswer[];
  } | null>(null);

  // Participants / Leaderboard state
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

  const paginatedQuestions = questions.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const {
    mode: translationMode,
    setMode: setTranslationMode,
    getTranslationOnly,
    isLoading: isTranslating,
  } = useQuizDetailTranslator(
    selectedQuizSet?.title || '',
    selectedQuizSet?.description || null,
    paginatedQuestions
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
            if (!snap.empty) {
              setShareCode(String(snap.docs[0].data().code || snap.docs[0].id));
            } else {
              setShareCode(null);
            }
          }
        } catch (err) {
          console.error('Failed to fetch share code:', err);
          if (isCurrent) {
            setShareCode(null);
          }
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
    } catch (err: any) {
      alert(err.message || 'Failed to generate share code');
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

  if (isLoading) {
    return (
      <ContentLayout showBackButton>
        <div>Loading quiz details...</div>
      </ContentLayout>
    );
  }

  if (error || !selectedQuizSet) {
    return (
      <ContentLayout showBackButton>
        <div>Error: {error || 'Quiz not found'}</div>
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

  const handlePracticeSubDeck = async (subQuiz: QuizSet) => {
    try {
      const qList = await questionRepository.listByQuizSet(subQuiz.id);
      const opts: AnswerOption[] = [];
      const fibs: FillInBlankAnswer[] = [];
      for (const q of qList) {
        opts.push(...(await questionRepository.listAnswerOptions(q.id)));
        const fib = await questionRepository.findFillInBlankAnswer(q.id);
        if (fib) fibs.push(fib);
      }
      setPracticeSubDeck({ quizSet: subQuiz, questions: qList, options: opts, fibs });
      setIsConfigModalOpen(true);
    } catch {
      alert('Không thể tải câu hỏi của bộ đề con.');
    }
  };

  const handleConfirmStart = async (config: {
    shuffleQuestions: boolean;
    shuffleAnswers: boolean;
    questionLimit: number | null;
    mergeQuizIds: string[];
    selectedChildIds?: string[];
  }) => {
    setIsConfigModalOpen(false);

    if (practiceSubDeck) {
      let combinedQuestions = [...practiceSubDeck.questions];
      let combinedOptions = [...practiceSubDeck.options];
      let combinedFibs = [...practiceSubDeck.fibs];

      if (config.mergeQuizIds.length > 0) {
        for (const otherId of config.mergeQuizIds) {
          const qList = await questionRepository.listByQuizSet(otherId);
          combinedQuestions.push(...qList);
          for (const q of qList) {
            combinedOptions.push(...(await questionRepository.listAnswerOptions(q.id)));
            const fib = await questionRepository.findFillInBlankAnswer(q.id);
            if (fib) combinedFibs.push(fib);
          }
        }
      }

      startSession(practiceSubDeck.quizSet, combinedQuestions, combinedOptions, combinedFibs, {
        shuffleQuestions: config.shuffleQuestions,
        shuffleAnswers: config.shuffleAnswers,
        questionLimit: config.questionLimit,
      });
      navigate(`/quiz/session/${practiceSubDeck.quizSet.id}`);
      return;
    }

    let combinedQuestions = [...questions];
    let combinedOptions = [...answerOptions];
    let combinedFibs = [...fillInBlankAnswers];

    const extraIds = [...(config.selectedChildIds ?? []), ...config.mergeQuizIds];

    if (extraIds.length > 0) {
      try {
        for (const otherId of extraIds) {
          const qList = await questionRepository.listByQuizSet(otherId);
          combinedQuestions.push(...qList);

          for (const q of qList) {
            const opts = await questionRepository.listAnswerOptions(q.id);
            combinedOptions.push(...opts);

            const fib = await questionRepository.findFillInBlankAnswer(q.id);
            if (fib) {
              combinedFibs.push(fib);
            }
          }
        }
      } catch (err) {
        console.error('Failed to load merged quizzes data:', err);
        alert('Có lỗi xảy ra khi gộp các bộ câu hỏi. Vui lòng thử lại.');
        return;
      }
    }

    startSession(
      selectedQuizSet,
      combinedQuestions,
      combinedOptions,
      combinedFibs,
      {
        shuffleQuestions: config.shuffleQuestions,
        shuffleAnswers: config.shuffleAnswers,
        questionLimit: config.questionLimit,
      }
    );
    navigate(`/quiz/session/${selectedQuizSet.id}`);
  };

  const handleEditQuiz = () => {
    navigate(`/quizzes/${selectedQuizSet.id}/edit`);
  };

  const handleDeleteQuiz = async () => {
    if (confirm('Are you sure you want to delete this quiz set? This action cannot be undone.')) {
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
            display_name: typeof row.display_name === 'string' && row.display_name ? row.display_name : 'User',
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

  return (
    <ContentLayout showBackButton title={selectedQuizSet.title}>
      <div className={styles.container}>
        {/* Left Column — Quiz Details */}
        <div className={styles.detailsCard}>
          <div className={styles.cover}>
            {selectedQuizSet.cover_image_url ? (
              <img
                src={selectedQuizSet.cover_image_url}
                alt={selectedQuizSet.title}
                className={styles.coverImage}
              />
            ) : (
              selectedQuizSet.title.charAt(0).toUpperCase()
            )}
          </div>
          <div className={styles.body}>
            {parentQuizSet && (
              <button
                type="button"
                className={styles.parentBreadcrumb}
                onClick={() => navigate(`/quizzes/${parentQuizSet.id}`)}
              >
                ← Thuộc bộ đề lớn: {parentQuizSet.title}
              </button>
            )}
            <div style={{ marginBottom: 'var(--space-4)' }}>
              <TranslationControl mode={translationMode} onChange={setTranslationMode} isLoading={isTranslating} />
            </div>
            <h1 className={styles.title}>
              {translationMode !== 'translated' && <div>{selectedQuizSet.title}</div>}
              {translationMode !== 'off' && getTranslationOnly(selectedQuizSet.title) && (
                <div style={{
                  fontSize: translationMode === 'bilingual' ? 'var(--font-size-lg)' : 'inherit',
                  color: translationMode === 'bilingual' ? 'var(--color-text-secondary)' : 'inherit',
                  marginTop: translationMode === 'bilingual' ? 'var(--space-2)' : '0',
                  fontWeight: 550
                }}>
                  {getTranslationOnly(selectedQuizSet.title)}
                </div>
              )}
            </h1>
            <div className={styles.desc}>
              {translationMode !== 'translated' && <div>{selectedQuizSet.description || 'No description provided.'}</div>}
              {translationMode !== 'off' && getTranslationOnly(selectedQuizSet.description) && (
                <div style={{
                  fontSize: translationMode === 'bilingual' ? 'var(--font-size-sm)' : 'inherit',
                  color: translationMode === 'bilingual' ? 'var(--color-text-secondary)' : 'inherit',
                  marginTop: translationMode === 'bilingual' ? 'var(--space-2)' : '0',
                  fontStyle: translationMode === 'bilingual' ? 'italic' : 'normal'
                }}>
                  {getTranslationOnly(selectedQuizSet.description)}
                </div>
              )}
            </div>

            <div>
              <h3 className={styles.sectionTitle}>Settings</h3>
              <div className={styles.settingsList}>
                <div className={styles.settingItem}>
                  <span>Visibility</span>
                  <span className={styles.settingValue}>
                    {selectedQuizSet.visibility.toUpperCase()}
                  </span>
                </div>
                <div className={styles.settingItem}>
                  <span>Timer Mode</span>
                  <span className={styles.settingValue}>
                    {selectedQuizSet.timer_mode === 'none'
                      ? 'OFF'
                      : selectedQuizSet.timer_mode === 'per_quiz'
                      ? 'Per Quiz'
                      : 'Per Question'}
                  </span>
                </div>
                {selectedQuizSet.timer_mode !== 'none' && (
                  <div className={styles.settingItem}>
                    <span>Timer Limit</span>
                    <span className={styles.settingValue}>
                      {selectedQuizSet.timer_seconds} seconds
                    </span>
                  </div>
                )}
                {selectedQuizSet.timer_mode !== 'none' && (
                  <div className={styles.settingItem}>
                    <span>On Expiry</span>
                    <span className={styles.settingValue}>
                      {selectedQuizSet.timer_expiry_action === 'auto_submit'
                        ? 'Auto Submit'
                        : selectedQuizSet.timer_expiry_action === 'allow_retry'
                        ? 'Allow Retry'
                        : 'Grace Period (15s)'}
                    </span>
                  </div>
                )}
                <div className={styles.settingItem}>
                  <span>Requeue Strategy</span>
                  <span className={styles.settingValue}>
                    {selectedQuizSet.requeue_strategy.toUpperCase()}
                  </span>
                </div>
              </div>
            </div>

            {selectedQuizSet.visibility === 'restricted' && isOwner && (
              <div>
                <h3 className={styles.sectionTitle}>Share Code</h3>
                <div className={styles.shareCodeBox}>
                  {shareCode ? (
                    <div className={styles.shareCodeDisplay}>
                      <span className={styles.shareCodeText}>{shareCode}</span>
                      <button
                        type="button"
                        className={styles.copyBtn}
                        onClick={() => {
                          void navigator.clipboard.writeText(shareCode);
                          alert('Share code copied to clipboard!');
                        }}
                      >
                        Copy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={styles.generateCodeBtn}
                      onClick={handleGenerateShareCode}
                      disabled={isGeneratingShareCode}
                    >
                      {isGeneratingShareCode ? 'Generating...' : 'Generate Code'}
                    </button>
                  )}
                  <p className={styles.shareCodeHint}>
                    Share this code with others so they can redeem and clone this quiz set from the Explore page.
                  </p>
                </div>
              </div>
            )}

            {selectedQuizSet.tags.length > 0 && (
              <div>
                <h3 className={styles.sectionTitle}>Tags</h3>
                <div className={styles.tags}>
                  {selectedQuizSet.tags.map((tag) => (
                    <span key={tag} className={styles.tag}>
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className={styles.actions}>
              <button type="button" className={styles.startBtn} onClick={handleStartQuiz}>
                Start Quiz
              </button>
              <button
                type="button"
                className={styles.pkBtn}
                onClick={() => {
                  setPkTargetQuiz(selectedQuizSet);
                  setIsPKModalOpen(true);
                }}
              >
                ⚔️ Đấu PK (Tìm đối thủ)
              </button>
              {isOwner && childQuizSets.length > 0 && (
                <button
                  type="button"
                  className={styles.editBtn}
                  onClick={() => navigate(`/quizzes/create?parentId=${selectedQuizSet.id}`)}
                >
                  + Thêm bộ đề con
                </button>
              )}
              {isOwner && (
                <>
                  <button type="button" className={styles.editBtn} onClick={handleEditQuiz}>
                    Edit Quiz
                  </button>
                  <button
                    type="button"
                    className={styles.participantsBtn}
                    onClick={handleOpenParticipants}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                    Người tham gia
                  </button>
                  <button type="button" className={styles.deleteBtn} onClick={handleDeleteQuiz}>
                    Delete Quiz
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Column — Sub-decks (if parent) + Questions Preview */}
        <div className={styles.previewContainer} id="questions-preview">
          {childQuizSets.length > 0 ? (
            <>
              <div className={styles.subDeckSectionHeader}>
                <h2 className={styles.previewTitle} id="questions-preview-header">
                  Các bộ đề con ({childQuizSets.length} đề • {totalQuestionsAcrossChildren} câu)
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
                          {child.description ? ` • ${child.description}` : ''}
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
                        onClick={() => void handlePracticeSubDeck(child)}
                      >
                        Luyện tập
                      </button>
                      <button
                        type="button"
                        className={styles.subDeckPkBtn}
                        onClick={() => {
                          setPkTargetQuiz(child);
                          setIsPKModalOpen(true);
                        }}
                      >
                        ⚔️ PK
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className={styles.previewTitle} id="questions-preview-header">Questions ({questions.length})</h2>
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
                            <div style={{
                              fontSize: translationMode === 'bilingual' ? 'var(--font-size-sm)' : 'inherit',
                              color: translationMode === 'bilingual' ? 'var(--color-text-secondary)' : 'inherit',
                              marginTop: translationMode === 'bilingual' ? 'var(--space-1)' : '0',
                              fontWeight: translationMode === 'bilingual' ? 500 : 'inherit'
                            }}>
                              {getTranslationOnly(q.question_text)}
                            </div>
                          )}
                        </div>
                        <div className={styles.qMeta}>
                          <span>Type: {q.type.replace('_', ' ')}</span>
                          {q.type === 'single_choice' || q.type === 'multiple_choice' ? (
                            <span>Options: {qOptions.length}</span>
                          ) : null}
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
                    aria-label="Previous Page"
                  >
                    &laquo;
                  </button>

                  {getPageNumbers().map((page, idx) => {
                    if (typeof page === 'number') {
                      return (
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
                    aria-label="Next Page"
                  >
                    &raquo;
                  </button>
                </div>
              )}
            </>
          ) : (
            <div>No questions in this quiz set yet.</div>
          )}
            </>
          )}
        </div>
        <StartSessionModal
          isOpen={isConfigModalOpen}
          onClose={() => {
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
        {isParticipantsOpen && (
          <div className={styles.participantsModal}>
            <div className={styles.participantsBackdrop} onClick={() => setIsParticipantsOpen(false)} />
            <div className={styles.participantsContent}>
              <div className={styles.participantsHeader}>
                <h2 className={styles.participantsTitle}>
                  Người tham gia
                  <span className={styles.participantsCount}>{participants.length}</span>
                </h2>
                <button
                  type="button"
                  className={styles.participantsCloseBtn}
                  onClick={() => setIsParticipantsOpen(false)}
                  aria-label="Đóng"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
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
                    const scoreClass = p.score >= 80
                      ? styles.scoreHigh
                      : p.score >= 50
                      ? styles.scoreMid
                      : styles.scoreLow;
                    const initial = (p.display_name || 'U').charAt(0).toUpperCase();

                    const formatTime = (secs: number) => {
                      const m = Math.floor(secs / 60);
                      const s = secs % 60;
                      return `${m}m ${s}s`;
                    };

                    const formatDate = (dateStr: string) => {
                      const d = new Date(dateStr);
                      return d.toLocaleDateString('vi-VN', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                    };

                    return (
                      <div key={p.id} className={styles.participantRow}>
                        <div className={styles.participantAvatar}>
                          {p.avatar_url ? (
                            <img src={p.avatar_url} alt={p.display_name} />
                          ) : (
                            initial
                          )}
                        </div>
                        <div className={styles.participantInfo}>
                          <div className={styles.participantName}>{p.display_name || 'User'}</div>
                          <div className={styles.participantDate}>{formatDate(p.started_at)}</div>
                        </div>
                        <div className={styles.participantStats}>
                          {isCompleted ? (
                            <>
                              <span className={`${styles.participantScore} ${scoreClass}`}>
                                {p.score}%
                              </span>
                              <div className={styles.participantDetail}>
                                <div>{p.correct_count}/{p.total_count} đúng</div>
                                <div>{formatTime(p.time_spent_seconds)}</div>
                              </div>
                              <span className={`${styles.statusBadge} ${styles.statusCompleted}`}>
                                Hoan thanh
                              </span>
                            </>
                          ) : (
                            <>
                              <div className={styles.participantDetail}>
                                {p.total_count} câu
                              </div>
                              <span className={`${styles.statusBadge} ${styles.statusInProgress}`}>
                                Dang lam
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ContentLayout>
  );
}
