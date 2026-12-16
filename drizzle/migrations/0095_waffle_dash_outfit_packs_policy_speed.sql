DROP POLICY "Members read their own outfit packs" ON public.waffle_dash_outfit_packs;
DROP POLICY "Admins read every outfit pack" ON public.waffle_dash_outfit_packs;
CREATE POLICY "Members read their own outfit packs, admins read all" ON public.waffle_dash_outfit_packs FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));