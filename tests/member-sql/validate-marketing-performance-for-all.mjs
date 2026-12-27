// Local PostgreSQL regression for 20261227203000 (2026-12-27 — the user, 17: "只要是 marketing 的人都可以看到完，除非我关掉"): Performance
// for everybody in Marketing, a box a page. The templates as production ticks them, the boxes as its own current_tabs() reads
// them, and the report's readers in production's own bodies (held to its md5) before the migration changes them; it runs whole,
// twice. Under test: who gets which page and what stays closed; a box taken off a title or one person closes that page's figures
// and no other's; the outlets' reader hands over the days asked for, whole, and nobody's name; the report stays everybody's in
// Marketing until one of its three pages is taken off. No live I/O.
import { functionOf, id, MANAGER, marketingDb, sql, STAFF, U } from './marketing-db.mjs'

const NAME = '20261227203000_marketing_performance_for_all.sql'
const m = await marketingDb({ skip: [NAME] })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── What it stands on, as production has it ─────────────────────────────────
await asSystem()
await db.exec(`
  ALTER TABLE public.permission_templates ADD COLUMN key text UNIQUE, ADD COLUMN version integer NOT NULL DEFAULT 1, ADD COLUMN updated_at timestamptz;
  CREATE TABLE public.permission_template_tabs (template_id uuid NOT NULL, tab_id text NOT NULL, action text NOT NULL, PRIMARY KEY (template_id, tab_id, action),
    CONSTRAINT permission_template_tabs_tab_id_check CHECK (tab_id ~ '^(hr|fin|pri|dept|rev|mkt|lead)\\.[a-z_]{2,40}$'));
  CREATE TABLE public.permission_tab_cells (tab_id text NOT NULL, action text NOT NULL, cell text NOT NULL, PRIMARY KEY (tab_id, action, cell));
  CREATE TABLE public.user_permission_tabs (user_id uuid NOT NULL, tab_id text NOT NULL, action text NOT NULL, granted boolean NOT NULL, PRIMARY KEY (user_id, tab_id, action));
  CREATE TABLE public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text, PRIMARY KEY (user_id, function_key, action));
  -- Who the report asks about somebody beside Marketing: the CRM's leaders, an outlet's manager.
  CREATE FUNCTION public.current_actions() RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT coalesce(jsonb_object_agg(a, 'all'), '{}'::jsonb) FROM unnest(string_to_array(current_setting('test.actions', true), ',')) a WHERE a <> '' $$;
  CREATE FUNCTION public.crm_sees_all() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.crm_my_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$;
  CREATE FUNCTION public.crm_my_brands() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT '{}'::text[] $$;
  CREATE FUNCTION public.lead_my_outlets() RETURNS uuid[] LANGUAGE sql STABLE AS $$ SELECT ARRAY['${id(502)}']::uuid[] $$;
  CREATE FUNCTION public.crm_brand_of(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE p WHEN 'dcs' THEN 'dc' WHEN 'irs' THEN 'conts' END $$;

  CREATE TABLE public.report_branches (id text PRIMARY KEY, name text NOT NULL, type text NOT NULL, color text NOT NULL DEFAULT '#000000', crm_brand text, outlet_ids uuid[] NOT NULL DEFAULT '{}',
    ad_accounts text[] NOT NULL DEFAULT '{}', brands text[] NOT NULL DEFAULT '{}', erp_branch text NOT NULL DEFAULT '', sheet_url text NOT NULL DEFAULT '', sort_order int NOT NULL DEFAULT 0);
  CREATE TABLE public.lead_ad_accounts (account_id text PRIMARY KEY, name text);
  CREATE TABLE public.lead_ad_spend (account_id text, day date, funnel numeric, branding numeric, fetched_at timestamptz NOT NULL DEFAULT '2026-12-27T01:12:33.9Z', PRIMARY KEY (account_id, day));
  CREATE TABLE public.lead_ad_outlets (ad_id text PRIMARY KEY, outlet_id uuid);
  ALTER TABLE public.crm_contacts ADD COLUMN channel text, ADD COLUMN account_id text, ADD COLUMN name text, ADD COLUMN phone text, ADD COLUMN ad_source_id text, ADD COLUMN status text,
    ADD COLUMN created_at timestamptz, ADD COLUMN won_amount numeric, ADD COLUMN lead_form jsonb;
  CREATE TABLE public.crm_events (id bigint PRIMARY KEY, kind text, contact_id uuid, at timestamptz);
  CREATE TABLE public.crm_appointments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contact_id uuid, start_at timestamptz, state text);
  CREATE TABLE public.lead_contacts (id uuid PRIMARY KEY, channel text NOT NULL DEFAULT 'messenger', is_test boolean NOT NULL DEFAULT false, name text, source_ad text, phone text, created_at timestamptz,
    ad_id text, came_at timestamptz, closed_at timestamptz, sale_value numeric, outlet_id uuid, outlet_by text);
  CREATE TABLE public.lead_visits (id uuid PRIMARY KEY, outlet_id uuid NOT NULL, visit_on date NOT NULL, name text, phone text, sales_person text, brand text, source text, products text, remarks text,
    status text, purchase_on date, order_no text, sales numeric, contact_id uuid, deleted_at timestamptz);
  CREATE TABLE public.report_erp_orders (doc_no text PRIMARY KEY, company_id bigint, snapshot_at timestamptz, order_date date, status text, salesperson text, venue text, state text, total numeric,
    fabric_addon numeric, lines jsonb);
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, name text);
  CREATE TABLE public.erp_products (erp_id text PRIMARY KEY, erp_company_id bigint, item_code text, category text, base_model text, module_code text, size_label text, size_display text, model_erp_id uuid,
    synced_at timestamptz, removed_at timestamptz);
  CREATE TABLE public.erp_sync_events (doc_no text, status text, message text);
  CREATE TABLE public.erp_retail_prices (company_id bigint, item_code text, name text, category text, base_model text, model_erp_id uuid, size_label text, on_sale boolean, price numeric, seat_prices jsonb);
  CREATE TABLE public.erp_retail_combos (company_id bigint, combo_id text, base_model text, label text, modules jsonb, prices jsonb);
  CREATE TABLE public.erp_retail_deliveries (company_id bigint, addons jsonb, snapshot_at timestamptz);
  CREATE TABLE public.pos_product_stories (model_erp_id uuid, model_name text, category text, series int, price numeric, content jsonb, media_base text, story_updated_at timestamptz);
`)
for (const [file, fn] of [['20261011030000_current_tabs.sql', 'current_tabs'], ['20261210200000_sales_marketing_report.sql', 'report_scope'], ['20261214110000_report_erp_upgrades.sql', 'report_erp_read'],
  ['20261224120000_retail_2990_and_stories.sql', 'report_products_read']]) await db.exec(await functionOf(file, fn))
