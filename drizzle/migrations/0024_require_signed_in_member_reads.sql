ALTER POLICY "Members browse vendors" ON public.vendors USING (auth.uid() IS NOT NULL);
ALTER POLICY "Members browse products" ON public.products USING (auth.uid() IS NOT NULL);
ALTER POLICY "Members browse options" ON public.product_options USING (auth.uid() IS NOT NULL);
ALTER POLICY "Members read reviews" ON public.product_reviews USING (auth.uid() IS NOT NULL);
ALTER POLICY "Members read categories" ON public.market_categories USING (auth.uid() IS NOT NULL);
ALTER POLICY "Members read subcategories" ON public.market_subcategories USING (auth.uid() IS NOT NULL);
ALTER POLICY "Members read rooms" ON public.chat_rooms USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS "Members view profile photos" ON storage.objects;
CREATE POLICY "Members view profile photos" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'member-profiles' AND (SELECT auth.uid()) IS NOT NULL AND (
    (storage.foldername(objects.name))[1] = (SELECT auth.uid()::text)
    OR EXISTS (SELECT 1 FROM public.member_profiles p WHERE p.avatar_path = objects.name OR p.banner_path = objects.name)
  ));