
CREATE TABLE public.prelaunch_access_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  account_user_id uuid NOT NULL REFERENCES public.profiles(id),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.prelaunch_access_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prelaunch_access_settings FROM anon, authenticated;
INSERT INTO public.prelaunch_access_settings (singleton, enabled, account_user_id)
VALUES (true, true, '0a1b5453-9ad7-4d9c-8785-905a71ca118f');

CREATE TABLE public.member_view_as_sessions (
  session_id uuid PRIMARY KEY,
  admin_id uuid NOT NULL,
  target_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '2 hours',
  ended_at timestamptz,
  ended_reason text
);
ALTER TABLE public.member_view_as_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.member_view_as_sessions FROM anon, authenticated;

CREATE FUNCTION public.is_view_as_session(_session_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _session_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.member_view_as_sessions v WHERE v.session_id = _session_id)
$$;

CREATE FUNCTION public.view_as_session_valid(_session_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _session_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.member_view_as_sessions v
    JOIN public.prelaunch_access_settings s ON s.singleton
    WHERE v.session_id = _session_id AND v.ended_at IS NULL AND v.expires_at > now()
      AND s.enabled AND s.account_user_id = v.admin_id
      AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = v.admin_id AND r.role = 'admin'))
$$;

CREATE FUNCTION public.current_session_is_view_as() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_view_as_session(nullif(auth.jwt()->>'session_id','')::uuid)
$$;

CREATE FUNCTION public.view_as_session_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.view_as_session_valid(nullif(auth.jwt()->>'session_id','')::uuid)
$$;

CREATE OR REPLACE FUNCTION public.member_account_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT auth.uid() IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid())
   AND NOT EXISTS (SELECT 1 FROM public.account_restrictions r WHERE r.user_id=auth.uid() AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until>now() OR (r.invalid_before IS NOT NULL AND to_timestamp(coalesce((auth.jwt()->>'iat')::double precision,0))<=r.invalid_before)))
   AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id=auth.uid() AND p.cleared_at IS NULL)
   AND NOT EXISTS (SELECT 1 FROM public.member_sessions s WHERE s.session_id = nullif(auth.jwt()->>'session_id','')::uuid AND s.started_at < now() - interval '6 hours')
   AND (public.site_lockdown_exempt(auth.uid()) OR NOT EXISTS (SELECT 1 FROM public.site_lockdown l WHERE l.locked))
   AND (NOT public.current_session_is_view_as() OR public.view_as_session_active())
$function$;

CREATE OR REPLACE FUNCTION public.privacy_session_unlocked() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT public.privacy_session_eligible() AND (NOT EXISTS(SELECT 1 FROM public.member_privacy_pins WHERE user_id=auth.uid()) OR EXISTS(SELECT 1 FROM public.member_device_unlocks WHERE user_id=auth.uid() AND session_id=nullif(auth.jwt()->>'session_id','') AND expires_at>now()) OR public.view_as_session_active());
$function$;

CREATE OR REPLACE FUNCTION public.privacy_unlock_status() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _has_pin boolean; _expiry timestamptz;
BEGIN
 IF NOT public.privacy_session_eligible() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT 1 FROM public.member_privacy_pins WHERE user_id=auth.uid()) AND NOT public.view_as_session_active() INTO _has_pin;
 SELECT expires_at INTO _expiry FROM public.member_device_unlocks WHERE user_id=auth.uid() AND session_id=nullif(auth.jwt()->>'session_id','');
 RETURN jsonb_build_object('hasPin',_has_pin,'unlocked',NOT _has_pin OR coalesce(_expiry>now(),false),'remainingMs',CASE WHEN _expiry>now() THEN floor(extract(epoch FROM (_expiry-now()))*1000)::bigint ELSE 0 END);
END $function$;

CREATE OR REPLACE FUNCTION public.member_feedback_status() RETURNS TABLE(due boolean, next_due_at timestamp with time zone)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT COALESCE(max(submitted_at) + interval '7 days' <= now(),true) AND NOT public.view_as_session_active(), max(submitted_at)+interval '7 days' FROM public.member_feedback WHERE user_id=auth.uid() AND public.member_session_active();
$function$;

