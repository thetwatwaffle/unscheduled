CREATE OR REPLACE FUNCTION public.resolve_test_xmr_dispute(_order_id uuid,_winner text,_resolution text,_admin_id uuid)
RETURNS TABLE(loser_id uuid,loss_count integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _vendor_user uuid; _loser uuid; _count integer; _resolution_clean text:=btrim(coalesce(_resolution,''));
BEGIN
  IF _admin_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_admin_id AND role='admin') THEN RAISE EXCEPTION 'Admin access required.' USING ERRCODE='P0001'; END IF;
  IF _winner NOT IN ('buyer','vendor') OR length(_resolution_clean)<10 OR length(_resolution_clean)>2000 THEN RAISE EXCEPTION 'Choose a winner and explain the decision in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'test_xmr' OR _order.status<>'disputed' THEN RAISE EXCEPTION 'This order is not awaiting dispute review.' USING ERRCODE='P0001'; END IF;
  SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
  IF _vendor_user IS NULL THEN RAISE EXCEPTION 'The vendor account no longer exists.' USING ERRCODE='P0001'; END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.resolve_test_xmr_dispute(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_test_xmr_dispute(uuid,text,text,uuid) TO service_role;