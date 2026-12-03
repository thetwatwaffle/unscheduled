ALTER TABLE public.market_orders
  ADD COLUMN network_fee_reserve_atomic text,
  ADD COLUMN network_fee_cap_atomic text,
  ADD COLUMN pending_close_status text;

ALTER TABLE public.market_xmr_transfers
  ADD COLUMN max_fee_atomic text,
  ADD COLUMN destination_user_id uuid,
  ADD COLUMN reserve_return_address text,
  ADD COLUMN reserve_return_amount_atomic text,
  ADD COLUMN reserve_return_user_id uuid,
  ADD COLUMN reserve_recipient_amount_atomic text,
  ADD COLUMN confirmations integer NOT NULL DEFAULT 0,
  ADD COLUMN unlocked boolean NOT NULL DEFAULT false;

ALTER TABLE public.market_orders
  ADD CONSTRAINT market_orders_pending_close_check CHECK (pending_close_status IS NULL OR pending_close_status IN ('cancelled','rejected','completed')),
  ADD CONSTRAINT market_orders_mainnet_fee_check CHECK (
    workflow <> 'mainnet_xmr' OR (
      network_fee_policy = 'buyer' AND network_fee_reserve_atomic ~ '^[0-9]{1,30}$'
      AND network_fee_cap_atomic ~ '^[0-9]{1,30}$' AND network_fee_cap_atomic::numeric > 0
      AND network_fee_reserve_atomic::numeric = network_fee_cap_atomic::numeric * 3
      AND buyer_refund_address IS NOT NULL AND vendor_payout_address IS NOT NULL
    )
  ) NOT VALID;

ALTER TABLE public.market_xmr_transfers
  ADD CONSTRAINT market_xmr_transfers_max_fee_check CHECK (max_fee_atomic IS NULL OR (max_fee_atomic ~ '^[0-9]{1,30}$' AND max_fee_atomic::numeric > 0)),
  ADD CONSTRAINT market_xmr_transfers_reserve_return_check CHECK (
    (reserve_return_address IS NULL AND reserve_return_amount_atomic IS NULL AND reserve_return_user_id IS NULL AND reserve_recipient_amount_atomic IS NULL)
    OR (reserve_return_address IS NOT NULL AND reserve_return_amount_atomic ~ '^[0-9]{1,30}$' AND reserve_return_amount_atomic::numeric > 0 AND reserve_return_user_id IS NOT NULL)
  );

CREATE INDEX market_orders_mainnet_deadlines_idx ON public.market_orders (status,accept_deadline,finalize_at) WHERE workflow='mainnet_xmr';
CREATE INDEX market_xmr_transfers_state_idx ON public.market_xmr_transfers (state,updated_at);

CREATE OR REPLACE FUNCTION public.mainnet_remaining_fee_reserve(_order_id uuid) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT o.network_fee_reserve_atomic::numeric - coalesce((
    SELECT sum(t.fee_atomic::numeric) FROM public.market_xmr_transfers t
    WHERE t.order_id=o.id AND t.kind IN ('funding','escrow') AND t.fee_atomic IS NOT NULL
  ),0) FROM public.market_orders o WHERE o.id=_order_id;
