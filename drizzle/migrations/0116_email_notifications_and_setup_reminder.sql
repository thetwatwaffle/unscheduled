CREATE TABLE public.member_email_notifications (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.email_outbox (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);
CREATE INDEX email_outbox_created_at_idx ON public.email_outbox (created_at);
CREATE TABLE public.email_notification_sends (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);
CREATE TABLE public.member_setup_reminders (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  dismissed_session text NOT NULL,
  dismissed_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.member_email_notifications, public.email_outbox, public.email_notification_sends, public.member_setup_reminders FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.member_email_notifications, public.email_outbox, public.email_notification_sends, public.member_setup_reminders TO service_role;
ALTER TABLE public.member_email_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_notification_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_setup_reminders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "No direct access to email notification choices" ON public.member_email_notifications AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "No direct access to queued emails" ON public.email_outbox AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "No direct access to email send times" ON public.email_notification_sends AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
CREATE POLICY "No direct access to setup reminders" ON public.member_setup_reminders AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- Queue one alert kind for the given members (NULL = everyone): devices for push, opted-in accounts for email.
CREATE OR REPLACE FUNCTION public.enqueue_push(_kind text, _users uuid[], _except uuid DEFAULT NULL) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.push_outbox (user_id, kind)
  SELECT DISTINCT d.user_id, _kind FROM public.member_push_devices d
  WHERE (_users IS NULL OR d.user_id = ANY(_users)) AND d.user_id IS DISTINCT FROM _except
  ON CONFLICT (user_id, kind) DO NOTHING;
  INSERT INTO public.email_outbox (user_id, kind)
  SELECT e.user_id, _kind FROM public.member_email_notifications e
  WHERE (_users IS NULL OR e.user_id = ANY(_users)) AND e.user_id IS DISTINCT FROM _except
  ON CONFLICT (user_id, kind) DO NOTHING;
$$;
REVOKE EXECUTE ON FUNCTION public.enqueue_push(text, uuid[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_push(text, uuid[], uuid) TO service_role;

-- Hands the sender a bounded batch of emails; each is tried once, at most one per kind per member per hour.
CREATE FUNCTION public.claim_email_outbox(_limit integer) RETURNS TABLE(user_id uuid, kind text, email text, queued_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(88412);
  RETURN QUERY
  WITH picked AS (
    SELECT o.user_id, o.kind FROM public.email_outbox o ORDER BY o.created_at, o.user_id, o.kind LIMIT greatest(1, least(_limit, 100))
  ), taken AS (
    DELETE FROM public.email_outbox o USING picked p WHERE o.user_id = p.user_id AND o.kind = p.kind
    RETURNING o.user_id, o.kind, o.created_at
  ), ready AS (
    SELECT t.user_id, t.kind, u.email::text AS email, t.created_at FROM taken t
    JOIN public.member_email_notifications e ON e.user_id = t.user_id
    JOIN auth.users u ON u.id = t.user_id
    WHERE t.created_at > now() - interval '1 hour'
      AND u.email IS NOT NULL AND u.email_confirmed_at IS NOT NULL AND lower(u.email) NOT LIKE '%.invalid'
      AND NOT EXISTS (SELECT 1 FROM public.email_notification_sends s WHERE s.user_id = t.user_id AND s.kind = t.kind AND s.sent_at > now() - interval '1 hour')
      AND NOT (t.kind = 'lockdown' AND EXISTS (
        SELECT 1 FROM public.location_match_events m WHERE m.user_id = t.user_id AND m.caused_lockdown
          AND m.created_at BETWEEN t.created_at - interval '5 minutes' AND t.created_at + interval '5 minutes'))
  ), logged AS (
    INSERT INTO public.email_notification_sends (user_id, kind, sent_at)
    SELECT r.user_id, r.kind, now() FROM ready r
    ON CONFLICT ON CONSTRAINT email_notification_sends_pkey DO UPDATE SET sent_at = EXCLUDED.sent_at
    RETURNING 1
  )
  SELECT r.user_id, r.kind, r.email, r.created_at FROM ready r WHERE (SELECT count(*) FROM logged) >= 0;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_email_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_outbox(integer) TO service_role;

CREATE FUNCTION public.set_email_notifications(_enabled boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.member_session_active() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  IF NOT _enabled THEN
    DELETE FROM public.member_email_notifications WHERE user_id = auth.uid();
    DELETE FROM public.email_outbox WHERE user_id = auth.uid();
    RETURN false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND lower(u.email) NOT LIKE '%.invalid') THEN
    RAISE EXCEPTION 'Confirm an email address first.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.member_email_notifications (user_id) VALUES (auth.uid()) ON CONFLICT ON CONSTRAINT member_email_notifications_pkey DO NOTHING;
  RETURN true;
END $$;

-- Which safety steps the caller has finished, and whether they closed the reminder during this login.
CREATE FUNCTION public.member_setup_status() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _me uuid := auth.uid();
BEGIN
  IF _me IS NULL OR NOT public.member_session_active() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'hasPin', EXISTS (SELECT 1 FROM public.member_privacy_pins p WHERE p.user_id = _me),
    'hasPasskey', EXISTS (SELECT 1 FROM public.member_unlock_passkeys k WHERE k.user_id = _me),
    'hasPush', EXISTS (SELECT 1 FROM public.member_push_devices d WHERE d.user_id = _me),
    'emailNotifications', EXISTS (SELECT 1 FROM public.member_email_notifications e WHERE e.user_id = _me),
    'hasPgpKey', EXISTS (SELECT 1 FROM public.pgp_public_keys g WHERE g.user_id = _me),
    'dismissed', public.current_session_is_view_as() OR EXISTS (SELECT 1 FROM public.member_setup_reminders r
      WHERE r.user_id = _me AND r.dismissed_session = nullif(auth.jwt()->>'session_id',''))
  );
END $$;

CREATE FUNCTION public.dismiss_setup_reminder() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _session text := nullif(auth.jwt()->>'session_id','');
BEGIN
  IF auth.uid() IS NULL OR _session IS NULL OR NOT public.member_session_active() OR public.current_session_is_view_as() THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.member_setup_reminders (user_id, dismissed_session) VALUES (auth.uid(), _session)
  ON CONFLICT ON CONSTRAINT member_setup_reminders_pkey DO UPDATE SET dismissed_session = EXCLUDED.dismissed_session, dismissed_at = now();
END $$;

REVOKE EXECUTE ON FUNCTION public.set_email_notifications(boolean), public.member_setup_status(), public.dismiss_setup_reminder() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_email_notifications(boolean), public.member_setup_status(), public.dismiss_setup_reminder() TO authenticated;