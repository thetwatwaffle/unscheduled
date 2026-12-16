CREATE OR REPLACE FUNCTION public.set_waffle_dash_outfit_pack(_user_id uuid, _character_id text, _enabled boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT public.has_role(auth.uid(), 'admin')
     OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only admins can change outfit packs.' USING ERRCODE = '42501';
  END IF;
  IF _enabled IS NULL OR _character_id IS NULL OR _character_id <> ALL (ARRAY[
    'classic-waffle', 'kryptic', 'rasta-scientist', 'waffle-professor', 'funky-skunky', 'tentacle-wizard', 'masked-operative',
    'grey-alien', 'dj-speaker', 'straw-hat', 'thinklikeh20', 'syrup', 'joe-b', 'nymphmare']) THEN
    RAISE EXCEPTION 'Unknown character.' USING ERRCODE = '22023';
  END IF;
  IF _user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id) THEN
    RAISE EXCEPTION 'Unknown member.' USING ERRCODE = '22023';
  END IF;
  IF _enabled THEN
    INSERT INTO public.waffle_dash_outfit_packs (user_id, character_id, granted_by)
    VALUES (_user_id, _character_id, auth.uid())
    ON CONFLICT (user_id, character_id) DO NOTHING;
  ELSE
    DELETE FROM public.waffle_dash_outfit_packs o WHERE o.user_id = _user_id AND o.character_id = _character_id;
  END IF;
  RETURN jsonb_build_object('status', CASE WHEN _enabled THEN 'enabled' ELSE 'disabled' END);
END $$;
REVOKE EXECUTE ON FUNCTION public.set_waffle_dash_outfit_pack(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_waffle_dash_outfit_pack(uuid, text, boolean) TO authenticated;