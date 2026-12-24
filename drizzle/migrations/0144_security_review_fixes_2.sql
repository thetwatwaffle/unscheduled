-- 1. Shipping evidence is reviewed once per submission.
CREATE OR REPLACE FUNCTION public.review_test_xmr_shipment(_order_id uuid, _approve boolean, _review_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _order public.market_orders%ROWTYPE; _note text:=btrim(coalesce(_review_note,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator')) THEN RAISE EXCEPTION 'Admin or moderator access required.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'test_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'This order is not awaiting shipping review.' USING ERRCODE='P0001'; END IF;
  IF _order.buyer_id=auth.uid() OR EXISTS(SELECT 1 FROM public.vendors v WHERE v.id=_order.vendor_id AND v.user_id=auth.uid()) THEN RAISE EXCEPTION 'You are part of this order, so another admin or moderator must review its shipping evidence.' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.market_order_shipments WHERE order_id=_order.id) THEN RAISE EXCEPTION 'No shipping evidence has been submitted.' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.market_order_shipments WHERE order_id=_order.id AND review_status='pending') THEN RAISE EXCEPTION 'This shipping evidence has already been reviewed.' USING ERRCODE='P0001'; END IF;
  IF length(_note)>1000 THEN RAISE EXCEPTION 'Review note is too long.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_order_shipments SET review_status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=now(),review_note=_note WHERE order_id=_order.id;
  IF _approve THEN
    UPDATE public.market_orders SET status='escrow',escrow_at=now(),finalize_at=now()+interval '5 days' WHERE id=_order.id;
    INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'shipping_approved','accepted','escrow');
  ELSE
    INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'shipping_rejected','accepted','accepted');
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.review_mainnet_xmr_shipment(_order_id uuid, _approve boolean, _review_note text, _escrow_address text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _order public.market_orders%ROWTYPE; _note text:=btrim(coalesce(_review_note,'')); _operation uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator')) THEN RAISE EXCEPTION 'Admin or moderator access required.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'mainnet_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'This order is not awaiting shipping review.' USING ERRCODE='P0001'; END IF;
  IF _order.buyer_id=auth.uid() OR EXISTS(SELECT 1 FROM public.vendors v WHERE v.id=_order.vendor_id AND v.user_id=auth.uid()) THEN RAISE EXCEPTION 'You are part of this order, so another admin or moderator must review its shipping evidence.' USING ERRCODE='P0001'; END IF;
  SELECT operation_id INTO _operation FROM public.market_xmr_transfers WHERE order_id=_order.id AND kind='escrow';
  IF _operation IS NOT NULL THEN
    IF NOT _approve THEN RAISE EXCEPTION 'The approved escrow transfer has already started.' USING ERRCODE='P0001'; END IF;
    RETURN _operation;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.market_order_shipments WHERE order_id=_order.id) THEN RAISE EXCEPTION 'No shipping evidence has been submitted.' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.market_order_shipments WHERE order_id=_order.id AND review_status='pending') THEN RAISE EXCEPTION 'This shipping evidence has already been reviewed.' USING ERRCODE='P0001'; END IF;
  IF length(_note)>1000 THEN RAISE EXCEPTION 'Review note is too long.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_order_shipments SET review_status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=now(),review_note=_note WHERE order_id=_order.id;
  IF NOT _approve THEN INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'shipping_rejected','accepted','accepted'); RETURN NULL; END IF;
  IF _escrow_address !~ '^4[1-9A-HJ-NP-Za-km-z]{94}$' THEN RAISE EXCEPTION 'Invalid mainnet escrow address.' USING ERRCODE='P0001'; END IF;
  _operation:=public.create_mainnet_transfer_intent(_order.id,'escrow',NULL,'market',NULL,_escrow_address,NULL);
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'shipping_approved','accepted','accepted'); RETURN _operation;
END $function$;

-- 2. The remover of a chat message cannot be reassigned afterwards.
CREATE OR REPLACE FUNCTION public.validate_chat_removal()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
  IF NEW.removed_at IS DISTINCT FROM OLD.removed_at THEN
    IF NEW.removed_at IS NOT NULL AND NEW.removed_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Only the remover can record a removal'; END IF;
    IF NEW.removed_at IS NULL AND OLD.removed_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Only the remover can restore a message'; END IF;
    IF NEW.removed_at IS NULL THEN NEW.removed_by := NULL; END IF;
  ELSIF NEW.removed_by IS DISTINCT FROM OLD.removed_by THEN
    RAISE EXCEPTION 'The remover of a message cannot be changed';
  END IF;
  RETURN NEW;
END $function$;

