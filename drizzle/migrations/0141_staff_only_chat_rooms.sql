ALTER TABLE public.chat_rooms ADD COLUMN minimum_role public.app_role NOT NULL DEFAULT 'member';
ALTER TABLE public.chat_categories ADD COLUMN minimum_role public.app_role NOT NULL DEFAULT 'member';

CREATE FUNCTION public.chat_role_rank(_role public.app_role) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = public AS
$$ SELECT CASE _role WHEN 'admin' THEN 3 WHEN 'moderator' THEN 2 WHEN 'staff' THEN 1 ELSE 0 END $$;

CREATE FUNCTION public.my_chat_role_rank() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT COALESCE(max(public.chat_role_rank(role)), 0) FROM public.user_roles WHERE user_id = auth.uid() $$;

REVOKE ALL ON FUNCTION public.chat_role_rank(public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_chat_role_rank() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_role_rank(public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_chat_role_rank() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_access_chat_room(_room_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _room public.chat_rooms%ROWTYPE;
  _override text;
  _only uuid;
  _mine integer;
  _needed integer;
BEGIN
  IF NOT public.member_has_feature_access(auth.uid(), 'chat') THEN RETURN false; END IF;
  _mine := public.my_chat_role_rank();
  IF _mine >= 3 THEN RETURN true; END IF;
  SELECT * INTO _room FROM public.chat_rooms r WHERE r.id = _room_id;
  IF NOT FOUND THEN RETURN _mine >= 1; END IF;
  -- Staff-only rooms: the room's own level and its category's level both apply, and nothing below overrides them.
  _needed := GREATEST(public.chat_role_rank(_room.minimum_role),
    COALESCE((SELECT public.chat_role_rank(c.minimum_role) FROM public.chat_categories c WHERE c.id = _room.category_id), 0));
  IF _mine < _needed THEN RETURN false; END IF;
  IF _room.parent_id IS NOT NULL AND NOT public.can_access_chat_room(_room.parent_id) THEN RETURN false; END IF;
  IF _mine >= 1 THEN RETURN true; END IF;
  -- A vendor's invited customers never enter another vendor's room, whatever else allows it.
  IF _room.vendor_id IS NOT NULL THEN
    _only := public.member_exclusive_vendor();
    IF _only IS NOT NULL AND _room.vendor_id <> _only THEN RETURN false; END IF;
  END IF;
  SELECT a.access INTO _override FROM public.chat_room_access a WHERE a.room_id = _room_id AND a.user_id = auth.uid();
  IF _override IS NOT NULL THEN RETURN _override = 'allow'; END IF;
  RETURN public.membership_tier_rank(COALESCE((SELECT t.tier FROM public.member_tiers t WHERE t.user_id = auth.uid()), 'disciple'::public.membership_tier)) >= public.membership_tier_rank(_room.minimum_tier);
END;
$function$;

CREATE POLICY "Staff categories stay hidden" ON public.chat_categories AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.my_chat_role_rank()) >= public.chat_role_rank(minimum_role))
  WITH CHECK ((SELECT public.my_chat_role_rank()) >= public.chat_role_rank(minimum_role));

-- Deleting a category moves its channels to Uncategorized; they must not open up to everyone when that happens.
CREATE FUNCTION public.keep_staff_only_on_category_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.chat_rooms SET minimum_role = OLD.minimum_role
   WHERE category_id = OLD.id AND public.chat_role_rank(minimum_role) < public.chat_role_rank(OLD.minimum_role);
  RETURN OLD;
END $$;
CREATE TRIGGER keep_staff_only_on_category_delete BEFORE DELETE ON public.chat_categories
  FOR EACH ROW EXECUTE FUNCTION public.keep_staff_only_on_category_delete();