// Production's own bodies on 27 December: what the migration's swaps are read against there.
check(await q(`SELECT proname, md5(prosrc) AS md5 FROM pg_proc WHERE proname IN ('report_scope', 'report_erp_read', 'report_products_read', 'mkt_perf_goods', 'tab_box_closed_in') ORDER BY 1`), [
  { proname: 'mkt_perf_goods', md5: '0441d120bccc099d7e3a575884610d6f' }, { proname: 'report_erp_read', md5: 'c110f86883c16c6e9f2e2733532c1c7c' }, { proname: 'report_products_read', md5: '88b6861c713558fa17587205e5907e23' },
  { proname: 'report_scope', md5: '8933a297f1e3d7a4d942334dabb134f7' }, { proname: 'tab_box_closed_in', md5: 'd25faba123335527e2aeabe37c029d30' }], 'production’s own bodies')

// The templates, ticked as production has them; one of Finance's, and one that keeps no ticks.
const [HEAD, STAFF_T, ULTIMATE, FULL, FIN] = [id(401), id(402), id(403), id(404), id(405)]
const OF_STAFF = ['mkt.calendar.view', 'mkt.meeting_rooms.create', 'mkt.meeting_rooms.view', 'mkt.my_claims.create', 'mkt.my_claims.edit', 'mkt.my_claims.view', 'mkt.overview.view', 'mkt.projects.create',
  'mkt.projects.edit', 'mkt.projects.view']
const TICKS = { [HEAD]: [...OF_STAFF, 'mkt.claims_approve.approve', 'mkt.claims_approve.view', 'mkt.projects.approve', 'mkt.tracking.view'], [STAFF_T]: OF_STAFF,
  [ULTIMATE]: ['fin.payments.view', 'mkt.projects.view', 'mkt.tracking.view'], [FIN]: ['fin.payments.view'] }
