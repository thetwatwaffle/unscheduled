ALTER TABLE public.products ADD COLUMN stock_quantity integer;
ALTER TABLE public.products ADD CONSTRAINT products_stock_quantity_range CHECK (stock_quantity IS NULL OR (stock_quantity >= 0 AND stock_quantity <= 999999));
COMMENT ON COLUMN public.products.stock_quantity IS 'Optional quantity in stock the vendor types in; null = not stated. Display only: it does not block or follow orders.';