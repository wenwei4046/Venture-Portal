-- Performance in Marketing's view (Marketing View v2, note 13, 2026-12-27): Overview, Ads, Products and Social Media, each a
-- page of its own.
--
-- 1. What sells, without a customer (mkt_perf_goods): the Products page counts Carres from its showroom's visit log and draws a
--    product with its story's photo. The report's own reader (report_read) answers every chat and every visitor by name — a
--    year of it is megabytes, and the page may show totals only. This one gives what was bought, on which day, for how much,
--    by which salesperson and from where the buyer came: never a name, a number or an order's code.
-- 2. The three new pages in the database's copy of the tab registry (src/lib/page-tabs.ts), by name. The Overview is a manager
--    tool's page now, and still answers to the Projects tab: an old link to the posts leads through it.
BEGIN;

CREATE OR REPLACE FUNCTION public.mkt_perf_goods(p_from date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  -- The products' money is the managers', as the page that asks for it is.
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'What sells is shown to Marketing''s managers.');
  IF p_from IS NULL OR p_from < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 400 THEN
    RAISE EXCEPTION 'What was sold is read at most 400 days back.' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    -- The showrooms, as an ERP order names them (its place) and as people call them (their branch).
    'rooms', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'place', b.erp_branch) ORDER BY b.id)
                         FROM report_branches b WHERE b.type = 'Showroom'), '[]'::jsonb),
    -- A visit that bought, on the day it was bought; the report's own rule for the day (lib/report/load.ts).
    'sold', coalesce((SELECT jsonb_agg(jsonb_build_object('room', b.id, 'day', coalesce(v.purchase_on, v.visit_on), 'brand', v.brand,
                               'source', v.source, 'by', v.sales_person, 'products', v.products, 'rm', v.sales)
                               ORDER BY coalesce(v.purchase_on, v.visit_on), v.id)
                        FROM lead_visits v
                        JOIN report_branches b ON b.type = 'Showroom' AND v.outlet_id = ANY (b.outlet_ids)
                       WHERE v.deleted_at IS NULL AND v.status = 'close_sales' AND coalesce(v.purchase_on, v.visit_on) >= p_from), '[]'::jsonb),
    -- The stories the 2990 POS sent (as report_products_read gives them), for the photo each product opens with.
    'stories', coalesce((SELECT jsonb_agg(jsonb_build_object('name', s.model_name, 'cat', s.category, 'content', s.content, 'media', s.media_base) ORDER BY s.model_name)
                           FROM pos_product_stories s), '[]'::jsonb));
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_perf_goods(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_perf_goods(date) TO authenticated;

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES
  ('/marketing/performance', 'mkt.tracking'),
  ('/marketing/performance/ads', 'mkt.tracking'),
  ('/marketing/performance/products', 'mkt.tracking'),
  ('/marketing/performance/social', 'mkt.projects')
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
