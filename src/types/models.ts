import { z } from 'zod';

export enum QuestionType {
  SINGLE_CHOICE = 'single_choice',
  MULTIPLE_CHOICE = 'multiple_choice',
  FILL_IN_BLANK = 'fill_in_blank',
  OPEN_ENDED = 'open_ended',
}

export enum QuizVisibility {
  PUBLIC = 'public',
  PRIVATE = 'private',
  RESTRICTED = 'restricted',
}

export enum TimerMode {
  NONE = 'none',
  PER_QUIZ = 'per_quiz',
  PER_QUESTION = 'per_question',
}

export enum TimerExpiryAction {
  AUTO_SUBMIT = 'auto_submit',
  ALLOW_RETRY = 'allow_retry',
  GRACE_PERIOD = 'grace_period',
}

export enum RequeueStrategy {
  AGGRESSIVE = 'aggressive',
  INTERLEAVED = 'interleaved',
  END_OF_SESSION = 'end_of_session',
  NONE = 'none',
}

export enum SRSRating {
  AGAIN = 1,
  HARD = 2,
  GOOD = 3,
  EASY = 4,
}

export enum SyncStatus {
  SYNCED = 'synced',
  PENDING = 'pending',
  CONFLICT = 'conflict',
  LOCAL_ONLY = 'local_only',
}

export enum FSRSCardState {
  NEW = 0,
  LEARNING = 1,
  REVIEW = 2,
  RELEARNING = 3,
}

export interface User {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
  pk_wins?: number;
  pk_losses?: number;
  pk_draws?: number;
}

export interface QuizSet {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  visibility: QuizVisibility;
  timer_mode: TimerMode;
  timer_seconds: number | null;
  timer_expiry_action: TimerExpiryAction;
  requeue_strategy: RequeueStrategy;
  tags: string[];
  question_count: number;
  attempt_count: number;
  cover_image_url: string | null;
  is_cloned: boolean;
  source_quiz_id: string | null;
  parent_quiz_id?: string | null;
  sync_status: SyncStatus;
  local_updated_at: string;
  created_at: string;
  updated_at: string;
}

export interface Question {
  id: string;
  quiz_set_id: string;
  type: QuestionType;
  order_index: number;
  question_text: string;
  explanation: string | null;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface AnswerOption {
  id: string;
  question_id: string;
  option_text: string;
  is_correct: boolean;
  order_index: number;
}

export interface FillInBlankAnswer {
  id: string;
  question_id: string;
  acceptable_answers: string[];
  is_case_sensitive: boolean;
}

export interface ShareCode {
  id: string;
  quiz_set_id: string;
  code: string;
  is_active: boolean;
  max_uses: number | null;
  use_count: number;
  expires_at: string | null;
  created_at: string;
}

export interface QuizAttempt {
  id: string;
  user_id: string;
  quiz_set_id: string;
  started_at: string;
  completed_at: string | null;
  score: number;
  correct_count: number;
  total_count: number;
  time_spent_seconds: number;
  requeue_strategy_used: RequeueStrategy;
}

export interface AttemptAnswer {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option_ids: string[];
  text_answer: string | null;
  is_correct: boolean;
  time_spent_seconds: number;
  answered_at: string;
}

export interface SRSCard {
  id: string;
  user_id: string;
  question_id: string;
  quiz_set_id: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  state: FSRSCardState;
  last_review_at: string | null;
  next_review_at: string;
  created_at: string;
  updated_at: string;
}

export interface SRSReviewLog {
  id: string;
  card_id: string;
  rating: SRSRating;
  state_before: FSRSCardState;
  state_after: FSRSCardState;
  stability_before: number;
  stability_after: number;
  difficulty_before: number;
  difficulty_after: number;
  elapsed_days: number;
  scheduled_days: number;
  reviewed_at: string;
}

export interface SyncQueueItem {
  id: string;
  table_name: string;
  record_id: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  payload: Record<string, unknown>;
  created_at: string;
  retry_count: number;
  last_error: string | null;
}

export const QuizSetCreateSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  visibility: z.nativeEnum(QuizVisibility),
  timer_mode: z.nativeEnum(TimerMode),
  timer_seconds: z.number().positive().nullable().optional(),
  timer_expiry_action: z.nativeEnum(TimerExpiryAction),
  requeue_strategy: z.nativeEnum(RequeueStrategy),
  tags: z.array(z.string().max(50)).max(10),
});

export const QuestionCreateSchema = z.object({
  type: z.nativeEnum(QuestionType),
  question_text: z.string().min(1),
  explanation: z.string().nullable().optional(),
  order_index: z.number().int().min(0),
});

export const ShareCodeRedeemSchema = z.object({
  code: z.string().regex(/^[A-Z0-9]{6}$/, 'Code must be 6 alphanumeric characters'),
});
