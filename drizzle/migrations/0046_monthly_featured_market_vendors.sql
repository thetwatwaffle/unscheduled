CREATE TABLE public.market_featured_vendors (
  month date NOT NULL DEFAULT date_trunc('month', current_date)::date,
  slot integer NOT NULL CHECK (slot BETWEEN 1 AND 3),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  promotion_kind text NOT NULL CHECK (promotion_kind IN ('paid', 'trs')),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (month, slot),
  UNIQUE (month, vendor_id),
  CHECK (month = date_trunc('month', month)::date),
  CHECK (slot <> 3 OR promotion_kind = 'trs')
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.market_featured_vendors TO authenticated;
GRANT ALL ON public.market_featured_vendors TO service_role;
ALTER TABLE public.market_featured_vendors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members read current featured vendors" ON public.market_featured_vendors
FOR SELECT TO authenticated USING (
  public.member_session_active()
  AND public.member_has_feature_access(auth.uid(), 'market')
  AND (month = date_trunc('month', current_date)::date OR public.has_role(auth.uid(), 'admin'))
);
CREATE POLICY "Admins insert featured vendors" ON public.market_featured_vendors
FOR INSERT TO authenticated WITH CHECK (
  public.member_session_active() AND public.has_role(auth.uid(), 'admin') AND updated_by = auth.uid()
);
CREATE POLICY "Admins update featured vendors" ON public.market_featured_vendors
FOR UPDATE TO authenticated USING (
  public.member_session_active() AND public.has_role(auth.uid(), 'admin')
) WITH CHECK (
  public.member_session_active() AND public.has_role(auth.uid(), 'admin') AND updated_by = auth.uid()
);
CREATE POLICY "Admins delete featured vendors" ON public.market_featured_vendors
FOR DELETE TO authenticated USING (
  public.member_session_active() AND public.has_role(auth.uid(), 'admin')
);

CREATE OR REPLACE FUNCTION public.get_market_featured_vendors()
RETURNS TABLE(slot integer, vendor_id uuid, vendor_name text, avatar_url text, promotion_kind text, completed_sales bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_has_feature_access(auth.uid(), 'market') THEN
    RETURN;
  END IF;
  RETURN QUERY
  WITH assignments AS (
    SELECT f.slot, v.id AS vendor_id, v.name AS vendor_name, v.avatar_url, f.promotion_kind, 0::bigint AS completed_sales
    FROM public.market_featured_vendors f
    JOIN public.vendors v ON v.id = f.vendor_id
    WHERE f.month = date_trunc('month', current_date)::date
  ), fallback AS (
    SELECT 3::integer AS slot, v.id AS vendor_id, v.name AS vendor_name, v.avatar_url, 'trs'::text AS promotion_kind, count(o.id)::bigint AS completed_sales
    FROM public.market_orders o
    JOIN public.vendors v ON v.id = o.vendor_id
    WHERE o.status = 'completed'
      AND o.completed_at >= (date_trunc('month', current_date) - interval '1 month')::timestamptz
      AND o.completed_at < date_trunc('month', current_date)::timestamptz
      AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.slot = 3)
    GROUP BY v.id, v.name, v.avatar_url
    ORDER BY count(o.id) DESC, v.name ASC
    LIMIT 1
  )
  SELECT a.slot, a.vendor_id, a.vendor_name, a.avatar_url, a.promotion_kind, a.completed_sales FROM assignments a
  UNION ALL
  SELECT f.slot, f.vendor_id, f.vendor_name, f.avatar_url, f.promotion_kind, f.completed_sales FROM fallback f
  ORDER BY slot;
END;
$$;
REVOKE ALL ON FUNCTION public.get_market_featured_vendors() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_market_featured_vendors() TO authenticated, service_role;