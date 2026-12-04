CREATE TABLE public.membership_benefits (
 tier public.membership_tier PRIMARY KEY,
 benefits text[] NOT NULL DEFAULT '{}',
 updated_at timestamptz NOT NULL DEFAULT now(),
 updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 CONSTRAINT benefits_count CHECK (cardinality(benefits) <= 30)
);
GRANT SELECT, INSERT, UPDATE ON public.membership_benefits TO authenticated;
GRANT ALL ON public.membership_benefits TO service_role;
ALTER TABLE public.membership_benefits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Active members read benefits" ON public.membership_benefits FOR SELECT TO authenticated USING (public.member_session_active());
CREATE POLICY "Admins add benefits" ON public.membership_benefits FOR INSERT TO authenticated WITH CHECK (public.member_session_active() AND public.has_role(auth.uid(),'admin') AND updated_by=auth.uid());
CREATE POLICY "Admins edit benefits" ON public.membership_benefits FOR UPDATE TO authenticated USING (public.member_session_active() AND public.has_role(auth.uid(),'admin')) WITH CHECK (public.member_session_active() AND public.has_role(auth.uid(),'admin') AND updated_by=auth.uid());
INSERT INTO public.membership_benefits(tier) VALUES ('disciple'),('privileged'),('honored'),('exalted');
CREATE TABLE public.member_feedback (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
 submitted_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);
CREATE INDEX member_feedback_latest ON public.member_feedback(user_id,submitted_at DESC);
GRANT SELECT ON public.member_feedback TO authenticated;
GRANT ALL ON public.member_feedback TO service_role;
ALTER TABLE public.member_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read own feedback admins read all" ON public.member_feedback FOR SELECT TO authenticated USING (public.member_session_active() AND (user_id=auth.uid() OR public.has_role(auth.uid(),'admin')));
CREATE FUNCTION public.member_feedback_status() RETURNS TABLE(due boolean,next_due_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT COALESCE(max(submitted_at) + interval '7 days' <= now(),true),max(submitted_at)+interval '7 days' FROM public.member_feedback WHERE user_id=auth.uid() AND public.member_session_active();
$$;
CREATE FUNCTION public.submit_member_feedback(_request_id uuid,_body text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid; _latest timestamptz;
BEGIN
 IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Active member session required'; END IF;
 IF _request_id IS NULL OR _body IS NULL OR char_length(btrim(_body)) NOT BETWEEN 1 AND 4000 THEN RAISE EXCEPTION 'Enter a response of 1 to 4000 characters'; END IF;
 PERFORM 1 FROM public.profiles WHERE id=auth.uid() FOR UPDATE;
 SELECT id INTO _id FROM public.member_feedback WHERE request_id=_request_id AND user_id=auth.uid();
 IF _id IS NOT NULL THEN RETURN _id; END IF;
 SELECT max(submitted_at) INTO _latest FROM public.member_feedback WHERE user_id=auth.uid();
 IF _latest IS NOT NULL AND _latest + interval '7 days' > now() THEN RAISE EXCEPTION 'Feedback already submitted for this week'; END IF;
 INSERT INTO public.member_feedback(request_id,user_id,body) VALUES (_request_id,auth.uid(),btrim(_body)) RETURNING id INTO _id;
 RETURN _id;
END; $$;
CREATE FUNCTION public.review_member_feedback(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.member_session_active() OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 UPDATE public.member_feedback SET reviewed_at=now(),reviewed_by=auth.uid() WHERE id=_id AND reviewed_at IS NULL;
END; $$;
REVOKE ALL ON FUNCTION public.member_feedback_status(),public.submit_member_feedback(uuid,text),public.review_member_feedback(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.member_feedback_status(),public.submit_member_feedback(uuid,text),public.review_member_feedback(uuid) TO authenticated,service_role;