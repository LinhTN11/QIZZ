import {
  AnswerOption,
  FillInBlankAnswer,
  Question,
  QuizAttempt,
  AttemptAnswer,
  QuizSet,
  SRSCard,
  SyncQueueItem,
} from '@/types/models';
import { PKMatchHistoryItem } from '@/types/pk';

const WEB_DB_KEY = 'qizz_web_local_db_v1';

export interface WebLocalDb {
  quiz_sets: Record<string, QuizSet>;
  questions: Record<string, Question>;
  answer_options: Record<string, AnswerOption>;
  fill_in_blank_answers: Record<string, FillInBlankAnswer>;
  quiz_attempts: Record<string, QuizAttempt>;
  attempt_answers: Record<string, AttemptAnswer>;
  srs_cards: Record<string, SRSCard>;
  pk_match_history: Record<string, PKMatchHistoryItem>;
  sync_queue: Record<string, SyncQueueItem>;
  sync_metadata: Record<string, string>;
}

function emptyDb(): WebLocalDb {
  return {
    quiz_sets: {},
    questions: {},
    answer_options: {},
    fill_in_blank_answers: {},
    quiz_attempts: {},
    attempt_answers: {},
    srs_cards: {},
    pk_match_history: {},
    sync_queue: {},
    sync_metadata: {},
  };
}

export function readWebDb(): WebLocalDb {
  try {
    const raw = window.localStorage.getItem(WEB_DB_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Partial<WebLocalDb>;
    return {
      quiz_sets: parsed.quiz_sets ?? {},
      questions: parsed.questions ?? {},
      answer_options: parsed.answer_options ?? {},
      fill_in_blank_answers: parsed.fill_in_blank_answers ?? {},
      quiz_attempts: parsed.quiz_attempts ?? {},
      attempt_answers: parsed.attempt_answers ?? {},
      srs_cards: parsed.srs_cards ?? {},
      pk_match_history: parsed.pk_match_history ?? {},
      sync_queue: parsed.sync_queue ?? {},
      sync_metadata: parsed.sync_metadata ?? {},
    };
  } catch {
    return emptyDb();
  }
}

export function writeWebDb(db: WebLocalDb): void {
  window.localStorage.setItem(WEB_DB_KEY, JSON.stringify(db));
}

export function updateWebDb(mutator: (db: WebLocalDb) => void): WebLocalDb {
  const db = readWebDb();
  mutator(db);
  writeWebDb(db);
  return db;
}
