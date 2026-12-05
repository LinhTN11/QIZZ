import { isTauri } from '@tauri-apps/api/core';
import { execute, getNullableString, getNumber, getString, queryRows } from '@/data/localDb';
import { readWebDb, updateWebDb } from '@/data/webLocalStore';
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';
import { FSRSCardState, SRSCard } from '@/types/models';

type SRSCardRow = Record<string, unknown>;
interface WriteOptions {
  skipSync?: boolean;
}

function mapSRSCard(row: SRSCardRow): SRSCard {
  return {
    id: getString(row, 'id'),
    user_id: getString(row, 'user_id'),
    question_id: getString(row, 'question_id'),
    quiz_set_id: getString(row, 'quiz_set_id'),
    stability: getNumber(row, 'stability'),
    difficulty: getNumber(row, 'difficulty'),
    elapsed_days: getNumber(row, 'elapsed_days'),
    scheduled_days: getNumber(row, 'scheduled_days'),
    reps: getNumber(row, 'reps'),
    lapses: getNumber(row, 'lapses'),
    state: getNumber(row, 'state') as FSRSCardState,
    last_review_at: getNullableString(row, 'last_review_at'),
    next_review_at: getString(row, 'next_review_at'),
    created_at: getString(row, 'created_at'),
    updated_at: getString(row, 'updated_at'),
  };
}

export const srsRepository = {
  async listDue(userId: string, nowIso: string): Promise<SRSCard[]> {
    if (!isTauri()) {
      const db = readWebDb();
      return Object.values(db.srs_cards)
        .filter((c) => c.user_id === userId && c.next_review_at <= nowIso)
        .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));
    }

    const rows = await queryRows<SRSCardRow>(
      `SELECT * FROM srs_cards
       WHERE user_id = ? AND next_review_at <= ?
       ORDER BY next_review_at ASC`,
      [userId, nowIso],
    );
    return rows.map(mapSRSCard);
  },

  async listAll(userId: string): Promise<SRSCard[]> {
    if (!isTauri()) {
      const db = readWebDb();
      return Object.values(db.srs_cards)
        .filter((c) => c.user_id === userId)
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    }

    const rows = await queryRows<SRSCardRow>(
      `SELECT * FROM srs_cards
       WHERE user_id = ?
       ORDER BY updated_at DESC`,
      [userId],
    );
    return rows.map(mapSRSCard);
  },

  async findByUserAndQuestion(userId: string, questionId: string): Promise<SRSCard | null> {
    if (!isTauri()) {
      const db = readWebDb();
      return (
        Object.values(db.srs_cards).find(
          (c) => c.user_id === userId && c.question_id === questionId,
        ) ?? null
      );
    }

    const rows = await queryRows<SRSCardRow>(
      `SELECT * FROM srs_cards WHERE user_id = ? AND question_id = ? LIMIT 1`,
      [userId, questionId],
    );
    return rows[0] ? mapSRSCard(rows[0]) : null;
  },

  async upsert(card: SRSCard, options: WriteOptions = {}): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        for (const [existingId, existingCard] of Object.entries(db.srs_cards)) {
          if (
            existingCard.user_id === card.user_id &&
            existingCard.question_id === card.question_id &&
            existingId !== card.id
          ) {
            delete db.srs_cards[existingId];
          }
        }
        db.srs_cards[card.id] = card;
      });
    } else {
      await execute(
        `INSERT INTO srs_cards
         (id, user_id, question_id, quiz_set_id, stability, difficulty, elapsed_days,
          scheduled_days, reps, lapses, state, last_review_at, next_review_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, question_id) DO UPDATE SET
          quiz_set_id = excluded.quiz_set_id,
          stability = excluded.stability,
          difficulty = excluded.difficulty,
          elapsed_days = excluded.elapsed_days,
          scheduled_days = excluded.scheduled_days,
          reps = excluded.reps,
          lapses = excluded.lapses,
          state = excluded.state,
          last_review_at = excluded.last_review_at,
          next_review_at = excluded.next_review_at,
          updated_at = excluded.updated_at`,
        [
          card.id,
          card.user_id,
          card.question_id,
          card.quiz_set_id,
          card.stability,
          card.difficulty,
          card.elapsed_days,
          card.scheduled_days,
          card.reps,
          card.lapses,
          card.state,
          card.last_review_at,
          card.next_review_at,
          card.created_at,
          card.updated_at,
        ],
      );
    }

    if (!options.skipSync) {
      await queueSyncOperation({
        tableName: 'srs_cards',
        recordId: card.id,
        operation: 'UPDATE',
        payload: toSyncPayload(card),
      });
    }
  },
};
