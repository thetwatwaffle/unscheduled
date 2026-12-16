-- Which character outfit packs a member owns. Payment happens off-site; an admin switches the pack on.
CREATE TABLE public.waffle_dash_outfit_packs (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  character_id text NOT NULL CHECK (character_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  granted_by uuid,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, character_id)
);
REVOKE ALL ON public.waffle_dash_outfit_packs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.waffle_dash_outfit_packs TO authenticated;
GRANT ALL ON public.waffle_dash_outfit_packs TO service_role;
ALTER TABLE public.waffle_dash_outfit_packs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read their own outfit packs" ON public.waffle_dash_outfit_packs FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Admins read every outfit pack" ON public.waffle_dash_outfit_packs FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Active outfit pack sessions" ON public.waffle_dash_outfit_packs AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());

-- The only way a pack is switched on or off. Character ids mirror src/games/waffle-dash/characters.ts.
CREATE FUNCTION public.set_waffle_dash_outfit_pack(_user_id uuid, _character_id text, _enabled boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT public.has_role(auth.uid(), 'admin')
     OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only admins can change outfit packs.' USING ERRCODE = '42501';
  END IF;
  IF _enabled IS NULL OR _character_id IS NULL OR _character_id <> ALL (ARRAY[
    'classic-waffle', 'kryptic', 'rasta-scientist', 'waffle-professor', 'funky-skunky', 'tentacle-wizard', 'masked-operative',
    'grey-alien', 'dj-speaker', 'straw-hat', 'thinklikeh20', 'syrup', 'joe-b', 'nymphmare', 'santa-waffle']) THEN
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