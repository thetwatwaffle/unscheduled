CREATE FUNCTION public.voice_caption_rooms_list()
RETURNS TABLE (room text, label text, line_count bigint, last_said timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_site_owner() OR NOT public.member_device_access() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only a site owner can read saved voice text';
  END IF;
  RETURN QUERY
    SELECT g.room,
      coalesce(
        CASE WHEN g.room LIKE 'chat-%' THEN (SELECT r.name FROM public.chat_rooms r WHERE r.id = substring(g.room from '[0-9a-f-]{36}$')::uuid)
             ELSE (SELECT 'Tournament: ' || t.title FROM public.waffle_dash_tournaments t WHERE t.id = substring(g.room from '[0-9a-f-]{36}$')::uuid) END,
        CASE WHEN g.room LIKE 'chat-%' THEN 'Removed voice channel' ELSE 'Removed tournament' END),
      g.n, g.last
    FROM (SELECT l.room, count(*) AS n, max(l.said_at) AS last FROM public.voice_caption_lines l
          WHERE l.said_at > now() - interval '30 days' GROUP BY l.room) g
    ORDER BY g.last DESC LIMIT 200;
END $$;
REVOKE ALL ON FUNCTION public.voice_caption_rooms_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.voice_caption_rooms_list() TO authenticated, service_role;