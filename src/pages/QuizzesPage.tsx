import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuizStore } from '@/stores/quizStore';
import { useAuthStore } from '@/stores/authStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { PKSetupModal } from '@/components/pk/PKSetupModal';
import { QuizSet } from '@/types/models';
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
      <div
        key={quiz.id}
        className={`${styles.card} ${isList ? styles.listRow : ''}`}
        onClick={() => handleCardClick(quiz.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleCardClick(quiz.id);
          }
        }}
      >
        <div className={styles.cardHeader}>
          {quiz.cover_image_url ? (
            <img src={quiz.cover_image_url} alt={quiz.title} className={styles.cardImage} />
          ) : (
            quiz.title.charAt(0).toUpperCase()
          )}
        </div>
        <div className={styles.cardBody}>
          <div className={styles.listInfo}>
            <h2 className={styles.cardTitle}>{quiz.title}</h2>
            <p className={styles.cardDesc}>
              {quiz.description || 'No description provided.'}
            </p>
            <div className={styles.tags}>
              {quiz.tags.map((tag) => (
                <span key={tag} className={styles.tag}>
                  #{tag}
                </span>
              ))}
            </div>
          </div>
          <div className={isList ? styles.listMeta : styles.metaInfo}>
            <div className={styles.metaBadge}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={styles.metaIcon}>
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
              </svg>
              <span>{displayQuestionCount} Qs</span>
            </div>
            {children.length > 0 && (
              <div className={styles.subDeckBadge}>
                📁 {children.length} bộ đề con
              </div>
            )}
            <div className={styles.metaBadge}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={styles.metaIcon}>
                <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"></path>
              </svg>
              <span>{quiz.attempt_count} Plays</span>
            </div>
            {quiz.timer_mode !== 'none' && (
              <div className={styles.metaBadge}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={styles.metaIcon}>
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
                <span>{quiz.timer_seconds}s ({quiz.timer_mode === 'per_quiz' ? 'Quiz' : 'Q'})</span>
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
              ⚔️ PK
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <ContentLayout title="My Quizzes">
      <div className={styles.container}>
        <div className={styles.actionBar}>
          <div className={styles.searchBox}>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search quizzes by title, description or tag..."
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
              {viewMode === 'grid' ? 'List View' : 'Grid View'}
            </button>
            <button
              type="button"
              className={styles.createBtn}
              onClick={() => navigate('/quizzes/create')}
            >
              Create New
            </button>
          </div>
        </div>

        {isLoading ? (
          <div>Loading quizzes...</div>
        ) : filteredQuizzes.length > 0 ? (
          <div className={viewMode === 'grid' ? styles.grid : styles.list}>
            {filteredQuizzes.map(renderQuizCard)}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <div className={styles.emptyTitle}>No Quizzes Found</div>
            <p className={styles.emptyText}>
              {searchQuery
                ? "We couldn't find any quizzes matching your search query."
                : 'Create your very first quiz and start playing immediately!'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                className={styles.createBtn}
                onClick={() => navigate('/quizzes/create')}
              >
                Create New Quiz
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
