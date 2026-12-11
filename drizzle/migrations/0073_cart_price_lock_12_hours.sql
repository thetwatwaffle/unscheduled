ALTER TABLE public.cart_items ADD COLUMN locked_price_cents integer, ADD COLUMN price_locked_until timestamptz;
UPDATE public.cart_items c SET locked_price_cents=o.price_cents, price_locked_until=c.created_at+interval '12 hours' FROM public.product_options o WHERE o.id=c.option_id;

CREATE FUNCTION public.cart_locked_unit_price(_locked integer,_until timestamptz,_current integer,_at timestamptz) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT CASE WHEN _at < _until THEN _locked ELSE _current END $$;
REVOKE ALL ON FUNCTION public.cart_locked_unit_price(integer,timestamptz,integer,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cart_locked_unit_price(integer,timestamptz,integer,timestamptz) TO authenticated,service_role;

CREATE FUNCTION public.enforce_cart_price_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT price_cents INTO STRICT NEW.locked_price_cents FROM public.product_options WHERE id=NEW.option_id FOR SHARE;
  NEW.created_at:=now(); NEW.price_locked_until:=now()+interval '12 hours';
 ELSE
  IF NEW.option_id IS DISTINCT FROM OLD.option_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'Remove the cart item before changing its product.' USING ERRCODE='P0001'; END IF;
  NEW.locked_price_cents:=OLD.locked_price_cents; NEW.price_locked_until:=OLD.price_locked_until; NEW.created_at:=OLD.created_at;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_cart_price_lock() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER cart_price_lock BEFORE INSERT OR UPDATE ON public.cart_items FOR EACH ROW EXECUTE FUNCTION public.enforce_cart_price_lock();
ALTER TABLE public.cart_items ADD CONSTRAINT cart_locked_price_nonnegative CHECK(locked_price_cents>=0);

CREATE FUNCTION public.get_market_cart() RETURNS TABLE(id uuid,quantity integer,option_label text,price_cents integer,product_id uuid,product_name text,shipping_cents integer,vendor_id uuid,vendor_name text,payment_methods text[],price_locked_until timestamptz,price_lock_active boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 SELECT c.id,c.quantity,o.label,public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now()),p.id,p.name,v.shipping_cents,v.id,v.name,v.payment_methods,c.price_locked_until,now()<c.price_locked_until
 FROM public.cart_items c JOIN public.product_options o ON o.id=c.option_id JOIN public.products p ON p.id=o.product_id JOIN public.vendors v ON v.id=p.vendor_id WHERE c.user_id=auth.uid() ORDER BY c.created_at,c.id
$$;
REVOKE ALL ON FUNCTION public.get_market_cart() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_market_cart() TO authenticated,service_role;

CREATE FUNCTION public.assert_market_cart_total(_buyer uuid,_vendor uuid,_expected integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _total bigint;
BEGIN
 PERFORM 1 FROM public.vendors WHERE id=_vendor FOR SHARE;
 PERFORM c.id FROM public.cart_items c JOIN public.product_options o ON o.id=c.option_id JOIN public.products p ON p.id=o.product_id WHERE c.user_id=_buyer AND p.vendor_id=_vendor ORDER BY c.id FOR UPDATE OF c;
 PERFORM o.id FROM public.product_options o JOIN public.products p ON p.id=o.product_id JOIN public.cart_items c ON c.option_id=o.id WHERE c.user_id=_buyer AND p.vendor_id=_vendor ORDER BY o.id FOR SHARE OF o,p;
 SELECT sum(public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())::bigint*c.quantity)+v.shipping_cents INTO _total FROM public.cart_items c JOIN public.product_options o ON o.id=c.option_id JOIN public.products p ON p.id=o.product_id JOIN public.vendors v ON v.id=p.vendor_id WHERE c.user_id=_buyer AND p.vendor_id=_vendor GROUP BY v.shipping_cents;
 IF _expected IS NULL OR _total IS NULL OR _total<>_expected THEN RAISE EXCEPTION 'Your cart total changed. Refresh your cart and review the new total before ordering.' USING ERRCODE='P0001'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.assert_market_cart_total(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;

DO $$
DECLARE r record; d text; priced text; buyer text;
BEGIN
 FOR r IN SELECT p.oid,p.proname,pg_get_function_identity_arguments(p.oid) args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('place_market_order','place_test_xmr_order','place_mainnet_xmr_order','quote_mainnet_xmr_order') LOOP
  d:=pg_get_functiondef(r.oid);
  priced:=regexp_replace(d,'o\.price_cents','public.cart_locked_unit_price(c.locked_price_cents,c.price_locked_until,o.price_cents,now())','g');
  IF priced=d THEN RAISE EXCEPTION 'Missing pricing expression in %',r.proname; END IF;
  IF r.proname<>'quote_mainnet_xmr_order' THEN
   buyer:=CASE WHEN r.proname='place_market_order' THEN '_uid' ELSE '_buyer_id' END;
   priced:=replace(priced,'IF _existing IS NOT NULL THEN RETURN _existing; END IF;', 'IF _existing IS NOT NULL THEN RETURN _existing; END IF; PERFORM public.assert_market_cart_total('||buyer||',_vendor_id,nullif(current_setting(''trs.checkout_total'',true),'''')::integer);');
   IF priced NOT LIKE '%PERFORM public.assert_market_cart_total%' THEN RAISE EXCEPTION 'Missing retry gate'; END IF;
  END IF;
  EXECUTE priced;
 END LOOP;
END $$;

CREATE FUNCTION public.place_market_order_checked(_request_id uuid,_vendor_id uuid,_payment_method text,_payment_reference text,_recipient_name text,_shipping_address text,_acknowledge_no_escrow boolean,_expected_total_cents integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT public.member_has_feature_access(auth.uid(),'market') THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
 PERFORM set_config('trs.checkout_total',_expected_total_cents::text,true);
 RETURN public.place_market_order(_request_id,_vendor_id,_payment_method,_payment_reference,_recipient_name,_shipping_address,_acknowledge_no_escrow);
END $$;
REVOKE ALL ON FUNCTION public.place_market_order_checked(uuid,uuid,text,text,text,text,boolean,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.place_market_order_checked(uuid,uuid,text,text,text,text,boolean,integer) TO authenticated,service_role;

CREATE FUNCTION public.place_test_xmr_order_checked(_request_id uuid,_buyer_id uuid,_vendor_id uuid,_recipient_name text,_shipping_address text,_xmr_rate_usd_cents bigint,_expected_total_cents integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM set_config('trs.checkout_total',_expected_total_cents::text,true);
 RETURN public.place_test_xmr_order(_request_id,_buyer_id,_vendor_id,_recipient_name,_shipping_address,_xmr_rate_usd_cents);
END $$;
REVOKE ALL ON FUNCTION public.place_test_xmr_order_checked(uuid,uuid,uuid,text,text,bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.place_test_xmr_order_checked(uuid,uuid,uuid,text,text,bigint,integer) TO service_role;

CREATE FUNCTION public.place_mainnet_xmr_order_checked(_request_id uuid,_buyer_id uuid,_vendor_id uuid,_recipient_name text,_shipping_address text,_xmr_rate_usd_cents bigint,_fee_cap_atomic text,_market_address text,_expected_total_cents integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM set_config('trs.checkout_total',_expected_total_cents::text,true);
 RETURN public.place_mainnet_xmr_order(_request_id,_buyer_id,_vendor_id,_recipient_name,_shipping_address,_xmr_rate_usd_cents,_fee_cap_atomic,_market_address);
END $$;
REVOKE ALL ON FUNCTION public.place_mainnet_xmr_order_checked(uuid,uuid,uuid,text,text,bigint,text,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.place_mainnet_xmr_order_checked(uuid,uuid,uuid,text,text,bigint,text,text,integer) TO service_role;
