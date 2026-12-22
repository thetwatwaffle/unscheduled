ALTER TABLE public.market_orders ADD COLUMN IF NOT EXISTS shipped_at timestamptz;

ALTER TABLE public.market_orders DROP CONSTRAINT market_orders_status_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_status_check CHECK (status = ANY (ARRAY['manual','funding','pending','accepted','shipped','escrow','disputed','finalizing','refunding','completed','rejected','cancelled']));

ALTER TABLE public.market_orders DROP CONSTRAINT market_orders_workflow_fields_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_workflow_fields_check CHECK (
  (workflow = 'manual' AND status = ANY (ARRAY['manual','pending','accepted','shipped','disputed','completed','rejected','cancelled']) AND xmr_atomic IS NULL)
  OR (workflow = ANY (ARRAY['test_xmr','mainnet_xmr']) AND status NOT IN ('manual','shipped') AND xmr_atomic IS NOT NULL AND xmr_rate_usd_cents > 0));

-- New direct-payment orders wait for the vendor; website-XMR checkouts always set their own status.
ALTER TABLE public.market_orders ALTER COLUMN status SET DEFAULT 'pending';

CREATE OR REPLACE FUNCTION public.log_manual_order_placed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  BEGIN
    INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details)
    VALUES (NEW.id,NEW.buyer_id,'manual_order_placed',NULL,NEW.status,'{}'::jsonb);
  EXCEPTION WHEN OTHERS THEN NULL; -- history must never stop a checkout
  END;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.log_manual_order_placed() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER log_manual_order_placed AFTER INSERT ON public.market_orders
FOR EACH ROW WHEN (NEW.workflow = 'manual') EXECUTE FUNCTION public.log_manual_order_placed();

CREATE OR REPLACE FUNCTION public.advance_manual_order(_order_id uuid, _action text, _note text DEFAULT '')
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _o public.market_orders%ROWTYPE; _uid uuid := auth.uid();
  _buyer boolean; _vendor boolean; _admin boolean;
  _why text := btrim(coalesce(_note,'')); _to text; _kind text;
BEGIN
  IF _uid IS NULL OR NOT public.member_session_active() OR NOT public.member_device_access() THEN
    RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _o FROM public.market_orders WHERE id=_order_id AND workflow='manual' FOR UPDATE;
  _buyer := _o.buyer_id = _uid;
  _vendor := _o.id IS NOT NULL AND public.owns_vendor(_o.vendor_id);
  _admin := public.has_role(_uid,'admin');
  IF _o.id IS NULL OR NOT (_buyer OR _vendor OR _admin) THEN RAISE EXCEPTION 'Order not found.' USING ERRCODE='P0001'; END IF;
  IF length(_why) > 1000 THEN RAISE EXCEPTION 'Keep the note under 1,000 characters.' USING ERRCODE='P0001'; END IF;

  IF _action = 'accept' THEN
    IF NOT _vendor OR _o.status <> 'pending' THEN RAISE EXCEPTION 'Only the vendor can accept a pending order.' USING ERRCODE='P0001'; END IF;
    _to := 'accepted'; _kind := 'vendor_accepted';
    UPDATE public.market_orders SET status=_to, accepted_at=now() WHERE id=_o.id;
  ELSIF _action = 'reject' THEN
    IF NOT _vendor OR _o.status <> 'pending' THEN RAISE EXCEPTION 'Only the vendor can reject a pending order.' USING ERRCODE='P0001'; END IF;
    _to := 'rejected'; _kind := 'manual_vendor_rejected';
    UPDATE public.market_orders SET status=_to, closed_at=now(),
      close_reason='Rejected by the vendor'||CASE WHEN _why<>'' THEN ': '||_why ELSE '' END WHERE id=_o.id;
  ELSIF _action = 'ship' THEN
    IF NOT _vendor OR _o.status <> 'accepted' THEN RAISE EXCEPTION 'Only the vendor can mark an accepted order as shipped.' USING ERRCODE='P0001'; END IF;
    _to := 'shipped'; _kind := 'manual_shipped';
    UPDATE public.market_orders SET status=_to, shipped_at=now() WHERE id=_o.id;
  ELSIF _action = 'delivered' THEN
    IF NOT _buyer OR _o.status NOT IN ('shipped','disputed') THEN RAISE EXCEPTION 'Only the buyer can mark a shipped order as delivered.' USING ERRCODE='P0001'; END IF;
    _to := 'completed'; _kind := 'manual_delivered';
    UPDATE public.market_orders SET status=_to, completed_at=now(),
      dispute_resolved_at=CASE WHEN _o.status='disputed' THEN now() ELSE dispute_resolved_at END,
      close_reason=CASE WHEN _o.status='disputed' THEN 'The buyer marked the order delivered and closed the dispute' ELSE close_reason END
      WHERE id=_o.id;
  ELSIF _action = 'dispute' THEN
    IF NOT _buyer OR _o.status <> 'shipped' THEN RAISE EXCEPTION 'Only the buyer can dispute a shipped order.' USING ERRCODE='P0001'; END IF;
    IF length(_why) < 10 THEN RAISE EXCEPTION 'Describe the problem in at least 10 characters.' USING ERRCODE='P0001'; END IF;
    _to := 'disputed'; _kind := 'manual_dispute_opened';
    UPDATE public.market_orders SET status=_to, disputed_at=now(), dispute_reason=_why WHERE id=_o.id;
  ELSIF _action = 'settle' THEN
    IF NOT _admin OR _o.status <> 'disputed' THEN RAISE EXCEPTION 'Only an admin can settle an open dispute.' USING ERRCODE='P0001'; END IF;
    IF _buyer OR _vendor THEN RAISE EXCEPTION 'Another admin must settle a dispute on your own order.' USING ERRCODE='P0001'; END IF;
    IF length(_why) < 3 THEN RAISE EXCEPTION 'Add a short note on how it was settled.' USING ERRCODE='P0001'; END IF;
    _to := 'completed'; _kind := 'manual_dispute_settled';
    UPDATE public.market_orders SET status=_to, completed_at=now(), dispute_resolved_at=now(), dispute_resolved_by=_uid,
      close_reason='Dispute settled by an admin: '||_why WHERE id=_o.id;
  ELSE
    RAISE EXCEPTION 'Unknown order step.' USING ERRCODE='P0001';
  END IF;

  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details)
  VALUES (_o.id,_uid,_kind,_o.status,_to,'{}'::jsonb);
  RETURN _to;
END $$;
REVOKE EXECUTE ON FUNCTION public.advance_manual_order(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_manual_order(uuid,text,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.cancel_market_order(_order_id uuid, _reason text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    IF NOT (_order.status IN ('manual','pending','accepted') OR (_staff AND _order.status IN ('shipped','disputed'))) THEN
      RAISE EXCEPTION 'This order can no longer be cancelled.' USING ERRCODE='P0001'; END IF;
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
END $function$;