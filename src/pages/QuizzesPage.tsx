import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { motion } from 'framer-motion';
import {
  FileText,
  FolderSimple,
  Lightning,
  ListBullets,
  MagnifyingGlass,
  Play,
  Plus,
  SquaresFour,
  Timer,
  User,
} from '@phosphor-icons/react';
import { useQuizStore } from '@/stores/quizStore';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { QuizCover } from '@/components/quiz/QuizCover';
import { QuizSet } from '@/types/models';
import { staggerContainerVariants, staggerItemVariants } from '@/styles/motion';
import styles from './QuizzesPage.module.css';

export function QuizzesPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const userId = user?.id;
  const ownerName = user?.display_name || user?.email?.split('@')[0] || 'Bạn';

  const quizSets = useQuizStore((state) => state.quizSets);
  const isLoading = useQuizStore((state) => state.isLoading);
  const fetchMyQuizSets = useQuizStore((state) => state.fetchMyQuizSets);

  const [searchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') ?? '');
  const [pkQuiz, setPkQuiz] = useState<QuizSet | null>(null);

  useEffect(() => {
    const qParam = searchParams.get('q');
    if (qParam !== null) {
      setSearchQuery(qParam);
    } else {
      setSearchQuery('');
    }
  }, [searchParams]);

  useEffect(() => {
    if (!userId) return;
    void fetchMyQuizSets(userId);
    const handleSynced = () => {
      void fetchMyQuizSets(userId, { silent: true });
    };
    window.addEventListener('qizz:data-synced', handleSynced);
    return () => window.removeEventListener('qizz:data-synced', handleSynced);
  }, [userId, fetchMyQuizSets]);

  const filteredQuizzes = quizSets.filter((quiz) => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) {
      return !quiz.parent_quiz_id;
    }

    const titleMatch = quiz.title.toLowerCase().includes(query);
    const descMatch = quiz.description?.toLowerCase().includes(query) ?? false;
    const tagMatch = quiz.tags.some((tag) => tag.toLowerCase().includes(query));

    return titleMatch || descMatch || tagMatch;
  });

  const getChildQuizzes = (parentId: string) =>
    quizSets.filter((q) => q.parent_quiz_id === parentId);

  const handleCardClick = (id: string) => {
    navigate(`/quizzes/${id}`);
  };

  const renderQuizCard = (quiz: QuizSet) => {
    const isList = viewMode === 'list';
    const children = getChildQuizzes(quiz.id);
    const displayQuestionCount =
      children.length > 0
        ? children.reduce((sum, c) => sum + c.question_count, 0)
        : quiz.question_count;
    const displayAttemptCount =
      children.length > 0
        ? quiz.attempt_count + children.reduce((sum, c) => sum + c.attempt_count, 0)
        : quiz.attempt_count;

    const pkButton = (
      <button
        type="button"
        className={styles.pkCircleBtn}
        title="Thách đấu PK"
        aria-label={`Đấu PK bộ đề ${quiz.title}`}
        onClick={(e) => {
          e.stopPropagation();
          setPkQuiz(quiz);
        }}
      >
        <Lightning size={15} weight="regular" aria-hidden="true" />
      </button>
    );

    const metaMetrics = (
      <div className={isList ? styles.listMeta : styles.metaInfo}>
        <span className={styles.metaItem}>
          <FileText size={14} weight="regular" className={styles.metaIcon} aria-hidden="true" />
          <span>{displayQuestionCount} câu</span>
        </span>
        {children.length > 0 && (
          <span className={styles.metaItemAccent}>
            <FolderSimple size={14} weight="regular" aria-hidden="true" />
            <span>{children.length} bộ con</span>
          </span>
        )}
        <span className={styles.metaItem}>
          <Play size={14} weight="regular" className={styles.metaIcon} aria-hidden="true" />
          <span>{displayAttemptCount} lượt</span>
        </span>
        {quiz.timer_mode !== 'none' && (
          <span className={styles.metaItem}>
            <Timer size={14} weight="regular" className={styles.metaIcon} aria-hidden="true" />
            <span>{quiz.timer_seconds}s</span>
          </span>
        )}
      </div>
    );

    return (
      <motion.div
        key={quiz.id}
        variants={staggerItemVariants}
        className={`${styles.card} ${isList ? styles.listRow : ''}`}
        onClick={() => handleCardClick(quiz.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleCardClick(quiz.id);
          }
        }}
      >
        <QuizCover
          coverUrl={quiz.cover_image_url}
          title={quiz.title}
          seed={quiz.id}
          size={isList ? 'compact' : 'default'}
          className={styles.cardCover}
        />

        <div className={styles.cardBody}>
          <div className={styles.listInfo}>
            <div className={styles.cardTopMeta}>
              <div className={styles.tags}>
                {quiz.tags.length > 0 ? (
                  quiz.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className={styles.tag}>
                      {tag}
                    </span>
                  ))
                ) : (
                  <span className={styles.tag}>Bộ câu hỏi</span>
                )}
              </div>

              {!isList && pkButton}
            </div>

            <h2 className={styles.cardTitle}>{quiz.title}</h2>
            <div className={styles.cardAuthor} title="Tác giả">
              <User size={13} weight="regular" aria-hidden="true" />
              <span>{ownerName}</span>
            </div>
            <p className={styles.cardDesc}>
              {quiz.description || 'Chưa có mô tả cho bộ đề này.'}
            </p>
          </div>

          {isList ? (
            <div className={styles.listRight}>
              {metaMetrics}
              {pkButton}
            </div>
          ) : (
            metaMetrics
          )}
        </div>
      </motion.div>
    );
  };

  return (
    <ContentLayout title="Thư viện bộ đề">
      <div className={styles.container}>
        <div className={styles.actionBar}>
          <div className={styles.searchBox}>
            <MagnifyingGlass size={16} weight="regular" className={styles.searchIcon} aria-hidden="true" />
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Tìm theo tiêu đề, mô tả hoặc nhãn..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className={styles.rightActions}>
            <button
              type="button"
              className={styles.toggleBtn}
              onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
            >
              {viewMode === 'grid' ? (
                <>
                  <ListBullets size={16} weight="regular" aria-hidden="true" />
                  <span>Danh sách</span>
                </>
              ) : (
                <>
                  <SquaresFour size={16} weight="regular" aria-hidden="true" />
                  <span>Lưới</span>
                </>
              )}
            </button>
            <button
              type="button"
              className={styles.createBtn}
              onClick={() => navigate('/quizzes/create')}
            >
              <Plus size={15} weight="bold" aria-hidden="true" />
              <span>Tạo bộ đề</span>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className={styles.loadingState}>Đang tải thư viện bộ đề...</div>
        ) : filteredQuizzes.length > 0 ? (
          <motion.div
            className={viewMode === 'grid' ? styles.grid : styles.list}
            variants={staggerContainerVariants}
            initial="hidden"
            animate="visible"
          >
            {filteredQuizzes.map(renderQuizCard)}
          </motion.div>
        ) : (
          <div className={styles.emptyState}>
            <div className={styles.emptyTitle}>Chưa có bộ đề nào</div>
            <p className={styles.emptyText}>
              {searchQuery
                ? 'Không tìm thấy bộ đề phù hợp với từ khóa của bạn.'
                : 'Tạo bộ câu hỏi đầu tiên để bắt đầu luyện tập và ôn tập ngắt quãng.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                className={styles.createBtn}
                onClick={() => navigate('/quizzes/create')}
              >
                <Plus size={15} weight="bold" aria-hidden="true" />
                <span>Tạo bộ đề mới</span>
              </button>
            )}
          </div>
        )}
      </div>

      {pkQuiz && (
        <PKSetupModal
          isOpen={true}
          onClose={() => setPkQuiz(null)}
          initialQuizSet={pkQuiz}
          initialSource="local"
        />
      )}
    </ContentLayout>
  );
}
