CREATE TABLE public.waffle_dash_outfit_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  character_id text NOT NULL CHECK (character_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  checkout_session_id text NOT NULL UNIQUE,
  environment text NOT NULL CHECK (environment IN ('sandbox', 'live')),
  amount_subtotal_cents integer NOT NULL CHECK (amount_subtotal_cents = 999),
  currency text NOT NULL CHECK (currency = 'usd'),
  purchased_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.waffle_dash_outfit_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.waffle_dash_outfit_purchases TO authenticated;
GRANT ALL ON public.waffle_dash_outfit_purchases TO service_role;
ALTER TABLE public.waffle_dash_outfit_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their own outfit purchases, admins read all" ON public.waffle_dash_outfit_purchases FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Active outfit purchase sessions" ON public.waffle_dash_outfit_purchases AS RESTRICTIVE FOR ALL TO authenticated
  USING (public.member_session_active()) WITH CHECK (public.member_session_active());
CREATE INDEX waffle_dash_outfit_purchases_user_idx ON public.waffle_dash_outfit_purchases (user_id, purchased_at DESC);

-- Called only by the verified payment webhook. A duplicate session never revives a manually revoked pack.
CREATE FUNCTION public.fulfill_waffle_dash_outfit_pack(
  _checkout_session_id text,
  _user_id uuid,
  _character_id text,
  _environment text,
  _amount_subtotal_cents integer,
  _currency text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _purchase public.waffle_dash_outfit_purchases%ROWTYPE;
BEGIN
  IF _environment NOT IN ('sandbox', 'live')
     OR _checkout_session_id IS NULL
     OR (_environment = 'sandbox' AND _checkout_session_id NOT LIKE 'cs\_test\_%' ESCAPE '\')
     OR (_environment = 'live' AND _checkout_session_id NOT LIKE 'cs\_live\_%' ESCAPE '\')
     OR length(_checkout_session_id) > 255 THEN
    RAISE EXCEPTION 'Invalid checkout session or environment.' USING ERRCODE = '22023';
  END IF;
  IF _amount_subtotal_cents IS DISTINCT FROM 999 OR lower(_currency) IS DISTINCT FROM 'usd' THEN
    RAISE EXCEPTION 'Invalid outfit pack price.' USING ERRCODE = '22023';
  END IF;
  IF _character_id IS NULL OR _character_id <> ALL (ARRAY[
    'classic-waffle', 'kryptic', 'rasta-scientist', 'waffle-professor', 'funky-skunky', 'tentacle-wizard', 'masked-operative',
    'grey-alien', 'dj-speaker', 'straw-hat', 'thinklikeh20', 'syrup', 'joe-b', 'nymphmare']) THEN
    RAISE EXCEPTION 'Unknown character.' USING ERRCODE = '22023';
  END IF;
  IF _user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id) THEN
    RAISE EXCEPTION 'Unknown member.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.waffle_dash_outfit_purchases AS p
    (user_id, character_id, checkout_session_id, environment, amount_subtotal_cents, currency)
  VALUES (_user_id, _character_id, _checkout_session_id, _environment, 999, 'usd')
  ON CONFLICT (checkout_session_id) DO NOTHING
  RETURNING p.* INTO _purchase;

  IF NOT FOUND THEN
    SELECT * INTO _purchase FROM public.waffle_dash_outfit_purchases p WHERE p.checkout_session_id = _checkout_session_id;
    IF _purchase.user_id IS DISTINCT FROM _user_id OR _purchase.character_id IS DISTINCT FROM _character_id
       OR _purchase.environment IS DISTINCT FROM _environment THEN
      RAISE EXCEPTION 'Checkout session was already used for a different purchase.' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('status', 'already_fulfilled');
  END IF;

  INSERT INTO public.waffle_dash_outfit_packs (user_id, character_id, granted_by)
  VALUES (_user_id, _character_id, NULL)
  ON CONFLICT (user_id, character_id) DO NOTHING;
  RETURN jsonb_build_object('status', 'fulfilled', 'purchase_id', _purchase.id);
END $$;
REVOKE EXECUTE ON FUNCTION public.fulfill_waffle_dash_outfit_pack(text, uuid, text, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fulfill_waffle_dash_outfit_pack(text, uuid, text, text, integer, text) TO service_role;
COMMENT ON TABLE public.waffle_dash_outfit_purchases IS 'Private confirmed Waffle Dash pack purchases; one row per signed Stripe checkout session.';
COMMENT ON FUNCTION public.fulfill_waffle_dash_outfit_pack(text, uuid, text, text, integer, text) IS 'Service-role-only, transactional and idempotent pack fulfillment after verified payment.';