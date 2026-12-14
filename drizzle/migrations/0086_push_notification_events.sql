CREATE TABLE public.push_outbox (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('announcement','private_message','order_buyer','order_vendor','chat','lockdown','new_vendor','favorite_product')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);
CREATE INDEX push_outbox_created_at_idx ON public.push_outbox (created_at);
REVOKE ALL ON public.push_outbox FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.push_outbox TO service_role;
ALTER TABLE public.push_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct access to queued notifications" ON public.push_outbox AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Queue one alert kind for the given members (NULL = everyone), skipping members without a device.
CREATE FUNCTION public.enqueue_push(_kind text, _users uuid[], _except uuid DEFAULT NULL) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.push_outbox (user_id, kind)
  SELECT DISTINCT d.user_id, _kind FROM public.member_push_devices d
  WHERE (_users IS NULL OR d.user_id = ANY(_users)) AND d.user_id IS DISTINCT FROM _except
  ON CONFLICT (user_id, kind) DO NOTHING;
$$;
REVOKE EXECUTE ON FUNCTION public.enqueue_push(text, uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_push(text, uuid[], uuid) TO service_role;

CREATE FUNCTION public.enqueue_announcement_push() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  PERFORM public.enqueue_push('announcement', NULL, NULL);
END $$;
REVOKE EXECUTE ON FUNCTION public.enqueue_announcement_push() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_announcement_push() TO authenticated;

CREATE FUNCTION public.push_on_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _buyer uuid; _vendor uuid;
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'pgp_messages' THEN
      IF NEW.recipient_id <> NEW.sender_id THEN PERFORM public.enqueue_push('private_message', ARRAY[NEW.recipient_id], NEW.sender_id); END IF;
    ELSIF TG_TABLE_NAME = 'market_order_events' THEN
      SELECT o.buyer_id, v.user_id INTO _buyer, _vendor FROM public.market_orders o
        LEFT JOIN public.vendors v ON v.id = o.vendor_id OR v.user_id = o.vendor_id WHERE o.id = NEW.order_id LIMIT 1;
      IF _buyer IS NOT NULL THEN PERFORM public.enqueue_push('order_buyer', ARRAY[_buyer], NEW.actor_id); END IF;
      IF _vendor IS NOT NULL THEN PERFORM public.enqueue_push('order_vendor', ARRAY[_vendor], NEW.actor_id); END IF;
    ELSIF TG_TABLE_NAME = 'chat_messages' THEN
      PERFORM public.enqueue_push('chat', ARRAY(
        SELECT DISTINCT m.author_id FROM public.chat_messages m
        WHERE m.room_id = NEW.room_id AND m.removed_at IS NULL AND m.created_at > now() - interval '30 days' AND m.id <> NEW.id
      ), NEW.author_id);
    ELSIF TG_TABLE_NAME = 'site_lockdown' THEN
      PERFORM public.enqueue_push('lockdown', NULL, auth.uid());
    ELSIF TG_TABLE_NAME = 'vendors' THEN
      PERFORM public.enqueue_push('new_vendor', NULL, NEW.user_id);
    ELSIF TG_TABLE_NAME = 'products' THEN
      PERFORM public.enqueue_push('favorite_product', ARRAY(
        SELECT p.user_id FROM public.member_profiles p
        WHERE p.favorite_vendor_id = NEW.vendor_id OR p.favorite_vendor_id IN (SELECT v.id FROM public.vendors v WHERE v.user_id = NEW.vendor_id)
      ), (SELECT v.user_id FROM public.vendors v WHERE v.id = NEW.vendor_id OR v.user_id = NEW.vendor_id LIMIT 1));
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; -- an alert must never stop the underlying save
  END;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.push_on_event() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER push_on_event AFTER INSERT ON public.pgp_messages FOR EACH ROW EXECUTE FUNCTION public.push_on_event();
CREATE TRIGGER push_on_event AFTER INSERT ON public.market_order_events FOR EACH ROW EXECUTE FUNCTION public.push_on_event();
CREATE TRIGGER push_on_event AFTER INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION public.push_on_event();
CREATE TRIGGER push_on_event AFTER UPDATE OF locked ON public.site_lockdown FOR EACH ROW WHEN (NEW.locked AND NOT OLD.locked) EXECUTE FUNCTION public.push_on_event();
CREATE TRIGGER push_on_event AFTER INSERT ON public.vendors FOR EACH ROW EXECUTE FUNCTION public.push_on_event();
CREATE TRIGGER push_on_event AFTER INSERT ON public.products FOR EACH ROW EXECUTE FUNCTION public.push_on_event();

-- Hands the sender a bounded batch and removes it from the queue (each alert is tried once).
CREATE FUNCTION public.claim_push_outbox(_limit integer) RETURNS TABLE(token text, kind text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(88411);
  RETURN QUERY
  WITH counted AS (
    SELECT o.user_id, o.kind, x.cnt, sum(x.cnt) OVER (ORDER BY o.created_at, o.user_id, o.kind) AS running
    FROM public.push_outbox o
    CROSS JOIN LATERAL (SELECT count(*) AS cnt FROM public.member_push_devices d WHERE d.user_id = o.user_id) x
  ), taken AS (
    DELETE FROM public.push_outbox o USING counted c
    WHERE o.user_id = c.user_id AND o.kind = c.kind AND (c.cnt = 0 OR c.running <= greatest(1, least(_limit, 200)))
    RETURNING o.user_id, o.kind, o.created_at
  )
  SELECT d.token, t.kind FROM taken t JOIN public.member_push_devices d ON d.user_id = t.user_id
  WHERE t.created_at > now() - interval '1 hour'
    AND NOT (t.kind = 'lockdown' AND EXISTS (
      SELECT 1 FROM public.location_match_events e WHERE e.user_id = t.user_id AND e.caused_lockdown
        AND e.created_at BETWEEN t.created_at - interval '5 minutes' AND t.created_at + interval '5 minutes'));
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_push_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_outbox(integer) TO service_role;