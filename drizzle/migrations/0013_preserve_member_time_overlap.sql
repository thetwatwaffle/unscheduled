CREATE OR REPLACE FUNCTION public.record_member_time(_session_id uuid, _elapsed_ms integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
 INSERT INTO public.member_time_sessions(user_id, session_id, last_ping_at) VALUES (_user, _session_id, _now) ON CONFLICT (user_id, session_id) DO UPDATE SET last_ping_at = excluded.last_ping_at;
 DELETE FROM public.member_time_sessions WHERE user_id = _user AND last_ping_at < _now - interval '1 day';
END;
$$;
REVOKE ALL ON FUNCTION public.record_member_time(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_member_time(uuid, integer) TO authenticated;