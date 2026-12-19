DO $do$
DECLARE
  r record;
  stmt text;
BEGIN
  PERFORM set_config('search_path', 'public', true);
  FOR r IN
    SELECT s.nspname, s.relname, s.polname, s.q, s.w, s.nq, s.nw
    FROM (
      SELECT n.nspname, c.relname, pol.polname,
             pg_get_expr(pol.polqual, pol.polrelid) AS q,
             pg_get_expr(pol.polwithcheck, pol.polrelid) AS w,
             regexp_replace(regexp_replace(regexp_replace(pg_get_expr(pol.polqual, pol.polrelid),
               '(?<!SELECT )(?<!SELECT \()auth\.uid\(\)', '(SELECT auth.uid())', 'g'),
               '(?<!SELECT )(?<![a-z_.])(has_role|member_has_feature_access)\(\(SELECT auth\.uid\(\)\), (''[a-z_]+''::(?:app_role|text))\)', '(SELECT public.\1((SELECT auth.uid()), \2))', 'g'),
               '(?<!SELECT )(?<![a-z_.])(member_session_active|can_manage_site_content|can_review_login_security)\(\)', '(SELECT public.\1())', 'g') AS nq,
             regexp_replace(regexp_replace(regexp_replace(pg_get_expr(pol.polwithcheck, pol.polrelid),
               '(?<!SELECT )(?<!SELECT \()auth\.uid\(\)', '(SELECT auth.uid())', 'g'),
               '(?<!SELECT )(?<![a-z_.])(has_role|member_has_feature_access)\(\(SELECT auth\.uid\(\)\), (''[a-z_]+''::(?:app_role|text))\)', '(SELECT public.\1((SELECT auth.uid()), \2))', 'g'),
               '(?<!SELECT )(?<![a-z_.])(member_session_active|can_manage_site_content|can_review_login_security)\(\)', '(SELECT public.\1())', 'g') AS nw
      FROM pg_policy pol
      JOIN pg_class c ON c.oid = pol.polrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' OR (n.nspname = 'storage' AND c.relname = 'objects')
    ) s
    WHERE s.q IS DISTINCT FROM s.nq OR s.w IS DISTINCT FROM s.nw
  LOOP
    stmt := format('ALTER POLICY %I ON %I.%I', r.polname, r.nspname, r.relname);
    IF r.nq IS NOT NULL THEN stmt := stmt || format(' USING (%s)', r.nq); END IF;
    IF r.nw IS NOT NULL THEN stmt := stmt || format(' WITH CHECK (%s)', r.nw); END IF;
    EXECUTE stmt;
  END LOOP;
END
$do$;