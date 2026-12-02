CREATE TABLE public.vendor_applications (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL,
 applicant_username text NOT NULL,
 answers jsonb NOT NULL,
 evidence_paths text[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT vendor_evidence_count CHECK (cardinality(evidence_paths) BETWEEN 1 AND 5),
 CONSTRAINT vendor_answers_object CHECK (jsonb_typeof(answers) = 'object')
);
GRANT SELECT ON public.vendor_applications TO authenticated;
GRANT ALL ON public.vendor_applications TO service_role;
ALTER TABLE public.vendor_applications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active admins read vendor applications" ON public.vendor_applications FOR SELECT TO authenticated USING (public.member_session_active() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Vendor applications require active sessions" ON public.vendor_applications AS RESTRICTIVE FOR ALL TO authenticated USING (public.member_session_active()) WITH CHECK (public.member_session_active());
CREATE POLICY "Active admins read submitted vendor evidence" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'vendor-applications' AND public.member_session_active() AND public.has_role(auth.uid(), 'admin') AND EXISTS (SELECT 1 FROM public.vendor_applications a WHERE storage.objects.name = ANY(a.evidence_paths)));