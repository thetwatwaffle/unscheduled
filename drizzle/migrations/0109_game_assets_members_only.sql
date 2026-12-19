CREATE POLICY "Active members read game assets" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'game-assets' AND (SELECT public.member_session_active()));