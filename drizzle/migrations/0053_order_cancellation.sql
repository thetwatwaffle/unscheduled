ALTER TABLE public.market_orders DROP CONSTRAINT market_orders_workflow_fields_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_workflow_fields_check CHECK (
  (workflow = 'manual' AND status IN ('manual','cancelled') AND xmr_atomic IS NULL)
  OR (workflow IN ('test_xmr','mainnet_xmr') AND status <> 'manual' AND xmr_atomic IS NOT NULL AND xmr_rate_usd_cents > 0));

CREATE OR REPLACE FUNCTION public.cancel_market_order(_order_id uuid, _reason text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _order public.market_orders%ROWTYPE; _staff boolean; _buyer boolean; _why text; _label text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  _why := btrim(coalesce(_reason,''));
  IF length(_why) < 3 OR length(_why) > 500 THEN RAISE EXCEPTION 'Give a short reason (3–500 characters).' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL THEN RAISE EXCEPTION 'Order not found.' USING ERRCODE='P0001'; END IF;
  _staff := public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator');
  _buyer := _order.buyer_id = auth.uid();
  IF NOT (_staff OR _buyer) THEN RAISE EXCEPTION 'Only the buyer or an admin or moderator can cancel this order.' USING ERRCODE='P0001'; END IF;
  _label := CASE WHEN _buyer AND NOT _staff THEN 'Cancelled by buyer: ' ELSE 'Cancelled by staff: ' END || _why;

  IF _order.workflow='manual' THEN
    IF _order.status<>'manual' THEN RAISE EXCEPTION 'This order is already closed.' USING ERRCODE='P0001'; END IF;
    UPDATE public.market_orders SET status='cancelled',closed_at=now(),close_reason=_label WHERE id=_order.id;
  ELSIF _order.workflow='test_xmr' THEN
    IF NOT (_order.status IN ('pending','accepted') OR (_staff AND _order.status IN ('escrow','disputed'))) THEN
      RAISE EXCEPTION 'This order can no longer be cancelled.' USING ERRCODE='P0001'; END IF;
    UPDATE public.market_orders SET status='cancelled',closed_at=now(),close_reason=_label WHERE id=_order.id;
    INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_order.buyer_id,'order_refund',_order.xmr_atomic) ON CONFLICT DO NOTHING;
  ELSE
    IF _order.status NOT IN ('pending','accepted') THEN
      RAISE EXCEPTION 'Real-XMR orders can only be cancelled before shipping is approved; use dispute review after that.' USING ERRCODE='P0001'; END IF;
    PERFORM public.create_mainnet_transfer_intent(_order.id,'refund',NULL,'market',NULL,_order.buyer_refund_address,_order.buyer_id);
    UPDATE public.market_orders SET status='refunding',pending_close_status='cancelled',close_reason=_label||' — real-XMR refund is processing' WHERE id=_order.id;
  END IF;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details)
  VALUES (_order.id,auth.uid(),CASE WHEN _buyer AND NOT _staff THEN 'buyer_cancelled' ELSE 'staff_cancelled' END,_order.status,
    CASE WHEN _order.workflow='mainnet_xmr' THEN 'refunding' ELSE 'cancelled' END, jsonb_build_object('reason',_why));
  RETURN 'cancelled';
END $$;
REVOKE ALL ON FUNCTION public.cancel_market_order(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cancel_market_order(uuid,text) TO authenticated;