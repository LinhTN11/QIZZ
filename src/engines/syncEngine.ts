import { isTauri } from '@tauri-apps/api/core';
import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  increment,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  assertFirebaseConfigured,
  firebaseAuth,
  firestoreDb,
  stripUndefined,
} from '@/data/firebaseClient';
import { attemptRepository } from '@/data/repositories/attemptRepository';
import { questionRepository } from '@/data/repositories/questionRepository';
import { quizRepository } from '@/data/repositories/quizRepository';
import { srsRepository } from '@/data/repositories/srsRepository';
import { syncRepository } from '@/data/repositories/syncRepository';
import { pullPKHistoryFromFirestore } from '@/data/repositories/pkHistoryRepository';
import { queueSyncOperation, SyncTableName, toSyncPayload } from '@/data/syncQueue';
import { updateWebDb } from '@/data/webLocalStore';
import { reconcileSRSCardsFromAttempts } from '@/utils/srsReconciler';
import {
  AnswerOption,
  AttemptAnswer,
  FillInBlankAnswer,
  Question,
  QuizAttempt,
  QuizSet,
  SRSCard,
  SyncQueueItem,
  SyncStatus,
} from '@/types/models';

const LOCAL_ONLY_FIELDS = new Set(['sync_status', 'local_updated_at']);
const LAST_SYNC_KEY = 'last_sync_at';
const FIRESTORE_BATCH_LIMIT = 400;

export interface ConflictRecord {
  table: string;
  recordId: string;
  localValue: Record<string, unknown>;
  serverValue: Record<string, unknown>;
  resolution: 'local_wins' | 'server_wins' | 'merged';
}

export interface SyncResult {
  processed: number;
  succeeded: number;
  failed: number;
  conflicts: ConflictRecord[];
}

interface SyncOperation {
  tableName: SyncTableName;
  recordId: string;
  operation: SyncQueueItem['operation'];
  payload: Record<string, unknown>;
}

function sanitizeRemotePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const filtered = Object.fromEntries(
    Object.entries(payload).filter(([key, value]) => !LOCAL_ONLY_FIELDS.has(key) && value !== undefined),
  );
  return stripUndefined(filtered);
}

function stripAttemptCount(payload: Record<string, unknown>): Record<string, unknown> {
  const { attempt_count: _ignored, ...rest } = payload;
  return rest;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return 'Sync failed.';
}

export function fieldLevelMerge<T extends Record<string, unknown>>(
  base: T,
  local: T,
  server: T,
): { merged: T; conflicts: string[] } {
  const merged = { ...server } as T;
  const conflicts: string[] = [];
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(server)]);

  for (const key of keys) {
    if (LOCAL_ONLY_FIELDS.has(key)) {
      continue;
    }

    const baseValue = base[key];
    const localValue = local[key];
    const serverValue = server[key];
    const localChanged = JSON.stringify(baseValue) !== JSON.stringify(localValue);
    const serverChanged = JSON.stringify(baseValue) !== JSON.stringify(serverValue);

    if (key === 'updated_at') {
      merged[key as keyof T] = String(localValue) > String(serverValue) ? (localValue as T[keyof T]) : (serverValue as T[keyof T]);
    } else if (localChanged && serverChanged) {
      merged[key as keyof T] = localValue as T[keyof T];
      conflicts.push(key);
    } else if (localChanged) {
      merged[key as keyof T] = localValue as T[keyof T];
    }
  }

  return { merged, conflicts };
}

async function resolveQuizSetIdFromItem(item: SyncQueueItem): Promise<string | null> {
  const payload = item.payload;
  const direct = typeof payload.quiz_set_id === 'string' ? payload.quiz_set_id : null;
  if (direct) return direct;

  if (
    (item.table_name === 'answer_options' || item.table_name === 'fill_in_blank_answers') &&
    typeof payload.question_id === 'string'
  ) {
    const q = await questionRepository.findQuestionById(payload.question_id);
    return q?.quiz_set_id ?? null;
  }

  return null;
}

