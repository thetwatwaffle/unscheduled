CREATE TABLE public.waffle_dash_progress (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  races_finished integer NOT NULL DEFAULT 0 CHECK (races_finished >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.waffle_dash_progress FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.waffle_dash_progress TO authenticated;
GRANT ALL ON public.waffle_dash_progress TO service_role;
ALTER TABLE public.waffle_dash_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their own Waffle Dash progress" ON public.waffle_dash_progress FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active Waffle Dash progress sessions" ON public.waffle_dash_progress AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

-- Counts one finished race for the caller. Browser-reported, so it gates a cosmetic unlock only.
CREATE FUNCTION public.record_waffle_dash_race() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF public.current_session_is_view_as() THEN
    RETURN jsonb_build_object('status', 'view_as');
  END IF;
  INSERT INTO public.waffle_dash_progress AS p (user_id, races_finished) VALUES (auth.uid(), 1)
  ON CONFLICT (user_id) DO UPDATE SET races_finished = LEAST(p.races_finished + 1, 1000000), updated_at = now()
  RETURNING p.races_finished INTO _count;
  RETURN jsonb_build_object('status', 'counted', 'races_finished', _count);
END $$;
REVOKE EXECUTE ON FUNCTION public.record_waffle_dash_race() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_waffle_dash_race() TO authenticated;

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
  -- Mirrors the playable ids in src/games/waffle-dash/characters.ts.
  IF _track_id IS DISTINCT FROM 'breakfast-table' OR _character_id IS NULL OR _character_id <> ALL (ARRAY[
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