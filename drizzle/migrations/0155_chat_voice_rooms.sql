ALTER TABLE public.chat_rooms ADD COLUMN kind text NOT NULL DEFAULT 'text' CONSTRAINT chat_rooms_kind_check CHECK (kind IN ('text', 'voice'));

CREATE OR REPLACE FUNCTION public.validate_chat_room_tree()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE p public.chat_rooms;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.kind IS DISTINCT FROM OLD.kind THEN RAISE EXCEPTION 'A channel cannot change between text and voice'; END IF;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT * INTO p FROM public.chat_rooms WHERE id = NEW.parent_id;
    IF p.id IS NULL THEN RAISE EXCEPTION 'Parent channel not found'; END IF;
    IF p.parent_id IS NOT NULL THEN RAISE EXCEPTION 'Threads can only be created under a channel'; END IF;
    IF p.kind = 'voice' THEN RAISE EXCEPTION 'Voice channels cannot have threads'; END IF;
    IF NEW.kind = 'voice' THEN RAISE EXCEPTION 'A thread cannot be a voice channel'; END IF;
    NEW.category_id := p.category_id;
  END IF;
  RETURN NEW;
END $function$;

CREATE FUNCTION public.refuse_voice_room_messages() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.chat_rooms r WHERE r.id = NEW.room_id AND r.kind = 'voice') THEN
    RAISE EXCEPTION 'Voice channels have no written messages';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.refuse_voice_room_messages() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER refuse_voice_room_messages BEFORE INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.refuse_voice_room_messages();

-- Who may enter a voice channel, and under which name. The site asks this before issuing a pass.
CREATE FUNCTION public.chat_voice_room_access(_room_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _name text;
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() OR NOT public.member_device_access() OR public.current_session_is_view_as() THEN
    RETURN jsonb_build_object('status', 'closed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chat_rooms r WHERE r.id = _room_id AND r.kind = 'voice') OR NOT public.can_access_chat_room(_room_id) THEN
    RETURN jsonb_build_object('status', 'closed');
  END IF;
  SELECT mp.display_name INTO _name FROM public.member_profiles mp WHERE mp.user_id = _me;
  IF _name IS NULL THEN RETURN jsonb_build_object('status', 'closed'); END IF;
  RETURN jsonb_build_object('status', 'open', 'name', _name);
END $$;
REVOKE ALL ON FUNCTION public.chat_voice_room_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_voice_room_access(uuid) TO authenticated;