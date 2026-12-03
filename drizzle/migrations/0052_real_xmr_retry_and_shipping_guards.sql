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
    'Website real XMR','',_name,_addr,'mainnet_xmr','funding',_xmr::text,_xmr_rate_usd_cents,'buyer',_reserve::text,_fee_cap_atomic,_buyer.address,_seller.address)
  ON CONFLICT(request_id) DO NOTHING RETURNING id INTO _id;
  IF _id IS NULL THEN
    SELECT id INTO _existing FROM public.market_orders WHERE request_id=_request_id AND buyer_id=_buyer_id;
    IF _existing IS NULL THEN RAISE EXCEPTION 'This checkout request was already used.' USING ERRCODE='P0001'; END IF;
    RETURN _existing;
  END IF;
  INSERT INTO public.mainnet_xmr_ledger(order_id,operation_id,user_id,kind,delta_atomic) VALUES(_id,_request_id,_buyer_id,'order_debit',(-(_xmr+_reserve))::text);
  PERFORM public.create_mainnet_transfer_intent(_id,'funding',_request_id,'member',_buyer_id,_market_address,NULL);
  INSERT INTO public.market_order_events(order_id,actor_id,kind,to_status,details) VALUES(_id,_buyer_id,'mainnet_order_placed','funding',jsonb_build_object('xmr_atomic',_xmr::text,'fee_reserve_atomic',_reserve::text,'fee_policy','buyer'));
  DELETE FROM public.cart_items c USING public.product_options o,public.products p WHERE c.user_id=_buyer_id AND o.id=c.option_id AND p.id=o.product_id AND p.vendor_id=_vendor_id;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.place_mainnet_xmr_order(uuid,uuid,uuid,text,text,bigint,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.place_mainnet_xmr_order(uuid,uuid,uuid,text,text,bigint,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_mainnet_xmr_shipment(_order_id uuid,_evidence_text text,_evidence_path text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _text text:=btrim(coalesce(_evidence_text,'')); _path text:=nullif(btrim(coalesce(_evidence_path,'')),'') ;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR NOT public.owns_vendor(_order.vendor_id) THEN RAISE EXCEPTION 'Vendor access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'mainnet_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'Only accepted orders can submit shipping evidence.' USING ERRCODE='P0001'; END IF;
  IF EXISTS(SELECT 1 FROM public.market_xmr_transfers WHERE order_id=_order.id AND kind='escrow') THEN RAISE EXCEPTION 'The approved escrow transfer has already started.' USING ERRCODE='P0001'; END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.review_mainnet_xmr_shipment(uuid,boolean,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_mainnet_xmr_shipment(uuid,boolean,text,text) TO authenticated;
