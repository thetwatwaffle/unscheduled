CREATE TABLE public.founding_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  launch_date date,
  required_ms bigint NOT NULL DEFAULT 180000000 CHECK (required_ms = 180000000),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.founding_settings TO authenticated;
GRANT ALL ON public.founding_settings TO service_role;
ALTER TABLE public.founding_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read founding settings" ON public.founding_settings FOR SELECT TO authenticated USING (public.member_session_active());
CREATE POLICY "Admins manage founding settings" ON public.founding_settings FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active()) WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND updated_by = auth.uid());
INSERT INTO public.founding_settings (singleton, launch_date) VALUES (true, null);

CREATE OR REPLACE FUNCTION public.grant_founding_tier(_user_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _settings public.founding_settings%ROWTYPE;
  _total bigint;
BEGIN
  IF auth.uid() IS DISTINCT FROM _user_id OR NOT public.member_session_active() THEN RETURN false; END IF;
  SELECT * INTO _settings FROM public.founding_settings WHERE singleton = true;
  IF _settings.launch_date IS NULL OR clock_timestamp() < _settings.launch_date::timestamptz OR clock_timestamp() >= (_settings.launch_date::timestamptz + interval '3 months') THEN RETURN false; END IF;
  SELECT total_ms INTO _total FROM public.member_time_totals WHERE user_id = _user_id;
  IF COALESCE(_total, 0) < _settings.required_ms THEN RETURN false; END IF;
  INSERT INTO public.member_tiers (user_id, tier, grant_kind, granted_by)
  VALUES (_user_id, 'privileged', 'early_adopter', null)
  ON CONFLICT (user_id) DO UPDATE SET tier = 'privileged', grant_kind = 'early_adopter', granted_by = null, updated_at = now()
  WHERE public.member_tiers.tier = 'disciple';
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.grant_founding_tier(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.grant_founding_tier(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_member_time(_session_id uuid, _elapsed_ms integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
 _user uuid := auth.uid();
 _now timestamptz := clock_timestamp();
 _previous timestamptz;
 _accounted timestamptz;
 _duration double precision;
 _credit bigint := 0;
BEGIN
 IF _user IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Active member session required'; END IF;
 IF _session_id IS NULL OR _elapsed_ms IS NULL OR _elapsed_ms < 0 OR _elapsed_ms > 45000 THEN RAISE EXCEPTION 'Invalid time interval'; END IF;
 INSERT INTO public.member_time_totals(user_id) VALUES (_user) ON CONFLICT DO NOTHING;
 SELECT accounted_until INTO _accounted FROM public.member_time_totals WHERE user_id = _user FOR UPDATE;
 _now := clock_timestamp();
 SELECT last_ping_at INTO _previous FROM public.member_time_sessions WHERE user_id = _user AND session_id = _session_id;
 IF _previous IS NOT NULL AND _now - _previous <= interval '60 seconds' THEN
   _duration := greatest(0, least(_elapsed_ms, extract(epoch FROM (_now - _previous)) * 1000, 45000));
   _credit := greatest(0, floor(extract(epoch FROM (_now - greatest(_now - _duration * interval '1 millisecond', coalesce(_accounted, _now - _duration * interval '1 millisecond')))) * 1000))::bigint;
 END IF;
 UPDATE public.member_time_totals SET total_ms = total_ms + _credit, accounted_until = CASE WHEN _credit > 0 OR accounted_until IS NULL THEN _now ELSE accounted_until END WHERE user_id = _user;
 PERFORM public.grant_founding_tier(_user);
 INSERT INTO public.member_time_sessions(user_id, session_id, last_ping_at) VALUES (_user, _session_id, _now) ON CONFLICT (user_id, session_id) DO UPDATE SET last_ping_at = excluded.last_ping_at;
 DELETE FROM public.member_time_sessions WHERE user_id = _user AND last_ping_at < _now - interval '1 day';
END;
$function$;