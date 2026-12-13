DO $$ DECLARE _definition text; BEGIN
 SELECT pg_get_functiondef('public.verify_privacy_pin(text)'::regprocedure) INTO _definition;
 _definition:=replace(_definition,'SELECT * INTO _row FROM public.member_privacy_pins WHERE user_id=auth.uid() FOR UPDATE;', 'PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,77301)); SELECT * INTO _row FROM public.member_privacy_pins WHERE user_id=auth.uid() FOR UPDATE;');
 EXECUTE _definition;
END $$;
CREATE OR REPLACE FUNCTION public.lock_privacy_session() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.privacy_session_eligible() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,77301));
 DELETE FROM public.member_device_unlocks WHERE user_id=auth.uid() AND session_id=nullif(auth.jwt()->>'session_id','');
END $$;