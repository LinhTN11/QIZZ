import { create } from 'zustand';
import { QuizSet } from '@/types/models';
import { assertSupabaseConfigured, supabase } from '@/data/supabaseClient';
import { RealtimeChannel } from '@supabase/supabase-js';

interface FeedState {
  publicQuizSets: QuizSet[];
  isLoading: boolean;
  error: string | null;
  hasMore: boolean;
  
  fetchFeed: (reset?: boolean) => Promise<void>;
  removeFromFeed: (quizSetId: string) => void;
  subscribeToRealtimeFeed: () => void;
  unsubscribeRealtimeFeed: () => void;
}

let realtimeChannel: RealtimeChannel | null = null;
const PAGE_SIZE = 10;

export const useFeedStore = create<FeedState>((set, get) => ({
  publicQuizSets: [],
  isLoading: false,
  error: null,
  hasMore: true,

  async fetchFeed(reset = false) {
    try {
      assertSupabaseConfigured();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Supabase not configured', isLoading: false });
      return;
    }

    set({ isLoading: true, error: null });

    try {
      const currentList = reset ? [] : get().publicQuizSets;
      let query = supabase
        .from('quiz_sets')
        .select('*')
        .eq('visibility', 'public')
        .order('created_at', { ascending: false });

      // Cursor pagination: filter by created_at less than the last item's created_at
      if (!reset && currentList.length > 0) {
        const lastItem = currentList[currentList.length - 1];
        query = query.lt('created_at', lastItem.created_at);
      }

      // Fetch PAGE_SIZE + 1 to determine if there are more items
      const { data, error } = await query.limit(PAGE_SIZE + 1);

      if (error) {
        throw error;
      }

      const results = (data || []) as QuizSet[];
      const hasMore = results.length > PAGE_SIZE;
      const paginatedResults = hasMore ? results.slice(0, PAGE_SIZE) : results;

      set({
        publicQuizSets: reset ? paginatedResults : [...currentList, ...paginatedResults],
        hasMore,
        isLoading: false,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to fetch public feed',
        isLoading: false,
      });
    }
  },

  removeFromFeed(quizSetId: string) {
    set((state) => ({
      publicQuizSets: state.publicQuizSets.filter((q) => q.id !== quizSetId),
    }));
  },

  subscribeToRealtimeFeed() {
    try {
      assertSupabaseConfigured();
    } catch {
      return; // Silently skip if Supabase is not configured
    }

    if (realtimeChannel) {
      return; // Already subscribed
    }

    realtimeChannel = supabase
      .channel('public-quiz-feed-realtime')
      .on(
        'postgres_changes',
        {
          event: '*', // Listen to INSERT, UPDATE, and DELETE events
          schema: 'public',
          table: 'quiz_sets',
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newQuiz = payload.new as QuizSet;
            if (newQuiz.visibility === 'public') {
              set((state) => {
                if (state.publicQuizSets.some((q) => q.id === newQuiz.id)) {
                  return state;
                }
                return {
                  publicQuizSets: [newQuiz, ...state.publicQuizSets],
                };
              });
            }
          } else if (payload.eventType === 'UPDATE') {
            const updatedQuiz = payload.new as QuizSet;
            set((state) => {
              const index = state.publicQuizSets.findIndex((q) => q.id === updatedQuiz.id);
              const isPublic = updatedQuiz.visibility === 'public';

              if (isPublic) {
                if (index >= 0) {
                  const updatedList = [...state.publicQuizSets];
                  updatedList[index] = updatedQuiz;
                  return { publicQuizSets: updatedList };
                } else {
                  return { publicQuizSets: [updatedQuiz, ...state.publicQuizSets] };
                }
              } else {
                if (index >= 0) {
                  return { publicQuizSets: state.publicQuizSets.filter((q) => q.id !== updatedQuiz.id) };
                }
              }
              return state;
            });
          } else if (payload.eventType === 'DELETE') {
            const oldId = payload.old?.id;
            if (oldId) {
              set((state) => {
                if (state.publicQuizSets.some((q) => q.id === oldId)) {
                  return { publicQuizSets: state.publicQuizSets.filter((q) => q.id !== oldId) };
                }
                return state;
              });
            }
          }
        }
      )
      .subscribe();
  },

  unsubscribeRealtimeFeed() {
    if (realtimeChannel) {
      void supabase.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
  },
}));
