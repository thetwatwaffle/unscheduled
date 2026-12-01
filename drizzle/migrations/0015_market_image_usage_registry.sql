CREATE TABLE public.market_images (path text PRIMARY KEY, unused_since timestamptz, deleting_at timestamptz);
GRANT ALL ON public.market_images TO service_role;
ALTER TABLE public.market_images ENABLE ROW LEVEL SECURITY;
INSERT INTO public.market_images(path,unused_since) SELECT o.name, CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=o.name) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=o.name) THEN NULL ELSE now() END FROM storage.objects o WHERE o.bucket_id='market';

CREATE FUNCTION public.sync_market_image_usage() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old_path text; new_path text; owner_id uuid; candidate text;
BEGIN
 IF TG_TABLE_NAME='vendors' THEN
  IF TG_OP <> 'INSERT' THEN old_path:=OLD.avatar_url; END IF;
  IF TG_OP <> 'DELETE' THEN new_path:=NEW.avatar_url; owner_id:=NEW.user_id; END IF;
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
  IF candidate=new_path AND EXISTS(SELECT 1 FROM public.market_images WHERE path=candidate AND deleting_at IS NOT NULL) THEN RAISE EXCEPTION 'Picture expired; upload it again'; END IF;
  UPDATE public.market_images SET unused_since=CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=candidate) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=candidate) THEN NULL ELSE coalesce(unused_since,now()) END WHERE path=candidate;
 END LOOP;
 RETURN NULL;
END $$;
CREATE TRIGGER track_vendor_image AFTER INSERT OR UPDATE OR DELETE ON public.vendors FOR EACH ROW EXECUTE FUNCTION public.sync_market_image_usage();
CREATE TRIGGER track_product_image AFTER INSERT OR UPDATE OR DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION public.sync_market_image_usage();
REVOKE ALL ON FUNCTION public.sync_market_image_usage() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.register_market_image(_path text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.member_session_active() OR NOT EXISTS(SELECT 1 FROM public.vendors WHERE user_id=auth.uid()) OR split_part(_path,'/',1) IS DISTINCT FROM auth.uid()::text THEN RAISE EXCEPTION 'Vendor access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='market' AND o.name=_path) THEN RAISE EXCEPTION 'Picture not found'; END IF;
 INSERT INTO public.market_images(path,unused_since) VALUES(_path,now()) ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.register_market_image(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_market_image(text) TO authenticated;

CREATE FUNCTION public.claim_unused_market_images() RETURNS TABLE(path text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 -- Discover abandoned uploads from older clients without reading file bytes.
 INSERT INTO public.market_images(path,unused_since) SELECT o.name,CASE WHEN EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=o.name) OR EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=o.name) THEN NULL ELSE now() END FROM storage.objects o WHERE o.bucket_id='market' ON CONFLICT DO NOTHING;
 RETURN QUERY WITH candidates AS (
 SELECT m.path FROM public.market_images m WHERE m.unused_since <= now()-interval '7 days' AND (m.deleting_at IS NULL OR m.deleting_at < now()-interval '1 hour') AND NOT EXISTS(SELECT 1 FROM public.vendors v WHERE v.avatar_url=m.path) AND NOT EXISTS(SELECT 1 FROM public.products p WHERE p.image_url=m.path) ORDER BY m.path LIMIT 100 FOR UPDATE SKIP LOCKED
 ) UPDATE public.market_images m SET deleting_at=now() FROM candidates c WHERE m.path=c.path RETURNING m.path;
END $$;
REVOKE ALL ON FUNCTION public.claim_unused_market_images() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_unused_market_images() TO service_role;