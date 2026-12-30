CREATE TABLE public.waffle_dash_tournaments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
  track_id text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'running', 'finished', 'cancelled')),
  current_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);
CREATE INDEX waffle_dash_tournaments_status_idx ON public.waffle_dash_tournaments (status, created_at DESC);
CREATE INDEX waffle_dash_tournaments_host_idx ON public.waffle_dash_tournaments (host_id);

CREATE TABLE public.waffle_dash_tournament_entrants (
  tournament_id uuid NOT NULL REFERENCES public.waffle_dash_tournaments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  position integer NOT NULL,
  character_id text,
  races_used smallint NOT NULL DEFAULT 0 CHECK (races_used BETWEEN 0 AND 3),
  times_ms integer[] NOT NULL DEFAULT '{}',
  best_time_ms integer,
  best_at timestamptz,
  race_id uuid,
  race_started_at timestamptz,
  done boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tournament_id, user_id),
  UNIQUE (tournament_id, position)
);
CREATE INDEX waffle_dash_tournament_entrants_user_idx ON public.waffle_dash_tournament_entrants (user_id);

-- Server-only tables: members reach them only through the checked functions below.
REVOKE ALL ON public.waffle_dash_tournaments, public.waffle_dash_tournament_entrants FROM anon, authenticated;
GRANT ALL ON public.waffle_dash_tournaments, public.waffle_dash_tournament_entrants TO service_role;
ALTER TABLE public.waffle_dash_tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waffle_dash_tournament_entrants ENABLE ROW LEVEL SECURITY;

-- Who the caller is; refuses signed-out and locked sessions, and view-as sessions for changes.
CREATE FUNCTION public.waffle_dash_tournament_caller(_write boolean) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF _write AND public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not available while viewing as a member.' USING ERRCODE = '42501';
  END IF;
  RETURN auth.uid();
END $$;

