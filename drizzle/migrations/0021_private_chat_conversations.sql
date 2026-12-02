CREATE TABLE public.private_chats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id text NOT NULL UNIQUE,
  member_a uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_b uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (member_a <> member_b)
);
GRANT SELECT, INSERT ON public.private_chats TO authenticated;
GRANT ALL ON public.private_chats TO service_role;
ALTER TABLE public.private_chats ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active sessions only" ON public.private_chats AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());
CREATE POLICY "Participants read their conversations" ON public.private_chats FOR SELECT TO authenticated USING (auth.uid() IN (member_a, member_b));
CREATE POLICY "Creator opens a conversation" ON public.private_chats FOR INSERT TO authenticated WITH CHECK (auth.uid() = member_a);