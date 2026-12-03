ALTER TABLE public.market_orders
  ADD COLUMN workflow text NOT NULL DEFAULT 'manual',
  ADD COLUMN status text NOT NULL DEFAULT 'manual',
  ADD COLUMN xmr_atomic text,
  ADD COLUMN xmr_rate_usd_cents bigint,
  ADD COLUMN accept_deadline timestamptz,
  ADD COLUMN accepted_at timestamptz,
  ADD COLUMN shipping_deadline timestamptz,
  ADD COLUMN escrow_at timestamptz,
  ADD COLUMN finalize_at timestamptz,
  ADD COLUMN extension_count integer NOT NULL DEFAULT 0,
  ADD COLUMN last_extended_at timestamptz,
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN closed_at timestamptz,
  ADD COLUMN close_reason text;

ALTER TABLE public.market_orders
  ADD CONSTRAINT market_orders_workflow_check CHECK (workflow IN ('manual','test_xmr')),
  ADD CONSTRAINT market_orders_status_check CHECK (status IN ('manual','pending','accepted','escrow','completed','rejected','cancelled')),
  ADD CONSTRAINT market_orders_xmr_atomic_check CHECK (xmr_atomic IS NULL OR xmr_atomic ~ '^[0-9]{1,30}$'),
  ADD CONSTRAINT market_orders_extension_count_check CHECK (extension_count BETWEEN 0 AND 2),
  ADD CONSTRAINT market_orders_workflow_fields_check CHECK (
    (workflow = 'manual' AND status = 'manual' AND xmr_atomic IS NULL)
    OR (workflow = 'test_xmr' AND status <> 'manual' AND xmr_atomic IS NOT NULL AND xmr_rate_usd_cents > 0)
  );

CREATE INDEX market_orders_deadlines_idx ON public.market_orders (status, accept_deadline, finalize_at) WHERE workflow = 'test_xmr';

CREATE TABLE public.market_xmr_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.market_orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('order_debit','order_refund','vendor_credit')),
  delta_atomic text NOT NULL CHECK (delta_atomic ~ '^-?[0-9]{1,30}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, kind, user_id)
);
GRANT SELECT ON public.market_xmr_ledger TO authenticated;
GRANT ALL ON public.market_xmr_ledger TO service_role;
ALTER TABLE public.market_xmr_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their own XMR ledger" ON public.market_xmr_ledger FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active sessions only" ON public.market_xmr_ledger AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE TABLE public.market_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.market_orders(id) ON DELETE CASCADE,
  actor_id uuid,
  kind text NOT NULL,
  from_status text,
  to_status text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_order_events_order_idx ON public.market_order_events (order_id, created_at);
GRANT SELECT ON public.market_order_events TO authenticated;
GRANT ALL ON public.market_order_events TO service_role;
ALTER TABLE public.market_order_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants read order events" ON public.market_order_events FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.market_orders o WHERE o.id = order_id AND (o.buyer_id = auth.uid() OR public.owns_vendor(o.vendor_id)))
);
CREATE POLICY "Active sessions only" ON public.market_order_events AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE TABLE public.market_order_shipments (
  order_id uuid PRIMARY KEY REFERENCES public.market_orders(id) ON DELETE CASCADE,
  evidence_text text NOT NULL,
  evidence_path text,
  submitted_by uuid NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  late_submission boolean NOT NULL DEFAULT false,
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','approved','rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text NOT NULL DEFAULT ''
);
GRANT SELECT ON public.market_order_shipments TO authenticated;
GRANT ALL ON public.market_order_shipments TO service_role;
ALTER TABLE public.market_order_shipments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Vendors read their shipping submissions" ON public.market_order_shipments FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.market_orders o JOIN public.vendors v ON v.id = o.vendor_id WHERE o.id = order_id AND v.user_id = auth.uid())
);
CREATE POLICY "Admins and moderators read shipping submissions" ON public.market_order_shipments FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator')
);
CREATE POLICY "Active sessions only" ON public.market_order_shipments AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE POLICY "Shipping reviewers read active order workflow" ON public.market_orders FOR SELECT TO authenticated USING (
  workflow = 'test_xmr' AND status IN ('accepted','escrow') AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator'))
);

CREATE POLICY "Vendors upload private shipping evidence" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'order-shipping'
  AND public.member_session_active()
  AND split_part(storage.objects.name,'/',1) = auth.uid()::text
  AND EXISTS (
    SELECT 1 FROM public.market_orders o JOIN public.vendors v ON v.id = o.vendor_id
    WHERE o.id = split_part(storage.objects.name,'/',2)::uuid AND o.workflow = 'test_xmr' AND o.status = 'accepted' AND v.user_id = auth.uid()
  )
);
CREATE POLICY "Vendors and reviewers read private shipping evidence" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'order-shipping'
  AND public.member_session_active()
  AND EXISTS (
    SELECT 1 FROM public.market_orders o JOIN public.vendors v ON v.id = o.vendor_id
    WHERE o.id = split_part(storage.objects.name,'/',2)::uuid
      AND (v.user_id = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator'))
  )
);

