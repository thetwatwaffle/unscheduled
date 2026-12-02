ALTER TABLE public.profiles ADD COLUMN username_change_count integer NOT NULL DEFAULT 0 CHECK (username_change_count BETWEEN 0 AND 3);
CREATE FUNCTION public.enforce_username_change_limit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.username_change_count := OLD.username_change_count;
  IF NEW.username IS DISTINCT FROM OLD.username THEN
    IF OLD.username_change_count >= 3 THEN
      RAISE EXCEPTION 'You have used all 3 login username changes.' USING ERRCODE = 'P0001';
    END IF;
    NEW.username_change_count := OLD.username_change_count + 1;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_username_change_limit() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enforce_username_change_limit BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.enforce_username_change_limit();
COMMENT ON COLUMN public.profiles.username_change_count IS 'Successful login username changes since limit introduction; lifetime maximum of three. Maintained exclusively by trigger.';