CREATE TABLE public.chat_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{1,40}$'),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 200),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.chat_rooms TO authenticated;
GRANT ALL ON public.chat_rooms TO service_role;
ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read rooms" ON public.chat_rooms FOR SELECT TO authenticated USING (true);
CREATE POLICY "Active sessions only" ON public.chat_rooms AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE TABLE public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK (removed_at IS NULL OR removed_by IS NOT NULL)
);
GRANT SELECT, INSERT ON public.chat_messages TO authenticated;
GRANT UPDATE (removed_at, removed_by) ON public.chat_messages TO authenticated;
GRANT ALL ON public.chat_messages TO service_role;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read visible messages" ON public.chat_messages FOR SELECT TO authenticated USING (removed_at IS NULL OR author_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'));
CREATE POLICY "Members post their own messages" ON public.chat_messages FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
CREATE POLICY "Authors or staff remove messages" ON public.chat_messages FOR UPDATE TO authenticated USING (author_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator')) WITH CHECK (author_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'));
CREATE POLICY "Active sessions only" ON public.chat_messages AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE FUNCTION public.validate_chat_removal() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
  IF NEW.removed_at IS DISTINCT FROM OLD.removed_at THEN
    IF NEW.removed_at IS NOT NULL AND NEW.removed_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Only the remover can record a removal'; END IF;
    IF NEW.removed_at IS NULL AND OLD.removed_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Only the remover can restore a message'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_chat_removal() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_chat_removal BEFORE UPDATE ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.validate_chat_removal();

CREATE FUNCTION public.enforce_chat_rate() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
  IF (SELECT count(*) FROM public.chat_messages m WHERE m.author_id = NEW.author_id AND m.created_at > now() - interval '10 seconds') >= 4 THEN RAISE EXCEPTION 'You can send up to 4 messages every 10 seconds'; END IF;
  IF (SELECT count(*) FROM public.chat_messages m WHERE m.author_id = NEW.author_id AND m.created_at > now() - interval '1 minute') >= 20 THEN RAISE EXCEPTION 'You can send up to 20 messages every minute'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_chat_rate() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER enforce_chat_rate BEFORE INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.enforce_chat_rate();

CREATE FUNCTION public.ring_chat_rooms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE room uuid;
BEGIN
  FOR room IN SELECT DISTINCT room_id FROM new_rows LOOP
    PERFORM realtime.send('{}'::text, 'message', 'chat-room-' || room::text, true);
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.ring_chat_rooms() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ring_chat_rooms_insert AFTER INSERT ON public.chat_messages REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_chat_rooms();
CREATE TRIGGER ring_chat_rooms_update AFTER UPDATE ON public.chat_messages REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.ring_chat_rooms();

CREATE POLICY "Members hear chat room updates" ON realtime.messages FOR SELECT TO authenticated USING ((SELECT realtime.topic()) LIKE 'chat-room-%' AND public.member_session_active());

INSERT INTO public.chat_rooms (slug, name, description) VALUES ('general', 'General', 'The main hangout for TRS members.');