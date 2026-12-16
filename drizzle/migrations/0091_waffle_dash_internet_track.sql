CREATE OR REPLACE FUNCTION public.record_waffle_dash_run(_track_id text, _character_id text, _time_ms integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _best integer; _improved boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF public.current_session_is_view_as() THEN
    RETURN jsonb_build_object('status', 'view_as');
  END IF;
  -- Mirrors the track ids in src/games/waffle-dash/tracks.ts and the playable ids in characters.ts.
  IF _track_id IS NULL OR _track_id <> ALL (ARRAY['breakfast-table', 'the-internet'])
     OR _character_id IS NULL OR _character_id <> ALL (ARRAY[
    'classic-waffle', 'kryptic', 'rasta-scientist', 'waffle-professor', 'funky-skunky', 'tentacle-wizard', 'masked-operative',
    'grey-alien', 'dj-speaker', 'straw-hat', 'thinklikeh20', 'syrup', 'joe-b', 'nymphmare', 'santa-waffle']) THEN
    RAISE EXCEPTION 'Unknown track or character.' USING ERRCODE = '22023';
  END IF;
  -- Mirrors SECRET_UNLOCK_RACES in characters.ts.
  IF _character_id = 'santa-waffle' AND COALESCE((SELECT p.races_finished FROM public.waffle_dash_progress p WHERE p.user_id = auth.uid()), 0) < 5 THEN
    RAISE EXCEPTION 'Character is locked.' USING ERRCODE = '42501';
  END IF;
  IF _time_ms IS NULL OR _time_ms < 1 OR _time_ms > 60000 THEN
    RAISE EXCEPTION 'Invalid run time.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.waffle_dash_records AS r (user_id, track_id, character_id, best_time_ms)
  VALUES (auth.uid(), _track_id, _character_id, _time_ms)
  ON CONFLICT (user_id, track_id, character_id) DO UPDATE
    SET best_time_ms = EXCLUDED.best_time_ms, achieved_at = now(), updated_at = now()
    WHERE EXCLUDED.best_time_ms < r.best_time_ms
  RETURNING r.best_time_ms INTO _best;
  _improved := FOUND;
  IF NOT _improved THEN
    SELECT r.best_time_ms INTO _best FROM public.waffle_dash_records r
     WHERE r.user_id = auth.uid() AND r.track_id = _track_id AND r.character_id = _character_id;
  END IF;
  RETURN jsonb_build_object('status', CASE WHEN _improved THEN 'saved' ELSE 'kept' END, 'best_time_ms', _best);
END $$;
REVOKE EXECUTE ON FUNCTION public.record_waffle_dash_run(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_waffle_dash_run(text, text, integer) TO authenticated;