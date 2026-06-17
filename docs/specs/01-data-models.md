# Spec 01 — Data Models

> **Target file:** `src/types/models.ts`  
> **This is the SINGLE SOURCE OF TRUTH for all data structures in QIZZ.**

## Overview

All database tables, API responses, and local storage schemas MUST conform to these TypeScript types. Define them in `src/types/models.ts`.

## Enums

```typescript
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
```

## Core Models

### User
```typescript
/** User profile (synced from Supabase Auth) */
export interface User {
  id: string;                    // UUID, matches Supabase auth.users.id
  email: string;
  display_name: string;
  avatar_url: string | null;
  created_at: string;            // ISO 8601
  updated_at: string;            // ISO 8601
}
```

### QuizSet
```typescript
/** A collection of questions */
export interface QuizSet {
  id: string;                    // UUID
  user_id: string;               // FK → User.id
  title: string;                 // max 200 chars
  description: string | null;    // max 2000 chars
  visibility: QuizVisibility;
  timer_mode: TimerMode;
  timer_seconds: number | null;  // null if timer_mode === 'none'
  timer_expiry_action: TimerExpiryAction;
  requeue_strategy: RequeueStrategy;
  tags: string[];                // denormalized for search performance
  question_count: number;        // denormalized counter
  attempt_count: number;         // denormalized counter
  cover_image_url: string | null;
  is_cloned: boolean;
  source_quiz_id: string | null; // FK → QuizSet.id (if cloned)
  sync_status: SyncStatus;
  local_updated_at: string;      // ISO 8601 — local modification timestamp
  created_at: string;
  updated_at: string;            // server timestamp
}
```

### Question
```typescript
/** Individual question within a quiz set */
export interface Question {
  id: string;                    // UUID
  quiz_set_id: string;           // FK → QuizSet.id
  type: QuestionType;
  order_index: number;           // 0-based position in quiz
  question_text: string;         // supports markdown
  explanation: string | null;    // shown after answering (markdown)
  image_url: string | null;      // optional question image
  created_at: string;
  updated_at: string;
}
```

### AnswerOption
```typescript
/** Answer option for choice-based questions */
export interface AnswerOption {
  id: string;                    // UUID
  question_id: string;           // FK → Question.id
  option_text: string;
  is_correct: boolean;
  order_index: number;           // display order
}
```

### FillInBlankAnswer
```typescript
export interface FillInBlankAnswer {
  id: string;
  question_id: string;
  acceptable_answers: string[];  // array of valid answers (case-insensitive match)
  is_case_sensitive: boolean;
}
```

### ShareCode
```typescript
export interface ShareCode {
  id: string;
  quiz_set_id: string;           // FK → QuizSet.id
  code: string;                  // 6-8 char alphanumeric, unique
  is_active: boolean;
  max_uses: number | null;       // null = unlimited
  use_count: number;
  expires_at: string | null;     // null = never expires
  created_at: string;
}
```

### QuizAttempt
```typescript
export interface QuizAttempt {
  id: string;                    // UUID
  user_id: string;               // FK → User.id
  quiz_set_id: string;           // FK → QuizSet.id
  started_at: string;
  completed_at: string | null;   // null if abandoned
  score: number;                 // 0-100 percentage
  correct_count: number;
  total_count: number;
  time_spent_seconds: number;
  requeue_strategy_used: RequeueStrategy;
}
```

### AttemptAnswer
```typescript
export interface AttemptAnswer {
  id: string;
  attempt_id: string;            // FK → QuizAttempt.id
  question_id: string;           // FK → Question.id
  selected_option_ids: string[]; // for choice questions
  text_answer: string | null;    // for fill-in / open-ended
  is_correct: boolean;
  time_spent_seconds: number;
  answered_at: string;
}
```

## FSRS Models

### SRSCard
```typescript
/**
 * SRS card state, conforming to FSRS algorithm parameters.
 * One card per (user, question) pair.
 */
export interface SRSCard {
  id: string;                    // UUID
  user_id: string;               // FK → User.id
  question_id: string;           // FK → Question.id
  quiz_set_id: string;           // FK → QuizSet.id (denormalized)
  stability: number;             // S: memory stability (days)
  difficulty: number;            // D: inherent difficulty [1-10]
  elapsed_days: number;          // days since last review
  scheduled_days: number;        // days until next review
  reps: number;                  // total review count
  lapses: number;                // total "Again" count
  state: FSRSCardState;          // New, Learning, Review, Relearning
  last_review_at: string | null; // ISO 8601
  next_review_at: string;        // ISO 8601
  created_at: string;
  updated_at: string;
}
```

### SRSReviewLog
```typescript
export interface SRSReviewLog {
  id: string;
  card_id: string;               // FK → SRSCard.id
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
```

## Sync Queue (Local-only)

### SyncQueueItem
```typescript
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
```

## Entity Relationships

```
User 1──* QuizSet 1──* Question 1──* AnswerOption
                  1──* ShareCode      1──1 FillInBlankAnswer
                  1──* QuizAttempt    1──* SRSCard
                       1──* AttemptAnswer
User 1──* SRSCard
User 1──* QuizAttempt
```

## Validation Schemas (Zod)

Define Zod schemas alongside interfaces for runtime validation:

```typescript
import { z } from 'zod';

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
```
