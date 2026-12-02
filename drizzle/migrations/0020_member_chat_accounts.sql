CREATE TABLE public.chat_accounts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  matrix_user_id text NOT NULL UNIQUE,
  matrix_password text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.chat_accounts TO service_role;
ALTER TABLE public.chat_accounts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.allow_chat_session(_bucket_key text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  INSERT INTO public.account_login_limits(bucket_key) VALUES (_bucket_key)
  ON CONFLICT (bucket_key) DO UPDATE SET
    attempts = CASE WHEN account_login_limits.window_started_at < now() - interval '10 minutes' THEN 1 ELSE account_login_limits.attempts + 1 END,
    window_started_at = CASE WHEN account_login_limits.window_started_at < now() - interval '10 minutes' THEN now() ELSE account_login_limits.window_started_at END
  RETURNING attempts INTO n;
  RETURN n <= 12;
END $$;
REVOKE ALL ON FUNCTION public.allow_chat_session(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allow_chat_session(text) TO service_role;