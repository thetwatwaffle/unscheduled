CREATE FUNCTION public.stamp_order_item_products() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF jsonb_typeof(NEW.items) = 'array' THEN
    NEW.items := COALESCE((
      SELECT jsonb_agg(
        CASE WHEN m.n = 1 THEN (i.item - 'product_id') || jsonb_build_object('product_id', m.id) ELSE i.item - 'product_id' END
        ORDER BY i.ord)
      FROM jsonb_array_elements(NEW.items) WITH ORDINALITY AS i(item, ord)
      LEFT JOIN LATERAL (
        SELECT count(*) AS n, (array_agg(p.id))[1] AS id
        FROM public.products p
        WHERE p.vendor_id = NEW.vendor_id AND p.name = i.item->>'product'
      ) m ON true
    ), '[]'::jsonb);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.stamp_order_item_products() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER stamp_order_item_products BEFORE INSERT ON public.market_orders
FOR EACH ROW EXECUTE FUNCTION public.stamp_order_item_products();

CREATE FUNCTION public.can_review_product(_product_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.products p
    JOIN public.market_orders o ON o.vendor_id = p.vendor_id
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) i
    WHERE p.id = _product_id
      AND o.buyer_id = auth.uid()
      AND o.status IN ('accepted', 'shipped', 'escrow', 'disputed', 'finalizing', 'completed')
      AND CASE WHEN i ? 'product_id' THEN i->>'product_id' = p.id::text ELSE i->>'product' = p.name END
  )
$$;
REVOKE ALL ON FUNCTION public.can_review_product(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_review_product(uuid) TO authenticated, service_role;

ALTER POLICY "Members post reviews" ON public.product_reviews
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.can_review_product(product_id)));