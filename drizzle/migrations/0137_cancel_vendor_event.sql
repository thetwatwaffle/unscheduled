ALTER TABLE public.vendor_events ADD COLUMN cancelled_at timestamptz;

-- Switching Events back on starts a fresh event, so the cancelled mark goes.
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
  IF NEW.enabled THEN NEW.cancelled_at := NULL; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_vendor_event() FROM PUBLIC, anon, authenticated;

-- Customers keep seeing that an event was cancelled for 7 days, then it disappears.
ALTER POLICY "Members see events that are switched on" ON public.vendor_events
  USING (enabled OR (cancelled_at IS NOT NULL AND cancelled_at > now() - interval '7 days') OR public.owns_vendor(vendor_id));

-- A vendor cancels their own running event: it is switched off, marked cancelled and its tickets are voided.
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
END $$;
REVOKE ALL ON FUNCTION public.cancel_vendor_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_vendor_event(uuid) TO authenticated, service_role;