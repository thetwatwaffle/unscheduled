CREATE TABLE public.profiles (
 id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 display_name text NOT NULL,
 username text NOT NULL UNIQUE,
 discord_username text,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT profiles_username_canonical CHECK (username = lower(btrim(username)) AND length(username) BETWEEN 1 AND 80),
 CONSTRAINT profiles_display_name_length CHECK (length(display_name) BETWEEN 1 AND 80)
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TYPE public.app_role AS ENUM ('admin', 'member');
CREATE TABLE public.user_roles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 role public.app_role NOT NULL,
 UNIQUE(user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
CREATE POLICY "Members read their own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Members read own profile; admins read profiles" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

CREATE FUNCTION public.create_staff_account_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE account_username text; account_display_name text;
BEGIN
 account_display_name := coalesce(nullif(new.raw_app_meta_data->>'display_name',''), split_part(new.email, '@', 1), new.id::text);
 account_username := lower(btrim(coalesce(nullif(new.raw_app_meta_data->>'username',''), account_display_name)));
 INSERT INTO public.profiles(id, display_name, username, discord_username)
 VALUES (new.id, account_display_name, account_username, nullif(new.raw_app_meta_data->>'discord_username',''));
 INSERT INTO public.user_roles(user_id, role) VALUES (new.id, 'member');
 -- Signup is disabled. Only trusted administrative account creation reaches this bootstrap.
 -- Email updates never grant roles, and member provisioning uses random .invalid addresses.
 IF lower(new.email) = 'admin@trshub.info' THEN
  INSERT INTO public.user_roles(user_id, role) VALUES (new.id, 'admin');
 END IF;
 RETURN new;
END $$;
REVOKE ALL ON FUNCTION public.create_staff_account_profile() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER on_staff_account_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.create_staff_account_profile();

INSERT INTO public.profiles(id, display_name, username)
SELECT id, coalesce(email, id::text), id::text FROM auth.users ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles(user_id, role) SELECT id, 'member'::public.app_role FROM auth.users ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles(user_id, role) SELECT id, 'admin'::public.app_role FROM auth.users WHERE lower(email) = 'admin@trshub.info' AND email_confirmed_at IS NOT NULL ON CONFLICT DO NOTHING;

CREATE TABLE public.account_login_limits (
 bucket_key text PRIMARY KEY,
 attempts integer NOT NULL DEFAULT 1,
 window_started_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.account_login_limits TO service_role;
ALTER TABLE public.account_login_limits ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.allow_account_login(_bucket_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE n integer;
BEGIN
 INSERT INTO public.account_login_limits(bucket_key) VALUES (_bucket_key)
 ON CONFLICT (bucket_key) DO UPDATE SET
 attempts = CASE WHEN account_login_limits.window_started_at < now() - interval '10 minutes' THEN 1 ELSE account_login_limits.attempts + 1 END,
 window_started_at = CASE WHEN account_login_limits.window_started_at < now() - interval '10 minutes' THEN now() ELSE account_login_limits.window_started_at END
 RETURNING attempts INTO n;
 RETURN n <= 20;
END $$;
REVOKE ALL ON FUNCTION public.allow_account_login(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allow_account_login(text) TO service_role;