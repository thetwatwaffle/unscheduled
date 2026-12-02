ALTER TABLE public.vendors ADD COLUMN shipping_cents integer NOT NULL DEFAULT 0 CHECK (shipping_cents BETWEEN 0 AND 100000);
UPDATE public.vendors v SET shipping_cents = LEAST(100000, COALESCE((SELECT max(p.shipping_cents) FROM public.products p WHERE p.vendor_id = v.id), 0));
COMMENT ON COLUMN public.products.shipping_cents IS 'DEPRECATED: shipping is charged once per vendor order via vendors.shipping_cents';

CREATE TABLE public.market_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  buyer_id uuid NOT NULL,
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  buyer_username text NOT NULL,
  items jsonb NOT NULL,
  items_cents integer NOT NULL,
  shipping_cents integer NOT NULL,
  total_cents integer NOT NULL,
  payment_method text NOT NULL,
  payment_reference text NOT NULL DEFAULT '',
  recipient_name text,
  shipping_address text,
  personal_info_erased_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_orders_buyer_idx ON public.market_orders (buyer_id, created_at DESC);
CREATE INDEX market_orders_vendor_idx ON public.market_orders (vendor_id, created_at DESC);
CREATE INDEX market_orders_erase_idx ON public.market_orders (created_at) WHERE personal_info_erased_at IS NULL;
GRANT SELECT ON public.market_orders TO authenticated;
GRANT ALL ON public.market_orders TO service_role;
ALTER TABLE public.market_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Buyers read own orders" ON public.market_orders FOR SELECT TO authenticated USING (buyer_id = auth.uid());
CREATE POLICY "Vendors read their orders" ON public.market_orders FOR SELECT TO authenticated USING (public.owns_vendor(vendor_id));
CREATE POLICY "Active sessions only" ON public.market_orders AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE OR REPLACE FUNCTION public.place_market_order(_request_id uuid, _vendor_id uuid, _payment_method text, _payment_reference text, _recipient_name text, _shipping_address text)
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

  INSERT INTO market_orders (request_id, buyer_id, vendor_id, buyer_username, items, items_cents, shipping_cents, total_cents, payment_method, payment_reference, recipient_name, shipping_address)
  VALUES (_request_id, _uid, _vendor_id, (SELECT username FROM profiles WHERE id = _uid), _items, _items_cents, _vendor.shipping_cents, _items_cents + _vendor.shipping_cents, _payment_method, _ref, _name, _addr)
  RETURNING id INTO _id;
  DELETE FROM cart_items c USING product_options o, products p
   WHERE c.user_id = _uid AND o.id = c.option_id AND p.id = o.product_id AND p.vendor_id = _vendor_id;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.place_market_order(uuid, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_market_order(uuid, uuid, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.erase_expired_order_personal_info()
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH done AS (
    UPDATE market_orders SET recipient_name = NULL, shipping_address = NULL, personal_info_erased_at = now()
     WHERE personal_info_erased_at IS NULL AND created_at <= now() - interval '10 days'
    RETURNING 1)
  SELECT count(*)::integer FROM done
$$;
REVOKE ALL ON FUNCTION public.erase_expired_order_personal_info() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('erase-order-personal-info', '7 * * * *', 'SELECT public.erase_expired_order_personal_info()');