CREATE OR REPLACE FUNCTION public.refresh_my_badges() RETURNS TABLE(badge_id uuid, name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE _me uuid := auth.uid(); _reach jsonb;
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() THEN RETURN; END IF;
  SELECT COALESCE(jsonb_object_agg(r.rule, COALESCE(public.badge_progress(_me, r.rule), 0)), '{}'::jsonb) INTO _reach
    FROM (SELECT DISTINCT b.rule FROM public.badges b WHERE b.rule IS NOT NULL) r;
  DELETE FROM public.member_badges m USING public.badges b
    WHERE m.user_id = _me AND m.awarded_by IS NULL AND b.id = m.badge_id AND b.rule IS NOT NULL
      AND COALESCE((_reach ->> b.rule)::integer, 0) < b.threshold;
  RETURN QUERY
    WITH added AS (
      INSERT INTO public.member_badges (user_id, badge_id)
      SELECT _me, b.id FROM public.badges b WHERE b.rule IS NOT NULL AND COALESCE((_reach ->> b.rule)::integer, 0) >= b.threshold
      ON CONFLICT DO NOTHING RETURNING member_badges.badge_id)
    SELECT b.id, b.name FROM added a JOIN public.badges b ON b.id = a.badge_id;
END $$;