-- Tells everyone looking at a tournament to refresh. Carries no data.
CREATE FUNCTION public.ring_waffle_dash_tournament(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  PERFORM realtime.send('{}'::jsonb, 'changed', 'wd-tournament-' || _id::text, true);
END $$;

-- Hands the turn to the next racer in joining order, or ends the tournament.
CREATE FUNCTION public.waffle_dash_tournament_advance(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _next uuid;
BEGIN
  SELECT e.user_id INTO _next FROM public.waffle_dash_tournament_entrants e
   WHERE e.tournament_id = _id AND NOT e.done ORDER BY e.position LIMIT 1;
  IF _next IS NULL THEN
    UPDATE public.waffle_dash_tournaments SET status = 'finished', current_user_id = NULL, finished_at = clock_timestamp() WHERE id = _id;
  ELSE
    UPDATE public.waffle_dash_tournaments SET current_user_id = _next WHERE id = _id;
  END IF;
END $$;

CREATE FUNCTION public.waffle_dash_can_host() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.member_session_active() AND public.has_role(auth.uid(), 'admin');
$$;

-- Racers, the host and admins get the live race feed.
CREATE FUNCTION public.waffle_dash_tournament_can_watch(_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.member_session_active() AND (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.waffle_dash_tournaments t WHERE t.id::text = _id AND t.host_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id::text = _id AND e.user_id = auth.uid()));
$$;

CREATE FUNCTION public.create_waffle_dash_tournament(_title text, _track_id text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _name text := btrim(regexp_replace(COALESCE(_title, ''), '\s+', ' ', 'g')); _id uuid;
BEGIN
  IF NOT public.waffle_dash_can_host() THEN
    RAISE EXCEPTION 'Only admins can host a tournament.' USING ERRCODE = '42501';
  END IF;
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

CREATE FUNCTION public.join_waffle_dash_tournament(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE; _pos integer; _count integer;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.status <> 'open' THEN
    RAISE EXCEPTION 'This tournament is no longer open for joining.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = _id AND e.user_id = _me) THEN RETURN; END IF;
  SELECT count(*), COALESCE(max(e.position), 0) + 1 INTO _count, _pos FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = _id;
  IF _count >= 50 THEN
    RAISE EXCEPTION 'This tournament is full (50 racers).' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.waffle_dash_tournament_entrants (tournament_id, user_id, position) VALUES (_id, _me, _pos);
  PERFORM public.ring_waffle_dash_tournament(_id);
END $$;

CREATE FUNCTION public.leave_waffle_dash_tournament(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.status <> 'open' THEN
    RAISE EXCEPTION 'The tournament has already started.' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = _id AND e.user_id = _me;
  PERFORM public.ring_waffle_dash_tournament(_id);
END $$;

-- Host only, before the start: takes a racer off the list by their place in the running order.
CREATE FUNCTION public.remove_waffle_dash_tournament_entrant(_id uuid, _position integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.host_id <> _me THEN RAISE EXCEPTION 'Only the host can do that.' USING ERRCODE = '42501'; END IF;
  IF _t.status <> 'open' THEN RAISE EXCEPTION 'The tournament has already started.' USING ERRCODE = '22023'; END IF;
  DELETE FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = _id AND e.position = _position;
  PERFORM public.ring_waffle_dash_tournament(_id);
END $$;

CREATE FUNCTION public.start_waffle_dash_tournament(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.host_id <> _me THEN RAISE EXCEPTION 'Only the host can do that.' USING ERRCODE = '42501'; END IF;
  IF _t.status <> 'open' THEN RAISE EXCEPTION 'The tournament has already started.' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = _id) THEN
    RAISE EXCEPTION 'Nobody has joined yet.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.waffle_dash_tournaments SET status = 'running', started_at = clock_timestamp() WHERE id = _id;
  PERFORM public.waffle_dash_tournament_advance(_id);
  PERFORM public.ring_waffle_dash_tournament(_id);
END $$;

-- Host only: cancels before the start, or ends a running tournament with the times recorded so far.
CREATE FUNCTION public.end_waffle_dash_tournament(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.host_id <> _me THEN RAISE EXCEPTION 'Only the host can do that.' USING ERRCODE = '42501'; END IF;
  IF _t.status NOT IN ('open', 'running') THEN RETURN; END IF;
  UPDATE public.waffle_dash_tournament_entrants SET race_id = NULL WHERE tournament_id = _id AND race_id IS NOT NULL;
  UPDATE public.waffle_dash_tournaments
     SET status = CASE WHEN _t.status = 'open' THEN 'cancelled' ELSE 'finished' END, current_user_id = NULL, finished_at = clock_timestamp()
   WHERE id = _id;
  PERFORM public.ring_waffle_dash_tournament(_id);
END $$;

-- Host only: the racer whose turn it is keeps the times they have and the turn moves on.
CREATE FUNCTION public.skip_waffle_dash_tournament_turn(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.host_id <> _me THEN RAISE EXCEPTION 'Only the host can do that.' USING ERRCODE = '42501'; END IF;
  IF _t.status <> 'running' OR _t.current_user_id IS NULL THEN RETURN; END IF;
  UPDATE public.waffle_dash_tournament_entrants SET done = true, race_id = NULL
   WHERE tournament_id = _id AND user_id = _t.current_user_id;
  PERFORM public.waffle_dash_tournament_advance(_id);
  PERFORM public.ring_waffle_dash_tournament(_id);
END $$;

-- The racer whose turn it is starts one of their three races. Every start uses one, finished or not.
CREATE FUNCTION public.start_waffle_dash_tournament_race(_id uuid, _character_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
  _e public.waffle_dash_tournament_entrants%ROWTYPE; _race uuid;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.status <> 'running' OR _t.current_user_id IS DISTINCT FROM _me THEN
    RAISE EXCEPTION 'It is not your turn.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO _e FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = _id AND e.user_id = _me FOR UPDATE;
  IF _e.races_used >= 3 THEN
    -- The third race was started and never handed in: the turn is over.
    UPDATE public.waffle_dash_tournament_entrants SET done = true, race_id = NULL WHERE tournament_id = _id AND user_id = _me;
    PERFORM public.waffle_dash_tournament_advance(_id);
    PERFORM public.ring_waffle_dash_tournament(_id);
    RETURN jsonb_build_object('status', 'done');
  END IF;
  DELETE FROM public.waffle_dash_race_starts s WHERE s.user_id = _me AND s.started_at < clock_timestamp() - interval '2 hours';
  INSERT INTO public.waffle_dash_race_starts (user_id, track_id) VALUES (_me, _t.track_id) RETURNING race_id INTO _race;
  UPDATE public.waffle_dash_tournament_entrants
     SET races_used = races_used + 1, race_id = _race, race_started_at = clock_timestamp(),
         character_id = CASE WHEN _character_id ~ '^[a-z0-9-]{1,40}$' THEN _character_id ELSE character_id END
   WHERE tournament_id = _id AND user_id = _me;
  PERFORM public.ring_waffle_dash_tournament(_id);
  RETURN jsonb_build_object('status', 'started', 'race_id', _race, 'race_no', _e.races_used + 1);
END $$;

-- Closes the racer's current race: with the time the site itself confirmed for it, or with no time when given up.
CREATE FUNCTION public.close_waffle_dash_tournament_race(_id uuid, _forfeit boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
  _e public.waffle_dash_tournament_entrants%ROWTYPE; _time integer; _done boolean;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR _t.status <> 'running' OR _t.current_user_id IS DISTINCT FROM _me THEN
    RETURN jsonb_build_object('status', 'not_your_turn');
  END IF;
  SELECT * INTO _e FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = _id AND e.user_id = _me FOR UPDATE;
  IF _e.race_id IS NULL THEN RETURN jsonb_build_object('status', 'no_race'); END IF;
  IF NOT COALESCE(_forfeit, false) THEN
    SELECT s.verified_time_ms INTO _time FROM public.waffle_dash_race_starts s
     WHERE s.race_id = _e.race_id AND s.user_id = _me AND s.track_id = _t.track_id;
    IF _time IS NULL THEN RETURN jsonb_build_object('status', 'unverified'); END IF;
  END IF;
  _done := _e.races_used >= 3;
  UPDATE public.waffle_dash_tournament_entrants
     SET race_id = NULL, done = _done,
         times_ms = CASE WHEN _time IS NULL THEN times_ms ELSE times_ms || _time END,
         best_at = CASE WHEN _time IS NOT NULL AND (best_time_ms IS NULL OR _time < best_time_ms) THEN clock_timestamp() ELSE best_at END,
         best_time_ms = CASE WHEN _time IS NOT NULL AND (best_time_ms IS NULL OR _time < best_time_ms) THEN _time ELSE best_time_ms END
   WHERE tournament_id = _id AND user_id = _me;
  IF _done THEN PERFORM public.waffle_dash_tournament_advance(_id); END IF;
  PERFORM public.ring_waffle_dash_tournament(_id);
  RETURN jsonb_build_object('status', CASE WHEN _time IS NULL THEN 'forfeited' ELSE 'recorded' END, 'time_ms', _time, 'races_left', 3 - _e.races_used);
END $$;

-- The racer's device passes on the buttons it pressed so watchers can follow the race. Looks only: times never come from here.
CREATE FUNCTION public.push_waffle_dash_tournament_steps(_id uuid, _from integer, _data text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _race integer;
BEGIN
  IF _from IS NULL OR _from < 0 OR _from > 8000 OR _data IS NULL OR char_length(_data) > 40000 OR _data !~ '^[A-Za-z0-9+/]+={0,2}$' THEN
    RAISE EXCEPTION 'Bad race feed.' USING ERRCODE = '22023';
  END IF;
  SELECT e.races_used INTO _race FROM public.waffle_dash_tournaments t
    JOIN public.waffle_dash_tournament_entrants e ON e.tournament_id = t.id AND e.user_id = t.current_user_id
   WHERE t.id = _id AND t.status = 'running' AND t.current_user_id = _me AND e.race_id IS NOT NULL;
  IF _race IS NULL THEN RETURN; END IF;
  PERFORM realtime.send(jsonb_build_object('r', _race, 'f', _from, 'd', _data), 'steps', 'wd-race-' || _id::text, true);
END $$;

-- A watcher who opened the page mid-race asks the racer's device for the race so far.
CREATE FUNCTION public.request_waffle_dash_tournament_sync(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.waffle_dash_tournament_caller(false);
  IF NOT public.waffle_dash_tournament_can_watch(_id::text) THEN RETURN; END IF;
  PERFORM realtime.send('{}'::jsonb, 'sync', 'wd-race-' || _id::text, true);
END $$;

-- Everything one tournament's page shows. Racers are named by username and running-order place, never by account id.
CREATE FUNCTION public.waffle_dash_tournament_state(_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(false); _t public.waffle_dash_tournaments%ROWTYPE;
BEGIN
  SELECT * INTO _t FROM public.waffle_dash_tournaments WHERE id = _id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'id', _t.id, 'title', _t.title, 'track_id', _t.track_id, 'status', _t.status,
    'host_name', COALESCE((SELECT mp.display_name FROM public.member_profiles mp WHERE mp.user_id = _t.host_id), 'Former member'),
    'is_host', _t.host_id = _me,
    'can_watch', public.waffle_dash_tournament_can_watch(_t.id::text),
    'entrants', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'position', e.position, 'name', COALESCE(mp.display_name, 'Former member'), 'character_id', e.character_id,
        'races_used', e.races_used, 'times_ms', to_jsonb(e.times_ms), 'best_time_ms', e.best_time_ms, 'best_at', e.best_at,
        'done', e.done, 'racing', e.race_id IS NOT NULL, 'current', e.user_id = _t.current_user_id, 'me', e.user_id = _me
      ) ORDER BY e.position)
      FROM public.waffle_dash_tournament_entrants e
      LEFT JOIN public.member_profiles mp ON mp.user_id = e.user_id
      WHERE e.tournament_id = _t.id), '[]'::jsonb));
END $$;

-- Open and running tournaments, plus the last week's finished ones.
CREATE FUNCTION public.waffle_dash_tournaments_list() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(false);
BEGIN
  RETURN COALESCE((
    SELECT jsonb_agg(row ORDER BY ord, created_at DESC) FROM (
      SELECT jsonb_build_object(
          'id', t.id, 'title', t.title, 'track_id', t.track_id, 'status', t.status,
          'host_name', COALESCE(mp.display_name, 'Former member'),
          'racers', (SELECT count(*) FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = t.id),
          'joined', EXISTS (SELECT 1 FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = t.id AND e.user_id = _me)) AS row,
        CASE t.status WHEN 'running' THEN 0 WHEN 'open' THEN 1 ELSE 2 END AS ord, t.created_at
      FROM public.waffle_dash_tournaments t
      LEFT JOIN public.member_profiles mp ON mp.user_id = t.host_id
      WHERE t.status IN ('open', 'running') OR (t.status = 'finished' AND t.finished_at > now() - interval '7 days')
      ORDER BY 2, 3 DESC LIMIT 20) listed), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION
  public.waffle_dash_tournament_caller(boolean), public.ring_waffle_dash_tournament(uuid), public.waffle_dash_tournament_advance(uuid),
  public.waffle_dash_can_host(), public.waffle_dash_tournament_can_watch(text), public.create_waffle_dash_tournament(text, text),
  public.join_waffle_dash_tournament(uuid), public.leave_waffle_dash_tournament(uuid), public.remove_waffle_dash_tournament_entrant(uuid, integer),
  public.start_waffle_dash_tournament(uuid), public.end_waffle_dash_tournament(uuid), public.skip_waffle_dash_tournament_turn(uuid),
  public.start_waffle_dash_tournament_race(uuid, text), public.close_waffle_dash_tournament_race(uuid, boolean),
  public.push_waffle_dash_tournament_steps(uuid, integer, text), public.request_waffle_dash_tournament_sync(uuid),
  public.waffle_dash_tournament_state(uuid), public.waffle_dash_tournaments_list()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.waffle_dash_can_host(), public.waffle_dash_tournament_can_watch(text), public.create_waffle_dash_tournament(text, text),
  public.join_waffle_dash_tournament(uuid), public.leave_waffle_dash_tournament(uuid), public.remove_waffle_dash_tournament_entrant(uuid, integer),
  public.start_waffle_dash_tournament(uuid), public.end_waffle_dash_tournament(uuid), public.skip_waffle_dash_tournament_turn(uuid),
  public.start_waffle_dash_tournament_race(uuid, text), public.close_waffle_dash_tournament_race(uuid, boolean),
  public.push_waffle_dash_tournament_steps(uuid, integer, text), public.request_waffle_dash_tournament_sync(uuid),
  public.waffle_dash_tournament_state(uuid), public.waffle_dash_tournaments_list()
TO authenticated;

-- Realtime: the refresh bell carries no data, so any active member may hear it; the race feed is for racers, host and admins.
CREATE POLICY "Members hear tournament updates" ON realtime.messages FOR SELECT TO authenticated
  USING ((SELECT realtime.topic()) LIKE 'wd-tournament-%' AND public.member_session_active());
CREATE POLICY "Tournament racers and host watch races" ON realtime.messages FOR SELECT TO authenticated
  USING ((SELECT realtime.topic()) LIKE 'wd-race-%' AND public.waffle_dash_tournament_can_watch(substr((SELECT realtime.topic()), 9)));