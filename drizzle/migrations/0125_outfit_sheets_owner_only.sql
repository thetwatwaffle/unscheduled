-- Wearable outfit sheets (waffle-dash/<character>-outfit-<outfit>.png) are paid content: only that pack's owner may fetch them.
CREATE POLICY "Outfit sheets only for pack owners" ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
USING (
  bucket_id <> 'game-assets'
  OR storage.objects.name !~ '^waffle-dash/[a-z0-9-]+-outfit-[a-z0-9-]+\.png$'
  OR EXISTS (
    SELECT 1 FROM public.waffle_dash_outfit_packs p
     WHERE p.user_id = (SELECT auth.uid())
       AND p.character_id = substring(storage.objects.name from '^waffle-dash/([a-z0-9-]+)-outfit-')
  )
);