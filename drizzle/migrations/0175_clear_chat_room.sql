CREATE OR REPLACE FUNCTION public.clear_chat_room(_room uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE _removed integer; _pictures text[];
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.member_session_active()
     OR NOT public.member_device_access()
     OR public.current_session_is_view_as()
     OR NOT public.has_role(auth.uid(), 'admin'::public.app_role)
     OR NOT public.can_access_chat_room(_room) THEN
    RAISE EXCEPTION 'Only an admin can clear a chat room' USING ERRCODE = '42501';
  END IF;
  WITH gone AS (
    DELETE FROM public.chat_messages m WHERE m.room_id = _room RETURNING m.attachments
  )
  SELECT count(*)::integer, coalesce(array_agg(p.path) FILTER (WHERE p.path IS NOT NULL), ARRAY[]::text[])
    INTO _removed, _pictures
    FROM gone LEFT JOIN LATERAL unnest(gone.attachments) AS p(path) ON true;
  -- count(*) above counts one row per picture for messages with several; count messages separately.
  GET DIAGNOSTICS _removed = ROW_COUNT;
  IF _removed > 0 THEN
    PERFORM realtime.send('{}'::jsonb, 'message', 'chat-room-' || _room::text, true);
  END IF;
  RETURN jsonb_build_object('removed', _removed, 'pictures', to_jsonb(_pictures));
END $$;

REVOKE ALL ON FUNCTION public.clear_chat_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_chat_room(uuid) TO authenticated;