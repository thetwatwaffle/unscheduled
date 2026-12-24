-- 1. Creation times come from the database clock and never change afterwards.
CREATE OR REPLACE FUNCTION public.stamp_created_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.created_at := now(); ELSE NEW.created_at := OLD.created_at; END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.stamp_created_at() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS stamp_created_at ON public.chat_messages;
CREATE TRIGGER stamp_created_at BEFORE INSERT OR UPDATE ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.stamp_created_at();
DROP TRIGGER IF EXISTS stamp_created_at ON public.pgp_messages;
CREATE TRIGGER stamp_created_at BEFORE INSERT OR UPDATE ON public.pgp_messages FOR EACH ROW EXECUTE FUNCTION public.stamp_created_at();
DROP TRIGGER IF EXISTS stamp_created_at ON public.products;
CREATE TRIGGER stamp_created_at BEFORE INSERT OR UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.stamp_created_at();

-- 2. A review's name and date are the reviewer's own account name and the database clock.
CREATE OR REPLACE FUNCTION public.reset_review_edit_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _p record; _name text;
BEGIN
  SELECT p.id, p.vendor_id, p.name INTO _p FROM public.products p WHERE p.id = NEW.product_id;
  IF _p.id IS NULL THEN RAISE EXCEPTION 'This listing no longer exists.' USING ERRCODE = 'P0001'; END IF;
  NEW.listing_id := _p.id; NEW.vendor_id := _p.vendor_id; NEW.product_name := _p.name; NEW.product_image := NULL;
  IF auth.uid() IS NOT NULL THEN
    NEW.edit_count := 0; NEW.edited_at := NULL; NEW.created_at := now();
    SELECT pr.display_name INTO _name FROM public.profiles pr WHERE pr.id = NEW.user_id;
    IF _name IS NULL THEN RAISE EXCEPTION 'Your account could not be found.' USING ERRCODE = 'P0001'; END IF;
    NEW.author_name := _name;
  END IF;
  RETURN NEW;
END $function$;

-- 3. A removed chat message stays readable only to its author and to whoever removed it (needed for undo).
DROP POLICY IF EXISTS "Members read visible messages" ON public.chat_messages;
CREATE POLICY "Members read visible messages" ON public.chat_messages FOR SELECT TO authenticated
  USING (removed_at IS NULL OR author_id = (SELECT auth.uid()) OR removed_by = (SELECT auth.uid()));

-- 4. Cleared account locks are no longer readable from the browser.
DROP POLICY IF EXISTS "Admins see panic locks; admin-account locks owner only" ON public.account_panic_locks;
CREATE POLICY "Admins see open panic locks; admin-account locks owner only" ON public.account_panic_locks FOR SELECT TO authenticated
  USING (cleared_at IS NULL AND public.can_review_panic_lock(target_is_admin));

-- 5. Members read the founding dates, not who changed them.
REVOKE SELECT ON public.founding_settings FROM anon, authenticated;
GRANT SELECT (singleton, launch_date, required_ms, updated_at) ON public.founding_settings TO authenticated;

-- 6. Moderators read shipping proof only while the order is under review or held.
DROP POLICY IF EXISTS "Admins and moderators read shipping submissions" ON public.market_order_shipments;
CREATE POLICY "Admins read all, moderators read active shipping submissions" ON public.market_order_shipments FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR ((SELECT public.has_role((SELECT auth.uid()), 'moderator')) AND EXISTS (
      SELECT 1 FROM public.market_orders o WHERE o.id = market_order_shipments.order_id
        AND ((o.workflow = 'test_xmr' AND o.status IN ('accepted','escrow'))
          OR (o.workflow = 'mainnet_xmr' AND o.status IN ('accepted','escrow','disputed','finalizing'))))));

