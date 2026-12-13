ALTER TABLE public.device_unlock_settings ADD COLUMN pilot_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX device_unlock_settings_pilot_idx ON public.device_unlock_settings(pilot_user_id);
CREATE OR REPLACE FUNCTION public.member_device_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN coalesce((SELECT enforcement_enabled OR pilot_user_id=auth.uid() FROM public.device_unlock_settings WHERE singleton),true) THEN public.privacy_session_unlocked() ELSE true END;
$$;
DO $$ DECLARE _definition text; BEGIN
 SELECT pg_get_functiondef('public.process_test_xmr_order_deadlines()'::regprocedure) INTO _definition;
 _definition:=regexp_replace(_definition,E'BEGIN\n',E'BEGIN\n  IF coalesce(auth.role(),'''') <> ''service_role'' AND NOT public.member_device_access() THEN RAISE EXCEPTION ''Device unlock required.'' USING ERRCODE=''42501''; END IF;\n');
 EXECUTE _definition;
END $$;