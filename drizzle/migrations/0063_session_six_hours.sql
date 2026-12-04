CREATE OR REPLACE FUNCTION public.member_session_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid())
  AND NOT EXISTS (SELECT 1 FROM public.account_restrictions r WHERE r.user_id=auth.uid() AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until>now() OR (r.invalid_before IS NOT NULL AND to_timestamp(coalesce((auth.jwt()->>'iat')::double precision,0))<=r.invalid_before)))
  AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id=auth.uid() AND p.cleared_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM public.member_sessions s WHERE s.session_id = nullif(auth.jwt()->>'session_id','')::uuid AND s.started_at < now() - interval '6 hours')
  AND (public.site_lockdown_exempt(auth.uid()) OR NOT EXISTS (SELECT 1 FROM public.site_lockdown l WHERE l.locked))
$$;

CREATE OR REPLACE FUNCTION public.touch_member_session(_session_id uuid, _user_id uuid, _ip inet) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _started timestamptz; _other inet;
BEGIN
  INSERT INTO public.member_sessions(session_id, user_id, ip) VALUES (_session_id, _user_id, _ip)
  ON CONFLICT (session_id) DO UPDATE SET last_seen_at = now(), ip = coalesce(excluded.ip, member_sessions.ip)
  RETURNING started_at INTO _started;
  DELETE FROM public.member_sessions WHERE last_seen_at < now() - interval '2 days';
  IF _ip IS NOT NULL THEN
    SELECT s.ip INTO _other FROM public.member_sessions s
     WHERE s.user_id = _user_id AND s.session_id <> _session_id AND s.ip IS NOT NULL AND s.ip <> _ip
       AND s.last_seen_at > now() - interval '5 minutes' AND s.started_at > now() - interval '6 hours' LIMIT 1;
    IF _other IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.account_security_alerts a WHERE a.user_id = _user_id AND a.kind = 'simultaneous_sessions' AND a.created_at > now() - interval '6 hours') THEN
      INSERT INTO public.account_security_alerts(user_id, kind, details) VALUES (_user_id, 'simultaneous_sessions', jsonb_build_object('addresses', jsonb_build_array(host(_ip), host(_other))));
    END IF;
  END IF;
  RETURN _started >= now() - interval '6 hours';
END $$;
REVOKE EXECUTE ON FUNCTION public.touch_member_session(uuid, uuid, inet) FROM public, anon, authenticated;