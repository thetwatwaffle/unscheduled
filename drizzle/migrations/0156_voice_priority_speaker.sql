CREATE TABLE public.voice_priority_speakers (
  room text PRIMARY KEY CONSTRAINT voice_priority_room_check CHECK (room ~ '^(wd|chat)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  set_by uuid NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voice_priority_speakers_user_idx ON public.voice_priority_speakers (user_id);
REVOKE ALL ON public.voice_priority_speakers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.voice_priority_speakers TO service_role;
ALTER TABLE public.voice_priority_speakers ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.voice_priority_speakers IS 'Who was handed priority speaker in a voice room. No browser access: read through voice_priority_speaker(), written through set_voice_priority_speaker().';

-- The caller may be in this voice room right now (same checks the pass uses).
CREATE FUNCTION public.voice_room_open_to_me(_room text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _id uuid;
BEGIN
  IF auth.uid() IS NULL OR _room IS NULL OR _room !~ '^(wd|chat)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  _id := substring(_room from '[0-9a-f-]{36}$')::uuid;
  IF _room LIKE 'wd-%' THEN
    RETURN coalesce(public.waffle_dash_tournament_voice_access(_id)->>'status' = 'open', false);
  END IF;
  RETURN coalesce(public.chat_voice_room_access(_id)->>'status' = 'open', false);
EXCEPTION WHEN OTHERS THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.voice_room_open_to_me(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.voice_priority_speaker(_room text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _speaker uuid;
BEGIN
  IF NOT public.voice_room_open_to_me(_room) THEN
    RETURN jsonb_build_object('speaker', NULL, 'can_give', false);
  END IF;
  SELECT v.user_id INTO _speaker FROM public.voice_priority_speakers v WHERE v.room = _room;
  RETURN jsonb_build_object(
    'speaker', coalesce(_speaker, '41e5eb2f-ec6c-4379-bc35-e86b80845dec'::uuid),
    'can_give', public.is_site_owner());
END $$;
REVOKE ALL ON FUNCTION public.voice_priority_speaker(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.voice_priority_speaker(text) TO authenticated;

-- Owner only. NULL (or the default account) hands priority back to the default speaker.
CREATE FUNCTION public.set_voice_priority_speaker(_room text, _user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_site_owner() OR NOT public.voice_room_open_to_me(_room) THEN
    RAISE EXCEPTION 'Only the site owner can choose the priority speaker';
  END IF;
  IF _user_id IS NULL OR _user_id = '41e5eb2f-ec6c-4379-bc35-e86b80845dec'::uuid THEN
    DELETE FROM public.voice_priority_speakers WHERE room = _room;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id) THEN RAISE EXCEPTION 'Member not found'; END IF;
    INSERT INTO public.voice_priority_speakers (room, user_id, set_by) VALUES (_room, _user_id, auth.uid())
    ON CONFLICT (room) DO UPDATE SET user_id = EXCLUDED.user_id, set_by = EXCLUDED.set_by, set_at = now();
  END IF;
  RETURN public.voice_priority_speaker(_room);
END $$;
REVOKE ALL ON FUNCTION public.set_voice_priority_speaker(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_voice_priority_speaker(text, uuid) TO authenticated;