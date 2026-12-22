ALTER TABLE public.vendor_events
  ADD COLUMN name text CHECK (name IS NULL OR length(name) BETWEEN 1 AND 80),
  ADD COLUMN starts_at timestamptz,
  ADD COLUMN how_to_enter text CHECK (how_to_enter IS NULL OR length(how_to_enter) BETWEEN 1 AND 1000),
  ADD COLUMN prizes text[] NOT NULL DEFAULT '{}' CHECK (cardinality(prizes) <= 10),
  ADD COLUMN eligibility text CHECK (eligibility IS NULL OR length(eligibility) BETWEEN 1 AND 500),
  ADD COLUMN winner_notice text CHECK (winner_notice IS NULL OR length(winner_notice) BETWEEN 1 AND 500),
  ADD COLUMN other_details text CHECK (other_details IS NULL OR length(other_details) BETWEEN 1 AND 2000);
GRANT INSERT (name, starts_at, how_to_enter, prizes, eligibility, winner_notice, other_details),
      UPDATE (name, starts_at, how_to_enter, prizes, eligibility, winner_notice, other_details)
  ON public.vendor_events TO authenticated;

CREATE OR REPLACE FUNCTION public.validate_vendor_event()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.enabled AND NEW.kind = 'raffle' AND NEW.draw_at IS NULL THEN
    RAISE EXCEPTION 'A raffle needs a date.';
  END IF;
  IF NEW.ticket_rule = 'amount' AND NEW.ticket_amount_cents IS NULL THEN
    RAISE EXCEPTION 'Choose the amount that earns a ticket.';
  END IF;
  IF NEW.starts_at IS NOT NULL AND NEW.draw_at IS NOT NULL AND NEW.starts_at >= NEW.draw_at THEN
    RAISE EXCEPTION 'The event must start before it ends.';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(NEW.prizes) p WHERE p IS NULL OR length(btrim(p)) = 0 OR length(p) > 200) THEN
    RAISE EXCEPTION 'Each prize needs a description of 200 characters or fewer.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- Tickets for an order placed while the shop's raffle is running (on or after its start, before its end):
-- one per order, or one per chosen amount of the items total (shipping excluded), at most 1000.
-- Never blocks the order itself.
CREATE OR REPLACE FUNCTION public.issue_raffle_ticket()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _event public.vendor_events; _wanted integer; _made integer := 0; _tries integer := 0;
BEGIN
  IF NEW.status IN ('cancelled','rejected') THEN RETURN NEW; END IF;
  SELECT * INTO _event FROM public.vendor_events e
    WHERE e.vendor_id = NEW.vendor_id AND e.enabled AND e.kind = 'raffle' AND e.draw_at > now()
      AND (e.starts_at IS NULL OR e.starts_at <= now());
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