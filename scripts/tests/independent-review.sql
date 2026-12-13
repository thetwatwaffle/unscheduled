-- Run with a privileged test connection. Uses existing accounts only as actors;
-- every fixture is rolled back by the final exception.
-- trs.seller_admin: an admin who owns a store. trs.other_admin: a different admin. trs.member: an ordinary member.
DO $$
DECLARE
 seller uuid := current_setting('trs.seller_admin')::uuid;
 other uuid := current_setting('trs.other_admin')::uuid;
 member uuid := current_setting('trs.member')::uuid;
 store uuid; test_order uuid := gen_random_uuid(); blocked boolean; sid uuid;
BEGIN
 SELECT id INTO store FROM public.vendors WHERE user_id=seller;
 IF store IS NULL THEN RAISE EXCEPTION 'seller_admin needs a store'; END IF;
 INSERT INTO public.market_orders(id,request_id,buyer_id,vendor_id,buyer_username,items,items_cents,shipping_cents,total_cents,payment_method,workflow,status,xmr_atomic,network_fee_policy,network_fee_reserve_atomic,network_fee_cap_atomic,buyer_refund_address,vendor_payout_address)
  VALUES(test_order,gen_random_uuid(),member,store,'fixture','[]'::jsonb,1000,0,1000,'Test XMR','test_xmr','accepted','1000','buyer','3','1','fixture-refund','fixture-payout');
 INSERT INTO public.market_order_shipments(order_id,evidence_text,submitted_by) VALUES(test_order,'fixture tracking',seller);

 -- 1. The selling admin cannot approve or reject their own shipment.
 sid := gen_random_uuid();
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated','session_id',sid,'iat',extract(epoch FROM now()))::text,true);
 INSERT INTO public.location_check_passes(session_id,user_id) VALUES(sid::text,seller) ON CONFLICT DO NOTHING;
 IF NOT public.member_session_active() THEN RAISE EXCEPTION 'seller session not active'; END IF;
 blocked:=false; BEGIN PERFORM public.review_test_xmr_shipment(test_order,true,''); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'You are part of this order%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Seller approved own shipment'; END IF;
 blocked:=false; BEGIN PERFORM public.review_test_xmr_shipment(test_order,false,''); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'You are part of this order%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Seller rejected own shipment'; END IF;
 IF (SELECT status FROM public.market_orders WHERE id=test_order)<>'accepted' THEN RAISE EXCEPTION 'Order moved'; END IF;
 -- Real-XMR path shares the rule.
 UPDATE public.market_orders SET workflow='mainnet_xmr' WHERE id=test_order;
 blocked:=false; BEGIN PERFORM public.review_mainnet_xmr_shipment(test_order,true,'',''); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'You are part of this order%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Seller approved own real-XMR shipment'; END IF;
 UPDATE public.market_orders SET workflow='test_xmr' WHERE id=test_order;

 -- 2. A member can only check their own access.
 sid := gen_random_uuid();
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',member,'role','authenticated','session_id',sid,'iat',extract(epoch FROM now()))::text,true);
 INSERT INTO public.location_check_passes(session_id,user_id) VALUES(sid::text,member) ON CONFLICT DO NOTHING;
 IF NOT public.member_session_active() THEN RAISE EXCEPTION 'member session not active'; END IF;
 DELETE FROM public.member_feature_overrides WHERE user_id=member;
 DELETE FROM public.member_tiers WHERE user_id=member;
 IF public.member_has_feature_access(seller,'chat') THEN RAISE EXCEPTION 'Member learned an admin''s access'; END IF;
 IF public.member_has_feature_access(other,'orders') THEN RAISE EXCEPTION 'Member learned another account''s access'; END IF;
 IF NOT public.member_has_feature_access(member,'chat') THEN RAISE EXCEPTION 'Member lost own chat access'; END IF;
 -- 3. Page wording follows page access (orders needs a higher tier here; staff pages need staff).
 UPDATE public.member_feature_policies SET minimum_tier='exalted' WHERE feature='orders';
 UPDATE public.member_feature_policies SET minimum_tier='disciple' WHERE feature='market';
 IF public.can_read_page_text('/admin/content') OR public.can_read_page_text('/moderation') OR public.can_read_page_text('/orders') OR public.can_read_page_text('/orders/abc') THEN RAISE EXCEPTION 'Member read restricted page wording'; END IF;
 IF NOT (public.can_read_page_text('/support') AND public.can_read_page_text('/market') AND public.can_read_page_text('/vendor')) THEN RAISE EXCEPTION 'Member lost wording for pages they can open'; END IF;
 blocked:=false; BEGIN PERFORM public.review_test_xmr_shipment(test_order,true,''); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Buyer without staff role reviewed'; END IF;

 -- 4. An independent admin can still approve, check anyone's access and read staff wording.
 sid := gen_random_uuid();
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',other,'role','authenticated','session_id',sid,'iat',extract(epoch FROM now()))::text,true);
 INSERT INTO public.location_check_passes(session_id,user_id) VALUES(sid::text,other) ON CONFLICT DO NOTHING;
 IF NOT public.member_session_active() THEN RAISE EXCEPTION 'other admin session not active'; END IF;
 IF NOT public.member_has_feature_access(member,'chat') OR public.member_has_feature_access(member,'orders') THEN RAISE EXCEPTION 'Admin check of a member is wrong'; END IF;
 IF NOT public.can_read_page_text('/admin/content') OR NOT public.can_read_page_text('/orders') THEN RAISE EXCEPTION 'Admin lost page wording'; END IF;
 PERFORM public.review_test_xmr_shipment(test_order,true,'ok');
 IF (SELECT status FROM public.market_orders WHERE id=test_order)<>'escrow' THEN RAISE EXCEPTION 'Independent approval failed'; END IF;

 -- 5. Disputes: neither the seller nor the buyer may decide; an independent admin may.
 UPDATE public.market_orders SET status='disputed' WHERE id=test_order;
 blocked:=false; BEGIN PERFORM public.resolve_test_xmr_dispute(test_order,'vendor','fixture decision text',seller); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'You are part of this order%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Seller decided own dispute'; END IF;
 UPDATE public.market_orders SET workflow='mainnet_xmr' WHERE id=test_order;
 blocked:=false; BEGIN PERFORM public.resolve_mainnet_xmr_dispute(test_order,'vendor','fixture decision text',seller); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'You are part of this order%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Seller decided own real-XMR dispute'; END IF;
 UPDATE public.market_orders SET workflow='test_xmr',buyer_id=other WHERE id=test_order;
 blocked:=false; BEGIN PERFORM public.resolve_test_xmr_dispute(test_order,'buyer','fixture decision text',other); EXCEPTION WHEN SQLSTATE 'P0001' THEN blocked:=SQLERRM LIKE 'You are part of this order%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Buyer decided own dispute'; END IF;
 UPDATE public.market_orders SET buyer_id=member WHERE id=test_order;
 PERFORM public.resolve_test_xmr_dispute(test_order,'buyer','fixture decision text',other);
 IF (SELECT status FROM public.market_orders WHERE id=test_order)<>'completed' THEN RAISE EXCEPTION 'Independent dispute decision failed'; END IF;

 RAISE EXCEPTION 'ALL_CHECKS_PASSED_ROLLING_BACK';
END $$;
