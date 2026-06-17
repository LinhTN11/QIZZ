import { assertSupabaseConfigured, supabase } from '@/data/supabaseClient';
import { QuizSet } from '@/types/models';

export async function searchPublicQuizSets(query: string, limit: number = 20): Promise<QuizSet[]> {
  assertSupabaseConfigured();

  if (!query.trim()) {
    return [];
  }

  const { data, error } = await supabase.rpc('search_quiz_sets', {
    search_query: query,
    result_limit: limit,
  });

  if (error) {
    throw new Error(error.message || 'Failed to search public quiz sets');
  }

  return (data || []) as QuizSet[];
}
