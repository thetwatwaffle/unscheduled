CREATE OR REPLACE FUNCTION public.enforce_username_change_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.username_change_count := OLD.username_change_count;
  IF NEW.username IS DISTINCT FROM OLD.username AND coalesce(auth.role(), '') <> 'service_role' THEN
    IF OLD.username_change_count >= 3 THEN
      RAISE EXCEPTION 'You have used all 3 login username changes.' USING ERRCODE = 'P0001';
    END IF;
    NEW.username_change_count := OLD.username_change_count + 1;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_username_change_limit() FROM PUBLIC, anon, authenticated;