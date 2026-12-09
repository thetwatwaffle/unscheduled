CREATE TABLE public.account_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  claim_id uuid,
  claimed_at timestamptz,
  used_at timestamptz,
  used_by uuid,
  revoked_at timestamptz,
  revoked_by uuid
);
CREATE INDEX account_invites_created_by_idx ON public.account_invites (created_by, created_at DESC);
GRANT ALL ON public.account_invites TO service_role;
ALTER TABLE public.account_invites ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.account_invites IS 'One-time account invite links. Server-only: no browser role has access; the raw link token is never stored.';

CREATE FUNCTION public.create_account_invite(_actor uuid, _token_hash text, _max_open integer, _ttl_hours integer)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE new_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('account_invite:' || _actor::text, 0));
  IF _max_open IS NOT NULL AND (
    SELECT count(*) FROM public.account_invites
    WHERE created_by = _actor AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
  ) >= _max_open THEN
    RAISE EXCEPTION 'invite limit reached' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.account_invites (token_hash, created_by, expires_at)
  VALUES (_token_hash, _actor, now() + make_interval(hours => _ttl_hours))
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

CREATE FUNCTION public.claim_account_invite(_token_hash text, _claim_id uuid)
RETURNS TABLE (id uuid, created_by uuid) LANGUAGE sql SET search_path = public AS $$
  UPDATE public.account_invites i SET claim_id = _claim_id, claimed_at = now()
  WHERE i.token_hash = _token_hash AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
    AND (i.claim_id IS NULL OR i.claimed_at < now() - interval '2 minutes')
  RETURNING i.id, i.created_by;
$$;

CREATE FUNCTION public.account_invite_open(_token_hash text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.account_invites
    WHERE token_hash = _token_hash AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now());
$$;

REVOKE ALL ON FUNCTION public.create_account_invite(uuid, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_account_invite(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.account_invite_open(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_account_invite(uuid, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_account_invite(text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.account_invite_open(text) TO service_role;