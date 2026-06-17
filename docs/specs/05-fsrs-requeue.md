# Spec 05 — FSRS Engine & Re-queue Strategies

> **Target files:**  
> - `src/engines/fsrsEngine.ts` — FSRS algorithm wrapper  
> - `src/engines/requeueEngine.ts` — In-session re-queue  
> - `src/engines/notificationEngine.ts` — Review reminders  
> - `src/stores/srsStore.ts` — SRS state management  
> - `src/pages/SRSReviewPage.tsx` — Dedicated review mode

## FSRS Algorithm

### What is FSRS?
Free Spaced Repetition Scheduler — a machine learning-based algorithm that optimizes review intervals based on individual memory patterns. More accurate than SM-2 (SuperMemo) or Leitner boxes.

### npm Package
Use `ts-fsrs` (MIT license). Do NOT re-implement the algorithm.

### FSRS Parameters
```typescript
import { generatorParameters } from 'ts-fsrs';

const FSRS_PARAMS = generatorParameters({
  request_retention: 0.9,  // target 90% recall rate
  maximum_interval: 365,   // max 1 year between reviews
  w: [  // FSRS-5 default weights
    0.4072, 1.1829, 3.1262, 15.4722,
    7.2102, 0.5316, 1.0651, 0.0589,
    1.5330, 0.1544, 1.0071, 1.8098,
    0.0600, 0.3240, 2.1535, 0.2846,
    2.8989, 0.5463, 0.6062,
  ],
});
```

### Core Functions

```typescript
// src/engines/fsrsEngine.ts

/** Process a review event for a card */
function reviewCard(
  card: SRSCard,
  rating: SRSRating,  // Again=1, Hard=2, Good=3, Easy=4
  now?: Date
): { updatedCard: SRSCard; reviewLog: SRSReviewLog; nextReviewDate: Date };

/** Create a new SRS card for a question */
function createNewCard(
  userId: string,
  questionId: string,
  quizSetId: string
): SRSCard;

/** Get cards due for review, sorted by urgency */
function getDueCards(cards: SRSCard[], now?: Date): SRSCard[];

/** Get review forecast (how many cards due in next N days) */
function getReviewForecast(
  cards: SRSCard[],
  days: number
): { date: string; dueCount: number }[];
```

### Grading Strategy (Hybrid)

| Question Type | Grading Method |
|---|---|
| `single_choice` | Auto-graded → Binary → `GOOD` if correct, `AGAIN` if wrong |
| `multiple_choice` | Auto-graded → Binary → `GOOD` if correct, `AGAIN` if wrong |
| `fill_in_blank` | Auto-graded → Binary → `GOOD` if correct, `AGAIN` if wrong |
| `open_ended` | User self-rates → SRSRating (Again/Hard/Good/Easy) via rating buttons |

### SRS Card Lifecycle

```
NEW → (first review) → LEARNING → (graduated) → REVIEW
                                                   ↓
                                              (lapsed / AGAIN)
                                                   ↓
                                              RELEARNING → (re-graduated) → REVIEW
```

## In-Session Re-queue Strategies

Implement in `src/engines/requeueEngine.ts`:

```typescript
function getRequeuePosition(
  strategy: RequeueStrategy,
  currentIndex: number,
  queueLength: number,
  consecutiveWrongCount: number
): number;
```

### Strategy: AGGRESSIVE
- First wrong: reappear after **3-5 questions**
- Second wrong: reappear after **1-2 questions**
- Third+ wrong: reappear **immediately after next question**
- Formula: `gap = max(1, 5 - consecutiveWrongCount * 2)`

### Strategy: INTERLEAVED
- Wrong questions inserted at a **3:1 ratio** (3 new questions, then 1 wrong)
- Slot calculation: `nextSlot = currentIndex + 4 - (currentIndex % 4)`
- Distributes wrong questions evenly throughout the session

### Strategy: END_OF_SESSION
- All wrong questions appended to the **end of the queue**
- User completes all new questions first, then reviews all wrong ones
- Simplest strategy, least disruptive to flow

### User Configuration
The `requeue_strategy` is set per `QuizSet` in the quiz settings. Users can also override in global settings.

## Long-term Review Notifications

Implement in `src/engines/notificationEngine.ts`:

### Strategy
Since Tauri doesn't natively support scheduled notifications, use:
1. **On app launch:** Check for due cards → show notification if any
2. **After quiz session:** Calculate next due date → store locally
3. **Background check:** On app focus/resume, re-check due cards

```typescript
async function checkDueCardsOnLaunch(): Promise<void>;
async function scheduleReviewReminder(dueCount: number, quizSetTitle: string): Promise<void>;
```

### Notification Content
```
Title: "📚 {count} cards due for review"
Body: "\"{quizSetTitle}\" has cards ready. Review now to maximize retention!"
```

## SRS Review Mode

A special quiz session mode for reviewing due SRS cards:

1. User navigates to Dashboard → sees "X cards due" badge
2. Clicks "Review Now" → enters SRS Review mode
3. Due cards are shown one by one (no timer)
4. For MCQ: auto-grade + show FSRS feedback
5. For open-ended: show answer → user rates (Again/Hard/Good/Easy)
6. Each rating immediately updates the SRS card
7. Session ends when all due cards reviewed
8. Show summary: cards reviewed, next due date

### Difference from Normal Quiz:
- No timer
- No score percentage
- No re-queue (FSRS handles rescheduling)
- Rating buttons shown for all question types after answer reveal
- Cards pulled from multiple quiz sets (all due cards for the user)
