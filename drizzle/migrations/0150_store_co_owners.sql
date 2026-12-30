
-- A store may have one co-owner with the same powers as the account it was created for.
CREATE TABLE public.vendor_co_owners (
  vendor_id uuid PRIMARY KEY REFERENCES public.vendors(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  added_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vendor_co_owners_added_by_idx ON public.vendor_co_owners(added_by);
ALTER TABLE public.vendor_co_owners ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendor_co_owners FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.vendor_co_owners IS 'Private: read and written only through set_store_co_owner, remove_store_co_owner, store_co_owner and the ownership helpers.';

CREATE FUNCTION public.is_store_owner(_vendor_id uuid, _user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _user_id IS NOT NULL AND _vendor_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.vendors v WHERE v.id = _vendor_id AND v.user_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.vendor_co_owners c WHERE c.vendor_id = _vendor_id AND c.user_id = _user_id))
$$;
CREATE FUNCTION public.store_id_of(_user_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE((SELECT v.id FROM public.vendors v WHERE v.user_id = _user_id),
                  (SELECT c.vendor_id FROM public.vendor_co_owners c WHERE c.user_id = _user_id))
$$;
REVOKE ALL ON FUNCTION public.is_store_owner(uuid, uuid), public.store_id_of(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_store_owner(uuid, uuid), public.store_id_of(uuid) TO service_role;

-- The store the signed-in member runs, as its first owner or its co-owner.
CREATE FUNCTION public.my_store_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.store_id_of(auth.uid())
$$;
REVOKE ALL ON FUNCTION public.my_store_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_store_id() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.owns_vendor(_vendor_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.is_store_owner(_vendor_id, auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.owns_product(_product_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.products p WHERE p.id = _product_id AND public.is_store_owner(p.vendor_id, auth.uid()))
$$;

-- One account runs at most one store, and only admins move a store to another account.
CREATE FUNCTION public.guard_store_accounts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_TABLE_NAME = 'vendors' THEN
    IF TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id AND auth.uid() IS NOT NULL
       AND NOT public.has_role(auth.uid(), 'admin') THEN
      RAISE EXCEPTION 'Only an admin can move a store to another account.' USING ERRCODE = '42501';
    END IF;
    IF (TG_OP = 'INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id)
       AND EXISTS (SELECT 1 FROM public.vendor_co_owners c WHERE c.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'That member already co-owns a store.' USING ERRCODE = 'P0001';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.vendors v WHERE v.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'That member already has a store.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_store_accounts() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_store_account BEFORE INSERT OR UPDATE OF user_id ON public.vendors FOR EACH ROW EXECUTE FUNCTION public.guard_store_accounts();
CREATE TRIGGER guard_store_co_owner BEFORE INSERT OR UPDATE ON public.vendor_co_owners FOR EACH ROW EXECUTE FUNCTION public.guard_store_accounts();

-- Admin only: give a store its second owner, by username.
CREATE FUNCTION public.set_store_co_owner(_vendor_id uuid, _username text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _member uuid; _wanted text := lower(btrim(COALESCE(_username, '')));
BEGIN
  IF NOT public.member_session_active() OR NOT public.has_role(auth.uid(), 'admin') OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.vendors v WHERE v.id = _vendor_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That store no longer exists.'; END IF;
  IF length(_wanted) = 0 OR length(_wanted) > 64 THEN RAISE EXCEPTION 'Type the member''s username.'; END IF;
  SELECT p.id INTO _member FROM public.profiles p
    WHERE lower(p.username) = _wanted OR lower(p.display_name) = _wanted
    ORDER BY (lower(p.username) = _wanted) DESC LIMIT 1;
  IF _member IS NULL THEN RAISE EXCEPTION 'No member has that username.'; END IF;
  IF EXISTS (SELECT 1 FROM public.vendor_co_owners c WHERE c.vendor_id = _vendor_id) THEN
    RAISE EXCEPTION 'This store already has a second owner. Remove them first.';
  END IF;
  IF public.is_store_owner(_vendor_id, _member) THEN RAISE EXCEPTION 'That member already owns this store.'; END IF;
  IF public.store_id_of(_member) IS NOT NULL THEN RAISE EXCEPTION 'That member already runs another store.'; END IF;
  INSERT INTO public.vendor_co_owners (vendor_id, user_id, added_by) VALUES (_vendor_id, _member, auth.uid());
  -- An owner cannot also be one of the store's invite-access customers.
  DELETE FROM public.vendor_invite_grants g WHERE g.user_id = _member;
END $$;
CREATE FUNCTION public.remove_store_co_owner(_vendor_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.member_session_active() OR NOT public.has_role(auth.uid(), 'admin') OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.vendor_co_owners c WHERE c.vendor_id = _vendor_id;
END $$;
-- Who shares a store: shown to its owners and to admins only.
CREATE FUNCTION public.store_co_owner(_vendor_id uuid) RETURNS TABLE (user_id uuid, username text, is_first_owner boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p.id, p.username, o.first
  FROM (SELECT v.user_id, true AS first FROM public.vendors v WHERE v.id = _vendor_id
        UNION ALL SELECT c.user_id, false FROM public.vendor_co_owners c WHERE c.vendor_id = _vendor_id) o
  JOIN public.profiles p ON p.id = o.user_id
  WHERE public.member_session_active() AND (public.owns_vendor(_vendor_id) OR public.has_role(auth.uid(), 'admin'))
  ORDER BY o.first DESC
$$;
-- Admin only: every store that has a second owner.
CREATE FUNCTION public.admin_store_co_owners() RETURNS TABLE (vendor_id uuid, user_id uuid, username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT c.vendor_id, c.user_id, p.username FROM public.vendor_co_owners c JOIN public.profiles p ON p.id = c.user_id
  WHERE public.member_session_active() AND public.has_role(auth.uid(), 'admin')
$$;
REVOKE ALL ON FUNCTION public.set_store_co_owner(uuid, text), public.remove_store_co_owner(uuid), public.store_co_owner(uuid), public.admin_store_co_owners() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_store_co_owner(uuid, text), public.remove_store_co_owner(uuid), public.store_co_owner(uuid), public.admin_store_co_owners() TO authenticated, service_role;

ALTER POLICY "Vendors edit own store" ON public.vendors
  USING (public.owns_vendor(id) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK (public.owns_vendor(id) OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

ALTER POLICY "Vendors upload own images" ON storage.objects
  WITH CHECK (((bucket_id = 'market'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (( SELECT public.my_store_id() AS my_store_id) IS NOT NULL)));

ALTER POLICY "Vendors read their shipping submissions" ON public.market_order_shipments
  USING ((EXISTS ( SELECT 1
   FROM (public.market_orders o
     JOIN public.vendors v ON ((v.id = o.vendor_id)))
  WHERE ((o.id = market_order_shipments.order_id) AND public.owns_vendor(v.id)))));

ALTER POLICY "Vendors upload private shipping evidence" ON storage.objects
  WITH CHECK (((bucket_id = 'order-shipping'::text) AND ( SELECT public.member_session_active() AS member_session_active) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM (public.market_orders o
     JOIN public.vendors v ON ((v.id = o.vendor_id)))
  WHERE ((o.id = (split_part(objects.name, '/'::text, 2))::uuid) AND (o.workflow = 'test_xmr'::text) AND (o.status = 'accepted'::text) AND public.owns_vendor(v.id))))));

ALTER POLICY "Vendors and reviewers read private shipping evidence" ON storage.objects
  USING (((bucket_id = 'order-shipping'::text) AND ( SELECT public.member_session_active() AS member_session_active) AND (EXISTS ( SELECT 1
   FROM (public.market_orders o
     JOIN public.vendors v ON ((v.id = o.vendor_id)))
  WHERE ((o.id = (split_part(objects.name, '/'::text, 2))::uuid) AND (public.owns_vendor(v.id) OR ( SELECT public.has_role(( SELECT auth.uid() AS uid), 'admin'::public.app_role) AS has_role) OR ( SELECT public.has_role(( SELECT auth.uid() AS uid), 'moderator'::public.app_role) AS has_role)))))));

ALTER POLICY "Vendors upload mainnet shipping evidence" ON storage.objects
  WITH CHECK (((bucket_id = 'order-shipping'::text) AND ( SELECT public.member_session_active() AS member_session_active) AND (split_part(name, '/'::text, 1) = (( SELECT auth.uid() AS uid))::text) AND (EXISTS ( SELECT 1
   FROM (public.market_orders o
     JOIN public.vendors v ON ((v.id = o.vendor_id)))
  WHERE ((o.id = (split_part(objects.name, '/'::text, 2))::uuid) AND (o.workflow = 'mainnet_xmr'::text) AND (o.status = 'accepted'::text) AND public.owns_vendor(v.id))))));

CREATE OR REPLACE FUNCTION public.register_market_image(_path text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.member_session_active() OR public.store_id_of(auth.uid()) IS NULL OR split_part(_path,'/',1) IS DISTINCT FROM auth.uid()::text THEN RAISE EXCEPTION 'Vendor access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='market' AND o.name=_path) THEN RAISE EXCEPTION 'Picture not found'; END IF;
 INSERT INTO public.market_images(path,unused_since) VALUES(_path,now()) ON CONFLICT DO NOTHING;
END $function$;

CREATE OR REPLACE FUNCTION public.sync_market_image_usage()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE old_path text; new_path text; owner_id uuid; candidate text;
BEGIN
 IF TG_TABLE_NAME='vendors' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.avatar_url; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.avatar_url; owner_id:=NEW.user_id; END IF;
 ELSIF TG_TABLE_NAME='vendor_owners' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.image_path; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.image_path; SELECT user_id INTO owner_id FROM public.vendors WHERE id=NEW.vendor_id; END IF;
 ELSIF TG_TABLE_NAME='product_reviews' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.product_image; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.product_image; SELECT user_id INTO owner_id FROM public.vendors WHERE id=NEW.vendor_id; END IF;
 ELSE
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.image_url; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.image_url; SELECT user_id INTO owner_id FROM public.vendors WHERE id=NEW.vendor_id; END IF;
 END IF;
 IF new_path IS NOT NULL AND new_path IS DISTINCT FROM old_path THEN
  IF owner_id IS NULL OR split_part(new_path,'/',1) NOT IN (SELECT owner_id::text UNION ALL SELECT c.user_id::text FROM public.vendor_co_owners c JOIN public.vendors sv ON sv.id=c.vendor_id WHERE sv.user_id=owner_id) OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='market' AND o.name=new_path) THEN RAISE EXCEPTION 'Upload a picture to your own vendor folder first'; END IF;
 END IF;
 FOR candidate IN SELECT DISTINCT x FROM unnest(ARRAY[old_path,new_path]) x WHERE x IS NOT NULL ORDER BY x LOOP
  INSERT INTO public.market_images(path,unused_since) VALUES(candidate,now()) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM public.market_images WHERE path=candidate FOR UPDATE;
  -- A review taking over a deleted listing's picture never blocks the deletion.
  IF TG_TABLE_NAME <> 'product_reviews' AND candidate=new_path AND EXISTS(SELECT 1 FROM public.market_images WHERE path=candidate AND deleting_at IS NOT NULL) THEN RAISE EXCEPTION 'Picture expired; upload it again'; END IF;
  UPDATE public.market_images SET unused_since=CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=candidate) OR EXISTS(SELECT 1 FROM public.vendor_owners w WHERE w.image_path=candidate) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=candidate) OR EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=candidate) THEN NULL ELSE coalesce(unused_since,now()) END WHERE path=candidate;
 END LOOP;
 RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.place_market_order(_request_id uuid, _vendor_id uuid, _payment_method text, _payment_reference text, _recipient_name text, _shipping_address text)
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
  SELECT id INTO _existing FROM market_orders WHERE request_id = _request_id AND buyer_id = _uid;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF; IF nullif(current_setting('trs.checkout_total',true),'') IS NOT NULL THEN PERFORM public.assert_market_cart_total(_uid,_vendor_id,nullif(current_setting('trs.checkout_total',true),'')::integer); END IF;
  SELECT id, user_id, payment_methods, shipping_cents INTO _vendor FROM vendors WHERE id = _vendor_id;
  IF _vendor.id IS NULL THEN RAISE EXCEPTION 'This store is no longer available.' USING ERRCODE = 'P0001'; END IF;
  IF public.is_store_owner(_vendor_id, _uid) THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE = 'P0001'; END IF;
  IF NOT (_payment_method = ANY(_vendor.payment_methods)) THEN RAISE EXCEPTION 'Choose a payment method this vendor accepts.' USING ERRCODE = 'P0001'; END IF;
  IF _payment_method IN ('BTC','LTC','XMR','ETH') AND length(_ref) < 8 THEN RAISE EXCEPTION 'Enter the transaction ID (TXID) for your crypto payment.' USING ERRCODE = 'P0001'; END IF;
  IF _payment_method = 'Cash App' AND length(_ref) < 4 THEN RAISE EXCEPTION 'Enter the Cash App transaction number.' USING ERRCODE = 'P0001'; END IF;
  IF length(_ref) > 200 THEN RAISE EXCEPTION 'The payment reference is too long.' USING ERRCODE = 'P0001'; END IF;
  IF length(_name) < 1 OR length(_name) > 120 THEN RAISE EXCEPTION 'Enter the name for the shipping label.' USING ERRCODE = 'P0001'; END IF;
  IF length(_addr) < 5 OR length(_addr) > 600 THEN RAISE EXCEPTION 'Enter the full shipping address.' USING ERRCODE = 'P0001'; END IF;

  SELECT jsonb_agg(jsonb_build_object('product', p.name, 'option', o.label, 'quantity', c.quantity, 'price_cents', public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())) ORDER BY c.created_at),
         sum(public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now()) * c.quantity)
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
END $function$;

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
  IF public.is_store_owner(_vendor_id, _uid) THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE = 'P0001'; END IF;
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

CREATE OR REPLACE FUNCTION public.place_test_xmr_order(_request_id uuid, _buyer_id uuid, _vendor_id uuid, _recipient_name text, _shipping_address text, _xmr_rate_usd_cents bigint)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _existing uuid;
  _vendor record;
  _items jsonb;
  _items_cents integer;
  _name text := btrim(coalesce(_recipient_name,''));
  _addr text := btrim(coalesce(_shipping_address,''));
  _id uuid;
  _xmr numeric;
  _available numeric;
  _address_index integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('cart:'||_buyer_id::text,0));
  IF _buyer_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _buyer_id) THEN RAISE EXCEPTION 'Buyer account not found.' USING ERRCODE = 'P0001'; END IF;
  SELECT id INTO _existing FROM public.market_orders WHERE request_id = _request_id AND buyer_id = _buyer_id;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF; IF nullif(current_setting('trs.checkout_total',true),'') IS NOT NULL THEN PERFORM public.assert_market_cart_total(_buyer_id,_vendor_id,nullif(current_setting('trs.checkout_total',true),'')::integer); END IF;
  SELECT id,user_id,shipping_cents INTO _vendor FROM public.vendors WHERE id = _vendor_id;
  IF _vendor.id IS NULL THEN RAISE EXCEPTION 'This store is no longer available.' USING ERRCODE = 'P0001'; END IF;
  IF public.is_store_owner(_vendor_id, _buyer_id) THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE = 'P0001'; END IF;
  IF _xmr_rate_usd_cents IS NULL OR _xmr_rate_usd_cents < 100 OR _xmr_rate_usd_cents > 100000000 THEN RAISE EXCEPTION 'The test-XMR quote is unavailable. Please retry.' USING ERRCODE = 'P0001'; END IF;
  IF length(_name) < 1 OR length(_name) > 120 THEN RAISE EXCEPTION 'Enter the name for the shipping label.' USING ERRCODE = 'P0001'; END IF;
  IF length(_addr) < 5 OR length(_addr) > 600 THEN RAISE EXCEPTION 'Enter the full shipping address.' USING ERRCODE = 'P0001'; END IF;

  SELECT jsonb_agg(jsonb_build_object('product',p.name,'option',o.label,'quantity',c.quantity,'price_cents',public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())) ORDER BY c.created_at),sum(public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())*c.quantity)
    INTO _items,_items_cents
    FROM public.cart_items c JOIN public.product_options o ON o.id=c.option_id JOIN public.products p ON p.id=o.product_id
   WHERE c.user_id=_buyer_id AND p.vendor_id=_vendor_id;
  IF _items IS NULL THEN RAISE EXCEPTION 'Your cart has no items from this store.' USING ERRCODE = 'P0001'; END IF;
  _xmr := ceil((_items_cents + _vendor.shipping_cents) * 1000000000000::numeric / _xmr_rate_usd_cents);

  SELECT address_index INTO _address_index FROM public.monero_testnet_accounts WHERE user_id=_buyer_id FOR UPDATE;
  IF _address_index IS NULL THEN RAISE EXCEPTION 'Create your testnet deposit address and add confirmed test XMR first.' USING ERRCODE = 'P0001'; END IF;
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_testnet_deposits d WHERE d.user_id=_buyer_id AND d.status='confirmed'),0)
       + coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.market_xmr_ledger l WHERE l.user_id=_buyer_id),0)
    INTO _available;
  IF _available < _xmr THEN RAISE EXCEPTION 'Not enough confirmed test XMR for this order.' USING ERRCODE = 'P0001'; END IF;

  INSERT INTO public.market_orders (
    request_id,buyer_id,vendor_id,buyer_username,items,items_cents,shipping_cents,total_cents,payment_method,payment_reference,recipient_name,shipping_address,
    workflow,status,xmr_atomic,xmr_rate_usd_cents,accept_deadline
  ) VALUES (
    _request_id,_buyer_id,_vendor_id,(SELECT username FROM public.profiles WHERE id=_buyer_id),_items,_items_cents,_vendor.shipping_cents,_items_cents+_vendor.shipping_cents,
    'Website test XMR','',_name,_addr,'test_xmr','pending',_xmr::text,_xmr_rate_usd_cents,now()+interval '48 hours'
  ) RETURNING id INTO _id;
  INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_id,_buyer_id,'order_debit',(-_xmr)::text);
  INSERT INTO public.market_order_events(order_id,actor_id,kind,to_status,details) VALUES (_id,_buyer_id,'order_placed','pending',jsonb_build_object('xmr_atomic',_xmr::text));
  DELETE FROM public.cart_items c USING public.product_options o,public.products p WHERE c.user_id=_buyer_id AND o.id=c.option_id AND p.id=o.product_id AND p.vendor_id=_vendor_id;
  RETURN _id;
