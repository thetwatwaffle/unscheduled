CREATE FUNCTION public.waffle_dash_tournament_voice_access(_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := public.waffle_dash_tournament_caller(true); _status text; _name text;
BEGIN
  SELECT t.status INTO _status FROM public.waffle_dash_tournaments t WHERE t.id = _id;
  IF _status IS NULL OR _status NOT IN ('open', 'running') THEN
    RETURN jsonb_build_object('status', 'closed');
  END IF;
  SELECT mp.display_name INTO _name FROM public.member_profiles mp WHERE mp.user_id = _me;
  IF _name IS NULL THEN RETURN jsonb_build_object('status', 'closed'); END IF;
  RETURN jsonb_build_object('status', 'open', 'name', _name);
END $$;
REVOKE ALL ON FUNCTION public.waffle_dash_tournament_voice_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waffle_dash_tournament_voice_access(uuid) TO authenticated;