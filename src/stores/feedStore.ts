import { create } from 'zustand';
import {
  collection,
  DocumentData,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  QueryDocumentSnapshot,
  startAfter,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { assertFirebaseConfigured, firestoreDb } from '@/data/firebaseClient';
import { QuizSet, SyncStatus } from '@/types/models';

interface FeedState {
  publicQuizSets: QuizSet[];
  isLoading: boolean;
  error: string | null;
  hasMore: boolean;

  fetchFeed: (reset?: boolean) => Promise<void>;
  removeFromFeed: (quizSetId: string) => void;
  incrementAttemptCount: (quizSetId: string, delta?: number) => void;
  subscribeToRealtimeFeed: () => void;
  unsubscribeRealtimeFeed: () => void;
}

let realtimeUnsubscribe: Unsubscribe | null = null;
let lastDocCursor: QueryDocumentSnapshot<DocumentData> | null = null;
const PAGE_SIZE = 10;
const REALTIME_LIMIT = 30;

function mapFeedDoc(id: string, data: DocumentData): QuizSet {
  return {
    id,
    user_id: String(data.user_id || ''),
    title: String(data.title || 'Untitled Quiz'),
    description: typeof data.description === 'string' ? data.description : null,
    visibility: data.visibility,
    timer_mode: data.timer_mode,
    timer_seconds: typeof data.timer_seconds === 'number' ? data.timer_seconds : null,
    timer_expiry_action: data.timer_expiry_action,
    requeue_strategy: data.requeue_strategy,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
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
  };
}

export const useFeedStore = create<FeedState>((set, get) => ({
  publicQuizSets: [],
  isLoading: false,
  error: null,
  hasMore: true,

  async fetchFeed(reset = false) {
    try {
      assertFirebaseConfigured();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Firebase chưa được cấu hình', isLoading: false });
      return;
    }

    set({ isLoading: true, error: null });

    try {
      if (reset) {
        lastDocCursor = null;
      }

      const currentList = reset ? [] : get().publicQuizSets;
      const baseRef = collection(firestoreDb, 'qizz_quiz_sets');
      const q =
        !reset && lastDocCursor
          ? query(
              baseRef,
              where('visibility', '==', 'public'),
              orderBy('created_at', 'desc'),
              startAfter(lastDocCursor),
              limit(PAGE_SIZE + 1),
            )
          : query(
              baseRef,
              where('visibility', '==', 'public'),
              orderBy('created_at', 'desc'),
              limit(PAGE_SIZE + 1),
            );

      const snapshot =
        typeof navigator === 'undefined' || navigator.onLine
          ? await getDocsFromServer(q).catch(() => getDocs(q))
          : await getDocs(q);
      const hasMore = snapshot.docs.length > PAGE_SIZE;
      const slicedDocs = hasMore ? snapshot.docs.slice(0, PAGE_SIZE) : snapshot.docs;
      if (slicedDocs.length > 0) {
        lastDocCursor = slicedDocs[slicedDocs.length - 1];
      }

      const paginatedResults = slicedDocs.map((d) => mapFeedDoc(d.id, d.data()));
      const merged = reset
        ? paginatedResults
        : [
            ...currentList,
            ...paginatedResults.filter((item) => !currentList.some((existing) => existing.id === item.id)),
          ];

      set({
        publicQuizSets: merged,
        hasMore,
        isLoading: false,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Không thể tải danh sách bộ đề công khai',
        isLoading: false,
      });
    }
  },

  removeFromFeed(quizSetId: string) {
    set((state) => ({
      publicQuizSets: state.publicQuizSets.filter((q) => q.id !== quizSetId),
    }));
  },

  incrementAttemptCount(quizSetId: string, delta = 1) {
    set((state) => ({
      publicQuizSets: state.publicQuizSets.map((q) =>
        q.id === quizSetId ? { ...q, attempt_count: q.attempt_count + delta } : q,
      ),
    }));
  },

  subscribeToRealtimeFeed() {
    try {
      assertFirebaseConfigured();
    } catch {
      return;
    }

    if (realtimeUnsubscribe) {
      return;
    }

    const q = query(
      collection(firestoreDb, 'qizz_quiz_sets'),
      where('visibility', '==', 'public'),
      orderBy('created_at', 'desc'),
      limit(REALTIME_LIMIT),
    );

    realtimeUnsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => mapFeedDoc(d.id, d.data()));
        const removedIds = new Set(
          snapshot
            .docChanges()
            .filter((change) => change.type === 'removed')
            .map((change) => change.doc.id),
        );
        const oldestRealtimeCreatedAt =
          docs.length >= REALTIME_LIMIT ? (docs[docs.length - 1]?.created_at ?? null) : null;

        set((state) => {
          const existingTail =
            oldestRealtimeCreatedAt === null
              ? []
              : state.publicQuizSets.filter(
                  (existing) =>
                    !docs.some((d) => d.id === existing.id) &&
                    !removedIds.has(existing.id) &&
                    existing.created_at < oldestRealtimeCreatedAt,
                );
          return {
            publicQuizSets: [...docs, ...existingTail],
          };
        });
      },
      () => {
        // Ignore transient realtime feed errors
      },
    );
  },

  unsubscribeRealtimeFeed() {
    if (realtimeUnsubscribe) {
      realtimeUnsubscribe();
      realtimeUnsubscribe = null;
    }
  },
}));
