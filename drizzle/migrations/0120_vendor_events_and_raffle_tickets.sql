CREATE TABLE public.vendor_events (
  vendor_id uuid PRIMARY KEY REFERENCES public.vendors(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  kind text NOT NULL DEFAULT 'raffle' CHECK (kind IN ('raffle','giveaway')),
  draw_at timestamptz,
  round integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vendor_events TO authenticated;
GRANT INSERT (vendor_id, enabled, kind, draw_at), UPDATE (enabled, kind, draw_at) ON public.vendor_events TO authenticated;
GRANT ALL ON public.vendor_events TO service_role;
ALTER TABLE public.vendor_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active sessions only" ON public.vendor_events AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Verified device unlock required" ON public.vendor_events AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Market feature access" ON public.vendor_events AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')))
  WITH CHECK ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')));
CREATE POLICY "Invited customers see their vendor only" ON public.vendor_events AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Members see events that are switched on" ON public.vendor_events FOR SELECT TO authenticated
  USING (enabled OR public.owns_vendor(vendor_id));
CREATE POLICY "Vendors set up their own events" ON public.vendor_events FOR INSERT TO authenticated
  WITH CHECK (public.owns_vendor(vendor_id));
CREATE POLICY "Vendors change their own events" ON public.vendor_events FOR UPDATE TO authenticated
  USING (public.owns_vendor(vendor_id)) WITH CHECK (public.owns_vendor(vendor_id));

CREATE OR REPLACE FUNCTION public.validate_vendor_event()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.enabled AND NEW.kind = 'raffle' AND NEW.draw_at IS NULL THEN
    RAISE EXCEPTION 'A raffle needs a date.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER validate_vendor_event BEFORE INSERT OR UPDATE ON public.vendor_events
  FOR EACH ROW EXECUTE FUNCTION public.validate_vendor_event();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.vendor_events
  FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();

CREATE TABLE public.vendor_raffle_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  round integer NOT NULL,
  order_id uuid NOT NULL UNIQUE REFERENCES public.market_orders(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL,
  ticket_number integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vendor_id, round, ticket_number)
);
CREATE INDEX vendor_raffle_tickets_buyer_idx ON public.vendor_raffle_tickets (buyer_id, vendor_id);
GRANT SELECT ON public.vendor_raffle_tickets TO authenticated;
GRANT ALL ON public.vendor_raffle_tickets TO service_role;
ALTER TABLE public.vendor_raffle_tickets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active sessions only" ON public.vendor_raffle_tickets AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_session_active()));
CREATE POLICY "Verified device unlock required" ON public.vendor_raffle_tickets AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_device_access()));
CREATE POLICY "Market feature access" ON public.vendor_raffle_tickets AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')));
CREATE POLICY "Buyers see their own tickets" ON public.vendor_raffle_tickets FOR SELECT TO authenticated
  USING (buyer_id = (SELECT auth.uid()));

-- One ticket per order placed while the shop's raffle is running. Never blocks the order itself.
CREATE OR REPLACE FUNCTION public.issue_raffle_ticket()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _round integer; _tries integer := 0;
BEGIN
  IF NEW.status IN ('cancelled','rejected') THEN RETURN NEW; END IF;
  SELECT e.round INTO _round FROM public.vendor_events e
    WHERE e.vendor_id = NEW.vendor_id AND e.enabled AND e.kind = 'raffle' AND e.draw_at > now();
  IF _round IS NULL THEN RETURN NEW; END IF;
  LOOP
    _tries := _tries + 1;
    BEGIN
      INSERT INTO public.vendor_raffle_tickets (vendor_id, round, order_id, buyer_id, ticket_number)
      VALUES (NEW.vendor_id, _round, NEW.id, NEW.buyer_id, 100000 + floor(random() * 900000)::integer);
      RETURN NEW;
    EXCEPTION WHEN unique_violation THEN
      IF _tries >= 25 OR EXISTS (SELECT 1 FROM public.vendor_raffle_tickets t WHERE t.order_id = NEW.id) THEN RETURN NEW; END IF;
    END;
  END LOOP;
END $$;
CREATE TRIGGER issue_raffle_ticket AFTER INSERT ON public.market_orders
  FOR EACH ROW EXECUTE FUNCTION public.issue_raffle_ticket();

-- An order that is cancelled or rejected gives its ticket back.
CREATE OR REPLACE FUNCTION public.withdraw_raffle_ticket()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  DELETE FROM public.vendor_raffle_tickets WHERE order_id = NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER withdraw_raffle_ticket AFTER UPDATE OF status ON public.market_orders
  FOR EACH ROW WHEN (NEW.status IN ('cancelled','rejected') AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.withdraw_raffle_ticket();

-- How many tickets the shop's current raffle has given out; NULL when the caller may not see the shop's events.
CREATE OR REPLACE FUNCTION public.vendor_raffle_ticket_count(_vendor_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN public.member_session_active() AND public.member_device_access()
      AND public.member_has_feature_access(auth.uid(), 'market')
      AND (public.member_exclusive_vendor() IS NULL OR public.member_exclusive_vendor() = _vendor_id)
      AND (e.enabled OR public.owns_vendor(_vendor_id))
    THEN (SELECT count(*)::integer FROM public.vendor_raffle_tickets t WHERE t.vendor_id = e.vendor_id AND t.round = e.round)
    END
  FROM public.vendor_events e WHERE e.vendor_id = _vendor_id
$$;
REVOKE ALL ON FUNCTION public.vendor_raffle_ticket_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vendor_raffle_ticket_count(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.issue_raffle_ticket(), public.withdraw_raffle_ticket(), public.validate_vendor_event() FROM PUBLIC, anon, authenticated;