-- 3. Harm reduction answers stay on the member-readable row only while published.
CREATE OR REPLACE FUNCTION public.save_vendor_store_policies(_harm jsonb, _terms jsonb, _request_exemption boolean, _exemption_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _vendor uuid; _h jsonb := '{}'::jsonb; _t jsonb := '{}'::jsonb; _k text; _v text; _status text; _prev text;
BEGIN
  IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Session inactive'; END IF;
  SELECT id INTO _vendor FROM public.vendors WHERE user_id = auth.uid();
  IF _vendor IS NULL THEN RAISE EXCEPTION 'Only vendors can save store policies'; END IF;
  FOREACH _k IN ARRAY ARRAY['products','safe_use','risks','emergency'] LOOP
    _v := left(btrim(coalesce(_harm->>_k,'')), 1500);
    IF _v <> '' THEN _h := _h || jsonb_build_object(_k,_v); END IF;
  END LOOP;
  FOREACH _k IN ARRAY ARRAY['requirements','processing','problems','commitment'] LOOP
    _v := left(btrim(coalesce(_terms->>_k,'')), 1500);
    IF _v <> '' THEN _t := _t || jsonb_build_object(_k,_v); END IF;
  END LOOP;
  SELECT harm_reduction_status INTO _prev FROM public.vendor_store_policies WHERE vendor_id = _vendor;
  IF coalesce(_request_exemption,false) THEN
    _status := CASE WHEN _prev IN ('exempt','exemption_pending') THEN _prev ELSE 'exemption_pending' END;
  ELSIF _h <> '{}'::jsonb THEN
    -- Optional guide: any saved answer is published.
    _status := 'completed';
  ELSE
    _status := 'missing';
  END IF;
  -- Every member can read this row, so answers are kept only while the guide is published.
  IF _status <> 'completed' THEN _h := '{}'::jsonb; END IF;
  INSERT INTO public.vendor_store_policies AS p (vendor_id, harm_reduction, terms, harm_reduction_status, requested_at, updated_at)
  VALUES (_vendor, _h, _t, _status, CASE WHEN _status='exemption_pending' THEN now() END, now())
  ON CONFLICT (vendor_id) DO UPDATE SET harm_reduction = EXCLUDED.harm_reduction, terms = EXCLUDED.terms,
    harm_reduction_status = EXCLUDED.harm_reduction_status,
    requested_at = CASE WHEN EXCLUDED.harm_reduction_status='exemption_pending' AND p.harm_reduction_status<>'exemption_pending' THEN now() WHEN EXCLUDED.harm_reduction_status='exemption_pending' THEN p.requested_at ELSE NULL END,
    updated_at = now();
  -- The notes live apart from the published policies so only the vendor and admins can read them.
  INSERT INTO public.vendor_store_policy_notes AS n (vendor_id, exemption_note, review_note)
  VALUES (_vendor, CASE WHEN coalesce(_request_exemption,false) THEN left(btrim(coalesce(_exemption_note,'')),500) ELSE '' END, '')
  ON CONFLICT (vendor_id) DO UPDATE SET exemption_note = EXCLUDED.exemption_note,
    review_note = CASE WHEN _status IN ('exempt','exemption_pending') AND _prev IS NOT DISTINCT FROM _status THEN n.review_note ELSE '' END;
  RETURN _status;
END $function$;

UPDATE public.vendor_store_policies SET harm_reduction = '{}'::jsonb
WHERE harm_reduction_status <> 'completed' AND harm_reduction <> '{}'::jsonb;

-- 4. A view-as session ends with the access of the admin account that started it.
CREATE OR REPLACE FUNCTION public.view_as_session_valid(_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT _session_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.member_view_as_sessions v
    JOIN public.prelaunch_access_settings s ON s.singleton
    WHERE v.session_id = _session_id AND v.ended_at IS NULL AND v.expires_at > now()
      AND s.enabled AND s.account_user_id = v.admin_id
      AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = v.admin_id AND r.role = 'admin')
      AND NOT EXISTS (SELECT 1 FROM public.account_restrictions x WHERE x.user_id = v.admin_id
        AND (x.banned_at IS NOT NULL OR x.ip_banned_at IS NOT NULL OR x.muted_until > now()
          OR (x.invalid_before IS NOT NULL AND v.started_at <= x.invalid_before)))
      AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id = v.admin_id AND p.cleared_at IS NULL))
$function$;

-- 5. The site, not the poster, dates each Discord update record.
CREATE OR REPLACE FUNCTION public.stamp_discord_update_posted_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
  NEW.posted_at := now();
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS stamp_discord_update_posted_at ON public.discord_update_posts;
CREATE TRIGGER stamp_discord_update_posted_at BEFORE INSERT ON public.discord_update_posts
FOR EACH ROW EXECUTE FUNCTION public.stamp_discord_update_posted_at();