import { AnswerOption, FillInBlankAnswer, Question } from '@/types/models';

export type PKRoomMode = '1v1' | 'multiplayer';
export type PKRoomStatus =
  | 'waiting'
  | 'countdown'
  | 'playing'
  | 'question_reveal'
  | 'finished'
  | 'cancelled';
export type PKRangeMode = 'all' | 'chunk' | 'custom';
export type PKQuizSource = 'local' | 'public';

export interface PKSetupConfig {
  quizSetId: string;
  quizSource: PKQuizSource;
  rangeMode: PKRangeMode;
  chunkSize: number;
  chunkIndex: number;
  customStart: number;
  customEnd: number;
  questionLimit: number | null;
  mergeQuizIds: string[];
  shuffleQuestions: boolean;
  shuffleAnswers: boolean;
  mode: PKRoomMode;
  maxPlayers: number;
  timePerQuestion: number;
  isPublic: boolean;
}

export interface PKQuestion {
  id: string;
  quiz_set_id: string;
  type: Question['type'];
  order_index: number;
  question_text: string;
  explanation: string | null;
  image_url: string | null;
  options: AnswerOption[];
  fill_in_blank: FillInBlankAnswer | null;
}

export interface PKPlayerAnswer {
  question_id: string;
  question_index: number;
  selected_option_ids: string[];
  text_answer: string | null;
  is_correct: boolean;
  points_earned: number;
  time_ms: number;
  answered_at: string;
}

export interface PKPlayer {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  is_ready: boolean;
  is_host: boolean;
  score: number;
  correct_count: number;
  streak: number;
  max_streak: number;
  total_time_ms: number;
  current_question_index: number;
  last_answered_index: number;
  answers: Record<string, PKPlayerAnswer>;
  joined_at: string;
}

export interface PKRoom {
  id: string;
  room_code: string;
  host_id: string;
  host_name: string;
  quiz_set_id: string;
  quiz_title: string;
  subset_label: string;
  mode: PKRoomMode;
  max_players: number;
  is_public: boolean;
  status: PKRoomStatus;
  time_per_question: number;
  total_questions: number;
  current_question_index: number;
  phase_started_at: number | null;
  phase_ends_at: number | null;
  player_ids: string[];
  player_count: number;
  winner_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PKMatchHistoryItem {
  id: string;
  user_id: string;
  room_id: string;
  quiz_set_id: string;
  quiz_title: string;
  subset_label: string | null;
  mode: PKRoomMode;
  outcome: 'win' | 'loss' | 'draw';
  my_score: number;
  my_correct: number;
  total_questions: number;
  accuracy: number;
  rank: number;
  player_count: number;
  opponents: Array<{ display_name: string; score: number }>;
  finished_at: string;
}
