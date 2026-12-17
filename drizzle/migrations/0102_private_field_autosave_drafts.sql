CREATE TABLE public.member_form_drafts (user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, form_key text NOT NULL CHECK (length(form_key) BETWEEN 1 AND 160), field_key text NOT NULL CHECK (length(field_key) BETWEEN 1 AND 100 AND field_key !~* '(password|pin|secret|passphrase|token)'), value jsonb NOT NULL CHECK (pg_column_size(value) <= 32768), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,form_key,field_key));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.member_form_drafts TO authenticated;
GRANT ALL ON public.member_form_drafts TO service_role;
ALTER TABLE public.member_form_drafts ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_drafts ON public.member_form_drafts FOR ALL TO authenticated USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());
CREATE POLICY active_session ON public.member_form_drafts AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());
CREATE TRIGGER block_view_as_drafts BEFORE INSERT OR UPDATE OR DELETE ON public.member_form_drafts FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();