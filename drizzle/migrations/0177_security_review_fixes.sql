-- 1. Discord update history: recorded by the site only, after a sent announcement.
DROP POLICY IF EXISTS "Active admins record Discord updates" ON public.discord_update_posts;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.discord_update_posts FROM anon, authenticated;

-- 2. Private Discord details live apart from the member-readable profile.
CREATE TABLE public.member_discord_links (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  discord_user_id text NOT NULL UNIQUE CHECK (discord_user_id ~ '^[0-9]{15,21}$'),
  verified_at timestamptz NOT NULL DEFAULT now(),
  verified_by uuid
);
ALTER TABLE public.member_discord_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_discord_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.member_discord_links TO service_role;

INSERT INTO public.member_discord_links (user_id, discord_user_id, verified_at, verified_by)
SELECT p.user_id, p.discord_user_id, COALESCE(p.discord_verified_at, now()), p.discord_verified_by
  FROM public.member_profiles p WHERE p.discord_user_id IS NOT NULL;

UPDATE public.member_profiles
   SET discord_user_id = NULL, discord_verified_at = NULL, discord_verified_by = NULL
 WHERE discord_user_id IS NOT NULL OR discord_verified_at IS NOT NULL OR discord_verified_by IS NOT NULL;

COMMENT ON COLUMN public.member_profiles.discord_user_id IS 'DEPRECATED: replaced by member_discord_links.discord_user_id';
COMMENT ON COLUMN public.member_profiles.discord_verified_at IS 'DEPRECATED: replaced by member_discord_links.verified_at';
COMMENT ON COLUMN public.member_profiles.discord_verified_by IS 'DEPRECATED: replaced by member_discord_links.verified_by';

CREATE OR REPLACE FUNCTION public.set_member_discord_link(_target uuid, _discord_user_id text, _discord_name text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT (public.has_role(auth.uid(),'staff') OR public.has_role(auth.uid(),'moderator') OR public.has_role(auth.uid(),'admin')) THEN
    RAISE EXCEPTION 'Staff access required'; END IF;
  IF _target = auth.uid() THEN RAISE EXCEPTION 'You cannot verify your own Discord account'; END IF;
  IF nullif(trim(coalesce(_discord_user_id,'')),'') IS NULL THEN
    UPDATE public.member_profiles SET discord_name=NULL WHERE user_id=_target;
    IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
    DELETE FROM public.member_discord_links WHERE user_id=_target;
  ELSE
    UPDATE public.member_profiles SET discord_name=trim(_discord_name) WHERE user_id=_target;
    IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
    INSERT INTO public.member_discord_links (user_id, discord_user_id, verified_at, verified_by)
    VALUES (_target, trim(_discord_user_id), now(), auth.uid())
    ON CONFLICT (user_id) DO UPDATE SET discord_user_id = EXCLUDED.discord_user_id, verified_at = now(), verified_by = auth.uid();
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.member_discord_id(_target uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501'; END IF;
  IF NOT (public.has_role(auth.uid(),'staff') OR public.has_role(auth.uid(),'moderator') OR public.has_role(auth.uid(),'admin')) THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT l.discord_user_id FROM public.member_discord_links l WHERE l.user_id = _target);
END $function$;
REVOKE ALL ON FUNCTION public.member_discord_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_discord_id(uuid) TO authenticated, service_role;

-- 3. A host who cuts their own tournament short gets no win from it.
CREATE OR REPLACE FUNCTION public.badge_progress(_user uuid, _rule text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
           ORDER BY e.best_time_ms, e.best_at, e.position LIMIT 1) = _user
      -- Ended early by its host: the host's own win does not count.
      AND (t.host_id <> _user OR NOT EXISTS (SELECT 1 FROM public.waffle_dash_tournament_entrants e WHERE e.tournament_id = t.id AND NOT e.done)))
    WHEN 'member_days' THEN (SELECT floor(extract(epoch FROM now() - p.created_at) / 86400) FROM public.profiles p WHERE p.id = _user)
    WHEN 'vendor_sales' THEN (SELECT count(*) FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.status = 'completed')
    WHEN 'vendor_clean_sales' THEN CASE
      WHEN EXISTS (SELECT 1 FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.disputed_at IS NOT NULL) THEN 0
      ELSE (SELECT count(*) FROM public.market_orders o WHERE o.vendor_id IN (SELECT id FROM stores) AND o.status = 'completed') END
    ELSE 0 END, 0)::integer
$function$;

