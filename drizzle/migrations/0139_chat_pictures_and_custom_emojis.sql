ALTER TABLE public.chat_messages ADD COLUMN attachments text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.chat_messages DROP CONSTRAINT chat_messages_body_check;
ALTER TABLE public.chat_messages ADD CONSTRAINT chat_messages_body_check CHECK (length(btrim(body)) <= 2000 AND (length(btrim(body)) >= 1 OR cardinality(attachments) >= 1));
CREATE INDEX chat_messages_attachments_idx ON public.chat_messages USING gin (attachments);

CREATE FUNCTION public.chat_image_in_use(_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.chat_messages m WHERE m.attachments @> ARRAY[_path] AND m.removed_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.chat_image_in_use(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_image_in_use(text) TO authenticated, service_role;

CREATE FUNCTION public.validate_chat_attachments() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
DECLARE _path text;
BEGIN
  IF NEW.attachments IS NULL THEN NEW.attachments := '{}'; END IF;
  IF cardinality(NEW.attachments) = 0 THEN RETURN NEW; END IF;
  IF cardinality(NEW.attachments) > 10 THEN RAISE EXCEPTION 'A message can carry up to 10 pictures'; END IF;
  IF (SELECT count(DISTINCT p) FROM unnest(NEW.attachments) p) <> cardinality(NEW.attachments) THEN RAISE EXCEPTION 'Each picture can be added once'; END IF;
  FOREACH _path IN ARRAY NEW.attachments LOOP
    IF _path !~ ('^' || NEW.author_id::text || '/[0-9a-f-]{36}\.(webp|jpg|png|gif)$') THEN RAISE EXCEPTION 'That picture cannot be attached'; END IF;
    -- Only a fresh upload can be attached, so the daily clean-up never races a send.
    IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'chat-images' AND o.name = _path AND o.created_at > now() - interval '1 hour') THEN
      RAISE EXCEPTION 'A picture is no longer available. Add it again.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.chat_messages m WHERE m.attachments @> ARRAY[_path]) THEN RAISE EXCEPTION 'That picture is already in another message'; END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_chat_attachments() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_chat_attachments BEFORE INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.validate_chat_attachments();

CREATE FUNCTION public.can_manage_chat_emojis() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS $$
  SELECT public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator') OR public.has_role(auth.uid(), 'staff')
$$;
REVOKE ALL ON FUNCTION public.can_manage_chat_emojis() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_chat_emojis() TO authenticated, service_role;

CREATE TABLE public.chat_emojis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (name ~ '^[A-Za-z0-9_]{2,32}$'),
  path text NOT NULL UNIQUE,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX chat_emojis_name_idx ON public.chat_emojis (lower(name));
GRANT SELECT, INSERT, DELETE ON public.chat_emojis TO authenticated;
GRANT ALL ON public.chat_emojis TO service_role;
ALTER TABLE public.chat_emojis ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active sessions only" ON public.chat_emojis AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Chat members see the emoji list" ON public.chat_emojis FOR SELECT TO authenticated
  USING ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'chat')));
CREATE POLICY "Staff add emojis" ON public.chat_emojis FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND (SELECT public.can_manage_chat_emojis()));
CREATE POLICY "Staff remove emojis" ON public.chat_emojis FOR DELETE TO authenticated
  USING ((SELECT public.can_manage_chat_emojis()) AND (created_by = (SELECT auth.uid())
    OR (SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'moderator'))));

