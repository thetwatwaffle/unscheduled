CREATE OR REPLACE FUNCTION public.mcp_admin_queue_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Owner list mirrors public.is_site_owner(); keep the two in step.
  IF NOT public.member_account_active()
     OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
     OR auth.uid() NOT IN (
       '0a1b5453-9ad7-4d9c-8785-905a71ca118f'::uuid,
       'e3461994-93a1-4710-b27c-f24087af74aa'::uuid,
       '41e5eb2f-ec6c-4379-bc35-e86b80845dec'::uuid) THEN
    RAISE EXCEPTION 'Owner access required.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'unread_feedback', (SELECT count(*) FROM public.member_feedback WHERE reviewed_at IS NULL),
    'shipping_proofs_to_review', (SELECT count(*) FROM public.market_order_shipments WHERE review_status = 'pending'),
    'open_disputes', (SELECT count(*) FROM public.market_orders WHERE status = 'disputed'),
    'harm_reduction_exemption_requests', (SELECT count(*) FROM public.vendor_store_policies WHERE harm_reduction_status = 'exemption_pending'),
    'locked_member_accounts', (SELECT count(*) FROM public.account_panic_locks WHERE cleared_at IS NULL)
  );
END $function$;