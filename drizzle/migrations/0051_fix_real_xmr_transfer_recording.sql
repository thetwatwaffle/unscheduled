CREATE POLICY "Moderators read mainnet shipping transfers" ON public.market_xmr_transfers FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'moderator') AND EXISTS (
    SELECT 1 FROM public.market_orders o WHERE o.id=order_id AND o.workflow='mainnet_xmr' AND o.status IN ('accepted','escrow','disputed','finalizing')
  )
);

CREATE OR REPLACE FUNCTION public.record_mainnet_transfer(_operation_id uuid,_txid text,_fee_atomic text,_relayed boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _transfer public.market_xmr_transfers%ROWTYPE; _recipient numeric; _reserve_recipient numeric;
BEGIN
  SELECT * INTO _transfer FROM public.market_xmr_transfers WHERE operation_id=_operation_id FOR UPDATE;
  IF _transfer.operation_id IS NULL OR _transfer.state='confirmed' THEN RAISE EXCEPTION 'Transfer cannot be updated.' USING ERRCODE='P0001'; END IF;
  IF _transfer.state='relayed' AND NOT _relayed THEN RETURN; END IF;
  IF _txid !~ '^[a-f0-9]{64}$' OR _fee_atomic !~ '^[0-9]{1,30}$' OR _fee_atomic::numeric<=0 OR _fee_atomic::numeric>_transfer.max_fee_atomic::numeric THEN RAISE EXCEPTION 'Invalid prepared transfer evidence.' USING ERRCODE='P0001'; END IF;
  IF _transfer.txid IS NOT NULL AND (_transfer.txid<>_txid OR _transfer.fee_atomic<>_fee_atomic) THEN RAISE EXCEPTION 'A different transaction cannot replace the prepared transfer.' USING ERRCODE='P0001'; END IF;
  IF _transfer.kind IN ('payout','dispute_payout') THEN
    _recipient:=_transfer.amount_atomic::numeric; _reserve_recipient:=_transfer.reserve_return_amount_atomic::numeric-_fee_atomic::numeric;
    IF _reserve_recipient<=0 THEN RAISE EXCEPTION 'The reserve return cannot cover its network fee.' USING ERRCODE='P0001'; END IF;
  ELSE
    _recipient:=_transfer.amount_atomic::numeric-_fee_atomic::numeric; _reserve_recipient:=NULL;
    IF _recipient<=0 THEN RAISE EXCEPTION 'The transfer cannot cover its network fee.' USING ERRCODE='P0001'; END IF;
  END IF;
  UPDATE public.market_xmr_transfers SET txid=_txid,fee_atomic=_fee_atomic,recipient_amount_atomic=_recipient::text,reserve_recipient_amount_atomic=_reserve_recipient::text,
    state=CASE WHEN _relayed THEN 'relayed' ELSE 'prepared' END,relayed_at=CASE WHEN _relayed THEN coalesce(relayed_at,now()) ELSE relayed_at END,updated_at=now() WHERE operation_id=_operation_id;
  IF _relayed AND _transfer.state IN ('preparing','prepared') THEN INSERT INTO public.market_order_events(order_id,kind,from_status,to_status,details)
    SELECT o.id,'mainnet_transfer_relayed',o.status,o.status,jsonb_build_object('operation_id',_operation_id,'txid',_txid,'fee_atomic',_fee_atomic) FROM public.market_orders o WHERE o.id=_transfer.order_id; END IF;
END $$;
REVOKE ALL ON FUNCTION public.record_mainnet_transfer(uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_mainnet_transfer(uuid,text,text,boolean) TO service_role;
