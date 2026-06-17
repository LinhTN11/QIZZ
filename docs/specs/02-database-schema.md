# Spec 02 — Database Schema

> **Target files:**  
> - Cloud: `supabase/migrations/001_initial_schema.sql`  
> - Cloud: `supabase/migrations/002_rls_policies.sql`  
> - Local: `src-tauri/src/migrations/001_local_schema.sql`

## Overview

QIZZ uses a dual-database architecture:
- **Supabase PostgreSQL** — Cloud storage, auth, realtime, social features
- **SQLite** (via `tauri-plugin-sql`) — Local offline storage, sync queue

Both databases mirror the same data models from `docs/specs/01-data-models.md`.

## Supabase PostgreSQL Schema

### Required Extensions
```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- for fuzzy text search
```

### Table: profiles
```sql
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Table: quiz_sets
```sql
CREATE TABLE public.quiz_sets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(title) <= 200),
  description TEXT CHECK (char_length(description) <= 2000),
  visibility TEXT NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('public', 'private', 'restricted')),
  timer_mode TEXT NOT NULL DEFAULT 'none'
    CHECK (timer_mode IN ('none', 'per_quiz', 'per_question')),
  timer_seconds INTEGER,
  timer_expiry_action TEXT NOT NULL DEFAULT 'auto_submit'
    CHECK (timer_expiry_action IN ('auto_submit', 'allow_retry', 'grace_period')),
  requeue_strategy TEXT NOT NULL DEFAULT 'aggressive'
    CHECK (requeue_strategy IN ('aggressive', 'interleaved', 'end_of_session')),
  tags TEXT[] NOT NULL DEFAULT '{}',
  question_count INTEGER NOT NULL DEFAULT 0,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  cover_image_url TEXT,
  is_cloned BOOLEAN NOT NULL DEFAULT FALSE,
  source_quiz_id UUID REFERENCES public.quiz_sets(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Search performance indexes
CREATE INDEX idx_quiz_sets_user_id ON public.quiz_sets(user_id);
CREATE INDEX idx_quiz_sets_visibility ON public.quiz_sets(visibility);
CREATE INDEX idx_quiz_sets_tags ON public.quiz_sets USING GIN(tags);
CREATE INDEX idx_quiz_sets_title_trgm ON public.quiz_sets USING GIN(title gin_trgm_ops);
CREATE INDEX idx_quiz_sets_created_at ON public.quiz_sets(created_at DESC);
```

### Table: questions
```sql
CREATE TABLE public.questions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  quiz_set_id UUID NOT NULL REFERENCES public.quiz_sets(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('single_choice', 'multiple_choice', 'fill_in_blank', 'open_ended')),
  order_index INTEGER NOT NULL DEFAULT 0,
  question_text TEXT NOT NULL,
  explanation TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_questions_quiz_set ON public.questions(quiz_set_id, order_index);
```

### Table: answer_options
```sql
CREATE TABLE public.answer_options (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_answer_options_question ON public.answer_options(question_id, order_index);
```

### Table: fill_in_blank_answers
```sql
CREATE TABLE public.fill_in_blank_answers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  acceptable_answers TEXT[] NOT NULL DEFAULT '{}',
  is_case_sensitive BOOLEAN NOT NULL DEFAULT FALSE
);
```

### Table: share_codes
```sql
CREATE TABLE public.share_codes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  quiz_set_id UUID NOT NULL REFERENCES public.quiz_sets(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  max_uses INTEGER,
  use_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_share_codes_code ON public.share_codes(code);
```

### Table: quiz_attempts
```sql
CREATE TABLE public.quiz_attempts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  quiz_set_id UUID NOT NULL REFERENCES public.quiz_sets(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  score NUMERIC(5,2) NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  total_count INTEGER NOT NULL DEFAULT 0,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  requeue_strategy_used TEXT NOT NULL DEFAULT 'aggressive'
);

CREATE INDEX idx_quiz_attempts_user ON public.quiz_attempts(user_id, started_at DESC);
CREATE INDEX idx_quiz_attempts_quiz ON public.quiz_attempts(quiz_set_id);
```

### Table: attempt_answers
```sql
CREATE TABLE public.attempt_answers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  attempt_id UUID NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_ids UUID[] NOT NULL DEFAULT '{}',
  text_answer TEXT,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_attempt_answers_attempt ON public.attempt_answers(attempt_id);
```

### Table: srs_cards
```sql
CREATE TABLE public.srs_cards (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  quiz_set_id UUID NOT NULL REFERENCES public.quiz_sets(id) ON DELETE CASCADE,
  stability DOUBLE PRECISION NOT NULL DEFAULT 0,
  difficulty DOUBLE PRECISION NOT NULL DEFAULT 5,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  state INTEGER NOT NULL DEFAULT 0,
  last_review_at TIMESTAMPTZ,
  next_review_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, question_id)
);

CREATE INDEX idx_srs_cards_user_next ON public.srs_cards(user_id, next_review_at);
CREATE INDEX idx_srs_cards_quiz ON public.srs_cards(quiz_set_id);
```

### Table: srs_review_logs
```sql
CREATE TABLE public.srs_review_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  card_id UUID NOT NULL REFERENCES public.srs_cards(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
  state_before INTEGER NOT NULL,
  state_after INTEGER NOT NULL,
  stability_before DOUBLE PRECISION NOT NULL,
  stability_after DOUBLE PRECISION NOT NULL,
  difficulty_before DOUBLE PRECISION NOT NULL,
  difficulty_after DOUBLE PRECISION NOT NULL,
  elapsed_days INTEGER NOT NULL,
  scheduled_days INTEGER NOT NULL,
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_srs_review_logs_card ON public.srs_review_logs(card_id, reviewed_at DESC);
```

## Row-Level Security (RLS) Policies

> Enable RLS on ALL tables. These policies enforce data access at the database level.

### Profiles
```sql
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Users can read all profiles (for feed display names)
CREATE POLICY "profiles_select_all" ON public.profiles
  FOR SELECT USING (true);

-- Users can only update their own profile
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
```

### Quiz Sets
```sql
ALTER TABLE public.quiz_sets ENABLE ROW LEVEL SECURITY;

-- Owner has full access
CREATE POLICY "quiz_sets_owner_all" ON public.quiz_sets
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Anyone can read public quizzes
CREATE POLICY "quiz_sets_public_read" ON public.quiz_sets
  FOR SELECT USING (visibility = 'public');
```

### Questions & Answers (inherit parent quiz_set visibility)
```sql
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answer_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fill_in_blank_answers ENABLE ROW LEVEL SECURITY;

-- Owner full access
CREATE POLICY "questions_owner_all" ON public.questions
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.quiz_sets WHERE quiz_sets.id = questions.quiz_set_id AND quiz_sets.user_id = auth.uid())
  );

