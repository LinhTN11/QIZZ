import { doc, increment, updateDoc } from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import { firebaseAuth, firestoreDb, isFirebaseConfigured } from '@/data/firebaseClient';
import { quizRepository } from '@/data/repositories/quizRepository';
import { queueSyncOperation } from '@/data/syncQueue';
import { useFeedStore } from '@/stores/feedStore';

/**
 * Increments a quiz set's attempt_count locally, optimistically in the Explore feed,
 * and atomically on Firestore (falling back to a deferred sync operation if offline or un-synced).
 */
export async function incrementQuizAttemptCount(quizSetId: string): Promise<void> {
  if (!quizSetId) return;

  const localQuiz = await quizRepository.findById(quizSetId).catch(() => null);
  if (localQuiz) {
    await quizRepository.upsert(
      { ...localQuiz, attempt_count: localQuiz.attempt_count + 1 },
      { skipSync: true },
    );
  }

  useFeedStore.getState().incrementAttemptCount(quizSetId, 1);

  if (!isFirebaseConfigured()) return;

  const isOnline = typeof navigator === 'undefined' || navigator.onLine;
  if (firebaseAuth.currentUser && isOnline) {
    try {
      await updateDoc(doc(firestoreDb, 'qizz_quiz_sets', quizSetId), {
        attempt_count: increment(1),
      });
      return;
    } catch (err) {
      console.warn('Failed to increment attempt_count immediately, queueing for sync:', err);
    }
  }

  await queueSyncOperation({
    tableName: 'quiz_attempt_increments',
    recordId: uuidv4(),
    operation: 'UPDATE',
    payload: { quiz_set_id: quizSetId },
  });
}
