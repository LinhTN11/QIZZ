import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useFeedStore } from '@/stores/feedStore';
import { useAuthStore } from '@/stores/authStore';
import { useQuizSessionStore } from '@/stores/quizSessionStore';
import { ShareCodeInput } from '@/components/quiz/ShareCodeInput';
import { StartSessionModal } from '@/components/quiz/StartSessionModal';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { searchPublicQuizSets } from '@/engines/searchEngine';
import { cloneQuizSet, redeemShareCode, fetchRemoteQuizData } from '@/engines/shareEngine';
import { QuizSet } from '@/types/models';
import styles from './ExplorePage.module.css';

export function ExplorePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  // Feed store state
  const publicQuizSets = useFeedStore((state) => state.publicQuizSets);
  const isLoadingFeed = useFeedStore((state) => state.isLoading);
  const hasMore = useFeedStore((state) => state.hasMore);
  const errorFeed = useFeedStore((state) => state.error);
  const fetchFeed = useFeedStore((state) => state.fetchFeed);
  const subscribeToRealtimeFeed = useFeedStore((state) => state.subscribeToRealtimeFeed);
  const unsubscribeRealtimeFeed = useFeedStore((state) => state.unsubscribeRealtimeFeed);

  // Local search/cloning states
  const [searchVal, setSearchVal] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<QuizSet[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [cloningQuizId, setCloningQuizId] = useState<string | null>(null);
  const [playingQuizId, setPlayingQuizId] = useState<string | null>(null);
  const [clonedSuccessId, setClonedSuccessId] = useState<string | null>(null);
  const [clonedSuccessTitle, setClonedSuccessTitle] = useState<string | null>(null);
  const [isRedeeming, setIsRedeeming] = useState(false);

  const startSession = useQuizSessionStore((state) => state.startSession);

  // 1. Initial Load and Realtime Subscription
  useEffect(() => {
    void fetchFeed(true);
    subscribeToRealtimeFeed();
    return () => {
      unsubscribeRealtimeFeed();
    };
  }, [fetchFeed, subscribeToRealtimeFeed, unsubscribeRealtimeFeed]);

  // 2. Debounce Search Query Input
  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(searchVal);
    }, 400);

    return () => {
      clearTimeout(handler);
    };
  }, [searchVal]);

  // 3. Trigger Search when debounced query changes
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setSearchError(null);
      setIsSearching(false);
      return;
    }

    const runSearch = async () => {
      try {
        setIsSearching(true);
        setSearchError(null);
        const results = await searchPublicQuizSets(searchQuery, 30);
        setSearchResults(results);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Search failed');
      } finally {
        setIsSearching(false);
      }
    };

    void runSearch();
  }, [searchQuery]);

  // State for remote play config modal
  const [remotePlayQuiz, setRemotePlayQuiz] = useState<QuizSet | null>(null);
  const [remoteQuizData, setRemoteQuizData] = useState<Awaited<ReturnType<typeof fetchRemoteQuizData>> | null>(null);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [pkQuiz, setPkQuiz] = useState<QuizSet | null>(null);

  // 4. Handle direct play from feed - open config modal first
  const handleDirectPlay = async (quiz: QuizSet) => {
    if (!user) return;
    try {
      setPlayingQuizId(quiz.id);
      const data = await fetchRemoteQuizData(quiz.id);
      setRemotePlayQuiz(quiz);
      setRemoteQuizData(data);
      setIsConfigModalOpen(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Khong the tai bo de');
    } finally {
      setPlayingQuizId(null);
    }
  };

  // Handle config modal confirm - start remote session with user config
  const handleConfirmRemoteStart = (config: {
    shuffleQuestions: boolean;
    shuffleAnswers: boolean;
    questionLimit: number | null;
    mergeQuizIds: string[];
  }) => {
    if (!remoteQuizData || !remotePlayQuiz) return;
    setIsConfigModalOpen(false);

    // Enforce: mergeQuizIds is always empty for remote sessions (security)
    startSession(
      remoteQuizData.quizSet,
      remoteQuizData.questions,
      remoteQuizData.answerOptions,
      remoteQuizData.fillInBlankAnswers,
      {
        isRemoteSession: true,
        shuffleQuestions: config.shuffleQuestions,
        shuffleAnswers: config.shuffleAnswers,
        questionLimit: config.questionLimit,
      }
    );
    navigate(`/quiz/session/${remotePlayQuiz.id}`);
    setRemotePlayQuiz(null);
    setRemoteQuizData(null);
  };

  // 5. Handle direct cloning from feed
  const handleCloneQuiz = async (quizSet: QuizSet) => {
    if (!user) return;
    try {
      setCloningQuizId(quizSet.id);
      setClonedSuccessId(null);
      
      const localId = await cloneQuizSet(quizSet.id, user.id);
      
      setClonedSuccessId(localId);
      setClonedSuccessTitle(quizSet.title);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Cloning failed');
    } finally {
      setCloningQuizId(null);
    }
  };

  // 5. Handle share code redeeming
  const handleRedeemCode = async (code: string) => {
    if (!user) return;
    try {
      setIsRedeeming(true);
      setClonedSuccessId(null);

      const localId = await redeemShareCode(code, user.id);
      
      setClonedSuccessId(localId);
      setClonedSuccessTitle('Cloned Quiz Set');
    } finally {
      setIsRedeeming(false);
    }
  };

  const isSearchingActive = searchQuery.trim().length > 0;
  const rawList = isSearchingActive ? searchResults : publicQuizSets;
  // Exclude current user's own quizzes from Explore — they belong in "My Quizzes"
  const activeList = user ? rawList.filter((q) => q.user_id !== user.id) : rawList;
  const showLoading = isSearchingActive ? isSearching : isLoadingFeed;
  const showError = isSearchingActive ? searchError : errorFeed;

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>Khám phá bộ đề</h1>
        <p className={styles.subtitle}>Tìm kiếm các bộ câu hỏi công khai hoặc nhập mã chia sẻ để sao chép vào thư viện.</p>
      </header>

      <div className={styles.layout}>
        {/* Left Side: Search & Feed */}
        <section className={styles.feedSection} aria-label="Explore Feed">
          <div className={styles.searchBar}>
            <svg className={styles.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Tìm kiếm theo tiêu đề, tên tác giả hoặc nhãn..."
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              aria-label="Search quizzes"
            />
          </div>

          {showError && <div style={{ color: 'var(--color-accent-error)', fontSize: 'var(--font-size-sm)' }}>{showError}</div>}

          {showLoading && activeList.length === 0 ? (
            <div style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)' }}>Đang tải danh sách bộ đề...</div>
          ) : activeList.length === 0 ? (
            <div className={styles.emptyFeed}>
              {isSearchingActive ? 'Không tìm thấy bộ đề phù hợp với tìm kiếm.' : 'Hiện không có bộ đề công khai nào.'}
            </div>
          ) : (
            <div className={styles.feedList}>
              {activeList.map((quiz) => {
                const firstLetter = quiz.title.charAt(0).toUpperCase();
                return (
                  <article key={quiz.id} className={styles.quizCard} aria-labelledby={`title-${quiz.id}`}>
                    <div className={styles.cardCover}>
                      {quiz.cover_image_url ? (
                        <img src={quiz.cover_image_url} alt={quiz.title} className={styles.coverImg} />
                      ) : (
                        <div className={styles.coverPlaceholder}>{firstLetter}</div>
                      )}
                    </div>
                    
                    <div className={styles.cardBody}>
                      <div className={styles.cardInfo}>
                        <h3 id={`title-${quiz.id}`} className={styles.quizTitle} title={quiz.title}>{quiz.title}</h3>
                        <p className={styles.quizDesc} title={quiz.description || ''}>
                          {quiz.description || 'Không có mô tả.'}
                        </p>
                      </div>

                      <div className={styles.metricsRow}>
                        <div className={styles.metricItem} title="Số câu hỏi">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="16" y1="13" x2="8" y2="13"></line>
                            <line x1="16" y1="17" x2="8" y2="17"></line>
                          </svg>
                          <span>{quiz.question_count} câu hỏi</span>
                        </div>
                        <div className={styles.metricItem} title="Lượt làm bài">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <polygon points="10 8 16 12 10 16 10 8"></polygon>
                          </svg>
                          <span>{quiz.attempt_count || 0} lượt làm</span>
                        </div>
                      </div>

                      <div className={styles.cardFooter}>
                        {quiz.tags.length > 0 && (
                          <div className={styles.tagsRow}>
                            {quiz.tags.map((tag) => (
                              <span key={tag} className={styles.tag}>#{tag}</span>
                            ))}
                          </div>
                        )}

                        {user && quiz.user_id !== user.id && (
                          <div className={styles.cardActions}>
                            <button
                              type="button"
                              className={styles.playBtn}
                              onClick={() => handleDirectPlay(quiz)}
                              disabled={playingQuizId === quiz.id}
                            >
                              {playingQuizId === quiz.id ? 'Đang tải...' : 'Làm bài'}
                            </button>
                            <button
                              type="button"
                              className={styles.pkBtn}
                              onClick={() => setPkQuiz(quiz)}
                            >
                              ⚔️ PK
                            </button>
                            <button
                              type="button"
                              className={styles.cloneBtn}
                              onClick={() => handleCloneQuiz(quiz)}
                              disabled={cloningQuizId === quiz.id}
                            >
                              {cloningQuizId === quiz.id ? 'Đang tải...' : 'Lưu'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}

              {!isSearchingActive && hasMore && (
                <button
                  type="button"
                  className={styles.loadMoreBtn}
                  onClick={() => fetchFeed(false)}
                  disabled={isLoadingFeed}
                >
                  {isLoadingFeed ? 'Đang tải thêm...' : 'Tải thêm bộ đề'}
                </button>
              )}
            </div>
          )}
        </section>

        {/* Right Side: Share Code & Status */}
        <section className={styles.sidebarSection} aria-label="Redeem Code">
          {clonedSuccessId && (
            <div className={styles.successBox} role="status">
              <div className={styles.successTitle}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', color: 'var(--color-accent-success)', display: 'inline-block', verticalAlign: 'middle' }}>
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
                Quiz Imported!
              </div>
              <p style={{ margin: 0, fontSize: 'var(--font-size-xs)' }}>
                <strong>{clonedSuccessTitle}</strong> has been cloned to your library.
              </p>
              <button
                type="button"
                className={styles.viewQuizBtn}
                onClick={() => navigate(`/quizzes/${clonedSuccessId}`)}
              >
                View in Library
              </button>
            </div>
          )}

          <ShareCodeInput onRedeem={handleRedeemCode} isLoading={isRedeeming} />
        </section>
      </div>

      {/* Remote play config modal - hideMerge enforced */}
      {remotePlayQuiz && remoteQuizData && (
        <StartSessionModal
          isOpen={isConfigModalOpen}
          onClose={() => {
            setIsConfigModalOpen(false);
            setRemotePlayQuiz(null);
            setRemoteQuizData(null);
          }}
          onConfirm={handleConfirmRemoteStart}
          currentQuizSet={remoteQuizData.quizSet}
          currentQuestionsCount={remoteQuizData.questions.length}
          otherQuizSets={[]}
          hideMerge
        />
      )}

      <PKSetupModal
        isOpen={pkQuiz !== null}
        onClose={() => setPkQuiz(null)}
        initialQuizSet={pkQuiz}
        initialSource="public"
        hideMerge
      />
    </div>
  );
}
