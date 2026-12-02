CREATE TABLE public.chat_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_categories TO authenticated;
GRANT ALL ON public.chat_categories TO service_role;
ALTER TABLE public.chat_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read categories" ON public.chat_categories FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
CREATE POLICY "Admins manage categories" ON public.chat_categories FOR ALL TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Active sessions only" ON public.chat_categories AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

ALTER TABLE public.chat_rooms
  ADD COLUMN category_id uuid REFERENCES public.chat_categories(id) ON DELETE SET NULL,
  ADD COLUMN parent_id uuid REFERENCES public.chat_rooms(id) ON DELETE CASCADE,
  ADD COLUMN position integer NOT NULL DEFAULT 0;
CREATE INDEX chat_rooms_category_idx ON public.chat_rooms(category_id);
CREATE INDEX chat_rooms_parent_idx ON public.chat_rooms(parent_id);

GRANT INSERT, DELETE ON public.chat_rooms TO authenticated;
GRANT UPDATE (name, description, category_id, position) ON public.chat_rooms TO authenticated;
CREATE POLICY "Admins create rooms" ON public.chat_rooms FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin') AND created_by = auth.uid());
CREATE POLICY "Admins edit rooms" ON public.chat_rooms FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete rooms" ON public.chat_rooms FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE FUNCTION public.validate_chat_room_tree() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE p public.chat_rooms;
BEGIN
  IF NEW.parent_id IS NOT NULL THEN
    SELECT * INTO p FROM public.chat_rooms WHERE id = NEW.parent_id;
    IF p.id IS NULL THEN RAISE EXCEPTION 'Parent channel not found'; END IF;
    IF p.parent_id IS NOT NULL THEN RAISE EXCEPTION 'Threads can only be created under a channel'; END IF;
    NEW.category_id := p.category_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_chat_room_tree() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_chat_room_tree BEFORE INSERT OR UPDATE ON public.chat_rooms FOR EACH ROW EXECUTE FUNCTION public.validate_chat_room_tree();

WITH c AS (INSERT INTO public.chat_categories (name, position) VALUES ('Community', 0) RETURNING id)
UPDATE public.chat_rooms SET category_id = (SELECT id FROM c) WHERE parent_id IS NULL;