-- Adds 'crusader' to every Waffle Dash character allow-list: set_waffle_dash_outfit_pack, fulfill_waffle_dash_outfit_pack and both record_waffle_dash_run forms.
DO $$
DECLARE _fn record; _def text;
BEGIN
  FOR _fn IN
    SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('set_waffle_dash_outfit_pack', 'fulfill_waffle_dash_outfit_pack', 'record_waffle_dash_run')
  LOOP
    _def := pg_get_functiondef(_fn.oid);
    IF position('''crusader''' IN _def) > 0 THEN CONTINUE; END IF;
    IF position('''nymphmare''' IN _def) = 0 THEN RAISE EXCEPTION 'Character list not found in %', _fn.proname; END IF;
    EXECUTE replace(_def, '''nymphmare''', '''nymphmare'', ''crusader''');
  END LOOP;
END $$;