async function resolveDocRef(item: SyncQueueItem): Promise<DocumentReference | null> {
  const tableName = item.table_name as SyncTableName;

  switch (tableName) {
    case 'quiz_sets':
      return doc(firestoreDb, 'qizz_quiz_sets', item.record_id);

    case 'questions': {
      const quizSetId = await resolveQuizSetIdFromItem(item);
      if (!quizSetId) return null;
      return doc(firestoreDb, 'qizz_quiz_sets', quizSetId, 'questions', item.record_id);
    }

    case 'answer_options': {
      const quizSetId = await resolveQuizSetIdFromItem(item);
      if (!quizSetId) return null;
      return doc(firestoreDb, 'qizz_quiz_sets', quizSetId, 'answer_options', item.record_id);
    }

    case 'fill_in_blank_answers': {
      const quizSetId = await resolveQuizSetIdFromItem(item);
      if (!quizSetId) return null;
      return doc(firestoreDb, 'qizz_quiz_sets', quizSetId, 'fill_in_blank_answers', item.record_id);
    }

    case 'quiz_attempts':
      return doc(firestoreDb, 'qizz_attempts', item.record_id);

    case 'attempt_answers':
      return doc(firestoreDb, 'qizz_attempt_answers', item.record_id);

    case 'srs_cards':
      return doc(firestoreDb, 'qizz_srs_cards', item.record_id);

    case 'srs_review_logs':
      return doc(firestoreDb, 'qizz_srs_review_logs', item.record_id);

    default:
      return null;
  }
}

async function pruneStaleQueueItems(uid: string): Promise<number> {
  const allItems = await syncRepository.listAll();
  if (allItems.length === 0) return 0;

  const ownedQuizzes = await quizRepository.listByUser(uid);
  const ownedQuizIds = new Set(ownedQuizzes.map((q) => q.id));
  const pendingDeletedQuizIds = new Set(
    allItems
      .filter((i) => i.table_name === 'quiz_sets' && i.operation === 'DELETE')
      .map((i) => i.record_id),
  );

  const toRemove = new Set<string>();
  const latestByKey = new Map<string, SyncQueueItem>();

  for (const item of allItems) {
    if (
      item.table_name === 'questions' ||
      item.table_name === 'answer_options' ||
      item.table_name === 'fill_in_blank_answers'
    ) {
      const quizSetId = await resolveQuizSetIdFromItem(item);
      if (
        !quizSetId ||
        pendingDeletedQuizIds.has(quizSetId) ||
        (item.operation !== 'DELETE' && !ownedQuizIds.has(quizSetId)) ||
        (item.operation === 'DELETE' && !ownedQuizIds.has(quizSetId) && item.retry_count >= 5)
      ) {
        toRemove.add(item.id);
        continue;
      }
    } else if (item.table_name === 'quiz_sets') {
      if (item.operation !== 'DELETE') {
        if (
          pendingDeletedQuizIds.has(item.record_id) ||
          (typeof item.payload.user_id === 'string' && item.payload.user_id !== uid) ||
          !ownedQuizIds.has(item.record_id)
        ) {
          toRemove.add(item.id);
          continue;
        }
      } else if (
        item.retry_count >= 5 &&
        (item.last_error ?? '').toLowerCase().includes('permission')
      ) {
        toRemove.add(item.id);
        continue;
      }
    } else if (item.table_name === 'quiz_attempt_increments') {
      const quizSetId = typeof item.payload.quiz_set_id === 'string' ? item.payload.quiz_set_id : null;
      if (!quizSetId || pendingDeletedQuizIds.has(quizSetId)) {
        toRemove.add(item.id);
        continue;
      }
    } else if (
      item.table_name === 'quiz_attempts' ||
      item.table_name === 'attempt_answers' ||
      item.table_name === 'srs_cards' ||
      item.table_name === 'srs_review_logs'
    ) {
      if (typeof item.payload.user_id === 'string' && item.payload.user_id !== uid) {
        toRemove.add(item.id);
        continue;
      }
    }

    const dedupKey = `${item.table_name}:${item.record_id}`;
    const prev = latestByKey.get(dedupKey);
    if (prev) {
      toRemove.add(prev.id);
    }
    latestByKey.set(dedupKey, item);
  }

  const removeIds = Array.from(toRemove);
  if (removeIds.length > 0) {
    await syncRepository.removeByIds(removeIds);
  }
  return removeIds.length;
}

