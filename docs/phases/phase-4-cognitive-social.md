# Phase 4 — Cognitive Engine & Social Features

> **Estimated effort:** ~25% of total  
> **Prerequisites:** Phase 3 complete  
> **Specs to read:** `05-fsrs-requeue.md`, `07-feed-search-social.md`, `11-export-import.md`

## Checklist

- [ ] **4.1** Install `ts-fsrs`, implement FSRS wrapper (`src/engines/fsrsEngine.ts`)
  - `reviewCard()`, `createNewCard()`, `getDueCards()`, `getReviewForecast()`
- [ ] **4.2** Implement re-queue engine (`src/engines/requeueEngine.ts`)
  - Aggressive, Interleaved, End-of-Session strategies
- [ ] **4.3** Wire re-queue into `quizSessionStore.ts`
  - On wrong answer → calculate re-queue position → insert into queue
  - Track `wrongCountMap` for consecutive wrong count
- [ ] **4.4** Implement SRS store + repository
  - `srsStore.ts`: `fetchDueCards()`, `reviewCard()`, `getStats()`
  - `srsRepository.ts`: CRUD for SRS cards + review logs
- [ ] **4.5** Build `SRSReviewPage.tsx`
  - Shows due cards one by one (no timer, no score)
  - Auto-grade MCQ → show correct/wrong
  - Show SRS rating buttons (Again/Hard/Good/Easy) for all types
  - Summary at end: cards reviewed, next due date
- [ ] **4.6** Build `SRSRatingButtons.tsx`
  - 4 buttons: Again (red), Hard (orange), Good (green), Easy (blue)
  - Show next review date preview for each button
- [ ] **4.7** Build `DueCardsBadge.tsx`
  - Shows count of due cards in sidebar
  - Animated entrance when count > 0
- [ ] **4.8** Implement notification engine (`src/engines/notificationEngine.ts`)
  - Check due cards on app launch
  - Show desktop notification if due cards exist
- [ ] **4.9** Build `DashboardPage.tsx`
  - Greeting with user name
  - Due cards count + "Review Now" CTA
  - Recent quiz attempts (last 5)
  - Quick stats (total quizzes, total questions, avg score)
- [ ] **4.10** Implement feed store + realtime (`src/stores/feedStore.ts`)
  - Fetch public feed with cursor pagination
  - Supabase Realtime subscription for new quizzes
- [ ] **4.11** Build `ExplorePage.tsx`
  - Feed list (infinite scroll)
  - Search bar (debounced, 300ms)
  - Share code input button/modal
  - Grid of QuizCards
- [ ] **4.12** Implement search engine (`src/engines/searchEngine.ts`)
  - Calls Supabase RPC `search_quiz_sets`
  - Debounce wrapper
- [ ] **4.13** Implement share engine (`src/engines/shareEngine.ts`)
  - `generateShareCode()` → calls Supabase RPC
  - `redeemShareCode()` → validates, clones quiz set
- [ ] **4.14** Build share components
  - `ShareCodeInput.tsx` — 6-digit OTP-style input
  - Share modal on QuizDetailPage
- [ ] **4.15** Implement export/import engine (`src/engines/exportEngine.ts`)
  - JSON and CSV export
  - JSON and CSV import with Zod validation

## Gate Criteria

✅ FSRS scheduling produces reasonable review intervals  
✅ Re-queue strategies work correctly during quiz sessions  
✅ SRS review mode shows due cards and updates schedule  
✅ Desktop notifications fire for due cards  
✅ Public feed shows real-time new quizzes  
✅ Search returns relevant results as-you-type  
✅ Share code generation and redemption work end-to-end  
✅ Export JSON → Import JSON round-trip preserves all data