END $function$;

CREATE OR REPLACE FUNCTION public.place_mainnet_xmr_order(_request_id uuid, _buyer_id uuid, _vendor_id uuid, _recipient_name text, _shipping_address text, _xmr_rate_usd_cents bigint, _fee_cap_atomic text, _market_address text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _existing uuid; _vendor record; _items jsonb; _items_cents integer; _name text:=btrim(coalesce(_recipient_name,'')); _addr text:=btrim(coalesce(_shipping_address,''));
  _id uuid; _xmr numeric; _reserve numeric; _available numeric; _buyer record; _seller record;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('cart:'||_buyer_id::text,0));
  SELECT id INTO _existing FROM public.market_orders WHERE request_id=_request_id AND buyer_id=_buyer_id;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF; IF nullif(current_setting('trs.checkout_total',true),'') IS NOT NULL THEN PERFORM public.assert_market_cart_total(_buyer_id,_vendor_id,nullif(current_setting('trs.checkout_total',true),'')::integer); END IF;
  IF _buyer_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_buyer_id) THEN RAISE EXCEPTION 'Buyer account not found.' USING ERRCODE='P0001'; END IF;
  SELECT id,user_id,shipping_cents INTO _vendor FROM public.vendors WHERE id=_vendor_id;
  IF _vendor.id IS NULL THEN RAISE EXCEPTION 'This store is no longer available.' USING ERRCODE='P0001'; END IF;
  IF public.is_store_owner(_vendor_id, _buyer_id) THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE='P0001'; END IF;
  IF _xmr_rate_usd_cents<100 OR _xmr_rate_usd_cents>100000000 OR _fee_cap_atomic !~ '^[0-9]{1,30}$' OR _fee_cap_atomic::numeric<=0 THEN RAISE EXCEPTION 'The real-XMR quote is unavailable.' USING ERRCODE='P0001'; END IF;
  IF _market_address !~ '^4[1-9A-HJ-NP-Za-km-z]{94}$' THEN RAISE EXCEPTION 'Invalid mainnet market address.' USING ERRCODE='P0001'; END IF;
  IF length(_name)<1 OR length(_name)>120 OR length(_addr)<5 OR length(_addr)>600 THEN RAISE EXCEPTION 'Enter valid shipping information.' USING ERRCODE='P0001'; END IF;
  SELECT address,wallet_address INTO _buyer FROM public.monero_mainnet_accounts WHERE user_id=_buyer_id;
  SELECT address,wallet_address INTO _seller FROM public.monero_mainnet_accounts WHERE user_id=_vendor.user_id;
  IF _buyer.address IS NULL OR _seller.address IS NULL THEN RAISE EXCEPTION 'Both members need dedicated mainnet addresses.' USING ERRCODE='P0001'; END IF;
  SELECT jsonb_agg(jsonb_build_object('product',p.name,'option',o.label,'quantity',c.quantity,'price_cents',public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())) ORDER BY c.created_at),sum(public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())*c.quantity)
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
END $function$;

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
  IF _order.buyer_id=auth.uid() OR public.is_store_owner(_order.vendor_id, auth.uid()) THEN RAISE EXCEPTION 'You are part of this order, so another admin or moderator must review its shipping evidence.' USING ERRCODE='P0001'; END IF;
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
  IF _order.buyer_id=auth.uid() OR public.is_store_owner(_order.vendor_id, auth.uid()) THEN RAISE EXCEPTION 'You are part of this order, so another admin or moderator must review its shipping evidence.' USING ERRCODE='P0001'; END IF;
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
  IF _admin_id=_order.buyer_id OR public.is_store_owner(_order.vendor_id, _admin_id) THEN RAISE EXCEPTION 'You are part of this order, so another admin must decide this dispute.' USING ERRCODE='P0001'; END IF;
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
  IF _admin_id=_order.buyer_id OR public.is_store_owner(_order.vendor_id, _admin_id) THEN RAISE EXCEPTION 'You are part of this order, so another admin must decide this dispute.' USING ERRCODE='P0001'; END IF;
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

