ALTER POLICY "Members see events that are switched on" ON public.vendor_events
  USING (enabled OR public.owns_vendor(vendor_id));