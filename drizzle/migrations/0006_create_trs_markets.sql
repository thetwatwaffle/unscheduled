CREATE TABLE public.vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  name text NOT NULL,
  avatar_url text,
  bio text NOT NULL DEFAULT '',
  payment_methods text[] NOT NULL DEFAULT '{}',
  contacts jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  image_url text,
  shipping_cents integer NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_vendor_id_idx ON public.products(vendor_id);
CREATE TABLE public.product_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  label text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  sort_order integer NOT NULL DEFAULT 0
);
CREATE INDEX product_options_product_id_idx ON public.product_options(product_id);
CREATE TABLE public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  author_name text NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '' CHECK (char_length(comment) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_reviews_product_id_idx ON public.product_reviews(product_id);
CREATE TABLE public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  option_id uuid NOT NULL REFERENCES public.product_options(id) ON DELETE CASCADE,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 99),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, option_id)
);
CREATE INDEX cart_items_option_id_idx ON public.cart_items(option_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vendors, public.products, public.product_options, public.product_reviews, public.cart_items TO authenticated;
GRANT ALL ON public.vendors, public.products, public.product_options, public.product_reviews, public.cart_items TO service_role;

ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.owns_vendor(_vendor_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.vendors WHERE id = _vendor_id AND user_id = auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.owns_product(_product_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.products p JOIN public.vendors v ON v.id = p.vendor_id WHERE p.id = _product_id AND v.user_id = auth.uid())
$$;

CREATE POLICY "Members browse vendors" ON public.vendors FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins add vendors" ON public.vendors FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Vendors edit own store" ON public.vendors FOR UPDATE TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin')) WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins remove vendors" ON public.vendors FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Members browse products" ON public.products FOR SELECT TO authenticated USING (true);
CREATE POLICY "Vendors add products" ON public.products FOR INSERT TO authenticated WITH CHECK (public.owns_vendor(vendor_id));
CREATE POLICY "Vendors edit products" ON public.products FOR UPDATE TO authenticated USING (public.owns_vendor(vendor_id)) WITH CHECK (public.owns_vendor(vendor_id));
CREATE POLICY "Vendors delete products" ON public.products FOR DELETE TO authenticated USING (public.owns_vendor(vendor_id) OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Members browse options" ON public.product_options FOR SELECT TO authenticated USING (true);
CREATE POLICY "Vendors add options" ON public.product_options FOR INSERT TO authenticated WITH CHECK (public.owns_product(product_id));
CREATE POLICY "Vendors edit options" ON public.product_options FOR UPDATE TO authenticated USING (public.owns_product(product_id)) WITH CHECK (public.owns_product(product_id));
CREATE POLICY "Vendors delete options" ON public.product_options FOR DELETE TO authenticated USING (public.owns_product(product_id));

CREATE POLICY "Members read reviews" ON public.product_reviews FOR SELECT TO authenticated USING (true);
CREATE POLICY "Members post reviews" ON public.product_reviews FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Authors or mods remove reviews" ON public.product_reviews FOR DELETE TO authenticated USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'));

CREATE POLICY "Own cart read" ON public.cart_items FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own cart add" ON public.cart_items FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own cart edit" ON public.cart_items FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Own cart remove" ON public.cart_items FOR DELETE TO authenticated USING (user_id = auth.uid());