function buildRemotePayload(item: SyncQueueItem, uid: string, displayName: string, avatarUrl: string | null): Record<string, unknown> {
  const sanitized = sanitizeRemotePayload(item.payload);
  const tableName = item.table_name as SyncTableName;

  if (tableName === 'quiz_sets') {
    return stripAttemptCount(sanitized);
  }

  if (tableName === 'quiz_attempts') {
    return {
      ...sanitized,
      user_id: typeof sanitized.user_id === 'string' ? sanitized.user_id : uid,
      display_name: displayName,
      avatar_url: avatarUrl,
    };
  }

  if (tableName === 'attempt_answers' || tableName === 'srs_review_logs') {
    return {
      ...sanitized,
      user_id: uid,
    };
  }

  return sanitized;
}

async function deleteQuizSubcollections(quizSetId: string): Promise<void> {
  await deleteDoc(doc(firestoreDb, 'qizz_quiz_sets', quizSetId, 'data', 'bundle')).catch(() => undefined);
  const subcollections = ['questions', 'answer_options', 'fill_in_blank_answers'];
  for (const sub of subcollections) {
    const snap = await getDocs(collection(firestoreDb, 'qizz_quiz_sets', quizSetId, sub));
    if (snap.empty) continue;
    for (let i = 0; i < snap.docs.length; i += FIRESTORE_BATCH_LIMIT) {
      const batch = writeBatch(firestoreDb);
      for (const d of snap.docs.slice(i, i + FIRESTORE_BATCH_LIMIT)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  }
}

export const syncEngine = {
  async enqueueOperation(operation: SyncOperation): Promise<void> {
    await queueSyncOperation(operation);
  },

  async processQueue(): Promise<SyncResult> {
    assertFirebaseConfigured();

    const currentUser = firebaseAuth.currentUser;
    const result: SyncResult = { processed: 0, succeeded: 0, failed: 0, conflicts: [] };

    if (!currentUser || !navigator.onLine) {
      return result;
    }

    await pruneStaleQueueItems(currentUser.uid);

    const items = await syncRepository.listPending();
    if (items.length === 0) {
      await syncRepository.setMetadata(LAST_SYNC_KEY, new Date().toISOString());
      return result;
    }

    const ensuredParentIds = new Set<string>();

    const displayName = currentUser.displayName || currentUser.email?.split('@')[0] || 'User';
    const avatarUrl = currentUser.photoURL ?? null;

    // Order operations so parent quiz_sets are written before subcollections
    const priorityOrder: Record<string, number> = {
      quiz_sets: 0,
      questions: 1,
      answer_options: 2,
      fill_in_blank_answers: 3,
      quiz_attempts: 4,
      attempt_answers: 5,
      srs_cards: 6,
      srs_review_logs: 7,
    };

    const standardItems = items.filter((it) => it.table_name !== 'quiz_attempt_increments');
    const incrementItems = items.filter((it) => it.table_name === 'quiz_attempt_increments');

    const sortedItems = [...standardItems].sort((a, b) => {
      const pDiff = (priorityOrder[a.table_name] ?? 9) - (priorityOrder[b.table_name] ?? 9);
      return pDiff !== 0 ? pDiff : a.created_at.localeCompare(b.created_at);
    });

    for (let i = 0; i < sortedItems.length; i += FIRESTORE_BATCH_LIMIT) {
      const chunk = sortedItems.slice(i, i + FIRESTORE_BATCH_LIMIT);
      result.processed += chunk.length;

      try {
        const batch = writeBatch(firestoreDb);
        const itemsInBatch: SyncQueueItem[] = [];
        const orphanIds: string[] = [];
        const deletedQuizSetIds: string[] = [];

        for (const item of chunk) {
          const ref = await resolveDocRef(item);
          if (!ref) {
            // Unresolvable orphan item (missing quiz_set_id on legacy delete): remove cleanly
            orphanIds.push(item.id);
            result.succeeded += 1;
            continue;
          }

          if (item.operation === 'DELETE') {
            if (item.table_name === 'quiz_sets') {
              deletedQuizSetIds.push(item.record_id);
            }
            batch.delete(ref);
          } else {
            const payload = buildRemotePayload(item, currentUser.uid, displayName, avatarUrl);
            batch.set(ref, payload, { merge: true });
          }
          itemsInBatch.push(item);
        }

        if (orphanIds.length > 0) {
          await syncRepository.removeByIds(orphanIds);
        }

        if (itemsInBatch.length > 0) {
          await batch.commit();
        }

        for (const quizSetId of deletedQuizSetIds) {
          await deleteQuizSubcollections(quizSetId).catch(() => undefined);
        }

        if (itemsInBatch.length > 0) {
          await syncRepository.removeByIds(itemsInBatch.map((it) => it.id));
          result.succeeded += itemsInBatch.length;
        }
      } catch {
        // Sequential fallback to isolate individual item errors
        for (const item of chunk) {
          try {
            const ref = await resolveDocRef(item);
            if (!ref) {
              await syncRepository.remove(item.id);
              result.succeeded += 1;
              continue;
            }

            if (item.operation === 'DELETE') {
              if (item.table_name === 'quiz_sets') {
                await deleteQuizSubcollections(item.record_id).catch(() => undefined);
              }
              await deleteDoc(ref);
            } else {
              const payload = buildRemotePayload(item, currentUser.uid, displayName, avatarUrl);
              await setDoc(ref, payload, { merge: true });
            }

            await syncRepository.remove(item.id);
            result.succeeded += 1;
          } catch (itemError) {
            const errMsg = getErrorMessage(itemError);
            const isPermissionError = errMsg.toLowerCase().includes('permission');
            const isQuizChildTable =
              item.table_name === 'questions' ||
              item.table_name === 'answer_options' ||
              item.table_name === 'fill_in_blank_answers';

            if (isPermissionError && isQuizChildTable && item.operation !== 'DELETE') {
              const quizSetId = await resolveQuizSetIdFromItem(item);
              const localQuiz = quizSetId ? await quizRepository.findById(quizSetId) : null;

              if (!localQuiz || localQuiz.user_id !== currentUser.uid) {
                await syncRepository.remove(item.id);
                result.succeeded += 1;
                continue;
              }

              try {
                if (quizSetId && !ensuredParentIds.has(quizSetId)) {
                  ensuredParentIds.add(quizSetId);
                  await setDoc(
                    doc(firestoreDb, 'qizz_quiz_sets', quizSetId),
                    stripAttemptCount(sanitizeRemotePayload(toSyncPayload(localQuiz))),
                    { merge: true },
                  );
                }
                const retryRef = await resolveDocRef(item);
                if (retryRef) {
                  const retryPayload = buildRemotePayload(item, currentUser.uid, displayName, avatarUrl);
                  await setDoc(retryRef, retryPayload, { merge: true });
                  await syncRepository.remove(item.id);
                  result.succeeded += 1;
                  continue;
                }
              } catch (retryError) {
                result.failed += 1;
                await syncRepository.markFailed(item.id, getErrorMessage(retryError));
                continue;
              }
            }

            result.failed += 1;
            await syncRepository.markFailed(item.id, errMsg);
          }
        }
      }
    }

    for (const item of incrementItems) {
      result.processed += 1;
      const quizSetId = typeof item.payload.quiz_set_id === 'string' ? item.payload.quiz_set_id : null;
      if (!quizSetId) {
        await syncRepository.remove(item.id);
        result.succeeded += 1;
        continue;
      }

      try {
        await updateDoc(doc(firestoreDb, 'qizz_quiz_sets', quizSetId), {
          attempt_count: increment(1),
        });
        await syncRepository.remove(item.id);
        result.succeeded += 1;
      } catch (err) {
        const errMsg = getErrorMessage(err);
        const lower = errMsg.toLowerCase();
        const isUnrecoverable =
          lower.includes('not-found') ||
          lower.includes('no document to update') ||
          lower.includes('permission');
        if (isUnrecoverable) {
          await syncRepository.remove(item.id);
          result.succeeded += 1;
        } else {
          result.failed += 1;
          await syncRepository.markFailed(item.id, errMsg);
        }
      }
    }

    await syncRepository.setMetadata(LAST_SYNC_KEY, new Date().toISOString());
    return result;
  },

  async pullRemoteChanges(): Promise<void> {
    assertFirebaseConfigured();

    const currentUser = firebaseAuth.currentUser;
    if (!currentUser || !navigator.onLine) {
      return;
    }

    const pendingItems = await syncRepository.listPending();
    const pendingRecordIds = new Set(pendingItems.map((i) => i.record_id));
    const pendingIncrementQuizIds = new Set(
      pendingItems
        .filter((i) => i.table_name === 'quiz_attempt_increments' && typeof i.payload.quiz_set_id === 'string')
        .map((i) => String(i.payload.quiz_set_id)),
    );
    const pendingDeletedQuizIds = new Set(
      pendingItems
        .filter((i) => i.table_name === 'quiz_sets' && i.operation === 'DELETE')
        .map((i) => i.record_id),
    );

    const uid = currentUser.uid;
    let pulledAny = false;

    // 1. Pull user's quiz_sets & their bundles / subcollections
    const quizzesSnap = await getDocs(
      query(collection(firestoreDb, 'qizz_quiz_sets'), where('user_id', '==', uid)),
    );

    const sortedQuizDocs = [...quizzesSnap.docs].sort((a, b) => {
      const aParent = a.data().parent_quiz_id ? 1 : 0;
      const bParent = b.data().parent_quiz_id ? 1 : 0;
      return aParent - bParent;
    });

    // If cloud Lịch sử Đảng exists, remove any legacy local-only builtin copy to avoid duplicates
    if (sortedQuizDocs.some((d) => d.id === 'lsd-subject-root')) {
      const existingLocal = await quizRepository.listByUser(uid);
      const legacyBuiltin = existingLocal.filter(
        (q) => !q.parent_quiz_id && q.source_quiz_id === 'builtin:lich-su-dang',
      );
      for (const old of legacyBuiltin) {
        await quizRepository.remove(old.id, { skipSync: true });
        pulledAny = true;
      }
    }

    for (const qDoc of sortedQuizDocs) {
      const data = qDoc.data();
      const quizId = qDoc.id;
      if (pendingDeletedQuizIds.has(quizId)) continue;

      const localQuiz = await quizRepository.findById(quizId);
      const remoteUpdatedAt = String(data.updated_at || '');
      const remoteAttemptCount = Number(data.attempt_count || 0);

      const shouldPullQuiz =
        !pendingRecordIds.has(quizId) &&
        (!localQuiz || remoteUpdatedAt > localQuiz.updated_at);

      if (shouldPullQuiz) {
        const effectiveAttemptCount = pendingIncrementQuizIds.has(quizId)
          ? Math.max(remoteAttemptCount, localQuiz?.attempt_count ?? 0)
          : remoteAttemptCount;
        const quizSet: QuizSet = {
          id: quizId,
          user_id: String(data.user_id || uid),
          title: String(data.title || 'Bộ đề chưa đặt tên'),
          description: typeof data.description === 'string' ? data.description : null,
          visibility: data.visibility,
          timer_mode: data.timer_mode,
          timer_seconds: typeof data.timer_seconds === 'number' ? data.timer_seconds : null,
          timer_expiry_action: data.timer_expiry_action,
          requeue_strategy: data.requeue_strategy,
          tags: Array.isArray(data.tags) ? data.tags : [],
          question_count: Number(data.question_count || 0),
          attempt_count: effectiveAttemptCount,
          cover_image_url: typeof data.cover_image_url === 'string' ? data.cover_image_url : null,
          is_cloned: Boolean(data.is_cloned),
          source_quiz_id: typeof data.source_quiz_id === 'string' ? data.source_quiz_id : null,
          parent_quiz_id: typeof data.parent_quiz_id === 'string' ? data.parent_quiz_id : null,
          sync_status: SyncStatus.SYNCED,
          local_updated_at: String(data.updated_at || new Date().toISOString()),
          created_at: String(data.created_at || new Date().toISOString()),
          updated_at: String(data.updated_at || new Date().toISOString()),
        };
        await quizRepository.upsert(quizSet, { skipSync: true });
        pulledAny = true;
      } else if (
        localQuiz &&
        !pendingIncrementQuizIds.has(quizId) &&
        remoteAttemptCount !== localQuiz.attempt_count
      ) {
        await quizRepository.upsert(
          { ...localQuiz, attempt_count: remoteAttemptCount },
          { skipSync: true },
        );
        pulledAny = true;
      }

      const isParentContainer = sortedQuizDocs.some(
        (other) => other.data().parent_quiz_id === quizId,
      );
      const localQuestions = isParentContainer
        ? []
        : await questionRepository.listByQuizSet(quizId);

      if (!isParentContainer && (shouldPullQuiz || (localQuestions.length === 0 && Number(data.question_count || 0) > 0))) {
        const bundleSnap = await getDoc(
          doc(firestoreDb, 'qizz_quiz_sets', quizId, 'data', 'bundle'),
        ).catch(() => null);

        if (bundleSnap?.exists() && typeof bundleSnap.data()?.payload_json === 'string') {
          const parsed = JSON.parse(bundleSnap.data().payload_json as string) as {
            questions?: Question[];
            answer_options?: AnswerOption[];
            fill_in_blank_answers?: FillInBlankAnswer[];
          };
          const bQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
          const bOptions = Array.isArray(parsed.answer_options) ? parsed.answer_options : [];
          const bFibs = Array.isArray(parsed.fill_in_blank_answers) ? parsed.fill_in_blank_answers : [];

          if (!isTauri()) {
            updateWebDb((db) => {
              for (const q of bQuestions) {
                if (!pendingRecordIds.has(q.id)) db.questions[q.id] = q;
              }
              for (const opt of bOptions) {
                if (!pendingRecordIds.has(opt.id)) db.answer_options[opt.id] = opt;
              }
              for (const fib of bFibs) {
                if (!pendingRecordIds.has(fib.id)) db.fill_in_blank_answers[fib.id] = fib;
              }
            });
          } else {
            for (const q of bQuestions) {
              if (!pendingRecordIds.has(q.id)) {
                await questionRepository.upsertQuestion(q, { skipSync: true });
              }
            }
            for (const opt of bOptions) {
              if (!pendingRecordIds.has(opt.id)) {
                await questionRepository.upsertAnswerOption(opt, { skipSync: true });
              }
            }
            for (const fib of bFibs) {
              if (!pendingRecordIds.has(fib.id)) {
                await questionRepository.upsertFillInBlankAnswer(fib, { skipSync: true });
              }
            }
          }
          if (bQuestions.length > 0) pulledAny = true;
        } else {
          const [qSnap, optSnap, fibSnap] = await Promise.all([
            getDocs(collection(firestoreDb, 'qizz_quiz_sets', quizId, 'questions')),
            getDocs(collection(firestoreDb, 'qizz_quiz_sets', quizId, 'answer_options')),
            getDocs(collection(firestoreDb, 'qizz_quiz_sets', quizId, 'fill_in_blank_answers')),
          ]);

          for (const docItem of qSnap.docs) {
            if (pendingRecordIds.has(docItem.id)) continue;
            const qd = docItem.data();
            const question: Question = {
              id: docItem.id,
              quiz_set_id: quizId,
              type: qd.type,
              order_index: Number(qd.order_index || 0),
              question_text: String(qd.question_text || ''),
              explanation: typeof qd.explanation === 'string' ? qd.explanation : null,
              image_url: typeof qd.image_url === 'string' ? qd.image_url : null,
              created_at: String(qd.created_at || new Date().toISOString()),
              updated_at: String(qd.updated_at || new Date().toISOString()),
            };
            await questionRepository.upsertQuestion(question, { skipSync: true });
            pulledAny = true;
          }

          for (const docItem of optSnap.docs) {
            if (pendingRecordIds.has(docItem.id)) continue;
            const od = docItem.data();
            const option: AnswerOption = {
              id: docItem.id,
              question_id: String(od.question_id),
              option_text: String(od.option_text || ''),
              is_correct: Boolean(od.is_correct),
              order_index: Number(od.order_index || 0),
            };
            await questionRepository.upsertAnswerOption(option, { skipSync: true });
          }

          for (const docItem of fibSnap.docs) {
            if (pendingRecordIds.has(docItem.id)) continue;
            const fd = docItem.data();
            const fib: FillInBlankAnswer = {
              id: docItem.id,
              question_id: String(fd.question_id),
              acceptable_answers: Array.isArray(fd.acceptable_answers) ? fd.acceptable_answers : [],
              is_case_sensitive: Boolean(fd.is_case_sensitive),
            };
            await questionRepository.upsertFillInBlankAnswer(fib, { skipSync: true });
          }
        }
      }
    }

    // 2. Pull user's attempts (track valid attempt IDs so orphan cloud answers cannot crash SQLite FK)
    const knownAttemptIds = new Set<string>(
      (await attemptRepository.listAllAttempts(uid)).map((a) => a.id),
    );
    const referencedQuizIds = new Set<string>();

    const attemptsSnap = await getDocs(
      query(collection(firestoreDb, 'qizz_attempts'), where('user_id', '==', uid)),
    );
    if (!attemptsSnap.empty) {
      pulledAny = true;
    }
    for (const aDoc of attemptsSnap.docs) {
      knownAttemptIds.add(aDoc.id);
      const ad = aDoc.data();
      const qSetId = String(ad.quiz_set_id || '');
      if (qSetId) referencedQuizIds.add(qSetId);
      if (pendingRecordIds.has(aDoc.id)) continue;

      const attempt: QuizAttempt = {
        id: aDoc.id,
        user_id: String(ad.user_id || uid),
        quiz_set_id: qSetId,
        started_at: String(ad.started_at || new Date().toISOString()),
        completed_at: typeof ad.completed_at === 'string' ? ad.completed_at : null,
        score: Number(ad.score || 0),
        correct_count: Number(ad.correct_count || 0),
        total_count: Number(ad.total_count || 0),
        time_spent_seconds: Number(ad.time_spent_seconds || 0),
        requeue_strategy_used: ad.requeue_strategy_used,
      };
      await attemptRepository.upsertAttempt(attempt, { skipSync: true });
    }

    // 3. Pull user's attempt answers safely
    const answersSnap = await getDocs(
      query(collection(firestoreDb, 'qizz_attempt_answers'), where('user_id', '==', uid)),
    );
    for (const ansDoc of answersSnap.docs) {
      if (pendingRecordIds.has(ansDoc.id)) continue;
      const ansData = ansDoc.data();
      const attemptId = String(ansData.attempt_id || '');
      if (!attemptId || !knownAttemptIds.has(attemptId)) continue;

      const answer: AttemptAnswer = {
        id: ansDoc.id,
        attempt_id: attemptId,
        question_id: String(ansData.question_id || ''),
        selected_option_ids: Array.isArray(ansData.selected_option_ids) ? ansData.selected_option_ids : [],
        text_answer: typeof ansData.text_answer === 'string' ? ansData.text_answer : null,
        is_correct: Boolean(ansData.is_correct),
        time_spent_seconds: Number(ansData.time_spent_seconds || 0),
        answered_at: String(ansData.answered_at || new Date().toISOString()),
      };
      try {
        await attemptRepository.upsertAttemptAnswer(answer, { skipSync: true });
      } catch {
        // Ignore orphan or transient SQLite constraint row so SRS pull continues cleanly
      }
    }

    // 4. Pull user's SRS cards (deduplicate by question_id, latest-wins)
    const srsSnap = await getDocs(
      query(collection(firestoreDb, 'qizz_srs_cards'), where('user_id', '==', uid)),
    );
    if (!srsSnap.empty) {
      pulledAny = true;
    }

    const bestRemoteCards = new Map<string, SRSCard>();
    for (const sDoc of srsSnap.docs) {
      const sd = sDoc.data();
      const questionId = String(sd.question_id || '');
      if (!questionId) continue;
      const quizSetId = String(sd.quiz_set_id || '');
      if (quizSetId) referencedQuizIds.add(quizSetId);

      const candidate: SRSCard = {
        id: sDoc.id,
        user_id: String(sd.user_id || uid),
        question_id: questionId,
        quiz_set_id: quizSetId,
        stability: Number(sd.stability || 0),
        difficulty: Number(sd.difficulty || 5),
        elapsed_days: Number(sd.elapsed_days || 0),
        scheduled_days: Number(sd.scheduled_days || 0),
        reps: Number(sd.reps || 0),
        lapses: Number(sd.lapses || 0),
        state: Number(sd.state || 0),
        last_review_at: typeof sd.last_review_at === 'string' ? sd.last_review_at : null,
        next_review_at: String(sd.next_review_at || new Date().toISOString()),
        created_at: String(sd.created_at || new Date().toISOString()),
        updated_at: String(sd.updated_at || new Date().toISOString()),
      };

      const prevBest = bestRemoteCards.get(questionId);
      if (
        !prevBest ||
        candidate.updated_at > prevBest.updated_at ||
        (candidate.updated_at === prevBest.updated_at && candidate.reps > prevBest.reps)
      ) {
        bestRemoteCards.set(questionId, candidate);
      }
    }

    for (const [questionId, remoteCard] of bestRemoteCards.entries()) {
      if (pendingRecordIds.has(remoteCard.id)) continue;
      const localCard = await srsRepository.findByUserAndQuestion(uid, questionId);
      if (localCard && pendingRecordIds.has(localCard.id)) continue;
      if (!localCard || remoteCard.updated_at >= localCard.updated_at) {
        await srsRepository.upsert(remoteCard, { skipSync: true });
      }
    }

    // 5. Cache missing metadata for referenced public/Explore quiz sets so Statistics & titles resolve
    for (const refQuizId of referencedQuizIds) {
      try {
        const localMeta = await quizRepository.findById(refQuizId);
        if (localMeta) continue;
        const remoteSnap = await getDoc(doc(firestoreDb, 'qizz_quiz_sets', refQuizId));
        if (!remoteSnap.exists()) continue;
        const rd = remoteSnap.data();
        await quizRepository.upsert(
          {
            id: refQuizId,
            user_id: String(rd.user_id || ''),
            title: String(rd.title || 'Bộ đề công khai'),
            description: typeof rd.description === 'string' ? rd.description : null,
            visibility: rd.visibility,
            timer_mode: rd.timer_mode,
            timer_seconds: typeof rd.timer_seconds === 'number' ? rd.timer_seconds : null,
            timer_expiry_action: rd.timer_expiry_action,
            requeue_strategy: rd.requeue_strategy,
            tags: Array.isArray(rd.tags) ? rd.tags : [],
            question_count: Number(rd.question_count || 0),
            attempt_count: Number(rd.attempt_count || 0),
            cover_image_url: typeof rd.cover_image_url === 'string' ? rd.cover_image_url : null,
            is_cloned: Boolean(rd.is_cloned),
            source_quiz_id: typeof rd.source_quiz_id === 'string' ? rd.source_quiz_id : null,
            parent_quiz_id: typeof rd.parent_quiz_id === 'string' ? rd.parent_quiz_id : null,
            sync_status: SyncStatus.SYNCED,
            local_updated_at: String(rd.updated_at || new Date().toISOString()),
            created_at: String(rd.created_at || new Date().toISOString()),
            updated_at: String(rd.updated_at || new Date().toISOString()),
          },
          { skipSync: true },
        );
        pulledAny = true;
      } catch {
        // Ignore private/deleted external quiz
      }
    }

    // 6. Pull PK match history from Firestore
    try {
      const pkItems = await pullPKHistoryFromFirestore(uid);
      if (pkItems.length > 0) pulledAny = true;
    } catch {
      // Non-fatal PK history pull failure
    }

    // 7. Idempotently heal any completed attempts missing FSRS cards
    try {
      const backfilled = await reconcileSRSCardsFromAttempts(uid);
      if (backfilled > 0) pulledAny = true;
    } catch {
      // Non-fatal reconciliation failure
    }

    await syncRepository.setMetadata(LAST_SYNC_KEY, new Date().toISOString());
  },

  async getSyncStatus(): Promise<{ pendingCount: number; failedCount: number; lastSyncAt: string | null }> {
    const [pendingCount, failedCount, lastSyncAt] = await Promise.all([
      syncRepository.getPendingCount(),
      syncRepository.getFailedCount(),
      syncRepository.getMetadata(LAST_SYNC_KEY),
    ]);
    return { pendingCount, failedCount, lastSyncAt };
  },
};
