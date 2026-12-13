CREATE TABLE public.device_unlock_settings (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enforcement_enabled boolean NOT NULL DEFAULT false, max_unlock_seconds integer NOT NULL DEFAULT 1800 CHECK(max_unlock_seconds = 1800));
REVOKE ALL ON public.device_unlock_settings FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.device_unlock_settings TO service_role;
ALTER TABLE public.device_unlock_settings ENABLE ROW LEVEL SECURITY;
INSERT INTO public.device_unlock_settings(singleton,enforcement_enabled) VALUES(true,false);
CREATE TABLE public.member_device_unlocks (user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, session_id text NOT NULL, expires_at timestamptz NOT NULL, PRIMARY KEY(user_id,session_id));
REVOKE ALL ON public.member_device_unlocks FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.member_device_unlocks TO service_role;
ALTER TABLE public.member_device_unlocks ENABLE ROW LEVEL SECURITY;
CREATE INDEX member_device_unlocks_expiry_idx ON public.member_device_unlocks(expires_at);
CREATE OR REPLACE FUNCTION public.privacy_session_eligible() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.member_account_active() AND nullif(auth.jwt()->>'client_id','') IS NULL AND (public.site_lockdown_exempt(auth.uid()) OR EXISTS(SELECT 1 FROM public.location_check_passes p WHERE p.session_id=auth.jwt()->>'session_id' AND p.user_id=auth.uid()));
$$;
CREATE OR REPLACE FUNCTION public.privacy_session_unlocked() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.privacy_session_eligible() AND (NOT EXISTS(SELECT 1 FROM public.member_privacy_pins WHERE user_id=auth.uid()) OR EXISTS(SELECT 1 FROM public.member_device_unlocks WHERE user_id=auth.uid() AND session_id=nullif(auth.jwt()->>'session_id','') AND expires_at>now()));
$$;
CREATE OR REPLACE FUNCTION public.member_device_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN coalesce((SELECT enforcement_enabled FROM public.device_unlock_settings WHERE singleton),true) THEN public.privacy_session_unlocked() ELSE true END;
$$;
CREATE OR REPLACE FUNCTION public.member_session_active() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.privacy_session_eligible() AND public.member_device_access();
$$;
CREATE OR REPLACE FUNCTION public.privacy_pin_status() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.privacy_session_eligible() AND EXISTS(SELECT 1 FROM public.member_privacy_pins WHERE user_id=auth.uid());
$$;
CREATE OR REPLACE FUNCTION public.privacy_unlock_status() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE _has_pin boolean; _expiry timestamptz;
BEGIN
 IF NOT public.privacy_session_eligible() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT 1 FROM public.member_privacy_pins WHERE user_id=auth.uid()) INTO _has_pin;
 SELECT expires_at INTO _expiry FROM public.member_device_unlocks WHERE user_id=auth.uid() AND session_id=nullif(auth.jwt()->>'session_id','');
 RETURN jsonb_build_object('hasPin',_has_pin,'unlocked',NOT _has_pin OR coalesce(_expiry>now(),false),'remainingMs',CASE WHEN _expiry>now() THEN floor(extract(epoch FROM (_expiry-now()))*1000)::bigint ELSE 0 END);
END $$;
CREATE OR REPLACE FUNCTION public.lock_privacy_session() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.privacy_session_eligible() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='42501'; END IF;
 DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid() AND session_id=nullif(auth.jwt()->>'session_id','');
