-- Performance for everybody in Marketing, page by page (2026-12-27 — the user, 17: "全部人都可以看，不需要只有 manager 可以看。因为到时候其实
-- 我在 permission 那边也可以关掉一些人，控制谁可以看、谁不可以看。所以现在其实是变成，只要是 marketing 的人都可以看到完，除非我关掉").
--
-- 1. Four tabs of its own — Performance · Overview, Ads, Products, Social Media — so opening it opens nothing else: until now the money
--    stood on the Manager tools' tab (Tracking, the builders, Billing) and the posts on Projects'. Each opens on Marketing · View.
-- 2. Ticked for Marketing · Manager and Marketing · Staff, and for whoever's template has them today (Ultimate). Taken off a title
--    or a person in People › Permissions, that page is gone — and what it reads:
-- 3. mkt_perf_pages() says which of the four are open to whoever asks; every reader behind them asks it.
-- 4. mkt_perf_outlets() is Overview's and Ads' own reader. They used the report's (report_read), which answers with every customer's
--    name and phone, what was written of each visit and the links of the showrooms' sheets — and works out how fast every reply was,
--    three quarters of its time (measured 2026-12-27: 6.5 MB and some 140 MB of memory for a year, 2 to 5 seconds of the database,
--    each time the page opened). This one hands over what the pages count, of the days they ask about.
-- 5. The report itself (report_read, /report) stays as it was opened on 10 December, to Marketing · View ("Marketing — every branch, no
--    Sales team") — while the three pages of money it is made of are open to that person: one of them taken off closes it too.
-- 6. Both readers of 2990's orders and prices look a line's product up by its index; they read every product of the company for
--    every line (1.3 seconds of the database a call).
BEGIN;

-- A statement of production's own body changed, as 20261227010000 does it: once, or the migration stops.
CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src   text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_pat   text;
  v_found text;
  v_n     integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  -- The old statement, every run of whitespace matching any run.
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its check is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── 1. Each page's tab, in the database's copy of the registry — by name ────

DELETE FROM public.permission_page_tabs WHERE (page, tab_id) IN (
  ('/marketing/performance', 'mkt.projects'), ('/marketing/performance', 'mkt.tracking'),
  ('/marketing/performance/ads', 'mkt.tracking'), ('/marketing/performance/products', 'mkt.tracking'),
  ('/marketing/performance/social', 'mkt.projects'), ('/marketing/analysis', 'mkt.tracking'));

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES
  ('/marketing/performance', 'mkt.perf_overview'),
  ('/marketing/performance/ads', 'mkt.perf_ads'),
  ('/marketing/performance/products', 'mkt.perf_products'),
  ('/marketing/performance/social', 'mkt.perf_social'),
  ('/marketing/analysis', 'mkt.perf_products')
ON CONFLICT DO NOTHING;

-- ── 2. What their boxes stand for, and who has them ─────────────────────────

INSERT INTO public.permission_tab_cells (tab_id, action, cell) VALUES
  ('mkt.perf_overview', 'view', 'marketing.view'),
  ('mkt.perf_ads', 'view', 'marketing.view'),
  ('mkt.perf_products', 'view', 'marketing.view'),
  ('mkt.perf_social', 'view', 'marketing.view')
ON CONFLICT DO NOTHING;

-- An editor left open on a template saves over nothing it did not see. Before the ticks: run again, it moves none.
UPDATE public.permission_templates t SET version = version + 1, updated_at = now()
 WHERE EXISTS (SELECT 1 FROM public.permission_template_tabs x WHERE x.template_id = t.id AND x.action = 'view' AND x.tab_id IN ('mkt.projects', 'mkt.tracking'))
   AND NOT EXISTS (SELECT 1 FROM public.permission_template_tabs x WHERE x.template_id = t.id AND x.tab_id LIKE 'mkt.perf\_%');

INSERT INTO public.permission_template_tabs (template_id, tab_id, action)
SELECT t.id, x.tab_id, x.action
  FROM public.permission_templates t
  JOIN (VALUES ('mkt_manager', 'mkt.perf_overview', 'view'), ('mkt_manager', 'mkt.perf_ads', 'view'),
               ('mkt_manager', 'mkt.perf_products', 'view'), ('mkt_manager', 'mkt.perf_social', 'view'),
               ('mkt_staff', 'mkt.perf_overview', 'view'), ('mkt_staff', 'mkt.perf_ads', 'view'),
               ('mkt_staff', 'mkt.perf_products', 'view'), ('mkt_staff', 'mkt.perf_social', 'view'))
       AS x(template_key, tab_id, action) ON x.template_key = t.key
ON CONFLICT (template_id, tab_id, action) DO NOTHING;

-- Any other template that keeps its ticks and has Marketing's pages (Ultimate): what it opens today it opens tomorrow. One that
-- keeps none (Full) has the new tabs from its cells.
INSERT INTO public.permission_template_tabs (template_id, tab_id, action)
SELECT t.id, 'mkt.perf_' || p, 'view'
  FROM public.permission_templates t, unnest(ARRAY['overview', 'ads', 'products', 'social']) p
 WHERE t.key NOT IN ('mkt_manager', 'mkt_staff')
   AND EXISTS (SELECT 1 FROM public.permission_template_tabs x WHERE x.template_id = t.id AND x.action = 'view'
                  AND x.tab_id = CASE p WHEN 'social' THEN 'mkt.projects' ELSE 'mkt.tracking' END)
ON CONFLICT (template_id, tab_id, action) DO NOTHING;

-- ── 3. Which of its pages are open to whoever asks ──────────────────────────

-- Marketing · View, and the page's own tick — as the app asks (lib/page-tabs.ts userTabs), over the same boxes.
CREATE OR REPLACE FUNCTION public.mkt_perf_pages()
RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_tabs jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.has_any_action(ARRAY['marketing.view']), false) THEN
    RETURN '{}'::text[];
  END IF;
  v_tabs := public.current_tabs();
  RETURN ARRAY(SELECT p FROM unnest(ARRAY['overview', 'ads', 'products', 'social']) p
                WHERE NOT public.tab_box_closed_in(v_tabs, 'mkt.perf_' || p, 'view'));
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_perf_pages() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_perf_pages() TO service_role;

-- ── 4. The outlets, as Overview and Ads count them ──────────────────────────

-- The rows of the days from p_from on, in the report's own words (lib/report/load.ts makes the figures of both), and nobody's name but
-- the salesperson's. Without a day: the outlets and their ad accounts alone.
--
-- A customer counts on the day they asked, came and bought, and a visit may be of a chat of long before. So the chats of these days
-- come with every visit of theirs, and the visits of these days with the chat they are of: which of a chat's visits is the first is
-- then said as over the whole log. Nothing reaches further back than the report does, 400 days.
CREATE OR REPLACE FUNCTION public.mkt_perf_outlets(p_from date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_open  text[] := public.mkt_perf_pages();
  v_first date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 400;
  v_from  timestamptz := p_from::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_since timestamptz := v_first::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_rooms uuid[];
  v_chats uuid[];
  v_named uuid[];
  v_out   jsonb;
BEGIN
  IF NOT (v_open && CASE WHEN p_from IS NULL THEN ARRAY['overview', 'ads', 'products'] ELSE ARRAY['overview', 'ads'] END) THEN
    RAISE EXCEPTION 'The outlets’ figures are not open to your account.' USING ERRCODE = '42501';
  END IF;
  v_out := jsonb_build_object(
    -- A showroom's sheet by no link of its own: whoever holds one reads its customers. The server asks for it with its own key (report_sheet_due).
    'branches', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'type', b.type, 'color', b.color, 'crmBrand', b.crm_brand,
        'outletIds', b.outlet_ids, 'adAccounts', b.ad_accounts, 'brands', b.brands, 'erpBranch', b.erp_branch) ORDER BY b.sort_order, b.name) FROM report_branches b), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.account_id, 'name', a.name) ORDER BY a.name)
        FROM lead_ad_accounts a WHERE a.account_id IN (SELECT unnest(b.ad_accounts) FROM report_branches b)), '[]'::jsonb));
  IF p_from IS NULL THEN
    RETURN v_out;
  END IF;
  IF p_from < v_first THEN
    RAISE EXCEPTION 'The outlets are read at most 400 days back.' USING ERRCODE = '22023';
  END IF;

  v_rooms := ARRAY(SELECT DISTINCT unnest(b.outlet_ids) FROM report_branches b WHERE b.type = 'Showroom');
  v_chats := ARRAY(
    SELECT c.id FROM lead_contacts c WHERE NOT c.is_test AND c.created_at >= v_since AND greatest(c.created_at, c.came_at, c.closed_at) >= v_from
    UNION
    SELECT v.contact_id FROM lead_visits v
     WHERE v.contact_id IS NOT NULL AND v.deleted_at IS NULL AND v.outlet_id = ANY (v_rooms) AND greatest(v.visit_on, v.purchase_on) >= p_from);
  -- A chat goes by its number only where a visit is told to be of it.
  v_named := ARRAY(SELECT DISTINCT v.contact_id FROM lead_visits v WHERE v.contact_id IS NOT NULL AND v.deleted_at IS NULL AND v.outlet_id = ANY (v_rooms));

  RETURN v_out || jsonb_build_object(
    -- Lead View's copy of what Meta said, for the days it does not say now: with the hour it was taken, a day of nothing too.
    'spend', coalesce((SELECT jsonb_agg(jsonb_build_object('a', s.account_id, 'day', s.day, 'amt', coalesce(s.funnel, 0) + coalesce(s.branding, 0), 'at', floor(extract(epoch FROM s.fetched_at))))
        FROM lead_ad_spend s
       WHERE s.day >= p_from AND s.account_id IN (SELECT unnest(b.ad_accounts) FROM report_branches b)), '[]'::jsonb),
    -- The CRM's customers of DC and IR: when each asked, came and bought.
    'crm', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('brand', k.brand, 'channel', k.channel, 'ad', k.ad, 'form', k.form, 'status', k.status,
               'amount', k.amount, 'createdAt', k.created_at, 'wonAt', k.won_at, 'apAt', k.start_at, 'apState', k.state)))
        FROM (SELECT crm_brand_of(c.account_id) AS brand, c.channel, CASE WHEN coalesce(c.ad_source_id, '') <> '' THEN '1' ELSE '' END AS ad, coalesce(c.lead_form ->> 'kind', '') AS form,
                     c.status, c.won_amount AS amount, c.created_at, (SELECT max(e.at) FROM crm_events e WHERE e.contact_id = c.id AND e.kind = 'won') AS won_at, ap.start_at, ap.state
                FROM crm_contacts c
                -- The report's own choice of an appointment: one they came to, else the latest.
                LEFT JOIN LATERAL (SELECT a.start_at, a.state FROM crm_appointments a WHERE a.contact_id = c.id AND a.state <> 'cancelled'
                                    ORDER BY (a.state = 'attended') DESC, a.start_at DESC LIMIT 1) ap ON true
               WHERE c.created_at >= v_since) k
       WHERE k.brand IN (SELECT b.crm_brand FROM report_branches b) AND greatest(k.created_at, k.won_at, k.start_at) >= v_from), '[]'::jsonb),
    -- The showrooms' chats in Lead View.
    'lv', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', CASE WHEN x.id = ANY (v_named) THEN x.id END,
               'channel', x.channel, 'ad', x.ad, 'outletId', x.outlet, 'createdAt', x.created_at, 'cameAt', x.came_at, 'closedAt', x.closed_at, 'sale', CASE WHEN x.closed_at IS NOT NULL THEN x.sale_value END)))
        FROM (SELECT c.id, c.channel, CASE WHEN coalesce(c.ad_id, c.source_ad, '') <> '' THEN '1' ELSE '' END AS ad, c.created_at, c.came_at, c.closed_at, c.sale_value,
                     CASE WHEN c.outlet_by = 'cs' THEN c.outlet_id ELSE ao.outlet_id END AS outlet
                FROM lead_contacts c LEFT JOIN lead_ad_outlets ao ON ao.ad_id = c.ad_id
               WHERE c.id = ANY (v_chats) AND NOT c.is_test AND c.created_at >= v_since) x
       WHERE x.outlet = ANY (v_rooms)), '[]'::jsonb),
    -- The showrooms' visit logs: whoever served is Overview's to show, what was bought Products'.
    'visits', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('outletId', v.outlet_id, 'visitOn', v.visit_on, 'purchaseOn', v.purchase_on, 'status', v.status, 'sales', v.sales, 'source', v.source,
               'contactId', v.contact_id, 'salesPerson', CASE WHEN 'overview' = ANY (v_open) THEN v.sales_person END,
               'brand', CASE WHEN v_open @> ARRAY['overview', 'products'] THEN v.brand END, 'products', CASE WHEN v_open @> ARRAY['overview', 'products'] THEN v.products END)) ORDER BY v.visit_on, v.id)
        FROM lead_visits v
       WHERE v.deleted_at IS NULL AND v.outlet_id = ANY (v_rooms) AND greatest(v.visit_on, v.purchase_on) >= CASE WHEN v.contact_id = ANY (v_chats) THEN v_first ELSE p_from END), '[]'::jsonb));
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_perf_outlets(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_perf_outlets(date) TO authenticated;
COMMENT ON FUNCTION public.mkt_perf_outlets(date) IS 'Marketing''s Performance, Overview and Ads: the outlets with their ad accounts and, from a day on (400 days back at most), the rows they are counted from — ad spend a day, when each inquiry came, visited and bought, the showrooms'' visits with who served. No customer''s name or number. The figures worked out: the tool marketing_performance.';
COMMENT ON FUNCTION public.mkt_perf_goods(date) IS 'Marketing''s Performance, Products: what the showrooms'' visit logs say was bought from a day on (400 days back at most) — the brand, the products, the RM, who served (with Overview open too) —, the showrooms and 2990''s product stories. No customer''s name or number.';

-- ── 5. What sells, 2990's orders, the report ────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_perf_goods(date)',
  $q$-- The products' money is the managers', as the page that asks for it is.
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'What sells is shown to Marketing''s managers.');$q$,
  $q$IF NOT ('products' = ANY (public.mkt_perf_pages())) THEN
    RAISE EXCEPTION 'What sells is not open to your account.' USING ERRCODE = '42501';
  END IF;$q$);
