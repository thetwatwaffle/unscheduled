ALTER TABLE public.membership_applications
  ADD COLUMN invited_by text,
  ADD COLUMN age smallint,
  ADD COLUMN discord_experience text,
  ADD COLUMN opsec_meaning text,
  ADD COLUMN rc_meaning text,
  ADD COLUMN rc_purchasing_experience text,
  ADD COLUMN dbg_account text,
  ADD COLUMN only_rule text,
  ADD COLUMN rule_importance text,
  ADD COLUMN exposure_risk_understanding text,
  ADD COLUMN vendor_affiliation text,
  ADD COLUMN no_sharing_agreement text,
  ADD COLUMN offensive_language_comfort text,
  ADD COLUMN three_warn_policy_agreement text,
  ADD COLUMN staff_authority_understanding text,
  ADD COLUMN agreement_statement text;

GRANT ALL ON public.membership_applications TO service_role;