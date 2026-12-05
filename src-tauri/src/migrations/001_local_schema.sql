PRAGMA foreign_keys = ON;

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
  parent_quiz_id TEXT,
  sync_status TEXT NOT NULL DEFAULT 'local_only',
  local_updated_at TEXT NOT NULL,
  _base_snapshot TEXT,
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
  _base_snapshot TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_set_id, order_index);

CREATE TABLE IF NOT EXISTS answer_options (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  order_index INTEGER NOT NULL DEFAULT 0,
  _base_snapshot TEXT
);

CREATE TABLE IF NOT EXISTS fill_in_blank_answers (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  acceptable_answers TEXT NOT NULL DEFAULT '[]',
  is_case_sensitive INTEGER NOT NULL DEFAULT 0,
  _base_snapshot TEXT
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
  _base_snapshot TEXT,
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
  requeue_strategy_used TEXT NOT NULL DEFAULT 'aggressive',
  _base_snapshot TEXT
);

CREATE TABLE IF NOT EXISTS attempt_answers (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  selected_option_ids TEXT NOT NULL DEFAULT '[]',
  text_answer TEXT,
  is_correct INTEGER NOT NULL DEFAULT 0,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  answered_at TEXT NOT NULL,
  _base_snapshot TEXT
);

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

CREATE TABLE IF NOT EXISTS sync_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pk_match_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  quiz_set_id TEXT NOT NULL,
  quiz_title TEXT NOT NULL,
  subset_label TEXT,
  mode TEXT NOT NULL,
  outcome TEXT NOT NULL,
  my_score INTEGER NOT NULL DEFAULT 0,
  my_correct INTEGER NOT NULL DEFAULT 0,
  total_questions INTEGER NOT NULL DEFAULT 0,
  accuracy REAL NOT NULL DEFAULT 0,
  rank INTEGER NOT NULL DEFAULT 1,
  player_count INTEGER NOT NULL DEFAULT 2,
  opponents TEXT NOT NULL DEFAULT '[]',
  finished_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pk_history_user_time ON pk_match_history(user_id, finished_at DESC);
