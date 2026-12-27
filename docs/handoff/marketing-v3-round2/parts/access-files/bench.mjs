// How heavy report_read is, in PGlite: production's own function bodies (prod/*.sql, read with prod-fn.mjs), its indexes and its row counts of
// 27 Dec 2026, over rows that are made up. node bench.mjs [parts|whole|new] — nothing live.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(pathToFileURL('C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-access/tests/member-sql/node_modules/@electric-sql/pglite/dist/index.js').href)
const HERE = 'C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/a/r2-access'
const prod = f => readFileSync(`${HERE}/prod/${f}.sql`, 'utf8')
process.on('uncaughtException', e => { console.log('ERR', String(e.message).slice(0, 300)); process.exit(1) })
const db = new PGlite()
const q = async (t, p = []) => (await db.query(t, p)).rows
const one = async (t, p = []) => Object.values((await q(t, p))[0])[0]
const mb = n => (n / 1048576).toFixed(1) + ' MB'

await db.exec(`
CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '00000000-0000-4000-8000-000000000001'::uuid $$;
CREATE TABLE titles(id uuid PRIMARY KEY, name text);
CREATE TABLE hr_staff_costs(id uuid PRIMARY KEY, employee_name text, user_id uuid, title_id uuid, status text);
CREATE TABLE report_branches(id text PRIMARY KEY, name text, kind text DEFAULT '', type text, color text DEFAULT '#000000', portal text, crm_brand text, outlet_ids uuid[] DEFAULT '{}', hands_to text[] DEFAULT '{}',
  ad_accounts text[] DEFAULT '{}', brands text[] DEFAULT '{}', erp_branch text DEFAULT '', sheet_url text DEFAULT '', sheet_synced_at timestamptz, sheet_rows int, sheet_tried_at timestamptz, sheet_sync_error text DEFAULT '', is_new boolean DEFAULT false, added_on date, sort_order int DEFAULT 0);
CREATE TABLE lead_outlets(id uuid PRIMARY KEY, name text, deleted_at timestamptz);
CREATE TABLE lead_brands(id uuid PRIMARY KEY, name text);
CREATE TABLE lead_ad_accounts(account_id text PRIMARY KEY, name text);
CREATE TABLE lead_ad_spend(account_id text, day date, funnel numeric, branding numeric, PRIMARY KEY (account_id, day));
CREATE TABLE lead_ad_outlets(ad_id text PRIMARY KEY, outlet_id uuid);
CREATE TABLE erp_staff(branch text, name text, active boolean, snapshot_at timestamptz);
CREATE TABLE crm_contacts(id uuid PRIMARY KEY, channel text, account_id text, name text, phone text, ad_source_id text, status text, assigned_to uuid, created_at timestamptz, won_amount numeric, lead_form jsonb, pad text);
CREATE TABLE crm_messages(id uuid PRIMARY KEY, contact_id uuid, direction text, body text, auto boolean, sent_by uuid, sent_at timestamptz, pad text);
CREATE INDEX ON crm_messages (contact_id, sent_at);
CREATE TABLE crm_events(id bigint PRIMARY KEY, kind text, contact_id uuid, at timestamptz, pad text);
CREATE INDEX ON crm_events (contact_id, at DESC);
CREATE TABLE crm_appointments(id uuid PRIMARY KEY, contact_id uuid, start_at timestamptz, state text);
CREATE INDEX ON crm_appointments (contact_id);
CREATE TABLE lead_contacts(id uuid PRIMARY KEY, brand_id uuid, channel text, is_test boolean, name text, source_ad text, phone text, phone_state text, appt text, shown text, created_at timestamptz, ad_id text, appt_at timestamptz,
  came_at timestamptz, closed_at timestamptz, sale_value numeric, lost_at timestamptz, assigned_name text, outlet_id uuid, outlet_by text, pad text);
CREATE INDEX ON lead_contacts (created_at);
CREATE TABLE lead_messages(id bigint PRIMARY KEY, contact_id uuid, direction text, sender text, by_name text, body text, created_at timestamptz, pad text);
CREATE INDEX ON lead_messages (contact_id, id);
CREATE TABLE lead_visits(id uuid PRIMARY KEY, outlet_id uuid, visit_on date, name text, phone text, sales_person text, brand text, source text, products text, remarks text, price_offered numeric, status text, purchase_on date, order_no text, items text,
  sales numeric, repeat_purchase boolean, purchase_reason text, purchase_remarks text, contact_id uuid, created_by_name text, updated_by_name text, created_at timestamptz, updated_at timestamptz, deleted_at timestamptz);
CREATE INDEX ON lead_visits (outlet_id, visit_on) WHERE deleted_at IS NULL;
CREATE INDEX ON lead_visits (outlet_id, purchase_on) WHERE deleted_at IS NULL AND status = 'close_sales';
CREATE FUNCTION report_scope() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('all', true, 'marketing', false, 'branches', (SELECT jsonb_agg(id) FROM report_branches)) $$;
CREATE TABLE erp_product_models(erp_id uuid PRIMARY KEY, name text);
CREATE TABLE erp_products(erp_id text PRIMARY KEY, erp_company_id bigint, item_code text, category text, base_model text, module_code text, size_label text, size_display text, model_erp_id uuid, synced_at timestamptz, removed_at timestamptz, raw text);
CREATE INDEX erp_products_company_code_idx ON erp_products (erp_company_id, upper(btrim(item_code)));
CREATE INDEX erp_products_lookup_idx ON erp_products (upper(btrim(item_code)));
CREATE TABLE erp_sync_events(doc_no text, status text, message text);
CREATE TABLE report_erp_orders(doc_no text PRIMARY KEY, company_id bigint, snapshot_at timestamptz, order_date date, status text, salesperson text, venue text, state text, total numeric, fabric_addon numeric, lines jsonb);
CREATE INDEX ON report_erp_orders (company_id, order_date);
`)
await db.exec(prod('crm_brand_of')); await db.exec(prod('lead_visit_json'))
await db.exec(prod('report_read_date_')); await db.exec(prod('report_erp_read_date_'))
await db.exec(`
CREATE FUNCTION u(n bigint, k int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-' || lpad(k::text, 4, '0') || '-' || lpad(n::text, 12, '0'))::uuid $$;
INSERT INTO titles VALUES (u(1, 1), 'X'); INSERT INTO hr_staff_costs SELECT u(n, 2), 'STAFF NUMBER ' || n, CASE WHEN n = 1 THEN u(1, 8000) END, u(1, 1), 'active' FROM generate_series(1, 90) n;
INSERT INTO lead_outlets SELECT u(n, 3), 'Outlet ' || n FROM generate_series(1, 9) n; INSERT INTO lead_brands SELECT u(n, 4), 'Brand ' || n FROM generate_series(1, 6) n;
INSERT INTO lead_ad_accounts SELECT '90000000000000' || n, 'Account ' || n FROM generate_series(1, 11) n;
INSERT INTO lead_ad_spend SELECT '90000000000000' || a, current_date - d, 100, 20 FROM generate_series(1, 5) a, generate_series(0, 77) d;
INSERT INTO lead_ad_outlets SELECT 'ad' || n, u(1 + n % 5, 3) FROM generate_series(1, 51) n;
INSERT INTO report_branches(id, name, type, portal, crm_brand, outlet_ids, hands_to, ad_accounts, sheet_url, erp_branch, sort_order) VALUES
 ('IR', 'Team A', 'Revenue Team', 'IR CRM', 'conts', '{}', '{}', '{900000000000001}', '', '', 1), ('DC', 'Team B', 'Revenue Team', 'DC CRM', 'dc', '{}', '{}', '{900000000000002}', '', '', 2),
 ('CKJ', 'Room A', 'Showroom', 'Google Sheet', NULL, ARRAY[u(1, 3), u(2, 3)], '{}', '{900000000000003}', 'https://docs.google.com/spreadsheets/d/x', 'Room A', 3),
 ('PJ', '2990s PJ', 'Showroom', 'Google Sheet', NULL, ARRAY[u(3, 3)], '{}', '{900000000000004}', 'https://docs.google.com/spreadsheets/d/y', 'Room B', 4), ('LV', 'Lead View', 'Lead generation', 'Lead View', NULL, '{}', '{CKJ,PJ}', '{}', '', '', 5);
-- 720 customers of the CRM since 15 Oct, 7,492 messages, 1,785 events.
INSERT INTO crm_contacts SELECT u(n, 5), CASE n % 3 WHEN 0 THEN 'messenger' ELSE 'whatsapp' END, CASE n % 2 WHEN 0 THEN '1438056256053876' ELSE '1422533724269131' END, 'Customer Name ' || n, '6012' || lpad(n::text, 8, '0'), CASE WHEN n % 4 = 0 THEN 'ad' || n END,
  CASE WHEN n % 40 = 0 THEN 'won' WHEN n % 5 = 0 THEN 'lost' ELSE 'follow_up' END, u(1 + n % 90, 2), now() - (n % 73 || ' days')::interval - (n % 1440 || ' minutes')::interval, CASE WHEN n % 40 = 0 THEN 9000 END, NULL, repeat('x', 480) FROM generate_series(1, 720) n;
INSERT INTO crm_messages SELECT u(n, 6), u(1 + n % 720, 5), CASE WHEN n / 720 % 2 = 0 THEN 'in' ELSE 'out' END, repeat('m', 90), n % 11 = 0, u(1 + n % 90, 2), (SELECT created_at FROM crm_contacts c WHERE c.id = u(1 + n % 720, 5)) + (n / 720 * 37 || ' minutes')::interval, repeat('x', 110) FROM generate_series(1, 7492) n;
INSERT INTO crm_events SELECT n, CASE WHEN n % 40 = 0 THEN 'won' ELSE 'status' END, u(1 + n % 720, 5), now() - (n % 60 || ' days')::interval, repeat('x', 100) FROM generate_series(1, 1785) n;
INSERT INTO crm_appointments SELECT u(n, 7), u(n * 40, 5), now() - (n || ' days')::interval, 'attended' FROM generate_series(1, 3) n;
-- 6,738 chats since June last year, half of them in the last two months; 73,862 messages.
INSERT INTO lead_contacts SELECT u(n, 8), u(1 + n % 6, 4), CASE n % 10 WHEN 0 THEN 'whatsapp' WHEN 1 THEN 'instagram' ELSE 'messenger' END, false, 'Customer Name ' || n, NULL, CASE WHEN n % 3 = 0 THEN '6013' || lpad(n::text, 8, '0') END, CASE WHEN n % 3 = 0 THEN 'confirmed' END, NULL, NULL,
  now() - ((CASE WHEN n % 2 = 0 THEN n % 61 ELSE 61 + n % 330 END) || ' days')::interval - (n % 1440 || ' minutes')::interval, CASE WHEN n % 3 > 0 THEN 'ad' || (1 + n % 51) END, NULL, NULL, NULL, NULL, NULL, CASE WHEN n % 2 = 0 THEN 'CS Person ' || n % 7 END,
  CASE WHEN n % 5 = 0 THEN u(1 + n % 5, 3) END, CASE WHEN n % 5 = 0 THEN 'cs' END, repeat('x', 200) FROM generate_series(1, 6738) n;
INSERT INTO lead_messages SELECT n, u(1 + n % 6738, 8), CASE WHEN n / 6738 % 2 = 0 THEN 'in' ELSE 'out' END, CASE WHEN n / 6738 % 2 = 0 THEN 'customer' WHEN n % 7 = 0 THEN 'flow' WHEN n % 3 = 0 THEN 'cs' ELSE 'page' END, CASE WHEN n % 3 = 0 THEN 'CS Person ' || n % 7 END, repeat('m', 80),
  (SELECT created_at FROM lead_contacts c WHERE c.id = u(1 + n % 6738, 8)) + (n / 6738 * 23 || ' minutes')::interval, repeat('x', 180) FROM generate_series(1, 73862) n;
INSERT INTO lead_visits SELECT u(n, 9), u(1 + n % 3, 3), current_date - (CASE WHEN n % 13 < 2 THEN n % 61 ELSE 61 + n % 330 END), 'Customer Name ' || n, '6014' || lpad(n::text, 8, '0'), 'SELLER ' || n % 9, 'Brand ' || n % 4, 'facebook', '[Mattress] M' || n % 40, 'Looked at the bed for a while', 3500,
  CASE WHEN n % 3 = 0 THEN 'close_sales' ELSE 'follow_up' END, CASE WHEN n % 3 = 0 THEN current_date - (CASE WHEN n % 13 < 2 THEN n % 61 ELSE 61 + n % 330 END) END, 'SO-' || n, '', CASE WHEN n % 3 = 0 THEN 3200 END, false, '', '', CASE WHEN n % 31 = 0 THEN u(n, 8) END, 'Sheet', 'Sheet', now(), now() FROM generate_series(1, 3755) n;
INSERT INTO erp_products SELECT 'p' || n, CASE WHEN n <= 726 THEN 2 ELSE 1 END, 'CODE-' || n, 'SOFA', 'MODEL ' || n % 90, '2A(LHF)', NULL, NULL, NULL, now(), NULL, repeat(md5(n::text), 100) FROM generate_series(1, 3276) n;
INSERT INTO report_erp_orders SELECT '2990-SO-' || n, 2, now(), current_date - n % 85, 'CONFIRMED', 'SELLER ' || n % 9, '2990s PJ', 'Selangor', 3000, 100,
  (SELECT jsonb_agg(jsonb_build_object('c', 'CODE-' || (1 + (n * 7 + k * 2) % 726), 'a', 1000, 'q', 1, 'g', 'sofa', 'n', 'SOFA THING', 'f', 'HG-01', 'fl', 'HG-01 Pearl', 'sh', '28')) FROM generate_series(1, 4) k) FROM generate_series(1, 537) n;
`)
await db.exec("VACUUM ANALYZE")
const heap = () => db.Module.HEAPU8.length
const time = async (what, text, params = []) => {
  const h = heap(); const t = performance.now()
  const got = await q(text, params)
  const ms = performance.now() - t
  const size = Object.values(got[0])[0]
  console.log(what.padEnd(46), `${ms.toFixed(0)} ms`.padStart(9), typeof size === 'number' || typeof size === 'string' ? mb(Number(size)).padStart(9) : '', heap() > h ? `heap +${mb(heap() - h)}` : '')
  return ms
}
const mode = process.argv[2] ?? 'whole'
const far = await one('SELECT (current_date - 400)::text'), near = await one(`SELECT (date_trunc('month', current_date) - interval '1 month')::date::text`), today = await one('SELECT current_date::text')
console.log('from', far, '·', near, '·', today, '· heap', mb(heap()))
if (mode === 'whole') {
  for (const [w, d] of [['report_read, 400 days (first)', far], ['report_read, 400 days (again)', far], ['report_read, 400 days (again)', far], ['report_read, from last month', near], ['report_read, today alone', today]]) await time(w, `SELECT length(report_read($1)::text)::int`, [d])
  for (const [w, d] of [['report_erp_read, 400 days', far], ['report_erp_read, from last month', near]]) await time(w, `SELECT length(report_erp_read($1)::text)::int`, [d])
  console.log((await q(`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) SELECT report_read($1)`, [far])).map(r => Object.values(r)[0]).join('\n'))
}
if (mode === 'new') {
  const mig = readFileSync('C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-access/supabase/migrations/20261227203000_marketing_performance_for_all.sql', 'utf8').replace(/\r\n/g, '\n')
  await db.exec(`CREATE FUNCTION public.mkt_perf_pages() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT string_to_array(coalesce(nullif(current_setting('test.pages', true), ''), 'overview,ads,products,social'), ',') $$`)
  const cut = (a, b) => mig.slice(mig.indexOf(a), mig.indexOf(b, mig.indexOf(a)) + b.length)
  await db.exec(cut('CREATE OR REPLACE FUNCTION public.mkt_perf_outlets', '$fn$;'))
  for (const [w, d] of [['report_erp_read as it is, 400 days', far], ['report_erp_read as it is, from last month', near]]) await time(w, `SELECT length(report_erp_read($1)::text)::int`, [d])
  await db.exec(cut('CREATE OR REPLACE FUNCTION pg_temp.swap_check', '$fn$;'))
  for (const m of mig.matchAll(/SELECT pg_temp\.swap_check\('public\.report_erp_read\(date\)',[\s\S]*?\$q\$\);/g)) await db.exec(m[0])
  for (const [w, d] of [['report_erp_read swapped, 400 days', far], ['report_erp_read swapped, from last month', near]]) await time(w, `SELECT length(report_erp_read($1)::text)::int`, [d])
  await time('mkt_perf_outlets, no day', `SELECT length(mkt_perf_outlets()::text)::int`)
  for (const [w, d] of [['mkt_perf_outlets, 400 days (first)', far], ['mkt_perf_outlets, 400 days (again)', far], ['mkt_perf_outlets, from last month', near], ['mkt_perf_outlets, from last month (again)', near], ['mkt_perf_outlets, today alone', today]]) await time(w, `SELECT length(mkt_perf_outlets($1)::text)::int`, [d])
  console.log((await q(`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) SELECT mkt_perf_outlets($1)`, [near])).map(r => Object.values(r)[0]).join('\n'))
}
if (mode === 'open') {
  // What one opening of each page asks for, by the migration's own bodies: time, size, rows, memory.
  const mig = readFileSync('C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-access/supabase/migrations/20261227203000_marketing_performance_for_all.sql', 'utf8').replace(/\r\n/g, '\n')
  await db.exec("CREATE FUNCTION public.mkt_perf_pages() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT string_to_array(coalesce(nullif(current_setting('test.pages', true), ''), 'overview,ads,products,social'), ',') $$")
  await db.exec("CREATE TABLE pos_product_stories(model_name text, category text, content jsonb, media_base text)")
  const cut = (a, b) => mig.slice(mig.indexOf(a), mig.indexOf(b, mig.indexOf(a)) + b.length)
  await db.exec(cut('CREATE OR REPLACE FUNCTION public.mkt_perf_outlets', '$fn$;'))
  await db.exec(cut('CREATE OR REPLACE FUNCTION pg_temp.swap_check', '$fn$;'))
  await db.exec(prod('mkt_perf_goods_date_'))
  for (const m of mig.matchAll(/SELECT pg_temp\.swap_check\('public\.(report_erp_read|mkt_perf_goods)\(date\)',[\s\S]*?\$q\$\);/g)) await db.exec(m[0])
  const year = await one("SELECT (date_trunc('month', current_date) - interval '12 months')::date::text")
  for (const n of [1, 2]) {
    await time('Overview, Ads: mkt_perf_outlets, from last month', 'SELECT length(mkt_perf_outlets($1)::text)::int', [near])
    await time('Overview, Ads: report_erp_read, from last month', 'SELECT length(report_erp_read($1)::text)::int', [near])
    await time('Products: report_erp_read, a year', 'SELECT length(report_erp_read($1)::text)::int', [year])
    await time('Products: mkt_perf_goods, a year', 'SELECT length(mkt_perf_goods($1)::text)::int', [year])
  }
  console.log(await q("SELECT (SELECT jsonb_object_agg(k, jsonb_array_length(v)) FROM jsonb_each(mkt_perf_outlets($1)) e(k, v)) AS outlets, jsonb_array_length(report_erp_read($1) -> 'orders') AS orders, jsonb_array_length(report_erp_read($2) -> 'orders') AS year_orders, jsonb_array_length(mkt_perf_goods($2) -> 'sold') AS sold", [near, year]))
  for (const [f, d] of [['mkt_perf_outlets', near], ['report_erp_read', near], ['report_erp_read', year], ['mkt_perf_goods', year]]) console.log(f, d, (await q('EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) SELECT ' + f + '($1)', [d])).map(r => Object.values(r)[0]).filter(x => /Buffers|Execution/.test(x)).join(' · '))
}

if (mode === 'parts') {
  // Each part of its answer on its own: the function's body cut at its keys.
  const src = prod('report_read_date_')
  const keys = ['myTitle', 'scope', 'branches', 'outlets', 'lvBrands', 'accounts', 'spend', 'crm', 'lv', 'replies', 'visits', 'pending', 'earliest']
  const at = keys.map(k => src.indexOf(`\n    '${k}', `))
  const pieces = keys.map((k, i) => {
    const s = src.slice(at[i], i + 1 < keys.length ? at[i + 1] : src.lastIndexOf('\n  );')).replace(/\n\s*--[^\n]*/g, '').trim()
    return [k, s.replace(/,\s*$/, '')]
  })
  const head = src.slice(0, src.indexOf('RETURN jsonb_build_object('))
  for (const [k, body] of pieces) {
    await db.exec(`${head.replace('public.report_read(p_from date)', `public.part_${k.toLowerCase()}(p_from date)`)} RETURN jsonb_build_object(${body}); END $function$`)
    await q(`SELECT part_${k.toLowerCase()}($1)`, [far])
    await time(k, `SELECT length(part_${k.toLowerCase()}($1)::text)::int`, [far])
  }
}
await db.close()
