ALTER TABLE public.market_orders
  ADD COLUMN disputed_at timestamptz,
  ADD COLUMN dispute_reason text,
  ADD COLUMN dispute_resolved_at timestamptz,
  ADD COLUMN dispute_resolved_by uuid,
  ADD COLUMN dispute_winner text;

ALTER TABLE public.market_orders DROP CONSTRAINT market_orders_status_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_status_check CHECK (status IN ('manual','pending','accepted','escrow','disputed','completed','rejected','cancelled'));
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_dispute_winner_check CHECK (dispute_winner IS NULL OR dispute_winner IN ('buyer','vendor'));

CREATE TABLE public.market_dispute_losses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE,
  loser_id uuid NOT NULL,
  winner_side text NOT NULL CHECK (winner_side IN ('buyer','vendor')),
  reason text NOT NULL,
  decided_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_dispute_losses_loser_idx ON public.market_dispute_losses (loser_id,created_at);
GRANT SELECT ON public.market_dispute_losses TO authenticated;
GRANT ALL ON public.market_dispute_losses TO service_role;
ALTER TABLE public.market_dispute_losses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their own dispute losses" ON public.market_dispute_losses FOR SELECT TO authenticated USING (loser_id=auth.uid());
CREATE POLICY "Admins and moderators read dispute losses" ON public.market_dispute_losses FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator'));
CREATE POLICY "Active sessions only" ON public.market_dispute_losses AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE POLICY "Admins read all market orders" ON public.market_orders FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins read all order events" ON public.market_order_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.submit_test_xmr_shipment(_order_id uuid,_evidence_text text,_evidence_path text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _text text:=btrim(coalesce(_evidence_text,'')); _path text:=nullif(btrim(coalesce(_evidence_path,'')),'');
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR NOT public.owns_vendor(_order.vendor_id) THEN RAISE EXCEPTION 'Vendor access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'Only accepted orders can submit shipping evidence.' USING ERRCODE='P0001'; END IF;
  IF length(_text)<3 OR length(_text)>2000 THEN RAISE EXCEPTION 'Add shipment details between 3 and 2000 characters.' USING ERRCODE='P0001'; END IF;
  IF _path IS NOT NULL AND (
    split_part(_path,'/',1)<>auth.uid()::text OR split_part(_path,'/',2)<>_order_id::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='order-shipping' AND name=_path)
  ) THEN RAISE EXCEPTION 'Upload the shipping evidence before submitting.' USING ERRCODE='P0001'; END IF;
  INSERT INTO public.market_order_shipments(order_id,evidence_text,evidence_path,submitted_by,submitted_at,late_submission,review_status,reviewed_by,reviewed_at,review_note)
  VALUES (_order.id,_text,_path,auth.uid(),now(),now()>_order.shipping_deadline,'pending',NULL,NULL,'')
  ON CONFLICT(order_id) DO UPDATE SET evidence_text=EXCLUDED.evidence_text,evidence_path=EXCLUDED.evidence_path,submitted_by=EXCLUDED.submitted_by,submitted_at=EXCLUDED.submitted_at,late_submission=EXCLUDED.late_submission,review_status='pending',reviewed_by=NULL,reviewed_at=NULL,review_note='';
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES (_order.id,auth.uid(),'shipping_submitted','accepted','accepted',jsonb_build_object('late',now()>_order.shipping_deadline));
END $$;

CREATE OR REPLACE FUNCTION public.open_test_xmr_dispute(_order_id uuid,_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _reason_clean text:=btrim(coalesce(_reason,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.buyer_id<>auth.uid() THEN RAISE EXCEPTION 'Buyer access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'escrow' OR _order.extension_count<>2 THEN RAISE EXCEPTION 'A dispute is available only after both extensions.' USING ERRCODE='P0001'; END IF;
  IF length(_reason_clean)<10 OR length(_reason_clean)>2000 THEN RAISE EXCEPTION 'Explain the non-delivery in 10 to 2000 characters.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_orders SET status='disputed',disputed_at=now(),dispute_reason=_reason_clean WHERE id=_order.id;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'dispute_opened','escrow','disputed');
END $$;
REVOKE ALL ON FUNCTION public.open_test_xmr_dispute(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_test_xmr_dispute(uuid,text) TO authenticated;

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
  SELECT count(*)::integer INTO _count FROM public.market_dispute_losses WHERE loser_id=_loser;
  IF _count>=3 THEN
    INSERT INTO public.account_restrictions(user_id,banned_at,invalid_before,acted_by) VALUES(_loser,now(),now(),_admin_id)
    ON CONFLICT(user_id) DO UPDATE SET banned_at=coalesce(public.account_restrictions.banned_at,now()),invalid_before=now(),acted_by=_admin_id;
  END IF;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES(_order.id,_admin_id,'dispute_resolved','disputed','completed',jsonb_build_object('winner',_winner,'loss_count',_count));
  RETURN QUERY SELECT _loser,_count;
END $$;
REVOKE ALL ON FUNCTION public.resolve_test_xmr_dispute(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_test_xmr_dispute(uuid,text,text,uuid) TO service_role;
