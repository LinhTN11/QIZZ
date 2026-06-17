import { TimerMode, TimerExpiryAction } from '@/types/models';

export interface TimerConfig {
  mode: TimerMode;
  totalSeconds: number | null;
  expiryAction: TimerExpiryAction;
  graceSeconds?: number;
}

export interface TimerState {
  mode: TimerMode;
  totalTimeRemaining: number | null;
  questionTimeRemaining: number | null;
  isTimerPaused: boolean;
  expiryAction: TimerExpiryAction;
  graceSeconds: number;
  isGraceActive: boolean;
}

export function createTimer(config: TimerConfig): TimerState {
  const initialTime = config.totalSeconds ?? 0;
  return {
    mode: config.mode,
    totalTimeRemaining: config.mode === TimerMode.PER_QUIZ ? initialTime : null,
    questionTimeRemaining: config.mode === TimerMode.PER_QUESTION ? initialTime : null,
    isTimerPaused: false,
    expiryAction: config.expiryAction,
    graceSeconds: config.graceSeconds ?? 15,
    isGraceActive: false,
  };
}

export function tickTimer(state: TimerState): TimerState {
  if (state.isTimerPaused || state.mode === TimerMode.NONE) {
    return state;
  }

  const newState = { ...state };

  if (newState.mode === TimerMode.PER_QUIZ) {
    if (newState.totalTimeRemaining !== null && newState.totalTimeRemaining > 0) {
      newState.totalTimeRemaining -= 1;
    } else if (newState.isGraceActive && newState.graceSeconds > 0) {
      newState.graceSeconds -= 1;
    }
  } else if (newState.mode === TimerMode.PER_QUESTION) {
    if (newState.questionTimeRemaining !== null && newState.questionTimeRemaining > 0) {
      newState.questionTimeRemaining -= 1;
    } else if (newState.isGraceActive && newState.graceSeconds > 0) {
      newState.graceSeconds -= 1;
    }
  }

  return newState;
}

/**
 * Calculates the stroke-dashoffset for the circular SVG timer.
 * Full circle starts at dashArray, and depletes clockwise to 0.
 */
export function calculateDashOffset(
  timeRemaining: number,
  totalTime: number,
  radius: number
): { strokeDashoffset: number; strokeDasharray: number } {
  const circumference = 2 * Math.PI * radius;
  if (totalTime <= 0) {
    return { strokeDashoffset: circumference, strokeDasharray: circumference };
  }
  const ratio = Math.max(0, Math.min(1, timeRemaining / totalTime));
  const offset = circumference * (1 - ratio);
  return {
    strokeDashoffset: offset,
    strokeDasharray: circumference,
  };
}

/**
 * Get timer color class or value based on remaining percentage
 */
export function getTimerColor(ratio: number): 'success' | 'warning' | 'error' {
  if (ratio > 0.5) return 'success';
  if (ratio > 0.2) return 'warning';
  return 'error';
}
