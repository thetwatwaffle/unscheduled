CREATE OR REPLACE FUNCTION public.set_privacy_pin(_current text, _pin text, _panic text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _row public.member_privacy_pins;
BEGIN
  IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _row FROM public.member_privacy_pins WHERE user_id = auth.uid() FOR UPDATE;
  IF FOUND AND (coalesce(_current,'') = '' OR crypt(_current, _row.pin_hash) <> _row.pin_hash) THEN RAISE EXCEPTION 'Your current unlock code is incorrect.' USING ERRCODE='P0001'; END IF;
  IF _pin IS NULL AND _panic IS NULL THEN
    DELETE FROM public.member_privacy_pins WHERE user_id = auth.uid(); RETURN;
  END IF;
  IF _pin IS NULL OR _pin !~ '^[0-9]{4,8}$' THEN RAISE EXCEPTION 'Unlock code must be 4 to 8 digits.' USING ERRCODE='P0001'; END IF;
  IF _panic IS NULL OR _panic !~ '^[0-9]{6,8}$' THEN RAISE EXCEPTION 'Emergency PIN must be 6 to 8 digits.' USING ERRCODE='P0001'; END IF;
  IF _pin = _panic THEN RAISE EXCEPTION 'The emergency PIN must be different from the unlock code.' USING ERRCODE='P0001'; END IF;
  INSERT INTO public.member_privacy_pins(user_id, pin_hash, panic_hash) VALUES (auth.uid(), crypt(_pin, gen_salt('bf')), crypt(_panic, gen_salt('bf')))
  ON CONFLICT (user_id) DO UPDATE SET pin_hash = excluded.pin_hash, panic_hash = excluded.panic_hash, failed_attempts = 0, updated_at = now();
END $$;
REVOKE EXECUTE ON FUNCTION public.set_privacy_pin(text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_privacy_pin(text,text,text) TO authenticated, service_role;

CREATE FUNCTION public.try_emergency_pin_lock(_user_id uuid, _pin text, _ip inet) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _hash text;
BEGIN
  IF _pin IS NULL OR _pin !~ '^[0-9]{6,8}$' THEN RETURN; END IF;
  SELECT panic_hash INTO _hash FROM public.member_privacy_pins WHERE user_id = _user_id FOR UPDATE;
  IF FOUND AND crypt(_pin, _hash) = _hash THEN
    PERFORM public.panic_lock_account(_user_id, _ip);
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.try_emergency_pin_lock(uuid,text,inet) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_emergency_pin_lock(uuid,text,inet) TO service_role;
COMMENT ON FUNCTION public.try_emergency_pin_lock(uuid,text,inet) IS 'Service-only remote emergency lock: verifies the private 6-8 digit PIN atomically; no match result and no failed-attempt/account changes on incorrect guesses.';