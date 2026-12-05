import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuizStore } from '@/stores/quizStore';
import { ContentLayout } from '@/components/layout/ContentLayout';
import { QuestionEditor, EditableQuestion } from '@/components/quiz/QuestionEditor';
import { Select } from '@/components/ui/Select';
import { NumberInput } from '@/components/ui/NumberInput';
import {
  QuizVisibility,
  TimerMode,
  TimerExpiryAction,
  RequeueStrategy,
  QuizSet,
  QuestionType,
} from '@/types/models';
import styles from './QuizCreatePage.module.css';

const visibilityOptions = [
  { value: QuizVisibility.PRIVATE, label: 'Private (Only Me)' },
  { value: QuizVisibility.PUBLIC, label: 'Public (Everyone)' },
  { value: QuizVisibility.RESTRICTED, label: 'Restricted (Shared Code Only)' },
];

const timerModeOptions = [
  { value: TimerMode.NONE, label: 'No Timer' },
  { value: TimerMode.PER_QUIZ, label: 'Timer for Entire Quiz' },
  { value: TimerMode.PER_QUESTION, label: 'Timer per Question' },
];

const timerExpiryActionOptions = [
  { value: TimerExpiryAction.AUTO_SUBMIT, label: 'Auto-Submit' },
  { value: TimerExpiryAction.ALLOW_RETRY, label: 'Allow Retry' },
  { value: TimerExpiryAction.GRACE_PERIOD, label: 'Grace Period (15s)' },
];

const requeueStrategyOptions = [
  { value: RequeueStrategy.NONE, label: 'None (Do not repeat)' },
  { value: RequeueStrategy.AGGRESSIVE, label: 'Aggressive (Repeat quickly)' },
  { value: RequeueStrategy.INTERLEAVED, label: 'Interleaved (Mixed in)' },
  { value: RequeueStrategy.END_OF_SESSION, label: 'End of Session (Repeat at last)' },
];

