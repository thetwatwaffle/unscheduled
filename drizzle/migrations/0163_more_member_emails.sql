ALTER TABLE public.push_outbox DROP CONSTRAINT push_outbox_kind_check;
ALTER TABLE public.push_outbox ADD CONSTRAINT push_outbox_kind_check
  CHECK (kind IN ('announcement','private_message','order_buyer','order_vendor','chat','lockdown','new_vendor','favorite_product','mention','order_accepted',
    'order_shipped','order_declined','order_cancelled','order_new','dispute_opened','dispute_settled_buyer','dispute_settled_vendor','invite_access','raffle_winner'));

CREATE OR REPLACE FUNCTION public.push_on_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _buyer uuid; _vendor uuid; _mentioned uuid[]; _settled boolean;
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'pgp_messages' THEN
      IF NEW.recipient_id <> NEW.sender_id THEN PERFORM public.enqueue_push('private_message', ARRAY[NEW.recipient_id], NEW.sender_id); END IF;
    ELSIF TG_TABLE_NAME = 'market_order_events' THEN
      SELECT o.buyer_id, v.user_id INTO _buyer, _vendor FROM public.market_orders o
        LEFT JOIN public.vendors v ON v.id = o.vendor_id OR v.user_id = o.vendor_id WHERE o.id = NEW.order_id LIMIT 1;
      _settled := NEW.kind IN ('manual_dispute_settled', 'dispute_resolved');
      -- Each main step has its own wording; anything else stays a general update. The person who acted is never notified.
      IF _buyer IS NOT NULL THEN PERFORM public.enqueue_push(
        CASE WHEN NEW.kind = 'vendor_accepted' AND NEW.to_status = 'accepted' THEN 'order_accepted'
             WHEN _settled THEN 'dispute_settled_buyer'
             WHEN NEW.to_status = 'shipped' THEN 'order_shipped'
             WHEN NEW.to_status = 'rejected' THEN 'order_declined'
             WHEN NEW.to_status = 'cancelled' THEN 'order_cancelled'
             ELSE 'order_buyer' END,
        ARRAY[_buyer], NEW.actor_id); END IF;
      IF _vendor IS NOT NULL THEN PERFORM public.enqueue_push(
        CASE WHEN NEW.kind = 'manual_order_placed' THEN 'order_new'
             WHEN _settled THEN 'dispute_settled_vendor'
             WHEN NEW.to_status = 'disputed' THEN 'dispute_opened'
             ELSE 'order_vendor' END,
        ARRAY[_vendor] || ARRAY(SELECT c.user_id FROM public.vendor_co_owners c JOIN public.vendors sv ON sv.id = c.vendor_id WHERE sv.user_id = _vendor), NEW.actor_id); END IF;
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
    ELSIF TG_TABLE_NAME IN ('account_invite_permissions', 'vendor_invite_grants') THEN
      PERFORM public.enqueue_push('invite_access', ARRAY[NEW.user_id], auth.uid());
    ELSIF TG_TABLE_NAME = 'vendor_event_draws' THEN
      -- Only real draws notify, and not before the ball lands: the queue holds the notice until reveal_at.
      IF NEW.official AND NEW.winner_id IS NOT NULL THEN
        INSERT INTO public.push_outbox (user_id, kind, created_at)
        SELECT DISTINCT d.user_id, 'raffle_winner', NEW.reveal_at FROM public.member_push_devices d WHERE d.user_id = NEW.winner_id
        ON CONFLICT (user_id, kind) DO NOTHING;
        INSERT INTO public.email_outbox (user_id, kind, created_at)
        SELECT e.user_id, 'raffle_winner', NEW.reveal_at FROM public.member_email_notifications e WHERE e.user_id = NEW.winner_id
        ON CONFLICT (user_id, kind) DO NOTHING;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; -- an alert must never stop the underlying save
  END;
  RETURN NULL;
END $function$;

CREATE TRIGGER push_on_event AFTER INSERT ON public.account_invite_permissions FOR EACH ROW EXECUTE FUNCTION public.push_on_event();
CREATE TRIGGER push_on_event AFTER INSERT ON public.vendor_invite_grants FOR EACH ROW EXECUTE FUNCTION public.push_on_event();
CREATE TRIGGER push_on_event AFTER INSERT ON public.vendor_event_draws FOR EACH ROW EXECUTE FUNCTION public.push_on_event();

-- Both queues now leave a notice alone until its time has come (used by the raffle notice above).
CREATE OR REPLACE FUNCTION public.claim_push_outbox(_limit integer)
 RETURNS TABLE(token text, kind text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(88411);
  RETURN QUERY
  WITH counted AS (
    SELECT o.user_id, o.kind, x.cnt, sum(x.cnt) OVER (ORDER BY o.created_at, o.user_id, o.kind) AS running
    FROM public.push_outbox o
    CROSS JOIN LATERAL (SELECT count(*) AS cnt FROM public.member_push_devices d WHERE d.user_id = o.user_id) x
    WHERE o.created_at <= now()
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
END $function$;

CREATE OR REPLACE FUNCTION public.claim_email_outbox(_limit integer) RETURNS TABLE(user_id uuid, kind text, email text, queued_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(88412);
  RETURN QUERY
  WITH picked AS (
    SELECT o.user_id, o.kind FROM public.email_outbox o WHERE o.created_at <= now()
    ORDER BY o.created_at, o.user_id, o.kind LIMIT greatest(1, least(_limit, 100))
  ), taken AS (
    DELETE FROM public.email_outbox o USING picked p WHERE o.user_id = p.user_id AND o.kind = p.kind
    RETURNING o.user_id, o.kind, o.created_at
  ), ready AS (
    SELECT t.user_id, t.kind, u.email::text AS email, t.created_at FROM taken t
    JOIN public.member_email_notifications e ON e.user_id = t.user_id
    JOIN auth.users u ON u.id = t.user_id
    WHERE t.created_at > now() - interval '1 hour'
      AND u.email IS NOT NULL AND u.email_confirmed_at IS NOT NULL AND lower(u.email) NOT LIKE '%.invalid'
      AND NOT EXISTS (SELECT 1 FROM public.email_notification_sends s WHERE s.user_id = t.user_id AND s.kind = t.kind AND s.sent_at > now() - interval '1 hour')
      AND NOT (t.kind = 'lockdown' AND EXISTS (
        SELECT 1 FROM public.location_match_events m WHERE m.user_id = t.user_id AND m.caused_lockdown
          AND m.created_at BETWEEN t.created_at - interval '5 minutes' AND t.created_at + interval '5 minutes'))
  ), logged AS (
    INSERT INTO public.email_notification_sends (user_id, kind, sent_at)
    SELECT r.user_id, r.kind, now() FROM ready r
    ON CONFLICT ON CONSTRAINT email_notification_sends_pkey DO UPDATE SET sent_at = EXCLUDED.sent_at
    RETURNING 1
  )
  SELECT r.user_id, r.kind, r.email, r.created_at FROM ready r WHERE (SELECT count(*) FROM logged) >= 0;
END $$;

-- Who has already had the welcome email. Only the site's server touches it.
CREATE TABLE public.member_welcome_emails (
  user_id uuid PRIMARY KEY,
  sent_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.member_welcome_emails TO service_role;
ALTER TABLE public.member_welcome_emails ENABLE ROW LEVEL SECURITY;
-- Members who confirmed an address before this email existed are not welcomed late.
INSERT INTO public.member_welcome_emails (user_id)
SELECT u.id FROM auth.users u WHERE u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND lower(u.email) NOT LIKE '%.invalid';