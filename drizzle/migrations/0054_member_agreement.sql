CREATE TABLE public.member_agreement_acceptances (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version text NOT NULL,
  acknowledgements jsonb NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, version)
);
GRANT SELECT ON public.member_agreement_acceptances TO authenticated;
GRANT ALL ON public.member_agreement_acceptances TO service_role;
ALTER TABLE public.member_agreement_acceptances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own agreement" ON public.member_agreement_acceptances FOR SELECT TO authenticated
  USING ((user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')) AND public.member_session_active());

CREATE OR REPLACE FUNCTION public.accept_member_agreement(_version text, _acks jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _rules text[] := ARRAY['platform','no-endorsement','assumption-of-risk','legality','responsible-use','vendor-relationship','escrow-limits','account-limits','conduct','privacy-opsec','indemnity','changes'];
  _rule text; _ack jsonb; _initials text; _uname text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.' USING ERRCODE='P0001'; END IF;
  IF _version <> '2026-12-03' THEN RAISE EXCEPTION 'This agreement version is out of date. Reload the page.' USING ERRCODE='P0001'; END IF;
  SELECT lower(left(username, 5)) INTO _uname FROM profiles WHERE id = auth.uid();
  IF _uname IS NULL THEN RAISE EXCEPTION 'Account not found.' USING ERRCODE='P0001'; END IF;
  IF jsonb_typeof(_acks) <> 'object' THEN RAISE EXCEPTION 'Invalid acknowledgements.' USING ERRCODE='P0001'; END IF;
  FOREACH _rule IN ARRAY _rules LOOP
    _ack := _acks -> _rule;
    IF _ack IS NULL THEN RAISE EXCEPTION 'Every rule must be acknowledged.' USING ERRCODE='P0001'; END IF;
    IF _ack ->> 'method' = 'check' AND (_ack -> 'checked') = 'true'::jsonb THEN CONTINUE; END IF;
    IF _ack ->> 'method' = 'initials' THEN
      _initials := lower(coalesce(_ack ->> 'initials', ''));
      IF _initials = _uname THEN CONTINUE; END IF;
    END IF;
    RAISE EXCEPTION 'Every rule must be acknowledged.' USING ERRCODE='P0001';
  END LOOP;
  INSERT INTO member_agreement_acceptances(user_id, version, acknowledgements)
  VALUES (auth.uid(), _version, _acks) ON CONFLICT (user_id, version) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION public.accept_member_agreement(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accept_member_agreement(text, jsonb) TO authenticated;