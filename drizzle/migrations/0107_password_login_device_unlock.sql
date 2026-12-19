CREATE FUNCTION public.grant_password_login_unlock(_user_id uuid, _session_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id = _session_id AND s.user_id = _user_id AND s.created_at > now() - interval '5 minutes') THEN
    RAISE EXCEPTION 'New sign-in session required' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(_user_id::text,77301));
  INSERT INTO public.member_device_unlocks(user_id,session_id,expires_at)
    VALUES (_user_id,_session_id::text,now()+interval '20 minutes')
    ON CONFLICT(user_id,session_id) DO UPDATE SET expires_at=excluded.expires_at;
END
$function$;
REVOKE ALL ON FUNCTION public.grant_password_login_unlock(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_password_login_unlock(uuid,uuid) TO service_role;