CREATE OR REPLACE FUNCTION public.record_member_presence(_session_id uuid, _active boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$ BEGIN
 IF NOT public.member_session_active() OR _session_id IS NULL OR _active IS NULL THEN RAISE EXCEPTION 'Active session required'; END IF;
 IF public.view_as_session_active() THEN RETURN; END IF;
 INSERT INTO public.member_presence(user_id,session_id,active) VALUES(auth.uid(),_session_id,_active) ON CONFLICT(user_id,session_id) DO UPDATE SET last_seen_at=now(),active=excluded.active;
 DELETE FROM public.member_presence WHERE user_id=auth.uid() AND last_seen_at<now()-interval '1 day';
 END $function$;

CREATE OR REPLACE FUNCTION public.record_member_time(_session_id uuid, _elapsed_ms integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
 _user uuid := auth.uid();
 _now timestamptz := clock_timestamp();
 _previous timestamptz;
 _accounted timestamptz;
 _duration double precision;
 _credit bigint := 0;
BEGIN
 IF _user IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Active member session required'; END IF;
 IF public.view_as_session_active() THEN RETURN; END IF;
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

CREATE OR REPLACE FUNCTION public.touch_member_session(_session_id uuid, _user_id uuid, _ip inet) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _started timestamptz; _other inet; _view boolean := public.is_view_as_session(_session_id);
BEGIN
  -- A view-as session never stores the viewer's address on the member's account.
  INSERT INTO public.member_sessions(session_id, user_id, ip) VALUES (_session_id, _user_id, CASE WHEN _view THEN NULL ELSE _ip END)
  ON CONFLICT (session_id) DO UPDATE SET last_seen_at = now(), ip = CASE WHEN _view THEN NULL ELSE coalesce(excluded.ip, member_sessions.ip) END
  RETURNING started_at INTO _started;
  DELETE FROM public.member_sessions WHERE last_seen_at < now() - interval '2 days';
  IF _ip IS NOT NULL AND NOT _view THEN
    SELECT s.ip INTO _other FROM public.member_sessions s
     WHERE s.user_id = _user_id AND s.session_id <> _session_id AND s.ip IS NOT NULL AND s.ip <> _ip
       AND s.last_seen_at > now() - interval '5 minutes' AND s.started_at > now() - interval '6 hours' LIMIT 1;
    IF _other IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.account_security_alerts a WHERE a.user_id = _user_id AND a.kind = 'simultaneous_sessions' AND a.created_at > now() - interval '6 hours') THEN
      INSERT INTO public.account_security_alerts(user_id, kind, details) VALUES (_user_id, 'simultaneous_sessions', jsonb_build_object('addresses', jsonb_build_array(host(_ip), host(_other))));
    END IF;
  END IF;
  RETURN _started >= now() - interval '6 hours';
END $function$;

CREATE FUNCTION public.block_view_as_changes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.current_session_is_view_as() THEN RAISE EXCEPTION 'This cannot be changed while viewing as a member.' USING ERRCODE='42501'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.member_privacy_pins FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.pgp_public_keys FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.pgp_key_backups FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.member_agreement_acceptances FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.member_feedback FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();

CREATE FUNCTION public.prelaunch_view_as_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object(
    'enabled', coalesce((SELECT s.enabled FROM public.prelaunch_access_settings s WHERE s.singleton), false),
    'canUse', coalesce((SELECT s.enabled AND s.account_user_id = auth.uid() AND public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND NOT public.current_session_is_view_as() FROM public.prelaunch_access_settings s WHERE s.singleton), false),
    'isOwner', public.is_site_owner())
$$;

CREATE FUNCTION public.set_prelaunch_view_as(_enabled boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF _enabled IS NULL OR NOT public.is_site_owner() THEN RAISE EXCEPTION 'Owner access required.' USING ERRCODE='42501'; END IF;
  UPDATE public.prelaunch_access_settings SET enabled = _enabled, updated_by = auth.uid(), updated_at = now() WHERE singleton;
  IF NOT _enabled THEN
    UPDATE public.member_view_as_sessions SET ended_at = now(), ended_reason = 'switched off' WHERE ended_at IS NULL;
  END IF;
END $$;

CREATE FUNCTION public.view_as_current() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.view_as_session_active() THEN
    (SELECT jsonb_build_object('active', true, 'username', p.username, 'expiresAt', v.expires_at)
       FROM public.member_view_as_sessions v JOIN public.profiles p ON p.id = v.target_id
      WHERE v.session_id = nullif(auth.jwt()->>'session_id','')::uuid)
  ELSE jsonb_build_object('active', false) END
$$;

CREATE FUNCTION public.view_as_audit() RETURNS TABLE(session_id uuid, admin_username text, target_username text, started_at timestamptz, ended_at timestamptz, ended_reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_site_owner() THEN RAISE EXCEPTION 'Owner access required.' USING ERRCODE='42501'; END IF;
  RETURN QUERY SELECT v.session_id, a.username, t.username, v.started_at, v.ended_at, v.ended_reason
    FROM public.member_view_as_sessions v LEFT JOIN public.profiles a ON a.id = v.admin_id LEFT JOIN public.profiles t ON t.id = v.target_id
    ORDER BY v.started_at DESC LIMIT 50;
END $$;

CREATE FUNCTION public.begin_view_as_session(_session_id uuid, _admin_id uuid, _target_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF _session_id IS NULL OR _admin_id IS NULL OR _target_id IS NULL OR _admin_id = _target_id THEN RAISE EXCEPTION 'Invalid view-as request.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prelaunch_access_settings s WHERE s.singleton AND s.enabled AND s.account_user_id = _admin_id) THEN RAISE EXCEPTION 'View as member is switched off.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _admin_id AND r.role = 'admin') THEN RAISE EXCEPTION 'Admin access required.'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _target_id AND r.role = 'admin') OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _target_id) THEN RAISE EXCEPTION 'This account cannot be viewed.'; END IF;
  INSERT INTO public.member_view_as_sessions(session_id, admin_id, target_id) VALUES (_session_id, _admin_id, _target_id);
  PERFORM public.record_location_check_pass(_session_id::text, _target_id);
END $$;

REVOKE ALL ON FUNCTION public.is_view_as_session(uuid), public.view_as_session_valid(uuid), public.current_session_is_view_as(), public.begin_view_as_session(uuid, uuid, uuid), public.block_view_as_changes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_view_as_session(uuid), public.view_as_session_valid(uuid), public.begin_view_as_session(uuid, uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.view_as_session_active(), public.prelaunch_view_as_status(), public.set_prelaunch_view_as(boolean), public.view_as_current(), public.view_as_audit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.view_as_session_active(), public.prelaunch_view_as_status(), public.set_prelaunch_view_as(boolean), public.view_as_current(), public.view_as_audit() TO authenticated;
