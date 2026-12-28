ALTER TABLE public.waffle_dash_tournament_entrants
  ADD COLUMN outfit_id text CHECK (outfit_id IS NULL OR outfit_id IN ('xmas', 'halloween', 'july-4th', 'custom-1', 'custom-2'));

-- Any active member may watch a tournament's races (owner, 28 Dec 2026).
CREATE OR REPLACE FUNCTION public.waffle_dash_tournament_can_watch(_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.member_session_active()
     AND EXISTS (SELECT 1 FROM public.waffle_dash_tournaments t WHERE t.id::text = _id);
$$;

-- The racer's outfit is recorded with the race start, and only when they own that character's pack.
DROP FUNCTION public.start_waffle_dash_tournament_race(uuid, text);
CREATE FUNCTION public.start_waffle_dash_tournament_race(_id uuid, _character_id text, _outfit_id text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _t public.waffle_dash_tournaments%ROWTYPE;
  _e public.waffle_dash_tournament_entrants%ROWTYPE; _race uuid; _character text; _outfit text;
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
  _character := CASE WHEN _character_id ~ '^[a-z0-9-]{1,40}$' THEN _character_id ELSE _e.character_id END;
  _outfit := CASE WHEN _outfit_id IN ('xmas', 'halloween', 'july-4th', 'custom-1', 'custom-2')
      AND EXISTS (SELECT 1 FROM public.waffle_dash_outfit_packs p WHERE p.user_id = _me AND p.character_id = _character)
    THEN _outfit_id ELSE NULL END;
  DELETE FROM public.waffle_dash_race_starts s WHERE s.user_id = _me AND s.started_at < clock_timestamp() - interval '2 hours';
  INSERT INTO public.waffle_dash_race_starts (user_id, track_id) VALUES (_me, _t.track_id) RETURNING race_id INTO _race;
  UPDATE public.waffle_dash_tournament_entrants
     SET races_used = races_used + 1, race_id = _race, race_started_at = clock_timestamp(), character_id = _character, outfit_id = _outfit
   WHERE tournament_id = _id AND user_id = _me;
  PERFORM public.ring_waffle_dash_tournament(_id);
  RETURN jsonb_build_object('status', 'started', 'race_id', _race, 'race_no', _e.races_used + 1);
END $$;
REVOKE ALL ON FUNCTION public.start_waffle_dash_tournament_race(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.start_waffle_dash_tournament_race(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.waffle_dash_tournament_state(_id uuid) RETURNS jsonb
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
        'position', e.position, 'name', COALESCE(mp.display_name, 'Former member'), 'character_id', e.character_id, 'outfit_id', e.outfit_id,
        'races_used', e.races_used, 'times_ms', to_jsonb(e.times_ms), 'best_time_ms', e.best_time_ms, 'best_at', e.best_at,
        'done', e.done, 'racing', e.race_id IS NOT NULL, 'current', e.user_id = _t.current_user_id, 'me', e.user_id = _me
      ) ORDER BY e.position)
      FROM public.waffle_dash_tournament_entrants e
      LEFT JOIN public.member_profiles mp ON mp.user_id = e.user_id
      WHERE e.tournament_id = _t.id), '[]'::jsonb));
END $$;

-- An outfit a racer in a running tournament is wearing may be seen by every member watching.
CREATE FUNCTION public.waffle_dash_outfit_on_show(_character text, _outfit text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.member_session_active() AND EXISTS (
    SELECT 1 FROM public.waffle_dash_tournament_entrants e
      JOIN public.waffle_dash_tournaments t ON t.id = e.tournament_id
     WHERE t.status = 'running' AND e.character_id = _character AND e.outfit_id = _outfit);
$$;
REVOKE ALL ON FUNCTION public.waffle_dash_outfit_on_show(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waffle_dash_outfit_on_show(text, text) TO authenticated;

ALTER POLICY "Outfit sheets only for pack owners" ON storage.objects
USING (
  bucket_id <> 'game-assets'
  OR storage.objects.name !~ '^waffle-dash/[a-z0-9-]+-outfit-[a-z0-9-]+\.png$'
  OR EXISTS (
    SELECT 1 FROM public.waffle_dash_outfit_packs p
     WHERE p.user_id = (SELECT auth.uid())
       AND p.character_id = substring(storage.objects.name from '^waffle-dash/([a-z0-9-]+)-outfit-')
  )
  OR public.waffle_dash_outfit_on_show(
    substring(storage.objects.name from '^waffle-dash/([a-z0-9-]+)-outfit-'),
    substring(storage.objects.name from '-outfit-([a-z0-9-]+)\.png$'))
);