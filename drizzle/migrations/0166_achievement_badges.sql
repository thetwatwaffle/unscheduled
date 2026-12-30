CREATE TABLE public.badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 40),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 200),
  audience text NOT NULL DEFAULT 'member' CHECK (audience IN ('member', 'vendor')),
  rule text CHECK (rule IN ('orders_completed', 'reviews_written', 'tournament_wins', 'member_days', 'vendor_sales', 'vendor_clean_sales')),
  threshold integer CHECK (threshold BETWEEN 1 AND 100000),
  image_path text CHECK (image_path IS NULL OR image_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|png|gif)$'),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT badges_rule_needs_number CHECK ((rule IS NULL) = (threshold IS NULL))
);
CREATE UNIQUE INDEX badges_name_idx ON public.badges (lower(btrim(name)));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.badges TO authenticated;
GRANT ALL ON public.badges TO service_role;
ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active sessions only" ON public.badges AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Members see the badge list" ON public.badges FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins add badges" ON public.badges FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Admins change badges" ON public.badges FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Admins remove badges" ON public.badges FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE TABLE public.member_badges (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_id uuid NOT NULL REFERENCES public.badges(id) ON DELETE CASCADE,
  earned_at timestamptz NOT NULL DEFAULT now(),
  awarded_by uuid,
  shown_position smallint CHECK (shown_position BETWEEN 1 AND 3),
  PRIMARY KEY (user_id, badge_id)
);
CREATE INDEX member_badges_badge_idx ON public.member_badges (badge_id);
CREATE UNIQUE INDEX member_badges_shown_idx ON public.member_badges (user_id, shown_position) WHERE shown_position IS NOT NULL;
GRANT SELECT ON public.member_badges TO authenticated;
GRANT ALL ON public.member_badges TO service_role;
ALTER TABLE public.member_badges ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active sessions only" ON public.member_badges AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Members see earned badges" ON public.member_badges FOR SELECT TO authenticated USING (true);

