CREATE TABLE public.vendor_customer_locks (
  vendor_id uuid PRIMARY KEY REFERENCES public.vendors(id) ON DELETE CASCADE,
  enabled_by uuid,
  enabled_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.vendor_customer_locks TO authenticated;
GRANT ALL ON public.vendor_customer_locks TO service_role;
ALTER TABLE public.vendor_customer_locks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active sessions only" ON public.vendor_customer_locks AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Verified device unlock required" ON public.vendor_customer_locks AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Admins and the vendor read the lock" ON public.vendor_customer_locks FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR public.owns_vendor(vendor_id));
CREATE POLICY "Admins turn the lock on" ON public.vendor_customer_locks FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) AND enabled_by = (SELECT auth.uid()));
CREATE POLICY "Admins turn the lock off" ON public.vendor_customer_locks FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

CREATE INDEX IF NOT EXISTS account_invites_used_by_idx ON public.account_invites (used_by) WHERE used_by IS NOT NULL;

-- The one vendor a member is limited to, or NULL when the member may see every shop.
-- A member is limited only while the vendor who invited them has the Admin switch on.
CREATE OR REPLACE FUNCTION public.member_exclusive_vendor()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT v.id
  FROM public.account_invites i
  JOIN public.vendors v ON v.user_id = i.created_by
  JOIN public.vendor_customer_locks l ON l.vendor_id = v.id
  WHERE i.used_by = auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role IN ('admin','moderator','staff'))
    AND NOT EXISTS (SELECT 1 FROM public.vendors mine WHERE mine.user_id = auth.uid())
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.member_exclusive_vendor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_exclusive_vendor() TO authenticated, service_role;

CREATE POLICY "Invited customers see their vendor only" ON public.vendors AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Invited customers see their vendor only" ON public.products AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Invited customers see their vendor only" ON public.vendor_store_policies AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Invited customers see their vendor only" ON public.market_featured_vendors AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Invited customers see their vendor only" ON public.product_options AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL
    OR product_id IN (SELECT p.id FROM public.products p WHERE p.vendor_id = (SELECT public.member_exclusive_vendor())));
CREATE POLICY "Invited customers see their vendor only" ON public.product_reviews AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL
    OR product_id IN (SELECT p.id FROM public.products p WHERE p.vendor_id = (SELECT public.member_exclusive_vendor())));

CREATE OR REPLACE FUNCTION public.get_market_featured_vendors()
 RETURNS TABLE(slot integer, vendor_id uuid, vendor_name text, avatar_url text, promotion_kind text, completed_sales bigint)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _only uuid := public.member_exclusive_vendor();
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_has_feature_access(auth.uid(), 'market') THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT f.slot, v.id AS vendor_id, v.name AS vendor_name, v.avatar_url, f.promotion_kind, 0::bigint AS completed_sales
  FROM public.market_featured_vendors f
  JOIN public.vendors v ON v.id = f.vendor_id
  WHERE f.month = date_trunc('month', current_date)::date
    AND (_only IS NULL OR v.id = _only)
  ORDER BY f.slot;
END;
$function$;

CREATE OR REPLACE FUNCTION public.can_access_chat_room(_room_id uuid)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _room public.chat_rooms%ROWTYPE;
  _override text;
  _only uuid;
BEGIN
  IF NOT public.member_has_feature_access(auth.uid(), 'chat') THEN RETURN false; END IF;
  IF public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator') OR public.has_role(auth.uid(), 'staff') THEN RETURN true; END IF;
  SELECT * INTO _room FROM public.chat_rooms r WHERE r.id = _room_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF _room.parent_id IS NOT NULL AND NOT public.can_access_chat_room(_room.parent_id) THEN RETURN false; END IF;
  -- A vendor's invited customers never enter another vendor's room, whatever else allows it.
  IF _room.vendor_id IS NOT NULL THEN
    _only := public.member_exclusive_vendor();
    IF _only IS NOT NULL AND _room.vendor_id <> _only THEN RETURN false; END IF;
  END IF;
  SELECT a.access INTO _override FROM public.chat_room_access a WHERE a.room_id = _room_id AND a.user_id = auth.uid();
  IF _override IS NOT NULL THEN RETURN _override = 'allow'; END IF;
  RETURN public.membership_tier_rank(COALESCE((SELECT t.tier FROM public.member_tiers t WHERE t.user_id = auth.uid()), 'disciple'::public.membership_tier)) >= public.membership_tier_rank(_room.minimum_tier);
END;
$function$;