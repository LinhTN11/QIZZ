import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Check,
  FileText,
  Lightning,
  MagnifyingGlass,
  Play,
} from '@phosphor-icons/react';
import { useFeedStore } from '@/stores/feedStore';
import { useAuthStore } from '@/stores/authStore';
import { useQuizSessionStore } from '@/stores/quizSessionStore';
import { ShareCodeInput } from '@/components/quiz/ShareCodeInput';
import { StartSessionConfirmConfig, StartSessionModal } from '@/components/quiz/StartSessionModal';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { searchPublicQuizSets } from '@/engines/searchEngine';
import { cloneQuizSet, redeemShareCode, fetchRemoteQuizData } from '@/engines/shareEngine';
import { QuizSet } from '@/types/models';
import styles from './ExplorePage.module.css';

export function ExplorePage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const publicQuizSets = useFeedStore((state) => state.publicQuizSets);
  const isLoadingFeed = useFeedStore((state) => state.isLoading);
  const hasMore = useFeedStore((state) => state.hasMore);
  const errorFeed = useFeedStore((state) => state.error);
  const fetchFeed = useFeedStore((state) => state.fetchFeed);
  const subscribeToRealtimeFeed = useFeedStore((state) => state.subscribeToRealtimeFeed);
  const unsubscribeRealtimeFeed = useFeedStore((state) => state.unsubscribeRealtimeFeed);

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

  useEffect(() => {
    void fetchFeed(true);
    subscribeToRealtimeFeed();
    return () => {
      unsubscribeRealtimeFeed();
    };
  }, [fetchFeed, subscribeToRealtimeFeed, unsubscribeRealtimeFeed]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(searchVal);
    }, 400);

    return () => {
      clearTimeout(handler);
    };
  }, [searchVal]);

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
        setSearchError(err instanceof Error ? err.message : 'Tìm kiếm thất bại');
      } finally {
        setIsSearching(false);
      }
    };

    void runSearch();
  }, [searchQuery]);

  const [remotePlayQuiz, setRemotePlayQuiz] = useState<QuizSet | null>(null);
  const [remoteQuizData, setRemoteQuizData] = useState<Awaited<
    ReturnType<typeof fetchRemoteQuizData>
  > | null>(null);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [pkQuiz, setPkQuiz] = useState<QuizSet | null>(null);

  const handleDirectPlay = async (quiz: QuizSet) => {
    if (!user) return;
    try {
      setPlayingQuizId(quiz.id);
      const data = await fetchRemoteQuizData(quiz.id);
      setRemotePlayQuiz(quiz);
      setRemoteQuizData(data);
      setIsConfigModalOpen(true);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không thể tải bộ đề');
    } finally {
      setPlayingQuizId(null);
    }
  };

  const handleConfirmRemoteStart = (config: StartSessionConfirmConfig) => {
    if (!remoteQuizData || !remotePlayQuiz) return;
    setIsConfigModalOpen(false);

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
        splitConfig: config.splitConfig,
      },
    );
    navigate(`/quiz/session/${remotePlayQuiz.id}`);
    setRemotePlayQuiz(null);
    setRemoteQuizData(null);
  };

  const handleCloneQuiz = async (quizSet: QuizSet) => {
    if (!user) return;
    try {
      setCloningQuizId(quizSet.id);
      setClonedSuccessId(null);

      const localId = await cloneQuizSet(quizSet.id, user.id);

      setClonedSuccessId(localId);
      setClonedSuccessTitle(quizSet.title);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Không thể lưu bộ đề');
    } finally {
      setCloningQuizId(null);
    }
  };

  const handleRedeemCode = async (code: string) => {
    if (!user) return;
    try {
      setIsRedeeming(true);
      setClonedSuccessId(null);

      const localId = await redeemShareCode(code, user.id);

      setClonedSuccessId(localId);
      setClonedSuccessTitle('Bộ đề đã nhập');
    } finally {
      setIsRedeeming(false);
    }
  };

  const isSearchingActive = searchQuery.trim().length > 0;
  const rawList = isSearchingActive ? searchResults : publicQuizSets;
  const activeList = user ? rawList.filter((q) => q.user_id !== user.id) : rawList;
  const showLoading = isSearchingActive ? isSearching : isLoadingFeed;
  const showError = isSearchingActive ? searchError : errorFeed;

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>Khám phá bộ đề</h1>
        <p className={styles.subtitle}>
          Tìm kiếm các bộ câu hỏi công khai hoặc nhập mã chia sẻ để sao chép vào thư viện.
        </p>
      </header>

      <div className={styles.layout}>
        <section className={styles.feedSection} aria-label="Danh sách bộ đề công khai">
          <div className={styles.searchBar}>
            <MagnifyingGlass
              size={16}
              weight="bold"
              className={styles.searchIcon}
              aria-hidden="true"
            />
            <input
              type="search"
              className={styles.searchInput}
              placeholder="Tìm kiếm theo tiêu đề, tên tác giả hoặc nhãn..."
              value={searchVal}
              onChange={(e) => setSearchVal(e.target.value)}
              aria-label="Tìm kiếm bộ đề"
            />
          </div>

          {showError && <div className={styles.errorBanner}>{showError}</div>}

          {showLoading && activeList.length === 0 ? (
            <div className={styles.loadingState}>Đang tải danh sách bộ đề...</div>
          ) : activeList.length === 0 ? (
            <div className={styles.emptyFeed}>
              {isSearchingActive
                ? 'Không tìm thấy bộ đề phù hợp với từ khóa.'
                : 'Hiện không có bộ đề công khai nào.'}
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
                        <h3 id={`title-${quiz.id}`} className={styles.quizTitle} title={quiz.title}>
                          {quiz.title}
                        </h3>
                        <p className={styles.quizDesc} title={quiz.description || ''}>
                          {quiz.description || 'Chưa có mô tả.'}
                        </p>
                      </div>

                      <div className={styles.metricsRow}>
                        <div className={styles.metricItem} title="Số câu hỏi">
                          <FileText size={14} weight="duotone" aria-hidden="true" />
                          <span>{quiz.question_count} câu hỏi</span>
                        </div>
                        <div className={styles.metricItem} title="Lượt làm bài">
                          <Play size={14} weight="duotone" aria-hidden="true" />
                          <span>{quiz.attempt_count || 0} lượt làm</span>
                        </div>
                      </div>

                      <div className={styles.cardFooter}>
                        {quiz.tags.length > 0 && (
                          <div className={styles.tagsRow}>
                            {quiz.tags.map((tag) => (
                              <span key={tag} className={styles.tag}>
                                #{tag}
                              </span>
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
                              <Lightning size={12} weight="fill" aria-hidden="true" />
                              <span>PK</span>
                            </button>
                            <button
                              type="button"
                              className={styles.cloneBtn}
                              onClick={() => handleCloneQuiz(quiz)}
                              disabled={cloningQuizId === quiz.id}
                            >
                              {cloningQuizId === quiz.id ? 'Đang lưu...' : 'Lưu'}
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

        <section className={styles.sidebarSection} aria-label="Nhập mã chia sẻ">
          {clonedSuccessId && (
            <div className={styles.successBox} role="status">
              <div className={styles.successTitle}>
                <Check size={15} weight="bold" aria-hidden="true" />
                <span>Đã nhập bộ đề</span>
              </div>
              <p className={styles.successDesc}>
                <strong>{clonedSuccessTitle}</strong> đã được sao chép vào thư viện của bạn.
              </p>
              <button
                type="button"
                className={styles.viewQuizBtn}
                onClick={() => navigate(`/quizzes/${clonedSuccessId}`)}
              >
                Mở trong thư viện
              </button>
            </div>
          )}

          <ShareCodeInput onRedeem={handleRedeemCode} isLoading={isRedeeming} />
        </section>
      </div>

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
