CREATE TABLE public.vendor_referral_programs (
  vendor_id uuid PRIMARY KEY REFERENCES public.vendors(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  rewards text CHECK (rewards IS NULL OR length(rewards) BETWEEN 1 AND 2000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.vendor_referral_programs TO authenticated;
GRANT INSERT (vendor_id, enabled, rewards), UPDATE (enabled, rewards) ON public.vendor_referral_programs TO authenticated;
GRANT ALL ON public.vendor_referral_programs TO service_role;
ALTER TABLE public.vendor_referral_programs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active sessions only" ON public.vendor_referral_programs AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Verified device unlock required" ON public.vendor_referral_programs AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Market feature access" ON public.vendor_referral_programs AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')))
  WITH CHECK ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')));
CREATE POLICY "Invited customers see their vendor only" ON public.vendor_referral_programs AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Members see referrals that are switched on" ON public.vendor_referral_programs FOR SELECT TO authenticated
  USING (enabled OR public.owns_vendor(vendor_id));
CREATE POLICY "Vendors set up their own referrals" ON public.vendor_referral_programs FOR INSERT TO authenticated
  WITH CHECK (public.owns_vendor(vendor_id));
CREATE POLICY "Vendors change their own referrals" ON public.vendor_referral_programs FOR UPDATE TO authenticated
  USING (public.owns_vendor(vendor_id)) WITH CHECK (public.owns_vendor(vendor_id));

CREATE OR REPLACE FUNCTION public.touch_vendor_referral_program()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER touch_vendor_referral_program BEFORE INSERT OR UPDATE ON public.vendor_referral_programs
  FOR EACH ROW EXECUTE FUNCTION public.touch_vendor_referral_program();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.vendor_referral_programs
  FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();

CREATE TABLE public.vendor_referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  referrer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referrer_name text NOT NULL DEFAULT '',
  platform text NOT NULL CHECK (platform IN ('signal','session','discord','telegram','email','whatsapp','instagram','snapchat','x','facebook','reddit','tiktok','threema','simplex','matrix','wire','phone','other')),
  handle text NOT NULL CHECK (length(handle) BETWEEN 2 AND 100 AND handle = btrim(handle)),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','counted','declined')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX vendor_referrals_person_once_idx ON public.vendor_referrals (vendor_id, platform, lower(handle));
CREATE INDEX vendor_referrals_referrer_idx ON public.vendor_referrals (referrer_id, vendor_id);
GRANT SELECT ON public.vendor_referrals TO authenticated;
GRANT INSERT (vendor_id, referrer_id, platform, handle), UPDATE (status) ON public.vendor_referrals TO authenticated;
GRANT ALL ON public.vendor_referrals TO service_role;
ALTER TABLE public.vendor_referrals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active sessions only" ON public.vendor_referrals AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_session_active())) WITH CHECK ((SELECT public.member_session_active()));
CREATE POLICY "Verified device unlock required" ON public.vendor_referrals AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_device_access())) WITH CHECK ((SELECT public.member_device_access()));
CREATE POLICY "Market feature access" ON public.vendor_referrals AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')))
  WITH CHECK ((SELECT public.member_has_feature_access((SELECT auth.uid()), 'market')));
CREATE POLICY "Invited customers refer to their vendor only" ON public.vendor_referrals AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()))
  WITH CHECK ((SELECT public.member_exclusive_vendor()) IS NULL OR vendor_id = (SELECT public.member_exclusive_vendor()));
CREATE POLICY "Members see referrals they sent; vendors see theirs" ON public.vendor_referrals FOR SELECT TO authenticated
  USING (referrer_id = (SELECT auth.uid()) OR public.owns_vendor(vendor_id));
CREATE POLICY "Members refer to stores with referrals on" ON public.vendor_referrals FOR INSERT TO authenticated
  WITH CHECK (referrer_id = (SELECT auth.uid()) AND NOT public.owns_vendor(vendor_id)
    AND EXISTS (SELECT 1 FROM public.vendor_referral_programs p WHERE p.vendor_id = vendor_referrals.vendor_id AND p.enabled));
CREATE POLICY "Vendors count their own referrals" ON public.vendor_referrals FOR UPDATE TO authenticated
  USING (public.owns_vendor(vendor_id)) WITH CHECK (public.owns_vendor(vendor_id));

-- Stamps who referred and keeps one member from flooding a store: at most 20 referrals a day per store.
CREATE OR REPLACE FUNCTION public.prepare_vendor_referral()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  NEW.status := 'pending';
  NEW.created_at := now();
  NEW.referrer_name := COALESCE((SELECT p.display_name FROM public.profiles p WHERE p.id = NEW.referrer_id), '');
  IF (SELECT count(*) FROM public.vendor_referrals r
      WHERE r.referrer_id = NEW.referrer_id AND r.vendor_id = NEW.vendor_id AND r.created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'referral_limit';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER prepare_vendor_referral BEFORE INSERT ON public.vendor_referrals
  FOR EACH ROW EXECUTE FUNCTION public.prepare_vendor_referral();
CREATE TRIGGER block_view_as_changes BEFORE INSERT OR UPDATE OR DELETE ON public.vendor_referrals
  FOR EACH ROW EXECUTE FUNCTION public.block_view_as_changes();
REVOKE ALL ON FUNCTION public.prepare_vendor_referral(), public.touch_vendor_referral_program() FROM PUBLIC, anon, authenticated;