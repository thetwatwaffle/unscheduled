CREATE TABLE public.chat_moderation_service (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton = true),
  access_token text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.chat_moderation_service TO service_role;
ALTER TABLE public.chat_moderation_service ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.chat_moderation_service IS 'Server-only Synapse moderation authority; never return credentials to browsers or log them.';