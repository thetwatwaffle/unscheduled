CREATE TABLE public.founding_time_baselines (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  baseline_ms bigint NOT NULL CHECK (baseline_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.founding_time_baselines TO authenticated;
GRANT ALL ON public.founding_time_baselines TO service_role;
ALTER TABLE public.founding_time_baselines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read founding baselines" ON public.founding_time_baselines FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin') AND public.member_session_active());

CREATE OR REPLACE FUNCTION public.reset_founding_time_baselines()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.founding_time_baselines;
  IF NEW.launch_date IS NOT NULL THEN
    INSERT INTO public.founding_time_baselines (user_id, baseline_ms) SELECT user_id, total_ms FROM public.member_time_totals;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Reset founding time baselines" AFTER UPDATE OF launch_date ON public.founding_settings FOR EACH ROW WHEN (OLD.launch_date IS DISTINCT FROM NEW.launch_date) EXECUTE FUNCTION public.reset_founding_time_baselines();

CREATE OR REPLACE FUNCTION public.grant_founding_tier(_user_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _settings public.founding_settings%ROWTYPE;
  _total bigint;
  _baseline bigint;
BEGIN
  IF auth.uid() IS DISTINCT FROM _user_id OR NOT public.member_session_active() THEN RETURN false; END IF;
  SELECT * INTO _settings FROM public.founding_settings WHERE singleton = true;
  IF _settings.launch_date IS NULL OR clock_timestamp() < _settings.launch_date::timestamptz OR clock_timestamp() >= (_settings.launch_date::timestamptz + interval '3 months') THEN RETURN false; END IF;
  SELECT total_ms INTO _total FROM public.member_time_totals WHERE user_id = _user_id;
  SELECT baseline_ms INTO _baseline FROM public.founding_time_baselines WHERE user_id = _user_id;
  IF COALESCE(_total, 0) - COALESCE(_baseline, 0) < _settings.required_ms THEN RETURN false; END IF;
  INSERT INTO public.member_tiers (user_id, tier, grant_kind, granted_by)
  VALUES (_user_id, 'privileged', 'early_adopter', null)
  ON CONFLICT (user_id) DO UPDATE SET tier = 'privileged', grant_kind = 'early_adopter', granted_by = null, updated_at = now()
  WHERE public.member_tiers.tier = 'disciple';
  RETURN true;
END;
$$;