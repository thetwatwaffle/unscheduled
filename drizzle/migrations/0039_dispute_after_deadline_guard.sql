CREATE OR REPLACE FUNCTION public.open_test_xmr_dispute(_order_id uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _reason_clean text:=btrim(coalesce(_reason,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  PERFORM public.process_test_xmr_order_deadlines();
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.buyer_id<>auth.uid() THEN RAISE EXCEPTION 'Buyer access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'escrow' OR _order.extension_count<>2 THEN RAISE EXCEPTION 'A dispute is available only after both extensions.' USING ERRCODE='P0001'; END IF;
  IF length(_reason_clean)<10 OR length(_reason_clean)>2000 THEN RAISE EXCEPTION 'Explain the non-delivery in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_orders SET status='disputed',disputed_at=now(),dispute_reason=_reason_clean WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'dispute_opened','escrow','disputed');
END $$;
REVOKE ALL ON FUNCTION public.open_test_xmr_dispute(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_test_xmr_dispute(uuid,text) TO authenticated;