ALTER TABLE public.badges ADD COLUMN category text NOT NULL DEFAULT 'Other';
UPDATE public.badges SET category = CASE rule
  WHEN 'chat_messages' THEN 'Chat'
  WHEN 'voice_minutes' THEN 'Voice Chat'
  WHEN 'waffle_dash_place' THEN 'Waffle Dash'
  WHEN 'tournament_wins' THEN 'Waffle Dash'
  WHEN 'active_time_place' THEN 'Most Active'
  WHEN 'member_days' THEN 'Membership'
  WHEN 'orders_completed' THEN 'Marketplace'
  WHEN 'reviews_written' THEN 'Marketplace'
  WHEN 'vendor_sales' THEN 'Vendors'
  WHEN 'vendor_clean_sales' THEN 'Vendors'
  ELSE 'Other' END;
ALTER TABLE public.badges ADD CONSTRAINT badges_category_length CHECK (category = btrim(category) AND char_length(category) BETWEEN 1 AND 40);