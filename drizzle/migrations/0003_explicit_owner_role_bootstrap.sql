CREATE OR REPLACE FUNCTION public.create_staff_account_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE account_username text; account_display_name text;
BEGIN
 account_display_name := coalesce(nullif(new.raw_app_meta_data->>'display_name',''), split_part(new.email, '@', 1), new.id::text);
 account_username := lower(btrim(coalesce(nullif(new.raw_app_meta_data->>'username',''), account_display_name)));
 INSERT INTO public.profiles(id, display_name, username, discord_username)
 VALUES (new.id, account_display_name, account_username, nullif(new.raw_app_meta_data->>'discord_username',''));
 INSERT INTO public.user_roles(user_id, role) VALUES (new.id, 'member');
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION public.create_staff_account_profile() FROM PUBLIC, anon, authenticated;