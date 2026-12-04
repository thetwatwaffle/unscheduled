CREATE TABLE public.account_login_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  ip inet NOT NULL,
  device text NOT NULL DEFAULT 'Unknown device',
  signed_in_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_login_history_user_idx ON public.account_login_history (user_id, signed_in_at DESC);
CREATE INDEX account_login_history_time_idx ON public.account_login_history (signed_in_at);
GRANT SELECT ON public.account_login_history TO authenticated;
GRANT ALL ON public.account_login_history TO service_role;
ALTER TABLE public.account_login_history ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.login_security_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  officer_user_id uuid,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.login_security_settings (singleton) VALUES (true);
GRANT SELECT ON public.login_security_settings TO authenticated;
GRANT ALL ON public.login_security_settings TO service_role;
ALTER TABLE public.login_security_settings ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_site_owner()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.member_session_active() AND public.has_role(auth.uid(), 'admin') AND auth.uid() IN (
    '0a1b5453-9ad7-4d9c-8785-905a71ca118f'::uuid,
    'e3461994-93a1-4710-b27c-f24087af74aa'::uuid,
    '41e5eb2f-ec6c-4379-bc35-e86b80845dec'::uuid);
$$;
CREATE OR REPLACE FUNCTION public.can_review_login_security()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_site_owner() OR (
    public.member_session_active() AND public.has_role(auth.uid(), 'admin')
    AND EXISTS (SELECT 1 FROM public.login_security_settings s WHERE s.officer_user_id = auth.uid()));
$$;
REVOKE EXECUTE ON FUNCTION public.is_site_owner() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.can_review_login_security() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_site_owner() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_review_login_security() TO authenticated, service_role;

CREATE POLICY "Members read own sign-ins; owner and security officer read all" ON public.account_login_history
FOR SELECT TO authenticated
USING ((user_id = auth.uid() AND public.member_session_active()) OR public.can_review_login_security());
CREATE POLICY "Active session required" ON public.account_login_history AS RESTRICTIVE
FOR ALL TO authenticated USING (public.member_session_active());

CREATE POLICY "Reviewers read security settings" ON public.login_security_settings
FOR SELECT TO authenticated USING (public.can_review_login_security());

CREATE OR REPLACE FUNCTION public.set_security_officer(_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_site_owner() THEN RAISE EXCEPTION 'Only the owner can choose the security officer.'; END IF;
  IF _user_id IS NOT NULL AND NOT public.has_role(_user_id, 'admin') THEN RAISE EXCEPTION 'The security officer must be an admin.'; END IF;
  UPDATE public.login_security_settings SET officer_user_id = _user_id, updated_by = auth.uid(), updated_at = now() WHERE singleton;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_security_officer(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_security_officer(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_member_login(_user_id uuid, _ip inet, _device text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.account_login_history WHERE signed_in_at < now() - interval '180 days';
  INSERT INTO public.account_login_history (user_id, ip, device) VALUES (_user_id, _ip, left(coalesce(nullif(_device, ''), 'Unknown device'), 80));
END $$;
REVOKE EXECUTE ON FUNCTION public.record_member_login(uuid, inet, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_member_login(uuid, inet, text) TO service_role;