CREATE FUNCTION public.member_password_matches(_user_id uuid, _password text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
  SELECT coalesce((
    SELECT u.encrypted_password <> '' AND crypt(coalesce(_password, ''), u.encrypted_password) = u.encrypted_password
    FROM auth.users u WHERE u.id = _user_id
  ), false);
$$;
REVOKE EXECUTE ON FUNCTION public.member_password_matches(uuid, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.member_password_matches(uuid, text) TO service_role;
COMMENT ON FUNCTION public.member_password_matches(uuid, text) IS 'Service-only: lets sign-in show the mute message only after the correct password, because managed auth refuses muted accounts before checking it.';