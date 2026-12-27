// Local PostgreSQL regression for 20261227120000 (2026-12-27 — Marketing View v2, Performance): what a showroom sold, for the
// Products page — the managers' alone, and never whose order it was; the new pages' tabs, by name. No live I/O.
import { id, MANAGER, marketingDb, STAFF, U } from './marketing-db.mjs'

// As it was: its pages' boxes and its reader's gate are 20261227203000's now (validate-marketing-performance-for-all.mjs).
const m = await marketingDb({ until: '20261227120000' })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m

await asSystem()
// The report's branches, Lead View's visit log and the POS's stories, as their own migrations make them.
await db.exec(`
  CREATE TABLE public.report_branches (id text PRIMARY KEY, name text NOT NULL, type text NOT NULL, outlet_ids uuid[] NOT NULL DEFAULT '{}', erp_branch text NOT NULL DEFAULT '');
  CREATE TABLE public.lead_visits (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), outlet_id uuid NOT NULL, visit_on date NOT NULL, name text NOT NULL DEFAULT '', phone text NOT NULL DEFAULT '',
    sales_person text NOT NULL DEFAULT '', brand text NOT NULL DEFAULT '', source text NOT NULL DEFAULT 'facebook', products text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'follow_up',
    purchase_on date, order_no text NOT NULL DEFAULT '', sales numeric(12, 2), deleted_at timestamptz);
  CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT '', content jsonb NOT NULL DEFAULT '{}'::jsonb, media_base text);
  ALTER TABLE public.lead_visits ENABLE ROW LEVEL SECURITY; ALTER TABLE public.report_branches ENABLE ROW LEVEL SECURITY; ALTER TABLE public.pos_product_stories ENABLE ROW LEVEL SECURITY;
`)
const [HILL, RIVER, TEAM] = [id(501), id(502), id(503)]
await q(`INSERT INTO public.report_branches (id, name, type, outlet_ids, erp_branch) VALUES ('CKJ', 'Carress Hill Park', 'Showroom', ARRAY[$1]::uuid[], 'Hill Park'),
  ('PJ', '2990s Riverside', 'Showroom', ARRAY[$2]::uuid[], 'Riverside'), ('IR', 'Revenue Team', 'Revenue Team', ARRAY[$3]::uuid[], 'HQ')`, [HILL, RIVER, TEAM])
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const ago = n => peek1(`SELECT ($1::date - $2::int)::text`, [today, n])
const [d2, d5, d40] = [await ago(2), await ago(5), await ago(40)]
const visit = (outlet, on, over = {}) => q(`INSERT INTO public.lead_visits (outlet_id, visit_on, name, phone, sales_person, brand, source, products, status, purchase_on, order_no, sales, deleted_at)
  VALUES ($1, $2::date, 'Puan Rahsia', '60123456789', $3, 'Carress', 'xhs', '[Mattress] A1201F', $4, $5::date, 'SO-RAHSIA', $6, $7)`,
[outlet, on, over.by ?? 'ANA', over.status ?? 'close_sales', over.bought ?? null, over.rm ?? 1500, over.gone ? 'now' : null])
await visit(HILL, d5, { bought: d2 })
await visit(HILL, d5, { rm: 900.5 })
await visit(HILL, d40, { bought: d5, rm: 700 })          // came before the days asked for, bought in them
await visit(HILL, d5, { status: 'follow_up' })           // bought nothing
await visit(HILL, d5, { gone: true })                    // taken off the log
await visit(TEAM, d5)                                    // no showroom's
await visit(RIVER, d40)                                  // before the days asked for
await q(`INSERT INTO public.pos_product_stories (story_id, model_name, category, content, media_base) VALUES ('s1', 'Kittu', 'SOFA', '{"hero":{"key":"product-stories/a.jpg","kind":"image"}}', 'https://pos.example/m')`)

await as(U.josiah, MANAGER)
const from = await ago(10)
await as(U.josiah, MANAGER)
const got = await one('SELECT public.mkt_perf_goods($1::date)', [from])
check(got.rooms, [{ id: 'CKJ', name: 'Carress Hill Park', place: 'Hill Park' }, { id: 'PJ', name: '2990s Riverside', place: 'Riverside' }], 'the showrooms, a team none of them')
check(got.sold.map(r => [r.room, r.day, Number(r.rm)]).sort(), [['CKJ', d2, 1500], ['CKJ', d5, 700], ['CKJ', d5, 900.5]].sort(), 'what was bought in the days asked for, on the day it was bought')
check(Object.keys(got.sold[0]).sort(), ['brand', 'by', 'day', 'products', 'rm', 'room', 'source'], 'what, when, for how much, by whom and from where')
check(/Rahsia|RAHSIA|60123456789/.test(JSON.stringify(got)), false, 'never a customer: no name, no number, no order')
check(got.stories.map(s => [s.name, s.cat, s.media]), [['Kittu', 'SOFA', 'https://pos.example/m']], 'the stories, for a photo')

await as(U.mei, STAFF)
await refuses('SELECT public.mkt_perf_goods($1::date)', [from], /managers/, 'the staff see no sales')
await as(null, [], 'anon')
await refuses('SELECT public.mkt_perf_goods($1::date)', [from], /permission denied/, 'a stranger has no way in')
await as(U.josiah, MANAGER)
await refuses('SELECT public.mkt_perf_goods($1::date - 401)', [today], /400 days/, 'no further back than the report reads')
await refuses('SELECT public.mkt_perf_goods(NULL)', [], /400 days/, 'and always from a day')

const tabs = () => peek(`SELECT page, tab_id FROM public.permission_page_tabs WHERE page LIKE '/marketing/performance%' ORDER BY 1, 2`)
const TABS = [['', 'mkt.projects'], ['', 'mkt.tracking'], ['/ads', 'mkt.tracking'], ['/products', 'mkt.tracking'], ['/social', 'mkt.projects']].map(([p, t]) => ({ page: `/marketing/performance${p}`, tab_id: t }))
check(await tabs(), TABS, 'the pages and their tabs')
await asSystem()
await m.run('20261227120000_marketing_performance.sql')
check(await tabs(), TABS, 'run again, it changes nothing')

m.done('Marketing · Performance')
