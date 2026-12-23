-- Tickets a vendor adds by hand have no order behind them.
ALTER TABLE public.vendor_raffle_tickets ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE public.vendor_raffle_tickets ADD COLUMN added_by uuid;
COMMENT ON COLUMN public.vendor_raffle_tickets.added_by IS 'The vendor account that added this entry by hand; NULL for a ticket an order earned.';

ALTER TABLE public.vendor_events
  ADD COLUMN winner_count integer NOT NULL DEFAULT 1 CHECK (winner_count BETWEEN 1 AND 5),
  ADD COLUMN repeat_winners boolean NOT NULL DEFAULT false;
GRANT UPDATE (winner_count, repeat_winners) ON public.vendor_events TO authenticated;

-- Every ball drawn. Read and written only through the functions below, so a winning number stays hidden until its ball lands.
CREATE TABLE public.vendor_event_draws (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  round integer NOT NULL,
  official boolean NOT NULL,
  place integer CHECK (place BETWEEN 1 AND 5),
  ticket_id uuid NOT NULL,
  ticket_number integer NOT NULL,
  winner_id uuid NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  reveal_at timestamptz NOT NULL,
  CHECK (official = (place IS NOT NULL))
);
CREATE UNIQUE INDEX vendor_event_draws_place_key ON public.vendor_event_draws (vendor_id, round, place) WHERE official;
CREATE UNIQUE INDEX vendor_event_draws_ticket_key ON public.vendor_event_draws (vendor_id, round, ticket_id) WHERE official;
CREATE INDEX vendor_event_draws_round_idx ON public.vendor_event_draws (vendor_id, round, started_at);
GRANT ALL ON public.vendor_event_draws TO service_role;
ALTER TABLE public.vendor_event_draws ENABLE ROW LEVEL SECURITY;

-- What other customers see of a username: its first and last letter.
CREATE OR REPLACE FUNCTION public.mask_member_name(_name text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN _name IS NULL OR length(btrim(_name)) = 0 THEN '?'
    WHEN length(btrim(_name)) = 1 THEN btrim(_name)
    ELSE left(btrim(_name), 1) || '…' || right(btrim(_name), 1) END
$$;

CREATE OR REPLACE FUNCTION public.can_see_vendor_event(_vendor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.member_session_active() AND public.member_device_access()
    AND public.member_has_feature_access(auth.uid(), 'market')
    AND (public.member_exclusive_vendor() IS NULL OR public.member_exclusive_vendor() = _vendor_id)
    AND EXISTS (SELECT 1 FROM public.vendor_events e WHERE e.vendor_id = _vendor_id AND (e.enabled OR public.owns_vendor(_vendor_id)))
$$;

CREATE OR REPLACE FUNCTION public.can_run_vendor_event(_vendor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.member_session_active() AND public.member_device_access()
    AND public.member_has_feature_access(auth.uid(), 'market')
    AND NOT public.current_session_is_view_as() AND public.owns_vendor(_vendor_id)
$$;

-- The drawing page: the event, its numbered list and the balls drawn so far. NULL when the caller may not see the event.
CREATE OR REPLACE FUNCTION public.event_drawing(_vendor_id uuid, _with_entries boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _e public.vendor_events; _owner boolean; _entries jsonb; _draws jsonb; _count integer;
BEGIN
  IF NOT public.can_see_vendor_event(_vendor_id) THEN RETURN NULL; END IF;
  SELECT * INTO _e FROM public.vendor_events WHERE vendor_id = _vendor_id;
  _owner := public.owns_vendor(_vendor_id);
  SELECT count(*)::integer INTO _count FROM public.vendor_raffle_tickets t WHERE t.vendor_id = _vendor_id AND t.round = _e.round;
  IF _with_entries THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'number', t.ticket_number, 'label', public.mask_member_name(p.display_name), 'mine', t.buyer_id = auth.uid(),
        'id', CASE WHEN _owner THEN t.id END,
        'name', CASE WHEN _owner THEN COALESCE(p.display_name, 'Former member') END,
        'manual', t.added_by IS NOT NULL) ORDER BY t.ticket_number), '[]'::jsonb) INTO _entries
    FROM public.vendor_raffle_tickets t LEFT JOIN public.profiles p ON p.id = t.buyer_id
    WHERE t.vendor_id = _vendor_id AND t.round = _e.round;
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', d.id, 'official', d.official, 'place', d.place, 'startedAt', d.started_at, 'revealAt', d.reveal_at,
      'number', CASE WHEN d.reveal_at <= now() THEN d.ticket_number END,
      'label', CASE WHEN d.reveal_at <= now() THEN public.mask_member_name(p.display_name) END,
      'name', CASE WHEN d.reveal_at <= now() AND _owner THEN COALESCE(p.display_name, 'Former member') END,
      'mine', CASE WHEN d.reveal_at <= now() THEN d.winner_id = auth.uid() END) ORDER BY d.started_at), '[]'::jsonb) INTO _draws
  FROM public.vendor_event_draws d LEFT JOIN public.profiles p ON p.id = d.winner_id
  WHERE d.vendor_id = _vendor_id AND d.round = _e.round;
  RETURN jsonb_build_object('now', now(), 'isOwner', _owner, 'enabled', _e.enabled, 'kind', _e.kind, 'name', _e.name,
    'drawAt', _e.draw_at, 'winnerCount', _e.winner_count, 'repeatWinners', _e.repeat_winners, 'prizes', to_jsonb(_e.prizes),
    'storeName', (SELECT v.name FROM public.vendors v WHERE v.id = _vendor_id),
    'entryCount', _count, 'entries', _entries, 'draws', _draws);
