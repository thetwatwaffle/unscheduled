ALTER TABLE public.push_outbox DROP CONSTRAINT push_outbox_kind_check;
ALTER TABLE public.push_outbox ADD CONSTRAINT push_outbox_kind_check
  CHECK (kind IN ('announcement','private_message','order_buyer','order_vendor','chat','lockdown','new_vendor','favorite_product','mention','order_accepted'));

CREATE OR REPLACE FUNCTION public.push_on_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _buyer uuid; _vendor uuid; _mentioned uuid[];
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'pgp_messages' THEN
      IF NEW.recipient_id <> NEW.sender_id THEN PERFORM public.enqueue_push('private_message', ARRAY[NEW.recipient_id], NEW.sender_id); END IF;
    ELSIF TG_TABLE_NAME = 'market_order_events' THEN
      SELECT o.buyer_id, v.user_id INTO _buyer, _vendor FROM public.market_orders o
        LEFT JOIN public.vendors v ON v.id = o.vendor_id OR v.user_id = o.vendor_id WHERE o.id = NEW.order_id LIMIT 1;
      -- A vendor accepting the order gets its own wording for the buyer; every other change stays a general update.
      IF _buyer IS NOT NULL THEN PERFORM public.enqueue_push(
        CASE WHEN NEW.kind = 'vendor_accepted' AND NEW.to_status = 'accepted' THEN 'order_accepted' ELSE 'order_buyer' END,
        ARRAY[_buyer], NEW.actor_id); END IF;
      IF _vendor IS NOT NULL THEN PERFORM public.enqueue_push('order_vendor', ARRAY[_vendor] || ARRAY(SELECT c.user_id FROM public.vendor_co_owners c JOIN public.vendors sv ON sv.id = c.vendor_id WHERE sv.user_id = _vendor), NEW.actor_id); END IF;
    ELSIF TG_TABLE_NAME = 'chat_messages' THEN
      -- Tags are stored as <@member-id>; at most ten per message ring a member.
      _mentioned := ARRAY(
        SELECT DISTINCT p.id FROM (
          SELECT (regexp_matches(NEW.body, '<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>', 'g'))[1]::uuid AS id LIMIT 10
        ) x JOIN public.profiles p ON p.id = x.id WHERE p.id <> NEW.author_id);
      IF cardinality(_mentioned) > 0 THEN PERFORM public.enqueue_push('mention', _mentioned, NEW.author_id); END IF;
      PERFORM public.enqueue_push('chat', ARRAY(
        SELECT DISTINCT m.author_id FROM public.chat_messages m
        WHERE m.room_id = NEW.room_id AND m.removed_at IS NULL AND m.created_at > now() - interval '30 days' AND m.id <> NEW.id
          AND m.author_id <> ALL(_mentioned)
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
END $function$;