await q(`INSERT INTO public.permission_templates (id, name, key, version) VALUES ($1, 'Marketing · Manager', 'mkt_manager', 2), ($2, 'Marketing · Staff', 'mkt_staff', 3), ($3, 'Ultimate full access', 'ultimate', 11),
  ($4, 'Full access', 'full', 7), ($5, 'Finance AM', 'finance_am', 3)`, [HEAD, STAFF_T, ULTIMATE, FULL, FIN])
for (const [t, ticks] of Object.entries(TICKS)) for (const x of ticks) await q('INSERT INTO public.permission_template_tabs VALUES ($1, $2, $3)', [t, x.slice(0, x.lastIndexOf('.')), x.slice(x.lastIndexOf('.') + 1)])
await q(`UPDATE public.titles SET template_id = CASE id WHEN $1 THEN $3::uuid WHEN $2 THEN $5::uuid ELSE $4::uuid END`, [id(301), id(304), HEAD, STAFF_T, FIN])
// The page Analysis leads from, and a row main does not hold.
await q(`INSERT INTO public.permission_page_tabs VALUES ('/marketing/analysis', 'mkt.tracking'), ('/marketing/billing', 'mkt.tracking'), ('/leads', 'lead.inbox') ON CONFLICT DO NOTHING`)

// ── The figures: two showrooms, two teams, Lead View ────────────────────────
const [HILL, RIVER, OTHER] = [id(501), id(502), id(503)]
await q(`INSERT INTO public.report_branches (id, name, type, crm_brand, outlet_ids, ad_accounts, brands, erp_branch, sheet_url, sort_order) VALUES
  ('IR', 'Revenue Team (IR)', 'Revenue Team', 'conts', '{}', '{14}', '{}', 'HQ', '', 10), ('DC', 'Dream Crafter (DC)', 'Revenue Team', 'dc', '{}', '{13}', '{}', 'HQ', '', 20),
  ('CKJ', 'Carress Hill Park', 'Showroom', NULL, ARRAY[$1]::uuid[], '{11}', '{Carress}', 'Hill Park', 'https://docs.google.com/spreadsheets/d/RAHSIA', 30),
  ('PJ', '2990s Riverside', 'Showroom', NULL, ARRAY[$2]::uuid[], '{12}', '{}', 'Riverside', 'https://docs.google.com/spreadsheets/d/RAHSIA2', 40),
  ('LV', 'Lead View', 'Lead generation', NULL, '{}', '{}', '{}', '', '', 50)`, [HILL, RIVER])
await q(`INSERT INTO public.lead_ad_accounts VALUES ('11', 'Carres one'), ('12', '2990 one'), ('13', 'DC one'), ('14', 'IR one'), ('99', 'Nobody''s')`)
await q(`INSERT INTO public.lead_ad_outlets VALUES ('a-hill', $1), ('a-other', $2)`, [HILL, OTHER])
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const ago = n => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10)
/** Noon at the office, so many days ago. */
const noon = n => `${ago(n)}T04:00:00Z`
await q(`INSERT INTO public.lead_ad_spend VALUES ('11', $1, 100, 20), ('11', $2, 50, 0), ('99', $1, 7, 0), ('12', $1, 0, 0)`, [ago(5), ago(40)])

const customer = (n, on, { account = 'dcs', status = 'follow_up', ad = null, amount = null } = {}) => q(`INSERT INTO public.crm_contacts (id, channel, account_id, name, phone, ad_source_id, status, created_at, won_amount)
  VALUES ($1, 'whatsapp', $2, 'Puan Rahsia', '60123456789', $3, $4, $5, $6)`, [id(600 + n), account, ad, status, noon(on), amount])
await customer(1, 3, { ad: 'ad-rahsia' })
await customer(2, 60, { status: 'won', amount: 5000 })            // wrote two months ago, bought in the days asked for
await customer(3, 60)                                             // wrote two months ago and came last week
await customer(4, 60)                                             // nothing of theirs in these days
await customer(5, 2, { account: 'someone-else' })                 // of no branch
await q(`INSERT INTO public.crm_events VALUES (1, 'won', $1, $2), (2, 'status', $3, $4)`, [id(602), noon(4), id(604), noon(1)])
await q(`INSERT INTO public.crm_appointments (contact_id, start_at, state) VALUES ($1, $2, 'attended'), ($1, $3, 'cancelled'), ($4, $5, 'cancelled')`, [id(603), noon(7), noon(1), id(604), noon(1)])

