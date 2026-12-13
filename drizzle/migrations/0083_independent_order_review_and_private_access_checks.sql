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
  IF length(_note)>1000 THEN RAISE EXCEPTION 'Review note is too long.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_order_shipments SET review_status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=now(),review_note=_note WHERE order_id=_order.id;
  IF NOT _approve THEN INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'shipping_rejected','accepted','accepted'); RETURN NULL; END IF;
  IF _escrow_address !~ '^4[1-9A-HJ-NP-Za-km-z]{94}$' THEN RAISE EXCEPTION 'Invalid mainnet escrow address.' USING ERRCODE='P0001'; END IF;
  _operation:=public.create_mainnet_transfer_intent(_order.id,'escrow',NULL,'market',NULL,_escrow_address,NULL);
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'shipping_approved','accepted','accepted'); RETURN _operation;
END $function$;

CREATE OR REPLACE FUNCTION public.resolve_test_xmr_dispute(_order_id uuid, _winner text, _resolution text, _admin_id uuid)
 RETURNS TABLE(loser_id uuid, loss_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _order public.market_orders%ROWTYPE; _vendor_user uuid; _loser uuid; _count integer; _resolution_clean text:=btrim(coalesce(_resolution,''));
BEGIN
  IF _admin_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_admin_id AND role='admin') THEN RAISE EXCEPTION 'Admin access required.' USING ERRCODE='P0001'; END IF;
  IF _winner NOT IN ('buyer','vendor') OR length(_resolution_clean)<10 OR length(_resolution_clean)>2000 THEN RAISE EXCEPTION 'Choose a winner and explain the decision in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'test_xmr' OR _order.status<>'disputed' THEN RAISE EXCEPTION 'This order is not awaiting dispute review.' USING ERRCODE='P0001'; END IF;
  SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
  IF _vendor_user IS NULL THEN RAISE EXCEPTION 'The vendor account no longer exists.' USING ERRCODE='P0001'; END IF;
  IF _admin_id=_order.buyer_id OR _admin_id=_vendor_user THEN RAISE EXCEPTION 'You are part of this order, so another admin must decide this dispute.' USING ERRCODE='P0001'; END IF;
  _loser := CASE WHEN _winner='buyer' THEN _vendor_user ELSE _order.buyer_id END;
  UPDATE public.market_orders SET status='completed',completed_at=now(),dispute_resolved_at=now(),dispute_resolved_by=_admin_id,dispute_winner=_winner,close_reason='Dispute awarded to '||_winner WHERE id=_order.id;
  IF _winner='buyer' THEN
    INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES(_order.id,_order.buyer_id,'order_refund',_order.xmr_atomic) ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES(_order.id,_vendor_user,'vendor_credit',_order.xmr_atomic) ON CONFLICT DO NOTHING;
  END IF;
  INSERT INTO public.market_dispute_losses(order_id,loser_id,winner_side,reason,decided_by) VALUES(_order.id,_loser,_winner,_resolution_clean,_admin_id);
  SELECT count(*)::integer INTO _count FROM public.market_dispute_losses WHERE public.market_dispute_losses.loser_id=_loser;
  IF _count>=3 THEN
    INSERT INTO public.account_restrictions(user_id,banned_at,invalid_before,acted_by) VALUES(_loser,now(),now(),_admin_id)
    ON CONFLICT(user_id) DO UPDATE SET banned_at=coalesce(public.account_restrictions.banned_at,now()),invalid_before=now(),acted_by=_admin_id;
  END IF;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES(_order.id,_admin_id,'dispute_resolved','disputed','completed',jsonb_build_object('winner',_winner,'loss_count',_count));
  RETURN QUERY SELECT _loser,_count;
END $function$;