-- 7. Store policies: the private notes are read only by the vendor and admins.
REVOKE SELECT ON public.vendor_store_policies FROM anon, authenticated;
GRANT SELECT (vendor_id, harm_reduction, harm_reduction_status, terms, requested_at, updated_at) ON public.vendor_store_policies TO authenticated;

CREATE OR REPLACE FUNCTION public.store_policy_notes(_vendor_id uuid DEFAULT NULL)
RETURNS TABLE(vendor_id uuid, exemption_note text, review_note text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.vendor_id, p.exemption_note, p.review_note FROM public.vendor_store_policies p
  WHERE (_vendor_id IS NULL OR p.vendor_id = _vendor_id)
    AND public.member_session_active() AND public.member_device_access()
    AND (public.has_role(auth.uid(), 'admin') OR public.owns_vendor(p.vendor_id));
$$;
REVOKE EXECUTE ON FUNCTION public.store_policy_notes(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.store_policy_notes(uuid) TO authenticated, service_role;

-- 8. An invite link works only while its creator may still invite.
-- Owner list mirrors public.is_site_owner(); keep the two in step. Mirrors inviteAllowance in src/lib/invite-rules.ts.
CREATE OR REPLACE FUNCTION public.account_invite_issuer_allowed(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id)
    AND NOT EXISTS (SELECT 1 FROM public.account_restrictions r WHERE r.user_id = _user_id
      AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until > now()))
    AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id = _user_id AND p.cleared_at IS NULL)
    AND (EXISTS (SELECT 1 FROM public.account_invite_permissions a WHERE a.user_id = _user_id)
      OR (_user_id IN (
            '0a1b5453-9ad7-4d9c-8785-905a71ca118f'::uuid,
            'e3461994-93a1-4710-b27c-f24087af74aa'::uuid,
            '41e5eb2f-ec6c-4379-bc35-e86b80845dec'::uuid)
          AND EXISTS (SELECT 1 FROM public.user_roles u WHERE u.user_id = _user_id AND u.role = 'admin')));
$$;
REVOKE EXECUTE ON FUNCTION public.account_invite_issuer_allowed(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_invite_issuer_allowed(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.account_invite_open(_token_hash text)
 RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.account_invites i
    WHERE i.token_hash = _token_hash AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
      AND public.account_invite_issuer_allowed(i.created_by));
$function$;

CREATE OR REPLACE FUNCTION public.claim_account_invite(_token_hash text, _claim_id uuid)
 RETURNS TABLE(id uuid, created_by uuid) LANGUAGE sql SET search_path TO 'public'
AS $function$
  UPDATE public.account_invites i SET claim_id = _claim_id, claimed_at = now()
  WHERE i.token_hash = _token_hash AND NOT i.multi_use AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
    AND (i.claim_id IS NULL OR i.claimed_at < now() - interval '2 minutes')
    AND public.account_invite_issuer_allowed(i.created_by)
  RETURNING i.id, i.created_by;
$function$;

CREATE OR REPLACE FUNCTION public.open_multi_use_invite(_token_hash text)
 RETURNS TABLE(id uuid, created_by uuid) LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT i.id, i.created_by FROM public.account_invites i
  WHERE i.token_hash = _token_hash AND i.multi_use AND i.revoked_at IS NULL AND i.expires_at > now()
    AND public.account_invite_issuer_allowed(i.created_by);
$function$;

CREATE OR REPLACE FUNCTION public.record_account_invite_join(_invite_id uuid, _user_id uuid)
 RETURNS boolean LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE done integer;
BEGIN
  INSERT INTO public.account_invite_uses (user_id, invite_id)
  SELECT _user_id, i.id FROM public.account_invites i
  WHERE i.id = _invite_id AND i.multi_use AND i.revoked_at IS NULL AND i.expires_at > now()
    AND public.account_invite_issuer_allowed(i.created_by)
  FOR SHARE OF i;
  GET DIAGNOSTICS done = ROW_COUNT;
  RETURN done = 1;
END $function$;