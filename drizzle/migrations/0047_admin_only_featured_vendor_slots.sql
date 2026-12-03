CREATE OR REPLACE FUNCTION public.get_market_featured_vendors()
RETURNS TABLE(slot integer, vendor_id uuid, vendor_name text, avatar_url text, promotion_kind text, completed_sales bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_has_feature_access(auth.uid(), 'market') THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT f.slot, v.id AS vendor_id, v.name AS vendor_name, v.avatar_url, f.promotion_kind, 0::bigint AS completed_sales
  FROM public.market_featured_vendors f
  JOIN public.vendors v ON v.id = f.vendor_id
  WHERE f.month = date_trunc('month', current_date)::date
  ORDER BY f.slot;
END;
$$;
REVOKE ALL ON FUNCTION public.get_market_featured_vendors() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_market_featured_vendors() TO authenticated, service_role;