CREATE OR REPLACE FUNCTION public.process_test_xmr_order_deadlines()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _order public.market_orders%ROWTYPE; _count integer := 0; _vendor_user uuid;
  _role text := coalesce(auth.role(), ''); _member uuid;
BEGIN
  IF _role = 'authenticated' THEN
    IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Device unlock required.' USING ERRCODE='42501'; END IF;
    _member := auth.uid();
  ELSIF _role NOT IN ('service_role', '') THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE='42501';
  END IF;
  FOR _order IN
    SELECT o.* FROM public.market_orders o
    WHERE o.workflow='test_xmr' AND ((o.status='pending' AND o.accept_deadline<=now()) OR (o.status='escrow' AND o.finalize_at<=now()))
      AND (_member IS NULL OR o.buyer_id = _member OR public.is_store_owner(o.vendor_id, _member))
    ORDER BY o.created_at FOR UPDATE OF o SKIP LOCKED
  LOOP
    IF _order.status='pending' THEN
      UPDATE public.market_orders SET status='cancelled',closed_at=now(),close_reason='Vendor acceptance expired after 48 hours' WHERE id=_order.id;
      INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_order.buyer_id,'order_refund',_order.xmr_atomic) ON CONFLICT DO NOTHING;
      INSERT INTO public.market_order_events(order_id,kind,from_status,to_status) VALUES (_order.id,'acceptance_expired','pending','cancelled');
    ELSE
      SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
      UPDATE public.market_orders SET status='completed',completed_at=now() WHERE id=_order.id;
      INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_vendor_user,'vendor_credit',_order.xmr_atomic) ON CONFLICT DO NOTHING;
      INSERT INTO public.market_order_events(order_id,kind,from_status,to_status) VALUES (_order.id,'auto_finalized','escrow','completed');
    END IF;
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END $function$;

