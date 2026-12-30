CREATE TABLE public.vendor_owners (
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  owner_name text NOT NULL DEFAULT '' CHECK (char_length(owner_name) <= 40),
  image_path text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (vendor_id, position),
  CHECK (owner_name <> '' OR image_path IS NOT NULL)
);
CREATE INDEX vendor_owners_image_path_idx ON public.vendor_owners (image_path) WHERE image_path IS NOT NULL;

GRANT SELECT, DELETE ON public.vendor_owners TO authenticated;
GRANT INSERT (vendor_id, position, owner_name, image_path), UPDATE (owner_name, image_path) ON public.vendor_owners TO authenticated;
GRANT ALL ON public.vendor_owners TO service_role;
ALTER TABLE public.vendor_owners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active sessions only" ON public.vendor_owners AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Verified device unlock required" ON public.vendor_owners AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Market feature access" ON public.vendor_owners AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')))
  WITH CHECK ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')));
CREATE POLICY "Invited customers see their vendor only" ON public.vendor_owners AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Members see store owners" ON public.vendor_owners FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY "Vendors add their own owners" ON public.vendor_owners FOR INSERT TO authenticated
  WITH CHECK (public.owns_vendor(vendor_id));
CREATE POLICY "Vendors change their own owners" ON public.vendor_owners FOR UPDATE TO authenticated
  USING (public.owns_vendor(vendor_id)) WITH CHECK (public.owns_vendor(vendor_id));
CREATE POLICY "Vendors remove their own owners" ON public.vendor_owners FOR DELETE TO authenticated
  USING (public.owns_vendor(vendor_id));

CREATE FUNCTION public.tidy_vendor_owner() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.owner_name := btrim(regexp_replace(NEW.owner_name, '\s+', ' ', 'g'));
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER tidy_vendor_owner BEFORE INSERT OR UPDATE ON public.vendor_owners
  FOR EACH ROW EXECUTE FUNCTION public.tidy_vendor_owner();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.vendor_owners
  FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();

CREATE OR REPLACE FUNCTION public.sync_market_image_usage() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old_path text; new_path text; owner_id uuid; candidate text;
BEGIN
 IF TG_TABLE_NAME='vendors' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.avatar_url; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.avatar_url; owner_id:=NEW.user_id; END IF;
 ELSIF TG_TABLE_NAME='vendor_owners' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.image_path; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.image_path; SELECT user_id INTO owner_id FROM public.vendors WHERE id=NEW.vendor_id; END IF;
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
  UPDATE public.market_images SET unused_since=CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=candidate) OR EXISTS(SELECT 1 FROM public.vendor_owners w WHERE w.image_path=candidate) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=candidate) OR EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=candidate) THEN NULL ELSE coalesce(unused_since,now()) END WHERE path=candidate;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.sync_market_image_usage() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER track_owner_image AFTER INSERT OR DELETE OR UPDATE ON public.vendor_owners
  FOR EACH ROW EXECUTE FUNCTION public.sync_market_image_usage();

CREATE OR REPLACE FUNCTION public.claim_unused_market_images() RETURNS TABLE(path text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 -- Discover abandoned uploads from older clients without reading file bytes.
 INSERT INTO public.market_images(path,unused_since) SELECT o.name,CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=o.name) OR EXISTS(SELECT 1 FROM public.vendor_owners w WHERE w.image_path=o.name) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=o.name) OR EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=o.name) THEN NULL ELSE now() END FROM storage.objects o WHERE o.bucket_id='market' ON CONFLICT DO NOTHING;
 RETURN QUERY WITH candidates AS (
 SELECT m.path FROM public.market_images m WHERE m.unused_since <= now()-interval '7 days' AND (m.deleting_at IS NULL OR m.deleting_at < now()-interval '1 hour') AND NOT EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=m.path) AND NOT EXISTS(SELECT 1 FROM public.vendor_owners w WHERE w.image_path=m.path) AND NOT EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=m.path) AND NOT EXISTS(SELECT 1 FROM public.product_reviews r WHERE r.product_image=m.path) ORDER BY m.path LIMIT 100 FOR UPDATE SKIP LOCKED
 ) UPDATE public.market_images m SET deleting_at=now() FROM candidates c WHERE m.path=c.path RETURNING m.path;
END $$;
REVOKE ALL ON FUNCTION public.claim_unused_market_images() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_unused_market_images() TO service_role;

DROP POLICY "Members view vendor market images" ON storage.objects;
CREATE POLICY "Members view vendor market images" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'market' AND (SELECT auth.uid()) IS NOT NULL AND (
    (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    OR EXISTS (SELECT 1 FROM public.vendors v WHERE v.avatar_url = objects.name)
    OR EXISTS (SELECT 1 FROM public.vendor_owners w WHERE w.image_path = objects.name)
    OR EXISTS (SELECT 1 FROM public.products p WHERE p.image_url = objects.name)
    OR EXISTS (SELECT 1 FROM public.product_reviews r WHERE r.product_image = objects.name)));