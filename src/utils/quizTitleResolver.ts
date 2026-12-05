import { doc, getDoc } from 'firebase/firestore';
import { firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';

const remoteQuizTitleCache = new Map<string, string>();
const FALLBACK_QUIZ_TITLE = 'Bộ đề đã lưu trữ';

export async function resolveAttemptQuizTitles<T extends { quiz_set_id: string; quiz_title: string }>(
  attempts: T[],
): Promise<T[]> {
  const missingIds = new Set<string>();

  for (const att of attempts) {
    const trimmed = att.quiz_title.trim();
    if (trimmed) {
      remoteQuizTitleCache.set(att.quiz_set_id, trimmed);
    } else if (!remoteQuizTitleCache.has(att.quiz_set_id)) {
      missingIds.add(att.quiz_set_id);
    }
  }

  if (missingIds.size > 0 && isFirebaseConfigured() && navigator.onLine) {
    await Promise.allSettled(
      Array.from(missingIds).map(async (quizSetId) => {
        try {
          const snap = await getDoc(doc(firestoreDb, 'qizz_quiz_sets', quizSetId));
          if (snap.exists()) {
            const title = snap.data()?.title;
            if (typeof title === 'string' && title.trim()) {
              remoteQuizTitleCache.set(quizSetId, title.trim());
            }
          }
        } catch {
          // Ignore individual remote lookup errors
        }
      }),
    );
  }

  return attempts.map((att) => {
    const existing = att.quiz_title.trim();
    if (existing) return att;
    const resolved = remoteQuizTitleCache.get(att.quiz_set_id) || FALLBACK_QUIZ_TITLE;
    return {
      ...att,
      quiz_title: resolved,
    };
  });
}
