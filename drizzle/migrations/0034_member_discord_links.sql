ALTER TABLE public.member_profiles
  ADD COLUMN discord_user_id text CHECK (discord_user_id ~ '^[0-9]{15,21}$'),
  ADD COLUMN discord_name text CHECK (char_length(discord_name) BETWEEN 2 AND 32),
  ADD COLUMN discord_verified_at timestamptz,
  ADD COLUMN discord_verified_by uuid;
CREATE UNIQUE INDEX member_profiles_discord_user_id_key ON public.member_profiles(discord_user_id) WHERE discord_user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_member_discord_link(_target uuid, _discord_user_id text, _discord_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT (public.has_role(auth.uid(),'staff') OR public.has_role(auth.uid(),'moderator') OR public.has_role(auth.uid(),'admin')) THEN
    RAISE EXCEPTION 'Staff access required'; END IF;
  IF _target = auth.uid() THEN RAISE EXCEPTION 'You cannot verify your own Discord account'; END IF;
  IF nullif(trim(coalesce(_discord_user_id,'')),'') IS NULL THEN
    UPDATE public.member_profiles SET discord_user_id=NULL, discord_name=NULL, discord_verified_at=NULL, discord_verified_by=NULL WHERE user_id=_target;
  ELSE
    UPDATE public.member_profiles SET discord_user_id=trim(_discord_user_id), discord_name=trim(_discord_name), discord_verified_at=now(), discord_verified_by=auth.uid() WHERE user_id=_target;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_member_discord_link(uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_member_discord_link(uuid,text,text) TO authenticated;