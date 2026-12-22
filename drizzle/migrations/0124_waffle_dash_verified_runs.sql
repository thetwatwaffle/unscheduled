ALTER TABLE public.waffle_dash_race_starts ADD COLUMN IF NOT EXISTS verified_time_ms integer;

-- Called only by the site's server after it replayed the member's recorded race through the game rules.
CREATE OR REPLACE FUNCTION public.attest_waffle_dash_run(_race_id uuid, _user_id uuid, _track_id text, _time_ms integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _start public.waffle_dash_race_starts%ROWTYPE; _count integer;
BEGIN
  IF _race_id IS NULL OR _user_id IS NULL OR _time_ms IS NULL
     OR public.waffle_dash_min_time_ms(_track_id) IS NULL
     OR _time_ms < public.waffle_dash_min_time_ms(_track_id) OR _time_ms > 60000 THEN
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
  SELECT * INTO _start FROM public.waffle_dash_race_starts s
   WHERE s.race_id = _race_id AND s.user_id = _user_id AND s.track_id = _track_id
   FOR UPDATE;
  IF NOT FOUND
     OR _start.started_at < clock_timestamp() - interval '2 hours'
     OR (_start.verified_time_ms IS NOT NULL AND _start.verified_time_ms <> _time_ms)
     -- A race cannot be handed in sooner than it takes to run it.
     OR EXTRACT(EPOCH FROM clock_timestamp() - _start.started_at) * 1000 < _time_ms THEN
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
  UPDATE public.waffle_dash_race_starts s
     SET verified_time_ms = _time_ms, counted_at = COALESCE(s.counted_at, clock_timestamp())
   WHERE s.race_id = _race_id;
  IF _start.counted_at IS NULL THEN
    INSERT INTO public.waffle_dash_progress AS p (user_id, races_finished) VALUES (_user_id, 1)
    ON CONFLICT (user_id) DO UPDATE SET races_finished = LEAST(p.races_finished + 1, 1000000), updated_at = now()
    RETURNING p.races_finished INTO _count;
  ELSE
    SELECT COALESCE((SELECT p.races_finished FROM public.waffle_dash_progress p WHERE p.user_id = _user_id), 0) INTO _count;
  END IF;
  RETURN jsonb_build_object('status', 'verified', 'races_finished', _count);
END $function$;
REVOKE ALL ON FUNCTION public.attest_waffle_dash_run(uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attest_waffle_dash_run(uuid, uuid, text, integer) TO service_role;

-- Races are counted only by attest_waffle_dash_run now. Kept so older open pages get a harmless answer.
CREATE OR REPLACE FUNCTION public.record_waffle_dash_race()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF public.current_session_is_view_as() THEN
    RETURN jsonb_build_object('status', 'view_as');
  END IF;
  RETURN jsonb_build_object('status', 'not_counted',
    'races_finished', COALESCE((SELECT p.races_finished FROM public.waffle_dash_progress p WHERE p.user_id = auth.uid()), 0));
END $function$;

CREATE OR REPLACE FUNCTION public.record_waffle_dash_run(_track_id text, _character_id text, _time_ms integer, _race_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
    'grey-alien', 'dj-speaker', 'straw-hat', 'thinklikeh20', 'syrup', 'joe-b', 'nymphmare', 'crusader', 'santa-waffle']) THEN
    RAISE EXCEPTION 'Unknown track or character.' USING ERRCODE = '22023';
  END IF;
  -- Mirrors SECRET_UNLOCK_RACES and Santa's December/January season in characters.ts.
  IF _character_id = 'santa-waffle' AND (EXTRACT(MONTH FROM now()) NOT IN (12, 1)
     OR COALESCE((SELECT p.races_finished FROM public.waffle_dash_progress p WHERE p.user_id = auth.uid()), 0) < 5) THEN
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
     -- Only the time the site worked out by replaying this race may be saved.
     OR _start.verified_time_ms IS NULL OR _start.verified_time_ms <> _time_ms
     OR (_start.submitted_time_ms IS NOT NULL AND _start.submitted_time_ms <> _time_ms)
     OR EXTRACT(EPOCH FROM clock_timestamp() - _start.started_at) * 1000 < _time_ms THEN
    RETURN jsonb_build_object('status', 'rejected');
  END IF;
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
END $function$;