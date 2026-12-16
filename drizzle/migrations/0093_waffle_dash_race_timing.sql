-- The site's own note of when a member's race began, so a saved time can be compared with real elapsed time.
CREATE TABLE public.waffle_dash_race_starts (
  race_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id text NOT NULL CHECK (track_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  submitted_time_ms integer CHECK (submitted_time_ms IS NULL OR submitted_time_ms BETWEEN 1 AND 600000)
);
CREATE INDEX waffle_dash_race_starts_user_idx ON public.waffle_dash_race_starts (user_id, started_at DESC);
-- Reached only through the two functions below: no browser role may read or write it.
REVOKE ALL ON public.waffle_dash_race_starts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.waffle_dash_race_starts TO service_role;
ALTER TABLE public.waffle_dash_race_starts ENABLE ROW LEVEL SECURITY;

-- Fastest time the rules allow on a track: 42 s clean run minus 1.1 s for every boost pickup on the course.
-- Mirrors minPossibleMs in src/games/waffle-dash/records.ts.
CREATE FUNCTION public.waffle_dash_min_time_ms(_track_id text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE _track_id WHEN 'breakfast-table' THEN 34300 WHEN 'the-internet' THEN 32100 END
$$;
REVOKE EXECUTE ON FUNCTION public.waffle_dash_min_time_ms(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.start_waffle_dash_race(_track_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _race uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF public.current_session_is_view_as() THEN
    RETURN jsonb_build_object('status', 'view_as');
  END IF;
  IF _track_id IS NULL OR public.waffle_dash_min_time_ms(_track_id) IS NULL THEN
    RAISE EXCEPTION 'Unknown track.' USING ERRCODE = '22023';
  END IF;
  -- Keep the list small: drop the caller's stale starts, then all but their four newest.
  DELETE FROM public.waffle_dash_race_starts s
   WHERE s.user_id = auth.uid() AND s.started_at < clock_timestamp() - interval '2 hours';
  DELETE FROM public.waffle_dash_race_starts s
   WHERE s.user_id = auth.uid() AND s.race_id NOT IN (
     SELECT k.race_id FROM public.waffle_dash_race_starts k
      WHERE k.user_id = auth.uid() ORDER BY k.started_at DESC LIMIT 4);
  INSERT INTO public.waffle_dash_race_starts (user_id, track_id) VALUES (auth.uid(), _track_id)
  RETURNING race_id INTO _race;
  RETURN jsonb_build_object('status', 'started', 'race_id', _race);
END $$;
REVOKE EXECUTE ON FUNCTION public.start_waffle_dash_race(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_waffle_dash_race(text) TO authenticated;

-- Saves a run only when the site timed it: the race must have been started by the caller on this track,
-- the claimed time cannot exceed the real time since that start, and it cannot beat the track's fastest possible time.
CREATE FUNCTION public.record_waffle_dash_run(_track_id text, _character_id text, _time_ms integer, _race_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _best integer; _improved boolean; _start public.waffle_dash_race_starts%ROWTYPE;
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
  IF _time_ms < public.waffle_dash_min_time_ms(_track_id) THEN
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
  SELECT * INTO _start FROM public.waffle_dash_race_starts s
   WHERE s.race_id = _race_id AND s.user_id = auth.uid() AND s.track_id = _track_id
   FOR UPDATE;
  IF NOT FOUND
     OR (_start.submitted_time_ms IS NOT NULL AND _start.submitted_time_ms <> _time_ms)
     -- The countdown and the finish pause run before and after the race clock, so an honest run always has spare time.
     OR EXTRACT(EPOCH FROM clock_timestamp() - _start.started_at) * 1000 < _time_ms THEN
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
  -- One time per race; sending the same time again (a retry) is harmless.
  UPDATE public.waffle_dash_race_starts s SET submitted_time_ms = _time_ms WHERE s.race_id = _race_id;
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
REVOKE EXECUTE ON FUNCTION public.record_waffle_dash_run(text, text, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_waffle_dash_run(text, text, integer, uuid) TO authenticated;

-- The published game still calls this older form. It stays until the timed version is published,
-- and from now on it also refuses times faster than the track allows.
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
  IF _track_id IS NULL OR _track_id <> ALL (ARRAY['breakfast-table', 'the-internet'])
     OR _character_id IS NULL OR _character_id <> ALL (ARRAY[
    'classic-waffle', 'kryptic', 'rasta-scientist', 'waffle-professor', 'funky-skunky', 'tentacle-wizard', 'masked-operative',
    'grey-alien', 'dj-speaker', 'straw-hat', 'thinklikeh20', 'syrup', 'joe-b', 'nymphmare', 'santa-waffle']) THEN
    RAISE EXCEPTION 'Unknown track or character.' USING ERRCODE = '22023';
  END IF;
  IF _character_id = 'santa-waffle' AND COALESCE((SELECT p.races_finished FROM public.waffle_dash_progress p WHERE p.user_id = auth.uid()), 0) < 5 THEN
    RAISE EXCEPTION 'Character is locked.' USING ERRCODE = '42501';
  END IF;
  IF _time_ms IS NULL OR _time_ms < public.waffle_dash_min_time_ms(_track_id) OR _time_ms > 60000 THEN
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
COMMENT ON FUNCTION public.record_waffle_dash_run(text, text, integer) IS 'DEPRECATED: replaced by the four-argument form that requires a race start; remove once the timed game is published.';
REVOKE EXECUTE ON FUNCTION public.record_waffle_dash_run(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_waffle_dash_run(text, text, integer) TO authenticated;