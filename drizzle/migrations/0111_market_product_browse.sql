CREATE FUNCTION public.market_product_purchases() RETURNS TABLE(product_id uuid, purchased bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, sum((i->>'quantity')::bigint)::bigint
  FROM public.market_orders o
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) i
  JOIN public.products p ON p.vendor_id = o.vendor_id AND p.name = i->>'product'
  WHERE auth.uid() IS NOT NULL
    AND public.member_session_active()
    AND public.member_device_access()
    AND public.member_has_feature_access(auth.uid(), 'market')
    AND o.status NOT IN ('cancelled', 'rejected', 'refunding', 'funding')
    AND (i->>'quantity') ~ '^[0-9]{1,6}$'
  GROUP BY p.id
$$;
REVOKE ALL ON FUNCTION public.market_product_purchases() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.market_product_purchases() TO authenticated, service_role;

CREATE FUNCTION public.browse_market_products(selected_category uuid DEFAULT NULL, selected_subcategory uuid DEFAULT NULL, sort_by text DEFAULT 'newest', page_number integer DEFAULT 1)
RETURNS TABLE(id uuid, name text, image_url text, vendor_id uuid, vendor_name text, category_id uuid, subcategory_id uuid, average_rating numeric, review_count bigint, lowest_price integer, created_at timestamptz, purchased bigint, favorite_count bigint, total_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT p.id, p.name, p.image_url, p.vendor_id, v.name, p.category_id, p.subcategory_id,
    coalesce(r.average_rating, 0), coalesce(r.review_count, 0), o.lowest_price, p.created_at,
    coalesce(pu.purchased, 0), coalesce(f.favorite_count, 0), count(*) OVER ()
  FROM public.products p
  JOIN public.vendors v ON v.id = p.vendor_id
  LEFT JOIN LATERAL (SELECT avg(r.rating) AS average_rating, count(*) AS review_count FROM public.product_reviews r WHERE r.product_id = p.id) r ON true
  LEFT JOIN LATERAL (SELECT min(o.price_cents) AS lowest_price FROM public.product_options o WHERE o.product_id = p.id) o ON true
  LEFT JOIN public.market_product_purchases() pu ON pu.product_id = p.id
  LEFT JOIN LATERAL (SELECT count(*) AS favorite_count FROM public.member_profiles m WHERE m.favorite_product_id = p.id) f ON true
  WHERE auth.uid() IS NOT NULL
    AND (selected_category IS NULL OR p.category_id = selected_category)
    AND (selected_subcategory IS NULL OR p.subcategory_id = selected_subcategory)
  ORDER BY
    CASE WHEN sort_by = 'name-asc' THEN lower(p.name) END ASC,
    CASE WHEN sort_by = 'name-desc' THEN lower(p.name) END DESC,
    CASE WHEN sort_by = 'price-asc' THEN o.lowest_price END ASC NULLS LAST,
    CASE WHEN sort_by = 'price-desc' THEN o.lowest_price END DESC NULLS LAST,
    CASE WHEN sort_by = 'popular' THEN coalesce(pu.purchased, 0) END DESC NULLS LAST,
    CASE WHEN sort_by = 'rating' THEN coalesce(r.average_rating, 0) END DESC NULLS LAST,
    CASE WHEN sort_by = 'rating' THEN coalesce(r.review_count, 0) END DESC NULLS LAST,
    CASE WHEN sort_by = 'favorites' THEN coalesce(f.favorite_count, 0) END DESC NULLS LAST,
    p.created_at DESC, p.id
  LIMIT 25 OFFSET (greatest(coalesce(page_number, 1), 1) - 1) * 25
$$;
REVOKE ALL ON FUNCTION public.browse_market_products(uuid, uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.browse_market_products(uuid, uuid, text, integer) TO authenticated, service_role;