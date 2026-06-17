# Spec 07 — Feed, Search & Social Layer

> **Target files:**  
> - `src/stores/feedStore.ts`  
> - `src/engines/searchEngine.ts`  
> - `src/engines/shareEngine.ts`  
> - `src/pages/ExplorePage.tsx`  
> - `src/components/feed/`

## Public Feed

### Data Source
All quiz sets with `visibility = 'public'`, ordered by `created_at DESC`.

### Feed Store

```typescript
interface FeedState {
  quizSets: QuizSet[];
  isLoading: boolean;
  hasMore: boolean;
  cursor: string | null;  // created_at of last item (cursor pagination)

  // Realtime
  realtimeChannel: RealtimeChannel | null;

  // Actions
  fetchFeed(reset?: boolean): Promise<void>;
  subscribeToRealtime(): void;
  unsubscribeFromRealtime(): void;
}
```

### Pagination
- Cursor-based pagination (not offset-based — better for real-time feeds)
- Page size: 20 items
- Load more on scroll (infinite scroll)

### Feed Query
```typescript
async function fetchPublicFeed(cursor: string | null, limit: number = 20) {
  let query = supabase
    .from('quiz_sets')
    .select('*, profiles!inner(display_name, avatar_url)')
    .eq('visibility', 'public')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (cursor) {
    query = query.lt('created_at', cursor);
  }
  return query;
}
```

### Realtime Subscription
Subscribe to `postgres_changes` on `quiz_sets` table where `visibility = 'public'`.
When a new public quiz is created → prepend to feed.

```typescript
const channel = supabase
  .channel('public_feed')
  .on('postgres_changes', {
    event: 'INSERT',
    schema: 'public',
    table: 'quiz_sets',
    filter: 'visibility=eq.public',
  }, (payload) => {
    addToFeedTop(payload.new as QuizSet);
  })
  .subscribe();
```

## Global Search

### Search Engine

```typescript
// src/engines/searchEngine.ts
interface SearchResult {
  quizSets: QuizSet[];
  totalCount: number;
}

async function searchQuizSets(
  query: string,
  limit?: number
): Promise<SearchResult>;
```

### Implementation
- Uses Supabase RPC `search_quiz_sets` function (defined in `docs/specs/02-database-schema.md`)
- PostgreSQL `pg_trgm` trigram matching for fuzzy search
- Searches across: title, tags, author display_name
- Results ordered by similarity score (most relevant first)

### Frontend Behavior
- **Debounce:** 300ms after last keystroke
- **Minimum query:** 2 characters
- **Loading state:** Show skeleton cards while searching
- **Empty state:** "No quizzes found" with Rive mascot

### SearchBar Component
```typescript
interface SearchBarProps {
  onSearch: (query: string) => void;
  placeholder?: string;
  isLoading?: boolean;
}
```

## Share Code System

### Generate Share Code

```typescript
// src/engines/shareEngine.ts

async function generateShareCode(quizSetId: string): Promise<string>;
// Calls Supabase RPC 'generate_share_code'
// Returns 6-char alphanumeric code
```

### Redeem Share Code

```typescript
async function redeemShareCode(code: string): Promise<QuizSet>;
// Calls Supabase RPC 'redeem_share_code'
// Returns the quiz_set_id
// Then fetches full quiz set + questions
// Clones to local DB with is_cloned=true, source_quiz_id=original
```

### Flow

**Creator side:**
1. Open quiz detail → click "Share"
2. If quiz is RESTRICTED or PRIVATE, generate a share code
3. Display code with "Copy to clipboard" button
4. Optionally set max_uses and expires_at

**Receiver side:**
1. Go to Explore page → click "Enter Code" or use dedicated input
2. Enter 6-char code
3. App validates + redeems code
4. Quiz is cloned to receiver's library
5. Show success toast: "Quiz added to your library!"

### ShareCodeInput Component
```typescript
interface ShareCodeInputProps {
  onRedeem: (quizSet: QuizSet) => void;
  onError: (error: string) => void;
}
```
- 6 individual character input boxes (like OTP input)
- Auto-focuses next box on input
- Auto-submits when all 6 characters entered
- Shows loading spinner during validation

## Explore Page Layout

```
┌────────────────────────────────────────┐
│  🔍 Search quizzes...     [Enter Code] │
├────────────────────────────────────────┤
│                                        │
│  ┌──────────┐  ┌──────────┐            │
│  │ Quiz Card│  │ Quiz Card│            │
│  │  Title   │  │  Title   │            │
│  │  Author  │  │  Author  │            │
│  │  Tags    │  │  Tags    │            │
│  │  Count   │  │  Count   │            │
│  └──────────┘  └──────────┘            │
│                                        │
│  ┌──────────┐  ┌──────────┐            │
│  │ Quiz Card│  │ Quiz Card│            │
│  └──────────┘  └──────────┘            │
│                                        │
│         [Load More...]                 │
└────────────────────────────────────────┘
```

### QuizCard Component
```typescript
interface QuizCardProps {
  quizSet: QuizSet;
  author: { display_name: string; avatar_url: string | null };
  onClick: () => void;
}
```

Display: title, description (truncated), tags (chips), question count, attempt count, author avatar + name, created_at (relative time).
