CREATE OR REPLACE FUNCTION public.enforce_market_order_access()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.member_has_feature_access(auth.uid(), 'orders') THEN
    RAISE EXCEPTION 'Your membership does not include market orders.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL AND NOT public.member_has_feature_access(auth.uid(), 'market') THEN
    RAISE EXCEPTION 'Your membership does not include market checkout.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.workflow = 'test_xmr' AND auth.uid() IS NOT NULL AND NOT public.member_has_feature_access(auth.uid(), 'escrow') THEN
    RAISE EXCEPTION 'Your membership does not include website-XMR checkout.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;