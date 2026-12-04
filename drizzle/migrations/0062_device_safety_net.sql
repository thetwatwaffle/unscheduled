CREATE TABLE public.member_privacy_pins (
  user_id uuid PRIMARY KEY,
  pin_hash text NOT NULL,
  panic_hash text NOT NULL,
  failed_attempts integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.member_privacy_pins TO service_role;
ALTER TABLE public.member_privacy_pins ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.member_sessions (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  ip inet,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX member_sessions_user_idx ON public.member_sessions(user_id, last_seen_at);
GRANT ALL ON public.member_sessions TO service_role;
ALTER TABLE public.member_sessions ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.account_security_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('new_address','simultaneous_sessions')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
CREATE INDEX account_security_alerts_open_idx ON public.account_security_alerts(created_at DESC) WHERE reviewed_at IS NULL;
GRANT SELECT ON public.account_security_alerts TO authenticated;
GRANT ALL ON public.account_security_alerts TO service_role;
ALTER TABLE public.account_security_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Security reviewers read alerts" ON public.account_security_alerts FOR SELECT TO authenticated USING (public.can_review_login_security());

CREATE TABLE public.site_lockdown (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  locked boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.site_lockdown(singleton, locked) VALUES (true, false);
GRANT ALL ON public.site_lockdown TO service_role;
ALTER TABLE public.site_lockdown ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.site_lockdown_exempt(_user_id uuid) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT _user_id = '0a1b5453-9ad7-4d9c-8785-905a71ca118f'::uuid;
$$;

CREATE OR REPLACE FUNCTION public.member_session_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid())
  AND NOT EXISTS (SELECT 1 FROM public.account_restrictions r WHERE r.user_id=auth.uid() AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until>now() OR (r.invalid_before IS NOT NULL AND to_timestamp(coalesce((auth.jwt()->>'iat')::double precision,0))<=r.invalid_before)))
  AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id=auth.uid() AND p.cleared_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM public.member_sessions s WHERE s.session_id = nullif(auth.jwt()->>'session_id','')::uuid AND s.started_at < now() - interval '12 hours')
  AND (public.site_lockdown_exempt(auth.uid()) OR NOT EXISTS (SELECT 1 FROM public.site_lockdown l WHERE l.locked))
$$;