CREATE OR REPLACE FUNCTION public.place_test_xmr_order(
  _request_id uuid, _buyer_id uuid, _vendor_id uuid, _recipient_name text, _shipping_address text, _xmr_rate_usd_cents bigint
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _existing uuid;
  _vendor record;
  _items jsonb;
  _items_cents integer;
  _name text := btrim(coalesce(_recipient_name,''));
  _addr text := btrim(coalesce(_shipping_address,''));
  _id uuid;
  _xmr numeric;
  _available numeric;
  _address_index integer;
BEGIN
  IF _buyer_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _buyer_id) THEN RAISE EXCEPTION 'Buyer account not found.' USING ERRCODE = 'P0001'; END IF;
  SELECT id INTO _existing FROM public.market_orders WHERE request_id = _request_id AND buyer_id = _buyer_id;
  IF _existing IS NOT NULL THEN RETURN _existing; END IF;
  SELECT id,user_id,shipping_cents INTO _vendor FROM public.vendors WHERE id = _vendor_id;
  IF _vendor.id IS NULL THEN RAISE EXCEPTION 'This store is no longer available.' USING ERRCODE = 'P0001'; END IF;
  IF _vendor.user_id = _buyer_id THEN RAISE EXCEPTION 'You cannot order from your own store.' USING ERRCODE = 'P0001'; END IF;
  IF _xmr_rate_usd_cents IS NULL OR _xmr_rate_usd_cents < 100 OR _xmr_rate_usd_cents > 100000000 THEN RAISE EXCEPTION 'The test-XMR quote is unavailable. Please retry.' USING ERRCODE = 'P0001'; END IF;
  IF length(_name) < 1 OR length(_name) > 120 THEN RAISE EXCEPTION 'Enter the name for the shipping label.' USING ERRCODE = 'P0001'; END IF;
  IF length(_addr) < 5 OR length(_addr) > 600 THEN RAISE EXCEPTION 'Enter the full shipping address.' USING ERRCODE = 'P0001'; END IF;

  SELECT jsonb_agg(jsonb_build_object('product',p.name,'option',o.label,'quantity',c.quantity,'price_cents',o.price_cents) ORDER BY c.created_at),sum(o.price_cents*c.quantity)
    INTO _items,_items_cents
    FROM public.cart_items c JOIN public.product_options o ON o.id=c.option_id JOIN public.products p ON p.id=o.product_id
   WHERE c.user_id=_buyer_id AND p.vendor_id=_vendor_id;
  IF _items IS NULL THEN RAISE EXCEPTION 'Your cart has no items from this store.' USING ERRCODE = 'P0001'; END IF;
  _xmr := ceil((_items_cents + _vendor.shipping_cents) * 1000000000000::numeric / _xmr_rate_usd_cents);

  SELECT address_index INTO _address_index FROM public.monero_testnet_accounts WHERE user_id=_buyer_id FOR UPDATE;
  IF _address_index IS NULL THEN RAISE EXCEPTION 'Create your testnet deposit address and add confirmed test XMR first.' USING ERRCODE = 'P0001'; END IF;
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_testnet_deposits d WHERE d.user_id=_buyer_id AND d.status='confirmed'),0)
       + coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.market_xmr_ledger l WHERE l.user_id=_buyer_id),0)
    INTO _available;
  IF _available < _xmr THEN RAISE EXCEPTION 'Not enough confirmed test XMR for this order.' USING ERRCODE = 'P0001'; END IF;

  INSERT INTO public.market_orders (
    request_id,buyer_id,vendor_id,buyer_username,items,items_cents,shipping_cents,total_cents,payment_method,payment_reference,recipient_name,shipping_address,
    workflow,status,xmr_atomic,xmr_rate_usd_cents,accept_deadline
  ) VALUES (
    _request_id,_buyer_id,_vendor_id,(SELECT username FROM public.profiles WHERE id=_buyer_id),_items,_items_cents,_vendor.shipping_cents,_items_cents+_vendor.shipping_cents,
    'Website test XMR','',_name,_addr,'test_xmr','pending',_xmr::text,_xmr_rate_usd_cents,now()+interval '48 hours'
  ) RETURNING id INTO _id;
  INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_id,_buyer_id,'order_debit',(-_xmr)::text);
  INSERT INTO public.market_order_events(order_id,actor_id,kind,to_status,details) VALUES (_id,_buyer_id,'order_placed','pending',jsonb_build_object('xmr_atomic',_xmr::text));
  DELETE FROM public.cart_items c USING public.product_options o,public.products p WHERE c.user_id=_buyer_id AND o.id=c.option_id AND p.id=o.product_id AND p.vendor_id=_vendor_id;
  RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.place_test_xmr_order(uuid,uuid,uuid,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.place_test_xmr_order(uuid,uuid,uuid,text,text,bigint) TO service_role;

CREATE OR REPLACE FUNCTION public.process_test_xmr_order_deadlines() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _count integer := 0; _vendor_user uuid;
BEGIN
  FOR _order IN
    SELECT * FROM public.market_orders
    WHERE workflow='test_xmr' AND ((status='pending' AND accept_deadline<=now()) OR (status='escrow' AND finalize_at<=now()))
    ORDER BY created_at FOR UPDATE SKIP LOCKED
  LOOP
    IF _order.status='pending' THEN
      UPDATE public.market_orders SET status='cancelled',closed_at=now(),close_reason='Vendor acceptance expired after 48 hours' WHERE id=_order.id;
      INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_order.buyer_id,'order_refund',_order.xmr_atomic) ON CONFLICT DO NOTHING;
      INSERT INTO public.market_order_events(order_id,kind,from_status,to_status) VALUES (_order.id,'acceptance_expired','pending','cancelled');
    ELSE
      SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
      UPDATE public.market_orders SET status='completed',completed_at=now() WHERE id=_order.id;
      INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_vendor_user,'vendor_credit',_order.xmr_atomic) ON CONFLICT DO NOTHING;
      INSERT INTO public.market_order_events(order_id,kind,from_status,to_status) VALUES (_order.id,'auto_finalized','escrow','completed');
    END IF;
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END $$;
REVOKE ALL ON FUNCTION public.process_test_xmr_order_deadlines() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.process_test_xmr_order_deadlines() TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.respond_test_xmr_order(_order_id uuid,_accept boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  PERFORM public.process_test_xmr_order_deadlines();
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR NOT public.owns_vendor(_order.vendor_id) THEN RAISE EXCEPTION 'Vendor access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'pending' THEN RAISE EXCEPTION 'This order is no longer pending.' USING ERRCODE='P0001'; END IF;
  IF _accept THEN
    UPDATE public.market_orders SET status='accepted',accepted_at=now(),shipping_deadline=now()+interval '72 hours' WHERE id=_order.id;
    INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'vendor_accepted','pending','accepted');
    RETURN 'accepted';
  END IF;
  UPDATE public.market_orders SET status='rejected',closed_at=now(),close_reason='Rejected by vendor' WHERE id=_order.id;
  INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_order.buyer_id,'order_refund',_order.xmr_atomic) ON CONFLICT DO NOTHING;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'vendor_rejected','pending','rejected');
  RETURN 'rejected';
