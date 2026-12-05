import { create } from 'zustand';
import { SRSCard, SRSRating, SRSReviewLog } from '@/types/models';
import { srsRepository } from '@/data/repositories/srsRepository';
import { reviewCard } from '@/engines/fsrsEngine';
import { queueSyncOperation, toSyncPayload } from '@/data/syncQueue';

interface SRSState {
  dueCards: SRSCard[];
  allCards: SRSCard[];
  dueCount: number;
  isLoading: boolean;
  error: string | null;

  fetchDueCards: (userId: string, options?: { silent?: boolean }) => Promise<void>;
  fetchAllCards: (userId: string, options?: { silent?: boolean }) => Promise<void>;
  submitReview: (userId: string, card: SRSCard, rating: SRSRating) => Promise<void>;
}

export const useSRSStore = create<SRSState>((set, get) => ({
  dueCards: [],
  allCards: [],
  dueCount: 0,
  isLoading: false,
  error: null,

  async fetchDueCards(userId: string, options?: { silent?: boolean }) {
    const silent = Boolean(options?.silent);
    if (!silent) {
      set({ isLoading: true, error: null });
    }
    try {
      const nowIso = new Date().toISOString();
      const dueCards = await srsRepository.listDue(userId, nowIso);
      set((state) => ({
        dueCards,
        dueCount: dueCards.length,
        isLoading: silent ? state.isLoading : false,
      }));
    } catch (err) {
      set((state) => ({
        error: err instanceof Error ? err.message : 'Failed to fetch due cards',
        isLoading: silent ? state.isLoading : false,
      }));
    }
  },

  async fetchAllCards(userId: string, options?: { silent?: boolean }) {
    const silent = Boolean(options?.silent);
    if (!silent) {
      set({ isLoading: true, error: null });
    }
    try {
      const allCards = await srsRepository.listAll(userId);
      set((state) => ({
        allCards,
        isLoading: silent ? state.isLoading : false,
      }));
    } catch (err) {
      set((state) => ({
        error: err instanceof Error ? err.message : 'Failed to fetch all cards',
        isLoading: silent ? state.isLoading : false,
      }));
    }
  },

  async submitReview(userId: string, card: SRSCard, rating: SRSRating) {
    set({ isLoading: true, error: null });
    try {
      const now = new Date();
      const { updatedCard, reviewLog } = reviewCard(card, rating, now);

      // 1. Save updated card locally in SQLite (this automatically enqueues a sync operation for srs_cards)
      await srsRepository.upsert(updatedCard);

      // 2. Enqueue sync operation for srs_review_logs directly to Supabase
      await queueSyncOperation({
        tableName: 'srs_review_logs',
        recordId: reviewLog.id,
        operation: 'INSERT',
        payload: toSyncPayload(reviewLog),
      });

      // 3. Reload lists
      const nowIso = now.toISOString();
      const dueCards = await srsRepository.listDue(userId, nowIso);
      const allCards = await srsRepository.listAll(userId);
      set({ dueCards, allCards, dueCount: dueCards.length, isLoading: false });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('qizz:data-synced'));
        window.dispatchEvent(new CustomEvent('qizz:sync-requested'));
      }
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to submit card review', isLoading: false });
    }
  },
}));
