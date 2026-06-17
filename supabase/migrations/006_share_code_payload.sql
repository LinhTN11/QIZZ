-- Fetch all data needed to clone a shared quiz through the share code itself.
-- This avoids requiring direct RLS read access to private quiz tables.
CREATE OR REPLACE FUNCTION public.redeem_share_code_payload(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_share_code RECORD;
  v_payload JSONB;
BEGIN
  SELECT * INTO v_share_code
  FROM public.share_codes
  WHERE code = upper(trim(p_code)) AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive share code';
  END IF;

  IF v_share_code.max_uses IS NOT NULL AND v_share_code.use_count >= v_share_code.max_uses THEN
    RAISE EXCEPTION 'Share code has reached maximum uses';
  END IF;

  IF v_share_code.expires_at IS NOT NULL AND v_share_code.expires_at < NOW() THEN
    RAISE EXCEPTION 'Share code has expired';
  END IF;

  SELECT jsonb_build_object(
    'quiz_set',
    to_jsonb(qs),
    'questions',
    COALESCE(
      (
        SELECT jsonb_agg(to_jsonb(q) ORDER BY q.order_index ASC)
        FROM public.questions q
        WHERE q.quiz_set_id = qs.id
      ),
      '[]'::jsonb
    ),
    'answer_options',
    COALESCE(
      (
        SELECT jsonb_agg(to_jsonb(ao) ORDER BY ao.order_index ASC)
        FROM public.answer_options ao
        JOIN public.questions q ON q.id = ao.question_id
        WHERE q.quiz_set_id = qs.id
      ),
      '[]'::jsonb
    ),
    'fill_in_blank_answers',
    COALESCE(
      (
        SELECT jsonb_agg(to_jsonb(fib))
        FROM public.fill_in_blank_answers fib
        JOIN public.questions q ON q.id = fib.question_id
        WHERE q.quiz_set_id = qs.id
      ),
      '[]'::jsonb
    )
  )
  INTO v_payload
  FROM public.quiz_sets qs
  WHERE qs.id = v_share_code.quiz_set_id;

  IF v_payload IS NULL THEN
    RAISE EXCEPTION 'No quiz set found for this share code';
  END IF;

  UPDATE public.share_codes
  SET use_count = use_count + 1
  WHERE id = v_share_code.id;

  RETURN v_payload;
END;
$$;
