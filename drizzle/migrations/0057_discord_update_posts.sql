CREATE TABLE public.discord_update_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE,
  version text NOT NULL UNIQUE CHECK (version ~ '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$'),
  notes text NOT NULL CHECK (char_length(notes) BETWEEN 1 AND 1800),
  message_url text NOT NULL UNIQUE,
  posted_by uuid NOT NULL,
  posted_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.discord_update_posts TO authenticated;
GRANT ALL ON public.discord_update_posts TO service_role;
ALTER TABLE public.discord_update_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active admins read Discord updates" ON public.discord_update_posts FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active());
CREATE POLICY "Active admins record Discord updates" ON public.discord_update_posts FOR INSERT TO authenticated
  WITH CHECK (posted_by = auth.uid() AND public.has_role(auth.uid(), 'admin') AND public.member_session_active());