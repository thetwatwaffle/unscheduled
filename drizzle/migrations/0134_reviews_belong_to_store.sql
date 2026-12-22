ALTER TABLE public.product_reviews
  ADD COLUMN vendor_id uuid REFERENCES public.vendors(id) ON DELETE CASCADE,
  ADD COLUMN listing_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  ADD COLUMN product_name text;

UPDATE public.product_reviews r SET vendor_id = p.vendor_id, listing_id = p.id, product_name = p.name
FROM public.products p WHERE p.id = r.product_id;

CREATE INDEX product_reviews_vendor_id_idx ON public.product_reviews (vendor_id, created_at DESC);
CREATE INDEX product_reviews_listing_id_idx ON public.product_reviews (listing_id);

ALTER TABLE public.product_reviews DROP CONSTRAINT product_reviews_product_id_fkey;
COMMENT ON COLUMN public.product_reviews.product_id IS 'The listing the review was written on; kept after the listing is deleted. listing_id is the live link and becomes NULL on deletion.';

CREATE OR REPLACE FUNCTION public.reset_review_edit_fields() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p record;
BEGIN
  SELECT p.id, p.vendor_id, p.name INTO _p FROM public.products p WHERE p.id = NEW.product_id;
  IF _p.id IS NULL THEN RAISE EXCEPTION 'This listing no longer exists.' USING ERRCODE = 'P0001'; END IF;
  NEW.listing_id := _p.id; NEW.vendor_id := _p.vendor_id; NEW.product_name := _p.name;
  IF auth.uid() IS NOT NULL THEN NEW.edit_count := 0; NEW.edited_at := NULL; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.reset_review_edit_fields() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_review_single_edit() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- A deleted listing clears listing_id through the foreign key; that is not an edit.
  IF auth.uid() IS NULL OR pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  IF OLD.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only edit your own review.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.edit_count >= 1 THEN
    RAISE EXCEPTION 'This review has already been edited once.' USING ERRCODE = 'P0001';
  END IF;
  NEW.id := OLD.id; NEW.product_id := OLD.product_id; NEW.user_id := OLD.user_id;
  NEW.author_name := OLD.author_name; NEW.created_at := OLD.created_at;
  NEW.vendor_id := OLD.vendor_id; NEW.listing_id := OLD.listing_id; NEW.product_name := OLD.product_name;
  NEW.edit_count := OLD.edit_count + 1; NEW.edited_at := now();
  RETURN NEW;
END $$;

ALTER POLICY "Invited customers see their vendor only" ON public.product_reviews
  USING (((SELECT public.member_exclusive_vendor()) IS NULL) OR (vendor_id = (SELECT public.member_exclusive_vendor())));

CREATE FUNCTION public.store_rating(_vendor_id uuid) RETURNS TABLE(review_count bigint, average_rating numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT count(*), COALESCE(avg(r.rating), 0) FROM public.product_reviews r WHERE r.vendor_id = _vendor_id
$$;
REVOKE ALL ON FUNCTION public.store_rating(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.store_rating(uuid) TO authenticated, service_role;