CREATE TABLE public.monero_mainnet_accounts (
  user_id uuid PRIMARY KEY,
  network text NOT NULL DEFAULT 'mainnet' CHECK (network = 'mainnet'),
  address text NOT NULL UNIQUE,
  wallet_address text NOT NULL,
  address_index integer NOT NULL CHECK (address_index > 0),
  last_checked_at timestamptz,
  chain_height bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (wallet_address, address_index)
);
GRANT SELECT ON public.monero_mainnet_accounts TO authenticated;
GRANT ALL ON public.monero_mainnet_accounts TO service_role;
ALTER TABLE public.monero_mainnet_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read mainnet addresses" ON public.monero_mainnet_accounts FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active mainnet account sessions" ON public.monero_mainnet_accounts AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE TABLE public.monero_mainnet_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.monero_mainnet_accounts(user_id),
  txid text NOT NULL CHECK (txid ~ '^[a-f0-9]{64}$'),
  amount_atomic text NOT NULL CHECK (amount_atomic ~ '^[0-9]{1,30}$'),
  confirmations integer NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  status text NOT NULL CHECK (status IN ('pending','confirming','confirmed','locked','orphaned','failed')),
  block_height bigint NOT NULL DEFAULT 0,
  unlock_time text NOT NULL DEFAULT '0' CHECK (unlock_time ~ '^[0-9]{1,30}$'),
  observed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, txid)
);
GRANT SELECT ON public.monero_mainnet_deposits TO authenticated;
GRANT ALL ON public.monero_mainnet_deposits TO service_role;
ALTER TABLE public.monero_mainnet_deposits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read mainnet deposits" ON public.monero_mainnet_deposits FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active mainnet deposit sessions" ON public.monero_mainnet_deposits AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE TABLE public.monero_mainnet_request_limits (
  user_id uuid PRIMARY KEY,
  window_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
GRANT ALL ON public.monero_mainnet_request_limits TO service_role;
ALTER TABLE public.monero_mainnet_request_limits ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.market_xmr_transfers (
  operation_id uuid PRIMARY KEY,
  order_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('funding','escrow','refund','payout','dispute_refund','dispute_payout','withdrawal')),
  source_wallet text NOT NULL CHECK (source_wallet IN ('member','market','escrow')),
  source_user_id uuid,
  destination_address text NOT NULL,
  amount_atomic text NOT NULL CHECK (amount_atomic ~ '^[0-9]{1,30}$'),
  fee_atomic text CHECK (fee_atomic IS NULL OR fee_atomic ~ '^[0-9]{1,30}$'),
  recipient_amount_atomic text CHECK (recipient_amount_atomic IS NULL OR recipient_amount_atomic ~ '^[0-9]{1,30}$'),
  fee_policy text NOT NULL CHECK (fee_policy IN ('buyer','vendor','split')),
  subtract_fee_from_output boolean NOT NULL,
  state text NOT NULL DEFAULT 'preparing' CHECK (state IN ('preparing','prepared','relayed','confirmed')),
  txid text CHECK (txid IS NULL OR txid ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  relayed_at timestamptz,
  UNIQUE (order_id, kind)
);
GRANT SELECT ON public.market_xmr_transfers TO authenticated;
GRANT ALL ON public.market_xmr_transfers TO service_role;
ALTER TABLE public.market_xmr_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants read XMR transfers" ON public.market_xmr_transfers FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.market_orders o WHERE o.id = order_id AND (o.buyer_id = auth.uid() OR public.owns_vendor(o.vendor_id)))
  OR public.has_role(auth.uid(), 'admin')
);
CREATE POLICY "Active XMR transfer sessions" ON public.market_xmr_transfers AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE TABLE public.mainnet_xmr_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid,
  operation_id uuid UNIQUE,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('order_debit','withdrawal','adjustment')),
  delta_atomic text NOT NULL CHECK (delta_atomic ~ '^-?[0-9]{1,30}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX mainnet_xmr_ledger_order_debit_idx ON public.mainnet_xmr_ledger (order_id, user_id, kind) WHERE kind = 'order_debit';
GRANT SELECT ON public.mainnet_xmr_ledger TO authenticated;
GRANT ALL ON public.mainnet_xmr_ledger TO service_role;
ALTER TABLE public.mainnet_xmr_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their mainnet ledger" ON public.mainnet_xmr_ledger FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active mainnet ledger sessions" ON public.mainnet_xmr_ledger AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE OR REPLACE FUNCTION public.reconcile_monero_mainnet_deposits(_user_id uuid, _wallet_address text, _height bigint, _observed_at timestamptz, _deposits jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.monero_mainnet_accounts; d jsonb;
BEGIN
  SELECT * INTO a FROM public.monero_mainnet_accounts WHERE user_id = _user_id FOR UPDATE;
  IF NOT FOUND OR a.wallet_address <> _wallet_address THEN RAISE EXCEPTION 'Mainnet wallet mismatch'; END IF;
  IF a.last_checked_at IS NOT NULL AND a.last_checked_at >= _observed_at THEN RETURN false; END IF;
  IF jsonb_typeof(_deposits) <> 'array' OR jsonb_array_length(_deposits) > 10000 THEN RAISE EXCEPTION 'Invalid deposit snapshot'; END IF;
  UPDATE public.monero_mainnet_deposits SET status='orphaned', confirmations=0, observed_at=_observed_at WHERE user_id=_user_id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_deposits) e WHERE e->>'txid'=txid);
  FOR d IN SELECT * FROM jsonb_array_elements(_deposits) LOOP
    INSERT INTO public.monero_mainnet_deposits(user_id,txid,amount_atomic,confirmations,status,block_height,unlock_time,observed_at)
    VALUES(_user_id,d->>'txid',d->>'amount_atomic',(d->>'confirmations')::integer,d->>'status',(d->>'block_height')::bigint,d->>'unlock_time',_observed_at)
    ON CONFLICT(user_id,txid) DO UPDATE SET amount_atomic=EXCLUDED.amount_atomic,confirmations=EXCLUDED.confirmations,status=EXCLUDED.status,block_height=EXCLUDED.block_height,unlock_time=EXCLUDED.unlock_time,observed_at=EXCLUDED.observed_at;
  END LOOP;
  UPDATE public.monero_mainnet_accounts SET chain_height=_height,last_checked_at=_observed_at WHERE user_id=_user_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_monero_mainnet_deposits(uuid,text,bigint,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_monero_mainnet_deposits(uuid,text,bigint,timestamptz,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.allow_monero_mainnet_request(_user_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
  INSERT INTO public.monero_mainnet_request_limits(user_id,attempts) VALUES(_user_id,1)
  ON CONFLICT(user_id) DO UPDATE SET attempts=CASE WHEN monero_mainnet_request_limits.window_at < now()-interval '10 minutes' THEN 1 ELSE monero_mainnet_request_limits.attempts+1 END, window_at=CASE WHEN monero_mainnet_request_limits.window_at < now()-interval '10 minutes' THEN now() ELSE monero_mainnet_request_limits.window_at END RETURNING attempts INTO n;
  RETURN n <= 30;
END $$;
REVOKE ALL ON FUNCTION public.allow_monero_mainnet_request(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.allow_monero_mainnet_request(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.get_mainnet_xmr_balance() RETURNS TABLE(available_atomic text,market_hold_atomic text,escrow_hold_atomic text) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _available numeric; _market numeric; _escrow numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  IF NOT public.member_has_feature_access(auth.uid(), 'escrow') THEN RAISE EXCEPTION 'Your membership does not include XMR escrow.' USING ERRCODE='P0001'; END IF;
  SELECT coalesce((SELECT sum(d.amount_atomic::numeric) FROM public.monero_mainnet_deposits d WHERE d.user_id=auth.uid() AND d.status='confirmed'),0)
       + coalesce((SELECT sum(l.delta_atomic::numeric) FROM public.mainnet_xmr_ledger l WHERE l.user_id=auth.uid()),0) INTO _available;
  SELECT coalesce(sum(xmr_atomic::numeric),0) INTO _market FROM public.market_orders WHERE buyer_id=auth.uid() AND workflow='mainnet_xmr' AND status IN ('funding','pending','accepted','refunding');
  SELECT coalesce(sum(xmr_atomic::numeric),0) INTO _escrow FROM public.market_orders WHERE buyer_id=auth.uid() AND workflow='mainnet_xmr' AND status IN ('escrow','disputed','finalizing');
  RETURN QUERY SELECT _available::text,_market::text,_escrow::text;
END $$;
REVOKE ALL ON FUNCTION public.get_mainnet_xmr_balance() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_mainnet_xmr_balance() TO authenticated;

ALTER TABLE public.market_orders DROP CONSTRAINT market_orders_workflow_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_workflow_check CHECK (workflow IN ('manual','test_xmr','mainnet_xmr'));
ALTER TABLE public.market_orders DROP CONSTRAINT market_orders_status_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_status_check CHECK (status IN ('manual','funding','pending','accepted','escrow','disputed','finalizing','refunding','completed','rejected','cancelled'));
ALTER TABLE public.market_orders DROP CONSTRAINT market_orders_workflow_fields_check;
ALTER TABLE public.market_orders ADD CONSTRAINT market_orders_workflow_fields_check CHECK (
  (workflow = 'manual' AND status = 'manual' AND xmr_atomic IS NULL)
  OR (workflow IN ('test_xmr','mainnet_xmr') AND status <> 'manual' AND xmr_atomic IS NOT NULL AND xmr_rate_usd_cents > 0)
);
ALTER TABLE public.market_orders
  ADD COLUMN buyer_refund_address text,
  ADD COLUMN vendor_payout_address text,
  ADD COLUMN network_fee_policy text CHECK (network_fee_policy IS NULL OR network_fee_policy IN ('buyer','vendor','split'));

CREATE POLICY "Shipping reviewers read mainnet workflow" ON public.market_orders FOR SELECT TO authenticated USING (
  workflow = 'mainnet_xmr' AND status IN ('accepted','escrow','disputed','finalizing') AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'moderator'))
);
CREATE POLICY "Vendors upload mainnet shipping evidence" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'order-shipping' AND public.member_session_active() AND split_part(storage.objects.name,'/',1) = auth.uid()::text
  AND EXISTS (SELECT 1 FROM public.market_orders o JOIN public.vendors v ON v.id = o.vendor_id WHERE o.id = split_part(storage.objects.name,'/',2)::uuid AND o.workflow = 'mainnet_xmr' AND o.status = 'accepted' AND v.user_id = auth.uid())
);

CREATE OR REPLACE FUNCTION public.enforce_market_order_access() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND (NOT public.member_has_feature_access(auth.uid(), 'market') OR NOT public.member_has_feature_access(auth.uid(), 'orders')) THEN
    RAISE EXCEPTION 'Your membership does not include market orders.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.workflow IN ('test_xmr','mainnet_xmr') AND auth.uid() IS NOT NULL AND NOT public.member_has_feature_access(auth.uid(), 'escrow') THEN
    RAISE EXCEPTION 'Your membership does not include website-XMR checkout.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;