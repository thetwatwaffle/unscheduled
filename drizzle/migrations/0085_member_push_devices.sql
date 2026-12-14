CREATE TABLE public.member_push_devices (
  token text PRIMARY KEY CHECK (char_length(token) BETWEEN 20 AND 4096),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX member_push_devices_user_id_idx ON public.member_push_devices (user_id, last_seen_at DESC);
REVOKE ALL ON public.member_push_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.member_push_devices TO service_role;
ALTER TABLE public.member_push_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct access to notification devices" ON public.member_push_devices AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION public.register_push_device(_token text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 88410));
  INSERT INTO public.member_push_devices (token, user_id) VALUES (_token, auth.uid())
  ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, last_seen_at = now();
  DELETE FROM public.member_push_devices d WHERE d.user_id = auth.uid() AND d.token NOT IN (
    SELECT k.token FROM public.member_push_devices k WHERE k.user_id = auth.uid() ORDER BY k.last_seen_at DESC, k.token LIMIT 10
  );
END $$;

CREATE FUNCTION public.remove_push_device(_token text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.member_push_devices WHERE token = _token AND user_id = auth.uid();
END $$;

CREATE FUNCTION public.my_push_devices() RETURNS SETOF text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT d.token FROM public.member_push_devices d WHERE d.user_id = auth.uid() ORDER BY d.last_seen_at DESC;
END $$;

REVOKE EXECUTE ON FUNCTION public.register_push_device(text), public.remove_push_device(text), public.my_push_devices() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_device(text), public.remove_push_device(text), public.my_push_devices() TO authenticated;