CREATE OR REPLACE FUNCTION public.push_on_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _buyer uuid; _vendor uuid; _mentioned uuid[];
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'pgp_messages' THEN
      IF NEW.recipient_id <> NEW.sender_id THEN PERFORM public.enqueue_push('private_message', ARRAY[NEW.recipient_id], NEW.sender_id); END IF;
    ELSIF TG_TABLE_NAME = 'market_order_events' THEN
      SELECT o.buyer_id, v.user_id INTO _buyer, _vendor FROM public.market_orders o
        LEFT JOIN public.vendors v ON v.id = o.vendor_id OR v.user_id = o.vendor_id WHERE o.id = NEW.order_id LIMIT 1;
      IF _buyer IS NOT NULL THEN PERFORM public.enqueue_push('order_buyer', ARRAY[_buyer], NEW.actor_id); END IF;
      IF _vendor IS NOT NULL THEN PERFORM public.enqueue_push('order_vendor', ARRAY[_vendor] || ARRAY(SELECT c.user_id FROM public.vendor_co_owners c JOIN public.vendors sv ON sv.id = c.vendor_id WHERE sv.user_id = _vendor), NEW.actor_id); END IF;
    ELSIF TG_TABLE_NAME = 'chat_messages' THEN
      -- Tags are stored as <@member-id>; at most ten per message ring a member.
      _mentioned := ARRAY(
        SELECT DISTINCT p.id FROM (
          SELECT (regexp_matches(NEW.body, '<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>', 'g'))[1]::uuid AS id LIMIT 10
        ) x JOIN public.profiles p ON p.id = x.id WHERE p.id <> NEW.author_id);
      IF cardinality(_mentioned) > 0 THEN PERFORM public.enqueue_push('mention', _mentioned, NEW.author_id); END IF;
      PERFORM public.enqueue_push('chat', ARRAY(
        SELECT DISTINCT m.author_id FROM public.chat_messages m
        WHERE m.room_id = NEW.room_id AND m.removed_at IS NULL AND m.created_at > now() - interval '30 days' AND m.id <> NEW.id
          AND m.author_id <> ALL(_mentioned)
      ), NEW.author_id);
    ELSIF TG_TABLE_NAME = 'site_lockdown' THEN
      PERFORM public.enqueue_push('lockdown', NULL, auth.uid());
    ELSIF TG_TABLE_NAME = 'vendors' THEN
      PERFORM public.enqueue_push('new_vendor', NULL, NEW.user_id);
    ELSIF TG_TABLE_NAME = 'products' THEN
      PERFORM public.enqueue_push('favorite_product', ARRAY(
        SELECT p.user_id FROM public.member_profiles p
        WHERE p.favorite_vendor_id = NEW.vendor_id OR p.favorite_vendor_id IN (SELECT v.id FROM public.vendors v WHERE v.user_id = NEW.vendor_id)
      ), (SELECT v.user_id FROM public.vendors v WHERE v.id = NEW.vendor_id OR v.user_id = NEW.vendor_id LIMIT 1));
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; -- an alert must never stop the underlying save
  END;
  RETURN NULL;