const chat = (n, on, over = {}) => q(`INSERT INTO public.lead_contacts (id, name, phone, created_at, ad_id, is_test, came_at, outlet_id, outlet_by) VALUES ($1, 'Encik Rahsia', '60198765432', $2, $3, $4, $5, $6, $7)`,
  [id(700 + n), noon(on), over.ad ?? 'a-hill', over.test ?? false, over.came === undefined ? null : noon(over.came), over.outlet ?? null, over.outlet ? 'cs' : null])
await chat(1, 5)
await chat(2, 90)                                                 // of long ago: its visit is of these days
await chat(3, 90, { came: 6 })                                    // of long ago, came in these days
await chat(4, 90)                                                 // nothing of these days
await chat(5, 5, { test: true })
await chat(6, 5, { ad: 'a-other' })                               // of a place that is no showroom's
await chat(7, 5, { ad: 'none', outlet: RIVER })                   // customer service said which showroom
await chat(8, 450)                                                // before the report's 400 days: a visit of these days is then a walk-in's

const visit = (n, outlet, on, over = {}) => q(`INSERT INTO public.lead_visits (id, outlet_id, visit_on, name, phone, sales_person, brand, source, products, remarks, status, purchase_on, order_no, sales, contact_id, deleted_at)
  VALUES ($1, $2, $3, 'Puan Rahsia', '60123456789', $4, 'Carress', 'facebook', '[Mattress] A1201F', 'Catatan rahsia', $5, $6, 'SO-RAHSIA', $7, $8, $9)`,
[id(800 + n), outlet, ago(on), over.by ?? 'ANA', over.bought === undefined ? 'follow_up' : 'close_sales', over.bought == null ? null : ago(over.bought), over.rm ?? null, over.chat ? id(700 + over.chat) : null, over.gone ? noon(0) : null])
await visit(1, HILL, 5, { bought: 2, rm: 1500 })
await visit(2, HILL, 4, { chat: 2 })
await visit(3, HILL, 80, { chat: 2 })                             // the same chat's first visit: it comes with the other
await visit(4, HILL, 60, { bought: 3, rm: 700 })                  // came before the days, bought in them
await visit(5, HILL, 60)                                          // nothing of these days
await visit(6, HILL, 5, { gone: true })
await visit(7, OTHER, 5)
await visit(8, HILL, 420, { chat: 3 })                            // before the report's 400 days
await visit(9, RIVER, 1, { chat: 8, by: 'MEI' })

await q(`INSERT INTO public.report_erp_orders VALUES ('2990-SO-1', 2, now(), $1, 'CONFIRMED', 'SCARLETT', '2990s Riverside', 'Selangor', 3250, 0, '[{"c":"BOAAT-2A","a":3000,"q":1,"g":"sofa"},{"c":" boaat-l","a":250,"q":1,"g":"sofa"}]'),
  ('2990-SO-2', 2, now(), $1, 'CANCELLED', 'SCARLETT', '2990s Riverside', 'Selangor', 9, 0, '[]')`, [ago(3)])
await q(`INSERT INTO public.erp_products VALUES ('a', 2, 'BOAAT-2A', 'SOFA', 'BOAAT', '2A', NULL, NULL, NULL, now(), NULL), ('b', 1, 'BOAAT-2A', 'SOFA', 'WRONG', 'X', NULL, NULL, NULL, now(), NULL),
  ('c', 2, 'BOAAT-L', 'SOFA', 'BOAAT', 'L', NULL, NULL, NULL, now(), NULL)`)
await q(`INSERT INTO public.erp_retail_prices VALUES (2, 'BOAAT-2A', 'SOFA BOAAT 2A', 'SOFA', 'BOAAT', NULL, NULL, true, 1990, '[]')`)

// ── Before: the money is the managers', and the report every one's in Marketing ──
const from = ago(10)
/** What the report's own readers answer whoever is signed in. */
const report = async () => [await one('SELECT public.report_erp_read($1)', [from]), await one('SELECT public.report_products_read()'), await one('SELECT public.report_scope()')]
await as(U.mei, STAFF)
await refuses('SELECT public.mkt_perf_goods($1)', [from], /managers/, 'until now what sells was the managers’')
const staffBefore = await report()
check(staffBefore[2], { all: false, marketing: true, branches: ['IR', 'DC', 'CKJ', 'PJ', 'LV'] }, '…and the report was open to the staff')
await as(U.josiah, MANAGER)
const before = [...await report(), await one('SELECT public.mkt_perf_goods($1)', [from])]

