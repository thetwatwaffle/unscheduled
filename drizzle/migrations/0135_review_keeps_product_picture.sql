ALTER TABLE public.product_reviews ADD COLUMN product_image text;
COMMENT ON COLUMN public.product_reviews.product_image IS 'Market bucket path of the listing picture, copied here when the listing is deleted so the review keeps it. NULL while the listing exists.';
CREATE INDEX product_reviews_product_image_idx ON public.product_reviews (product_image) WHERE product_image IS NOT NULL;

CREATE OR REPLACE FUNCTION public.reset_review_edit_fields() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _p record;
BEGIN
  SELECT p.id, p.vendor_id, p.name INTO _p FROM public.products p WHERE p.id = NEW.product_id;
  IF _p.id IS NULL THEN RAISE EXCEPTION 'This listing no longer exists.' USING ERRCODE = 'P0001'; END IF;
  NEW.listing_id := _p.id; NEW.vendor_id := _p.vendor_id; NEW.product_name := _p.name; NEW.product_image := NULL;
  IF auth.uid() IS NOT NULL THEN NEW.edit_count := 0; NEW.edited_at := NULL; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.reset_review_edit_fields() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_review_single_edit() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  -- A deleted listing clears listing_id and hands over its picture from other triggers; that is not an edit.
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
  NEW.product_image := OLD.product_image;
  NEW.edit_count := OLD.edit_count + 1; NEW.edited_at := now();
  RETURN NEW;
END $$;

CREATE FUNCTION public.keep_review_picture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.image_url IS NOT NULL THEN
    UPDATE public.product_reviews SET product_image = OLD.image_url WHERE listing_id = OLD.id;
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.keep_review_picture() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER keep_review_picture BEFORE DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION public.keep_review_picture();

CREATE OR REPLACE FUNCTION public.sync_market_image_usage() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old_path text; new_path text; owner_id uuid; candidate text;
BEGIN
 IF TG_TABLE_NAME='vendors' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.avatar_url; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.avatar_url; owner_id:=NEW.user_id; END IF;
 ELSIF TG_TABLE_NAME='product_reviews' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.product_image; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.product_image; SELECT user_id INTO owner_id FROM public.vendors WHERE id=NEW.vendor_id; END IF;
 ELSE
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.image_url; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.image_url; SELECT user_id INTO owner_id FROM public.vendors WHERE id=NEW.vendor_id; END IF;
 END IF;
 IF new_path IS NOT NULL AND new_path IS DISTINCT FROM old_path THEN
  IF split_part(new_path,'/',1) IS DISTINCT FROM owner_id::text OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='market' AND o.name=new_path) THEN RAISE EXCEPTION 'Upload a picture to your own vendor folder first'; END IF;
 END IF;
 FOR candidate IN SELECT DISTINCT x FROM unnest(ARRAY[old_path,new_path]) x WHERE x IS NOT NULL ORDER BY x LOOP
  INSERT INTO public.market_images(path,unused_since) VALUES(candidate,now()) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM public.market_images WHERE path=candidate FOR UPDATE;
  -- A review taking over a deleted listing's picture never blocks the deletion.
  IF TG_TABLE_NAME <> 'product_reviews' AND candidate=new_path AND EXISTS(SELECT 1 FROM public.market_images WHERE path=candidate AND deleting_at IS NOT NULL) THEN RAISE EXCEPTION 'Picture expired; upload it again'; END IF;
  UPDATE public.market_images SET unused_since=CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=candidate) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=candidate) OR EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=candidate) THEN NULL ELSE coalesce(unused_since,now()) END WHERE path=candidate;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.sync_market_image_usage() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER track_review_image AFTER DELETE OR UPDATE OF product_image ON public.product_reviews FOR EACH ROW EXECUTE FUNCTION public.sync_market_image_usage();

CREATE OR REPLACE FUNCTION public.claim_unused_market_images() RETURNS TABLE(path text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 -- Discover abandoned uploads from older clients without reading file bytes.
 INSERT INTO public.market_images(path,unused_since) SELECT o.name,CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=o.name) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=o.name) OR EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=o.name) THEN NULL ELSE now() END FROM storage.objects o WHERE o.bucket_id='market' ON CONFLICT DO NOTHING;
 RETURN QUERY WITH candidates AS (
 SELECT m.path FROM public.market_images m WHERE m.unused_since <= now()-interval '7 days' AND (m.deleting_at IS NULL OR m.deleting_at < now()-interval '1 hour') AND NOT EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=m.path) AND NOT EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=m.path) AND NOT EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=m.path) ORDER BY m.path LIMIT 100 FOR UPDATE SKIP LOCKED
 ) UPDATE public.market_images m SET deleting_at=now() FROM candidates c WHERE m.path=c.path RETURNING m.path;
END $$;
REVOKE ALL ON FUNCTION public.claim_unused_market_images() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_unused_market_images() TO service_role;

ALTER POLICY "Members view vendor market images" ON storage.objects
  USING ((bucket_id = 'market') AND ((SELECT auth.uid()) IS NOT NULL) AND (
    ((storage.foldername(name))[1] = (SELECT auth.uid()::text))
    OR EXISTS (SELECT 1 FROM public.vendors v WHERE v.avatar_url = objects.name)
    OR EXISTS (SELECT 1 FROM public.products p WHERE p.image_url = objects.name)
    OR EXISTS (SELECT 1 FROM public.product_reviews r WHERE r.product_image = objects.name)));

ALTER POLICY "Vendors delete own images" ON storage.objects
  USING ((bucket_id = 'market') AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text)
    AND NOT EXISTS (SELECT 1 FROM public.product_reviews r WHERE r.product_image = objects.name));

ALTER POLICY "Vendors update own images" ON storage.objects
  USING ((bucket_id = 'market') AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text)
    AND NOT EXISTS (SELECT 1 FROM public.product_reviews r WHERE r.product_image = objects.name));