# Spec 04 — Quiz Engine

> **Target files:**  
> - `src/stores/quizStore.ts` — Quiz CRUD  
> - `src/stores/quizSessionStore.ts` — Active session state machine  
> - `src/engines/scoringEngine.ts` — Scoring logic  
> - `src/engines/timerEngine.ts` — Timer management  
> - `src/pages/QuizSessionPage.tsx` — Fullscreen quiz UI  
> - `src/pages/ResultsPage.tsx` — Results display

## Quiz Session State Machine

```
States:
  IDLE → COUNTDOWN → ACTIVE → PAUSED → TIMER_EXPIRED → RESULTS

Transitions:
  IDLE → COUNTDOWN        : User clicks "Start" (timer enabled)
  IDLE → ACTIVE           : User clicks "Start" (no timer)
  COUNTDOWN → ACTIVE      : 3-2-1 animation completes
  ACTIVE ↔ PAUSED         : User toggles pause (only if no timer)
  ACTIVE → TIMER_EXPIRED  : Timer reaches 0
  ACTIVE → RESULTS        : All questions answered + re-queue empty
  TIMER_EXPIRED → RESULTS : Based on TimerExpiryAction
```

### Sub-states within ACTIVE:
```
  ANSWERING → CHECKING → FEEDBACK → REQUEUE_CHECK → ANSWERING (loop)
  REQUEUE_CHECK → RESULTS (when queue empty)
```

## Quiz Session Store

```typescript
interface QuizSessionState {
  // Identity
  sessionId: string | null;
  quizSet: QuizSet | null;
  questions: Question[];

  // Question Queue
  currentIndex: number;
  questionQueue: string[];           // ordered IDs (includes re-queued)
  answeredMap: Map<string, AttemptAnswer>;
  wrongQueue: string[];              // IDs needing re-queue
  wrongCountMap: Map<string, number>; // questionId → consecutive wrong count

  // Timer
  timerMode: TimerMode;
  totalTimeRemaining: number | null;
  questionTimeRemaining: number | null;
  isTimerPaused: boolean;

  // Live Scoring
  correctCount: number;
  totalAnswered: number;

  // State Machine
  sessionState: 'idle' | 'countdown' | 'active' | 'paused' | 'timer_expired' | 'results';
  feedbackState: 'none' | 'correct' | 'wrong';  // for animation triggers

  // Actions
  startSession(quizSet: QuizSet, questions: Question[]): void;
  submitAnswer(questionId: string, answer: Partial<AttemptAnswer>): void;
  nextQuestion(): void;
  pauseSession(): void;
  resumeSession(): void;
  endSession(): QuizAttempt;
  tickTimer(): void;
}
```

## Scoring Logic

Implement in `src/engines/scoringEngine.ts`:

```typescript
interface ScoringResult {
  isCorrect: boolean;
  correctOptionIds?: string[];  // for showing correct answers
}

function scoreAnswer(
  question: Question,
  answerOptions: AnswerOption[],
  fillInBlank: FillInBlankAnswer | null,
  userAnswer: Partial<AttemptAnswer>
): ScoringResult;
```

| Question Type | Scoring Rule |
|---|---|
| `single_choice` | Correct if `selected_option_ids[0]` matches the one `is_correct` option |
| `multiple_choice` | Correct ONLY if ALL `is_correct` options selected AND no incorrect options selected |
| `fill_in_blank` | Correct if `text_answer` matches any value in `acceptable_answers[]` (case-insensitive by default, configurable via `is_case_sensitive`) |
| `open_ended` | Not auto-scored. User self-rates via SRS rating (Again/Hard/Good/Easy). Always returns `isCorrect: true` for quiz scoring purposes. |

## Timer Logic

Implement in `src/engines/timerEngine.ts`:

```typescript
interface TimerConfig {
  mode: TimerMode;
  totalSeconds: number | null;
  expiryAction: TimerExpiryAction;
  graceSeconds?: number; // default 15s for grace_period mode
}

function createTimer(config: TimerConfig): TimerState;
function tickTimer(state: TimerState): TimerState;
function handleTimerExpiry(state: QuizSessionState): QuizSessionState;
```

### Timer Expiry Behaviors:

| `TimerExpiryAction` | Behavior |
|---|---|
| `auto_submit` | Auto-submit current answer + mark all unanswered as wrong → go to RESULTS |
| `allow_retry` | Show results + offer "Retry" button to retake the entire quiz |
| `grace_period` | Add 15s grace period for current question only, then auto-submit |

### Per-Question Timer:
- Resets on each new question
- When expired: auto-submit current question as wrong, move to next question
- Does NOT end the entire quiz

### Per-Quiz Timer:
- Counts down for entire session
- When expired: triggers `TimerExpiryAction`

## Timer Display Component

Circular SVG-based countdown:
- Full circle at start, depletes clockwise
- Color transitions: green (>50%) → yellow (20-50%) → red (<20%)
- Pulse animation when <10 seconds remaining
- Uses `stroke-dashoffset` for smooth animation

## Quiz Flow Walkthrough

```
1. User selects quiz → QuizDetailPage
2. User clicks "Start" → QuizSessionPage
3. If timer enabled: show 3-2-1 countdown animation
4. Display first question from questionQueue
5. User selects answer → submitAnswer()
   a. Score the answer via scoringEngine
   b. Show feedback animation (correct/wrong) for 1.5s
   c. If wrong: add to wrongQueue, calculate re-queue position via requeueEngine
   d. Move to next question in queue
6. Repeat until questionQueue is exhausted
7. If timer expires mid-quiz: handle via TimerExpiryAction
8. Show ResultsPage with animated score
9. Update SRS cards for all answered questions (background)
10. Save QuizAttempt + AttemptAnswers to local DB + sync queue
```
