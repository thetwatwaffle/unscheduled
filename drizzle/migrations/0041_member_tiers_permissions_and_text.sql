CREATE TYPE public.membership_tier AS ENUM ('disciple', 'privileged', 'honored', 'exalted');

CREATE TABLE public.member_tiers (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  tier public.membership_tier NOT NULL DEFAULT 'disciple',
  grant_kind text NOT NULL DEFAULT 'admin' CHECK (grant_kind IN ('admin', 'early_adopter', 'paid')),
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.member_tiers TO authenticated;
GRANT ALL ON public.member_tiers TO service_role;
ALTER TABLE public.member_tiers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own tier" ON public.member_tiers FOR SELECT TO authenticated USING (auth.uid() = user_id AND public.member_session_active());
CREATE POLICY "Admins read member tiers" ON public.member_tiers FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active());
CREATE POLICY "Admins grant member tiers" ON public.member_tiers FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND granted_by = auth.uid());
CREATE POLICY "Admins update member tiers" ON public.member_tiers FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active()) WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND granted_by = auth.uid());

CREATE TABLE public.member_feature_policies (
  feature text PRIMARY KEY CHECK (feature IN ('market', 'chat', 'messages', 'members', 'escrow', 'orders')),
  minimum_tier public.membership_tier NOT NULL DEFAULT 'disciple',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.member_feature_policies TO authenticated;
GRANT ALL ON public.member_feature_policies TO service_role;
ALTER TABLE public.member_feature_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read feature policies" ON public.member_feature_policies FOR SELECT TO authenticated USING (public.member_session_active());
CREATE POLICY "Admins manage feature policies" ON public.member_feature_policies FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active()) WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND updated_by = auth.uid());
INSERT INTO public.member_feature_policies (feature) VALUES ('market'), ('chat'), ('messages'), ('members'), ('escrow'), ('orders');

CREATE TABLE public.member_feature_overrides (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  feature text NOT NULL CHECK (feature IN ('market', 'chat', 'messages', 'members', 'escrow', 'orders')),
  access text NOT NULL CHECK (access IN ('allow', 'deny')),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, feature)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_feature_overrides TO authenticated;
GRANT ALL ON public.member_feature_overrides TO service_role;
ALTER TABLE public.member_feature_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own feature overrides" ON public.member_feature_overrides FOR SELECT TO authenticated USING (auth.uid() = user_id AND public.member_session_active());
CREATE POLICY "Admins manage feature overrides" ON public.member_feature_overrides FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active()) WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND updated_by = auth.uid());

ALTER TABLE public.chat_rooms ADD COLUMN minimum_tier public.membership_tier NOT NULL DEFAULT 'disciple';

CREATE TABLE public.chat_room_access (
  room_id uuid NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  access text NOT NULL CHECK (access IN ('allow', 'deny')),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_room_access TO authenticated;
GRANT ALL ON public.chat_room_access TO service_role;
ALTER TABLE public.chat_room_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own room overrides" ON public.chat_room_access FOR SELECT TO authenticated USING (auth.uid() = user_id AND public.member_session_active());
CREATE POLICY "Admins manage room overrides" ON public.chat_room_access FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active()) WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND updated_by = auth.uid());

CREATE TABLE public.member_text_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_path text NOT NULL CHECK (length(route_path) BETWEEN 1 AND 200 AND route_path LIKE '/%'),
  source_hash text NOT NULL CHECK (source_hash ~ '^[0-9a-f]{64}$'),
  source_text text NOT NULL CHECK (char_length(source_text) BETWEEN 1 AND 10000),
  replacement_text text NOT NULL CHECK (char_length(replacement_text) BETWEEN 1 AND 10000),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (route_path, source_hash)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_text_overrides TO authenticated;
GRANT ALL ON public.member_text_overrides TO service_role;
ALTER TABLE public.member_text_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read text overrides" ON public.member_text_overrides FOR SELECT TO authenticated USING (public.member_session_active());
CREATE POLICY "Admins manage text overrides" ON public.member_text_overrides FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active()) WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.member_session_active() AND updated_by = auth.uid());