await asSystem()
await db.exec(await sql(NAME))

// ── Whose it is ─────────────────────────────────────────────────────────────
const PAGES = ['overview', 'ads', 'products', 'social']
check(await peek(`SELECT page, tab_id FROM public.permission_page_tabs WHERE page LIKE '/marketing/performance%' OR page = '/marketing/analysis' ORDER BY 1`), [
  { page: '/marketing/analysis', tab_id: 'mkt.perf_products' }, { page: '/marketing/performance', tab_id: 'mkt.perf_overview' }, { page: '/marketing/performance/ads', tab_id: 'mkt.perf_ads' },
  { page: '/marketing/performance/products', tab_id: 'mkt.perf_products' }, { page: '/marketing/performance/social', tab_id: 'mkt.perf_social' }], 'each page its own tab, as src/lib/page-tabs.ts')
check(await peek(`SELECT page FROM public.permission_page_tabs WHERE tab_id IN ('mkt.tracking', 'lead.inbox') AND page IN ('/marketing/billing', '/leads') ORDER BY 1`), [{ page: '/leads' }, { page: '/marketing/billing' }],
  'nothing else moved: Billing stays the managers’, a row main does not hold stays')
check(await peek(`SELECT tab_id, action, cell FROM public.permission_tab_cells WHERE tab_id LIKE 'mkt.perf%' ORDER BY 1`), [...PAGES].sort().map(p => ({ tab_id: `mkt.perf_${p}`, action: 'view', cell: 'marketing.view' })), 'each box opens on Marketing · View alone')
const ticksOf = async key => (await peek(`SELECT g.tab_id FROM public.permission_template_tabs g JOIN public.permission_templates t ON t.id = g.template_id WHERE t.key = $1 AND g.tab_id LIKE 'mkt.perf%' ORDER BY 1`, [key])).map(r => r.tab_id.slice(9))
check(await Promise.all(['mkt_manager', 'mkt_staff', 'ultimate', 'full', 'finance_am'].map(ticksOf)), [['ads', 'overview', 'products', 'social'], ['ads', 'overview', 'products', 'social'], ['ads', 'overview', 'products', 'social'], [], []],
  'ticked for both of Marketing’s titles and for whoever had it; a template that keeps no ticks has it from its cells, Finance’s not at all')
check(await peek(`SELECT (SELECT count(*)::int FROM public.permission_template_tabs WHERE template_id = $1 AND tab_id = 'mkt.tracking') AS tracking, (SELECT count(*)::int FROM public.permission_template_tabs WHERE template_id = $1) AS ticks`, [STAFF_T]),
  [{ tracking: 0, ticks: OF_STAFF.length + 4 }], 'the staff keep every tick they had and get no manager’s tool')
const versions = () => peek('SELECT key, version FROM public.permission_templates ORDER BY key')
const VERSIONS = [{ key: 'finance_am', version: 3 }, { key: 'full', version: 7 }, { key: 'mkt_manager', version: 3 }, { key: 'mkt_staff', version: 4 }, { key: 'ultimate', version: 12 }]
check(await versions(), VERSIONS, 'an editor left open on one of the three is told to look again')

