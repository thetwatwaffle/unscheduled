ALTER TABLE public.badges ADD COLUMN detail text;
COMMENT ON COLUMN public.badges.detail IS 'For waffle_dash_place: the track id the place is on.';
ALTER TABLE public.badges DROP CONSTRAINT badges_rule_check;
ALTER TABLE public.badges ADD CONSTRAINT badges_rule_check CHECK (rule IN ('orders_completed', 'reviews_written', 'tournament_wins', 'member_days',
  'vendor_sales', 'vendor_clean_sales', 'chat_messages', 'voice_minutes', 'waffle_dash_place', 'active_time_place'));
-- Mirrors the track ids in src/games/waffle-dash/tracks.ts.
ALTER TABLE public.badges ADD CONSTRAINT badges_detail_check CHECK (
  (rule = 'waffle_dash_place' AND detail IN ('breakfast-table', 'the-internet')) OR (rule IS DISTINCT FROM 'waffle_dash_place' AND detail IS NULL));

CREATE TABLE public.member_voice_time (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  seconds integer NOT NULL DEFAULT 0,
  last_beat_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.member_voice_time TO service_role;
ALTER TABLE public.member_voice_time ENABLE ROW LEVEL SECURITY;

-- Called about once a minute while the member is in a voice call. Time is counted on the database clock:
-- a beat adds the time since the previous beat only when that was under two minutes ago, so it can never run faster than real time.
CREATE FUNCTION public.voice_time_beat() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE _me uuid := auth.uid();
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() THEN RETURN; END IF;
  INSERT INTO public.member_voice_time AS t (user_id, seconds, last_beat_at) VALUES (_me, 0, now())
  ON CONFLICT (user_id) DO UPDATE SET
    seconds = t.seconds + CASE WHEN now() - t.last_beat_at < interval '2 minutes' THEN floor(extract(epoch FROM now() - t.last_beat_at))::integer ELSE 0 END,
    last_beat_at = now();
END $$;
REVOKE ALL ON FUNCTION public.voice_time_beat() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.voice_time_beat() TO authenticated;

CREATE OR REPLACE FUNCTION public.badge_progress(_user uuid, _rule text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS $$
  WITH stores AS (
    SELECT v.id FROM public.vendors v WHERE v.user_id = _user
    UNION SELECT c.vendor_id FROM public.vendor_co_owners c WHERE c.user_id = _user
  )
  SELECT COALESCE(CASE _rule
    WHEN 'orders_completed' THEN (SELECT count(*) FROM public.market_orders o WHERE o.buyer_id = _user AND o.status = 'completed')
    WHEN 'reviews_written' THEN (SELECT count(*) FROM public.product_reviews r WHERE r.user_id = _user)
    WHEN 'chat_messages' THEN (SELECT count(*) FROM public.chat_messages m WHERE m.author_id = _user AND m.removed_at IS NULL)
    WHEN 'voice_minutes' THEN (SELECT t.seconds / 60 FROM public.member_voice_time t WHERE t.user_id = _user)
    WHEN 'tournament_wins' THEN (SELECT count(*) FROM public.waffle_dash_tournaments t WHERE t.status = 'finished'
      AND (SELECT count(*) FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = t.id AND e.best_time_ms IS NOT NULL) >= 2
      AND (SELECT e.user_id FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = t.id AND e.best_time_ms IS NOT NULL
           ORDER BY e.best_time_ms, e.best_at, e.position LIMIT 1) = _user)
    WHEN 'member_days' THEN (SELECT floor(extract(epoch FROM now() - p.created_at) / 86400) FROM public.profiles p WHERE p.id = _user)
    WHEN 'vendor_sales' THEN (SELECT count(*) FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.status = 'completed')
    WHEN 'vendor_clean_sales' THEN CASE
      WHEN EXISTS (SELECT 1 FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.disputed_at IS NOT NULL) THEN 0
      ELSE (SELECT count(*) FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.status = 'completed') END
    ELSE 0 END, 0)::integer
$$;

-- Who holds each place badge right now. Server-only. Waffle Dash places follow waffle_dash_top_scores.
CREATE FUNCTION public.place_badge_holders() RETURNS TABLE(badge_id uuid, user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS $$
  WITH best AS (
    SELECT DISTINCT ON (r.track_id, r.user_id) r.track_id, r.user_id, r.best_time_ms, r.achieved_at
      FROM public.waffle_dash_records r JOIN public.member_profiles mp ON mp.user_id = r.user_id
     ORDER BY r.track_id, r.user_id, r.best_time_ms, r.achieved_at
  ), dash AS (
    SELECT b.track_id, b.user_id, row_number() OVER (PARTITION BY b.track_id ORDER BY b.best_time_ms, b.achieved_at, b.user_id) AS place FROM best b
  ), active AS (
    SELECT t.user_id, row_number() OVER (ORDER BY t.total_ms DESC, t.first_tracked_at, t.user_id) AS place
      FROM public.member_time_totals t JOIN public.profiles p ON p.id = t.user_id WHERE t.total_ms > 0
  )
  SELECT b.id, d.user_id FROM public.badges b JOIN dash d ON d.track_id = b.detail AND d.place = b.threshold WHERE b.rule = 'waffle_dash_place'
  UNION ALL
  SELECT b.id, a.user_id FROM public.badges b JOIN active a ON a.place = b.threshold WHERE b.rule = 'active_time_place'
$$;
REVOKE ALL ON FUNCTION public.place_badge_holders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_badge_holders() TO service_role;

CREATE OR REPLACE FUNCTION public.refresh_my_badges() RETURNS TABLE(badge_id uuid, name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE _me uuid := auth.uid(); _reach jsonb;
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() THEN RETURN; END IF;
  SELECT COALESCE(jsonb_object_agg(r.rule, public.badge_progress(_me, r.rule)), '{}'::jsonb) INTO _reach
    FROM (SELECT DISTINCT b.rule FROM public.badges b WHERE b.rule IS NOT NULL AND b.rule NOT IN ('waffle_dash_place', 'active_time_place')) r;
  -- Only the "no disputes" badge can be lost again; other count badges are kept once earned.
  DELETE FROM public.member_badges m USING public.badges b
    WHERE m.user_id = _me AND m.awarded_by IS NULL AND b.id = m.badge_id AND b.rule = 'vendor_clean_sales'
      AND COALESCE((_reach ->> b.rule)::integer, 0) < b.threshold;
  -- Place badges move for everyone at once, so a place never has two holders.
  DELETE FROM public.member_badges m USING public.badges b
    WHERE b.id = m.badge_id AND m.awarded_by IS NULL AND b.rule IN ('waffle_dash_place', 'active_time_place')
      AND NOT EXISTS (SELECT 1 FROM public.place_badge_holders() h WHERE h.badge_id = m.badge_id AND h.user_id = m.user_id);
  RETURN QUERY
    WITH due AS (
      SELECT _me AS user_id, b.id FROM public.badges b
       WHERE b.rule IS NOT NULL AND b.rule NOT IN ('waffle_dash_place', 'active_time_place') AND COALESCE((_reach ->> b.rule)::integer, 0) >= b.threshold
      UNION SELECT h.user_id, h.badge_id FROM public.place_badge_holders() h
    ), added AS (
      INSERT INTO public.member_badges (user_id, badge_id) SELECT d.user_id, d.id FROM due d
      ON CONFLICT DO NOTHING RETURNING member_badges.user_id, member_badges.badge_id)
    SELECT b.id, b.name FROM added a JOIN public.badges b ON b.id = a.badge_id WHERE a.user_id = _me;
END $$;

CREATE OR REPLACE FUNCTION public.my_badge_progress() RETURNS TABLE(rule text, reached integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS $$
  SELECT r.rule, public.badge_progress(auth.uid(), r.rule)
  FROM (SELECT DISTINCT b.rule FROM public.badges b WHERE b.rule IS NOT NULL AND b.rule NOT IN ('waffle_dash_place', 'active_time_place')) r
  WHERE auth.uid() IS NOT NULL AND public.member_session_active()
$$;