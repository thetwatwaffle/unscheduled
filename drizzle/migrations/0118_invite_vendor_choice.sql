ALTER TABLE public.account_invites ADD COLUMN vendor_id uuid REFERENCES public.vendors(id) ON DELETE SET NULL;

-- The vendor chosen on the invite wins; otherwise the shop of the account that made the link.
CREATE OR REPLACE FUNCTION public.member_exclusive_vendor()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT v.id
  FROM public.account_invites i
  JOIN public.vendors v ON v.id = COALESCE(i.vendor_id, (SELECT c.id FROM public.vendors c WHERE c.user_id = i.created_by))
  JOIN public.vendor_customer_locks l ON l.vendor_id = v.id
  WHERE i.used_by = auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role IN ('admin','moderator','staff'))
    AND NOT EXISTS (SELECT 1 FROM public.vendors mine WHERE mine.user_id = auth.uid())
  LIMIT 1
$$;