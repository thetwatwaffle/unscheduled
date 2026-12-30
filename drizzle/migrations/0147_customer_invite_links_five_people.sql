ALTER TABLE public.account_invites ADD COLUMN max_uses integer CHECK (max_uses IS NULL OR max_uses BETWEEN 1 AND 100);
COMMENT ON COLUMN public.account_invites.max_uses IS 'For a multi-use link: the most accounts that may join with it; NULL = no limit.';

DROP FUNCTION public.create_customer_account_invite(uuid, text, integer, integer);

CREATE FUNCTION public.create_customer_invite_link(_actor uuid, _token_hash text, _max_uses integer, _ttl_hours integer) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _vendor uuid; new_id uuid;
BEGIN
  SELECT g.vendor_id INTO _vendor FROM public.vendor_invite_grants g WHERE g.user_id = _actor;
  IF _vendor IS NULL OR NOT public.customer_invite_issuer_allowed(_actor, _vendor) THEN
    RAISE EXCEPTION 'no invite access' USING ERRCODE = 'P0001';
  END IF;
  IF _max_uses IS NULL OR _max_uses < 1 THEN RAISE EXCEPTION 'a customer link needs a limit' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.account_invites (token_hash, created_by, expires_at, vendor_id, customer_grant, multi_use, max_uses)
  VALUES (_token_hash, _actor, now() + make_interval(hours => _ttl_hours), _vendor, true, true, _max_uses)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.create_customer_invite_link(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_customer_invite_link(uuid, text, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.account_invite_open(_token_hash text) RETURNS boolean
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT EXISTS (SELECT 1 FROM public.account_invites i
    WHERE i.token_hash = _token_hash AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
      AND (i.max_uses IS NULL OR (SELECT count(*) FROM public.account_invite_uses u WHERE u.invite_id = i.id) < i.max_uses)
      AND CASE WHEN i.customer_grant THEN public.customer_invite_issuer_allowed(i.created_by, i.vendor_id)
               ELSE public.account_invite_issuer_allowed(i.created_by) END);
$function$;

CREATE OR REPLACE FUNCTION public.open_multi_use_invite(_token_hash text) RETURNS TABLE(id uuid, created_by uuid)
LANGUAGE sql STABLE SET search_path TO 'public' AS $function$
  SELECT i.id, i.created_by FROM public.account_invites i
  WHERE i.token_hash = _token_hash AND i.multi_use AND i.revoked_at IS NULL AND i.expires_at > now()
    AND (i.max_uses IS NULL OR (SELECT count(*) FROM public.account_invite_uses u WHERE u.invite_id = i.id) < i.max_uses)
    AND CASE WHEN i.customer_grant THEN public.customer_invite_issuer_allowed(i.created_by, i.vendor_id)
             ELSE public.account_invite_issuer_allowed(i.created_by) END;
$function$;

-- The link row is locked while a join is counted and written, so a capped link can never take one person too many.
CREATE OR REPLACE FUNCTION public.record_account_invite_join(_invite_id uuid, _user_id uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE _i public.account_invites;
BEGIN
  SELECT * INTO _i FROM public.account_invites i
  WHERE i.id = _invite_id AND i.multi_use AND i.revoked_at IS NULL AND i.expires_at > now()
  FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT (CASE WHEN _i.customer_grant THEN public.customer_invite_issuer_allowed(_i.created_by, _i.vendor_id)
               ELSE public.account_invite_issuer_allowed(_i.created_by) END) THEN RETURN false; END IF;
  IF _i.max_uses IS NOT NULL AND (SELECT count(*) FROM public.account_invite_uses u WHERE u.invite_id = _i.id) >= _i.max_uses THEN RETURN false; END IF;
  INSERT INTO public.account_invite_uses (user_id, invite_id) VALUES (_user_id, _i.id);
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.vendor_invite_grants_list(_vendor_id uuid)
RETURNS TABLE(user_id uuid, display_name text, granted_at timestamptz, joined bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT g.user_id, p.display_name, g.granted_at,
    (SELECT count(*) FROM public.account_invite_uses u JOIN public.account_invites i ON i.id = u.invite_id
      WHERE i.created_by = g.user_id AND i.customer_grant AND i.vendor_id = g.vendor_id)
  FROM public.vendor_invite_grants g JOIN public.profiles p ON p.id = g.user_id
  WHERE g.vendor_id = _vendor_id AND public.owns_vendor(_vendor_id)
    AND public.member_session_active() AND public.member_device_access()
  ORDER BY g.granted_at;
$$;