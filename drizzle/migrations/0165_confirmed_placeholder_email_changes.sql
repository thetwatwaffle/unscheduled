-- A staff-created account starts on a non-deliverable placeholder address, so the sign-in service's
-- "confirm from the old address too" step can never happen. This lists accounts whose NEW address
-- has proved itself (its token was used, the placeholder's was not), so server code can finish the change.
CREATE OR REPLACE FUNCTION public.confirmed_placeholder_email_changes(_user uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, new_email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT u.id, u.email_change::text
  FROM auth.users u
  WHERE (_user IS NULL OR u.id = _user)
    AND lower(u.email) LIKE '%.invalid'
    AND coalesce(u.email_change, '') <> ''
    AND lower(u.email_change) NOT LIKE '%.invalid'
    AND u.email_change_confirm_status = 1
    AND coalesce(u.email_change_token_new, '') = ''
    AND coalesce(u.email_change_token_current, '') <> ''
  ORDER BY u.email_change_sent_at
  LIMIT 25
$$;
REVOKE ALL ON FUNCTION public.confirmed_placeholder_email_changes(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirmed_placeholder_email_changes(uuid) TO service_role;