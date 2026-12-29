CREATE TABLE public.whats_new_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 80),
  intro text NOT NULL DEFAULT '' CHECK (char_length(intro) <= 400),
  items jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) BETWEEN 1 AND 12),
  badge_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(badge_ids) <= 6),
  show_from timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whats_new_posts_show_from_idx ON public.whats_new_posts (show_from DESC, id);
GRANT SELECT ON public.whats_new_posts TO authenticated;
GRANT ALL ON public.whats_new_posts TO service_role;
ALTER TABLE public.whats_new_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active sessions only" ON public.whats_new_posts AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Members read updates that have started" ON public.whats_new_posts FOR SELECT TO authenticated
  USING (show_from <= now());

CREATE TABLE public.whats_new_seen (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.whats_new_posts(id) ON DELETE CASCADE,
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX whats_new_seen_post_id_idx ON public.whats_new_seen (post_id);
GRANT SELECT, INSERT, UPDATE ON public.whats_new_seen TO authenticated;
GRANT ALL ON public.whats_new_seen TO service_role;
ALTER TABLE public.whats_new_seen ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active sessions only" ON public.whats_new_seen AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Members read their own seen mark" ON public.whats_new_seen FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Members set their own seen mark" ON public.whats_new_seen FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Members update their own seen mark" ON public.whats_new_seen FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));