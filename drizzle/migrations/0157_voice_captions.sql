CREATE TABLE public.voice_caption_rooms (
  room text PRIMARY KEY CHECK (room ~ '^(wd|chat)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  started_by uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.voice_caption_rooms TO service_role;
ALTER TABLE public.voice_caption_rooms ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.voice_caption_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room text NOT NULL CHECK (room ~ '^(wd|chat)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  user_id uuid NOT NULL,
  speaker_name text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 600),
  said_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voice_caption_lines_room_said_idx ON public.voice_caption_lines (room, said_at DESC, id);
CREATE INDEX voice_caption_lines_said_idx ON public.voice_caption_lines (said_at);
GRANT ALL ON public.voice_caption_lines TO service_role;
ALTER TABLE public.voice_caption_lines ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.voice_caption_rooms IS 'Voice rooms where a site owner has switched captions on. No browser access; use voice_captions_state / set_voice_captions.';
COMMENT ON TABLE public.voice_caption_lines IS 'What was said in voice while captions were on. Owners only, through voice_caption_log; kept 30 days.';

CREATE FUNCTION public.voice_captions_state(_room text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.voice_room_open_to_me(_room) THEN
    RETURN jsonb_build_object('on', false, 'can_switch', false);
  END IF;
  RETURN jsonb_build_object(
    'on', EXISTS (SELECT 1 FROM public.voice_caption_rooms c WHERE c.room = _room),
    'can_switch', public.is_site_owner());
END $$;

CREATE FUNCTION public.set_voice_captions(_room text, _on boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_site_owner() OR NOT public.voice_room_open_to_me(_room) THEN
    RAISE EXCEPTION 'Only a site owner can switch captions';
  END IF;
  IF coalesce(_on, false) THEN
    INSERT INTO public.voice_caption_rooms (room, started_by) VALUES (_room, auth.uid()) ON CONFLICT (room) DO NOTHING;
  ELSE
    DELETE FROM public.voice_caption_rooms WHERE room = _room;
  END IF;
  RETURN public.voice_captions_state(_room);
END $$;

CREATE FUNCTION public.save_voice_caption(_room text, _text text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _name text; _body text := left(btrim(regexp_replace(coalesce(_text, ''), '\s+', ' ', 'g')), 600);
BEGIN
  IF _body = '' OR NOT public.voice_room_open_to_me(_room) THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.voice_caption_rooms c WHERE c.room = _room) THEN RETURN false; END IF;
  SELECT mp.display_name INTO _name FROM public.member_profiles mp WHERE mp.user_id = _me;
  IF _name IS NULL THEN RETURN false; END IF;
  -- Nobody talks faster than this; it stops a browser flooding the saved text.
  IF (SELECT count(*) FROM public.voice_caption_lines l WHERE l.user_id = _me AND l.said_at > now() - interval '1 minute') >= 60 THEN RETURN false; END IF;
  DELETE FROM public.voice_caption_lines WHERE said_at < now() - interval '30 days';
  INSERT INTO public.voice_caption_lines (room, user_id, speaker_name, body) VALUES (_room, _me, _name, _body);
  RETURN true;
END $$;

CREATE FUNCTION public.voice_caption_log(_room text, _before timestamptz DEFAULT NULL, _limit integer DEFAULT 200)
RETURNS TABLE (id uuid, speaker_name text, body text, said_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_site_owner() OR NOT public.member_device_access() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only a site owner can read saved voice text';
  END IF;
  RETURN QUERY
    SELECT l.id, l.speaker_name, l.body, l.said_at FROM public.voice_caption_lines l
    WHERE l.room = _room AND l.said_at > now() - interval '30 days' AND (_before IS NULL OR l.said_at < _before)
    ORDER BY l.said_at DESC, l.id LIMIT least(greatest(coalesce(_limit, 200), 1), 500);
END $$;

REVOKE ALL ON FUNCTION public.voice_captions_state(text), public.set_voice_captions(text, boolean), public.save_voice_caption(text, text), public.voice_caption_log(text, timestamptz, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.voice_captions_state(text), public.set_voice_captions(text, boolean), public.save_voice_caption(text, text), public.voice_caption_log(text, timestamptz, integer) TO authenticated, service_role;