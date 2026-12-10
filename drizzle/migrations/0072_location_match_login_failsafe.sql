CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

CREATE TABLE public.police_stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_record_id text UNIQUE,
  station_name text NOT NULL,
  street_address text,
  town_or_city text,
  state text,
  zip text,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  location extensions.geography(Point, 4326) GENERATED ALWAYS AS (extensions.ST_SetSRID(extensions.ST_MakePoint(longitude, latitude), 4326)::extensions.geography) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX police_stations_location_idx ON public.police_stations USING gist (location);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.police_stations TO authenticated;
GRANT ALL ON public.police_stations TO service_role;
ALTER TABLE public.police_stations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage police stations" ON public.police_stations FOR ALL TO authenticated
  USING (public.member_session_active() AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.member_session_active() AND public.has_role(auth.uid(), 'admin'));

-- Snapshot of the STATION only. The member's own position is never stored anywhere.
CREATE TABLE public.location_match_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  username text,
  station_id uuid,
  station_name text NOT NULL,
  street_address text,
  town_or_city text,
  state text,
  zip text,
  station_latitude double precision NOT NULL,
  station_longitude double precision NOT NULL,
  distance_ft numeric NOT NULL,
  known_false_positive boolean NOT NULL DEFAULT false,
  caused_lockdown boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  admin_dismissed_at timestamptz,
  marked_false_positive_at timestamptz,
  marked_by uuid
);
CREATE INDEX location_match_events_created_idx ON public.location_match_events (created_at DESC);
CREATE INDEX location_match_events_undismissed_idx ON public.location_match_events (created_at DESC) WHERE admin_dismissed_at IS NULL;
GRANT ALL ON public.location_match_events TO service_role;
ALTER TABLE public.location_match_events ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.location_false_positives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  station_id uuid NOT NULL REFERENCES public.police_stations(id) ON DELETE CASCADE,
  match_event_id uuid REFERENCES public.location_match_events(id) ON DELETE SET NULL,
  marked_by uuid NOT NULL,
  marked_at timestamptz NOT NULL DEFAULT now(),
  note text,
  UNIQUE (user_id, station_id)
);
CREATE INDEX location_false_positives_station_idx ON public.location_false_positives (station_id);
CREATE INDEX location_false_positives_event_idx ON public.location_false_positives (match_event_id);
GRANT ALL ON public.location_false_positives TO service_role;
ALTER TABLE public.location_false_positives ENABLE ROW LEVEL SECURITY;

-- A row means that sign-in passed the location check. No coordinates.
CREATE TABLE public.location_check_passes (
  session_id text PRIMARY KEY,
  user_id uuid NOT NULL,
  passed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX location_check_passes_user_idx ON public.location_check_passes (user_id);
GRANT ALL ON public.location_check_passes TO service_role;
ALTER TABLE public.location_check_passes ENABLE ROW LEVEL SECURITY;

-- The coordinates are only arguments; they are never written to any table.
CREATE FUNCTION public.process_location_match(_user_id uuid, _lat double precision, _lng double precision)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE _point extensions.geography; _st record; _username text; _event uuid;
BEGIN
  IF _user_id IS NULL OR _lat IS NULL OR _lng IS NULL OR _lat NOT BETWEEN -90 AND 90 OR _lng NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'Invalid location check input';
  END IF;
  _point := ST_SetSRID(ST_MakePoint(_lng, _lat), 4326)::geography;
  -- Every station within 500 ft counts: a station not cleared for this member wins over a cleared one.
  SELECT s.id, s.station_name, s.street_address, s.town_or_city, s.state, s.zip, s.latitude, s.longitude,
         ST_Distance(s.location, _point) AS meters,
         EXISTS (SELECT 1 FROM public.location_false_positives f WHERE f.user_id = _user_id AND f.station_id = s.id) AS is_fp
    INTO _st
    FROM public.police_stations s
   WHERE ST_DWithin(s.location, _point, 152.4)
   ORDER BY 10 ASC, 9 ASC
   LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('matched', false); END IF;
  SELECT p.username INTO _username FROM public.profiles p WHERE p.id = _user_id;
  INSERT INTO public.location_match_events(user_id, username, station_id, station_name, street_address, town_or_city, state, zip, station_latitude, station_longitude, distance_ft, known_false_positive, caused_lockdown)
  VALUES (_user_id, _username, _st.id, _st.station_name, _st.street_address, _st.town_or_city, _st.state, _st.zip, _st.latitude, _st.longitude, round((_st.meters * 3.28084)::numeric, 1), _st.is_fp, NOT _st.is_fp)
  RETURNING id INTO _event;
  IF NOT _st.is_fp THEN
    INSERT INTO public.site_lockdown(singleton, locked, changed_at) VALUES (true, true, now())
    ON CONFLICT (singleton) DO UPDATE SET locked = true, changed_at = now();
    -- Every other sign-in loses its pass, so existing tokens stop working at once.
    DELETE FROM public.location_check_passes WHERE true AND user_id IS NOT NULL;
  END IF;
  RETURN jsonb_build_object('matched', true, 'known_false_positive', _st.is_fp, 'lockdown', NOT _st.is_fp, 'event_id', _event);
END $$;
REVOKE ALL ON FUNCTION public.process_location_match(uuid, double precision, double precision) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_location_match(uuid, double precision, double precision) TO service_role;

CREATE FUNCTION public.record_location_check_pass(_session_id text, _user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.location_check_passes WHERE passed_at < now() - interval '2 days';
  INSERT INTO public.location_check_passes(session_id, user_id) VALUES (_session_id, _user_id) ON CONFLICT (session_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.record_location_check_pass(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_location_check_pass(text, uuid) TO service_role;

-- Explicit on/off (never a toggle). Turning it on also removes every pass.
CREATE FUNCTION public.set_site_lockdown(_locked boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.site_lockdown(singleton, locked, changed_at) VALUES (true, _locked, now())
  ON CONFLICT (singleton) DO UPDATE SET locked = excluded.locked, changed_at = now();
  IF _locked THEN DELETE FROM public.location_check_passes WHERE user_id IS NOT NULL; END IF;
  RETURN _locked;
END $$;
REVOKE ALL ON FUNCTION public.set_site_lockdown(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_site_lockdown(boolean) TO service_role;

-- A sign-in that never passed the location check is not an active member session (Admin account exempt).
CREATE OR REPLACE FUNCTION public.member_session_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT public.member_account_active() AND nullif(auth.jwt()->>'client_id','') IS NULL
  AND (public.site_lockdown_exempt(auth.uid()) OR EXISTS (SELECT 1 FROM public.location_check_passes p WHERE p.session_id = auth.jwt()->>'session_id' AND p.user_id = auth.uid()))
$$;

-- Signed-in browsers may read the single on/off value so they can sign out the moment it turns on.
INSERT INTO public.site_lockdown(singleton, locked) VALUES (true, false) ON CONFLICT (singleton) DO NOTHING;
GRANT SELECT ON public.site_lockdown TO authenticated;
CREATE POLICY "Signed-in members read lockdown status" ON public.site_lockdown FOR SELECT TO authenticated USING (true);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'site_lockdown') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.site_lockdown;
  END IF;
END $$;