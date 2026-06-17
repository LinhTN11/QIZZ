# Phase 3 — Quiz Engine Core

> **Estimated effort:** ~25% of total  
> **Prerequisites:** Phase 2 complete  
> **Specs to read:** `04-quiz-engine.md`, `01-data-models.md`

## Checklist

- [ ] **3.1** Implement quiz CRUD in `quizStore.ts`
  - `createQuizSet()`, `updateQuizSet()`, `deleteQuizSet()`
  - `fetchMyQuizSets()`, `fetchQuizSetById()`
- [ ] **3.2** Build `QuizCreatePage.tsx`
  - Title, description, tags input
  - Timer mode selector (none/per_quiz/per_question)
  - Timer seconds input (conditionally shown)
  - Timer expiry action selector
  - Visibility selector (public/private/restricted)
  - Requeue strategy selector
- [ ] **3.3** Build `QuestionEditor.tsx`
  - Support all 4 question types
  - Add/remove answer options dynamically
  - Set correct answer(s)
  - Add explanation (optional)
  - Drag-to-reorder questions
- [ ] **3.4** Implement scoring engine (`src/engines/scoringEngine.ts`)
  - Score all 4 question types per spec
- [ ] **3.5** Implement timer engine (`src/engines/timerEngine.ts`)
  - Per-quiz and per-question modes
  - All 3 expiry actions
  - Grace period logic
- [ ] **3.6** Implement `quizSessionStore.ts` (full state machine)
  - All states: idle → countdown → active → paused → timer_expired → results
  - Question queue management
  - Wrong queue tracking
- [ ] **3.7** Build `QuizSessionPage.tsx` (fullscreen)
  - Fullscreen layout (hide sidebar)
  - Question display area
  - Answer input area (dynamic per question type)
  - Timer display (top right)
  - Progress bar (top)
  - Pause button (no-timer mode only)
- [ ] **3.8** Build quiz components
  - `QuestionDisplay.tsx` — render question text + image
  - `AnswerOption.tsx` — single selectable answer option
  - `FillInBlank.tsx` — text input with validation
  - `OpenEndedInput.tsx` — textarea for open answers
  - `TimerDisplay.tsx` — circular SVG countdown
  - `ProgressBar.tsx` — quiz progress indicator
- [ ] **3.9** Build `ResultsPage.tsx`
  - Score display (large, centered)
  - Correct/wrong breakdown
  - Time spent
  - Question-by-question review (expandable)
  - "Retry" and "Back to quizzes" buttons
- [ ] **3.10** Build `QuizDetailPage.tsx`
  - Quiz info (title, description, tags, settings)
  - Question list preview
  - "Start Quiz" button
  - "Edit" and "Delete" buttons (owner only)
- [ ] **3.11** Build `MyQuizzesPage.tsx`
  - List/Grid view toggle
  - `QuizCard.tsx` for each quiz
  - "Create New" button
  - Empty state (no quizzes yet)

## Gate Criteria

✅ Create quiz with all 4 question types  
✅ Take quiz with timer (all 3 expiry actions work)  
✅ Scoring is accurate for all question types  
✅ Results page shows correct data  
✅ Quiz data persists in local DB and syncs to cloud