CREATE OR REPLACE FUNCTION public.membership_tier_rank(_tier public.membership_tier)
RETURNS integer LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE _tier WHEN 'disciple' THEN 1 WHEN 'privileged' THEN 2 WHEN 'honored' THEN 3 WHEN 'exalted' THEN 4 END;
$$;
REVOKE EXECUTE ON FUNCTION public.membership_tier_rank(public.membership_tier) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.membership_tier_rank(public.membership_tier) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.member_has_feature_access(_user_id uuid, _feature text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
    WHEN NOT public.member_session_active() THEN false
    WHEN public.has_role(_user_id, 'admin') OR public.has_role(_user_id, 'moderator') OR public.has_role(_user_id, 'staff') THEN true
    WHEN EXISTS (SELECT 1 FROM public.member_feature_overrides o WHERE o.user_id = _user_id AND o.feature = _feature)
      THEN (SELECT o.access = 'allow' FROM public.member_feature_overrides o WHERE o.user_id = _user_id AND o.feature = _feature LIMIT 1)
    ELSE public.membership_tier_rank(COALESCE((SELECT t.tier FROM public.member_tiers t WHERE t.user_id = _user_id), 'disciple'::public.membership_tier)) >=
      public.membership_tier_rank(COALESCE((SELECT p.minimum_tier FROM public.member_feature_policies p WHERE p.feature = _feature), 'disciple'::public.membership_tier))
  END;
$$;
REVOKE EXECUTE ON FUNCTION public.member_has_feature_access(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.member_has_feature_access(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_access_chat_room(_room_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _room public.chat_rooms%ROWTYPE;
  _override text;
BEGIN
  IF NOT public.member_has_feature_access(auth.uid(), 'chat') THEN RETURN false; END IF;
  IF public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator') OR public.has_role(auth.uid(), 'staff') THEN RETURN true; END IF;
  SELECT * INTO _room FROM public.chat_rooms r WHERE r.id = _room_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _room.parent_id IS NOT NULL AND NOT public.can_access_chat_room(_room.parent_id) THEN RETURN false; END IF;
  SELECT a.access INTO _override FROM public.chat_room_access a WHERE a.room_id = _room_id AND a.user_id = auth.uid();
  IF _override IS NOT NULL THEN RETURN _override = 'allow'; END IF;
  RETURN public.membership_tier_rank(COALESCE((SELECT t.tier FROM public.member_tiers t WHERE t.user_id = auth.uid()), 'disciple'::public.membership_tier)) >= public.membership_tier_rank(_room.minimum_tier);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.can_access_chat_room(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_access_chat_room(uuid) TO authenticated, service_role;

CREATE POLICY "Room membership access" ON public.chat_rooms AS RESTRICTIVE FOR ALL TO authenticated USING (public.can_access_chat_room(id)) WITH CHECK (public.can_access_chat_room(id));
CREATE POLICY "Room membership message access" ON public.chat_messages AS RESTRICTIVE FOR ALL TO authenticated USING (public.can_access_chat_room(room_id)) WITH CHECK (public.can_access_chat_room(room_id));
CREATE POLICY "Private message feature access" ON public.private_chats AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'messages')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'messages'));

CREATE POLICY "Market feature access" ON public.vendors AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));
CREATE POLICY "Market feature access" ON public.products AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));
CREATE POLICY "Market feature access" ON public.product_options AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));
CREATE POLICY "Market feature access" ON public.product_reviews AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));
CREATE POLICY "Market feature access" ON public.cart_items AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));
CREATE POLICY "Market feature access" ON public.market_categories AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));
CREATE POLICY "Market feature access" ON public.market_subcategories AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));
CREATE POLICY "Market feature access" ON public.vendor_applications AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_has_feature_access(auth.uid(), 'market')) WITH CHECK (public.member_has_feature_access(auth.uid(), 'market'));

CREATE POLICY "Order feature access" ON public.market_orders AS RESTRICTIVE FOR SELECT TO authenticated USING (public.member_has_feature_access(auth.uid(), 'orders'));
CREATE POLICY "Order feature access" ON public.market_order_events AS RESTRICTIVE FOR SELECT TO authenticated USING (public.member_has_feature_access(auth.uid(), 'orders'));
CREATE POLICY "Order feature access" ON public.market_order_shipments AS RESTRICTIVE FOR SELECT TO authenticated USING (public.member_has_feature_access(auth.uid(), 'orders'));
CREATE POLICY "Order feature access" ON public.market_xmr_ledger AS RESTRICTIVE FOR SELECT TO authenticated USING (public.member_has_feature_access(auth.uid(), 'orders'));
CREATE POLICY "Order feature access" ON public.market_dispute_losses AS RESTRICTIVE FOR SELECT TO authenticated USING (public.member_has_feature_access(auth.uid(), 'orders'));

CREATE POLICY "Escrow feature access" ON public.monero_testnet_accounts AS RESTRICTIVE FOR SELECT TO authenticated USING (public.member_has_feature_access(auth.uid(), 'escrow'));
CREATE POLICY "Escrow feature access" ON public.monero_testnet_deposits AS RESTRICTIVE FOR SELECT TO authenticated USING (public.member_has_feature_access(auth.uid(), 'escrow'));