/** What each of its readers answers whoever is signed in: true, or the refusal. */
const opens = async () => {
  const may = async text => { try { await q(text, text.includes('$1') ? [from] : []); return true } catch (e) { check(e.code, '42501', `${text}: a refusal, never a fault (${e.message})`); return false } }
  return { outlets: await may('SELECT public.mkt_perf_outlets($1)'), accounts: await may('SELECT public.mkt_perf_outlets()'), goods: await may('SELECT public.mkt_perf_goods($1)'), orders: await may('SELECT public.report_erp_read($1)'),
    prices: await may('SELECT public.report_products_read()'), report: (await one(`SELECT jsonb_array_length(public.report_scope() -> 'branches')`)) > 0 }
}
const none = { outlets: false, accounts: false, goods: false, orders: false, prices: false, report: false }
await as(U.mei, STAFF)
check(await opens(), { outlets: true, accounts: true, goods: true, orders: true, prices: true, report: true }, 'the staff read what the four pages show, and the report')
check(await report(), staffBefore, '…the report to the letter as before')
await as(U.josiah, MANAGER)
check(await opens(), { outlets: true, accounts: true, goods: true, orders: true, prices: true, report: true }, 'a manager the same')
check([...await report(), await one('SELECT public.mkt_perf_goods($1)', [from])], before, 'and all he read before, to the letter — the old app’s own calls while it still runs')
check(before[0].orders.map(o => [o.id, o.by, o.lines.map(l => [l.c, l.m ?? null])]), [['2990-SO-1', null, [['BOAAT-2A', 'BOAAT'], [' boaat-l', null]]]], 'a line’s product is still its own code’s, letter by letter')
await as(U.boss, MANAGER)
check(await opens(), { outlets: true, accounts: true, goods: true, orders: true, prices: true, report: true }, 'an account with no template (the shared Principal login): nothing is closed')
await as(U.boss, ['treasury.view'])
check(await opens(), none, '…and nothing opens by that alone: without Marketing · View (the shared Finance login) it reads none of them')
await as(U.lee, ['treasury.view'])
check(await opens(), none, 'nobody outside Marketing')
await as(U.lee, STAFF)
check(await opens(), none, 'nor whoever’s title keeps its ticks and has none of these')
await as(null, [], 'anon')
// (The report's own grants are its migration's; here its body alone answers.)
for (const [f, why] of [['mkt_perf_outlets', /permission denied/], ['mkt_perf_goods', /permission denied/], ['report_erp_read', /Not allowed/]]) await refuses(`SELECT public.${f}($1)`, [from], why, `a stranger: ${f}`)
await as(U.mei, STAFF)
await refuses('SELECT public.mkt_perf_pages()', [], /permission denied/, 'which pages are open is asked by the readers alone')

// ── A box taken off ─────────────────────────────────────────────────────────
const boxes = async (user, off, on = []) => {
  await asSystem()
  await q('DELETE FROM public.user_permission_tabs')
  for (const [list, granted] of [[off, false], [on, true]]) for (const p of list) await q('INSERT INTO public.user_permission_tabs VALUES ($1, $2, $3, $4)', [user, `mkt.perf_${p}`, 'view', granted])
}
const withOff = async (...off) => { await boxes(U.mei, off); await as(U.mei, STAFF); return opens() }
check(await withOff('overview'), { outlets: true, accounts: true, goods: true, orders: true, prices: true, report: false }, 'Overview off: Ads still counts the outlets it draws')
check(await withOff('ads'), { outlets: true, accounts: true, goods: true, orders: true, prices: true, report: false }, 'Ads off: Overview counts them')
check(await withOff('overview', 'ads'), { outlets: false, accounts: true, goods: true, orders: true, prices: true, report: false }, 'both off: nobody’s ad spend, visits or salespeople')
check(await withOff('products'), { outlets: true, accounts: true, goods: false, orders: true, prices: false, report: false }, 'Products off: not what sold')
check(await withOff('overview', 'ads', 'products'), none, 'the posts alone: nothing of the money')
check(await withOff(...PAGES), none, 'all off: nothing')
await boxes(U.mei, PAGES)
await as(U.ali, STAFF)
check((await opens()).outlets, true, 'taken off one person, it is another’s still')

// What each page's box hands over of the same rows.
const outlets = async () => (await one('SELECT public.mkt_perf_outlets($1)', [from]))
const keys = rows => [...new Set(rows.flatMap(r => Object.keys(r)))].sort()
await withOff('products')
check(keys((await outlets()).visits), ['contactId', 'outletId', 'purchaseOn', 'sales', 'salesPerson', 'source', 'status', 'visitOn'], 'Products off: a visit without what was bought')
check((await one('SELECT public.report_erp_read($1)', [from])).orders.map(o => [o.id, Number(o.total), o.lines]), [['2990-SO-1', 3250, []]], '…and an order without what was in it')
await withOff('overview')
check(keys((await outlets()).visits), ['contactId', 'outletId', 'purchaseOn', 'sales', 'source', 'status', 'visitOn'], 'Overview off: nobody’s name who served')
const soldBy = async () => (await one('SELECT public.mkt_perf_goods($1)', [from])).sold.map(s => [s.day, Number(s.rm), s.by])
const nameless = await soldBy()
await withOff()
const named = await soldBy()
check([nameless.length > 0, nameless, named.every(s => s[2] === 'ANA')], [true, named.map(([d, rm]) => [d, rm, null]), true], '…nor beside what sold, Products alone: every sale, without who served')

