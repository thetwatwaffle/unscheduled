-- 1. Admins may not grant themselves a paid pack; site owners still can (gifts and corrections stay).
CREATE OR REPLACE FUNCTION public.set_waffle_dash_outfit_pack(_user_id uuid, _character_id text, _enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR NOT public.has_role(auth.uid(), 'admin')
     OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Only admins can change outfit packs.' USING ERRCODE = '42501';
  END IF;
  IF _enabled IS NULL OR _character_id IS NULL OR _character_id <> ALL (ARRAY[
    'classic-waffle', 'kryptic', 'rasta-scientist', 'waffle-professor', 'funky-skunky', 'tentacle-wizard', 'masked-operative',
    'grey-alien', 'dj-speaker', 'straw-hat', 'thinklikeh20', 'syrup', 'joe-b', 'nymphmare', 'crusader']) THEN
    RAISE EXCEPTION 'Unknown character.' USING ERRCODE = '22023';
  END IF;
  IF _user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _user_id) THEN
    RAISE EXCEPTION 'Unknown member.' USING ERRCODE = '22023';
  END IF;
  IF _enabled AND _user_id = auth.uid() AND NOT public.is_site_owner() THEN
    RAISE EXCEPTION 'You cannot switch a pack on for your own account.' USING ERRCODE = '42501';
  END IF;
  IF _enabled THEN
    INSERT INTO public.waffle_dash_outfit_packs (user_id, character_id, granted_by)
    VALUES (_user_id, _character_id, auth.uid())
    ON CONFLICT (user_id, character_id) DO NOTHING;
  ELSE
    DELETE FROM public.waffle_dash_outfit_packs o WHERE o.user_id = _user_id AND o.character_id = _character_id;
  END IF;
  RETURN jsonb_build_object('status', CASE WHEN _enabled THEN 'enabled' ELSE 'disabled' END);
END $function$;

-- 2. A member only settles overdue orders they are part of; the scheduled job and server settle the rest.
CREATE OR REPLACE FUNCTION public.process_test_xmr_order_deadlines()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _order public.market_orders%ROWTYPE; _count integer := 0; _vendor_user uuid;
  _role text := coalesce(auth.role(), ''); _member uuid;
BEGIN
  IF _role = 'authenticated' THEN
    IF auth.uid() IS NULL OR NOT public.member_session_active() THEN RAISE EXCEPTION 'Device unlock required.' USING ERRCODE='42501'; END IF;
    _member := auth.uid();
  ELSIF _role NOT IN ('service_role', '') THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE='42501';
  END IF;
  FOR _order IN
    SELECT o.* FROM public.market_orders o
    WHERE o.workflow='test_xmr' AND ((o.status='pending' AND o.accept_deadline<=now()) OR (o.status='escrow' AND o.finalize_at<=now()))
      AND (_member IS NULL OR o.buyer_id = _member OR EXISTS (SELECT 1 FROM public.vendors v WHERE v.id = o.vendor_id AND v.user_id = _member))
    ORDER BY o.created_at FOR UPDATE OF o SKIP LOCKED
  LOOP
    IF _order.status='pending' THEN
      UPDATE public.market_orders SET status='cancelled',closed_at=now(),close_reason='Vendor acceptance expired after 48 hours' WHERE id=_order.id;
      INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_order.buyer_id,'order_refund',_order.xmr_atomic) ON CONFLICT DO NOTHING;
      INSERT INTO public.market_order_events(order_id,kind,from_status,to_status) VALUES (_order.id,'acceptance_expired','pending','cancelled');
    ELSE
      SELECT user_id INTO _vendor_user FROM public.vendors WHERE id=_order.vendor_id;
      UPDATE public.market_orders SET status='completed',completed_at=now() WHERE id=_order.id;
      INSERT INTO public.market_xmr_ledger(order_id,user_id,kind,delta_atomic) VALUES (_order.id,_vendor_user,'vendor_credit',_order.xmr_atomic) ON CONFLICT DO NOTHING;
      INSERT INTO public.market_order_events(order_id,kind,from_status,to_status) VALUES (_order.id,'auto_finalized','escrow','completed');
    END IF;
    _count := _count + 1;
  END LOOP;
  RETURN _count;
END $function$;

-- 3. A finished race counts only against a start the site recorded long enough ago to have been run; once per start.
ALTER TABLE public.waffle_dash_race_starts ADD COLUMN IF NOT EXISTS counted_at timestamptz;

CREATE OR REPLACE FUNCTION public.record_waffle_dash_race()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _count integer; _race uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF public.current_session_is_view_as() THEN
    RETURN jsonb_build_object('status', 'view_as');
  END IF;
  SELECT s.race_id INTO _race FROM public.waffle_dash_race_starts s
   WHERE s.user_id = auth.uid() AND s.counted_at IS NULL
     AND s.started_at > clock_timestamp() - interval '2 hours'
     AND s.started_at <= clock_timestamp() - make_interval(secs => public.waffle_dash_min_time_ms(s.track_id) / 1000.0)
   ORDER BY s.started_at
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
  IF _race IS NULL THEN
    RETURN jsonb_build_object('status', 'not_counted',
      'races_finished', COALESCE((SELECT p.races_finished FROM public.waffle_dash_progress p WHERE p.user_id = auth.uid()), 0));
  END IF;
  UPDATE public.waffle_dash_race_starts s SET counted_at = clock_timestamp() WHERE s.race_id = _race;
  INSERT INTO public.waffle_dash_progress AS p (user_id, races_finished) VALUES (auth.uid(), 1)
  ON CONFLICT (user_id) DO UPDATE SET races_finished = LEAST(p.races_finished + 1, 1000000), updated_at = now()
  RETURNING p.races_finished INTO _count;
  RETURN jsonb_build_object('status', 'counted', 'races_finished', _count);
END $function$;

-- 4. The untimed way of saving a run is retired: members can no longer call it (the timed form with a race id stays).
REVOKE EXECUTE ON FUNCTION "public"."record_waffle_dash_run"(text, text, integer) FROM PUBLIC, anon, authenticated;
COMMENT ON FUNCTION "public"."record_waffle_dash_run"(text, text, integer) IS 'DEPRECATED: replaced by the four-argument form that requires a site-timed race id; not callable by members.';