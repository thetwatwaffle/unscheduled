CREATE TABLE public.pgp_public_keys (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 public_key text NOT NULL CHECK (length(public_key) BETWEEN 100 AND 20000 AND public_key LIKE '-----BEGIN PGP PUBLIC KEY BLOCK-----%'),
 fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{40,64}$'),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pgp_public_keys TO authenticated;
GRANT ALL ON public.pgp_public_keys TO service_role;
ALTER TABLE public.pgp_public_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members view PGP public keys" ON public.pgp_public_keys FOR SELECT TO authenticated USING (public.member_session_active());
CREATE TABLE public.pgp_key_backups (
 user_id uuid PRIMARY KEY REFERENCES public.pgp_public_keys(user_id) ON DELETE CASCADE,
 encrypted_private_key text NOT NULL CHECK (length(encrypted_private_key) BETWEEN 100 AND 30000 AND encrypted_private_key LIKE '-----BEGIN PGP PRIVATE KEY BLOCK-----%'),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pgp_key_backups TO authenticated;
GRANT ALL ON public.pgp_key_backups TO service_role;
ALTER TABLE public.pgp_key_backups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own PGP backup" ON public.pgp_key_backups FOR SELECT TO authenticated USING (user_id=auth.uid() AND public.member_session_active());
CREATE TABLE public.pgp_messages (
 id uuid PRIMARY KEY,
 sender_id uuid NOT NULL REFERENCES public.pgp_public_keys(user_id) ON DELETE CASCADE,
 recipient_id uuid NOT NULL REFERENCES public.pgp_public_keys(user_id) ON DELETE CASCADE,
 ciphertext text NOT NULL CHECK (length(ciphertext) BETWEEN 100 AND 60000 AND ciphertext LIKE '-----BEGIN PGP MESSAGE-----%'),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (sender_id <> recipient_id)
);
CREATE INDEX pgp_messages_sender_time ON public.pgp_messages(sender_id,created_at);
CREATE INDEX pgp_messages_recipient_time ON public.pgp_messages(recipient_id,created_at);
GRANT SELECT,INSERT ON public.pgp_messages TO authenticated;
GRANT ALL ON public.pgp_messages TO service_role;
ALTER TABLE public.pgp_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants read PGP messages" ON public.pgp_messages FOR SELECT TO authenticated USING ((auth.uid()=sender_id OR auth.uid()=recipient_id) AND public.member_session_active());
CREATE POLICY "Members send own PGP messages" ON public.pgp_messages FOR INSERT TO authenticated WITH CHECK (sender_id=auth.uid() AND public.member_session_active());
CREATE FUNCTION public.register_pgp_keys(_user_id uuid,_public_key text,_fingerprint text,_encrypted_private_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 INSERT INTO public.pgp_public_keys(user_id,public_key,fingerprint) VALUES(_user_id,_public_key,_fingerprint);
 INSERT INTO public.pgp_key_backups(user_id,encrypted_private_key) VALUES(_user_id,_encrypted_private_key);
END; $$;
REVOKE ALL ON FUNCTION public.register_pgp_keys(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.register_pgp_keys(uuid,text,text,text) TO service_role;