CREATE FUNCTION public.validate_chat_emoji() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public' AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('chat_emojis'));
  IF (SELECT count(*) FROM public.chat_emojis) >= 250 THEN RAISE EXCEPTION 'The emoji list is full (250). Remove one first.'; END IF;
  IF EXISTS (SELECT 1 FROM public.chat_emojis e WHERE lower(e.name) = lower(NEW.name)) THEN RAISE EXCEPTION 'An emoji with that name already exists'; END IF;
  IF NEW.path !~ ('^' || NEW.created_by::text || '/[0-9a-f-]{36}\.(png|webp|gif)$') THEN RAISE EXCEPTION 'That picture cannot be used'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'chat-emojis' AND o.name = NEW.path AND o.created_at > now() - interval '1 hour') THEN
    RAISE EXCEPTION 'The emoji picture is no longer available. Upload it again.';
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_chat_emoji() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_chat_emoji BEFORE INSERT ON public.chat_emojis FOR EACH ROW EXECUTE FUNCTION public.validate_chat_emoji();

CREATE POLICY "Active chat file sessions only" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING (bucket_id NOT IN ('chat-images', 'chat-emojis') OR (SELECT public.member_session_active()))
  WITH CHECK (bucket_id NOT IN ('chat-images', 'chat-emojis') OR (SELECT public.member_session_active()));
CREATE POLICY "Members read chat pictures they can see" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-images' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text
    OR EXISTS (SELECT 1 FROM public.chat_messages m WHERE m.attachments @> ARRAY[objects.name])));
CREATE POLICY "Chat members upload own chat pictures" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    AND (SELECT public.member_has_feature_access((SELECT auth.uid()), 'chat')));
CREATE POLICY "Members delete own unsent chat pictures" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'chat-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text AND NOT public.chat_image_in_use(objects.name));
CREATE POLICY "Members read chat emojis" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'chat-emojis');
CREATE POLICY "Staff upload chat emojis" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-emojis' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text AND (SELECT public.can_manage_chat_emojis()));
CREATE POLICY "Staff delete unlisted chat emojis" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'chat-emojis' AND (SELECT public.can_manage_chat_emojis())
    AND NOT EXISTS (SELECT 1 FROM public.chat_emojis e WHERE e.path = objects.name));

CREATE FUNCTION public.claim_unused_chat_files() RETURNS TABLE(bucket text, path text)
LANGUAGE sql SECURITY DEFINER SET search_path = 'public' AS $$
  (SELECT o.bucket_id, o.name FROM storage.objects o WHERE o.bucket_id = 'chat-images' AND o.created_at < now() - interval '2 hours'
     AND NOT public.chat_image_in_use(o.name) ORDER BY o.created_at LIMIT 200)
  UNION ALL
  (SELECT o.bucket_id, o.name FROM storage.objects o WHERE o.bucket_id = 'chat-emojis' AND o.created_at < now() - interval '2 hours'
     AND NOT EXISTS (SELECT 1 FROM public.chat_emojis e WHERE e.path = o.name) ORDER BY o.created_at LIMIT 100)
$$;
REVOKE ALL ON FUNCTION public.claim_unused_chat_files() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_unused_chat_files() TO service_role;

CREATE OR REPLACE FUNCTION public.can_read_page_text(_route_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.member_session_active() AND CASE
    WHEN _route_path = '/admin' OR _route_path LIKE '/admin/%' OR _route_path = '/moderation'
      THEN public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator') OR public.has_role(auth.uid(), 'staff')
    WHEN _route_path IN ('/chat', '/chat-emojis') THEN public.member_has_feature_access(auth.uid(), 'chat')
    WHEN _route_path IN ('/messages', '/pgp-messages') THEN public.member_has_feature_access(auth.uid(), 'messages')
    WHEN _route_path = '/escrow' THEN public.member_has_feature_access(auth.uid(), 'escrow')
    WHEN _route_path = '/members' OR _route_path LIKE '/members/%' THEN public.member_has_feature_access(auth.uid(), 'members')
    WHEN _route_path LIKE '/orders%' OR _route_path = '/vendor-orders' THEN public.member_has_feature_access(auth.uid(), 'orders')
    WHEN _route_path LIKE '/market%' OR _route_path IN ('/cart', '/vendor', '/vendor-apply', '/vendor-premium') THEN public.member_has_feature_access(auth.uid(), 'market')
    ELSE true
  END;
$function$;