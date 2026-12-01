CREATE TABLE public.member_profiles (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 display_name text NOT NULL,
 avatar_path text,
 banner_path text,
 bio text NOT NULL DEFAULT '' CHECK(length(bio)<=2000),
 favorite_vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL,
 favorite_product_id uuid REFERENCES public.products(id) ON DELETE SET NULL
);
GRANT SELECT ON public.member_profiles TO authenticated;
GRANT UPDATE(avatar_path,banner_path,bio,favorite_vendor_id,favorite_product_id) ON public.member_profiles TO authenticated;
GRANT ALL ON public.member_profiles TO service_role;
ALTER TABLE public.member_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read profiles" ON public.member_profiles FOR SELECT TO authenticated USING(true);
CREATE POLICY "Members edit own profile" ON public.member_profiles FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE POLICY "Active sessions only" ON public.member_profiles AS RESTRICTIVE FOR ALL TO authenticated USING(public.member_session_active()) WITH CHECK(public.member_session_active());
INSERT INTO public.member_profiles(user_id,display_name) SELECT id,display_name FROM public.profiles;
CREATE FUNCTION public.sync_member_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN INSERT INTO public.member_profiles(user_id,display_name) VALUES(NEW.id,NEW.display_name) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name; RETURN NEW; END $$;
CREATE TRIGGER sync_member_profile AFTER INSERT OR UPDATE OF display_name ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.sync_member_profile();
REVOKE ALL ON FUNCTION public.sync_member_profile() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.validate_member_profile_images() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.avatar_path IS NOT NULL AND split_part(NEW.avatar_path,'/',1) IS DISTINCT FROM NEW.user_id::text THEN RAISE EXCEPTION 'Use your own profile picture'; END IF;
 IF NEW.banner_path IS NOT NULL AND split_part(NEW.banner_path,'/',1) IS DISTINCT FROM NEW.user_id::text THEN RAISE EXCEPTION 'Use your own banner'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER validate_member_profile_images BEFORE UPDATE ON public.member_profiles FOR EACH ROW EXECUTE FUNCTION public.validate_member_profile_images();

CREATE TABLE public.member_friends (
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 friend_id uuid NOT NULL REFERENCES public.member_profiles(user_id) ON DELETE CASCADE,
 PRIMARY KEY(owner_id,friend_id), CHECK(owner_id<>friend_id)
);
GRANT SELECT,INSERT,DELETE ON public.member_friends TO authenticated;
GRANT ALL ON public.member_friends TO service_role;
ALTER TABLE public.member_friends ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own private friends" ON public.member_friends FOR ALL TO authenticated USING(owner_id=auth.uid()) WITH CHECK(owner_id=auth.uid());
CREATE POLICY "Active sessions only" ON public.member_friends AS RESTRICTIVE FOR ALL TO authenticated USING(public.member_session_active()) WITH CHECK(public.member_session_active());
CREATE TABLE public.member_presence (user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, session_id uuid NOT NULL, last_seen_at timestamptz NOT NULL DEFAULT now(), active boolean NOT NULL DEFAULT true, PRIMARY KEY(user_id,session_id));
GRANT ALL ON public.member_presence TO service_role;
ALTER TABLE public.member_presence ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.record_member_presence(_session_id uuid,_active boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT public.member_session_active() OR _session_id IS NULL OR _active IS NULL THEN RAISE EXCEPTION 'Active session required'; END IF;
 INSERT INTO public.member_presence(user_id,session_id,active) VALUES(auth.uid(),_session_id,_active) ON CONFLICT(user_id,session_id) DO UPDATE SET last_seen_at=now(),active=excluded.active;
 DELETE FROM public.member_presence WHERE user_id=auth.uid() AND last_seen_at<now()-interval '1 day';
 END $$;
REVOKE ALL ON FUNCTION public.record_member_presence(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_member_presence(uuid,boolean) TO authenticated;
CREATE FUNCTION public.online_members() RETURNS TABLE(user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT DISTINCT p.user_id FROM public.member_presence p WHERE public.member_session_active() AND p.active AND p.last_seen_at>now()-interval '60 seconds' AND NOT EXISTS(SELECT 1 FROM public.account_restrictions r WHERE r.user_id=p.user_id AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until>now()));
$$;
REVOKE ALL ON FUNCTION public.online_members() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.online_members() TO authenticated;