END $$;
CREATE OR REPLACE FUNCTION public.verify_privacy_pin(_pin text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE _row public.member_privacy_pins; _session text:=nullif(auth.jwt()->>'session_id','');
BEGIN
 IF NOT public.privacy_session_eligible() OR _session IS NULL THEN RETURN 'signed_out'; END IF;
 SELECT * INTO _row FROM public.member_privacy_pins WHERE user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RETURN 'ok'; END IF;
 IF crypt(coalesce(_pin,''),_row.panic_hash)=_row.panic_hash THEN
  DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid();
  PERFORM public.panic_lock_account(auth.uid(),NULL); RETURN 'wrong';
 END IF;
 IF crypt(coalesce(_pin,''),_row.pin_hash)=_row.pin_hash THEN
  UPDATE public.member_privacy_pins SET failed_attempts=0 WHERE user_id=auth.uid();
  DELETE FROM public.member_device_unlocks WHERE expires_at<=now();
  INSERT INTO public.member_device_unlocks(user_id,session_id,expires_at) VALUES(auth.uid(),_session,now()+interval '30 minutes') ON CONFLICT(user_id,session_id) DO UPDATE SET expires_at=excluded.expires_at;
  RETURN 'ok';
 END IF;
 DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid() AND session_id=_session;
 UPDATE public.member_privacy_pins SET failed_attempts=failed_attempts+1 WHERE user_id=auth.uid();
 IF _row.failed_attempts+1>=5 THEN
  UPDATE public.member_privacy_pins SET failed_attempts=0 WHERE user_id=auth.uid();
  DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid();
  PERFORM public.panic_lock_account(auth.uid(),NULL); RETURN 'locked';
 END IF;
 RETURN 'wrong';
END $$;
CREATE OR REPLACE FUNCTION public.set_privacy_pin(_current text,_pin text,_panic text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE _row public.member_privacy_pins; _session text:=nullif(auth.jwt()->>'session_id','');
BEGIN
 IF NOT public.privacy_session_eligible() OR _session IS NULL THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,77301));
 SELECT * INTO _row FROM public.member_privacy_pins WHERE user_id=auth.uid() FOR UPDATE;
 IF FOUND AND (coalesce(_current,'')='' OR crypt(_current,_row.pin_hash)<>_row.pin_hash) THEN RAISE EXCEPTION 'Your current unlock code is incorrect.' USING ERRCODE='P0001'; END IF;
 IF _pin IS NULL AND _panic IS NULL THEN
  DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid();
  DELETE FROM public.member_privacy_pins WHERE user_id=auth.uid(); RETURN;
 END IF;
 IF _pin IS NULL OR _pin !~ '^[0-9]{4,8}$' THEN RAISE EXCEPTION 'Unlock code must be 4 to 8 digits.' USING ERRCODE='P0001'; END IF;
 IF _panic IS NULL OR _panic !~ '^[0-9]{6,8}$' THEN RAISE EXCEPTION 'Emergency PIN must be 6 to 8 digits.' USING ERRCODE='P0001'; END IF;
 IF _pin=_panic THEN RAISE EXCEPTION 'The emergency PIN must be different from the unlock code.' USING ERRCODE='P0001'; END IF;
 INSERT INTO public.member_privacy_pins(user_id,pin_hash,panic_hash) VALUES(auth.uid(),crypt(_pin,gen_salt('bf')),crypt(_panic,gen_salt('bf'))) ON CONFLICT(user_id) DO UPDATE SET pin_hash=excluded.pin_hash,panic_hash=excluded.panic_hash,failed_attempts=0,updated_at=now();
 DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid();
 INSERT INTO public.member_device_unlocks(user_id,session_id,expires_at) VALUES(auth.uid(),_session,now()+interval '30 minutes');
END $$;
CREATE OR REPLACE FUNCTION public.lock_my_account() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.privacy_session_eligible() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
 DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid();
 PERFORM public.panic_lock_account(auth.uid(),NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public.privacy_session_eligible(),public.privacy_session_unlocked(),public.member_device_access(),public.privacy_unlock_status(),public.lock_privacy_session() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.privacy_session_eligible(),public.privacy_session_unlocked(),public.member_device_access(),public.privacy_unlock_status(),public.lock_privacy_session() TO authenticated,service_role;
DO $$ DECLARE _t record; BEGIN
 FOR _t IN SELECT DISTINCT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_policy p ON p.polrelid=c.oid WHERE n.nspname='public' AND c.relrowsecurity AND c.relkind='r' AND c.relname NOT IN ('site_lockdown','member_text_overrides','site_page_marks') AND (0=ANY(p.polroles) OR (SELECT oid FROM pg_roles WHERE rolname='authenticated')=ANY(p.polroles)) LOOP
  EXECUTE format('CREATE POLICY "Verified device unlock required" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()))',_t.relname);
 END LOOP;
END $$;
CREATE POLICY "Verified device unlock for private files" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Verified device unlock for text edits" ON public.member_text_overrides AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Verified device unlock for text updates" ON public.member_text_overrides AS RESTRICTIVE FOR UPDATE TO authenticated USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Verified device unlock for text removal" ON public.member_text_overrides AS RESTRICTIVE FOR DELETE TO authenticated USING ((SELECT public.member_device_access()));
CREATE POLICY "Verified device unlock for page marks" ON public.site_page_marks AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));