-- Whoever served is Overview's to show, here as in mkt_perf_outlets: with Products alone a sale comes without the name.
SELECT pg_temp.swap_check('public.mkt_perf_goods(date)',
  $q$'by', v.sales_person,$q$,
  $q$'by', CASE WHEN (SELECT 'overview' = ANY (public.mkt_perf_pages())) THEN v.sales_person END,$q$);

-- The report: in Marketing everybody's, as since 10 December — while the three pages of money are open to them.
SELECT pg_temp.swap_check('public.report_scope()',
  $q$v_mkt boolean := coalesce(public.has_any_action(ARRAY['marketing.view']), false);$q$,
  $q$v_mkt boolean := public.mkt_perf_pages() @> ARRAY['overview', 'ads', 'products'];$q$);

-- 2990's orders with any of the three pages; what was in them with Products, to the CRM's View at All and to the report's readers in
-- Marketing — and to an outlet's manager for that showroom's own, as before, whatever else of Marketing they have.
SELECT pg_temp.swap_check('public.report_erp_read(date)',
  $q$v_every boolean := v_all OR coalesce((v_scope ->> 'marketing')::boolean, false);$q$,
  $q$v_pages text[] := public.mkt_perf_pages();
  v_every boolean := v_all OR coalesce((v_scope ->> 'marketing')::boolean, false) OR v_pages && ARRAY['overview', 'ads', 'products'];
  v_lines boolean := v_all OR coalesce((v_scope ->> 'marketing')::boolean, false) OR 'products' = ANY (v_pages);$q$);
