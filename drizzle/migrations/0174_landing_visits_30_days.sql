CREATE OR REPLACE FUNCTION public.record_landing_visit(_ip inet, _device text, _user_agent text, _details jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM public.landing_visits WHERE seen_at < now() - interval '30 days';
  IF EXISTS (SELECT 1 FROM public.landing_visits WHERE ip = _ip AND seen_at > now() - interval '10 minutes') THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.landing_visits) >= 20000 THEN RETURN; END IF;
  INSERT INTO public.landing_visits (ip, device, user_agent, details)
  VALUES (_ip, left(_device, 80), left(coalesce(_user_agent, ''), 400), coalesce(_details, '{}'::jsonb));
END $$;
REVOKE EXECUTE ON FUNCTION public.record_landing_visit(inet, text, text, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_landing_visit(inet, text, text, jsonb) TO service_role;