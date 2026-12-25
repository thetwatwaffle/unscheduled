ALTER TABLE public.account_invites ADD COLUMN customer_grant boolean NOT NULL DEFAULT false;

CREATE TABLE public.vendor_invite_grants (
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vendor_id, user_id),
  UNIQUE (user_id)
);
GRANT ALL ON public.vendor_invite_grants TO service_role;
ALTER TABLE public.vendor_invite_grants ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.vendor_invite_grants
  FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();

-- A customer's link works only while the vendor's grant stands and neither account is shut out.
CREATE FUNCTION public.customer_invite_issuer_allowed(_user_id uuid, _vendor_id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT _vendor_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id)
    AND EXISTS (SELECT 1 FROM public.vendor_invite_grants g JOIN public.vendors v ON v.id = g.vendor_id
      WHERE g.user_id = _user_id AND g.vendor_id = _vendor_id
        AND NOT EXISTS (SELECT 1 FROM public.account_restrictions vr WHERE vr.user_id = v.user_id
          AND (vr.banned_at IS NOT NULL OR vr.ip_banned_at IS NOT NULL)))
    AND NOT EXISTS (SELECT 1 FROM public.account_restrictions r WHERE r.user_id = _user_id
      AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until > now()))
    AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id = _user_id AND p.cleared_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.customer_invite_issuer_allowed(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.customer_invite_issuer_allowed(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.account_invite_open(_token_hash text) RETURNS boolean
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.account_invites i
    WHERE i.token_hash = _token_hash AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
      AND CASE WHEN i.customer_grant THEN public.customer_invite_issuer_allowed(i.created_by, i.vendor_id)
               ELSE public.account_invite_issuer_allowed(i.created_by) END);
$function$;

CREATE OR REPLACE FUNCTION public.claim_account_invite(_token_hash text, _claim_id uuid) RETURNS TABLE(id uuid, created_by uuid)
LANGUAGE sql SET search_path TO 'public' AS $function$
  UPDATE public.account_invites i SET claim_id = _claim_id, claimed_at = now()
  WHERE i.token_hash = _token_hash AND NOT i.multi_use AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
    AND (i.claim_id IS NULL OR i.claimed_at < now() - interval '2 minutes')
    AND CASE WHEN i.customer_grant THEN public.customer_invite_issuer_allowed(i.created_by, i.vendor_id)
             ELSE public.account_invite_issuer_allowed(i.created_by) END
  RETURNING i.id, i.created_by;
$function$;

-- Counts and inserts in one step, so the daily cap holds across tabs.
CREATE FUNCTION public.create_customer_account_invite(_actor uuid, _token_hash text, _per_day integer, _ttl_hours integer) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _vendor uuid; new_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('account_invite:' || _actor::text, 0));
  SELECT g.vendor_id INTO _vendor FROM public.vendor_invite_grants g WHERE g.user_id = _actor;
  IF _vendor IS NULL OR NOT public.customer_invite_issuer_allowed(_actor, _vendor) THEN
    RAISE EXCEPTION 'no invite access' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.account_invites
      WHERE created_by = _actor AND customer_grant AND revoked_at IS NULL AND created_at > now() - interval '24 hours') >= _per_day THEN
    RAISE EXCEPTION 'invite limit reached' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.account_invites (token_hash, created_by, expires_at, vendor_id, customer_grant)
  VALUES (_token_hash, _actor, now() + make_interval(hours => _ttl_hours), _vendor, true)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.create_customer_account_invite(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_account_invite(uuid, text, integer, integer) TO service_role;

-- The member's own answer only: the store that gave them invite access, if any.
CREATE FUNCTION public.my_vendor_invite_store() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.name FROM public.vendor_invite_grants g JOIN public.vendors v ON v.id = g.vendor_id
  WHERE g.user_id = auth.uid() AND public.member_session_active()
    AND public.customer_invite_issuer_allowed(g.user_id, g.vendor_id);
$$;
REVOKE ALL ON FUNCTION public.my_vendor_invite_store() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_vendor_invite_store() TO authenticated, service_role;

CREATE FUNCTION public.vendor_invite_grants_list(_vendor_id uuid)
RETURNS TABLE(user_id uuid, display_name text, granted_at timestamptz, joined bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.user_id, p.display_name, g.granted_at,
    (SELECT count(*) FROM public.account_invites i WHERE i.created_by = g.user_id AND i.customer_grant AND i.vendor_id = g.vendor_id AND i.used_at IS NOT NULL)
  FROM public.vendor_invite_grants g JOIN public.profiles p ON p.id = g.user_id
  WHERE g.vendor_id = _vendor_id AND public.owns_vendor(_vendor_id)
    AND public.member_session_active() AND public.member_device_access()
  ORDER BY g.granted_at;
$$;
REVOKE ALL ON FUNCTION public.vendor_invite_grants_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_invite_grants_list(uuid) TO authenticated, service_role;

CREATE FUNCTION public.grant_vendor_invite_access(_vendor_id uuid, _username text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _member uuid; _wanted text := lower(btrim(COALESCE(_username, ''))); _other uuid;
BEGIN
  IF NOT public.can_run_vendor_event(_vendor_id) THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vendor_invite_grants:' || _vendor_id::text, 0));
  IF length(_wanted) = 0 OR length(_wanted) > 64 THEN RAISE EXCEPTION 'Type the member''s username.'; END IF;
  SELECT p.id INTO _member FROM public.profiles p
    WHERE lower(p.username) = _wanted OR lower(p.display_name) = _wanted
    ORDER BY (lower(p.username) = _wanted) DESC LIMIT 1;
  IF _member IS NULL THEN RAISE EXCEPTION 'No member has that username.'; END IF;
  IF _member = auth.uid() THEN RAISE EXCEPTION 'You can''t add yourself.'; END IF;
  SELECT g.vendor_id INTO _other FROM public.vendor_invite_grants g WHERE g.user_id = _member;
  IF _other = _vendor_id THEN RAISE EXCEPTION 'That member already has invite access from your store.'; END IF;
  IF _other IS NOT NULL THEN RAISE EXCEPTION 'That member already has invite access from another store.'; END IF;
  IF (SELECT count(*) FROM public.vendor_invite_grants g WHERE g.vendor_id = _vendor_id) >= 5 THEN
    RAISE EXCEPTION 'You have already given invite access to 5 customers. Remove one first.';
  END IF;
  INSERT INTO public.vendor_invite_grants (vendor_id, user_id) VALUES (_vendor_id, _member);
END $$;
REVOKE ALL ON FUNCTION public.grant_vendor_invite_access(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grant_vendor_invite_access(uuid, text) TO authenticated, service_role;

-- Taking access away also kills the links that customer has not had used yet.
CREATE FUNCTION public.revoke_vendor_invite_access(_vendor_id uuid, _user_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_run_vendor_event(_vendor_id) THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.vendor_invite_grants g WHERE g.vendor_id = _vendor_id AND g.user_id = _user_id;
  UPDATE public.account_invites i SET revoked_at = now(), revoked_by = auth.uid()
  WHERE i.created_by = _user_id AND i.customer_grant AND i.vendor_id = _vendor_id AND i.used_at IS NULL AND i.revoked_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.revoke_vendor_invite_access(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_vendor_invite_access(uuid, uuid) TO authenticated, service_role;