CREATE OR REPLACE FUNCTION public.member_feedback_status() RETURNS TABLE(due boolean, next_due_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $function$
  WITH schedule AS (
    SELECT coalesce((SELECT max(f.submitted_at) FROM public.member_feedback f WHERE f.user_id = auth.uid()), p.created_at) + interval '7 days' AS next_due
    FROM public.profiles p WHERE p.id = auth.uid()
  )
  SELECT coalesce(s.next_due <= now(), false) AND public.member_session_active() AND NOT public.view_as_session_active(), s.next_due
  FROM (SELECT 1) AS one LEFT JOIN schedule s ON true;
$function$;
REVOKE ALL ON FUNCTION public.member_feedback_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_feedback_status() TO authenticated, service_role;