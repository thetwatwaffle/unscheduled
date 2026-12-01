DROP POLICY IF EXISTS "Members view market images" ON storage.objects;
CREATE POLICY "Members view vendor market images" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'market'
  AND (
    (storage.foldername(name))[1] = (select auth.uid()::text)
    OR EXISTS (SELECT 1 FROM public.vendors v WHERE v.user_id::text = (storage.foldername(name))[1])
  )
);