export function QuizCreatePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const parentIdParam = searchParams.get('parentId');
  const navigate = useNavigate();
  
  const selectedQuizSet = useQuizStore((state) => state.selectedQuizSet);
  const questions = useQuizStore((state) => state.questions);
  const answerOptions = useQuizStore((state) => state.answerOptions);
  const fillInBlankAnswers = useQuizStore((state) => state.fillInBlankAnswers);
  const fetchQuizSetById = useQuizStore((state) => state.fetchQuizSetById);
  const createQuizSet = useQuizStore((state) => state.createQuizSet);
  const updateQuizSet = useQuizStore((state) => state.updateQuizSet);
  const isLoading = useQuizStore((state) => state.isLoading);

  // Form states
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [visibility, setVisibility] = useState<QuizVisibility>(QuizVisibility.PRIVATE);
  const [timerMode, setTimerMode] = useState<TimerMode>(TimerMode.NONE);
  const [timerSeconds, setTimerSeconds] = useState<number>(30);
  const [timerExpiryAction, setTimerExpiryAction] = useState<TimerExpiryAction>(TimerExpiryAction.AUTO_SUBMIT);
  const [requeueStrategy, setRequeueStrategy] = useState<RequeueStrategy>(RequeueStrategy.AGGRESSIVE);
  const [coverImageUrl, setCoverImageUrl] = useState('');

  // Question list editor state
  const [editorQuestions, setEditorQuestions] = useState<EditableQuestion[]>([
    {
      type: QuestionType.SINGLE_CHOICE,
      order_index: 0,
      question_text: '',
      explanation: '',
      image_url: null,
      options: [
        { option_text: 'Option 1', is_correct: true, order_index: 0 },
        { option_text: 'Option 2', is_correct: false, order_index: 1 },
      ],
    },
  ]);

  const isEditMode = !!id;

  // Load existing data if edit mode
  useEffect(() => {
    if (isEditMode && id) {
      void fetchQuizSetById(id).then((data) => {
        if (data) {
          const { quizSet, questions, answerOptions, fillInBlankAnswers } = data;
          setTitle(quizSet.title);
          setDescription(quizSet.description || '');
          setTagsInput(quizSet.tags.join(', '));
          setVisibility(quizSet.visibility);
          setTimerMode(quizSet.timer_mode);
          setTimerSeconds(quizSet.timer_seconds ?? 30);
          setTimerExpiryAction(quizSet.timer_expiry_action);
          setRequeueStrategy(quizSet.requeue_strategy);
          setCoverImageUrl(quizSet.cover_image_url || '');

          // Map questions back to editable questions format
          const mapped: EditableQuestion[] = questions.map((q) => {
            const options = answerOptions.filter((o) => o.question_id === q.id);
            const fib = fillInBlankAnswers.find((f) => f.question_id === q.id) || undefined;
            return {
              id: q.id,
              type: q.type,
              order_index: q.order_index,
              question_text: q.question_text,
              explanation: q.explanation,
              image_url: q.image_url,
              options: options.length > 0 ? options.map(o => ({
                id: o.id,
                option_text: o.option_text,
                is_correct: o.is_correct,
                order_index: o.order_index
              })) : undefined,
              fillInBlank: fib ? {
                id: fib.id,
                acceptable_answers: fib.acceptable_answers,
                is_case_sensitive: fib.is_case_sensitive
              } : undefined,
            };
          });
          setEditorQuestions(mapped);
        }
      });
    }
  }, [id, isEditMode, fetchQuizSetById]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title.trim()) {
      alert('Please enter a quiz title');
      return;
    }

    if (editorQuestions.length === 0) {
      alert('Please add at least one question');
      return;
    }

    // Validate that questions are complete
    for (let i = 0; i < editorQuestions.length; i++) {
      const q = editorQuestions[i];
      if (!q.question_text.trim()) {
        alert(`Question ${i + 1} has no text`);
        return;
      }

      if (q.type === QuestionType.SINGLE_CHOICE || q.type === QuestionType.MULTIPLE_CHOICE) {
        if (!q.options || q.options.length < 2) {
          alert(`Question ${i + 1} must have at least 2 options`);
          return;
        }
        if (q.options.some((opt) => !opt.option_text.trim())) {
          alert(`Question ${i + 1} has an option with empty text`);
          return;
        }
        if (!q.options.some((opt) => opt.is_correct)) {
          alert(`Question ${i + 1} has no correct answer selected`);
          return;
        }
      } else if (q.type === QuestionType.FILL_IN_BLANK) {
        if (!q.fillInBlank || q.fillInBlank.acceptable_answers.some((ans) => !ans.trim())) {
          alert(`Question ${i + 1} has an empty acceptable answer`);
          return;
        }
      }
    }

    const tags = tagsInput
      .split(',')
      .map((tag) => tag.trim().toLowerCase())
      .filter((tag) => tag.length > 0);

    const quizPayload = {
      title: title.trim(),
      description: description.trim() || null,
      visibility,
      timer_mode: timerMode,
      timer_seconds: timerMode === TimerMode.NONE ? null : timerSeconds,
      timer_expiry_action: timerExpiryAction,
      requeue_strategy: requeueStrategy,
      tags,
      cover_image_url: coverImageUrl.trim() || null,
      is_cloned: false,
      source_quiz_id: null,
      parent_quiz_id: isEditMode ? (selectedQuizSet?.parent_quiz_id ?? null) : (parentIdParam || null),
    };

    try {
      if (isEditMode && selectedQuizSet) {
        const fullQuizSet: QuizSet = {
          ...selectedQuizSet,
          ...quizPayload,
        };

        // Convert options and fillInBlanks to full types (we map undefined to empty array/null inside updateQuizSet or handle it there)
        await updateQuizSet(fullQuizSet, editorQuestions as any);
        navigate(`/quizzes/${selectedQuizSet.id}`);
      } else {
        const newQuizSetId = await createQuizSet(quizPayload, editorQuestions as any);
        navigate(`/quizzes/${newQuizSetId}`);
      }
    } catch (err) {
      console.error('Failed to save quiz set:', err);
      alert(`Failed to save quiz set: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleCancel = () => {
    if (isEditMode && selectedQuizSet) {
      navigate(`/quizzes/${selectedQuizSet.id}`);
    } else {
      navigate('/quizzes');
    }
  };

  return (
    <ContentLayout
      showBackButton
      title={isEditMode ? `Edit Quiz — ${title}` : 'Create New Quiz'}
    >
      <form onSubmit={handleSave} className={styles.container}>
        {/* Sidebar Info Card */}
        <div className={styles.sidebarCard}>
          <h2 className={styles.editorTitle}>Quiz Settings</h2>

          {/* Title */}
          <div className={styles.formGroup}>
            <label className={styles.label}>Quiz Title</label>
            <input
              type="text"
              className={styles.input}
              placeholder="e.g. JavaScript Core Concepts"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          {/* Description */}
          <div className={styles.formGroup}>
            <label className={styles.label}>Description</label>
            <textarea
              className={styles.textarea}
              placeholder="Brief overview of the quiz..."
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          {/* Cover Image */}
          <div className={styles.formGroup}>
            <label className={styles.label}>Cover Image URL</label>
            <input
              type="text"
              className={styles.input}
              placeholder="https://example.com/cover.jpg"
              value={coverImageUrl}
              onChange={(e) => setCoverImageUrl(e.target.value)}
            />
          </div>

          {/* Tags */}
          <div className={styles.formGroup}>
            <label className={styles.label}>Tags (comma-separated)</label>
            <input
              type="text"
              className={styles.input}
              placeholder="e.g. coding, javascript, loops"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
            />
          </div>

          {/* Visibility */}
          <div className={styles.formGroup}>
            <label className={styles.label}>Visibility</label>
            <Select
              value={visibility}
              onChange={(val) => setVisibility(val as QuizVisibility)}
              options={visibilityOptions}
            />
          </div>

          {/* Timer Settings */}
          <div className={styles.formGroup}>
            <label className={styles.label}>Timer Mode</label>
            <Select
              value={timerMode}
              onChange={(val) => setTimerMode(val as TimerMode)}
              options={timerModeOptions}
            />
          </div>

          {timerMode !== TimerMode.NONE && (
            <>
              <div className={styles.formGroup}>
                <label className={styles.label}>Time Limit (seconds)</label>
                <NumberInput
                  min={5}
                  value={timerSeconds}
                  onChange={setTimerSeconds}
                />
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Timer Expiry Action</label>
                <Select
                  value={timerExpiryAction}
                  onChange={(val) => setTimerExpiryAction(val as TimerExpiryAction)}
                  options={timerExpiryActionOptions}
                />
              </div>
            </>
          )}

          {/* Requeue Strategy */}
          <div className={styles.formGroup}>
            <label className={styles.label}>Wrong Answer Requeue</label>
            <Select
              value={requeueStrategy}
              onChange={(val) => setRequeueStrategy(val as RequeueStrategy)}
              options={requeueStrategyOptions}
            />
          </div>

          <div className={styles.actions}>
            <button type="submit" className={styles.saveBtn} disabled={isLoading}>
              {isLoading ? 'Saving...' : 'Save Quiz'}
            </button>
            <button type="button" className={styles.cancelBtn} onClick={handleCancel}>
              Cancel
            </button>
          </div>
        </div>

        {/* Right Column — Questions Editor */}
        <div className={styles.editorCard}>
          <h2 className={styles.editorTitle}>Questions Editor</h2>
          <QuestionEditor questions={editorQuestions} onChange={setEditorQuestions} />
        </div>
      </form>
    </ContentLayout>
  );
}
