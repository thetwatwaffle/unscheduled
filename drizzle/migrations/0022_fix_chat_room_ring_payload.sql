CREATE OR REPLACE FUNCTION public.ring_chat_rooms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE room uuid;
BEGIN
  FOR room IN SELECT DISTINCT room_id FROM new_rows LOOP
    PERFORM realtime.send('{}'::jsonb, 'message', 'chat-room-' || room::text, true);
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ring_chat_rooms() FROM PUBLIC, anon, authenticated;