// Off a title: for whoever has it, but for the one it was given to.
await boxes(U.ali, [], ['ads'])
await q(`DELETE FROM public.permission_template_tabs WHERE template_id = $1 AND tab_id IN ('mkt.perf_overview', 'mkt.perf_ads')`, [STAFF_T])
await as(U.mei, STAFF)
check((await opens()).outlets, false, 'taken off the staff’s title')
await as(U.ali, STAFF)
check((await opens()).outlets, true, 'given to one of them')
// The report holds all three pages of money: one of them off, it is closed too — to a manager as to anybody.
await asSystem()
await q(`INSERT INTO public.permission_template_tabs VALUES ($1, 'mkt.perf_overview', 'view'), ($1, 'mkt.perf_ads', 'view')`, [STAFF_T])
for (const [user, acts, who] of [[U.mei, STAFF, 'the staff'], [U.josiah, MANAGER, 'a manager']]) {
  for (const page of ['overview', 'ads', 'products']) {
    await boxes(user, [page])
    await as(user, acts)
    check(await one('SELECT public.report_scope()'), { all: false, marketing: false, branches: [] }, `${who}, ${page} off: not through the report either`)
  }
  await boxes(user, ['social'])
  await as(user, acts)
  check(await one('SELECT public.report_scope()'), before[2], `${who}, the posts off: the report has none of them`)
}
await boxes(U.josiah, [])

// ── Whoever the report was open to beside Marketing ─────────────────────────
await as(U.lee, ['crm.view'])
const all = await one('SELECT public.report_erp_read($1)', [from])
check([await one(`SELECT public.report_scope() ->> 'all'`), all.orders[0].by, all.orders[0].lines.length], ['true', 'SCARLETT', 2], 'the CRM’s View at All: every order with its salesperson, as before')
await as(U.lee, ['leads.view'])
check([await one('SELECT public.report_scope()'), (await one('SELECT public.report_erp_read($1)', [from])).orders.map(o => [o.id, o.by, o.lines.length]), (await one('SELECT public.report_products_read()')).skus.length],
  [{ all: false, marketing: false, branches: ['PJ'] }, [['2990-SO-1', null, 2]], 1], 'an outlet’s manager: that showroom’s orders with what was in them, as before')

// …and in Marketing too, Products off and Ads open: every order for its sum, and what was in it for that showroom's alone.
await asSystem()
await q(`INSERT INTO public.report_erp_orders VALUES ('2990-SO-3', 2, now(), $1, 'CONFIRMED', 'SCARLETT', 'Carress Hill Park', 'Selangor', 800, 0, '[{"c":"BOAAT-L","a":800,"q":1,"g":"sofa"}]')`, [ago(3)])
const linesOf = async () => (await one('SELECT public.report_erp_read($1)', [from])).orders.map(o => [o.id, Number(o.total), o.lines.length])
await boxes(U.mei, ['products'])
await as(U.mei, [...STAFF, 'leads.view'])
check(await linesOf(), [['2990-SO-1', 3250, 2], ['2990-SO-3', 800, 0]], 'an outlet’s manager in Marketing without Products: what was in their showroom’s orders, not in the others’')
await asSystem()
await db.exec(`CREATE OR REPLACE FUNCTION public.crm_my_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'hod'::text $$; CREATE OR REPLACE FUNCTION public.crm_my_brands() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT '{dc}'::text[] $$`)
await as(U.mei, STAFF)
check([(await one('SELECT public.report_scope()')).branches, await linesOf()], [['DC'], [['2990-SO-1', 3250, 0], ['2990-SO-3', 800, 0]]], 'a brand’s leader in Marketing without Products: a brand is no showroom, nothing of what was in any')
await asSystem()
await boxes(U.mei, [])
await as(U.mei, STAFF)
check(await linesOf(), [['2990-SO-1', 3250, 2], ['2990-SO-3', 800, 1]], '…with Products, all of them')
await asSystem()
await db.exec(`CREATE OR REPLACE FUNCTION public.crm_my_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$; CREATE OR REPLACE FUNCTION public.crm_my_brands() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT '{}'::text[] $$; DELETE FROM public.report_erp_orders WHERE doc_no = '2990-SO-3'`)

