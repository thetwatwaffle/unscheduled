ALTER TABLE public.product_reviews
  ADD COLUMN edit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN edited_at timestamptz;

CREATE FUNCTION public.enforce_review_single_edit() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF OLD.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'You can only edit your own review.' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.edit_count >= 1 THEN
    RAISE EXCEPTION 'This review has already been edited once.' USING ERRCODE = 'P0001';
  END IF;
  NEW.id := OLD.id; NEW.product_id := OLD.product_id; NEW.user_id := OLD.user_id;
  NEW.author_name := OLD.author_name; NEW.created_at := OLD.created_at;
  NEW.edit_count := OLD.edit_count + 1; NEW.edited_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER enforce_review_single_edit BEFORE UPDATE ON public.product_reviews
FOR EACH ROW EXECUTE FUNCTION public.enforce_review_single_edit();

CREATE FUNCTION public.reset_review_edit_fields() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN NEW.edit_count := 0; NEW.edited_at := NULL; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER reset_review_edit_fields BEFORE INSERT ON public.product_reviews
FOR EACH ROW EXECUTE FUNCTION public.reset_review_edit_fields();

CREATE POLICY "Authors edit their review" ON public.product_reviews FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));