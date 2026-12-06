import {
  collection,
  getDocs,
  getDocsFromServer,
  limit as fsLimit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { assertFirebaseConfigured, firestoreDb } from '@/data/firebaseClient';
import { resolveAuthorNames } from '@/utils/authorResolver';
import { QuizSet, SyncStatus } from '@/types/models';

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export async function searchPublicQuizSets(searchText: string, resultLimit: number = 20): Promise<QuizSet[]> {
  assertFirebaseConfigured();

  const trimmed = searchText.trim();
  if (!trimmed) {
    return [];
  }

  const normalizedQuery = normalizeText(trimmed);

  const q = query(
    collection(firestoreDb, 'qizz_quiz_sets'),
    where('visibility', '==', 'public'),
    orderBy('created_at', 'desc'),
    fsLimit(100),
  );
  const snap =
    typeof navigator === 'undefined' || navigator.onLine
      ? await getDocsFromServer(q).catch(() => getDocs(q))
      : await getDocs(q);

  const authorIds = snap.docs
    .map((d) => String(d.data().user_id || ''))
    .filter(Boolean);
  const authorNames = await resolveAuthorNames(authorIds);

  const results: QuizSet[] = [];
  for (const d of snap.docs) {
    const data = d.data();
    const tags = Array.isArray(data.tags) ? data.tags.map(String) : [];
    const title = String(data.title || '');
    const description = typeof data.description === 'string' ? data.description : '';
    const authorUid = String(data.user_id || '');
    const authorName = authorNames[authorUid] ?? '';

    const isMatch =
      normalizeText(title).includes(normalizedQuery) ||
      normalizeText(description).includes(normalizedQuery) ||
      normalizeText(authorName).includes(normalizedQuery) ||
      tags.some((tag) => normalizeText(tag).includes(normalizedQuery));

    if (isMatch) {
      results.push({
        id: d.id,
        user_id: String(data.user_id || ''),
        title,
        description: description || null,
        visibility: data.visibility,
        timer_mode: data.timer_mode,
        timer_seconds: typeof data.timer_seconds === 'number' ? data.timer_seconds : null,
        timer_expiry_action: data.timer_expiry_action,
        requeue_strategy: data.requeue_strategy,
        tags,
        question_count: Number(data.question_count || 0),
        attempt_count: Number(data.attempt_count || 0),
        cover_image_url: typeof data.cover_image_url === 'string' ? data.cover_image_url : null,
        is_cloned: Boolean(data.is_cloned),
        source_quiz_id: typeof data.source_quiz_id === 'string' ? data.source_quiz_id : null,
        parent_quiz_id: typeof data.parent_quiz_id === 'string' ? data.parent_quiz_id : null,
        sync_status: SyncStatus.SYNCED,
        local_updated_at: String(data.updated_at || new Date().toISOString()),
        created_at: String(data.created_at || new Date().toISOString()),
        updated_at: String(data.updated_at || new Date().toISOString()),
      });
    }

    if (results.length >= resultLimit) {
      break;
    }
  }

  return results;
}
