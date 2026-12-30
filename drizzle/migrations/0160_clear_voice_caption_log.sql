CREATE FUNCTION public.clear_voice_caption_log(_room text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE removed integer;
BEGIN
  IF NOT public.is_site_owner() OR NOT public.member_device_access() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only a site owner can clear saved voice text';
  END IF;
  DELETE FROM public.voice_caption_lines l WHERE l.room = _room;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END $$;
REVOKE ALL ON FUNCTION public.clear_voice_caption_log(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_voice_caption_log(text) TO authenticated, service_role;