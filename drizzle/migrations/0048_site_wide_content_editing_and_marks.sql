CREATE OR REPLACE FUNCTION public.can_manage_site_content()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.member_session_active()
    AND public.has_role(auth.uid(), 'admin')
    AND auth.uid() IN (
      '0a1b5453-9ad7-4d9c-8785-905a71ca118f'::uuid,
      'e3461994-93a1-4710-b27c-f24087af74aa'::uuid,
      '41e5eb2f-ec6c-4379-bc35-e86b80845dec'::uuid
    );
$$;
REVOKE EXECUTE ON FUNCTION public.can_manage_site_content() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_site_content() TO authenticated, service_role;

DROP POLICY "Admins manage text overrides" ON public.member_text_overrides;
CREATE POLICY "Designated accounts manage text overrides" ON public.member_text_overrides
FOR ALL TO authenticated
USING (public.can_manage_site_content())
WITH CHECK (public.can_manage_site_content() AND updated_by = auth.uid());

GRANT SELECT ON public.member_text_overrides TO anon;
CREATE POLICY "Visitors read public page text overrides" ON public.member_text_overrides
FOR SELECT TO anon
USING (route_path IN (
  '/', '/apply', '/contact', '/terms', '/policies',
  '/policies/governance', '/policies/community-standards', '/policies/event-prize',
  '/auth', '/forgot-password', '/reset-password'
));

CREATE TABLE public.site_page_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_path text NOT NULL CHECK (length(route_path) BETWEEN 1 AND 200 AND route_path LIKE '/%'),
  selector text NOT NULL CHECK (char_length(selector) BETWEEN 1 AND 4000),
  anchor_text text NOT NULL DEFAULT '' CHECK (char_length(anchor_text) <= 500),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  offset_x double precision NOT NULL CHECK (offset_x BETWEEN 0 AND 1),
  offset_y double precision NOT NULL CHECK (offset_y BETWEEN 0 AND 1),
  page_x integer NOT NULL CHECK (page_x >= 0),
  page_y integer NOT NULL CHECK (page_y >= 0),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_page_marks TO authenticated;
GRANT ALL ON public.site_page_marks TO service_role;
ALTER TABLE public.site_page_marks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Designated accounts read page marks" ON public.site_page_marks
FOR SELECT TO authenticated USING (public.can_manage_site_content());
CREATE POLICY "Designated accounts manage page marks" ON public.site_page_marks
FOR ALL TO authenticated
USING (public.can_manage_site_content())
WITH CHECK (public.can_manage_site_content());