ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answer_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fill_in_blank_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempt_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.srs_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.srs_review_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "profiles_select_all" ON public.profiles
  FOR SELECT USING (true);

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "quiz_sets_owner_all" ON public.quiz_sets
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "quiz_sets_public_read" ON public.quiz_sets
  FOR SELECT USING (visibility = 'public');

CREATE POLICY "questions_owner_all" ON public.questions
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sets
      WHERE quiz_sets.id = questions.quiz_set_id
        AND quiz_sets.user_id = auth.uid()
    )
  );

CREATE POLICY "questions_public_read" ON public.questions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sets
      WHERE quiz_sets.id = questions.quiz_set_id
        AND quiz_sets.visibility = 'public'
    )
  );

CREATE POLICY "answer_options_owner_all" ON public.answer_options
  FOR ALL USING (
    EXISTS (
      SELECT 1
      FROM public.questions
      JOIN public.quiz_sets ON quiz_sets.id = questions.quiz_set_id
      WHERE questions.id = answer_options.question_id
        AND quiz_sets.user_id = auth.uid()
    )
  );

CREATE POLICY "answer_options_public_read" ON public.answer_options
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM public.questions
      JOIN public.quiz_sets ON quiz_sets.id = questions.quiz_set_id
      WHERE questions.id = answer_options.question_id
        AND quiz_sets.visibility = 'public'
    )
  );

CREATE POLICY "fill_blank_owner_all" ON public.fill_in_blank_answers
  FOR ALL USING (
    EXISTS (
      SELECT 1
      FROM public.questions
      JOIN public.quiz_sets ON quiz_sets.id = questions.quiz_set_id
      WHERE questions.id = fill_in_blank_answers.question_id
        AND quiz_sets.user_id = auth.uid()
    )
  );

CREATE POLICY "fill_blank_public_read" ON public.fill_in_blank_answers
  FOR SELECT USING (
    EXISTS (
      SELECT 1
      FROM public.questions
      JOIN public.quiz_sets ON quiz_sets.id = questions.quiz_set_id
      WHERE questions.id = fill_in_blank_answers.question_id
        AND quiz_sets.visibility = 'public'
    )
  );

CREATE POLICY "share_codes_owner_manage" ON public.share_codes
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sets
      WHERE quiz_sets.id = share_codes.quiz_set_id
        AND quiz_sets.user_id = auth.uid()
    )
  );

CREATE POLICY "share_codes_anyone_lookup" ON public.share_codes
  FOR SELECT USING (is_active = true);

CREATE POLICY "quiz_attempts_owner_only" ON public.quiz_attempts
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "attempt_answers_owner_only" ON public.attempt_answers
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.quiz_attempts
      WHERE quiz_attempts.id = attempt_answers.attempt_id
        AND quiz_attempts.user_id = auth.uid()
    )
  );

CREATE POLICY "srs_cards_owner_only" ON public.srs_cards
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "srs_review_logs_owner_only" ON public.srs_review_logs
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.srs_cards
      WHERE srs_cards.id = srs_review_logs.card_id
        AND srs_cards.user_id = auth.uid()
    )
  );