// ── What the outlets' reader hands over ─────────────────────────────────────
await as(U.mei, STAFF)
const got = await outlets()
check(/rahsia|60123456789|60198765432|docs\.google|SCARLETT/i.test(JSON.stringify(got)), false, 'never a customer: no name, number, remark or order; no sheet’s link, no ad’s id of theirs')
check(got.branches.map(b => [b.id, b.erpBranch, b.crmBrand, b.adAccounts]), [['IR', 'HQ', 'conts', ['14']], ['DC', 'HQ', 'dc', ['13']], ['CKJ', 'Hill Park', null, ['11']], ['PJ', 'Riverside', null, ['12']], ['LV', '', null, []]], 'the branches, in their order')
check(got.accounts.map(a => a.id), ['12', '11', '13', '14'], 'their ad accounts by name, nobody else’s')
check([...got.spend].sort((x, y) => x.a.localeCompare(y.a)), [{ a: '11', amt: 120, day: ago(5) }, { a: '12', amt: 0, day: ago(5) }].map(s => ({ ...s, at: Date.parse('2026-12-27T01:12:33Z') / 1000 })),
  'what was spent in these days as Lead View copied it, and when it did; a day of nothing is known to be one; nobody else’s account')
const kept = rows => rows.map(r => [r.status ?? r.channel, r.createdAt.slice(0, 10)]).sort()
check(kept(got.crm), [['follow_up', ago(3)], ['follow_up', ago(60)], ['won', ago(60)]].sort(), 'whoever asked, came or bought in these days, however long ago they first wrote')
check([got.crm.find(c => c.status === 'won').wonAt.slice(0, 10), got.crm.find(c => c.apAt)?.apAt.slice(0, 10), got.crm.map(c => c.ad).sort()], [ago(4), ago(7), ['', '', '1']], '…the day of it, and that an ad brought them, never which')
const lv = got.lv.map(c => [c.id?.slice(-3) ?? '', c.createdAt.slice(0, 10), c.outletId === HILL ? 'hill' : c.outletId === RIVER ? 'river' : c.outletId]).sort()
check(lv, [['', ago(5), 'hill'], ['', ago(5), 'river'], ['702', ago(90), 'hill'], ['703', ago(90), 'hill']].sort(), 'the showrooms’ chats of these days, and those of long ago that came or whose visit is of them; no test, no other place’s')
const seen = got.visits.map(v => [v.visitOn, v.purchaseOn ?? null, v.contactId?.slice(-3) ?? null])
check(seen, [[ago(80), null, '702'], [ago(60), ago(3), null], [ago(5), ago(2), null], [ago(4), null, '702'], [ago(1), null, '708']], 'the visits of these days, and a chat’s other visits with it — by the day, none from before the report’s 400')
check(keys(got.visits), ['brand', 'contactId', 'outletId', 'products', 'purchaseOn', 'sales', 'salesPerson', 'source', 'status', 'visitOn'], 'what a visit says, all four pages open')
check(Object.keys(await one('SELECT public.mkt_perf_outlets()')).sort(), ['accounts', 'branches'], 'without a day, whose ad accounts they are and nothing else')
await refuses('SELECT public.mkt_perf_outlets($1)', [ago(401)], /400 days/, 'no further back than the report')
check((await one('SELECT public.mkt_perf_outlets($1)', [ago(400)])).visits.length, 6, 'and as far back as that')

// ── Run again ───────────────────────────────────────────────────────────────
await asSystem()
const bodies = () => peek(`SELECT proname, md5(prosrc) AS md5 FROM pg_proc WHERE proname IN ('report_scope', 'report_erp_read', 'report_products_read', 'mkt_perf_goods', 'mkt_perf_outlets', 'mkt_perf_pages') ORDER BY 1`)
const was = await bodies()
await db.exec(await sql(NAME))
check([await versions(), await bodies(), await peek1(`SELECT count(*)::int FROM public.permission_page_tabs WHERE page LIKE '/marketing/performance%'`)], [VERSIONS, was, 4], 'it changes nothing')

m.done('Marketing · Performance for everybody')
