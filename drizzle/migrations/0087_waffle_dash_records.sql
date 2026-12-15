CREATE TABLE public.waffle_dash_records (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  track_id text NOT NULL CHECK (track_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  character_id text NOT NULL CHECK (character_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  best_time_ms integer NOT NULL CHECK (best_time_ms BETWEEN 1 AND 600000),
  achieved_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, track_id, character_id)
);
REVOKE ALL ON public.waffle_dash_records FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.waffle_dash_records TO authenticated;
GRANT ALL ON public.waffle_dash_records TO service_role;
ALTER TABLE public.waffle_dash_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their own Waffle Dash records" ON public.waffle_dash_records FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active Waffle Dash record sessions" ON public.waffle_dash_records AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

-- Browser-submitted times are personal records, not verified competition results.
CREATE FUNCTION public.record_waffle_dash_run(_track_id text, _character_id text, _time_ms integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _best integer; _improved boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF public.current_session_is_view_as() THEN
    RETURN jsonb_build_object('status', 'view_as');
  END IF;
  IF _track_id IS DISTINCT FROM 'breakfast-table' OR _character_id IS DISTINCT FROM 'classic-waffle' THEN
    RAISE EXCEPTION 'Unknown track or character.' USING ERRCODE = '22023';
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