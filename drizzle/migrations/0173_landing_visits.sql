CREATE TABLE public.landing_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ip inet NOT NULL,
  device text NOT NULL CHECK (char_length(device) <= 80),
  user_agent text NOT NULL DEFAULT '' CHECK (char_length(user_agent) <= 400),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 2000),
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX landing_visits_seen_at_idx ON public.landing_visits (seen_at DESC, id);
CREATE INDEX landing_visits_ip_idx ON public.landing_visits (ip, seen_at DESC);
ALTER TABLE public.landing_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.landing_visits FROM anon, authenticated;
GRANT SELECT ON public.landing_visits TO authenticated;
GRANT ALL ON public.landing_visits TO service_role;
CREATE POLICY "Active sessions only" ON public.landing_visits AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Owner and security officer read landing visits" ON public.landing_visits FOR SELECT TO authenticated
  USING ((SELECT public.can_review_login_security()));

-- Saves one landing-page visit. Old rows are cleared on the way, the same address is saved at most
-- once every ten minutes, and the list is capped so a flood of requests cannot fill the database.
CREATE OR REPLACE FUNCTION public.record_landing_visit(_ip inet, _device text, _user_agent text, _details jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM public.landing_visits WHERE seen_at < now() - interval '7 days';
  IF EXISTS (SELECT 1 FROM public.landing_visits WHERE ip = _ip AND seen_at > now() - interval '10 minutes') THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.landing_visits) >= 20000 THEN RETURN; END IF;
  INSERT INTO public.landing_visits (ip, device, user_agent, details)
  VALUES (_ip, left(_device, 80), left(coalesce(_user_agent, ''), 400), coalesce(_details, '{}'::jsonb));
END $$;
REVOKE EXECUTE ON FUNCTION public.record_landing_visit(inet, text, text, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_landing_visit(inet, text, text, jsonb) TO service_role;