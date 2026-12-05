import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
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
} from '@phosphor-icons/react';
import { useQuizStore } from '@/stores/quizStore';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { QuizSet } from '@/types/models';
import { staggerContainerVariants, staggerItemVariants } from '@/styles/motion';
import styles from './QuizzesPage.module.css';

export function QuizzesPage() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);

  const quizSets = useQuizStore((state) => state.quizSets);
  const isLoading = useQuizStore((state) => state.isLoading);
  const fetchMyQuizSets = useQuizStore((state) => state.fetchMyQuizSets);

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [pkQuiz, setPkQuiz] = useState<QuizSet | null>(null);

  useEffect(() => {
    if (user) {
      void fetchMyQuizSets(user.id);
    }
    const handleSynced = () => {
      if (user) void fetchMyQuizSets(user.id);
    };
    window.addEventListener('qizz:data-synced', handleSynced);
    return () => window.removeEventListener('qizz:data-synced', handleSynced);
  }, [user, fetchMyQuizSets]);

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
        <div className={styles.cardHeader}>
          {quiz.cover_image_url ? (
            <img src={quiz.cover_image_url} alt={quiz.title} className={styles.cardImage} />
          ) : (
            <span className={styles.coverMonogram}>{quiz.title.charAt(0).toUpperCase()}</span>
          )}
        </div>
        <div className={styles.cardBody}>
          <div className={styles.listInfo}>
            <h2 className={styles.cardTitle}>{quiz.title}</h2>
            <p className={styles.cardDesc}>
              {quiz.description || 'Chưa có mô tả cho bộ đề này.'}
            </p>
            {quiz.tags.length > 0 && (
              <div className={styles.tags}>
                {quiz.tags.map((tag) => (
                  <span key={tag} className={styles.tag}>
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className={isList ? styles.listMeta : styles.metaInfo}>
            <div className={styles.metaBadge}>
              <FileText size={13} weight="duotone" className={styles.metaIcon} aria-hidden="true" />
              <span>{displayQuestionCount} câu</span>
            </div>
            {children.length > 0 && (
              <div className={styles.subDeckBadge}>
                <FolderSimple size={13} weight="duotone" aria-hidden="true" />
                <span>{children.length} bộ con</span>
              </div>
            )}
            <div className={styles.metaBadge}>
              <Play size={13} weight="duotone" className={styles.metaIcon} aria-hidden="true" />
              <span>{quiz.attempt_count} lượt</span>
            </div>
            {quiz.timer_mode !== 'none' && (
              <div className={styles.metaBadge}>
                <Timer size={13} weight="duotone" className={styles.metaIcon} aria-hidden="true" />
                <span>
                  {quiz.timer_seconds}s ({quiz.timer_mode === 'per_quiz' ? 'Đề' : 'Câu'})
                </span>
              </div>
            )}
            <button
              type="button"
              className={styles.pkCardBtn}
              onClick={(e) => {
                e.stopPropagation();
                setPkQuiz(quiz);
              }}
            >
              <Lightning size={12} weight="fill" aria-hidden="true" />
              <span>PK</span>
            </button>
          </div>
        </div>
      </motion.div>
    );
  };

  return (
    <ContentLayout title="Thư viện bộ đề">
      <div className={styles.container}>
        <div className={styles.actionBar}>
          <div className={styles.searchBox}>
            <MagnifyingGlass size={15} weight="bold" className={styles.searchIcon} aria-hidden="true" />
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
                  <ListBullets size={15} weight="bold" aria-hidden="true" />
                  <span>Danh sách</span>
                </>
              ) : (
                <>
                  <SquaresFour size={15} weight="bold" aria-hidden="true" />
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

      <PKSetupModal
        isOpen={pkQuiz !== null}
        onClose={() => setPkQuiz(null)}
        initialQuizSet={pkQuiz}
        initialSource="local"
      />
    </ContentLayout>
  );
}