-- How far a member is toward one kind of milestone. Server-only.
CREATE FUNCTION public.badge_progress(_user uuid, _rule text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS $$
  WITH stores AS (
    SELECT v.id FROM public.vendors v WHERE v.user_id = _user
    UNION SELECT c.vendor_id FROM public.vendor_co_owners c WHERE c.user_id = _user
  )
  SELECT CASE _rule
    WHEN 'orders_completed' THEN (SELECT count(*) FROM public.market_orders o WHERE o.buyer_id = _user AND o.status = 'completed')
    WHEN 'reviews_written' THEN (SELECT count(*) FROM public.product_reviews r WHERE r.user_id = _user)
    WHEN 'tournament_wins' THEN (SELECT count(*) FROM public.waffle_dash_tournaments t WHERE t.status = 'finished'
      AND (SELECT count(*) FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = t.id AND e.best_time_ms IS NOT NULL) >= 2
      AND (SELECT e.user_id FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = t.id AND e.best_time_ms IS NOT NULL
           ORDER BY e.best_time_ms, e.best_at, e.position LIMIT 1) = _user)
    WHEN 'member_days' THEN (SELECT floor(extract(epoch FROM now() - p.created_at) / 86400) FROM public.profiles p WHERE p.id = _user)
    WHEN 'vendor_sales' THEN (SELECT count(*) FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.status = 'completed')
    WHEN 'vendor_clean_sales' THEN CASE
      WHEN EXISTS (SELECT 1 FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.disputed_at IS NOT NULL) THEN 0
      ELSE (SELECT count(*) FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.status = 'completed') END
    ELSE 0 END::integer
$$;
REVOKE ALL ON FUNCTION public.badge_progress(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.badge_progress(uuid, text) TO service_role;

-- Gives the caller every milestone badge they have reached, takes back the ones that no longer hold, and returns the new ones.
CREATE FUNCTION public.refresh_my_badges() RETURNS TABLE(badge_id uuid, name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE _me uuid := auth.uid();
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() THEN RETURN; END IF;
  CREATE TEMP TABLE IF NOT EXISTS badge_reach (rule text PRIMARY KEY, reached integer) ON COMMIT DROP;
  TRUNCATE badge_reach;
  INSERT INTO badge_reach SELECT r.rule, COALESCE(public.badge_progress(_me, r.rule), 0)
    FROM (SELECT DISTINCT b.rule FROM public.badges b WHERE b.rule IS NOT NULL) r;
  DELETE FROM public.member_badges m USING public.badges b, badge_reach p
    WHERE m.user_id = _me AND m.awarded_by IS NULL AND b.id = m.badge_id AND p.rule = b.rule AND p.reached < b.threshold;
  RETURN QUERY
    WITH added AS (
      INSERT INTO public.member_badges (user_id, badge_id)
      SELECT _me, b.id FROM public.badges b JOIN badge_reach p ON p.rule = b.rule WHERE p.reached >= b.threshold
      ON CONFLICT DO NOTHING RETURNING member_badges.badge_id)
    SELECT b.id, b.name FROM added a JOIN public.badges b ON b.id = a.badge_id;
END $$;
REVOKE ALL ON FUNCTION public.refresh_my_badges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_my_badges() TO authenticated;

-- The caller's own progress toward each kind of milestone.
CREATE FUNCTION public.my_badge_progress() RETURNS TABLE(rule text, reached integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS $$
  SELECT r.rule, COALESCE(public.badge_progress(auth.uid(), r.rule), 0)
  FROM (SELECT DISTINCT b.rule FROM public.badges b WHERE b.rule IS NOT NULL) r
  WHERE auth.uid() IS NOT NULL AND public.member_session_active()
$$;
REVOKE ALL ON FUNCTION public.my_badge_progress() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_badge_progress() TO authenticated;

-- A member chooses up to three of their own badges, in order, to show beside their name.
CREATE FUNCTION public.set_shown_badges(_badges uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE _me uuid := auth.uid(); _ids uuid[] := COALESCE(_badges, '{}');
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please log in again.' USING ERRCODE = '42501'; END IF;
  IF cardinality(_ids) > 3 THEN RAISE EXCEPTION 'You can show up to 3 badges.' USING ERRCODE = '22023'; END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(_ids) x) <> cardinality(_ids)
     OR (SELECT count(*) FROM public.member_badges m WHERE m.user_id = _me AND m.badge_id = ANY(_ids)) <> cardinality(_ids) THEN
    RAISE EXCEPTION 'You can only show badges you have earned.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.member_badges SET shown_position = NULL WHERE user_id = _me AND shown_position IS NOT NULL;
  UPDATE public.member_badges m SET shown_position = array_position(_ids, m.badge_id) WHERE m.user_id = _me AND m.badge_id = ANY(_ids);
END $$;
REVOKE ALL ON FUNCTION public.set_shown_badges(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_shown_badges(uuid[]) TO authenticated;

-- Admins hand a badge to a member. Only a site owner may hand one to themselves.
CREATE FUNCTION public.award_badge(_user uuid, _badge uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE _me uuid := auth.uid(); _audience text;
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() OR NOT public.has_role(_me, 'admin') THEN
    RAISE EXCEPTION 'Only admins can hand out badges.' USING ERRCODE = '42501';
  END IF;
  IF _user = _me AND NOT public.is_site_owner() THEN RAISE EXCEPTION 'You cannot give a badge to yourself.' USING ERRCODE = '42501'; END IF;
  SELECT b.audience INTO _audience FROM public.badges b WHERE b.id = _badge;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user) THEN
    RAISE EXCEPTION 'That badge or member was not found.' USING ERRCODE = '22023';
  END IF;
  IF _audience = 'vendor' AND NOT EXISTS (SELECT 1 FROM public.vendors v WHERE v.user_id = _user)
     AND NOT EXISTS (SELECT 1 FROM public.vendor_co_owners c WHERE c.user_id = _user) THEN
    RAISE EXCEPTION 'Vendor badges can only go to vendors.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.member_badges (user_id, badge_id, awarded_by) VALUES (_user, _badge, _me)
  ON CONFLICT (user_id, badge_id) DO UPDATE SET awarded_by = EXCLUDED.awarded_by;
END $$;
REVOKE ALL ON FUNCTION public.award_badge(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.award_badge(uuid, uuid) TO authenticated;

CREATE FUNCTION public.take_badge(_user uuid, _badge uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only admins can take badges back.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.member_badges WHERE user_id = _user AND badge_id = _badge;
END $$;
REVOKE ALL ON FUNCTION public.take_badge(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.take_badge(uuid, uuid) TO authenticated;

CREATE POLICY "Active badge picture sessions only" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (bucket_id <> 'badges' OR (SELECT public.member_session_active()))
  WITH CHECK (bucket_id <> 'badges' OR (SELECT public.member_session_active()));
CREATE POLICY "Members read badge pictures" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'badges');
CREATE POLICY "Admins upload badge pictures" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'badges' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY "Admins delete unused badge pictures" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'badges' AND (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    AND NOT EXISTS (SELECT 1 FROM public.badges b WHERE b.image_path = objects.name));

INSERT INTO public.badges (name, description, audience, rule, threshold) VALUES
  ('First Order', 'Completed a first order on TRS Markets.', 'member', 'orders_completed', 1),
  ('Regular', 'Completed 10 orders on TRS Markets.', 'member', 'orders_completed', 10),
  ('First Review', 'Wrote a first review.', 'member', 'reviews_written', 1),
  ('Tournament Champion', 'Won a Waffle Dash tournament.', 'member', 'tournament_wins', 1),
  ('One Year In', 'A TRS member for one year.', 'member', 'member_days', 365),
  ('10 Sales', 'Completed 10 sales as a vendor.', 'vendor', 'vendor_sales', 10),
  ('100 Sales', 'Completed 100 sales as a vendor.', 'vendor', 'vendor_clean_sales', 100),
  ('Clean Record', 'Completed 25 sales with no disputes.', 'vendor', 'vendor_clean_sales', 25);