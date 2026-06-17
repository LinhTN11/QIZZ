-- Migration: Direct Play RLS policies
-- Allow any authenticated user to insert attempts on public quizzes
-- Allow quiz owners to read all attempts for their quizzes

-- 1. Allow any authenticated user to INSERT quiz_attempts for public quizzes
CREATE POLICY "quiz_attempts_insert_public" ON public.quiz_attempts
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (
      SELECT 1 FROM public.quiz_sets
      WHERE quiz_sets.id = quiz_attempts.quiz_set_id
        AND quiz_sets.visibility = 'public'
    )
  );

-- 2. Allow quiz owner to READ all attempts for their quizzes (leaderboard)
CREATE POLICY "quiz_attempts_owner_read_all" ON public.quiz_attempts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sets
      WHERE quiz_sets.id = quiz_attempts.quiz_set_id
        AND quiz_sets.user_id = auth.uid()
    )
  );

-- 3. Allow any authenticated user to INSERT attempt_answers for their own attempts
CREATE POLICY "attempt_answers_insert_own" ON public.attempt_answers
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.quiz_attempts
      WHERE quiz_attempts.id = attempt_answers.attempt_id
        AND quiz_attempts.user_id = auth.uid()
    )
  );

-- 4. Allow quiz owner to READ attempt_answers for attempts on their quizzes
CREATE POLICY "attempt_answers_owner_read" ON public.attempt_answers
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.quiz_attempts qa
      JOIN public.quiz_sets qs ON qs.id = qa.quiz_set_id
      WHERE qa.id = attempt_answers.attempt_id
        AND qs.user_id = auth.uid()
    )
  );