END $$;
REVOKE ALL ON FUNCTION public.respond_test_xmr_order(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.respond_test_xmr_order(uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_test_xmr_shipment(_order_id uuid,_evidence_text text,_evidence_path text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _text text:=btrim(coalesce(_evidence_text,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR NOT public.owns_vendor(_order.vendor_id) THEN RAISE EXCEPTION 'Vendor access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'Only accepted orders can submit shipping evidence.' USING ERRCODE='P0001'; END IF;
  IF length(_text)<3 OR length(_text)>2000 THEN RAISE EXCEPTION 'Add shipment details between 3 and 2000 characters.' USING ERRCODE='P0001'; END IF;
  IF _evidence_path IS NOT NULL AND (
    split_part(_evidence_path,'/',1)<>auth.uid()::text OR split_part(_evidence_path,'/',2)<>_order_id::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='order-shipping' AND name=_evidence_path)
  ) THEN RAISE EXCEPTION 'Upload the shipping evidence before submitting.' USING ERRCODE='P0001'; END IF;
  INSERT INTO public.market_order_shipments(order_id,evidence_text,evidence_path,submitted_by,submitted_at,late_submission,review_status,reviewed_by,reviewed_at,review_note)
  VALUES (_order.id,_text,_evidence_path,auth.uid(),now(),now()>_order.shipping_deadline,'pending',NULL,NULL,'')
  ON CONFLICT(order_id) DO UPDATE SET evidence_text=EXCLUDED.evidence_text,evidence_path=EXCLUDED.evidence_path,submitted_by=EXCLUDED.submitted_by,submitted_at=EXCLUDED.submitted_at,late_submission=EXCLUDED.late_submission,review_status='pending',reviewed_by=NULL,reviewed_at=NULL,review_note='';
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES (_order.id,auth.uid(),'shipping_submitted','accepted','accepted',jsonb_build_object('late',now()>_order.shipping_deadline));
END $$;
REVOKE ALL ON FUNCTION public.submit_test_xmr_shipment(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_test_xmr_shipment(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_test_xmr_shipment(_order_id uuid,_approve boolean,_review_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _note text:=btrim(coalesce(_review_note,''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator')) THEN RAISE EXCEPTION 'Admin or moderator access required.' USING ERRCODE='P0001'; END IF;
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.workflow<>'test_xmr' OR _order.status<>'accepted' THEN RAISE EXCEPTION 'This order is not awaiting shipping review.' USING ERRCODE='P0001'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.market_order_shipments WHERE order_id=_order.id) THEN RAISE EXCEPTION 'No shipping evidence has been submitted.' USING ERRCODE='P0001'; END IF;
  IF length(_note)>1000 THEN RAISE EXCEPTION 'Review note is too long.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_order_shipments SET review_status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=now(),review_note=_note WHERE order_id=_order.id;
  IF _approve THEN
    UPDATE public.market_orders SET status='escrow',escrow_at=now(),finalize_at=now()+interval '5 days' WHERE id=_order.id;
    INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'shipping_approved','accepted','escrow');
  ELSE
    INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'shipping_rejected','accepted','accepted');
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.review_test_xmr_shipment(uuid,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_test_xmr_shipment(uuid,boolean,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.extend_test_xmr_order(_order_id uuid) RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _ready timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  PERFORM public.process_test_xmr_order_deadlines();
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.buyer_id<>auth.uid() THEN RAISE EXCEPTION 'Buyer access required.' USING ERRCODE='P0001'; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'escrow' THEN RAISE EXCEPTION 'This order is not in escrow.' USING ERRCODE='P0001'; END IF;
  IF _order.extension_count>=2 THEN RAISE EXCEPTION 'Both order extensions have already been used.' USING ERRCODE='P0001'; END IF;
  _ready := coalesce(_order.last_extended_at,_order.escrow_at)+interval '72 hours';
  IF now()<_ready THEN RAISE EXCEPTION 'The next extension is not available yet.' USING ERRCODE='P0001'; END IF;
  UPDATE public.market_orders SET extension_count=extension_count+1,last_extended_at=now(),finalize_at=finalize_at+interval '10 days' WHERE id=_order.id RETURNING finalize_at INTO _ready;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status,details) VALUES (_order.id,auth.uid(),'finalization_extended','escrow','escrow',jsonb_build_object('extension',_order.extension_count+1,'finalize_at',_ready));
  RETURN _ready;
END $$;
REVOKE ALL ON FUNCTION public.extend_test_xmr_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.extend_test_xmr_order(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.finalize_test_xmr_order(_order_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _order public.market_orders%ROWTYPE; _vendor_user uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  PERFORM public.process_test_xmr_order_deadlines();
  SELECT * INTO _order FROM public.market_orders WHERE id=_order_id FOR UPDATE;
  IF _order.id IS NULL OR _order.buyer_id<>auth.uid() THEN RAISE EXCEPTION 'Buyer access required.' USING ERRCODE='P0001'; END IF;
  IF _order.status='completed' THEN RETURN; END IF;
  IF _order.workflow<>'test_xmr' OR _order.status<>'escrow' THEN RAISE EXCEPTION 'Only an escrow order can be finalized.' USING ERRCODE='P0001'; END IF;
  SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
  UPDATE public.market_orders SET status='completed',completed_at=now() WHERE id=_order.id;
  INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_vendor_user,'vendor_credit',_order.xmr_atomic) ON CONFLICT DO NOTHING;
  INSERT INTO public.market_order_events(order_id,actor_id,kind,from_status,to_status) VALUES (_order.id,auth.uid(),'buyer_finalized','escrow','completed');
END $$;
REVOKE ALL ON FUNCTION public.finalize_test_xmr_order(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finalize_test_xmr_order(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_test_xmr_balance() RETURNS TABLE(available_atomic text,market_hold_atomic text,escrow_hold_atomic text) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _available numeric; _market numeric; _escrow numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_testnet_deposits d WHERE d.user_id=auth.uid() AND d.status='confirmed'),0)
       + coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.market_xmr_ledger l WHERE l.user_id=auth.uid()),0) INTO _available;
  SELECT coalesce(sum(xmr_atomic::numeric),0) INTO _market FROM public.market_orders WHERE buyer_id=auth.uid() AND workflow='test_xmr' AND status IN ('pending','accepted');
  SELECT coalesce(sum(xmr_atomic::numeric),0) INTO _escrow FROM public.market_orders WHERE buyer_id=auth.uid() AND workflow='test_xmr' AND status='escrow';
  RETURN QUERY SELECT _available::text,_market::text,_escrow::text;
END $$;
REVOKE ALL ON FUNCTION public.get_test_xmr_balance() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_test_xmr_balance() TO authenticated;

SELECT cron.schedule('process-test-xmr-order-deadlines','23 * * * *','SELECT public.process_test_xmr_order_deadlines()');
