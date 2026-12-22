CREATE OR REPLACE FUNCTION public.can_review_product(_product_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.products p
    JOIN public.market_orders o ON o.vendor_id = p.vendor_id
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) i
    WHERE p.id = _product_id
      AND o.buyer_id = auth.uid()
      AND (o.status IN ('finalizing', 'completed') OR o.disputed_at IS NOT NULL)
      AND CASE WHEN i ? 'product_id' THEN i->>'product_id' = p.id::text ELSE i->>'product' = p.name END
  )
$$;