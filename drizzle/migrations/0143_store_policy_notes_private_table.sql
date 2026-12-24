CREATE TABLE public.vendor_store_policy_notes (
  vendor_id uuid PRIMARY KEY REFERENCES public.vendor_store_policies(vendor_id) ON DELETE CASCADE,
  exemption_note text NOT NULL DEFAULT '',
  review_note text NOT NULL DEFAULT ''
);
REVOKE ALL ON public.vendor_store_policy_notes FROM public, anon, authenticated;
GRANT ALL ON public.vendor_store_policy_notes TO service_role;
ALTER TABLE public.vendor_store_policy_notes ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.vendor_store_policy_notes IS 'Private notes for store policies; read only through store_policy_notes().';

INSERT INTO public.vendor_store_policy_notes (vendor_id, exemption_note, review_note)
SELECT vendor_id, exemption_note, review_note FROM public.vendor_store_policies
WHERE exemption_note <> '' OR review_note <> '';
UPDATE public.vendor_store_policies SET exemption_note = '', review_note = '' WHERE exemption_note <> '' OR review_note <> '';
COMMENT ON COLUMN public.vendor_store_policies.exemption_note IS 'DEPRECATED: always empty; replaced by vendor_store_policy_notes.exemption_note';
COMMENT ON COLUMN public.vendor_store_policies.review_note IS 'DEPRECATED: always empty; replaced by vendor_store_policy_notes.review_note';

-- The emptied columns stay readable so pages published before this change keep loading.
GRANT SELECT (exemption_note, review_note) ON public.vendor_store_policies TO authenticated;

CREATE OR REPLACE FUNCTION public.store_policy_notes(_vendor_id uuid DEFAULT NULL)
RETURNS TABLE(vendor_id uuid, exemption_note text, review_note text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT n.vendor_id, n.exemption_note, n.review_note FROM public.vendor_store_policy_notes n
  WHERE (_vendor_id IS NULL OR n.vendor_id = _vendor_id)
    AND public.member_session_active() AND public.member_device_access()
    AND (public.has_role(auth.uid(), 'admin') OR public.owns_vendor(n.vendor_id));
$$;

CREATE OR REPLACE FUNCTION public.save_vendor_store_policies(_harm jsonb, _terms jsonb, _request_exemption boolean, _exemption_note text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  ELSIF _h <> '{}'::jsonb THEN
    -- Optional guide: any saved answer is published.
    _status := 'completed';
  ELSE
    _status := 'missing';
  END IF;
  INSERT INTO public.vendor_store_policies AS p (vendor_id, harm_reduction, terms, harm_reduction_status, requested_at, updated_at)
  VALUES (_vendor, _h, _t, _status, CASE WHEN _status='exemption_pending' THEN now() END, now())
  ON CONFLICT (vendor_id) DO UPDATE SET harm_reduction = EXCLUDED.harm_reduction, terms = EXCLUDED.terms,
    harm_reduction_status = EXCLUDED.harm_reduction_status,
    requested_at = CASE WHEN EXCLUDED.harm_reduction_status='exemption_pending' AND p.harm_reduction_status<>'exemption_pending' THEN now() WHEN EXCLUDED.harm_reduction_status='exemption_pending' THEN p.requested_at ELSE NULL END,
    updated_at = now();
  -- The notes live apart from the published policies so only the vendor and admins can read them.
  INSERT INTO public.vendor_store_policy_notes AS n (vendor_id, exemption_note, review_note)
  VALUES (_vendor, CASE WHEN coalesce(_request_exemption,false) THEN left(btrim(coalesce(_exemption_note,'')),500) ELSE '' END, '')
  ON CONFLICT (vendor_id) DO UPDATE SET exemption_note = EXCLUDED.exemption_note,
    review_note = CASE WHEN _status IN ('exempt','exemption_pending') AND _prev IS NOT DISTINCT FROM _status THEN n.review_note ELSE '' END;
  RETURN _status;
END $function$;

CREATE OR REPLACE FUNCTION public.review_harm_reduction_exemption(_vendor_id uuid, _approve boolean, _note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.member_session_active() OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT _approve AND length(btrim(coalesce(_note,''))) < 3 THEN RAISE EXCEPTION 'Explain what the vendor needs to add'; END IF;
  UPDATE public.vendor_store_policies SET harm_reduction_status = CASE WHEN _approve THEN 'exempt' ELSE 'exemption_denied' END,
    reviewed_by = auth.uid(), reviewed_at = now(), requested_at = NULL, updated_at = now()
  WHERE vendor_id = _vendor_id AND harm_reduction_status = 'exemption_pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'This request was already handled'; END IF;
  INSERT INTO public.vendor_store_policy_notes AS n (vendor_id, review_note)
  VALUES (_vendor_id, left(btrim(coalesce(_note,'')),500))
  ON CONFLICT (vendor_id) DO UPDATE SET review_note = EXCLUDED.review_note;
END $function$;