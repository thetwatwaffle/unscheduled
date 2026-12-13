CREATE OR REPLACE FUNCTION public.member_device_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN coalesce((SELECT enforcement_enabled OR coalesce(pilot_user_id=auth.uid(),false) FROM public.device_unlock_settings WHERE singleton),true) THEN public.privacy_session_unlocked() ELSE true END;
$$;