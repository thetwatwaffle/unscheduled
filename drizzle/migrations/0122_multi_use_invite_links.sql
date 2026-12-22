ALTER TABLE public.account_invites ADD COLUMN multi_use boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.account_invites.multi_use IS 'true = 24-hour link many people may join with; joins are in account_invite_uses and used_at stays null.';

CREATE TABLE public.account_invite_uses (
  user_id uuid PRIMARY KEY,
  invite_id uuid NOT NULL REFERENCES public.account_invites(id) ON DELETE CASCADE,
  used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_invite_uses_invite_idx ON public.account_invite_uses (invite_id, used_at DESC);
GRANT ALL ON public.account_invite_uses TO service_role;
ALTER TABLE public.account_invite_uses ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.account_invite_uses IS 'Accounts created through a multi-use invite link. Server-only: no browser role has access.';

-- One-time links: unchanged, but they never count or claim a multi-use link.
CREATE OR REPLACE FUNCTION public.create_account_invite(_actor uuid, _token_hash text, _max_open integer, _ttl_hours integer)
RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE new_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('account_invite:' || _actor::text, 0));
  IF _max_open IS NOT NULL AND (
    SELECT count(*) FROM public.account_invites
    WHERE created_by = _actor AND NOT multi_use AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
  ) >= _max_open THEN
    RAISE EXCEPTION 'invite limit reached' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.account_invites (token_hash, created_by, expires_at)
  VALUES (_token_hash, _actor, now() + make_interval(hours => _ttl_hours))
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION public.claim_account_invite(_token_hash text, _claim_id uuid)
RETURNS TABLE (id uuid, created_by uuid) LANGUAGE sql SET search_path TO 'public' AS $$
  UPDATE public.account_invites i SET claim_id = _claim_id, claimed_at = now()
  WHERE i.token_hash = _token_hash AND NOT i.multi_use AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
    AND (i.claim_id IS NULL OR i.claimed_at < now() - interval '2 minutes')
  RETURNING i.id, i.created_by;
$$;

CREATE FUNCTION public.create_multi_use_account_invite(_actor uuid, _token_hash text, _ttl_hours integer, _vendor_id uuid)
RETURNS uuid LANGUAGE sql SET search_path TO 'public' AS $$
  INSERT INTO public.account_invites (token_hash, created_by, expires_at, multi_use, vendor_id)
  VALUES (_token_hash, _actor, now() + make_interval(hours => _ttl_hours), true, _vendor_id)
  RETURNING id;
$$;

-- Which still-working multi-use link a token belongs to (nothing for one-time, shut-down or expired links).
CREATE FUNCTION public.open_multi_use_invite(_token_hash text)
RETURNS TABLE (id uuid, created_by uuid) LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT i.id, i.created_by FROM public.account_invites i
  WHERE i.token_hash = _token_hash AND i.multi_use AND i.revoked_at IS NULL AND i.expires_at > now();
$$;

-- Records a join only while the link is still working; false means the new account must be removed.
CREATE FUNCTION public.record_account_invite_join(_invite_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE done integer;
BEGIN
  INSERT INTO public.account_invite_uses (user_id, invite_id)
  SELECT _user_id, i.id FROM public.account_invites i
  WHERE i.id = _invite_id AND i.multi_use AND i.revoked_at IS NULL AND i.expires_at > now()
  FOR SHARE OF i;
  GET DIAGNOSTICS done = ROW_COUNT;
  RETURN done = 1;
END $$;

REVOKE ALL ON FUNCTION public.create_multi_use_account_invite(uuid, text, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.open_multi_use_invite(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_account_invite_join(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_multi_use_account_invite(uuid, text, integer, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.open_multi_use_invite(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_account_invite_join(uuid, uuid) TO service_role;

-- Members who joined through a multi-use link follow the same vendor rule as one-time invites.
CREATE OR REPLACE FUNCTION public.member_exclusive_vendor()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT v.id
  FROM (
    SELECT a.vendor_id, a.created_by FROM public.account_invites a WHERE a.used_by = auth.uid()
    UNION ALL
    SELECT a.vendor_id, a.created_by FROM public.account_invite_uses u JOIN public.account_invites a ON a.id = u.invite_id WHERE u.user_id = auth.uid()
  ) i
  JOIN public.vendors v ON v.id = COALESCE(i.vendor_id, (SELECT c.id FROM public.vendors c WHERE c.user_id = i.created_by))
  JOIN public.vendor_customer_locks l ON l.vendor_id = v.id
  WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role IN ('admin','moderator','staff'))
    AND NOT EXISTS (SELECT 1 FROM public.vendors mine WHERE mine.user_id = auth.uid())
  LIMIT 1
$$;