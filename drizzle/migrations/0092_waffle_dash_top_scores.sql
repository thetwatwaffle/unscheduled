-- Top 10 Waffle Dash times for one track: each member's fastest run on that track, fastest first.
-- Times are browser-reported personal bests, not verified competition results.
CREATE OR REPLACE FUNCTION public.waffle_dash_top_scores(_track_id text)
RETURNS TABLE (rank integer, display_name text, character_id text, best_time_ms integer, achieved_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  -- Mirrors the track ids in src/games/waffle-dash/tracks.ts.
  IF _track_id IS NULL OR _track_id <> ALL (ARRAY['breakfast-table', 'the-internet']) THEN
    RAISE EXCEPTION 'Unknown track.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  WITH best AS (
    SELECT DISTINCT ON (r.user_id) r.user_id, r.character_id, r.best_time_ms, r.achieved_at
      FROM public.waffle_dash_records r
     WHERE r.track_id = _track_id
     ORDER BY r.user_id, r.best_time_ms, r.achieved_at
  )
  SELECT (row_number() OVER (ORDER BY b.best_time_ms, b.achieved_at, b.user_id))::integer,
         mp.display_name, b.character_id, b.best_time_ms, b.achieved_at
    FROM best b
    JOIN public.member_profiles mp ON mp.user_id = b.user_id
   ORDER BY b.best_time_ms, b.achieved_at, b.user_id
   LIMIT 10;
END $$;
REVOKE EXECUTE ON FUNCTION public.waffle_dash_top_scores(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waffle_dash_top_scores(text) TO authenticated;