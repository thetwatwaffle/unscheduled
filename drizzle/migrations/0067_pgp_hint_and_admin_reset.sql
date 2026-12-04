ALTER TABLE public.pgp_key_backups ADD COLUMN passphrase_hint text CHECK (passphrase_hint IS NULL OR length(passphrase_hint) <= 120);

CREATE FUNCTION public.set_pgp_passphrase_hint(_hint text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Please sign in again.'; END IF;
 UPDATE public.pgp_key_backups SET passphrase_hint = NULLIF(btrim(_hint),'') WHERE user_id = auth.uid();
END; $$;
REVOKE ALL ON FUNCTION public.set_pgp_passphrase_hint(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_pgp_passphrase_hint(text) TO authenticated;

CREATE TABLE public.pgp_key_resets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 target_user_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 old_fingerprint text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pgp_key_resets TO authenticated;
GRANT ALL ON public.pgp_key_resets TO service_role;
ALTER TABLE public.pgp_key_resets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read PGP key resets" ON public.pgp_key_resets FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') AND public.member_session_active());

CREATE FUNCTION public.admin_reset_pgp_keys(_target uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _fp text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only admins can reset chat keys.'; END IF;
 IF _target = auth.uid() THEN RAISE EXCEPTION 'You cannot reset your own chat keys.'; END IF;
 IF public.has_role(_target,'admin') AND NOT public.is_site_owner() THEN RAISE EXCEPTION 'Only the owner can reset an admin''s chat keys.'; END IF;
 SELECT fingerprint INTO _fp FROM public.pgp_public_keys WHERE user_id = _target;
 IF _fp IS NULL THEN RAISE EXCEPTION 'This member has no chat keys.'; END IF;
 INSERT INTO public.pgp_key_resets(target_user_id, actor_id, old_fingerprint) VALUES (_target, auth.uid(), _fp);
 DELETE FROM public.pgp_public_keys WHERE user_id = _target;
END; $$;
REVOKE ALL ON FUNCTION public.admin_reset_pgp_keys(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_pgp_keys(uuid) TO authenticated;