CREATE TABLE public.monero_testnet_accounts (
 user_id uuid PRIMARY KEY,
 network text NOT NULL DEFAULT 'testnet' CHECK (network = 'testnet'),
 address text NOT NULL UNIQUE,
 wallet_address text NOT NULL,
 address_index integer NOT NULL CHECK (address_index > 0),
 last_checked_at timestamptz,
 chain_height bigint,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (wallet_address, address_index)
);
GRANT SELECT ON public.monero_testnet_accounts TO authenticated;
GRANT ALL ON public.monero_testnet_accounts TO service_role;
ALTER TABLE public.monero_testnet_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read testnet addresses" ON public.monero_testnet_accounts FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active testnet sessions" ON public.monero_testnet_accounts AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE TABLE public.monero_testnet_deposits (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES public.monero_testnet_accounts(user_id),
 txid text NOT NULL CHECK (txid ~ '^[a-f0-9]{64}$'),
 amount_atomic text NOT NULL CHECK (amount_atomic ~ '^[0-9]{1,30}$'),
 confirmations integer NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
 status text NOT NULL CHECK (status IN ('pending','confirming','confirmed','locked','orphaned','failed')),
 block_height bigint NOT NULL DEFAULT 0,
 unlock_time text NOT NULL DEFAULT '0' CHECK (unlock_time ~ '^[0-9]{1,30}$'),
 observed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (user_id, txid)
);
GRANT SELECT ON public.monero_testnet_deposits TO authenticated;
GRANT ALL ON public.monero_testnet_deposits TO service_role;
ALTER TABLE public.monero_testnet_deposits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read testnet deposits" ON public.monero_testnet_deposits FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Active testnet deposit sessions" ON public.monero_testnet_deposits AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

CREATE FUNCTION public.reconcile_monero_testnet_deposits(_user_id uuid, _wallet_address text, _height bigint, _observed_at timestamptz, _deposits jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.monero_testnet_accounts; d jsonb;
BEGIN
 SELECT * INTO a FROM public.monero_testnet_accounts WHERE user_id = _user_id FOR UPDATE;
 IF NOT FOUND OR a.wallet_address <> _wallet_address THEN RAISE EXCEPTION 'Testnet wallet mismatch'; END IF;
 IF a.last_checked_at IS NOT NULL AND a.last_checked_at >= _observed_at THEN RETURN false; END IF;
 IF jsonb_typeof(_deposits) <> 'array' OR jsonb_array_length(_deposits) > 10000 THEN RAISE EXCEPTION 'Invalid deposit snapshot'; END IF;
 UPDATE public.monero_testnet_deposits SET status='orphaned', confirmations=0, observed_at=_observed_at WHERE user_id=_user_id AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_deposits) e WHERE e->>'txid'=txid);
 FOR d IN SELECT * FROM jsonb_array_elements(_deposits) LOOP
 INSERT INTO public.monero_testnet_deposits(user_id,txid,amount_atomic,confirmations,status,block_height,unlock_time,observed_at)
 VALUES(_user_id,d->>'txid',d->>'amount_atomic',(d->>'confirmations')::integer,d->>'status',(d->>'block_height')::bigint,d->>'unlock_time',_observed_at)
 ON CONFLICT(user_id,txid) DO UPDATE SET amount_atomic=EXCLUDED.amount_atomic,confirmations=EXCLUDED.confirmations,status=EXCLUDED.status,block_height=EXCLUDED.block_height,unlock_time=EXCLUDED.unlock_time,observed_at=EXCLUDED.observed_at;
 END LOOP;
 UPDATE public.monero_testnet_accounts SET chain_height=_height,last_checked_at=_observed_at WHERE user_id=_user_id;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.reconcile_monero_testnet_deposits(uuid,text,bigint,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_monero_testnet_deposits(uuid,text,bigint,timestamptz,jsonb) TO service_role;

CREATE TABLE public.monero_testnet_request_limits (user_id uuid PRIMARY KEY, window_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 0);
GRANT ALL ON public.monero_testnet_request_limits TO service_role;
ALTER TABLE public.monero_testnet_request_limits ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.allow_monero_testnet_request(_user_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer;
BEGIN
 INSERT INTO public.monero_testnet_request_limits(user_id,attempts) VALUES(_user_id,1)
 ON CONFLICT(user_id) DO UPDATE SET attempts=CASE WHEN monero_testnet_request_limits.window_at < now()-interval '10 minutes' THEN 1 ELSE monero_testnet_request_limits.attempts+1 END, window_at=CASE WHEN monero_testnet_request_limits.window_at < now()-interval '10 minutes' THEN now() ELSE monero_testnet_request_limits.window_at END RETURNING attempts INTO n;
 RETURN n <= 30;
END; $$;
REVOKE ALL ON FUNCTION public.allow_monero_testnet_request(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.allow_monero_testnet_request(uuid) TO service_role;