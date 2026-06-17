CREATE OR REPLACE FUNCTION public.search_quiz_sets(
  search_query TEXT,
  result_limit INTEGER DEFAULT 20
)
RETURNS SETOF public.quiz_sets
LANGUAGE sql STABLE
AS $$
  SELECT *
  FROM public.quiz_sets
  WHERE visibility = 'public'
    AND (
      title % search_query
      OR search_query <% ANY(tags)
      OR EXISTS (
        SELECT 1 FROM public.profiles
        WHERE profiles.id = quiz_sets.user_id
          AND profiles.display_name % search_query
      )
    )
  ORDER BY similarity(title, search_query) DESC
  LIMIT result_limit;
$$;

CREATE OR REPLACE FUNCTION public.generate_share_code(p_quiz_set_id UUID)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_code TEXT;
  v_exists BOOLEAN;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.quiz_sets
    WHERE id = p_quiz_set_id AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  LOOP
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    SELECT EXISTS(SELECT 1 FROM public.share_codes WHERE code = v_code) INTO v_exists;
    EXIT WHEN NOT v_exists;
  END LOOP;

  INSERT INTO public.share_codes (quiz_set_id, code)
  VALUES (p_quiz_set_id, v_code);

  RETURN v_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_share_code(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
  v_share_code RECORD;
BEGIN
  SELECT * INTO v_share_code
  FROM public.share_codes
  WHERE code = upper(p_code) AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or inactive share code';
  END IF;

  IF v_share_code.max_uses IS NOT NULL AND v_share_code.use_count >= v_share_code.max_uses THEN
    RAISE EXCEPTION 'Share code has reached maximum uses';
  END IF;

  IF v_share_code.expires_at IS NOT NULL AND v_share_code.expires_at < NOW() THEN
    RAISE EXCEPTION 'Share code has expired';
  END IF;

  UPDATE public.share_codes
  SET use_count = use_count + 1
  WHERE id = v_share_code.id;

  RETURN v_share_code.quiz_set_id;
END;
$$;
