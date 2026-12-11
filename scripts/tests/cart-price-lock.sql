-- Run with a privileged test connection. Set trs.test_buyer and trs.test_vendor
-- to two disposable profile IDs. All fixtures roll back inside the subtransaction.
DO $$
DECLARE
 buyer uuid := current_setting('trs.test_buyer')::uuid;
 seller uuid := current_setting('trs.test_vendor')::uuid;
 vendor uuid := gen_random_uuid(); product uuid := gen_random_uuid(); option_id uuid := gen_random_uuid();
 category uuid := gen_random_uuid(); subcategory uuid := gen_random_uuid();
 cart public.cart_items; updated public.cart_items; result uuid; blocked boolean; at_time timestamptz := now();
BEGIN
 BEGIN
  IF public.cart_locked_unit_price(1000,at_time+interval '12 hours',9000,at_time+interval '11 hours 59 minutes 59 seconds')<>1000 THEN RAISE EXCEPTION 'Increase escaped 12-hour lock'; END IF;
  IF public.cart_locked_unit_price(1000,at_time+interval '12 hours',9000,at_time+interval '12 hours')<>9000 THEN RAISE EXCEPTION 'Exact expiry did not use current price'; END IF;
  IF public.cart_locked_unit_price(1000,at_time+interval '12 hours',9000,at_time+interval '13 hours')<>9000 THEN RAISE EXCEPTION 'Expired price not updated'; END IF;
  IF public.cart_locked_unit_price(1000,at_time+interval '12 hours',500,at_time)<>1000 THEN RAISE EXCEPTION 'Snapshot not fixed during lock'; END IF;
  INSERT INTO public.market_categories(id,name) VALUES(category,'Price test '||category);
  INSERT INTO public.market_subcategories(id,category_id,name) VALUES(subcategory,category,'Price test');
  INSERT INTO public.vendors(id,user_id,name,shipping_cents,payment_methods) VALUES(vendor,seller,'Disposable price test',200,ARRAY['Zelle']);
  INSERT INTO public.products(id,vendor_id,name,category_id,subcategory_id) VALUES(product,vendor,'Disposable product',category,subcategory);
  INSERT INTO public.product_options(id,product_id,label,price_cents) VALUES(option_id,product,'Test size',1000);
  INSERT INTO public.cart_items(user_id,option_id,locked_price_cents,price_locked_until,created_at) VALUES(buyer,option_id,1,now()+interval '10 years',now()-interval '1 year') RETURNING * INTO cart;
  IF cart.locked_price_cents<>1000 OR cart.price_locked_until<>now()+interval '12 hours' OR cart.created_at<>now() THEN RAISE EXCEPTION 'Client forged snapshot'; END IF;
  UPDATE public.product_options SET price_cents=9000 WHERE id=option_id;
  UPDATE public.cart_items SET quantity=2,locked_price_cents=2,price_locked_until=now()+interval '10 years',created_at=now()+interval '1 day' WHERE id=cart.id RETURNING * INTO updated;
  IF updated.locked_price_cents<>1000 OR updated.price_locked_until<>cart.price_locked_until OR updated.created_at<>cart.created_at THEN RAISE EXCEPTION 'Quantity edit renewed or altered lock'; END IF;
  PERFORM public.assert_market_cart_total(buyer,vendor,2200);
  blocked:=false;
  BEGIN PERFORM public.assert_market_cart_total(buyer,vendor,1800); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Mismatched total accepted'; END IF;
  blocked:=false;
  BEGIN PERFORM public.place_test_xmr_order_checked(gen_random_uuid(),buyer,vendor,'Test','Test address',20000,1800); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'Your cart total changed.%'; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Test-XMR did not reject stale total before debit'; END IF;
  blocked:=false;
  BEGIN PERFORM public.place_mainnet_xmr_order_checked(gen_random_uuid(),buyer,vendor,'Test','Test address',20000,'1','unused-test-address',1800); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'Your cart total changed.%'; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Mainnet did not reject stale total before debit'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',buyer,'role','authenticated','session_id',gen_random_uuid(),'iat',extract(epoch FROM now()))::text,true);
  INSERT INTO public.location_check_passes(session_id,user_id) VALUES((auth.jwt()->>'session_id'),buyer);
  INSERT INTO public.member_feature_overrides(user_id,feature,access) VALUES(buyer,'market','allow'),(buyer,'orders','allow') ON CONFLICT(user_id,feature) DO UPDATE SET access='allow';
  IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Disposable buyer session not active'; END IF;
  IF (SELECT price_cents FROM public.get_market_cart() WHERE id=cart.id)<>1000 THEN RAISE EXCEPTION 'Cart display not locked'; END IF;
  blocked:=false;
  BEGIN PERFORM public.place_market_order_checked(gen_random_uuid(),vendor,'Zelle','','Test','Test address',true,1800); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'Your cart total changed.%'; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Manual checkout accepted stale total'; END IF;
  result:=public.place_market_order(gen_random_uuid(),vendor,'Zelle','','Test','Test address',true);
  IF NOT EXISTS(SELECT 1 FROM public.market_orders WHERE id=result AND total_cents=2200) THEN RAISE EXCEPTION 'Legacy checkout lost locked price'; END IF;
  UPDATE public.product_options SET price_cents=1000 WHERE id=option_id;
  INSERT INTO public.cart_items(user_id,option_id,quantity) VALUES(buyer,option_id,2) RETURNING * INTO cart;
  UPDATE public.product_options SET price_cents=9000 WHERE id=option_id;
  result:=public.place_market_order_checked(gen_random_uuid(),vendor,'Zelle','','Test','Test address',true,2200);
  IF public.place_market_order_checked((SELECT request_id FROM public.market_orders WHERE id=result),vendor,'Zelle','','Test','Test address',true,2200)<>result THEN RAISE EXCEPTION 'Retry created another order'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.market_orders WHERE id=result AND total_cents=2200 AND (items->0->>'price_cents')::integer=1000) THEN RAISE EXCEPTION 'Order did not use locked price'; END IF;
  IF EXISTS(SELECT 1 FROM public.cart_items WHERE id=cart.id) THEN RAISE EXCEPTION 'Successful checkout did not consume cart'; END IF;
  RAISE EXCEPTION 'price tests passed; rollback fixtures' USING ERRCODE='PT001';
 EXCEPTION WHEN SQLSTATE 'PT001' THEN RAISE NOTICE '15 cart price-lock checks passed; all fixtures rolled back';
 END;
END $$;
