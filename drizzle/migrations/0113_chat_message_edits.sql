ALTER TABLE public.chat_messages ADD COLUMN edited_at timestamptz;

CREATE OR REPLACE FUNCTION public.validate_chat_edit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.body IS DISTINCT FROM OLD.body THEN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM OLD.author_id THEN
      RAISE EXCEPTION 'Only the author can edit a message';
    END IF;
    IF OLD.removed_at IS NOT NULL OR NEW.removed_at IS NOT NULL THEN
      RAISE EXCEPTION 'A removed message cannot be edited';
    END IF;
    NEW.edited_at := now();
  ELSE
    NEW.edited_at := OLD.edited_at;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.validate_chat_edit() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER validate_chat_edit
BEFORE UPDATE ON public.chat_messages
FOR EACH ROW EXECUTE FUNCTION public.validate_chat_edit();

GRANT UPDATE (body) ON public.chat_messages TO authenticated;