SELECT pg_temp.swap_check('public.report_erp_read(date)', $q$IF NOT v_every THEN$q$, $q$IF NOT v_lines THEN$q$);
SELECT pg_temp.swap_check('public.report_erp_read(date)',
  $q$FROM jsonb_array_elements(o.lines) WITH ORDINALITY AS x(l, i)$q$,
  $q$FROM jsonb_array_elements(CASE WHEN v_lines OR upper(btrim(regexp_replace(o.venue, '\s+', ' ', 'g'))) = ANY (v_rooms) THEN o.lines ELSE '[]'::jsonb END) WITH ORDINALITY AS x(l, i)$q$);
SELECT pg_temp.swap_check('public.report_products_read()',
  $q$OR coalesce((v_scope ->> 'marketing')::boolean, false)
          OR EXISTS$q$,
  $q$OR coalesce((v_scope ->> 'marketing')::boolean, false) OR 'products' = ANY (public.mkt_perf_pages())
          OR EXISTS$q$);

-- ── 6. A line's product by the index there is (erp_products_company_code_idx) ─

SELECT pg_temp.swap_check('public.report_erp_read(date)',
  $q$WHERE e.erp_company_id = o.company_id AND e.item_code = x.l ->> 'c'$q$,
  $q$WHERE e.erp_company_id = o.company_id AND upper(btrim(e.item_code)) = upper(btrim(x.l ->> 'c')) AND e.item_code = x.l ->> 'c'$q$);
SELECT pg_temp.swap_check('public.report_products_read()',
  $q$WHERE e.erp_company_id = r.company_id AND e.item_code = r.item_code$q$,
  $q$WHERE e.erp_company_id = r.company_id AND upper(btrim(e.item_code)) = upper(btrim(r.item_code)) AND e.item_code = r.item_code$q$);

NOTIFY pgrst, 'reload schema';

COMMIT;
