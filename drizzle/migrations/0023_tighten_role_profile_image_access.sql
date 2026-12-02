CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT (_user_id = auth.uid() OR auth.uid() IS NULL OR EXISTS (SELECT 1 FROM public.user_roles a WHERE a.user_id = auth.uid() AND a.role = 'admin'))
  AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;

DROP POLICY IF EXISTS "Members read profiles" ON public.member_profiles;
CREATE POLICY "Members read profiles" ON public.member_profiles FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Members view vendor market images" ON storage.objects;
CREATE POLICY "Members view vendor market images" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'market' AND (SELECT auth.uid()) IS NOT NULL AND (
    (storage.foldername(objects.name))[1] = (SELECT auth.uid()::text)
    OR EXISTS (SELECT 1 FROM public.vendors v WHERE v.avatar_url = objects.name)
    OR EXISTS (SELECT 1 FROM public.products p WHERE p.image_url = objects.name)
  ));