-- 5. Finishing a one-time invite re-checks its issuer.
CREATE OR REPLACE FUNCTION public.finish_account_invite(_invite_id uuid, _claim_id uuid, _user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  WITH spent AS (
    UPDATE public.account_invites i SET used_at = now(), used_by = _user_id
     WHERE i.id = _invite_id AND i.claim_id = _claim_id AND NOT i.multi_use AND i.used_at IS NULL AND i.revoked_at IS NULL
       AND CASE WHEN i.customer_grant THEN public.customer_invite_issuer_allowed(i.created_by, i.vendor_id)
                ELSE public.account_invite_issuer_allowed(i.created_by) END
    RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM spent);
$function$;
REVOKE ALL ON FUNCTION public.finish_account_invite(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_account_invite(uuid, uuid, uuid) TO service_role;

-- 6. No admin reviews their own store's exemption request.
CREATE OR REPLACE FUNCTION public.review_harm_reduction_exemption(_vendor_id uuid, _approve boolean, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.member_session_active() OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF public.is_store_owner(_vendor_id, auth.uid()) THEN RAISE EXCEPTION 'Another admin has to review your own store''s request' USING ERRCODE = '42501'; END IF;
  IF NOT _approve AND length(btrim(coalesce(_note,''))) < 3 THEN RAISE EXCEPTION 'Explain what the vendor needs to add'; END IF;
  UPDATE public.vendor_store_policies SET harm_reduction_status = CASE WHEN _approve THEN 'exempt' ELSE 'exemption_denied' END,
    reviewed_by = auth.uid(), reviewed_at = now(), requested_at = NULL, updated_at = now()
  WHERE vendor_id = _vendor_id AND harm_reduction_status = 'exemption_pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'This request was already handled'; END IF;
  INSERT INTO public.vendor_store_policy_notes AS n (vendor_id, review_note)
  VALUES (_vendor_id, left(btrim(coalesce(_note,'')),500))
  ON CONFLICT (vendor_id) DO UPDATE SET review_note = EXCLUDED.review_note;
END $function$;

-- 7. A new chat message is never born edited or removed.
CREATE OR REPLACE FUNCTION public.clear_new_chat_message_marks()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
  NEW.edited_at := NULL;
  NEW.removed_at := NULL;
  NEW.removed_by := NULL;
  RETURN NEW;
END $function$;
CREATE TRIGGER clear_new_chat_message_marks BEFORE INSERT ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.clear_new_chat_message_marks();

-- 10. The remover keeps sight of a removed message for one minute only, timed by the database.
CREATE OR REPLACE FUNCTION public.validate_chat_removal()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
  IF OLD.removed_at IS NOT NULL AND NEW.removed_at IS NOT NULL THEN
    NEW.removed_at := OLD.removed_at;
    NEW.removed_by := OLD.removed_by;
    RETURN NEW;
  END IF;
  IF NEW.removed_at IS DISTINCT FROM OLD.removed_at THEN
    IF NEW.removed_at IS NOT NULL AND NEW.removed_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Only the remover can record a removal'; END IF;
    IF NEW.removed_at IS NULL AND OLD.removed_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Only the remover can restore a message'; END IF;
    IF NEW.removed_at IS NULL THEN NEW.removed_by := NULL; ELSE NEW.removed_at := now(); END IF;
  ELSIF NEW.removed_by IS DISTINCT FROM OLD.removed_by THEN
    RAISE EXCEPTION 'The remover of a message cannot be changed';
  END IF;
  RETURN NEW;
END $function$;

DROP POLICY IF EXISTS "Members read visible messages" ON public.chat_messages;
CREATE POLICY "Members read visible messages" ON public.chat_messages FOR SELECT TO authenticated
  USING (removed_at IS NULL OR author_id = (SELECT auth.uid())
    OR (removed_by = (SELECT auth.uid()) AND removed_at > now() - interval '1 minute'));

-- 9. Every checkout records which product each line is, and the order keeps it when it is that store's product.
DO $do$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN
    SELECT pg_get_functiondef(p.oid) AS d FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'public' AND p.proname IN ('place_market_order', 'place_test_xmr_order', 'place_mainnet_xmr_order')
       AND p.prosrc ~ 'jsonb_build_object\(''product'',\s*p\.name,'
  LOOP
    EXECUTE regexp_replace(r.d, 'jsonb_build_object\(''product'',\s*p\.name,', 'jsonb_build_object(''product_id'', p.id, ''product'', p.name,', 'g');
    n := n + 1;
  END LOOP;
  IF n <> 4 THEN RAISE EXCEPTION 'Expected 4 checkout functions, changed %', n; END IF;
END $do$;

CREATE OR REPLACE FUNCTION public.stamp_order_item_products()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF jsonb_typeof(NEW.items) = 'array' THEN
    NEW.items := COALESCE((
      SELECT jsonb_agg(
        CASE WHEN own.id IS NOT NULL THEN (i.item - 'product_id') || jsonb_build_object('product_id', own.id)
             WHEN m.n = 1 THEN (i.item - 'product_id') || jsonb_build_object('product_id', m.id)
             ELSE i.item - 'product_id' END
        ORDER BY i.ord)
      FROM jsonb_array_elements(NEW.items) WITH ORDINALITY AS i(item, ord)
      LEFT JOIN LATERAL (
        SELECT p.id FROM public.products p
        WHERE p.vendor_id = NEW.vendor_id AND p.id::text = i.item->>'product_id' AND p.name = i.item->>'product'
      ) own ON true
      LEFT JOIN LATERAL (
        SELECT count(*) AS n, (array_agg(p.id))[1] AS id
        FROM public.products p
        WHERE p.vendor_id = NEW.vendor_id AND p.name = i.item->>'product'
      ) m ON true
    ), '[]'::jsonb);
  END IF;
  RETURN NEW;
END $function$;