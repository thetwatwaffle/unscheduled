DROP POLICY "Members see earned badges" ON public.member_badges;
CREATE POLICY "Members see shown and own badges" ON public.member_badges FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR shown_position IS NOT NULL OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));