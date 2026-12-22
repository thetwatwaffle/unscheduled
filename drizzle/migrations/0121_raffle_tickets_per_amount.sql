ALTER TABLE public.vendor_events
  ADD COLUMN ticket_rule text NOT NULL DEFAULT 'order' CHECK (ticket_rule IN ('order','amount')),
  ADD COLUMN ticket_amount_cents integer CHECK (ticket_amount_cents IS NULL OR ticket_amount_cents BETWEEN 100 AND 10000000);
GRANT INSERT (ticket_rule, ticket_amount_cents), UPDATE (ticket_rule, ticket_amount_cents) ON public.vendor_events TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_vendor_event()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.enabled AND NEW.kind = 'raffle' AND NEW.draw_at IS NULL THEN
    RAISE EXCEPTION 'A raffle needs a date.';
  END IF;
  IF NEW.ticket_rule = 'amount' AND NEW.ticket_amount_cents IS NULL THEN
    RAISE EXCEPTION 'Choose the amount that earns a ticket.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

ALTER TABLE public.vendor_raffle_tickets DROP CONSTRAINT vendor_raffle_tickets_order_id_key;
CREATE INDEX vendor_raffle_tickets_order_idx ON public.vendor_raffle_tickets (order_id);

-- Tickets for an order placed while the shop's raffle is running: one per order, or one per
-- chosen amount of the items total (shipping excluded), at most 1000. Never blocks the order itself.
CREATE OR REPLACE FUNCTION public.issue_raffle_ticket()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _event public.vendor_events; _wanted integer; _made integer := 0; _tries integer := 0;
BEGIN
  IF NEW.status IN ('cancelled','rejected') THEN RETURN NEW; END IF;
  SELECT * INTO _event FROM public.vendor_events e
    WHERE e.vendor_id = NEW.vendor_id AND e.enabled AND e.kind = 'raffle' AND e.draw_at > now();
  IF NOT FOUND THEN RETURN NEW; END IF;
  _wanted := CASE WHEN _event.ticket_rule = 'amount' AND _event.ticket_amount_cents >= 100
    THEN LEAST(1000, COALESCE(NEW.items_cents, 0) / _event.ticket_amount_cents) ELSE 1 END;
  WHILE _made < _wanted AND _tries < _wanted + 50 LOOP
    _tries := _tries + 1;
    BEGIN
      INSERT INTO public.vendor_raffle_tickets (vendor_id, round, order_id, buyer_id, ticket_number)
      VALUES (NEW.vendor_id, _event.round, NEW.id, NEW.buyer_id, 100000 + floor(random() * 900000)::integer);
      _made := _made + 1;
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.issue_raffle_ticket(), public.validate_vendor_event() FROM PUBLIC, anon, authenticated;