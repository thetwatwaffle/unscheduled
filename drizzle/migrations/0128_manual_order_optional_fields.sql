-- Manual payment orders: only the payment method and shipping address are required (owner, 22 Dec 2026).
CREATE OR REPLACE FUNCTION public.place_market_order(_request_id uuid, _vendor_id uuid, _payment_method text, _payment_reference text, _recipient_name text, _shipping_address text, _acknowledge_no_escrow boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
 PERFORM pg_advisory_xact_lock(hashtextextended('cart:'||_uid::text,0));
  IF _uid IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE = 'P0001'; END IF;
  IF _acknowledge_no_escrow IS NOT TRUE THEN RAISE EXCEPTION 'Acknowledge that this manual-payment order has no escrow or staff dispute support.' USING ERRCODE = 'P0001'; END IF;
  SELECT id INTO _existing FROM market_orders WHERE request_id = _request_id AND buyer_id = _uid;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF; IF nullif(current_setting('trs.checkout_total',true),'') IS NOT NULL THEN PERFORM public.assert_market_cart_total(_uid,_vendor_id,nullif(current_setting('trs.checkout_total',true),'')::integer); END IF;
  SELECT id, user_id, payment_methods, shipping_cents INTO _vendor FROM vendors WHERE id = _vendor_id;
  IF _vendor.id IS NULL THEN RAISE EXCEPTION 'This store is no longer available.' USING ERRCODE = 'P0001'; END IF;
  IF _vendor.user_id = _uid THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE = 'P0001'; END IF;
  IF NOT (_payment_method = ANY(_vendor.payment_methods)) THEN RAISE EXCEPTION 'Choose a payment method this vendor accepts.' USING ERRCODE = 'P0001'; END IF;
  IF length(_ref) > 200 THEN RAISE EXCEPTION 'The payment reference is too long.' USING ERRCODE = 'P0001'; END IF;
  IF length(_name) > 120 THEN RAISE EXCEPTION 'The name for the shipping label is too long.' USING ERRCODE = 'P0001'; END IF;
  IF length(_addr) < 5 OR length(_addr) > 600 THEN RAISE EXCEPTION 'Enter the full shipping address.' USING ERRCODE = 'P0001'; END IF;
  SELECT jsonb_agg(jsonb_build_object('product', p.name, 'option', o.label, 'quantity', c.quantity, 'price_cents', public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())) ORDER BY c.created_at),
         sum(public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now()) * c.quantity)
    INTO _items, _items_cents
    FROM cart_items c JOIN product_options o ON o.id = c.option_id JOIN products p ON p.id = o.product_id
   WHERE c.user_id = _uid AND p.vendor_id = _vendor_id;
  IF _items IS NULL THEN RAISE EXCEPTION 'Your cart has no items from this store.' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO market_orders (request_id, buyer_id, vendor_id, buyer_username, items, items_cents, shipping_cents, total_cents, payment_method, payment_reference, recipient_name, shipping_address, manual_acknowledgement_at)
  VALUES (_request_id, _uid, _vendor_id, (SELECT username FROM profiles WHERE id = _uid), _items, _items_cents, _vendor.shipping_cents, _items_cents + _vendor.shipping_cents, _payment_method, _ref, nullif(_name,''), _addr, now())
  RETURNING id INTO _id;
  DELETE FROM cart_items c USING product_options o, products p
   WHERE c.user_id = _uid AND o.id = c.option_id AND p.id = o.product_id AND p.vendor_id = _vendor_id;
  RETURN _id;
END $function$;
