ALTER POLICY "Authors or mods remove reviews" ON public.product_reviews
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'moderator'::public.app_role)));
ALTER POLICY "Authors or mods remove reviews" ON public.product_reviews RENAME TO "Staff remove reviews";