END $function$;

CREATE OR REPLACE FUNCTION public.member_exclusive_vendor()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT v.id
  FROM (
    SELECT a.vendor_id, a.created_by FROM public.account_invites a WHERE a.used_by = auth.uid()
    UNION ALL
    SELECT a.vendor_id, a.created_by FROM public.account_invite_uses u JOIN public.account_invites a ON a.id = u.invite_id WHERE u.user_id = auth.uid()
  ) i
  JOIN public.vendors v ON v.id = COALESCE(i.vendor_id, public.store_id_of(i.created_by))
  JOIN public.vendor_customer_locks l ON l.vendor_id = v.id
  WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role IN ('admin','moderator','staff'))
    AND public.store_id_of(auth.uid()) IS NULL
  LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.save_vendor_store_policies(_harm jsonb, _terms jsonb, _request_exemption boolean, _exemption_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _vendor uuid; _h jsonb := '{}'::jsonb; _t jsonb := '{}'::jsonb; _k text; _v text; _status text; _prev text;
BEGIN
  IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Session inactive'; END IF;
  _vendor := public.store_id_of(auth.uid());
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

CREATE OR REPLACE FUNCTION public.add_event_entry(_vendor_id uuid, _username text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _e public.vendor_events; _member uuid; _wanted text := lower(btrim(COALESCE(_username, ''))); _number integer; _tries integer := 0;
BEGIN
  IF NOT public.can_run_vendor_event(_vendor_id) THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO _e FROM public.vendor_events WHERE vendor_id = _vendor_id FOR UPDATE;
  IF NOT FOUND OR NOT _e.enabled THEN RAISE EXCEPTION 'Switch Events on for your store first.'; END IF;
  IF EXISTS (SELECT 1 FROM public.vendor_event_draws d WHERE d.vendor_id = _vendor_id AND d.round = _e.round AND d.official) THEN
    RAISE EXCEPTION 'The drawing has started, so the list is closed.';
  END IF;
  IF length(_wanted) = 0 OR length(_wanted) > 64 THEN RAISE EXCEPTION 'Type the member''s username.'; END IF;
  SELECT p.id INTO _member FROM public.profiles p
    WHERE lower(p.username) = _wanted OR lower(p.display_name) = _wanted
    ORDER BY (lower(p.username) = _wanted) DESC LIMIT 1;
  IF _member IS NULL THEN RAISE EXCEPTION 'No member has that username.'; END IF;
  IF _member = auth.uid() OR public.is_store_owner(_vendor_id, _member) THEN RAISE EXCEPTION 'You can''t enter your own event.'; END IF;
  IF (SELECT count(*) FROM public.vendor_raffle_tickets t WHERE t.vendor_id = _vendor_id AND t.round = _e.round) >= 2000 THEN
    RAISE EXCEPTION 'This event already has 2,000 tickets, the most one drawing can hold.';
  END IF;
  LOOP
    _tries := _tries + 1;
    _number := 100000 + floor(random() * 900000)::integer;
    BEGIN
      INSERT INTO public.vendor_raffle_tickets (vendor_id, round, order_id, buyer_id, ticket_number, added_by)
      VALUES (_vendor_id, _e.round, NULL, _member, _number, auth.uid());
      RETURN _number;
    EXCEPTION WHEN unique_violation THEN
      IF _tries >= 50 THEN RAISE EXCEPTION 'The ticket could not be made. Please try again.'; END IF;
    END;
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.grant_vendor_invite_access(_vendor_id uuid, _username text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _member uuid; _wanted text := lower(btrim(COALESCE(_username, ''))); _other uuid;
BEGIN
  IF NOT public.can_run_vendor_event(_vendor_id) THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vendor_invite_grants:' || _vendor_id::text, 0));
  IF length(_wanted) = 0 OR length(_wanted) > 64 THEN RAISE EXCEPTION 'Type the member''s username.'; END IF;
  SELECT p.id INTO _member FROM public.profiles p
    WHERE lower(p.username) = _wanted OR lower(p.display_name) = _wanted
    ORDER BY (lower(p.username) = _wanted) DESC LIMIT 1;
  IF _member IS NULL THEN RAISE EXCEPTION 'No member has that username.'; END IF;
  IF _member = auth.uid() OR public.is_store_owner(_vendor_id, _member) THEN RAISE EXCEPTION 'You can''t add yourself.'; END IF;
  SELECT g.vendor_id INTO _other FROM public.vendor_invite_grants g WHERE g.user_id = _member;
  IF _other = _vendor_id THEN RAISE EXCEPTION 'That member already has invite access from your store.'; END IF;
  IF _other IS NOT NULL THEN RAISE EXCEPTION 'That member already has invite access from another store.'; END IF;
  IF (SELECT count(*) FROM public.vendor_invite_grants g WHERE g.vendor_id = _vendor_id) >= 5 THEN
    RAISE EXCEPTION 'You have already given invite access to 5 customers. Remove one first.';
  END IF;
  INSERT INTO public.vendor_invite_grants (vendor_id, user_id) VALUES (_vendor_id, _member);
END $function$;
