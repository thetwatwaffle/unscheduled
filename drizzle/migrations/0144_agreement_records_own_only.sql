DROP POLICY IF EXISTS "Members read own agreement" ON public.member_agreement_acceptances;
CREATE POLICY "Members read own agreement" ON public.member_agreement_acceptances
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.member_session_active()));