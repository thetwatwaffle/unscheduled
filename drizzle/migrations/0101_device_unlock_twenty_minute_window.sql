-- Owner (17 Dec 2026): unlocks last 20 minutes and slide with use instead of a fixed 30-minute cap.
DO $$
DECLARE _fn record; _def text;
BEGIN
  FOR _fn IN
    SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('verify_privacy_pin', 'set_privacy_pin', 'finish_passkey_unlock')
  LOOP
    _def := pg_get_functiondef(_fn.oid);
    IF position('30 minutes' IN _def) = 0 THEN RAISE EXCEPTION 'Unlock lifetime not found in %', _fn.proname; END IF;
    EXECUTE replace(_def, '30 minutes', '20 minutes');
  END LOOP;
END $$;

ALTER TABLE public.device_unlock_settings DROP CONSTRAINT device_unlock_settings_max_unlock_seconds_check;
UPDATE public.device_unlock_settings SET max_unlock_seconds = 1200;
ALTER TABLE public.device_unlock_settings ALTER COLUMN max_unlock_seconds SET DEFAULT 1200;
ALTER TABLE public.device_unlock_settings ADD CONSTRAINT device_unlock_settings_max_unlock_seconds_check CHECK (max_unlock_seconds = 1200);

-- Extends an unlock that is still valid for this Auth session; never creates one.
CREATE FUNCTION public.renew_privacy_session() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.privacy_session_eligible() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = '42501'; END IF;
  UPDATE public.member_device_unlocks SET expires_at = now() + interval '20 minutes'
   WHERE user_id = auth.uid() AND session_id = nullif(auth.jwt()->>'session_id', '') AND expires_at > now();
  RETURN public.privacy_unlock_status();
END $$;
REVOKE EXECUTE ON FUNCTION public.renew_privacy_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.renew_privacy_session() TO authenticated, service_role;