$$;
REVOKE ALL ON FUNCTION public.mainnet_remaining_fee_reserve(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.mainnet_remaining_fee_reserve(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_mainnet_transfer_intent(
  _order_id uuid,_kind text,_operation_id uuid,_source_wallet text,_source_user_id uuid,
  _destination_address text,_destination_user_id uuid,_reserve_return_address text DEFAULT NULL,_reserve_return_user_id uuid DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _remaining numeric; _amount numeric; _reserve numeric; _existing public.market_xmr_transfers%ROWTYPE;
BEGIN
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'mainnet_xmr' THEN RAISE EXCEPTION 'Real-XMR order not found.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _existing FROM public.market_xmr_transfers WHERE order_id=_order_id AND kind=_kind;
  IF _existing.operation_id IS NOT NULL THEN RETURN _existing.operation_id; END IF;
  _remaining := public.mainnet_remaining_fee_reserve(_order_id);
  IF _remaining < 0 OR _remaining > _order.network_fee_cap_atomic::numeric * 3 THEN RAISE EXCEPTION 'Invalid network-fee reserve.' USING ERRCODE='P0001'; END IF;
  IF _kind IN ('payout','dispute_payout') THEN
    IF _reserve_return_address IS NULL OR _reserve_return_user_id IS NULL OR _remaining <= _order.network_fee_cap_atomic::numeric THEN RAISE EXCEPTION 'The buyer fee reserve is too low for a full vendor payout.' USING ERRCODE='P0001'; END IF;
    _amount := _order.xmr_atomic::numeric; _reserve := _remaining;
  ELSE
    IF _kind NOT IN ('funding','escrow','refund','dispute_refund') OR _order.xmr_atomic::numeric + _remaining <= _order.network_fee_cap_atomic::numeric THEN RAISE EXCEPTION 'Invalid real-XMR transfer amount.' USING ERRCODE='P0001'; END IF;
    _amount := _order.xmr_atomic::numeric + _remaining; _reserve := NULL;
  END IF;
  INSERT INTO public.market_xmr_transfers(
    operation_id,order_id,kind,source_wallet,source_user_id,destination_address,destination_user_id,amount_atomic,
    fee_policy,subtract_fee_from_output,max_fee_atomic,reserve_return_address,reserve_return_amount_atomic,reserve_return_user_id
  ) VALUES (
    coalesce(_operation_id,gen_random_uuid()),_order_id,_kind,_source_wallet,_source_user_id,_destination_address,_destination_user_id,_amount::text,
    'buyer',true,_order.network_fee_cap_atomic,_reserve_return_address,(_reserve)::text,_reserve_return_user_id
  ) RETURNING operation_id INTO _operation_id;
  RETURN _operation_id;
END $$;
REVOKE ALL ON FUNCTION public.create_mainnet_transfer_intent(uuid,text,uuid,text,uuid,text,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_mainnet_transfer_intent(uuid,text,uuid,text,uuid,text,uuid,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.quote_mainnet_xmr_order(_vendor_id uuid,_xmr_rate_usd_cents bigint,_fee_cap_atomic text)
RETURNS TABLE(total_cents integer,xmr_atomic text,fee_reserve_atomic text,total_debit_atomic text,available_atomic text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _uid uuid:=auth.uid(); _items integer; _shipping integer; _total integer; _xmr numeric; _available numeric;
BEGIN
  IF _uid IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  IF NOT public.member_has_feature_access(_uid,'market') OR NOT public.member_has_feature_access(_uid,'orders') OR NOT public.member_has_feature_access(_uid,'escrow') THEN RAISE EXCEPTION 'Your membership does not include real-XMR checkout.' USING ERRCODE='P0001'; END IF;
  IF _xmr_rate_usd_cents<100 OR _xmr_rate_usd_cents>100000000 OR _fee_cap_atomic !~ '^[0-9]{1,30}$' OR _fee_cap_atomic::numeric<=0 THEN RAISE EXCEPTION 'The real-XMR quote is unavailable.' USING ERRCODE='P0001'; END IF;
  SELECT sum(o.price_cents*c.quantity),v.shipping_cents INTO _items,_shipping FROM public.vendors v
    LEFT JOIN public.products p ON p.vendor_id=v.id LEFT JOIN public.product_options o ON o.product_id=p.id
    LEFT JOIN public.cart_items c ON c.option_id=o.id AND c.user_id=_uid WHERE v.id=_vendor_id GROUP BY v.shipping_cents;
  IF _items IS NULL OR _shipping IS NULL THEN RAISE EXCEPTION 'Your cart has no items from this store.' USING ERRCODE='P0001'; END IF;
  _total:=_items+_shipping; _xmr:=ceil(_total*1000000000000::numeric/_xmr_rate_usd_cents);
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_mainnet_deposits d WHERE d.user_id=_uid AND d.status='confirmed'),0)
    +coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.mainnet_xmr_ledger l WHERE l.user_id=_uid),0) INTO _available;
  RETURN QUERY SELECT _total,_xmr::text,(_fee_cap_atomic::numeric*3)::text,(_xmr+_fee_cap_atomic::numeric*3)::text,_available::text;
END $$;
REVOKE ALL ON FUNCTION public.quote_mainnet_xmr_order(uuid,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.quote_mainnet_xmr_order(uuid,bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.place_mainnet_xmr_order(
  _request_id uuid,_buyer_id uuid,_vendor_id uuid,_recipient_name text,_shipping_address text,_xmr_rate_usd_cents bigint,
  _fee_cap_atomic text,_market_address text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _existing uuid; _vendor record; _items jsonb; _items_cents integer; _name text:=btrim(coalesce(_recipient_name,'')); _addr text:=btrim(coalesce(_shipping_address,''));
  _id uuid; _xmr numeric; _reserve numeric; _available numeric; _buyer record; _seller record;
BEGIN
  SELECT id INTO _existing FROM public.market_orders WHERE request_id=_request_id AND buyer_id=_buyer_id;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF;
  IF _buyer_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_buyer_id) THEN RAISE EXCEPTION 'Buyer account not found.' USING ERRCODE='P0001'; END IF;
  SELECT id,user_id,shipping_cents INTO _vendor FROM public.vendors WHERE id=_vendor_id;
  IF _vendor.id IS NULL THEN RAISE EXCEPTION 'This store is no longer available.' USING ERRCODE='P0001'; END IF;
  IF _vendor.user_id=_buyer_id THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE='P0001'; END IF;
  IF _xmr_rate_usd_cents<100 OR _xmr_rate_usd_cents>100000000 OR _fee_cap_atomic !~ '^[0-9]{1,30}$' OR _fee_cap_atomic::numeric<=0 THEN RAISE EXCEPTION 'The real-XMR quote is unavailable.' USING ERRCODE='P0001'; END IF;
  IF _market_address !~ '^4[1-9A-HJ-NP-Za-km-z]{94}$' THEN RAISE EXCEPTION 'Invalid mainnet market address.' USING ERRCODE='P0001'; END IF;
  IF length(_name)<1 OR length(_name)>120 OR length(_addr)<5 OR length(_addr)>600 THEN RAISE EXCEPTION 'Enter valid shipping information.' USING ERRCODE='P0001'; END IF;
  SELECT address,wallet_address INTO _buyer FROM public.monero_mainnet_accounts WHERE user_id=_buyer_id;
  SELECT address,wallet_address INTO _seller FROM public.monero_mainnet_accounts WHERE user_id=_vendor.user_id;
  IF _buyer.address IS NULL OR _seller.address IS NULL THEN RAISE EXCEPTION 'Both members need dedicated mainnet addresses.' USING ERRCODE='P0001'; END IF;
  SELECT jsonb_agg(jsonb_build_object('product',p.name,'option',o.label,'quantity',c.quantity,'price_cents',o.price_cents) ORDER BY c.created_at),sum(o.price_cents*c.quantity)
    INTO _items,_items_cents FROM public.cart_items c JOIN public.product_options o ON o.id=c.option_id JOIN public.products p ON p.id=o.product_id
    WHERE c.user_id=_buyer_id AND p.vendor_id=_vendor_id;
  IF _items IS NULL THEN RAISE EXCEPTION 'Your cart has no items from this store.' USING ERRCODE='P0001'; END IF;
  _xmr:=ceil((_items_cents+_vendor.shipping_cents)*1000000000000::numeric/_xmr_rate_usd_cents); _reserve:=_fee_cap_atomic::numeric*3;
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_mainnet_deposits d WHERE d.user_id=_buyer_id AND d.status='confirmed'),0)
    +coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.mainnet_xmr_ledger l WHERE l.user_id=_buyer_id),0) INTO _available;
  IF _available<_xmr+_reserve THEN RAISE EXCEPTION 'Not enough confirmed real XMR for this order and its network-fee reserve.' USING ERRCODE='P0001'; END IF;
  INSERT INTO public.market_orders(request_id,buyer_id,vendor_id,buyer_username,items,items_cents,shipping_cents,total_cents,payment_method,payment_reference,recipient_name,shipping_address,
    workflow,status,xmr_atomic,xmr_rate_usd_cents,network_fee_policy,network_fee_reserve_atomic,network_fee_cap_atomic,buyer_refund_address,vendor_payout_address)
  VALUES(_request_id,_buyer_id,_vendor_id,(SELECT username FROM public.profiles WHERE id=_buyer_id),_items,_items_cents,_vendor.shipping_cents,_items_cents+_vendor.shipping_cents,
    'Website real XMR','',_name,_addr,'mainnet_xmr','funding',_xmr::text,_xmr_rate_usd_cents,'buyer',_reserve::text,_fee_cap_atomic,_buyer.address,_seller.address) RETURNING id INTO _id;
  INSERT INTO public.mainnet_xmr_ledger(order_id,operation_id,user_id,kind,delta_atomic) VALUES(_id,_request_id,_buyer_id,'order_debit',(-(_xmr+_reserve))::text);
  PERFORM public.create_mainnet_transfer_intent(_id,'funding',_request_id,'member',_buyer_id,_market_address,NULL);
  INSERT INTO public.market_order_events(order_id,actor_id,kind,to_status,details) VALUES(_id,_buyer_id,'mainnet_order_placed','funding',jsonb_build_object('xmr_atomic',_xmr::text,'fee_reserve_atomic',_reserve::text,'fee_policy','buyer'));
  DELETE FROM public.cart_items c USING public.product_options o,public.products p WHERE c.user_id=_buyer_id AND o.id=c.option_id AND p.id=o.product_id AND p.vendor_id=_vendor_id;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.place_mainnet_xmr_order(uuid,uuid,uuid,text,text,bigint,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.place_mainnet_xmr_order(uuid,uuid,uuid,text,text,bigint,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.respond_mainnet_xmr_order(_order_id uuid,_accept boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _operation uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR NOT public.owns_vendor(_order.vendor_id) THEN RAISE EXCEPTION 'Vendor access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'mainnet_xmr' OR _order.status<>'pending' THEN RAISE EXCEPTION 'This order is no longer pending.' USING ERRCODE='P0001'; END IF;
  IF _accept THEN
    UPDATE public.market_orders SET status='accepted',accepted_at=now(),shipping_deadline=now()+interval '72 hours' WHERE id=_order.id;
    INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'vendor_accepted','pending','accepted'); RETURN NULL;
  END IF;
  _operation:=public.create_mainnet_transfer_intent(_order.id,'refund',NULL,'market',NULL,_order.buyer_refund_address,_order.buyer_id);
  UPDATE public.market_orders SET status='refunding',pending_close_status='rejected',close_reason='Rejected by vendor; real-XMR refund is processing' WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'vendor_rejected','pending','refunding'); RETURN _operation;
END $$;
REVOKE ALL ON FUNCTION public.respond_mainnet_xmr_order(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.respond_mainnet_xmr_order(uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_mainnet_xmr_shipment(_order_id uuid,_evidence_text text,_evidence_path text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _text text:=btrim(coalesce(_evidence_text,'')); _path text:=nullif(btrim(coalesce(_evidence_path,'')),'') ;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR NOT public.owns_vendor(_order.vendor_id) THEN RAISE EXCEPTION 'Vendor access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'mainnet_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'Only accepted orders can submit shipping evidence.' USING ERRCODE='P0001'; END IF;
  IF length(_text)<3 OR length(_text)>2000 THEN RAISE EXCEPTION 'Add shipment details between 3 and 2000 characters.' USING ERRCODE='P0001'; END IF;
  IF _path IS NOT NULL AND (split_part(_path,'/',1)<>auth.uid()::text OR split_part(_path,'/',2)<>_order_id::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='order-shipping' AND name=_path)) THEN RAISE EXCEPTION 'Upload the shipping evidence before submitting.' USING ERRCODE='P0001'; END IF;
  INSERT INTO public.market_order_shipments(order_id,evidence_text,evidence_path,submitted_by,submitted_at,late_submission,review_status,reviewed_by,reviewed_at,review_note)
  VALUES(_order.id,_text,_path,auth.uid(),now(),now()>_order.shipping_deadline,'pending',NULL,NULL,'')
  ON CONFLICT(order_id) DO UPDATE SET evidence_text=EXCLUDED.evidence_text,evidence_path=EXCLUDED.evidence_path,submitted_by=EXCLUDED.submitted_by,submitted_at=EXCLUDED.submitted_at,late_submission=EXCLUDED.late_submission,review_status='pending',reviewed_by=NULL,reviewed_at=NULL,review_note='';
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES(_order.id,auth.uid(),'shipping_submitted','accepted','accepted',jsonb_build_object('late',now()>_order.shipping_deadline));
END $$;
REVOKE ALL ON FUNCTION public.submit_mainnet_xmr_shipment(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_mainnet_xmr_shipment(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_mainnet_xmr_shipment(_order_id uuid,_approve boolean,_review_note text,_escrow_address text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _note text:=btrim(coalesce(_review_note,'')); _operation uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator')) THEN RAISE EXCEPTION 'Admin or moderator access required.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'mainnet_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'This order is not awaiting shipping review.' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.market_order_shipments WHERE order_id=_order.id) THEN RAISE EXCEPTION 'No shipping evidence has been submitted.' USING ERRCODE='P0001'; END IF;
  IF length(_note)>1000 THEN RAISE EXCEPTION 'Review note is too long.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_order_shipments SET review_status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=now(),review_note=_note WHERE order_id=_order.id;
  IF NOT _approve THEN INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'shipping_rejected','accepted','accepted'); RETURN NULL; END IF;
  IF _escrow_address !~ '^4[1-9A-HJ-NP-Za-km-z]{94}$' THEN RAISE EXCEPTION 'Invalid mainnet escrow address.' USING ERRCODE='P0001'; END IF;
  _operation:=public.create_mainnet_transfer_intent(_order.id,'escrow',NULL,'market',NULL,_escrow_address,NULL);
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'shipping_approved','accepted','accepted'); RETURN _operation;
END $$;
REVOKE ALL ON FUNCTION public.review_mainnet_xmr_shipment(uuid,boolean,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_mainnet_xmr_shipment(uuid,boolean,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.extend_mainnet_xmr_order(_order_id uuid) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _ready timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.buyer_id<>auth.uid() THEN RAISE EXCEPTION 'Buyer access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'mainnet_xmr' OR _order.status<>'escrow' THEN RAISE EXCEPTION 'This order is not in confirmed escrow.' USING ERRCODE='P0001'; END IF;
  IF _order.extension_count>=2 THEN RAISE EXCEPTION 'Both order extensions have already been used.' USING ERRCODE='P0001'; END IF;
  _ready:=coalesce(_order.last_extended_at,_order.escrow_at)+interval '72 hours';
  IF now()<_ready OR now()>=_order.finalize_at THEN RAISE EXCEPTION 'The next extension is not available.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_orders SET extension_count=extension_count+1,last_extended_at=now(),finalize_at=finalize_at+interval '10 days' WHERE id=_order.id RETURNING finalize_at INTO _ready;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES(_order.id,auth.uid(),'finalization_extended','escrow','escrow',jsonb_build_object('extension',_order.extension_count+1,'finalize_at',_ready)); RETURN _ready;
END $$;
REVOKE ALL ON FUNCTION public.extend_mainnet_xmr_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.extend_mainnet_xmr_order(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.open_mainnet_xmr_dispute(_order_id uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _reason_clean text:=btrim(coalesce(_reason,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.buyer_id<>auth.uid() THEN RAISE EXCEPTION 'Buyer access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'mainnet_xmr' OR _order.status<>'escrow' THEN RAISE EXCEPTION 'Only confirmed escrow can be disputed.' USING ERRCODE='P0001'; END IF;
  IF _order.extension_count NOT BETWEEN 1 AND 2 OR _order.last_extended_at IS NULL OR now()<_order.last_extended_at+interval '48 hours' OR now()>=_order.finalize_at THEN RAISE EXCEPTION 'A dispute becomes available 48 hours after each extension and before finalization.' USING ERRCODE='P0001'; END IF;
  IF length(_reason_clean)<10 OR length(_reason_clean)>2000 THEN RAISE EXCEPTION 'Explain the delivery or item problem in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_orders SET status='disputed',disputed_at=now(),dispute_reason=_reason_clean WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,auth.uid(),'dispute_opened','escrow','disputed');
END $$;
REVOKE ALL ON FUNCTION public.open_mainnet_xmr_dispute(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_mainnet_xmr_dispute(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.finalize_mainnet_xmr_order(_order_id uuid,_actor_id uuid,_automatic boolean) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _operation uuid;
BEGIN
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'mainnet_xmr' OR _order.status<>'escrow' THEN RAISE EXCEPTION 'Only confirmed escrow can be finalized.' USING ERRCODE='P0001'; END IF;
  IF (_automatic AND (now()<_order.finalize_at)) OR (NOT _automatic AND (_actor_id IS NULL OR _order.buyer_id<>_actor_id)) THEN RAISE EXCEPTION 'Buyer access or a due automatic deadline is required.' USING ERRCODE='P0001'; END IF;
  _operation:=public.create_mainnet_transfer_intent(_order.id,'payout',NULL,'escrow',NULL,_order.vendor_payout_address,(SELECT user_id FROM public.vendors WHERE id=_order.vendor_id),_order.buyer_refund_address,_order.buyer_id);
  UPDATE public.market_orders SET status='finalizing',pending_close_status='completed',close_reason=CASE WHEN _automatic THEN 'Automatic vendor payout is processing' ELSE 'Buyer-approved vendor payout is processing' END WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES(_order.id,CASE WHEN _automatic THEN NULL ELSE _actor_id END,CASE WHEN _automatic THEN 'auto_finalization_started' ELSE 'buyer_finalization_started' END,'escrow','finalizing'); RETURN _operation;
END $$;
REVOKE ALL ON FUNCTION public.finalize_mainnet_xmr_order(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_mainnet_xmr_order(uuid,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_mainnet_xmr_order(_order_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _operation uuid;
BEGIN
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'mainnet_xmr' OR _order.status<>'pending' OR _order.accept_deadline>now() THEN RAISE EXCEPTION 'This order is not due for cancellation.' USING ERRCODE='P0001'; END IF;
  _operation:=public.create_mainnet_transfer_intent(_order.id,'refund',NULL,'market',NULL,_order.buyer_refund_address,_order.buyer_id);
  UPDATE public.market_orders SET status='refunding',pending_close_status='cancelled',close_reason='Vendor acceptance expired; real-XMR refund is processing' WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,kind,from_status,to_status) VALUES(_order.id,'acceptance_expired','pending','refunding'); RETURN _operation;
END $$;
REVOKE ALL ON FUNCTION public.cancel_mainnet_xmr_order(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_mainnet_xmr_order(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.resolve_mainnet_xmr_dispute(_order_id uuid,_winner text,_resolution text,_admin_id uuid)
RETURNS TABLE(loser_id uuid,loss_count integer,operation_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _vendor_user uuid; _loser uuid; _count integer; _resolution_clean text:=btrim(coalesce(_resolution,'')); _operation uuid;
BEGIN
  IF _admin_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_admin_id AND role='admin') THEN RAISE EXCEPTION 'Admin access required.' USING ERRCODE='P0001'; END IF;
  IF _winner NOT IN ('buyer','vendor') OR length(_resolution_clean)<10 OR length(_resolution_clean)>2000 THEN RAISE EXCEPTION 'Choose a winner and explain the decision in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'mainnet_xmr' OR _order.status<>'disputed' THEN RAISE EXCEPTION 'This order is not awaiting dispute review.' USING ERRCODE='P0001'; END IF;
  SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
  IF _vendor_user IS NULL THEN RAISE EXCEPTION 'The vendor account no longer exists.' USING ERRCODE='P0001'; END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.resolve_mainnet_xmr_dispute(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_mainnet_xmr_dispute(uuid,text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.record_mainnet_transfer(_operation_id uuid,_txid text,_fee_atomic text,_relayed boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _transfer public.market_xmr_transfers%ROWTYPE; _recipient numeric; _reserve_recipient numeric;
BEGIN
  SELECT * INTO _transfer FROM public.market_xmr_transfers WHERE operation_id=_operation_id FOR UPDATE;
  IF _transfer.operation_id IS NULL OR _transfer.state='confirmed' THEN RAISE EXCEPTION 'Transfer cannot be updated.' USING ERRCODE='P0001'; END IF;
  IF _txid !~ '^[a-f0-9]{64}$' OR _fee_atomic !~ '^[0-9]{1,30}$' OR _fee_atomic::numeric<=0 OR _fee_atomic::numeric>_transfer.max_fee_atomic::numeric THEN RAISE EXCEPTION 'Invalid prepared transfer evidence.' USING ERRCODE='P0001'; END IF;
  IF _transfer.txid IS NOT NULL AND (_transfer.txid<>_txid OR _transfer.fee_atomic<>_fee_atomic) THEN RAISE EXCEPTION 'A different transaction cannot replace the prepared transfer.' USING ERRCODE='P0001'; END IF;
  IF _transfer.kind IN ('payout','dispute_payout') THEN
    _recipient:=_transfer.amount_atomic::numeric; _reserve_recipient:=_transfer.reserve_return_amount_atomic::numeric-_fee_atomic::numeric;
    IF _reserve_recipient<=0 THEN RAISE EXCEPTION 'The reserve return cannot cover its network fee.' USING ERRCODE='P0001'; END IF;
  ELSE
    _recipient:=_transfer.amount_atomic::numeric-_fee_atomic::numeric; _reserve_recipient:=NULL;
    IF _recipient<=0 THEN RAISE EXCEPTION 'The transfer cannot cover its network fee.' USING ERRCODE='P0001'; END IF;
  END IF;
  UPDATE public.market_xmr_transfers SET txid=_txid,fee_atomic=_fee_atomic,recipient_amount_atomic=_recipient::text,reserve_recipient_amount_atomic=_reserve_recipient::text,
    state=CASE WHEN _relayed THEN 'relayed' ELSE 'prepared' END,relayed_at=CASE WHEN _relayed THEN coalesce(relayed_at,now()) ELSE relayed_at END,updated_at=now() WHERE operation_id=_operation_id;
  IF _relayed AND _transfer.state IN ('preparing','prepared') THEN INSERT INTO public.market_order_events(order_id,kind,from_status,to_status,details)
    SELECT order_id,'mainnet_transfer_relayed',status,status,jsonb_build_object('operation_id',_operation_id,'txid',_txid,'fee_atomic',_fee_atomic) FROM public.market_orders WHERE id=_transfer.order_id; END IF;
END $$;
REVOKE ALL ON FUNCTION public.record_mainnet_transfer(uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_mainnet_transfer(uuid,text,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.confirm_mainnet_transfer(_operation_id uuid,_confirmations integer,_unlocked boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _transfer public.market_xmr_transfers%ROWTYPE; _order public.market_orders%ROWTYPE; _next text;
BEGIN
  IF _confirmations<10 OR _unlocked IS NOT TRUE THEN RAISE EXCEPTION 'Ten confirmations and unlocked funds are required.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _transfer FROM public.market_xmr_transfers WHERE operation_id=_operation_id FOR UPDATE;
  IF _transfer.operation_id IS NULL OR _transfer.state NOT IN ('relayed','confirmed') THEN RAISE EXCEPTION 'Only a relayed transfer can confirm.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_transfer.order_id FOR UPDATE;
  IF _transfer.state='confirmed' THEN RETURN; END IF;
  _next:=CASE _transfer.kind WHEN 'funding' THEN 'pending' WHEN 'escrow' THEN 'escrow' WHEN 'refund' THEN _order.pending_close_status ELSE 'completed' END;
  IF (_transfer.kind='funding' AND _order.status<>'funding') OR (_transfer.kind='escrow' AND _order.status<>'accepted')
    OR (_transfer.kind IN ('refund','dispute_refund') AND _order.status<>'refunding') OR (_transfer.kind IN ('payout','dispute_payout') AND _order.status<>'finalizing') THEN RAISE EXCEPTION 'The order state does not match this transfer.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_xmr_transfers SET state='confirmed',confirmations=_confirmations,unlocked=true,updated_at=now() WHERE operation_id=_operation_id;
  UPDATE public.market_orders SET status=_next,
    accept_deadline=CASE WHEN _transfer.kind='funding' THEN now()+interval '48 hours' ELSE accept_deadline END,
    escrow_at=CASE WHEN _transfer.kind='escrow' THEN now() ELSE escrow_at END,finalize_at=CASE WHEN _transfer.kind='escrow' THEN now()+interval '5 days' ELSE finalize_at END,
    completed_at=CASE WHEN _next='completed' THEN now() ELSE completed_at END,closed_at=CASE WHEN _next IN ('cancelled','rejected') THEN now() ELSE closed_at END,
    close_reason=CASE WHEN _next='cancelled' THEN 'Vendor acceptance expired after 48 hours; buyer refunded on-chain' WHEN _next='rejected' THEN 'Rejected by vendor; buyer refunded on-chain' WHEN _next='completed' THEN coalesce(_order.close_reason,'Real-XMR settlement confirmed') ELSE close_reason END,
    pending_close_status=CASE WHEN _next IN ('pending','escrow') THEN pending_close_status ELSE NULL END WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,kind,from_status,to_status,details) VALUES(_order.id,'mainnet_transfer_confirmed',_order.status,_next,jsonb_build_object('operation_id',_operation_id,'txid',_transfer.txid,'confirmations',_confirmations));
END $$;
REVOKE ALL ON FUNCTION public.confirm_mainnet_transfer(uuid,integer,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_mainnet_transfer(uuid,integer,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.get_mainnet_xmr_balance() RETURNS TABLE(available_atomic text,market_hold_atomic text,escrow_hold_atomic text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _available numeric; _market numeric; _escrow numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  IF NOT public.member_has_feature_access(auth.uid(),'escrow') THEN RAISE EXCEPTION 'Your membership does not include XMR escrow.' USING ERRCODE='P0001'; END IF;
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_mainnet_deposits d WHERE d.user_id=auth.uid() AND d.status='confirmed'),0)
    +coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.mainnet_xmr_ledger l WHERE l.user_id=auth.uid()),0) INTO _available;
  SELECT coalesce(sum(o.xmr_atomic::numeric+o.network_fee_reserve_atomic::numeric-coalesce((SELECT sum(t.fee_atomic::numeric) FROM public.market_xmr_transfers t WHERE t.order_id=o.id AND t.kind IN ('funding','escrow') AND t.fee_atomic IS NOT NULL),0)),0)
    INTO _market FROM public.market_orders o WHERE o.buyer_id=auth.uid() AND o.workflow='mainnet_xmr' AND o.status IN ('funding','pending','accepted','refunding');
  SELECT coalesce(sum(o.xmr_atomic::numeric+o.network_fee_reserve_atomic::numeric-coalesce((SELECT sum(t.fee_atomic::numeric) FROM public.market_xmr_transfers t WHERE t.order_id=o.id AND t.kind IN ('funding','escrow') AND t.fee_atomic IS NOT NULL),0)),0)
    INTO _escrow FROM public.market_orders o WHERE o.buyer_id=auth.uid() AND o.workflow='mainnet_xmr' AND o.status IN ('escrow','disputed','finalizing');
  RETURN QUERY SELECT _available::text,_market::text,_escrow::text;
END $$;
REVOKE ALL ON FUNCTION public.get_mainnet_xmr_balance() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_mainnet_xmr_balance() TO authenticated;

COMMENT ON COLUMN public.market_orders.network_fee_reserve_atomic IS 'Buyer-funded reserve for all real-XMR network fees; unused balance returns to the buyer at final settlement.';
COMMENT ON COLUMN public.market_xmr_transfers.reserve_recipient_amount_atomic IS 'Unused buyer reserve returned on-chain after this transfer fee.';