END $$;

-- Picks one ball. Before the end date it is a practice run; from the end date on it is a saved result.
CREATE OR REPLACE FUNCTION public.event_draw_pick(_vendor_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _e public.vendor_events; _official boolean; _made integer := 0; _t public.vendor_raffle_tickets; _id uuid;
BEGIN
  SELECT * INTO _e FROM public.vendor_events WHERE vendor_id = _vendor_id FOR UPDATE;
  IF NOT FOUND OR NOT _e.enabled THEN RAISE EXCEPTION 'Switch Events on for your store first.'; END IF;
  IF EXISTS (SELECT 1 FROM public.vendor_event_draws d WHERE d.vendor_id = _vendor_id AND d.round = _e.round AND d.reveal_at > clock_timestamp()) THEN
    RAISE EXCEPTION 'Wait for the ball to land first.';
  END IF;
  _official := _e.draw_at IS NOT NULL AND _e.draw_at <= now();
  DELETE FROM public.vendor_event_draws WHERE vendor_id = _vendor_id AND NOT official;
  IF _official THEN
    SELECT count(*)::integer INTO _made FROM public.vendor_event_draws d WHERE d.vendor_id = _vendor_id AND d.round = _e.round AND d.official;
    IF _made >= _e.winner_count THEN RAISE EXCEPTION 'Every winner has been drawn.'; END IF;
    SELECT t.* INTO _t FROM public.vendor_raffle_tickets t
      WHERE t.vendor_id = _vendor_id AND t.round = _e.round
        AND NOT EXISTS (SELECT 1 FROM public.vendor_event_draws d
          WHERE d.vendor_id = _vendor_id AND d.round = _e.round AND d.official
            AND (d.ticket_id = t.id OR (NOT _e.repeat_winners AND d.winner_id = t.buyer_id)))
      ORDER BY gen_random_uuid() LIMIT 1;
  ELSE
    SELECT t.* INTO _t FROM public.vendor_raffle_tickets t
      WHERE t.vendor_id = _vendor_id AND t.round = _e.round ORDER BY gen_random_uuid() LIMIT 1;
  END IF;
  IF _t.id IS NULL THEN RAISE EXCEPTION 'There is nobody left in the drawing.'; END IF;
  INSERT INTO public.vendor_event_draws (vendor_id, round, official, place, ticket_id, ticket_number, winner_id, started_at, reveal_at)
  VALUES (_vendor_id, _e.round, _official, CASE WHEN _official THEN _made + 1 END, _t.id, _t.ticket_number, _t.buyer_id,
    clock_timestamp(), clock_timestamp() + make_interval(secs => 30 + random() * 15))
  RETURNING id INTO _id;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.run_event_draw(_vendor_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.can_run_vendor_event(_vendor_id) THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  RETURN public.event_draw_pick(_vendor_id);
END $$;

-- A vendor adds a member to their running event by username; returns the ticket number.
CREATE OR REPLACE FUNCTION public.add_event_entry(_vendor_id uuid, _username text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _e public.vendor_events; _member uuid; _wanted text := lower(btrim(COALESCE(_username, ''))); _number integer; _tries integer := 0;
BEGIN
  IF NOT public.can_run_vendor_event(_vendor_id) THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _e FROM public.vendor_events WHERE vendor_id = _vendor_id FOR UPDATE;
  IF NOT FOUND OR NOT _e.enabled THEN RAISE EXCEPTION 'Switch Events on for your store first.'; END IF;
  IF EXISTS (SELECT 1 FROM public.vendor_event_draws d WHERE d.vendor_id = _vendor_id AND d.round = _e.round AND d.official) THEN
    RAISE EXCEPTION 'The drawing has started, so the list is closed.';
  END IF;
  IF length(_wanted) = 0 OR length(_wanted) > 64 THEN RAISE EXCEPTION 'Type the member''s username.'; END IF;
  SELECT p.id INTO _member FROM public.profiles p
    WHERE lower(p.username) = _wanted OR lower(p.display_name) = _wanted
    ORDER BY (lower(p.username) = _wanted) DESC LIMIT 1;
  IF _member IS NULL THEN RAISE EXCEPTION 'No member has that username.'; END IF;
  IF _member = auth.uid() THEN RAISE EXCEPTION 'You can''t enter your own event.'; END IF;
  IF (SELECT count(*) FROM public.vendor_raffle_tickets t WHERE t.vendor_id = _vendor_id AND t.round = _e.round) >= 2000 THEN
    RAISE EXCEPTION 'This event already has 2,000 tickets, the most one drawing can hold.';
  END IF;
  LOOP
    _tries := _tries + 1;
    _number := 100000 + floor(random() * 900000)::integer;
    BEGIN
      INSERT INTO public.vendor_raffle_tickets (vendor_id, round, order_id, buyer_id, ticket_number, added_by)
      VALUES (_vendor_id, _e.round, NULL, _member, _number, auth.uid());
      RETURN _number;
    EXCEPTION WHEN unique_violation THEN
      IF _tries >= 50 THEN RAISE EXCEPTION 'The ticket could not be made. Please try again.'; END IF;
    END;
  END LOOP;
END $$;

-- A vendor takes back a ticket they added by hand. Tickets an order earned are not theirs to remove.
CREATE OR REPLACE FUNCTION public.remove_event_entry(_ticket_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _t public.vendor_raffle_tickets;
BEGIN
  SELECT * INTO _t FROM public.vendor_raffle_tickets WHERE id = _ticket_id;
  IF NOT FOUND OR NOT public.can_run_vendor_event(_t.vendor_id) THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM public.vendor_events WHERE vendor_id = _t.vendor_id FOR UPDATE;
  IF _t.added_by IS NULL THEN RAISE EXCEPTION 'A ticket earned by an order can''t be removed here.'; END IF;
  IF EXISTS (SELECT 1 FROM public.vendor_event_draws d WHERE d.vendor_id = _t.vendor_id AND d.round = _t.round AND d.official) THEN
    RAISE EXCEPTION 'The drawing has started, so the list is closed.';
  END IF;
  DELETE FROM public.vendor_raffle_tickets WHERE id = _ticket_id;
END $$;

-- The member's own tickets in events that are running now, for My cart.
CREATE OR REPLACE FUNCTION public.my_event_entries()
RETURNS TABLE (vendor_id uuid, store_name text, event_name text, kind text, ticket_number integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT t.vendor_id, v.name, e.name, e.kind, t.ticket_number
  FROM public.vendor_raffle_tickets t
  JOIN public.vendor_events e ON e.vendor_id = t.vendor_id AND e.round = t.round AND e.enabled
  JOIN public.vendors v ON v.id = t.vendor_id
  WHERE t.buyer_id = auth.uid() AND public.member_session_active() AND public.member_device_access()
    AND public.member_has_feature_access(auth.uid(), 'market')
    AND (public.member_exclusive_vendor() IS NULL OR public.member_exclusive_vendor() = t.vendor_id)
  ORDER BY v.name, t.ticket_number
$$;

-- Once a real winner is drawn the rules are fixed; moving the end date forward after that starts a fresh event.
CREATE OR REPLACE FUNCTION public.guard_event_drawing()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _made integer;
BEGIN
  IF NEW.round IS DISTINCT FROM OLD.round THEN RETURN NEW; END IF;
  SELECT count(*)::integer INTO _made FROM public.vendor_event_draws d WHERE d.vendor_id = OLD.vendor_id AND d.round = OLD.round AND d.official;
  IF _made = 0 THEN RETURN NEW; END IF;
  IF OLD.draw_at IS NOT NULL AND OLD.draw_at <= now() AND (NEW.draw_at IS NULL OR NEW.draw_at > now()) THEN
    NEW.round := OLD.round + 1;
    RETURN NEW;
  END IF;
  IF NEW.repeat_winners IS DISTINCT FROM OLD.repeat_winners THEN
    RAISE EXCEPTION 'The drawing has started, so this rule can no longer change.';
  END IF;
  IF NEW.winner_count < _made THEN
    RAISE EXCEPTION 'You have already drawn % winners.', _made;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_event_drawing BEFORE UPDATE ON public.vendor_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_event_drawing();

CREATE OR REPLACE FUNCTION public.cancel_vendor_event(_vendor_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT public.member_device_access()
     OR NOT public.member_has_feature_access(auth.uid(), 'market')
     OR public.current_session_is_view_as() OR NOT public.owns_vendor(_vendor_id) THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.vendor_events SET enabled = false, cancelled_at = now(), round = round + 1
    WHERE vendor_id = _vendor_id AND enabled;
  IF NOT FOUND THEN RAISE EXCEPTION 'There is no running event to cancel.'; END IF;
  DELETE FROM public.vendor_raffle_tickets WHERE vendor_id = _vendor_id;
  DELETE FROM public.vendor_event_draws WHERE vendor_id = _vendor_id;
END $$;

REVOKE ALL ON FUNCTION public.mask_member_name(text), public.event_draw_pick(uuid), public.guard_event_drawing() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mask_member_name(text), public.event_draw_pick(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.can_see_vendor_event(uuid), public.can_run_vendor_event(uuid), public.event_drawing(uuid, boolean),
  public.run_event_draw(uuid), public.add_event_entry(uuid, text), public.remove_event_entry(uuid), public.my_event_entries() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_see_vendor_event(uuid), public.can_run_vendor_event(uuid), public.event_drawing(uuid, boolean),
  public.run_event_draw(uuid), public.add_event_entry(uuid, text), public.remove_event_entry(uuid), public.my_event_entries() TO authenticated, service_role;