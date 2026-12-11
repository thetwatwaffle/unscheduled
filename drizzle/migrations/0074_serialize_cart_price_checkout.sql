CREATE OR REPLACE FUNCTION public.enforce_cart_price_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('cart:'||coalesce(NEW.user_id,OLD.user_id)::text,0));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP='INSERT' THEN
  SELECT price_cents INTO STRICT NEW.locked_price_cents FROM public.product_options WHERE id=NEW.option_id FOR SHARE;
  NEW.created_at:=now(); NEW.price_locked_until:=now()+interval '12 hours';
 ELSE
  IF NEW.option_id IS DISTINCT FROM OLD.option_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'Remove the cart item before changing its product.' USING ERRCODE='P0001'; END IF;
  NEW.locked_price_cents:=OLD.locked_price_cents; NEW.price_locked_until:=OLD.price_locked_until; NEW.created_at:=OLD.created_at;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER cart_price_lock_delete BEFORE DELETE ON public.cart_items FOR EACH ROW EXECUTE FUNCTION public.enforce_cart_price_lock();
DO $$ DECLARE r record; d text; buyer text; BEGIN
 FOR r IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('place_market_order','place_test_xmr_order','place_mainnet_xmr_order') LOOP
  buyer:=CASE WHEN r.proname='place_market_order' THEN '_uid' ELSE '_buyer_id' END;
  d:=pg_get_functiondef(r.oid);
  d:=regexp_replace(d,'BEGIN\n','BEGIN'||chr(10)||' PERFORM pg_advisory_xact_lock(hashtextextended(''cart:''||'||buyer||'::text,0));'||chr(10));
  EXECUTE d;
 END LOOP;
END $$;