-- Public read
CREATE POLICY "questions_public_read" ON public.questions
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.quiz_sets WHERE quiz_sets.id = questions.quiz_set_id AND quiz_sets.visibility = 'public')
  );

-- Answer options follow same pattern (owner_all + public_read joining through questions → quiz_sets)
-- Fill-in-blank follows same pattern
```

### SRS Cards & Review Logs (strictly private)
```sql
ALTER TABLE public.srs_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.srs_review_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "srs_cards_owner_only" ON public.srs_cards
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "srs_review_logs_owner_only" ON public.srs_review_logs
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.srs_cards WHERE srs_cards.id = srs_review_logs.card_id AND srs_cards.user_id = auth.uid())
  );
```

### Quiz Attempts (private)
```sql
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempt_answers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "quiz_attempts_owner_only" ON public.quiz_attempts
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "attempt_answers_owner_only" ON public.attempt_answers
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.quiz_attempts WHERE quiz_attempts.id = attempt_answers.attempt_id AND quiz_attempts.user_id = auth.uid())
  );
```

### Share Codes
```sql
ALTER TABLE public.share_codes ENABLE ROW LEVEL SECURITY;

-- Owner manages codes
CREATE POLICY "share_codes_owner_manage" ON public.share_codes
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.quiz_sets WHERE quiz_sets.id = share_codes.quiz_set_id AND quiz_sets.user_id = auth.uid())
  );

-- Anyone can lookup active codes
CREATE POLICY "share_codes_anyone_lookup" ON public.share_codes
  FOR SELECT USING (is_active = true);
```

## SQLite Local Schema

Mirrors the cloud schema with these differences:
- UUIDs stored as `TEXT`
- Timestamps stored as `TEXT` (ISO 8601)
- JSON arrays stored as `TEXT` (JSON string)
- Additional `sync_status` and `local_updated_at` columns
- Additional `sync_queue` table (local-only)

```sql
-- FILE: src-tauri/src/migrations/001_local_schema.sql

