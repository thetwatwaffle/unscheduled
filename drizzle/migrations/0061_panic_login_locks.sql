CREATE TABLE public.account_panic_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  ip inet,
  target_is_admin boolean NOT NULL DEFAULT false,
  locked_at timestamptz NOT NULL DEFAULT now(),
  cleared_at timestamptz,
  cleared_by uuid
);
CREATE UNIQUE INDEX account_panic_locks_open_idx ON public.account_panic_locks (user_id) WHERE cleared_at IS NULL;
GRANT SELECT ON public.account_panic_locks TO authenticated;
GRANT ALL ON public.account_panic_locks TO service_role;
ALTER TABLE public.account_panic_locks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.member_session_active()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid()) AND NOT EXISTS (SELECT 1 FROM public.account_restrictions r WHERE r.user_id=auth.uid() AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until>now() OR (r.invalid_before IS NOT NULL AND to_timestamp(coalesce((auth.jwt()->>'iat')::double precision,0))<=r.invalid_before))) AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id=auth.uid() AND p.cleared_at IS NULL) $function$;

CREATE OR REPLACE FUNCTION public.can_review_panic_lock(_target_is_admin boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _target_is_admin THEN public.is_site_owner()
    ELSE public.member_session_active() AND public.has_role(auth.uid(), 'admin') END;
$$;
REVOKE EXECUTE ON FUNCTION public.can_review_panic_lock(boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_review_panic_lock(boolean) TO authenticated, service_role;

CREATE POLICY "Admins see panic locks; admin-account locks owner only" ON public.account_panic_locks
FOR SELECT TO authenticated USING (public.can_review_panic_lock(target_is_admin));

CREATE OR REPLACE FUNCTION public.panic_lock_account(_user_id uuid, _ip inet)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.account_panic_locks (user_id, ip, target_is_admin)
  VALUES (_user_id, _ip, public.has_role(_user_id, 'admin'))
  ON CONFLICT (user_id) WHERE cleared_at IS NULL DO NOTHING;
  INSERT INTO public.account_restrictions (user_id, invalid_before) VALUES (_user_id, now())
  ON CONFLICT (user_id) DO UPDATE SET invalid_before = now();
END $$;
REVOKE EXECUTE ON FUNCTION public.panic_lock_account(uuid, inet) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.panic_lock_account(uuid, inet) TO service_role;

CREATE OR REPLACE FUNCTION public.clear_panic_lock(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _row public.account_panic_locks;
BEGIN
  SELECT * INTO _row FROM public.account_panic_locks WHERE id = _id AND cleared_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'This lock is already cleared.'; END IF;
  IF NOT public.can_review_panic_lock(_row.target_is_admin) THEN RAISE EXCEPTION 'You cannot unlock this account.'; END IF;
  IF _row.user_id = auth.uid() THEN RAISE EXCEPTION 'You cannot unlock your own account.'; END IF;
  UPDATE public.account_panic_locks SET cleared_at = now(), cleared_by = auth.uid() WHERE id = _id;
END $$;
REVOKE EXECUTE ON FUNCTION public.clear_panic_lock(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.clear_panic_lock(uuid) TO authenticated;