CREATE OR REPLACE FUNCTION public.privacy_pin_status() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.member_session_active() AND EXISTS (SELECT 1 FROM public.member_privacy_pins WHERE user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.set_privacy_pin(_current text, _pin text, _panic text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _row public.member_privacy_pins;
BEGIN
  IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _row FROM public.member_privacy_pins WHERE user_id = auth.uid();
  IF FOUND AND (coalesce(_current,'') = '' OR crypt(_current, _row.pin_hash) <> _row.pin_hash) THEN RAISE EXCEPTION 'Your current unlock code is incorrect.' USING ERRCODE='P0001'; END IF;
  IF _pin IS NULL AND _panic IS NULL THEN
    DELETE FROM public.member_privacy_pins WHERE user_id = auth.uid(); RETURN;
  END IF;
  IF _pin !~ '^[0-9]{4,8}$' OR _panic !~ '^[0-9]{4,8}$' THEN RAISE EXCEPTION 'Codes must be 4 to 8 digits.' USING ERRCODE='P0001'; END IF;
  IF _pin = _panic THEN RAISE EXCEPTION 'The panic code must be different from the unlock code.' USING ERRCODE='P0001'; END IF;
  INSERT INTO public.member_privacy_pins(user_id, pin_hash, panic_hash) VALUES (auth.uid(), crypt(_pin, gen_salt('bf')), crypt(_panic, gen_salt('bf')))
  ON CONFLICT (user_id) DO UPDATE SET pin_hash = excluded.pin_hash, panic_hash = excluded.panic_hash, failed_attempts = 0, updated_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.verify_privacy_pin(_pin text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _row public.member_privacy_pins;
BEGIN
  IF NOT public.member_session_active() THEN RETURN 'signed_out'; END IF;
  SELECT * INTO _row FROM public.member_privacy_pins WHERE user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RETURN 'ok'; END IF;
  IF crypt(coalesce(_pin,''), _row.panic_hash) = _row.panic_hash THEN
    PERFORM public.panic_lock_account(auth.uid(), NULL);
    RETURN 'wrong';
  END IF;
  IF crypt(coalesce(_pin,''), _row.pin_hash) = _row.pin_hash THEN
    UPDATE public.member_privacy_pins SET failed_attempts = 0 WHERE user_id = auth.uid();
    RETURN 'ok';
  END IF;
  UPDATE public.member_privacy_pins SET failed_attempts = failed_attempts + 1 WHERE user_id = auth.uid();
  IF _row.failed_attempts + 1 >= 5 THEN
    UPDATE public.member_privacy_pins SET failed_attempts = 0 WHERE user_id = auth.uid();
    PERFORM public.panic_lock_account(auth.uid(), NULL);
    RETURN 'locked';
  END IF;
  RETURN 'wrong';
END $$;

CREATE OR REPLACE FUNCTION public.lock_my_account() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  PERFORM public.panic_lock_account(auth.uid(), NULL);
END $$;

CREATE OR REPLACE FUNCTION public.review_security_alert(_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_review_login_security() THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE='P0001'; END IF;
  UPDATE public.account_security_alerts SET reviewed_at = now(), reviewed_by = auth.uid() WHERE id = _id AND reviewed_at IS NULL;
END $$;

-- Service-only: track a session, expire it, and raise alerts.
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
       AND s.last_seen_at > now() - interval '5 minutes' AND s.started_at > now() - interval '12 hours' LIMIT 1;
    IF _other IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.account_security_alerts a WHERE a.user_id = _user_id AND a.kind = 'simultaneous_sessions' AND a.created_at > now() - interval '6 hours') THEN
      INSERT INTO public.account_security_alerts(user_id, kind, details) VALUES (_user_id, 'simultaneous_sessions', jsonb_build_object('addresses', jsonb_build_array(host(_ip), host(_other))));
    END IF;
  END IF;
  RETURN _started >= now() - interval '12 hours';
END $$;

CREATE OR REPLACE FUNCTION public.record_member_login(_user_id uuid, _ip inet, _device text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.account_login_history WHERE signed_in_at < now() - interval '180 days';
  IF _ip IS NOT NULL AND EXISTS (SELECT 1 FROM public.account_login_history h WHERE h.user_id = _user_id)
     AND NOT EXISTS (SELECT 1 FROM public.account_login_history h WHERE h.user_id = _user_id AND h.ip = _ip) THEN
    INSERT INTO public.account_security_alerts(user_id, kind, details) VALUES (_user_id, 'new_address', jsonb_build_object('address', host(_ip), 'device', left(coalesce(nullif(_device,''),'Unknown device'),80)));
  END IF;
  INSERT INTO public.account_login_history (user_id, ip, device) VALUES (_user_id, _ip, left(coalesce(nullif(_device, ''), 'Unknown device'), 80));
END $$;

CREATE OR REPLACE FUNCTION public.toggle_site_lockdown() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _locked boolean;
BEGIN
  UPDATE public.site_lockdown SET locked = NOT locked, changed_at = now() WHERE singleton RETURNING locked INTO _locked;
  RETURN _locked;
END $$;

REVOKE EXECUTE ON FUNCTION public.touch_member_session(uuid, uuid, inet), public.toggle_site_lockdown() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.touch_member_session(uuid, uuid, inet), public.toggle_site_lockdown() TO service_role;
REVOKE EXECUTE ON FUNCTION public.privacy_pin_status(), public.set_privacy_pin(text,text,text), public.verify_privacy_pin(text), public.lock_my_account(), public.review_security_alert(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.privacy_pin_status(), public.set_privacy_pin(text,text,text), public.verify_privacy_pin(text), public.lock_my_account(), public.review_security_alert(uuid) TO authenticated, service_role;