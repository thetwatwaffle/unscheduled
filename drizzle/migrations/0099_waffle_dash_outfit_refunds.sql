ALTER TABLE public.waffle_dash_outfit_purchases ADD COLUMN refunded_at timestamptz;

-- Called only by the verified payment webhook after a full refund or a lost dispute. Safe to repeat.
CREATE FUNCTION public.refund_waffle_dash_outfit_pack(_checkout_session_id text, _environment text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _purchase public.waffle_dash_outfit_purchases%ROWTYPE;
BEGIN
  UPDATE public.waffle_dash_outfit_purchases p SET refunded_at = now()
  WHERE p.checkout_session_id = _checkout_session_id AND p.environment = _environment AND p.refunded_at IS NULL
  RETURNING p.* INTO _purchase;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'ignored');
  END IF;
  -- Only a paid pack is removed: an admin's gift stays, and so does a pack with another unrefunded purchase.
  DELETE FROM public.waffle_dash_outfit_packs o
  WHERE o.user_id = _purchase.user_id AND o.character_id = _purchase.character_id AND o.granted_by IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.waffle_dash_outfit_purchases other
      WHERE other.user_id = _purchase.user_id AND other.character_id = _purchase.character_id AND other.refunded_at IS NULL);
  RETURN jsonb_build_object('status', 'refunded', 'purchase_id', _purchase.id);
END $$;
REVOKE EXECUTE ON FUNCTION public.refund_waffle_dash_outfit_pack(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_waffle_dash_outfit_pack(text, text) TO service_role;
COMMENT ON FUNCTION public.refund_waffle_dash_outfit_pack(text, text) IS 'Service-role-only: marks a purchase refunded and removes its paid pack.';