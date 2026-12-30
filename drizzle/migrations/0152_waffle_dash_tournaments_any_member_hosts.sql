CREATE OR REPLACE FUNCTION public.waffle_dash_can_host() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.member_session_active() AND NOT public.current_session_is_view_as();
$$;

CREATE OR REPLACE FUNCTION public.create_waffle_dash_tournament(_title text, _track_id text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _name text := btrim(regexp_replace(COALESCE(_title, ''), '\s+', ' ', 'g')); _id uuid;
BEGIN
  IF char_length(_name) < 1 OR char_length(_name) > 60 THEN
    RAISE EXCEPTION 'Give the tournament a name of up to 60 characters.' USING ERRCODE = '22023';
  END IF;
  IF _track_id IS NULL OR public.waffle_dash_min_time_ms(_track_id) IS NULL THEN
    RAISE EXCEPTION 'Unknown track.' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.waffle_dash_tournaments t WHERE t.host_id = _me AND t.status IN ('open', 'running')) >= 3 THEN
    RAISE EXCEPTION 'Finish or cancel one of your tournaments first.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.waffle_dash_tournaments (host_id, title, track_id) VALUES (_me, _name, _track_id) RETURNING id INTO _id;
  RETURN _id;
END $$;