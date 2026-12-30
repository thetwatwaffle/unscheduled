-- The member directory limit was only applied on screen: any signed-in member could read every profile row.

ALTER POLICY "Members read profiles" ON public.member_profiles
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.member_has_feature_access(auth.uid(), 'members'))
  );

-- Names and profile pictures for members who may not open the directory, so chat, reviews and
-- messages can still label people. Returns nothing to callers who can read the profiles themselves.
CREATE OR REPLACE FUNCTION public.member_name_cards()
RETURNS TABLE (user_id uuid, display_name text, avatar_path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT p.user_id, p.display_name, p.avatar_path
  FROM public.member_profiles p
  WHERE auth.uid() IS NOT NULL
    AND public.member_session_active()
    AND public.member_device_access()
    AND NOT public.member_has_feature_access(auth.uid(), 'members')
    AND p.user_id <> auth.uid();
$$;
REVOKE ALL ON FUNCTION public.member_name_cards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_name_cards() TO authenticated, service_role;

-- Which stored profile photo a member may open: any profile picture, but another member's banner
-- only with directory access. The old rule looked the photo up through the profile rows themselves.
CREATE OR REPLACE FUNCTION public.profile_photo_visible(_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.member_profiles p
    WHERE p.avatar_path = _name
       OR (p.banner_path = _name AND (p.user_id = auth.uid() OR public.member_has_feature_access(auth.uid(), 'members')))
  );
$$;
REVOKE ALL ON FUNCTION public.profile_photo_visible(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_photo_visible(text) TO authenticated, service_role;

ALTER POLICY "Members view profile photos" ON storage.objects
  USING (
    bucket_id = 'member-profiles'
    AND (SELECT auth.uid()) IS NOT NULL
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid()::text)
      OR public.profile_photo_visible(name)
    )
  );