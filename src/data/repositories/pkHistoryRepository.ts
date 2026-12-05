import { isTauri } from '@tauri-apps/api/core';
import { collection, doc, getDocs, limit, orderBy, query, setDoc } from 'firebase/firestore';
import { firestoreDb, isFirebaseConfigured, stripUndefined } from '@/data/firebaseClient';
import { encodeJson, execute, getNullableString, getNumber, getString, queryFirst, queryRows } from '@/data/localDb';
import { readWebDb, updateWebDb } from '@/data/webLocalStore';
import { PKMatchHistoryItem, PKRoomMode } from '@/types/pk';

type PKHistoryRow = Record<string, unknown>;

function parseOpponents(raw: unknown): Array<{ display_name: string; score: number }> {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
      .map((item) => ({
        display_name: typeof item.display_name === 'string' ? item.display_name : 'Đối thủ',
        score: typeof item.score === 'number' ? item.score : 0,
      }));
  }
  if (typeof raw === 'string') {
    try {
      const parsed: unknown = JSON.parse(raw);
      return parseOpponents(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

function mapPKHistoryRow(row: PKHistoryRow): PKMatchHistoryItem {
  const outcomeRaw = getString(row, 'outcome');
  const outcome: 'win' | 'loss' | 'draw' =
    outcomeRaw === 'win' || outcomeRaw === 'draw' ? outcomeRaw : 'loss';

  return {
    id: getString(row, 'id'),
    user_id: getString(row, 'user_id'),
    room_id: getString(row, 'room_id'),
    quiz_set_id: getString(row, 'quiz_set_id'),
    quiz_title: getString(row, 'quiz_title'),
    subset_label: getNullableString(row, 'subset_label'),
    mode: getString(row, 'mode') as PKRoomMode,
    outcome,
    my_score: getNumber(row, 'my_score'),
    my_correct: getNumber(row, 'my_correct'),
    total_questions: getNumber(row, 'total_questions'),
    accuracy: getNumber(row, 'accuracy'),
    rank: getNumber(row, 'rank'),
    player_count: getNumber(row, 'player_count'),
    opponents: parseOpponents(row.opponents),
    finished_at: getString(row, 'finished_at'),
  };
}

export const pkHistoryRepository = {
  async listByUser(userId: string, maxItems = 30): Promise<PKMatchHistoryItem[]> {
    if (!isTauri()) {
      return Object.values(readWebDb().pk_match_history)
        .filter((item) => item.user_id === userId)
        .sort((a, b) => b.finished_at.localeCompare(a.finished_at))
        .slice(0, maxItems);
    }

    const rows = await queryRows<PKHistoryRow>(
      `SELECT * FROM pk_match_history WHERE user_id = ? ORDER BY finished_at DESC LIMIT ?`,
      [userId, maxItems],
    );
    return rows.map(mapPKHistoryRow);
  },

  async findById(id: string): Promise<PKMatchHistoryItem | null> {
    if (!isTauri()) {
      return readWebDb().pk_match_history[id] ?? null;
    }

    const row = await queryFirst<PKHistoryRow>(
      'SELECT * FROM pk_match_history WHERE id = ?',
      [id],
    );
    return row ? mapPKHistoryRow(row) : null;
  },

  async upsert(item: PKMatchHistoryItem): Promise<void> {
    if (!isTauri()) {
      updateWebDb((db) => {
        db.pk_match_history[item.id] = item;
      });
      return;
    }

    await execute(
      `INSERT INTO pk_match_history
       (id, user_id, room_id, quiz_set_id, quiz_title, subset_label, mode, outcome,
        my_score, my_correct, total_questions, accuracy, rank, player_count, opponents, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
        outcome = excluded.outcome,
        my_score = excluded.my_score,
        my_correct = excluded.my_correct,
        total_questions = excluded.total_questions,
        accuracy = excluded.accuracy,
        rank = excluded.rank,
        player_count = excluded.player_count,
        opponents = excluded.opponents,
        finished_at = excluded.finished_at`,
      [
        item.id,
        item.user_id,
        item.room_id,
        item.quiz_set_id,
        item.quiz_title,
        item.subset_label,
        item.mode,
        item.outcome,
        item.my_score,
        item.my_correct,
        item.total_questions,
        item.accuracy,
        item.rank,
        item.player_count,
        encodeJson(item.opponents),
        item.finished_at,
      ],
    );
  },
};

export async function savePKHistoryToFirestore(item: PKMatchHistoryItem): Promise<void> {
  if (!isFirebaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  await setDoc(
    doc(firestoreDb, 'users', item.user_id, 'pk_history', item.id),
    stripUndefined({ ...item }),
    { merge: true },
  );
}

export async function pullPKHistoryFromFirestore(userId: string): Promise<PKMatchHistoryItem[]> {
  if (!isFirebaseConfigured() || (typeof navigator !== 'undefined' && !navigator.onLine)) return [];
  const snap = await getDocs(
    query(
      collection(firestoreDb, 'users', userId, 'pk_history'),
      orderBy('finished_at', 'desc'),
      limit(30),
    ),
  );
  const pulled: PKMatchHistoryItem[] = [];
  for (const d of snap.docs) {
    const data = d.data();
    const outcomeRaw = String(data.outcome || 'loss');
    const item: PKMatchHistoryItem = {
      id: d.id,
      user_id: userId,
      room_id: String(data.room_id || ''),
      quiz_set_id: String(data.quiz_set_id || ''),
      quiz_title: String(data.quiz_title || 'Trận đấu PK'),
      subset_label: typeof data.subset_label === 'string' ? data.subset_label : null,
      mode: (data.mode === 'multiplayer' ? 'multiplayer' : '1v1') as PKRoomMode,
      outcome: outcomeRaw === 'win' || outcomeRaw === 'draw' ? outcomeRaw : 'loss',
      my_score: Number(data.my_score || 0),
      my_correct: Number(data.my_correct || 0),
      total_questions: Number(data.total_questions || 0),
      accuracy: Number(data.accuracy || 0),
      rank: Number(data.rank || 1),
      player_count: Number(data.player_count || 2),
      opponents: parseOpponents(data.opponents),
      finished_at: String(data.finished_at || new Date().toISOString()),
    };
    await pkHistoryRepository.upsert(item);
    pulled.push(item);
  }
  return pulled;
}
