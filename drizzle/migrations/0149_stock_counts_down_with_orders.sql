COMMENT ON COLUMN public.products.stock_quantity IS 'Optional quantity in stock; null = not tracked. Lowered by take_order_stock when an order is placed and given back by return_order_stock when it is cancelled or rejected.';

CREATE TABLE public.market_order_stock (
  order_id uuid NOT NULL REFERENCES public.market_orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, product_id)
);
CREATE INDEX market_order_stock_product_idx ON public.market_order_stock (product_id);
GRANT ALL ON public.market_order_stock TO service_role;
ALTER TABLE public.market_order_stock ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.market_order_stock IS 'Stock each order took from a tracked listing, so exactly that much is given back on cancel/reject. Server-only: no browser role has access.';

CREATE FUNCTION public.take_order_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _line record;
  _stock integer;
  _name text;
BEGIN
  IF jsonb_typeof(NEW.items) <> 'array' THEN RETURN NEW; END IF;
  FOR _line IN
    SELECT (i.item->>'product_id')::uuid AS product_id, sum((i.item->>'quantity')::integer)::integer AS quantity
      FROM jsonb_array_elements(NEW.items) AS i(item)
     WHERE i.item ? 'product_id' AND (i.item->>'quantity') ~ '^[0-9]+$'
     GROUP BY 1 ORDER BY 1
  LOOP
    SELECT p.stock_quantity, p.name INTO _stock, _name FROM public.products p WHERE p.id = _line.product_id FOR UPDATE;
    IF _stock IS NULL OR _line.quantity < 1 THEN CONTINUE; END IF;
    IF _stock = 0 THEN
      RAISE EXCEPTION '"%" is out of stock. Remove it from your cart to order the rest.', _name USING ERRCODE = 'P0001';
    ELSIF _stock < _line.quantity THEN
      RAISE EXCEPTION 'Only % of "%" left in stock. Lower the quantity in your cart and try again.', _stock, _name USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.products SET stock_quantity = _stock - _line.quantity WHERE id = _line.product_id;
    INSERT INTO public.market_order_stock (order_id, product_id, quantity) VALUES (NEW.id, _line.product_id, _line.quantity);
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.take_order_stock() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER take_order_stock AFTER INSERT ON public.market_orders FOR EACH ROW EXECUTE FUNCTION public.take_order_stock();

CREATE FUNCTION public.return_order_stock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  WITH given AS (
    DELETE FROM public.market_order_stock s WHERE s.order_id = NEW.id RETURNING s.product_id, s.quantity
  )
  UPDATE public.products p SET stock_quantity = LEAST(999999, p.stock_quantity + g.quantity)
    FROM given g WHERE p.id = g.product_id AND p.stock_quantity IS NOT NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.return_order_stock() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER return_order_stock AFTER UPDATE OF status ON public.market_orders FOR EACH ROW
  WHEN (NEW.status IN ('cancelled','rejected') AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.return_order_stock();