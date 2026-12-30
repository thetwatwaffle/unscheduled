CREATE FUNCTION public.set_account_invite_permission(_user_id uuid, _on boolean)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_site_owner() OR NOT public.member_device_access() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only a site owner can change invite access';
  END IF;
  IF _user_id IS NULL OR _on IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id) THEN
    RAISE EXCEPTION 'That account could not be found';
  END IF;
  IF _on THEN
    INSERT INTO public.account_invite_permissions(user_id) VALUES (_user_id) ON CONFLICT (user_id) DO NOTHING;
  ELSE
    DELETE FROM public.account_invite_permissions a WHERE a.user_id = _user_id;
  END IF;
  RETURN _on;
END $$;
REVOKE ALL ON FUNCTION public.set_account_invite_permission(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_account_invite_permission(uuid, boolean) TO authenticated, service_role;

CREATE FUNCTION public.admin_account_invite_permissions()
RETURNS SETOF uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_site_owner() OR NOT public.member_device_access() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only a site owner can see invite access';
  END IF;
  RETURN QUERY SELECT a.user_id FROM public.account_invite_permissions a;
END $$;
REVOKE ALL ON FUNCTION public.admin_account_invite_permissions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_account_invite_permissions() TO authenticated, service_role;