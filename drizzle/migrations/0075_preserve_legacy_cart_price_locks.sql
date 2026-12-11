DO $$ DECLARE r record; d text; buyer text; old_check text; BEGIN
 FOR r IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('place_market_order','place_test_xmr_order','place_mainnet_xmr_order') LOOP
  buyer:=CASE WHEN r.proname='place_market_order' THEN '_uid' ELSE '_buyer_id' END;
  d:=pg_get_functiondef(r.oid);
  old_check:='PERFORM public.assert_market_cart_total('||buyer||',_vendor_id,nullif(current_setting(''trs.checkout_total'',true),'''')::integer);';
  IF position(old_check in d)=0 THEN RAISE EXCEPTION 'Expected price gate missing'; END IF;
  d:=replace(d,old_check,'IF nullif(current_setting(''trs.checkout_total'',true),'''') IS NOT NULL THEN '||old_check||' END IF;');
  EXECUTE d;
 END LOOP;
 FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('place_market_order_checked','place_test_xmr_order_checked','place_mainnet_xmr_order_checked') LOOP
  d:=pg_get_functiondef(r.oid);
  d:=regexp_replace(d,'BEGIN\n','BEGIN'||chr(10)||' IF _expected_total_cents IS NULL OR _expected_total_cents<0 THEN RAISE EXCEPTION ''Invalid cart total.'' USING ERRCODE=''P0001''; END IF;'||chr(10));
  EXECUTE d;
 END LOOP;
END $$;