CREATE OR REPLACE FUNCTION public.resolve_mainnet_xmr_dispute(_order_id uuid, _winner text, _resolution text, _admin_id uuid)
 RETURNS TABLE(loser_id uuid, loss_count integer, operation_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _order public.market_orders%ROWTYPE; _vendor_user uuid; _loser uuid; _count integer; _resolution_clean text:=btrim(coalesce(_resolution,'')); _operation uuid;
BEGIN
  IF _admin_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_admin_id AND role='admin') THEN RAISE EXCEPTION 'Admin access required.' USING ERRCODE='P0001'; END IF;
  IF _winner NOT IN ('buyer','vendor') OR length(_resolution_clean)<10 OR length(_resolution_clean)>2000 THEN RAISE EXCEPTION 'Choose a winner and explain the decision in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'mainnet_xmr' OR _order.status<>'disputed' THEN RAISE EXCEPTION 'This order is not awaiting dispute review.' USING ERRCODE='P0001'; END IF;
  SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
  IF _vendor_user IS NULL THEN RAISE EXCEPTION 'The vendor account no longer exists.' USING ERRCODE='P0001'; END IF;
  IF _admin_id=_order.buyer_id OR _admin_id=_vendor_user THEN RAISE EXCEPTION 'You are part of this order, so another admin must decide this dispute.' USING ERRCODE='P0001'; END IF;
  _loser:=CASE WHEN _winner='buyer' THEN _vendor_user ELSE _order.buyer_id END;
  IF _winner='buyer' THEN
    _operation:=public.create_mainnet_transfer_intent(_order.id,'dispute_refund',NULL,'escrow',NULL,_order.buyer_refund_address,_order.buyer_id);
    UPDATE public.market_orders SET status='refunding',pending_close_status='completed' WHERE id=_order.id;
  ELSE
    _operation:=public.create_mainnet_transfer_intent(_order.id,'dispute_payout',NULL,'escrow',NULL,_order.vendor_payout_address,_vendor_user,_order.buyer_refund_address,_order.buyer_id);
    UPDATE public.market_orders SET status='finalizing',pending_close_status='completed' WHERE id=_order.id;
  END IF;
  UPDATE public.market_orders SET dispute_resolved_at=now(),dispute_resolved_by=_admin_id,dispute_winner=_winner,close_reason='Dispute awarded to '||_winner||'; real-XMR settlement is processing' WHERE id=_order.id;
  INSERT INTO public.market_dispute_losses(order_id,loser_id,winner_side,reason,decided_by) VALUES(_order.id,_loser,_winner,_resolution_clean,_admin_id);
  SELECT count(*)::integer INTO _count FROM public.market_dispute_losses WHERE public.market_dispute_losses.loser_id=_loser;
  IF _count>=3 THEN INSERT INTO public.account_restrictions(user_id,banned_at,invalid_before,acted_by) VALUES(_loser,now(),now(),_admin_id)
    ON CONFLICT(user_id) DO UPDATE SET banned_at=coalesce(public.account_restrictions.banned_at,now()),invalid_before=now(),acted_by=_admin_id; END IF;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES(_order.id,_admin_id,'dispute_resolved','disputed',CASE WHEN _winner='buyer' THEN 'refunding' ELSE 'finalizing' END,jsonb_build_object('winner',_winner,'loss_count',_count));
  RETURN QUERY SELECT _loser,_count,_operation;
END $function$;

CREATE OR REPLACE FUNCTION public.member_has_feature_access(_user_id uuid, _feature text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN NOT public.member_session_active() THEN false
    -- A signed-in caller may only check their own access; admins may check anyone's.
    WHEN auth.uid() IS NOT NULL AND _user_id IS DISTINCT FROM auth.uid() AND NOT public.has_role(auth.uid(), 'admin') THEN false
    WHEN public.has_role(_user_id, 'admin') OR public.has_role(_user_id, 'moderator') OR public.has_role(_user_id, 'staff') THEN true
    WHEN EXISTS (SELECT 1 FROM public.member_feature_overrides o WHERE o.user_id = _user_id AND o.feature = _feature)
      THEN (SELECT o.access = 'allow' FROM public.member_feature_overrides o WHERE o.user_id = _user_id AND o.feature = _feature LIMIT 1)
    ELSE public.membership_tier_rank(COALESCE((SELECT t.tier FROM public.member_tiers t WHERE t.user_id = _user_id), 'disciple'::public.membership_tier)) >=
      public.membership_tier_rank(COALESCE((SELECT p.minimum_tier FROM public.member_feature_policies p WHERE p.feature = _feature), 'disciple'::public.membership_tier))
  END;
$function$;

-- Mirrors memberFeatureForPath in src/lib/membership-tiers.ts; change both together.
CREATE OR REPLACE FUNCTION public.can_read_page_text(_route_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT public.member_session_active() AND CASE
    WHEN _route_path = '/admin' OR _route_path LIKE '/admin/%' OR _route_path = '/moderation'
      THEN public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator') OR public.has_role(auth.uid(), 'staff')
    WHEN _route_path = '/chat' THEN public.member_has_feature_access(auth.uid(), 'chat')
    WHEN _route_path IN ('/messages', '/pgp-messages') THEN public.member_has_feature_access(auth.uid(), 'messages')
    WHEN _route_path = '/escrow' THEN public.member_has_feature_access(auth.uid(), 'escrow')
    WHEN _route_path = '/members' OR _route_path LIKE '/members/%' THEN public.member_has_feature_access(auth.uid(), 'members')
    WHEN _route_path LIKE '/orders%' OR _route_path = '/vendor-orders' THEN public.member_has_feature_access(auth.uid(), 'orders')
    WHEN _route_path LIKE '/market%' OR _route_path IN ('/cart', '/vendor', '/vendor-apply', '/vendor-premium') THEN public.member_has_feature_access(auth.uid(), 'market')
    ELSE true
  END;
$function$;
REVOKE ALL ON FUNCTION public.can_read_page_text(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_page_text(text) TO authenticated, service_role;

DROP POLICY "Members read text overrides" ON public.member_text_overrides;
CREATE POLICY "Members read text for pages they can open" ON public.member_text_overrides
  FOR SELECT TO authenticated USING (public.can_read_page_text(route_path));