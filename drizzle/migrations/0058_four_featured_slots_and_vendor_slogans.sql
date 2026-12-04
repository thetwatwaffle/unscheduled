ALTER TABLE public.vendors ADD COLUMN slogan text NOT NULL DEFAULT '';
ALTER TABLE public.vendors ADD CONSTRAINT vendors_slogan_length CHECK (char_length(slogan) <= 128);
ALTER TABLE public.market_featured_vendors DROP CONSTRAINT market_featured_vendors_slot_check;
ALTER TABLE public.market_featured_vendors ADD CONSTRAINT market_featured_vendors_slot_check CHECK (slot BETWEEN 1 AND 4);
ALTER TABLE public.market_featured_vendors ADD CONSTRAINT market_featured_vendors_trs_slots CHECK (slot < 3 OR promotion_kind = 'trs');