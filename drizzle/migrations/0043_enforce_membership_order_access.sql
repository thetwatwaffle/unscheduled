ALTER FUNCTION public.grant_founding_tier(uuid) VOLATILE;

CREATE OR REPLACE FUNCTION public.enforce_market_order_access()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND (NOT public.member_has_feature_access(auth.uid(), 'market') OR NOT public.member_has_feature_access(auth.uid(), 'orders')) THEN
    RAISE EXCEPTION 'Your membership does not include market orders.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.workflow = 'test_xmr' AND auth.uid() IS NOT NULL AND NOT public.member_has_feature_access(auth.uid(), 'escrow') THEN
    RAISE EXCEPTION 'Your membership does not include website-XMR checkout.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Enforce membership order access" BEFORE INSERT OR UPDATE ON public.market_orders FOR EACH ROW EXECUTE FUNCTION public.enforce_market_order_access();

CREATE OR REPLACE FUNCTION public.get_test_xmr_balance()
RETURNS TABLE(available_atomic text, market_hold_atomic text, escrow_hold_atomic text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _available numeric; _market numeric; _escrow numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  IF NOT public.member_has_feature_access(auth.uid(), 'escrow') THEN RAISE EXCEPTION 'Your membership does not include testnet deposits.' USING ERRCODE='P0001'; END IF;
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_testnet_deposits d WHERE d.user_id=auth.uid() AND d.status='confirmed'),0)
       + coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.market_xmr_ledger l WHERE l.user_id=auth.uid()),0) INTO _available;
  SELECT coalesce(sum(xmr_atomic::numeric),0) INTO _market FROM public.market_orders WHERE buyer_id=auth.uid() AND workflow='test_xmr' AND status IN ('pending','accepted');
  SELECT coalesce(sum(xmr_atomic::numeric),0) INTO _escrow FROM public.market_orders WHERE buyer_id=auth.uid() AND workflow='test_xmr' AND status='escrow';
  RETURN QUERY SELECT _available::text,_market::text,_escrow::text;
END $function$;