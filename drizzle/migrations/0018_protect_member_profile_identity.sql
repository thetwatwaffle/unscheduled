REVOKE UPDATE,INSERT,DELETE ON public.member_profiles FROM authenticated,anon;
GRANT UPDATE(avatar_path,banner_path,bio,favorite_vendor_id,favorite_product_id) ON public.member_profiles TO authenticated;
CREATE OR REPLACE FUNCTION public.validate_member_profile_images() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Account identity cannot be changed'; END IF;
 IF NEW.display_name IS DISTINCT FROM OLD.display_name AND NEW.display_name IS DISTINCT FROM (SELECT display_name FROM public.profiles WHERE id=NEW.user_id) THEN RAISE EXCEPTION 'Display names are staff managed'; END IF;
 IF NEW.avatar_path IS NOT NULL AND split_part(NEW.avatar_path,'/',1) IS DISTINCT FROM NEW.user_id::text THEN RAISE EXCEPTION 'Use your own profile picture'; END IF;
 IF NEW.banner_path IS NOT NULL AND split_part(NEW.banner_path,'/',1) IS DISTINCT FROM NEW.user_id::text THEN RAISE EXCEPTION 'Use your own banner'; END IF;
 RETURN NEW; END $$;
UPDATE public.member_profiles m SET display_name=p.display_name FROM public.profiles p WHERE m.user_id=p.id AND m.display_name IS DISTINCT FROM p.display_name;