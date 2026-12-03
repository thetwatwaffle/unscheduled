CREATE TABLE public.vendor_store_policies (
  vendor_id uuid PRIMARY KEY REFERENCES public.vendors(id) ON DELETE CASCADE,
  harm_reduction jsonb NOT NULL DEFAULT '{}'::jsonb,
  harm_reduction_status text NOT NULL DEFAULT 'missing' CHECK (harm_reduction_status IN ('missing','completed','exemption_pending','exempt','exemption_denied')),
  exemption_note text NOT NULL DEFAULT '',
  review_note text NOT NULL DEFAULT '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  terms jsonb NOT NULL DEFAULT '{}'::jsonb,
  requested_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vendor_store_policies TO authenticated;
GRANT ALL ON public.vendor_store_policies TO service_role;
ALTER TABLE public.vendor_store_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members read store policies" ON public.vendor_store_policies FOR SELECT TO authenticated USING (public.member_session_active());

CREATE OR REPLACE FUNCTION public.save_vendor_store_policies(_harm jsonb, _terms jsonb, _request_exemption boolean, _exemption_note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _vendor uuid; _h jsonb := '{}'::jsonb; _t jsonb := '{}'::jsonb; _k text; _v text; _status text; _prev text;
BEGIN
  IF NOT public.member_session_active() THEN RAISE EXCEPTION 'Session inactive'; END IF;
  SELECT id INTO _vendor FROM public.vendors WHERE user_id = auth.uid();
  IF _vendor IS NULL THEN RAISE EXCEPTION 'Only vendors can save store policies'; END IF;
  FOREACH _k IN ARRAY ARRAY['products','safe_use','risks','emergency'] LOOP
    _v := left(btrim(coalesce(_harm->>_k,'')), 1500);
    IF _v <> '' THEN _h := _h || jsonb_build_object(_k,_v); END IF;
  END LOOP;
  FOREACH _k IN ARRAY ARRAY['requirements','processing','problems','commitment'] LOOP
    _v := left(btrim(coalesce(_terms->>_k,'')), 1500);
    IF _v <> '' THEN _t := _t || jsonb_build_object(_k,_v); END IF;
  END LOOP;
  SELECT harm_reduction_status INTO _prev FROM public.vendor_store_policies WHERE vendor_id = _vendor;
  IF coalesce(_request_exemption,false) THEN
    _status := CASE WHEN _prev IN ('exempt','exemption_pending') THEN _prev ELSE 'exemption_pending' END;
  ELSIF _h ? 'safe_use' AND _h ? 'emergency' THEN
    _status := 'completed';
  ELSE
    _status := 'missing';
  END IF;
  INSERT INTO public.vendor_store_policies AS p (vendor_id, harm_reduction, terms, harm_reduction_status, exemption_note, requested_at, updated_at)
  VALUES (_vendor, _h, _t, _status, left(btrim(coalesce(_exemption_note,'')),500), CASE WHEN _status='exemption_pending' THEN now() END, now())
  ON CONFLICT (vendor_id) DO UPDATE SET harm_reduction = EXCLUDED.harm_reduction, terms = EXCLUDED.terms,
    harm_reduction_status = EXCLUDED.harm_reduction_status,
    exemption_note = CASE WHEN coalesce(_request_exemption,false) THEN EXCLUDED.exemption_note ELSE '' END,
    requested_at = CASE WHEN EXCLUDED.harm_reduction_status='exemption_pending' AND p.harm_reduction_status<>'exemption_pending' THEN now() WHEN EXCLUDED.harm_reduction_status='exemption_pending' THEN p.requested_at ELSE NULL END,
    review_note = CASE WHEN EXCLUDED.harm_reduction_status IN ('exempt','exemption_pending') AND p.harm_reduction_status = EXCLUDED.harm_reduction_status THEN p.review_note ELSE '' END,
    updated_at = now();
  RETURN _status;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_vendor_store_policies(jsonb,jsonb,boolean,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_vendor_store_policies(jsonb,jsonb,boolean,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_harm_reduction_exemption(_vendor_id uuid, _approve boolean, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.member_session_active() OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT _approve AND length(btrim(coalesce(_note,''))) < 3 THEN RAISE EXCEPTION 'Explain what the vendor needs to add'; END IF;
  UPDATE public.vendor_store_policies SET harm_reduction_status = CASE WHEN _approve THEN 'exempt' ELSE 'exemption_denied' END,
    review_note = left(btrim(coalesce(_note,'')),500), reviewed_by = auth.uid(), reviewed_at = now(), requested_at = NULL, updated_at = now()
  WHERE vendor_id = _vendor_id AND harm_reduction_status = 'exemption_pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'This request was already handled'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.review_harm_reduction_exemption(uuid,boolean,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.review_harm_reduction_exemption(uuid,boolean,text) TO authenticated;