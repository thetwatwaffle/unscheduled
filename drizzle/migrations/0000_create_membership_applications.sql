CREATE TABLE public.membership_applications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 preferred_name text NOT NULL CHECK (char_length(preferred_name) BETWEEN 1 AND 100),
 discord_username text NOT NULL CHECK (char_length(discord_username) BETWEEN 1 AND 100),
 email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 255),
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
 contribution text NOT NULL DEFAULT '' CHECK (char_length(contribution) <= 2000)
);
GRANT ALL ON public.membership_applications TO service_role;
REVOKE ALL ON public.membership_applications FROM anon, authenticated;
ALTER TABLE public.membership_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Visitors cannot access applications" ON public.membership_applications FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);