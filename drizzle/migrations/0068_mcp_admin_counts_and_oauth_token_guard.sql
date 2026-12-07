CREATE OR REPLACE FUNCTION public.member_account_active()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid())
  AND NOT EXISTS (SELECT 1 FROM public.account_restrictions r WHERE r.user_id=auth.uid() AND (r.banned_at IS NOT NULL OR r.ip_banned_at IS NOT NULL OR r.muted_until>now() OR (r.invalid_before IS NOT NULL AND to_timestamp(coalesce((auth.jwt()->>'iat')::double precision,0))<=r.invalid_before)))
  AND NOT EXISTS (SELECT 1 FROM public.account_panic_locks p WHERE p.user_id=auth.uid() AND p.cleared_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM public.member_sessions s WHERE s.session_id = nullif(auth.jwt()->>'session_id','')::uuid AND s.started_at < now() - interval '6 hours')
  AND (public.site_lockdown_exempt(auth.uid()) OR NOT EXISTS (SELECT 1 FROM public.site_lockdown l WHERE l.locked))
$function$;

REVOKE EXECUTE ON FUNCTION public.member_account_active() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.member_account_active() TO authenticated, service_role;

-- Tokens issued to outside apps (OAuth clients) carry a client_id claim. They never count as a
-- member session, so they cannot bypass the device-safety session rules through the Data API.
CREATE OR REPLACE FUNCTION public.member_session_active()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT public.member_account_active() AND nullif(auth.jwt()->>'client_id','') IS NULL
$function$;

CREATE OR REPLACE FUNCTION public.mcp_admin_queue_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.member_account_active()
     OR NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'unread_feedback', (SELECT count(*) FROM public.member_feedback WHERE reviewed_at IS NULL),
    'shipping_proofs_to_review', (SELECT count(*) FROM public.market_order_shipments WHERE review_status = 'pending'),
    'open_disputes', (SELECT count(*) FROM public.market_orders WHERE status = 'disputed'),
    'harm_reduction_exemption_requests', (SELECT count(*) FROM public.vendor_store_policies WHERE harm_reduction_status = 'exemption_pending'),
    'locked_member_accounts', (SELECT count(*) FROM public.account_panic_locks WHERE cleared_at IS NULL AND NOT target_is_admin)
  );
END $function$;

REVOKE EXECUTE ON FUNCTION public.mcp_admin_queue_counts() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mcp_admin_queue_counts() TO authenticated, service_role;