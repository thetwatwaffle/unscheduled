ALTER TABLE public.chat_messages ADD COLUMN reply_to_id uuid;

CREATE OR REPLACE FUNCTION public.validate_chat_reply()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.reply_to_id IS DISTINCT FROM OLD.reply_to_id THEN
      RAISE EXCEPTION 'A reply target cannot be changed';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.reply_to_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.chat_messages m
    WHERE m.id = NEW.reply_to_id AND m.room_id = NEW.room_id AND m.removed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'That message can no longer be replied to';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.validate_chat_reply() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER validate_chat_reply
BEFORE INSERT OR UPDATE OF reply_to_id ON public.chat_messages
FOR EACH ROW EXECUTE FUNCTION public.validate_chat_reply();