CREATE TABLE IF NOT EXISTS quiz_sets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  visibility TEXT NOT NULL DEFAULT 'private',
  timer_mode TEXT NOT NULL DEFAULT 'none',
  timer_seconds INTEGER,
  timer_expiry_action TEXT NOT NULL DEFAULT 'auto_submit',
  requeue_strategy TEXT NOT NULL DEFAULT 'aggressive',
  tags TEXT NOT NULL DEFAULT '[]',
  question_count INTEGER NOT NULL DEFAULT 0,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  cover_image_url TEXT,
  is_cloned INTEGER NOT NULL DEFAULT 0,
  source_quiz_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'local_only',
  local_updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  quiz_set_id TEXT NOT NULL REFERENCES quiz_sets(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  question_text TEXT NOT NULL,
  explanation TEXT,
  image_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_set_id, order_index);

CREATE TABLE IF NOT EXISTS answer_options (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  order_index INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fill_in_blank_answers (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  acceptable_answers TEXT NOT NULL DEFAULT '[]',
  is_case_sensitive INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS srs_cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  quiz_set_id TEXT NOT NULL,
  stability REAL NOT NULL DEFAULT 0,
  difficulty REAL NOT NULL DEFAULT 5,
  elapsed_days INTEGER NOT NULL DEFAULT 0,
  scheduled_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  state INTEGER NOT NULL DEFAULT 0,
  last_review_at TEXT,
  next_review_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_srs_user_next ON srs_cards(user_id, next_review_at);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  quiz_set_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  score REAL NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  total_count INTEGER NOT NULL DEFAULT 0,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  requeue_strategy_used TEXT NOT NULL DEFAULT 'aggressive'
);

CREATE TABLE IF NOT EXISTS attempt_answers (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  selected_option_ids TEXT NOT NULL DEFAULT '[]',
  text_answer TEXT,
  is_correct INTEGER NOT NULL DEFAULT 0,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  answered_at TEXT NOT NULL
);

-- SYNC QUEUE (local-only, not synced to cloud)
CREATE TABLE IF NOT EXISTS sync_queue (
  id TEXT PRIMARY KEY,
  table_name TEXT NOT NULL,
  record_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('INSERT', 'UPDATE', 'DELETE')),
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_queue_created ON sync_queue(created_at ASC);

-- SYNC METADATA (tracks last sync timestamp)
CREATE TABLE IF NOT EXISTS sync_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

## Database Functions (Supabase RPC)

### Search Function
```sql
-- FILE: supabase/migrations/003_functions.sql

CREATE OR REPLACE FUNCTION search_quiz_sets(
  search_query TEXT,
  result_limit INTEGER DEFAULT 20
)
RETURNS SETOF public.quiz_sets
LANGUAGE sql STABLE
AS $$
  SELECT *
  FROM public.quiz_sets
  WHERE visibility = 'public'
    AND (
      title % search_query
      OR search_query <% ANY(tags)
      OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = quiz_sets.user_id
        AND profiles.display_name % search_query
      )
    )
  ORDER BY similarity(title, search_query) DESC
  LIMIT result_limit;
$$;
```

### Share Code Functions
```sql
CREATE OR REPLACE FUNCTION generate_share_code(p_quiz_set_id UUID)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_code TEXT;
  v_exists BOOLEAN;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.quiz_sets
    WHERE id = p_quiz_set_id AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  LOOP
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    SELECT EXISTS(SELECT 1 FROM public.share_codes WHERE code = v_code) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;

  INSERT INTO public.share_codes (quiz_set_id, code)
  VALUES (p_quiz_set_id, v_code);

  RETURN v_code;
END;
$$;

CREATE OR REPLACE FUNCTION redeem_share_code(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_quiz_set_id UUID;
  v_share_code RECORD;
BEGIN
  SELECT * INTO v_share_code
  FROM public.share_codes
  WHERE code = upper(p_code) AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive share code';
  END IF;

  IF v_share_code.max_uses IS NOT NULL AND v_share_code.use_count >= v_share_code.max_uses THEN
    RAISE EXCEPTION 'Share code has reached maximum uses';
  END IF;

  IF v_share_code.expires_at IS NOT NULL AND v_share_code.expires_at < NOW() THEN
    RAISE EXCEPTION 'Share code has expired';
  END IF;

  UPDATE public.share_codes
  SET use_count = use_count + 1
  WHERE id = v_share_code.id;

  RETURN v_share_code.quiz_set_id;
END;
$$;
```
