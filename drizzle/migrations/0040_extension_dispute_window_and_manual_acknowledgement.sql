ALTER TABLE public.market_orders ADD COLUMN manual_acknowledgement_at timestamptz;
COMMENT ON COLUMN public.market_orders.manual_acknowledgement_at IS 'When the buyer acknowledged that a manual-payment order has no escrow or staff dispute support.';

CREATE OR REPLACE FUNCTION public.open_test_xmr_dispute(_order_id uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _reason_clean text:=btrim(coalesce(_reason,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  PERFORM public.process_test_xmr_order_deadlines();
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.buyer_id<>auth.uid() THEN RAISE EXCEPTION 'Buyer access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'escrow' THEN RAISE EXCEPTION 'Only an order currently in escrow can be disputed.' USING ERRCODE='P0001'; END IF;
  IF _order.extension_count NOT BETWEEN 1 AND 2 OR _order.last_extended_at IS NULL OR now() < _order.last_extended_at + interval '48 hours' THEN RAISE EXCEPTION 'A dispute becomes available 48 hours after each extension.' USING ERRCODE='P0001'; END IF;
  IF length(_reason_clean)<10 OR length(_reason_clean)>2000 THEN RAISE EXCEPTION 'Explain the delivery or item problem in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_orders SET status='disputed',disputed_at=now(),dispute_reason=_reason_clean WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'dispute_opened','escrow','disputed');
END $$;
REVOKE ALL ON FUNCTION public.open_test_xmr_dispute(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_test_xmr_dispute(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.place_market_order(_request_id uuid, _vendor_id uuid, _payment_method text, _payment_reference text, _recipient_name text, _shipping_address text, _acknowledge_no_escrow boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _existing uuid;
  _vendor record;
  _items jsonb;
  _items_cents integer;
  _ref text := btrim(coalesce(_payment_reference, ''));
  _name text := btrim(coalesce(_recipient_name, ''));
  _addr text := btrim(coalesce(_shipping_address, ''));
  _id uuid;
BEGIN
  IF _uid IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'P0001'; END IF;
  IF _acknowledge_no_escrow IS NOT TRUE THEN RAISE EXCEPTION 'Acknowledge that this manual-payment order has no escrow or staff dispute support.' USING ERRCODE = 'P0001'; END IF;
  SELECT id INTO _existing FROM market_orders WHERE request_id = _request_id AND buyer_id = _uid;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF;
  SELECT id, user_id, payment_methods, shipping_cents INTO _vendor FROM vendors WHERE id = _vendor_id;
  IF _vendor.id IS NULL THEN RAISE EXCEPTION 'This store is no longer available.' USING ERRCODE = 'P0001'; END IF;
  IF _vendor.user_id = _uid THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE = 'P0001'; END IF;
  IF NOT (_payment_method = ANY(_vendor.payment_methods)) THEN RAISE EXCEPTION 'Choose a payment method this vendor accepts.' USING ERRCODE = 'P0001'; END IF;
  IF _payment_method IN ('BTC','LTC','XMR','ETH') AND length(_ref) < 8 THEN RAISE EXCEPTION 'Enter the transaction ID (TXID) for your crypto payment.' USING ERRCODE = 'P0001'; END IF;
  IF _payment_method = 'Cash App' AND length(_ref) < 4 THEN RAISE EXCEPTION 'Enter the Cash App transaction number.' USING ERRCODE = 'P0001'; END IF;
  IF length(_ref) > 200 THEN RAISE EXCEPTION 'The payment reference is too long.' USING ERRCODE = 'P0001'; END IF;
  IF length(_name) < 1 OR length(_name) > 120 THEN RAISE EXCEPTION 'Enter the name for the shipping label.' USING ERRCODE = 'P0001'; END IF;
  IF length(_addr) < 5 OR length(_addr) > 600 THEN RAISE EXCEPTION 'Enter the full shipping address.' USING ERRCODE = 'P0001'; END IF;
  SELECT jsonb_agg(jsonb_build_object('product', p.name, 'option', o.label, 'quantity', c.quantity, 'price_cents', o.price_cents) ORDER BY c.created_at),
         sum(o.price_cents * c.quantity)
    INTO _items, _items_cents
    FROM cart_items c JOIN product_options o ON o.id = c.option_id JOIN products p ON p.id = o.product_id
   WHERE c.user_id = _uid AND p.vendor_id = _vendor_id;
  IF _items IS NULL THEN RAISE EXCEPTION 'Your cart has no items from this store.' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO market_orders (request_id, buyer_id, vendor_id, buyer_username, items, items_cents, shipping_cents, total_cents, payment_method, payment_reference, recipient_name, shipping_address, manual_acknowledgement_at)
  VALUES (_request_id, _uid, _vendor_id, (SELECT username FROM profiles WHERE id = _uid), _items, _items_cents, _vendor.shipping_cents, _items_cents + _vendor.shipping_cents, _payment_method, _ref, _name, _addr, now())
  RETURNING id INTO _id;
  DELETE FROM cart_items c USING product_options o, products p
   WHERE c.user_id = _uid AND o.id = c.option_id AND p.id = o.product_id AND p.vendor_id = _vendor_id;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.place_market_order(uuid,uuid,text,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.place_market_order(uuid,uuid,text,text,text,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.place_market_order(uuid,uuid,text,text,text,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_market_order(uuid,uuid,text,text,text,text,boolean) TO service_role;