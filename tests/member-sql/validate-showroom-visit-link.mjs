// Local PostgreSQL regression for 20261231090000 (2026-12-30 — the owner: a link a showroom for its salespeople, who have no
// account, to log whoever came in, bought or not). Under test: the link and a name open what they should and nothing else; a
// salesperson reads and changes only their own customers; a visit is kept once; the sheet of a showroom on the link writes no visit;
// a manager sets it up; what visitors asked for comes without anybody's name or number. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
let checks = 0
const check = (a, b, what) => { assert.deepEqual(a, b, what); checks++ }
const refuses = async (p, re, what) => { await assert.rejects(p, re, what); checks++ }
const file = async n => (await readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

// What it stands on. pgcrypto is not in PGlite: stand-ins that keep its shape (a "hash" is the salt and the SHA-256).
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  CREATE SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO service_role;
  CREATE FUNCTION extensions.digest(t text, a text) RETURNS bytea LANGUAGE sql IMMUTABLE AS $$ SELECT sha256(convert_to(t, 'UTF8')) $$;
  CREATE FUNCTION extensions.gen_random_bytes(n int) RETURNS bytea LANGUAGE sql VOLATILE AS $$ SELECT substr(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()), 1, n) $$;
  CREATE FUNCTION extensions.gen_salt(a text, n int) RETURNS text LANGUAGE sql VOLATILE AS $$ SELECT '$' || left(md5(random()::text), 8) || '$' $$;
  CREATE FUNCTION extensions.crypt(p text, s text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT left(s, 10) || encode(sha256(convert_to(left(s, 10) || p, 'UTF8')), 'hex') $$;
  CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO anon, authenticated;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE FUNCTION public.has_any_action(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT string_to_array(current_setting('test.can', true), ',') && p $$;
  CREATE FUNCTION public.mkt_perf_pages() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT string_to_array(coalesce(current_setting('test.pages', true), ''), ',') $$;
  CREATE FUNCTION public.mkt_need(p text[], w text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF auth.uid() IS NULL OR NOT coalesce(has_any_action(p), false) THEN RAISE EXCEPTION '%', w USING ERRCODE = '42501'; END IF; END $$;
  CREATE FUNCTION public.tab_write_guard(p text[], w text[]) RETURNS void LANGUAGE sql AS $$ SELECT $$;
  CREATE FUNCTION public.push_outbox_ok(p text) RETURNS boolean LANGUAGE sql AS $$ SELECT p = 'cron' $$;
  CREATE FUNCTION public.lead_need(p text[], w text) RETURNS void LANGUAGE sql AS $$ SELECT $$;
  CREATE FUNCTION public.lead_actor_name() RETURNS text LANGUAGE sql AS $$ SELECT 'CS'::text $$;
  CREATE FUNCTION public.lead_outlet_mine(p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('test.outlet', true), '')::uuid = p, true) $$;
  CREATE FUNCTION public.lead_my_outlets() RETURNS uuid[] LANGUAGE sql AS $$ SELECT NULL::uuid[] $$;
  CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_keys text[] DEFAULT '{}', p_labels text[] DEFAULT '{}', p_ignore text[] DEFAULT '{}',
    p_omit text[] DEFAULT '{}', p_reason text DEFAULT '') RETURNS text LANGUAGE sql AS $$ SELECT p_mode $$;
  CREATE TABLE public.permission_page_tabs (page text, tab_id text, PRIMARY KEY (page, tab_id));
  CREATE TABLE public.mkt_subsidiaries (id uuid PRIMARY KEY, code text);
  CREATE TABLE public.mkt_product_stories (subsidiary_id uuid, model_key text, typed boolean, name text, kind text, on_sale boolean, deleted_at timestamptz);
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint, model_code text, name text, category text, active boolean, removed_at timestamptz);
  CREATE TABLE public.erp_retail_prices (company_id integer, model_erp_id text, on_sale boolean);
  CREATE TABLE public.lead_brands (id uuid PRIMARY KEY, name text, sort_order int NOT NULL DEFAULT 0, deleted_at timestamptz);
  CREATE TABLE public.lead_outlets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text, deleted_at timestamptz, brand_id uuid, sort_order int NOT NULL DEFAULT 0, updated_by_name text NOT NULL DEFAULT '');
  CREATE TABLE public.lead_contacts (id uuid PRIMARY KEY, phone text, is_test boolean NOT NULL DEFAULT false, last_at timestamptz, outlet_id uuid);
  CREATE TABLE public.report_branches (id text PRIMARY KEY, name text NOT NULL, type text NOT NULL, portal text, outlet_ids uuid[] NOT NULL DEFAULT '{}', brands text[] NOT NULL DEFAULT '{}', erp_branch text NOT NULL DEFAULT '', ad_accounts text[] NOT NULL DEFAULT '{}', kind text NOT NULL DEFAULT '', color text, sheet_url text NOT NULL DEFAULT '', is_new boolean NOT NULL DEFAULT false, added_on date, updated_at timestamptz,
    sort_order int NOT NULL DEFAULT 0, sheet_synced_at timestamptz, sheet_tried_at timestamptz, sheet_sync_error text NOT NULL DEFAULT '', sheet_rows int);
`)
const visits = await file('20261117200000_lead_visits_overview.sql')
await db.exec(/CREATE TABLE IF NOT EXISTS public\.lead_visits \([\s\S]*?\n\);/.exec(visits)[0])
for (const f of ['lead_phone_digits', 'lead_visit_json', 'lead_visits', 'lead_save_visit', 'lead_delete_visit']) await db.exec(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${f}\\([\\s\\S]*?\\n\\$\\$;`).exec(visits)[0])
await db.exec(await file('20261211140000_report_sheet_walkins.sql'))
await q(`INSERT INTO lead_brands VALUES ($1, '2990s', 1), ($2, 'Carres', 2)`, [id(21), id(22)])
await q(`INSERT INTO lead_outlets (id, name, brand_id) VALUES ($1, 'Carress Kelana Jaya', $5), ($2, '2990s Kelana Jaya', $4), ($3, '2990s Petaling Jaya', $4), ($6, 'Carress Penang', $5)`, [id(1), id(2), id(3), id(21), id(22), id(4)])
await q(`INSERT INTO report_branches (id, name, type, portal, outlet_ids, brands, erp_branch, sort_order) VALUES
  ('CKJ', 'Carress Kelana Jaya', 'Showroom', 'Google Sheet', ARRAY[$1, $2]::uuid[], '{Carress,"2990''s Mini",The Couch Factory,Akemi Sleep Studio}', 'Kelana Jaya', 1),
  ('PJ', '2990s PJ', 'Showroom', 'Google Sheet', ARRAY[$3]::uuid[], '{2990''s}', 'Petaling Jaya', 2), ('DC', 'DC', 'Revenue Team', 'DC CRM', '{}', '{}', '', 3)`, [id(1), id(2), id(3)])
await q(`INSERT INTO lead_contacts VALUES ($1, '0123456789', false, now())`, [id(50)])
// Marketing › Product as it stands: 2990's by the ERP, on while a SKU of it is; Carres's typed.
await q("INSERT INTO mkt_subsidiaries VALUES ($1, '2990'), ($2, 'CAR')", [id(71), id(72)])
const GOODS = [["5163","SOFA"],["Annsa","SOFA"],["BANGGAU","SOFA"],["Blatt","SOFA"],["Boaat","SOFA"],["BOONTAL","SOFA"],["Booqit","SOFA"],["KABBIN","SOFA"],["Krron","SOFA"],["Lotti","SOFA"],["Lyyar","SOFA"],["Ommbuc","SOFA"],["Pantti","SOFA"],["Pllao","SOFA"],["Qubbu","SOFA"],["Siyyp","SOFA"],["Telluc","SOFA"],["Trrbu","SOFA"],["Uborr","SOFA"],["Xammar","SOFA"],["ACECOOL","MATTRESS"],["AKKA-FIRM","MATTRESS"],["AKKA-SOFT","MATTRESS"],["ARRUS-FIRM","MATTRESS"],["ARRUS-SOFT","MATTRESS"],["CARRES FORTE","MATTRESS"],["GRIDCOOL","MATTRESS"],["KETTA-FIRM","MATTRESS"],["KETTA-SOFT","MATTRESS"],["ARIA","BEDFRAME"],["BARON","BEDFRAME"],["CODY","BEDFRAME"],["FENRIR","BEDFRAME"],["JAGER","BEDFRAME"],["TRION","BEDFRAME"],["VALOR","BEDFRAME"],["MEMORY CONTOUR PILLOW","ACCESSORY"]]
const CARRES = [["B1201F","MATTRESS"],["B1201S","MATTRESS"],["Forte","MATTRESS"],["H1401F","MATTRESS"],["H1401S","MATTRESS"],["L1201F","MATTRESS"],["L1201S","MATTRESS"],["M1401F","MATTRESS"],["M1401S","MATTRESS"],["N1001F","MATTRESS"],["N1001S","MATTRESS"],["S1601F","MATTRESS"],["S1601S","MATTRESS"],["Sonic","MATTRESS"],["AM 9015","SOFA"],["AM 9023","SOFA"],["AM 9055","SOFA"],["Discovery","SOFA"],["DSL 8022","SOFA"],["TH 5090","SOFA"],["TH 5117A","SOFA"]]
for (const [i, [n, k]] of [...GOODS, ['Makoto', 'SOFA'], ['Old one', 'SOFA'], ['Delivery', 'SERVICE']].entries()) {
  await q('INSERT INTO erp_product_models VALUES ($1, 2, $2, $2, $3, $4)', [id(7000 + i), n, k, n !== 'Old one'])
  await q('INSERT INTO erp_retail_prices VALUES (2, $1, $2)', [id(7000 + i), n !== 'Makoto'])
}
for (const [i, [n, k, on = true]] of [...CARRES, ['AM 9038', 'SOFA', false]].entries()) await q('INSERT INTO mkt_product_stories VALUES ($1, $2, true, $3, $4, $5)', [id(72), id(8000 + i), n, k, on])
const NAME = '20261231090000_showroom_visit_link.sql'
await db.exec(await file(NAME))
await db.exec(await file(NAME)) // whole, twice
const NAME2 = '20261231110000_showroom_visit_link_name.sql'
await db.exec(await file(NAME2))
await db.exec(await file(NAME2))
const KEY = '20270101100000_showroom_sheet_key.sql'
await db.exec(await file(KEY))
await db.exec(await file(KEY))
// From here on every visit below that says nothing of why is a page opened before it was asked: it saves as it did.
const WHY = '20270101120000_showroom_why.sql'
await db.exec(await file(WHY))
await db.exec(await file(WHY))
// The file store: its two tables and its own rules (size, type, a name). Whose a file is, is each bucket's policy.
const store = await file('20261023150000_file_storage_r2.sql')
await db.exec(store.slice(store.indexOf('CREATE TABLE public.file_buckets'), store.indexOf("-- ── storage.objects' policies")))
await db.exec("CREATE FUNCTION public.current_tabs() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.tabs', true), '')::jsonb $$")
await db.exec(/CREATE OR REPLACE FUNCTION public\.tab_box_closed_in\([\s\S]*?\n\$fn\$;/.exec(await file('20261011220000_tabs_in_the_database.sql'))[0])
const saveIs = async () => (await q("SELECT md5(prosrc) m FROM pg_proc WHERE oid = 'showroom_log_save(text,text,uuid,jsonb)'::regprocedure"))[0].m
const saveWas = await saveIs()
const VOICE = '20270102180000_showroom_voice.sql'
await db.exec(await file(VOICE))
await db.exec(await file(VOICE))
const HEARD = '20270102210000_recordings_in_lead_view.sql'
await db.exec(await file(HEARD))
await db.exec(await file(HEARD))
check(await saveIs(), saveWas, 'a recording goes after the visit: saving one is what it was')

const as = async (role, can, sql, params = [], pages = '') => {
  await db.exec(`SET test.uid = '${role === 'authenticated' ? id(9) : ''}'; SET test.can = '${can}'; SET test.pages = '${pages}'; SET ROLE ${role}`)
  try { return await q(sql, params) } finally { await db.exec('RESET ROLE') }
}
const boss = (sql, params) => as('authenticated', 'marketing.manage', sql, params).then(r => Object.values(r[0] ?? {})[0])
const guest = (sql, params) => as('anon', '', sql, params).then(r => Object.values(r[0] ?? {})[0])
const today = (await q(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text d`))[0].d
const ago = n => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10)

// ── The link, and who may set it up ──
const codes = async () => Object.fromEntries((await boss('SELECT showroom_log_admin()')).shops.map(x => [x.id, x.code]))
const { CKJ: KJ, PJ } = await codes()
// The owner: "carres 业绩从1/1 号起帮我抓link 的". It goes over by itself; until then its link says when, and its sheet is read.
const start = today > '2027-01-01' ? today : '2027-01-01'
check((await q('SELECT id, log, link_from::text f FROM showroom_log_shops ORDER BY id')).map(x => [x.id, x.log, x.f]).slice(0, 2), [['CKJ', 'link', start], ['PJ', 'sheet', null]], 'Carres from 1 January')
await q("UPDATE showroom_log_shops SET link_from = $1::date + 1 WHERE id = 'CKJ'", [today])
// "现在就能打开，只是计算的时候 1/1 开始": open to practise on, and nothing of it is anybody's figure.
const kjPage = await guest('SELECT showroom_log_page($1)', ['KelanaJaya'])
check([kjPage.on, kjPage.practice, kjPage.shop.id, (await guest('SELECT showroom_log_page($1)', [KJ])).shop.id], [true, ago(-1), 'CKJ', 'CKJ'], 'open to practise, by its name and by its first address')
await q("INSERT INTO lead_visits (id, outlet_id, visit_on, name, phone, sales_person, brand, source, status, purchase_on, sales) VALUES ($1, $2, $3, 'Real', '0123450000', 'Mayson', 'Carress', 'facebook', 'close_sales', $3, 900)", [id(900), id(1), today])
{
  const m = kjPage.shop.staff.find(x => x.name === 'Mayson').id, tok = (await guest('SELECT showroom_log_sign_in($1, $2)', ['kelanajaya', m])).token
  const h = () => guest('SELECT showroom_log_home($1, $2)', ['kelanajaya', tok]), put = (n, o) => guest('SELECT showroom_log_save($1, $2, $3, $4)', ['kelanajaya', tok, id(n), JSON.stringify({ repeat: 'new', visitOn: today, name: 'Try', phone: '0123450000', source: 'facebook', brand: 'Carress', products: ['A'], items: ['A'], status: 'close_sales', purchaseOn: today, orderNo: '1', sales: '100', ...o })])
  const h0 = await h()
  check([h0.visits.length, h0.sales.mine, h0.from], [0, 0, ago(14)], 'no real customer there to change by mistake')
  await refuses(put(900, {}), /not on your list/, 'nor by its id')
  const one = await put(901, {}); await put(901, { sales: '150' })
  const h1 = await h()
  check([one.phone, h1.visits.map(x => [x.id, x.phone]), h1.sales.mine, h1.sales.today, h1.sales.visits.shop, h1.sales.orders.shop], ['•••• 0000', [[id(901), '•••• 0000']], 150, 150, 1, 1], 'their own practice alone, reckoned as it will be')
  check((await guest('SELECT showroom_log_team($1)', ['kelanajaya'])).days.map(d => [d.name, Number(d.sales), Number(d.visits)]), [['Mayson', 150, 1]], '…for All too')
  check(await q('SELECT id, practice, deleted_at IS NOT NULL gone, phone, contact_id FROM lead_visits ORDER BY id'), [{ id: id(900), practice: false, gone: false, phone: '0123450000', contact_id: null }, { id: id(901), practice: true, gone: true, phone: '0123450000', contact_id: null }], 'kept as deleted, the real one untouched')
  check((await boss('SELECT showroom_log_customers($1)', ['CKJ'])).map(x => [x.id, x.phone]), [[id(900), '0123450000']], 'the managers see the real one, its number whole')
  await q("UPDATE showroom_log_shops SET link_from = $1::date WHERE id = 'CKJ'", [today])
  const h2 = await h()
  check([h2.visits.map(x => x.id), h2.sales.mine, h2.from, (await guest('SELECT showroom_log_page($1)', ['kelanajaya'])).practice], [[id(900)], 900, today, undefined], 'its first day: the practice is gone from it, the customers are there')
  await refuses(put(901, {}), /not on your list/, 'and is no visit of that day')
  await q('DELETE FROM showroom_log_sessions'); await q('DELETE FROM lead_visits')
}
await q("UPDATE showroom_log_shops SET log = 'sheet', link_from = $1::date - 60", [today])
const link = { code: PJ }
check([KJ, PJ].map(c => /^v-[A-HJ-NP-Z2-9]{10}$/.test(c)).concat(KJ !== PJ), [true, true, true], 'a code of ten a showroom')
check(await guest('SELECT showroom_log_page($1)', [link.code]), { on: false }, 'on its sheet: closed')
await refuses(as('authenticated', 'marketing.view', "SELECT showroom_log_link_name('PJ', 'x1')"), /managers/, 'not everybody in Marketing')
await refuses(as('anon', '', 'SELECT showroom_log_admin()'), /permission denied/, 'nor the publishable key')
for (const t of ['showroom_log_link', 'showroom_log_staff', 'showroom_log_sessions', 'showroom_log_products', 'showroom_log_fields']) await refuses(as('authenticated', 'marketing.manage', `SELECT * FROM ${t}`), /permission denied/, `${t} is nobody's to read`)
for (const f of [`showroom_log_me('a', 'b')`, `showroom_log_open('a')`]) await refuses(as('anon', '', `SELECT ${f}`), /permission denied/, `${f} is not the page's`)
await boss(`SELECT showroom_log_shop_set('PJ', 'link')`)
const admin = await boss('SELECT showroom_log_admin()')
check(admin.shops.map(x => [x.id, x.log, x.staff.length, x.products.length]), [['CKJ', 'sheet', 7, CARRES.length], ['PJ', 'link', 13, GOODS.length]], 'each its own brand’s of Marketing › Product, what is on alone')
const inPJ = n => admin.shops[1].products.find(x => x.label === n), inKJ = n => admin.shops[0].products.find(x => x.label === n)
check([inPJ('KABBIN').name, inPJ('ARRUS-FIRM').name, inPJ('GRIDCOOL').name, inPJ('TRION').name, inPJ('5163').name, inPJ('MEMORY CONTOUR PILLOW').category, inKJ('H1401F').name, inKJ('AM 9015').name], ["[2990's] Sofa - Kabbin", "[2990's] Mattress - Arrus F", '[Happi Sleep] Mattress - Gridcool'.replace('cool', 'Cool'), "[2990's] Bedframe - Trion", "[2990's] Sofa - 5163", 'Accessory', '[Mattress] H1401F', '[Sofa] AM 9015'], 'kept in the words the sheets wrote')
const person = n => admin.shops[1].staff.find(x => x.name === n).id
const shown = await guest('SELECT showroom_log_page($1)', [link.code])
check([shown.shop.id, shown.shop.staff.length, shown.shop.staff.some(y => y.name === 'Elvis'), await guest('SELECT showroom_log_page($1)', [KJ])], ['PJ', 13, true, { on: false }], 'its own people; the other showroom’s link is still closed')
check((await guest(`SELECT showroom_log_page('v-AAAAAAAAAA')`)), { on: false }, 'a wrong code')

// ── The name, and no password ──
const signIn = (who, code = link.code) => guest('SELECT showroom_log_sign_in($1, $2)', [code, who])
const offName = n => boss('SELECT showroom_log_staff_save($1, $2, $3, $4)', [person('Elvis'), 'PJ', 'Elvis', n])
const gone = (await signIn(person('Elvis'))).token
await offName(false)
check([(await signIn(person('Elvis'))).ok, (await signIn(admin.shops[0].staff[0].id)).ok, (await guest("SELECT showroom_log_sign_in('v-AAAAAAAAAA', $1)", [person('James')])).ok], [false, false, false], 'not a name taken off, nor of a showroom on its sheet, nor by a wrong code')
await offName(true)
await refuses(guest('SELECT showroom_log_home($1, $2)', [link.code, gone]), /choose your name again/, 'taken off: out at once, and not back in by the old token')
const [A, B] = [(await signIn(person('Elvis'))).token, (await signIn(person('James'))).token]
check((await q('SELECT count(*)::int n FROM showroom_log_sessions WHERE token_hash = $1', [A]))[0].n, 0, 'the token itself is not kept')
await refuses(guest('SELECT showroom_log_home($1, $2)', [link.code, 'nope']), /choose your name again/, 'no token, no customers')

// ── A visit ──
const base = { repeat: 'new', visitOn: today, name: 'Puan Rahsia', phone: '+60 12-345 6789', source: 'facebook', products: ["[2990's] Sofa - Trrbu", "[2990's] Sofa - Xammar"], items: [], status: 'follow_up' }
const save = (token, n, over = {}) => guest('SELECT showroom_log_save($1, $2, $3, $4)', [link.code, token, id(n), JSON.stringify({ ...base, ...over })])
const v = await save(A, 101)
check([(await q('SELECT phone FROM lead_visits WHERE id = $1', [id(101)]))[0].phone, v.phone, v.brand, v.products, v.status], ['0123456789', '•••• 6789', '2990\'s', "[2990's] Sofa - Trrbu, [2990's] Sofa - Xammar", 'follow_up'], 'kept in the sheet’s own words')
await save(A, 101, { phone: v.phone })
check((await q('SELECT phone FROM lead_visits WHERE id = $1', [id(101)]))[0].phone, '0123456789', 'sent back as it was shown: its number stays')
await refuses(save(A, 101, { phone: '•••• 1111' }), /not complete/, 'four others are no number')
check(await q('SELECT outlet_id, sales_person, contact_id, count(*) OVER ()::int n FROM lead_visits'), [{ outlet_id: id(3), sales_person: 'Elvis', contact_id: id(50), n: 1 }], 'sent twice: once; with its chat in Lead View')
await refuses(save(B, 102), /already logged that day, by Elvis/, 'the same number the same day')
await refuses(save(B, 101, { name: 'x' }), /not on your list/, 'a colleague’s customer')
check([(await save(A, 103, { phone: '', name: '' })).name], ['N/A'], 'nobody’s name taken')
for (const [over, re] of [[{ products: [] }, /products/], [{ visitOn: ago(-1) }, /last 14 days/], [{ visitOn: ago(15) }, /last 14 days/], [{ source: 'x' }, /source/], [{ repeat: '' }, /New or repeat/], [{ staff: id(7) }, /salesperson/],
  [{ status: 'close_sales', purchaseOn: today, items: ['A'], sales: '0', orderNo: '1' }, /amount/], [{ status: 'close_sales', purchaseOn: today, items: ['A'], sales: '10' }, /order number/]]) await refuses(save(A, 104, { phone: '0111111111', ...over }), re, String(re))
const won = await save(A, 101, { status: 'close_sales', purchaseOn: today, items: ["[2990's] Sofa - Kabbin"], sales: '2990.00', orderNo: 'SO-1' })
check([won.sales, won.items, (await q('SELECT count(*)::int n FROM lead_visits'))[0].n], [2990, "[2990's] Sofa - Kabbin", 2], 'they came back and bought: the same visit')
await save(B, 105, { phone: '0133333333', status: 'not_buying' })

// Instagram is Meta's in every report; a colleague's customer goes on the colleague's list, once however often it is sent.
const ig = await save(A, 106, { phone: '0177777777', source: 'instagram', repeat: 'repeat', staff: person('James') })
check([ig.source, ig.repeat, ig.for, (await save(A, 106, { phone: '0177777777', source: 'instagram', repeat: 'repeat', staff: person('James') })).for], ['instagram', true, 'James', 'James'], 'for James, sent twice')
check(await q('SELECT source, sales_person, created_by_name FROM lead_visits WHERE id = $1', [id(106)]), [{ source: 'facebook', sales_person: 'James', created_by_name: 'Elvis (showroom link)' }], 'who logged it is kept')
const nobody = { phone: '0177777770', staff: person('Other') }
await refuses(save(A, 108, nobody), /salesperson's name/, 'Other without a name')
const aina = await save(A, 108, { ...nobody, staffOther: ' Aina ', status: 'close_sales', purchaseOn: today, items: ['A'], addOns: ' Fabric EZ-003, 1 seater ', sales: '1', orderNo: 'SO-9' })
check([aina.by, aina.for, aina.addOns], ['Aina', 'Other', 'Fabric EZ-003, 1 seater'], 'somebody not on the list, by name; what was added on')
await refuses(boss('SELECT showroom_log_staff_save($1, $2, $3, true)', [person('Other'), 'PJ', 'Aina']), /keeps its name/, 'Other renamed')
await q('DELETE FROM lead_visits WHERE id = $1', [id(108)])
await refuses(save(A, 107, { phone: '0177777778', staff: admin.shops[0].staff[0].id }), /salesperson/, 'nobody of another showroom')
await q('DELETE FROM lead_visits WHERE id = $1', [id(106)])

// Their own of the sheet too, by name; nobody else's.
await q(`INSERT INTO lead_visits (outlet_id, visit_on, name, sales_person, products) VALUES ($1, $2, 'Of the sheet', ' elvis ', 'Other'), ($1, $3, 'Too old', 'Elvis', 'Other'), ($4, $2, 'Elsewhere', 'Elvis', 'Other')`, [id(3), ago(20), ago(91), id(1)])
const home = await guest('SELECT showroom_log_home($1, $2)', [link.code, A])
check([home.meId === person('Elvis'), home.staff.length], [true, 13], 'the showroom’s people to pick from')
check([home.me, home.shop, home.fields.find(x => x.key === 'brand').options.map(o => o.v), home.visits.map(x => x.name).sort()], ['Elvis', '2990s PJ', ["2990's"], ['N/A', 'Of the sheet', 'Puan Rahsia']], 'Elvis’s own')

// ── The month's sales: their own and the showroom's, nobody else's ──
await q(`INSERT INTO lead_visits (outlet_id, visit_on, name, sales_person, products, status, purchase_on, sales) VALUES ($1, $2, 'Of James', 'James', 'Other', 'close_sales', $2, 1000), ($3, $2, 'Of KJ', 'Elvis', 'Other', 'close_sales', $2, 5000), ($1, $4, 'Of another month', 'Elvis', 'Other', 'close_sales', $4, 700)`, [id(3), today, id(1), ago(40)])
const sold = await guest('SELECT showroom_log_home($1, $2)', [link.code, A])
const { orders, visits: came, days, came: cameOn, ...rm } = sold.sales
const month = today.slice(0, 8) + '01', sum = (l, k, from) => l.filter(d => d.on >= from).reduce((n, d) => n + d[k], 0)
check([sum(days, 'mine', month), sum(days, 'shop', month), sum(days, 'mineOrders', month), sum(days, 'shopOrders', month), sum(cameOn, 'mine', month), sum(cameOn, 'shop', month)], [rm.mine, rm.shop, orders.mine, orders.shop, came.mine, came.shop], 'day by day, the month’s days make the month')
check(days.filter(d => d.on === ago(40)), [{ on: ago(40), brand: '', mine: 700, shop: 700, mineOrders: 1, shopOrders: 1 }], '…and an earlier month’s are there, KJ’s are not')
check([orders, came], (await q(`SELECT jsonb_build_object('mine', count(*) FILTER (WHERE status = 'close_sales' AND purchase_on >= m AND sales_person = 'Elvis'), 'shop', count(*) FILTER (WHERE status = 'close_sales' AND purchase_on >= m)) o,
  jsonb_build_object('mine', count(*) FILTER (WHERE visit_on >= m AND lower(btrim(sales_person)) = 'elvis'), 'shop', count(*) FILTER (WHERE visit_on >= m)) v FROM lead_visits, date_trunc('month', $2::date) m WHERE outlet_id = $1`, [id(3), today])).flatMap(r => [r.o, r.v]), 'the month’s orders and visits')
check([orders.mine, orders.shop], [1, 2], 'one of Elvis’s, one of James’s')
check([rm, JSON.stringify(sold).includes('Of James')], [{ today: 2990, mine: 2990, shop: 3990, brands: [{ brand: '', today: 0, mine: 0, shop: 1000 }, { brand: "2990's", today: 2990, mine: 2990, shop: 2990 }] }, false], 'one figure for the showroom, nobody by name')
// ── All: each salesperson's, by name ──
const team = await guest('SELECT showroom_log_team($1)', [link.code]), of = (n, k) => sum(team.days.filter(d => d.name === n), k, month), whole = k => sum(team.days, k, month)
check([of('Elvis', 'sales'), of('Elvis', 'orders'), of('Elvis', 'visits'), of('James', 'sales'), of('James', 'orders')], [rm.mine, orders.mine, came.mine, 1000, 1], 'each one’s as on their own page')
check([whole('sales'), whole('orders'), whole('visits'), team.people.length], [rm.shop, orders.shop, came.shop, 13], 'and together the showroom’s')
check([team.days.find(d => d.on === ago(40)).sales, JSON.stringify(team).includes('Of James')], [700, false], 'the earlier days too; no customer')
await refuses(guest('SELECT showroom_log_team($1)', ['v-NOTALINK22']), /closed/, 'by its own link alone')
await q("UPDATE report_branches SET ad_accounts = '{77}' WHERE id = 'PJ'")
check(await guest('SELECT showroom_log_ads($1, $2)', [link.code, A]), { today, shop: 'PJ', accounts: ['77'] }, 'their own showroom’s ads')
await refuses(guest('SELECT showroom_log_ads($1, $2)', [link.code, 'x']), /choose your name again/, 'a name picked only')
await refuses(as('anon', '', 'SELECT showroom_log_sales(NULL, NULL, NULL)'), /permission denied/, 'not the page’s to ask')
await q("DELETE FROM lead_visits WHERE name LIKE 'Of %' AND name <> 'Of the sheet'")

// ── The sheet of a showroom on the link writes no visit ──
const row = [{ line: 2, p: { outletId: id(3), visitOn: today, name: 'Sheet', phone: '0199999999', source: 'facebook', status: 'follow_up' } }]
const sync = b => as('service_role', '', `SELECT report_sheet_save('cron', $1, $2, NULL) r`, [b, JSON.stringify(row)]).then(r => r[0].r)
await db.exec('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role')
check((await sync('PJ')).added, 0, 'PJ is on the link')
await boss(`SELECT showroom_log_shop_set('PJ', 'sheet')`)
check((await sync('PJ')).added, 1, '…and back on its sheet')
await refuses(guest('SELECT showroom_log_home($1, $2)', [link.code, A]), /closed/, 'its link is closed')
await boss(`SELECT showroom_log_shop_set('PJ', 'link')`)

// ── The days before the link's first are the sheet's, a late row too; from it on the link's alone ──
await q("UPDATE showroom_log_shops SET link_from = $1 WHERE id = 'PJ'", [ago(5)])
const line = o => ({ outletId: id(3), visitOn: ago(8), name: 'Dec', phone: '0177777771', source: 'facebook', status: 'follow_up', ...o })
const bought = (on, no) => ({ status: 'close_sales', purchaseOn: on, sales: '1000', orderNo: no })
const send = rows => as('service_role', '', `SELECT report_sheet_save('cron', 'PJ', $1, NULL) r`, [JSON.stringify(rows.map((p, i) => ({ line: i + 2, p })))]).then(r => [r[0].r.added, r[0].r.updated, r[0].r.unchanged, r[0].r.failed.length])
check(await send([line(), line({ name: 'N/A', phone: '' }), line({ name: 'N/A', phone: '' }), line({ phone: '0177777772', visitOn: ago(5) }), line({ phone: '0177777773', ...bought(ago(4), 'A1') })]), [3, 0, 2, 0], 'not a visit of the link’s days, nor a sale of them')
check(await send([line({ remarks: 'late' }), line({ phone: '0177777774', ...bought(ago(6), 'A2') })]), [1, 1, 0, 0], 'a late row of the days before')
const jt = (await signIn(person('James'))).token, dec = (await q("SELECT id FROM lead_visits WHERE phone = '0177777771'"))[0].id
const dress = o => guest('SELECT showroom_log_save($1, $2, $3, $4)', [link.code, jt, o.id, JSON.stringify({ ...base, name: 'Dec', phone: '0177777771', visitOn: ago(8), ...o })])
await dress({ id: dec, status: 'close_sales', purchaseOn: ago(1), sales: '2500', orderNo: 'B1', items: [inPJ('KABBIN').name] })
check(await send([line({ remarks: 'late' }), line({ phone: '0177777774', ...bought(ago(6), 'A2') })]), [0, 0, 2, 0], 'what a salesperson changed since is not written over, nor twice')
check((await q("SELECT status, sales::int, order_no FROM lead_visits WHERE phone = '0177777771'")), [{ status: 'close_sales', sales: 2500, order_no: 'B1' }], 'one row, the sale kept')
await refuses(dress({ id: id(9119), phone: '0177777775' }), /Google Sheet/, 'a new visit of the sheet’s days')
// Whoever they correct there is still the sheet's own customer, by another number, name or day: never one more (20270101100000).
const old = [{ phone: '0177777776', name: 'Fix' }, { phone: '', name: 'N/A', products: 'A' }, { phone: '', name: 'N/A', products: 'B' }].map(o => line({ visitOn: ago(10), salesPerson: 'James', ...o }))
check(await send(old), [3, 0, 0, 0], 'three of the sheet')
const [fix, walkIn] = await Promise.all(["phone = '0177777776'", "name = 'N/A' AND products = 'A'"].map(w => q(`SELECT id FROM lead_visits WHERE ${w}`).then(r => r[0].id)))
await dress({ id: fix, phone: '0177777779', name: 'Fixed', visitOn: ago(4) })
await dress({ id: walkIn, phone: '0177777778', name: 'Now known', visitOn: ago(10) })
check([await send(old), await send(old)], [[0, 0, 3, 0], [0, 0, 3, 0]], 'the sheet still says what it had: nobody twice')
await dress({ id: fix, phone: '0177777770', name: 'Fixed again', visitOn: ago(4) })
check([await send(old), await send([line({ visitOn: ago(4), phone: '0177777770', name: 'Fixed again' }), ...old.slice(1)])], [[0, 0, 3, 0], [0, 0, 3, 0]], 'corrected twice, then in the sheet too')
check((await q('SELECT name FROM lead_visits WHERE deleted_at IS NULL AND visit_on IN ($1, $2) ORDER BY name', [ago(10), ago(4)])).map(x => x.name), ['Fixed again', 'N/A', 'Now known'], 'three customers, three visits')
await q('DELETE FROM lead_visits WHERE visit_on IN ($1, $2)', [ago(10), ago(4)])
await q("DELETE FROM lead_visits WHERE phone LIKE '017777777%' OR (visit_on = $1 AND name = 'N/A')", [ago(8)])
await q("UPDATE showroom_log_shops SET link_from = $1 WHERE id = 'PJ'", [ago(60)])

// ── Which outlet a brand is of ──
await boss(`SELECT showroom_log_shop_set('CKJ', 'link')`)
const mayson = admin.shops[0].staff.find(x => x.name === 'Mayson').id
// A link opens its own showroom and nothing of another's.
check([(await signIn(mayson)).ok, (await signIn(person('James'), KJ)).ok, (await guest('SELECT showroom_log_page($1)', [KJ])).shop.name], [false, false, 'Carress Kelana Jaya'], 'nobody of the other showroom')
const C = (await signIn(mayson, KJ)).token
for (const [code, token] of [[KJ, A], [link.code, C]]) for (const f of ['home', 'ads']) await refuses(guest(`SELECT showroom_log_${f}($1, $2)`, [code, token]), /choose your name again/, 'a name of the one by the link of the other')
await refuses(save(C, 119, { phone: '0144444119' }), /choose your name again/, 'nor logs there')
const saveKJ = (n, over) => guest('SELECT showroom_log_save($1, $2, $3, $4)', [KJ, C, id(n), JSON.stringify({ ...base, ...over })])
await refuses(saveKJ(120, { phone: '0144444444' }), /Which brand/, 'several brands: which one')
for (const [n, brand] of [[121, 'Carress'], [122, 'Akemi Sleep Studio'], [123, 'The Couch Factory']]) await saveKJ(n, { phone: `01444444${n}`, brand })
check((await q('SELECT outlet_id FROM lead_visits WHERE id = ANY ($1) ORDER BY id', [[id(121), id(122), id(123)]])).map(r => r.outlet_id), [id(1), id(1), id(1)], 'its own outlet, else the showroom’s first')
await refuses(saveKJ(124, { phone: '0144444124', brand: "2990's Mini" }), /Which brand/, 'not one the link offers')
check(admin.shops[0].staff.filter(x => x.active).map(x => x.name), ['Dexon', 'Hugo', 'Mayson', 'Other'], 'the three the owner named, and Other')

// ── Why, asked of each status (20270101120000 — the owner: "为什么买 / 为什么还没买 / 为什么不买"; "旧的原因要留着，新的另外写") ──
{
  const J1 = (await signIn(person('James'))).token
  const put = (n, o, why) => guest('SELECT showroom_log_save($1, $2, $3, $4)', [link.code, J1, id(n), JSON.stringify({ ...base, phone: `01888${n}`, ...o, ...(why ? { why: { picks: why[0], said: why[1] ?? '' } } : {}) })])
  const sold = { status: 'close_sales', purchaseOn: today, items: ['A'], sales: '10', orderNo: 'W1' }, lost = { status: 'not_buying' }
  const said = r => r.whys.map(w => [w.status, w.picks.join('、'), w.said, w.on ?? 'now'])
  const now = async () => guest('SELECT showroom_log_home($1, $2)', [link.code, J1])
  const h = await now()
  check([h.fields.some(x => x.key.startsWith('why_')), h.whys.map(x => [x.key, x.label, x.must, x.options.length]).sort()], [false, [['why_close_sales', '为什么买', true, 8], ['why_follow_up', '为什么还没买', true, 9], ['why_not_buying', '为什么不买', true, 9]]], 'asked apart from the fields, so that an older page is handed none of it')
  // Each status its own.
  check(said(await put(701, {}, [['还在比较', '要量尺寸或选颜色', '还在比较'], ' 回去量 sofa 位 '])), [['follow_up', '还在比较、要量尺寸或选颜色', '回去量 sofa 位', 'now']], 'pressed and written, each once, as they were pressed')
  check([said(await put(702, sold, [['款式喜欢']])), said(await put(703, lost, [['只是看看'], '逛街']))], [[['close_sales', '款式喜欢', '', 'now']], [['not_buying', '只是看看', '逛街', 'now']]], 'bought, and lost')
  check((await q('SELECT purchase_reason r, extra FROM lead_visits WHERE id = $1', [id(701)]))[0], { r: '回去量 sofa 位', extra: { why_follow_up: ['还在比较', '要量尺寸或选颜色'] } }, 'the words where Lead View and the AI read them already')
  await refuses(put(704, {}, [[], '打了字']), /为什么还没买: pick at least one/, 'one at least, whatever is written')
  await refuses(put(704, lost, [['款式喜欢']]), /为什么不买: choose from the list/, 'nor one of another status')
  await refuses(put(704, {}, [['价钱'], 'x'.repeat(501)]), /too long/, '500 letters')
  await refuses(put(704, {}, [[{ a: 1 }]]), /choose from the list/, 'nothing but words')
  // They came back and bought: what kept them is not lost, and is not taken for why they bought.
  check(said(await put(701, sold, [['优惠'], '回去量 sofa 位'])), [['close_sales', '优惠', '回去量 sofa 位', 'now'], ['follow_up', '还在比较、要量尺寸或选颜色', '回去量 sofa 位', today]], 'the new beside the old, the same words in both')
  check(said(await put(701, {}, [['还在比较'], '改了主意'])), [['follow_up', '还在比较', '改了主意', 'now'], ['close_sales', '优惠', '回去量 sofa 位', today]], 'back to Follow Up: that one anew, why they bought kept')
  check(said(await put(701, lost, [['价钱']])), [['not_buying', '价钱', '', 'now'], ['close_sales', '优惠', '回去量 sofa 位', today], ['follow_up', '还在比较', '改了主意', today]], 'and all three')
  check((await q('SELECT status, said FROM lead_visit_reasons WHERE visit_id = $1 ORDER BY status', [id(701)])), [{ status: 'close_sales', said: '回去量 sofa 位' }, { status: 'follow_up', said: '改了主意' }], 'a line a status it stood at')
  // A page opened before it was asked: it says nothing of why, is not refused for it, and takes nothing away.
  check(said(await put(701, lost)), [['not_buying', '价钱', '', 'now'], ['close_sales', '优惠', '回去量 sofa 位', today], ['follow_up', '还在比较', '改了主意', today]], 'saved again by an older page: nothing moves')
  check(said(await put(703, sold)), [['not_buying', '只是看看', '逛街', today]], 'its status changed there: the old reason stays the old status’s, none is made up for the new')
  check(said(await put(703, lost)), [['not_buying', '只是看看', '逛街', 'now']], '…and is there again when it goes back')
  check([said(await put(704, {})), said(await put(704, sold))], [[], []], 'nothing said, nothing kept')
  check((await q('SELECT count(*)::int n FROM lead_visit_reasons WHERE visit_id = $1', [id(704)]))[0].n, 0, 'not a line of it')
  // Lead View, somebody's AI and the sheet change a status too.
  await db.exec('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role')
  const desk = async (n, o) => { const v = (await q('SELECT lead_visit_json(v) j FROM lead_visits v WHERE id = $1', [id(n)]))[0].j; return as('authenticated', 'leads.edit', 'SELECT lead_save_visit($1, $2) r', [id(n), JSON.stringify({ ...v, sales: v.sales ?? '', priceOffered: '', ...o })]).then(r => r[0].r) }
  check(said(await desk(702, { status: 'not_buying', purchaseReason: '退单' })), [['not_buying', '', '退单', 'now'], ['close_sales', '款式喜欢', '', today]], 'by Lead View: kept all the same')
  check(said((await as('authenticated', 'leads.view', 'SELECT lead_visits($1, $2) r', [today, today]))[0].r.find(v => v.id === id(701)))[0], ['not_buying', '价钱', '', 'now'], 'Lead View and an AI read the same')
  await q("INSERT INTO lead_visits (id, outlet_id, visit_on, name, phone, source, status, purchase_reason) VALUES ($1, $2, $3, 'Of it', '0188899999', 'facebook', 'follow_up', '等新屋')", [id(705), id(3), ago(70)])
  await q("UPDATE showroom_log_shops SET link_from = $1 WHERE id = 'PJ'", [ago(5)])
  const row5 = o => ({ outletId: id(3), visitOn: ago(70), name: 'Of it', phone: '0188899999', source: 'facebook', ...o })
  await as('service_role', '', `SELECT report_sheet_save('cron', 'PJ', $1, NULL) r`, [JSON.stringify([{ line: 2, p: row5({ status: 'not_buying', purchaseReason: '买了别家' }) }])])
  check(said((await q('SELECT lead_visit_json(v) j FROM lead_visits v WHERE id = $1', [id(705)]))[0].j), [['not_buying', '', '买了别家', 'now'], ['follow_up', '', '等新屋', today]], 'the sheet’s too')
  await q("UPDATE showroom_log_shops SET link_from = $1 WHERE id = 'PJ'", [ago(60)])
  // Each showroom's own, and Marketing's to change.
  const fieldOf = async (b, k) => (await boss('SELECT showroom_log_admin()')).shops.find(x => x.id === b).fields.find(x => x.key === k)
  const set = async (b, k, more) => { const f = await fieldOf(b, k); return boss('SELECT showroom_log_field_save($1, $2, $3)', [f.id, b, JSON.stringify({ ...f, ...more })]) }
  const pj = await fieldOf('PJ', 'why_not_buying')
  check([pj.built, pj.kind, pj.section, (await boss('SELECT showroom_log_admin()')).shops[1].fields.map(x => x.key).slice(8, 13)], [true, 'many', 'result', ['status', 'why_follow_up', 'why_close_sales', 'why_not_buying', 'purchaseOn']], 'under the status on the form')
  await set('PJ', 'why_not_buying', { label: '为什么没有买', options: [...pj.options.filter(o => o.v !== '只是看看').map(o => (o.v === '价钱' ? { ...o, label: '太贵' } : o)), { label: '没有圆桌' }] })
  check([(await now()).whys.find(x => x.key === 'why_not_buying').options.map(o => o.label).filter(l => /贵|圆桌|看看/.test(l)), (await fieldOf('CKJ', 'why_not_buying')).options.length, (await fieldOf('CKJ', 'why_not_buying')).label], [['太贵', '没有圆桌'], 9, '为什么不买'], 'PJ’s own; Kelana Jaya’s stands as it was')
  await put(701, lost)
  const read = async n => said((await q('SELECT lead_visit_json(v) j FROM lead_visits v WHERE id = $1', [id(n)]))[0].j)[0][1]
  check([said(await put(703, lost, [['只是看看', '没有圆桌']]))[0][1], await read(701), await read(703)], ['只是看看、没有圆桌', '太贵', '只是看看、没有圆桌'], 'said before, read by its new name; one deleted since stays where it was said')
  await refuses(put(704, lost, [['只是看看']]), /为什么没有买: choose/, '…and is chosen nowhere else')
  // Hidden: asked no more, at once; a page still open on it is taken at its word, and may leave it blank.
  await set('PJ', 'why_not_buying', { active: false })
  check([(await now()).whys.map(x => x.key).sort(), said(await put(704, lost, [[], '还是写了']))], [['why_close_sales', 'why_follow_up'], [['not_buying', '', '还是写了', 'now']]], 'the way to turn it off')
  await set('PJ', 'why_not_buying', { active: true, must: false })
  check(said(await put(704, lost, [[], '']))[0], undefined, 'not required: it may be emptied')
  await refuses(as('authenticated', 'marketing.view', 'SELECT showroom_log_field_save($1, $2, $3)', [pj.id, 'PJ', '{}']), /managers/, 'not everybody in Marketing')
  for (const role of ['anon', 'authenticated']) await refuses(as(role, 'marketing.manage', 'SELECT * FROM lead_visit_reasons'), /permission denied/, `${role} reads none of it straight`)
  for (const f of ["showroom_log_whys_seed('PJ')", 'showroom_log_visit_json(NULL)']) await refuses(as('anon', '', `SELECT ${f}`), /permission denied/, `${f} is not the page's`)
  check((await boss("SELECT showroom_log_customers('PJ')")).find(x => x.id === id(701)).whys.length, 3, 'the managers’ table')
  await q('DELETE FROM lead_visits WHERE id = ANY ($1)', [[701, 702, 703, 704, 705].map(id)])
  check((await q('SELECT count(*)::int n FROM lead_visit_reasons'))[0].n, 0, 'a visit gone takes them along')
  await set('PJ', 'why_not_buying', { label: pj.label, options: pj.options, must: true })
}

// ── Why, in their own voice (20270102180000 — the owner: "最多 60 秒"; "Save 之后 link 上只显示「有录音」，不可以播，也不给地址"; "Visit 删了，录音也要删") ──
{
  const J2 = (await signIn(person('James'))).token, E2 = (await signIn(person('Elvis'))).token
  const put = (n, o = {}, why) => guest('SELECT showroom_log_save($1, $2, $3, $4)', [link.code, J2, id(n), JSON.stringify({ ...base, phone: `01777${n}`, ...o, why: why ?? { picks: [o.status === 'close_sales' ? '优惠' : '价钱'], said: '' } })])
  const sold = { status: 'close_sales', purchaseOn: today, items: ['A'], sales: '10', orderNo: 'V1' }
  const ask = (n, status = 'follow_up', { token = J2, code = link.code, kind = 'm4a', s = 18 } = {}) => guest('SELECT showroom_log_voice_ask($1, $2, $3, $4, $5, $6)', [code, token, id(n), status, kind, s])
  const kept = (path, token = J2) => guest('SELECT showroom_log_voice_kept($1, $2, $3)', [link.code, token, path])
  // The stranger's own insert, as prepareUpload makes it.
  const send = (path, size = 300000, mimetype = 'audio/mp4', bucket = 'showroom-voice') => as('anon', '', 'INSERT INTO file_objects (bucket_id, name, metadata) VALUES ($1, $2, $3)', [bucket, path, JSON.stringify({ size, mimetype })])
  const said = r => r.whys.map(w => [w.status, w.voice ?? 0])
  const rows = async () => [(await q('SELECT count(*)::int n FROM lead_visit_voices'))[0].n, (await q("SELECT count(*)::int n FROM file_objects WHERE bucket_id = 'showroom-voice'"))[0].n]
  const home2 = () => guest('SELECT showroom_log_home($1, $2)', [link.code, J2])
  await put(801)
  // Off until Marketing says so, a showroom each.
  check([(await home2()).voice, (await boss('SELECT showroom_log_admin()')).shops.map(x => x.voice)], [false, [false, false]], 'no mic anywhere to begin with')
  await refuses(ask(801), /not taken here/, 'nor by asking for it')
  await refuses(as('authenticated', 'marketing.view', "SELECT showroom_log_voice_set('PJ', true)"), /managers/, 'not everybody in Marketing')
  await refuses(as('anon', '', "SELECT showroom_log_voice_set('PJ', true)"), /permission denied/, 'nor the link')
  await boss("SELECT showroom_log_voice_set('PJ', true)")
  check([(await home2()).voice, (await boss('SELECT showroom_log_admin()')).shops.map(x => [x.id, x.voice])], [true, [['CKJ', false], ['PJ', true]]], 'the one it was switched on for')
  // The code, the name and the visit are asked for, as a save's are.
  await refuses(ask(801, 'follow_up', { token: 'x' }), /choose your name again/, 'nobody’s token')
  await refuses(ask(801, 'follow_up', { code: KJ }), /choose your name again/, 'the other showroom’s link')
  await refuses(ask(801, 'follow_up', { token: C, code: KJ }), /not on your list/, 'another showroom’s customer')
  await q("UPDATE lead_visits SET updated_at = now() - interval '61 minutes' WHERE id = $1", [id(801)])
  await refuses(ask(801, 'follow_up', { token: E2 }), /not on your list/, 'a colleague’s')
  await q('UPDATE lead_visits SET updated_at = now() WHERE id = $1', [id(801)]) // an hour back is yesterday, just past midnight
  await refuses(ask(899), /not on your list/, 'nobody’s')
  for (const [why, more] of [['a film', { kind: 'mp4' }], ['61 seconds', { s: 61 }], ['none', { s: 0 }]]) await refuses(ask(801, 'follow_up', more), /cannot be kept/, why)
  await refuses(ask(801, 'not_buying'), /cannot be kept/, 'of a status it never had')
  const { path, ...more } = await ask(801)
  check([/^[0-9a-f-]{36}\.m4a$/.test(path), more], [true, {}], 'a name nobody can guess, and nothing of the visit in it')
  // That one file, there, and nothing read back.
  await refuses(send(`${id(5)}.m4a`), /row-level security/, 'not at a name of one’s own')
  await refuses(send(path, 300000, 'audio/mp4', 'crm-media'), /Bucket not found|row-level security/, 'nor in another bucket')
  await refuses(send(path, 300000, 'text/html'), /not supported/, 'sound alone')
  await refuses(send(path, 3145729), /maximum allowed size/, '3 MB at most')
  await refuses(kept(path), /did not arrive/, 'nothing is kept that is not there')
  await send(path)
  await refuses(send(path), /duplicate key/, 'once')
  check([(await as('anon', '', "SELECT name FROM file_objects")).length, said((await home2()).visits.find(v => v.id === id(801)))], [0, [['follow_up', 0]]], 'the link reads no file, and says nothing of it until it is kept')
  await refuses(as('anon', '', 'DELETE FROM file_objects'), /permission denied/, 'nor takes one away')
  const one = await kept(path)
  check([said(one), JSON.stringify(one).includes(path.slice(0, 36)), JSON.stringify(await home2()).includes(path.slice(0, 36))], [[['follow_up', 18]], false, false], 'then: that there is one, how long, and never where')
  await refuses(send(path.replace(/^./, c => (c === 'a' ? 'b' : 'a'))), /row-level security/, 'the name is used up')
  check([said((await ask(801)).visit), (await ask(801)).path, await rows()], [[['follow_up', 18]], undefined, [1, 1]], 'asked for again: it is there, one a reason')
  // Bought after all: the old one stays with the old reason, the new has its own.
  check(said(await put(801, sold)), [['close_sales', 0], ['follow_up', 18]], 'the old one stays')
  const two = (await ask(801, 'close_sales', { kind: 'webm', s: 60 })).path
  await send(two, 900000, 'audio/webm')
  check([said(await kept(two)), said(await kept(two))], [[['close_sales', 60], ['follow_up', 18]], [['close_sales', 60], ['follow_up', 18]]], 'and the new beside it; told twice, kept once')
  // Said aloud and nothing else: still a reason when the visit goes on.
  const f = (await boss('SELECT showroom_log_admin()')).shops.find(x => x.id === 'PJ').fields.find(x => x.key === 'why_follow_up')
  await boss('SELECT showroom_log_field_save($1, $2, $3)', [f.id, 'PJ', JSON.stringify({ ...f, must: false })])
  const none = { picks: [], said: '' }
  check((await put(802, {}, none)).whys, [], 'nothing said')
  const three = (await ask(802)).path
  await send(three); await kept(three)
  check([said(await put(802, {}, none)), said(await put(802, sold)), said(await put(802, {}, none))], [[['follow_up', 18]], [['close_sales', 0], ['follow_up', 18]], [['follow_up', 18], ['close_sales', 0]]], 'only the voice, and it is kept')
  await boss('SELECT showroom_log_field_save($1, $2, $3)', [f.id, 'PJ', JSON.stringify(f)])
  // Just logged for a colleague it is on the colleague's list; and the name on the screen may be another's by the time it is sent again.
  await put(803, { staff: person('Elvis') })
  const four = (await ask(803)).path, next = (await signIn(admin.shops[1].staff.find(x => !['Elvis', 'James', 'Other'].includes(x.name)).id)).token
  await send(four)
  check([said(await kept(four, next)), said((await ask(803, 'follow_up', { token: next })).visit)], [[['follow_up', 18]], [['follow_up', 18]]], 'just saved by this link, whoever is on the screen now')
  await q("UPDATE lead_visits SET updated_at = now() - interval '61 minutes' WHERE id = $1", [id(803)])
  await q('DELETE FROM lead_visit_voices WHERE path = $1', [four])
  await refuses(ask(803), /not on your list/, '…for an hour')
  // Too late, or too slow.
  const slow = (await ask(803, 'follow_up', { token: E2 })).path
  await q("UPDATE lead_visit_voices SET asked_at = now() - interval '16 minutes' WHERE path = $1", [slow])
  await refuses(send(slow), /row-level security/, 'a quarter of an hour to send it')
  // Who may listen: whoever opens Showroom Link.
  const heard = async (can, tabs = '', outlet = '') => { await db.exec(`SET test.tabs = '${tabs}'; SET test.outlet = '${outlet}'`); try { return (await as('authenticated', can, "SELECT name FROM file_objects WHERE bucket_id = 'showroom-voice'")).map(x => x.name).sort() } finally { await db.exec("SET test.tabs = ''; SET test.outlet = ''") } }
  const hears = async (...who) => (await heard(...who)).length
  const box = (on, tab = 'mkt.tracking') => JSON.stringify({ cells: false, ticks: null, boxes: [{ tab, action: 'view', granted: on }] })
  check([await hears('marketing.manage'), await hears('marketing.view'), await hears('leads.edit'), await hears('marketing.manage', box(false)), await hears('marketing.manage', box(true))], [3, 0, 0, 0, 3], 'the managers of Marketing whose page is open, and nobody else')
  // …and whoever is shown the visit in Lead View (20270102210000): what is kept of a visit that is there, and of their own outlets alone.
  const keptNow = (await q('SELECT path FROM lead_visit_voices WHERE kept_at IS NOT NULL ORDER BY path')).map(x => x.path), pj = (await q('SELECT outlet_id o FROM lead_visits WHERE id = $1', [id(801)]))[0].o
  check([await heard('leads.view'), await heard('leads.view', box(false)), await heard('leads.view', '', pj)], [keptNow, keptNow, keptNow], 'Lead View hears what its visits have')
  check([await hears('leads.view', box(false, 'lead.leads')), await hears('leads.view', '', id(999))], [0, 0], '…with the page open to them, and of no outlet but theirs')
  for (const can of ['marketing.manage', 'leads.view']) await refuses(as('authenticated', can, 'INSERT INTO file_objects (bucket_id, name, metadata) VALUES ($1, $2, $3)', ['showroom-voice', slow, '{"size":9,"mimetype":"audio/mp4"}']), /row-level security/, 'they listen, they put nothing there')
  const table = await boss("SELECT showroom_log_customers('PJ')"), seen = n => table.find(x => x.id === id(n))
  check([seen(801).voices, seen(803).voices], [{ follow_up: { path }, close_sales: { path: two } }, {}], 'the managers’ table knows where each lies')
  for (const role of ['anon', 'authenticated']) await refuses(as(role, 'marketing.manage', 'SELECT * FROM lead_visit_voices'), /permission denied/, `${role} reads none of it straight`)
  await refuses(as('anon', '', 'SELECT showroom_voice_may_hear($1)', [path]), /permission denied/, 'not the link’s to ask')
  check((await q("SELECT count(*)::int n FROM pg_proc WHERE proname = 'showroom_voice_may_hear'"))[0].n, 1, 'one question, one answer')
  // Lead View: where it lies too, as the link never says. What an AI makes of it, once there is something, apart from what was typed.
  const lead = async () => (await q('SELECT lead_visit_json(v) j FROM lead_visits v WHERE id = $1', [id(801)]))[0].j
  check([(await lead()).whys.map(w => [w.status, w.voice, w.path]), /\.(m4a|aac|ogg|webm)/.test(JSON.stringify(await home2()))], [[['close_sales', 60, two], ['follow_up', 18, path]], false], 'Lead View plays each; the link knows none')
  await q("UPDATE lead_visit_voices SET heard = '他说要量位' WHERE path = $1", [path])
  check([(await lead()).whys[1], (await boss("SELECT showroom_log_customers('PJ')")).find(x => x.id === id(801)).voices.follow_up.heard, JSON.stringify(await home2()).includes('量位')], [{ status: 'follow_up', on: today, said: '', picks: ['价钱'], voice: 18, path, heard: '他说要量位' }, '他说要量位', false], 'its place is there, beside the words and not in them')
  // Switched off: no more, and what there is stays.
  await boss("SELECT showroom_log_voice_set('PJ', false)")
  check([(await home2()).voice, said((await ask(801)).visit).length, await hears('marketing.manage')], [false, 2, 3], 'off at once')
  await refuses(ask(802, 'close_sales'), /not taken here/, 'asked for by a page still open')
  await boss("SELECT showroom_log_voice_set('PJ', true)")
  // To practise: nothing of it is ever sent.
  await q("UPDATE showroom_log_shops SET link_from = $1::date + 1 WHERE id = 'PJ'", [today])
  check((await home2()).voice, false, 'practice has no mic')
  await put(804)
  await refuses(ask(804), /not on your list/, 'nor is a recording taken for it')
  await q("UPDATE showroom_log_shops SET link_from = $1 WHERE id = 'PJ'", [ago(60)])
  // So many an hour, so many a day, a showroom.
  await q("DELETE FROM lead_visit_voices WHERE kept_at IS NULL")
  await put(805)
  const crowd = (n, ago) => q(`INSERT INTO lead_visit_voices (visit_id, status, branch, path, seconds, asked_at) SELECT $1, 'not_buying', $3, gen_random_uuid() || '.ogg', 5, now() - $4::interval FROM generate_series(1, $2)`, [id(805), n, 'PJ', ago])
  const had = (await q("SELECT count(*)::int n FROM lead_visit_voices WHERE branch = 'PJ'"))[0].n
  await crowd(39 - had, '10 minutes')
  const last = (await ask(805)).path
  await refuses(ask(805), /Too many recordings/, 'the 41st of an hour')
  await q("UPDATE lead_visit_voices SET asked_at = now() - interval '2 hours' WHERE kept_at IS NULL")
  check(!!(await ask(805)).path, true, 'an hour on there is room')
  await crowd(150 - 40 - 1, '3 hours')
  await refuses(ask(805), /Too many recordings/, '…but not for more than 150 a day')
  await q("UPDATE lead_visit_voices SET asked_at = now() - interval '25 hours' WHERE kept_at IS NULL")
  await ask(805)
  check((await q("SELECT count(*)::int n FROM lead_visit_voices WHERE kept_at IS NULL"))[0].n, 1, 'what was never sent is gone a day later, its name with it')
  check((await q('SELECT 1 FROM lead_visit_voices WHERE path = $1', [last])).length, 0, '…this one too')
  // Deleted in Lead View: not to be heard from that moment, and the rest is untouched.
  await q("DELETE FROM lead_visit_voices WHERE kept_at IS NULL")
  check(await rows(), [3, 3], 'three recordings of two customers')
  await as('authenticated', 'leads.edit', 'SELECT lead_delete_visit($1)', [id(801)])
  check([await rows(), await heard('marketing.manage'), await heard('leads.view')], [[1, 1], [three], [three]], 'a visit deleted takes its own along')
  await refuses(kept(path), /did not arrive/, 'and none is brought back')
  await q('DELETE FROM lead_visits WHERE id = ANY ($1)', [[801, 802, 803, 804, 805].map(id)])
  check(await rows(), [0, 0], 'gone for good: all of it')
  await boss("SELECT showroom_log_voice_set('PJ', false)")
}

// ── A rename takes their visits along; taken off, they are out ──
await boss('SELECT showroom_log_staff_save($1, $2, $3, true)', [person('Elvis'), 'PJ', 'Elvis Tan'])
check((await q(`SELECT count(*)::int n FROM lead_visits WHERE sales_person = 'Elvis Tan'`))[0].n, 4, 'the link’s and the sheet’s')
await boss('SELECT showroom_log_staff_save($1, $2, $3, false)', [person('Elvis'), 'PJ', 'Elvis Tan'])
await refuses(guest('SELECT showroom_log_home($1, $2)', [link.code, A]), /choose your name again/, 'off the list')
await refuses(boss(`SELECT showroom_log_product_save(NULL, 'PJ', '[2990''s] sofa - trrbu', true, 'Sofa')`), /already/, 'a product once')
// Hidden in one showroom; off in Marketing; renamed there.
const J = (await signIn(person('James'))).token
const offered = async () => (await guest('SELECT showroom_log_home($1, $2)', [link.code, J])).products
const trrbu = inPJ('Trrbu').id
await boss('SELECT showroom_log_good_set($1, $2, false)', ['PJ', trrbu])
check([(await offered()).some(x => x.label === 'Trrbu'), (await boss('SELECT showroom_log_admin()')).shops[1].products.find(x => x.id === trrbu).active], [false, false], 'hidden here, still listed for the managers')
await boss('SELECT showroom_log_good_set($1, $2, true)', ['PJ', trrbu])
await q("UPDATE erp_product_models SET name = 'Trrbu II' WHERE erp_id = $1", [trrbu]); await q('UPDATE erp_retail_prices SET on_sale = false WHERE model_erp_id = $1', [inPJ('Blatt').id])
check([(await offered()).some(x => x.label === 'Trrbu II'), (await offered()).some(x => x.label === 'Blatt')], [true, false], 'as Marketing has it, at once')
await q("UPDATE erp_product_models SET name = 'Trrbu' WHERE erp_id = $1", [trrbu]); await q('UPDATE erp_retail_prices SET on_sale = true WHERE model_erp_id = $1', [inPJ('Blatt').id])
await refuses(boss('SELECT showroom_log_good_set($1, $2, false)', ['CKJ', trrbu]), /not on in Marketing/, '2990’s is not Carres’s')
await refuses(as('anon', '', 'SELECT showroom_log_good_set($1, $2, false)', ['PJ', trrbu]), /permission denied/, 'the managers’')
await refuses(as('authenticated', 'marketing.manage', "SELECT * FROM showroom_log_goods('PJ')"), /permission denied/, 'nobody’s to call')
check((await boss('SELECT showroom_log_admin()')).shops.map(x => x.slug), ['kelanajaya', '2990pj'], 'each by its name')
await refuses(boss("SELECT showroom_log_link_name('PJ', 'KelanaJaya')"), /another branch/, 'one name, one showroom')
for (const bad of ['a', 'p j', '-pj', 'x'.repeat(41), 'v/pj']) await refuses(boss('SELECT showroom_log_link_name($1, $2)', ['PJ', bad]), /Letters, numbers/, bad)
await boss("SELECT showroom_log_link_name('PJ', '2990petalingjaya')")
check([await guest('SELECT showroom_log_page($1)', ['2990pj']), (await guest('SELECT showroom_log_page($1)', ['2990petalingjaya'])).on], [{ on: false }, true], 'called otherwise: the old address is shut')
const next = { code: (await codes()).PJ }
check([next.code === link.code, await guest('SELECT showroom_log_page($1)', [link.code])], [false, { on: false }], 'a new link closes the old')
check([(await codes()).CKJ === KJ, (await guest('SELECT showroom_log_home($1, $2)', [KJ, C])).me], [true, 'Mayson'], '…and leaves the other showroom’s as it was')


// ── The form is a showroom's own ──
const now = async () => (await boss('SELECT showroom_log_admin()')).shops
const shopOf = async i => (await now()).find(x => x.id === i)
const kj = await shopOf('CKJ'), own = Object.fromEntries(kj.fields.map(x => [x.key, x]))
check([kj.fields.filter(x => !x.key.startsWith('why_')).length, kj.products.filter(p => !own.products.options.some(o => o.v === p.category)).map(p => p.name)], [15, []], 'the owner’s fifteen; every product under one of its categories')
const put = (f, more = {}, branch = 'CKJ') => boss('SELECT showroom_log_field_save($1, $2, $3)', [f?.id ?? null, branch, JSON.stringify({ ...(f ?? {}), ...more })])
await refuses(as('authenticated', 'marketing.view', "SELECT showroom_log_field_save(NULL, 'CKJ', '{}')"), /managers/, 'not everybody in Marketing')
for (const [f, more, re] of [[own.status, { options: own.status.options.slice(1) }, /renamed or hidden, not added/], [own.name, { label: 'phone' }, /already/], [own.products, { options: own.products.options.slice(1) }, /Sofa still has products/],
  [own.source, { options: [...own.source.options, { label: 'TikTok' }] }, /which source/], [null, { label: 'Budget', section: 'looking', kind: 'one', options: [] }, /1 to 100/], [null, { label: 'Budget', section: 'looking', kind: 'x' }, /Which type/]]) await refuses(put(f, more), re, String(re))
// What the reports read cannot be taken off, whatever is asked.
await put(own.sales, { active: false, must: false, label: 'Paid' })
await put(own.phone, { must: true })
await put(own.remarks, { active: false })
await put(own.status, { options: own.status.options.map(o => (o.v === 'not_buying' ? { ...o, label: 'Lost' } : o)) })
await put(own.source, { options: [...own.source.options.filter(o => o.v !== 'google'), { label: 'TikTok', as: 'organic' }] })
const budget = await put(null, { label: 'Budget', section: 'looking', kind: 'one', must: true, options: [{ label: 'Below RM 3,000' }, { label: 'Above' }] })
const rooms = await put(null, { label: 'Rooms', section: 'customer', kind: 'many', options: [{ label: 'Living' }, { label: 'Master' }] })
const lived = await put(null, { label: 'Moving in', section: 'sold', kind: 'date' })
const seen = await guest('SELECT showroom_log_home($1, $2)', [KJ, C]), on = Object.fromEntries(seen.fields.map(x => [x.key, x]))
check([on.sales.label, on.sales.must, on.phone.must, 'remarks' in on, on.status.options.at(-1), on.source.options.at(-1)], ['Paid', true, true, false, { v: 'not_buying', label: 'Lost' }, { v: 'TikTok', label: 'TikTok', as: 'organic' }], 'the form as it was set')
check((await shopOf('PJ')).fields.map(x => [x.label, x.must, x.active]).join(), 'Salesperson,true,true,Date,true,true,Name,false,true,Phone,false,true,New or repeat,true,true,Source,true,true,Brand,true,true,Products,true,true,Status,true,true,为什么还没买,true,true,为什么买,true,true,为什么不买,true,true,Purchase Date,true,true,Order No.,true,true,Item Purchase,true,true,Item Add On,false,true,Purchase Amount (RM),true,true,Remarks,false,true', '…and PJ’s as it was')
const kjv = { brand: 'Carress', extra: { [budget]: 'Above', [rooms]: ['Master', 'Living'], [lived]: today } }
await refuses(saveKJ(130, { ...kjv, phone: '' }), /phone number, please/, 'the phone must be given here now')
await refuses(saveKJ(130, { ...kjv, phone: '0155555130', extra: { [budget]: '' } }), /Budget, please/, 'theirs must be answered too')
await refuses(saveKJ(130, { ...kjv, phone: '0155555130', extra: { [budget]: 'Cheap' } }), /Budget: choose/, 'and by the list')
const kept = await saveKJ(130, { ...kjv, phone: '0155555130', source: 'TikTok', remarks: 'said' })
check([kept.source, kept.remarks, kept.extra, (await q('SELECT source FROM lead_visits WHERE id = $1', [id(130)]))[0].source], ['TikTok', '', { [budget]: 'Above', [rooms]: ['Living', 'Master'] }, 'organic'], 'their own source counted as Organic; nothing of a sale not made')
// Taken off, renamed: what was said stays, and is read by its new name.
const f2 = (await shopOf('CKJ')).fields, b2 = f2.find(x => x.id === budget)
check([b2.answered, f2.find(x => x.id === lived).answered], [true, false], 'which has answers')
await put(b2, { options: [{ v: 'Below RM 3,000', label: 'Small' }] })
check((await saveKJ(130, { ...kjv, phone: '0155555130', source: 'TikTok' })).extra[budget], 'Above', 'a choice taken off stays with its visit')
await put(b2, { active: false })
check((await saveKJ(130, { ...base, phone: '0155555130', brand: 'Carress', source: 'TikTok' })).extra[budget], 'Above', '…and a field taken off')
const field = async i => (await shopOf('CKJ')).fields.find(x => x.id === i)
// Deleted: off the form and the list, its answers kept, and back whole when it is wanted.
for (const i of [budget, own.name.id]) await boss('SELECT showroom_log_field_drop($1, $2)', ['CKJ', i])
check([(await field(budget)).gone, (await field(own.name.id)).gone, (await guest('SELECT showroom_log_home($1, $2)', [KJ, C])).fields.some(x => x.key === 'name')], [true, true, false], 'deleted, and could be brought back')
check((await saveKJ(130, { ...base, name: 'Nobody', phone: '0155555130', brand: 'Carress', source: 'TikTok' })).extra[budget], 'Above', 'its answers stay')
await put(own.name)
check([(await field(own.name.id)).gone, (await field(own.name.id)).active], [false, true], 'brought back')
for (const k of ['status', 'sales', 'products']) await refuses(boss('SELECT showroom_log_field_drop($1, $2)', ['CKJ', own[k].id]), /count by|hide it/, `${k} stays`)
// A choice hidden: not offered, and still read where it was said.
await put(own.brand, { options: own.brand.options.map((o, i) => (i ? { ...o, off: true } : o)) })
check((await saveKJ(131, { ...base, phone: '0155555131', brand: '' })).brand, 'Carress', 'one brand showing: it is that one')
await refuses(put(own.brand, { options: own.brand.options.map(o => ({ ...o, off: true })) }), /one choice showing/, 'not all of them')
await put(own.brand)
// The parts of the form.
const parts = async l => boss('SELECT showroom_log_sections_save($1, $2)', ['CKJ', JSON.stringify(l)])
const S = (await shopOf('CKJ')).sections
check(S.map(x => x.label), ['Visit', 'Customer', 'Looking for', 'Result', 'When they buy'], 'as they start')
await refuses(as('authenticated', 'marketing.view', "SELECT showroom_log_sections_save('CKJ', '[]')"), /managers/, 'not everybody in Marketing')
for (const [l, re] of [[S.slice(0, 4), /when they buy/], [S.slice(4), /one section/], [[...S, { label: ' visit ' }], /already/], [[...S, { label: ' ' }], /name for the section/]]) await refuses(parts(l), re, String(re))
await parts([S[1], { label: 'House' }, { ...S[0], label: 'Today' }, S[2], S[3], S[4]])
const T = (await shopOf('CKJ')).sections
check([T.map(x => x.label), T[2].v], [['Customer', 'House', 'Today', 'Looking for', 'Result', 'When they buy'], 'visit'], 'added, renamed, in order')
await put(own.remarks, { section: T[1].v }); await put({ ...(await field(rooms)) }, { section: T[1].v })
await refuses(put(own.sales, { section: T[1].v }), /Where on the form/, 'the amount is a sale’s')
await refuses(put(own.phone, { section: 'sold' }), /Where on the form/, 'the phone is not')
await parts(T.filter(x => x.label !== 'House'))
check([(await field(own.remarks.id)).section, (await field(rooms)).section, (await guest('SELECT showroom_log_home($1, $2)', [KJ, C])).sections.length, (await shopOf('PJ')).sections.length], ['customer', 'customer', 5, 5], 'a part deleted: its fields go to the one before')
// A salesperson and a product deleted.
const who = async n => (await shopOf('CKJ')).staff.find(x => x.name === n)
const hugo = (await who('Hugo')).id
await boss("SELECT showroom_log_staff_drop('CKJ', $1)", [hugo]); await boss("SELECT showroom_log_staff_drop('CKJ', $1)", [mayson])
check([await who('Hugo'), await who('Mayson'), (await q('SELECT id FROM showroom_log_staff WHERE id = ANY ($1)', [[hugo, mayson]])).length, (await q('SELECT sales_person FROM lead_visits WHERE id = $1', [id(130)]))[0].sales_person], [undefined, undefined, 1, 'Mayson'], 'gone from the list; their visits keep them')
await refuses(guest('SELECT showroom_log_home($1, $2)', [KJ, C]), /choose your name again/, 'and they are out')
check(await boss("SELECT showroom_log_staff_save(NULL, 'CKJ', 'mayson', true)"), mayson, 'added again: the same person')
for (const b of ['CKJ', 'PJ']) await boss("SELECT showroom_log_product_save(NULL, $1, '[Akemi] Mattress - OASIS', true, 'Mattress')", [b])
const ownOf = async b => (await shopOf(b)).products.filter(p => !p.label)
const lost = (await ownOf('PJ'))[0]
check([lost.name, (await ownOf('CKJ')).length], ['[Akemi] Mattress - OASIS', 1], 'Akemi’s are typed')
await boss("SELECT showroom_log_product_drop('PJ', $1)", [lost.id])
check((await ownOf('PJ')).length, 0, 'typed for that showroom alone')
const mine = (await ownOf('CKJ'))[0]
await boss("SELECT showroom_log_product_drop('PJ', $1)", [mine.id])
check((await ownOf('CKJ')).length, 1, 'another showroom’s is not touched')
await boss("SELECT showroom_log_product_drop('CKJ', $1)", [mine.id])
check((await shopOf('CKJ')).products.some(p => p.id === mine.id), false, 'a product deleted')
await boss('SELECT showroom_log_field_drop($1, $2)', ['CKJ', lived])
const order = (await shopOf('CKJ')).fields.map(x => x.id).reverse()
await boss('SELECT showroom_log_fields_order($1, $2)', ['CKJ', order])
check((await shopOf('CKJ')).fields.map(x => x.id), order, 'in the order they were put')
// Categories of its own.
await put(own.products, { options: [...own.products.options, { label: 'Rugs' }] })
await boss("SELECT showroom_log_product_save(NULL, 'CKJ', 'Round rug', true, 'Rugs')")
await refuses(boss("SELECT showroom_log_product_save(NULL, 'PJ', 'Round rug', true, 'Rugs')"), /Which category/, 'KJ’s category is not PJ’s')
check((await boss("SELECT showroom_log_customers('CKJ')")).some(x => x.id === id(130) && x.extra[budget] === 'Above'), true, 'the managers’ table')

// ── A new branch of a brand ──
const brands = (await boss('SELECT showroom_log_admin()')).brands
check(brands, [{ id: id(21), name: '2990s', outlets: [] }, { id: id(22), name: 'Carres', outlets: ['Carress Penang'] }], 'an outlet nobody logs for is offered')
const addShop = (brand, name, staff = [], to = 'own', perf = 'CAR') => boss('SELECT showroom_log_shop_add($1, $2, $3, $4, $5)', [brand, name, staff, to, perf])
await refuses(as('authenticated', 'marketing.view', 'SELECT showroom_log_shop_add($1, $2, $3, $4, $5)', [id(22), 'X', [], 'own', 'CAR']), /managers/, 'not everybody in Marketing')
await refuses(addShop(id(21), '2990s pj'), /already/, 'a name once')
await refuses(addShop(id(21), '2990s Petaling Jaya'), /another showroom/, 'an outlet once')
const reportOf = async i => (await q('SELECT name, erp_branch, outlet_ids FROM report_branches WHERE id = $1', [i]))[0]
const pen = await shopOf(await addShop(id(22), 'Carress Penang', [' Mei ', 'mei', 'Ben']))
check([pen.brand, pen.log, /^v-/.test(pen.code), pen.staff.map(x => x.name), pen.mayDrop, pen.fields.map(x => x.label), pen.products.filter(x => x.label).length], [id(22), 'link', true, ['Ben', 'Mei', 'Other'], true, (await shopOf('CKJ')).fields.filter(x => !x.gone).map(x => x.label), CARRES.length], 'its own link and people, the form its brand’s first showroom has')
check((await q('SELECT outlet_ids, brands FROM report_branches WHERE id = $1', [pen.id]))[0], { outlet_ids: [id(4)], brands: ['Carress', "2990's Mini", 'The Couch Factory', 'Akemi Sleep Studio'] }, 'the outlet Lead View has')
const open = await guest('SELECT showroom_log_page($1)', [pen.code]), mei = (await guest('SELECT showroom_log_sign_in($1, $2)', [pen.code, pen.staff[1].id])).token
check([open.shop.name, open.shop.house], ['Carress Penang', 'Carres'], 'its link opens')
await boss('SELECT showroom_log_shop_name($1, $2)', [pen.id, 'Carres Penang'])
const puc = await addShop(id(21), '2990s Puchong')
check((await shopOf(puc)).fields.filter(x => x.key.startsWith('why_')).map(x => [x.key, x.label, x.must]), (await shopOf('PJ')).fields.filter(x => x.key.startsWith('why_')).map(x => [x.key, x.label, x.must]), 'it asks why as its brand’s first does')
check((await q("SELECT brand_id, updated_by_name FROM lead_outlets WHERE name = '2990s Puchong'")), [{ brand_id: id(21), updated_by_name: 'Showroom Link' }], 'an outlet made with it')
await boss('SELECT showroom_log_shop_drop($1)', [puc])
check([await shopOf(puc), (await q("SELECT deleted_at IS NOT NULL gone FROM lead_outlets WHERE name = '2990s Puchong'"))[0].gone], [undefined, true], 'made by mistake: gone, and its outlet')
await guest('SELECT showroom_log_save($1, $2, $3, $4)', [pen.code, mei, id(140), JSON.stringify({ ...base, brand: 'Carress', phone: '0166666140', source: 'facebook' })])
await refuses(boss('SELECT showroom_log_shop_drop($1)', [pen.id]), /has visits/, 'one with visits')
await refuses(boss("SELECT showroom_log_shop_drop('PJ')"), /has visits/, 'nor the first two')
check((await reportOf(pen.id)).name, 'Carres Penang', 'its own line in Performance goes by the new name')
check([(await shopOf(pen.id)).name, (await q('SELECT outlet_id FROM lead_visits WHERE id = $1', [id(140)]))[0].outlet_id], ['Carres Penang', id(4)], 'renamed; its visits are its own')
// Which showroom of Performance counts them: chosen, changed, or none.
const connect = (s, to, brand = '') => boss('SELECT showroom_log_shop_connect($1, $2, $3)', [s, to, brand])
await refuses(as('authenticated', 'marketing.view', "SELECT showroom_log_shop_connect('PJ', '', '')"), /managers/, 'not everybody in Marketing')
await refuses(connect('CKJ', 'DC'), /no such branch/, 'a sales team is not a showroom')
await connect(pen.id, 'CKJ')
check([(await reportOf('CKJ')).outlet_ids, await reportOf(pen.id), (await shopOf(pen.id)).branch, (await shopOf('CKJ')).fields.length > 0], [[id(1), id(2), id(4)], undefined, 'CKJ', true], 'counted in Kelana Jaya, its own line gone')
check((await boss('SELECT showroom_log_customers($1)', ['CKJ'])).some(v => v.id === id(140)), false, 'the two showrooms’ customers stay apart')
await connect(pen.id, '')
check([(await reportOf('CKJ')).outlet_ids, (await shopOf(pen.id)).branch], [[id(1), id(2)], null], 'counted nowhere')
await connect(pen.id, 'own', '2990')
check(await reportOf(pen.id), { name: '2990s Carres Penang', erp_branch: 'Carres Penang', outlet_ids: [id(4)] }, 'a line of its own under another brand')
await q("UPDATE report_branches SET sheet_url = 'https://docs.google.com/spreadsheets/d/x' WHERE id = 'CKJ'")
await connect('CKJ', 'PJ')
await refuses(boss("SELECT showroom_log_shop_set('CKJ', 'sheet')"), /back to its own branch/, 'its sheet writes to its own')
await connect('CKJ', 'own')
check([(await reportOf('CKJ')).name, (await reportOf('CKJ')).outlet_ids, (await reportOf('PJ')).outlet_ids], ['Carress Kelana Jaya', [id(1), id(2)], [id(3)]], 'and back')
await boss("SELECT showroom_log_shop_set('CKJ', 'sheet')")
await refuses(connect('CKJ', 'PJ'), /Switch its link on first/, 'not while its visits come from the sheet')
await boss("SELECT showroom_log_shop_set('CKJ', 'link')")

// ── The sheet is gone through when something changed (20270102030000) ──
{
  const SEEN = '20270102030000_sheet_written_when_it_changes.sql'
  const body = async () => (await q("SELECT md5(prosrc) m FROM pg_proc WHERE oid = 'public.report_sheet_save(text, text, jsonb, text)'::regprocedure"))[0].m
  check(await body(), 'f5dbd8ad1ab9560215eaa51e6909c194', 'production’s own body before it')
  await db.exec(await file(SEEN))
  const made = await body()
  await db.exec(await file(SEEN))
  check([await body(), made === 'f5dbd8ad1ab9560215eaa51e6909c194'], [made, false], 'whole, twice')

  await boss("SELECT showroom_log_shop_set('PJ', 'sheet')")
  await q('DELETE FROM lead_visits WHERE outlet_id = $1', [id(3)])
  // The two walk-ins are the same to the letter: written in one read, they have no order between them, and the next may take one for the other.
  const walkIn = line({ phone: '', name: 'N/A', products: 'Sofa' })
  const rows = [line({ phone: '0166666661', name: 'Ah Meng' }), walkIn, walkIn, line({ phone: '0166666662', visitOn: 'soon' })]
  const whole = async (r = rows) => (await as('service_role', '', `SELECT report_sheet_save('cron', 'PJ', $1, NULL) r`, [JSON.stringify(r.map((p, i) => ({ line: i + 2, p })))]))[0].r
  // A row gone through is locked, and the lock's number stays on it: the same numbers after as before, and nobody went through them.
  const locks = async () => JSON.stringify(await q('SELECT id, xmax::text x, updated_at u FROM lead_visits WHERE outlet_id = $1 ORDER BY id', [id(3)]))
  const read = async r => { const before = await locks(), a = await whole(r); return [a.added, a.updated, a.unchanged, a.failed.length, (await locks()) === before ? 'passed by' : 'gone through'] }
  const branch = async () => (await q("SELECT sheet_synced_at s, sheet_sync_error e, sheet_seen ->> 'at' seen FROM report_branches WHERE id = 'PJ'"))[0]

  check([await read(), await read()], [[3, 0, 0, 1, 'gone through'], [0, 0, 3, 1, 'gone through']], 'written, then looked at once more')
  const said = await whole(), at = (await branch()).s
  check([await read(), await whole()], [[0, 0, 3, 1, 'passed by'], said], 'the same sheet: no row gone through, and the same answer, the row that is refused with its line')
  check((await branch()).s > at, true, 'and it says when it was last looked at')

  // One cell.
  const changed = [{ ...rows[0], remarks: 'wants it by March' }, ...rows.slice(1)]
  check([await read(changed), await read(changed), await read(changed)], [[0, 1, 2, 1, 'gone through'], [0, 0, 3, 1, 'gone through'], [0, 0, 3, 1, 'passed by']], 'one cell changed is written once')
  check((await q("SELECT remarks FROM lead_visits WHERE phone = '0166666661'"))[0].remarks, 'wants it by March', 'with its words')

  // What changes here and not in the sheet is seen at the very next read, as it was.
  const quiet = async what => check([await read(changed), await read(changed)].map(x => x[4]), ['gone through', 'passed by'], 'quiet again after ' + what)
  await q("UPDATE lead_visits SET remarks = 'by hand' WHERE phone = '0166666661'")
  check((await read(changed)).slice(0, 3), [0, 1, 2], 'corrected by hand: the sheet’s words again')
  await quiet('a correction')
  await q("UPDATE lead_visits SET deleted_at = now() WHERE phone = '0166666661'")
  check((await read(changed)).slice(0, 3), [1, 0, 2], 'deleted by hand: back')
  await quiet('a deletion')
  const whose = async () => (await q("SELECT contact_id FROM lead_visits WHERE phone = '0166666661' AND deleted_at IS NULL"))[0].contact_id
  await q("INSERT INTO lead_contacts VALUES ($1, '0155555555', false, now())", [id(61)])
  check((await read(changed))[4], 'passed by', 'somebody else’s phone in Lead View changes nothing')
  await q("INSERT INTO lead_contacts VALUES ($1, '0166666661', false, now() - interval '2 days')", [id(62)])
  check([(await read(changed)).slice(0, 3), await whose()], [[0, 1, 2], id(62)], 'the customer gives their phone in a chat: theirs at once')
  await quiet('a phone')
  await q("INSERT INTO lead_contacts VALUES ($1, '0166666661', false, now())", [id(63)])
  check([(await read(changed)).slice(0, 3), await whose()], [[0, 1, 2], id(63)], 'two chats with the phone: the one who wrote last')
  await quiet('a second chat')
  const later = [...changed, line({ phone: '0166666663', name: 'Of the link’s days', visitOn: ago(2) })]
  await q("UPDATE showroom_log_shops SET log = 'link', link_from = $1 WHERE id = 'PJ'", [ago(3)])
  check([await read(later), await read(later)].map(x => x.slice(0, 3)), [[0, 0, 4], [0, 0, 4]], 'on its link from a day: that day’s row is left')
  check((await read(later))[4], 'passed by', 'and passed by')
  await boss("SELECT showroom_log_shop_set('PJ', 'sheet')")
  check((await read(later)).slice(0, 3), [1, 0, 3], 'back on its sheet: the row comes, though the sheet is the same')
  check([await read(later), await read(later)].map(x => x[4]), ['gone through', 'passed by'], 'quiet again')

  // Once a day, after a failure, and for a person.
  await q("UPDATE report_branches SET sheet_seen = jsonb_set(sheet_seen, '{at}', to_jsonb(now() - interval '25 hours')) WHERE id = 'PJ'")
  check([await read(later), await read(later)], [[0, 0, 4, 1, 'gone through'], [0, 0, 4, 1, 'passed by']], 'whole once a day')
  await as('service_role', '', "SELECT report_sheet_save('cron', 'PJ', '[]', 'Google Sheets did not answer.')")
  check([(await branch()).e, await read(later), (await branch()).e], ['Google Sheets did not answer.', [0, 0, 4, 1, 'passed by'], ''], 'unreadable once, and read again: nothing was lost, so nothing to write')
  await db.exec(`CREATE FUNCTION trip() RETURNS trigger LANGUAGE plpgsql AS $t$ BEGIN RAISE EXCEPTION 'the database fell over'; END $t$; CREATE TRIGGER trip BEFORE INSERT ON lead_visits FOR EACH ROW EXECUTE FUNCTION trip()`)
  const more = [...later, line({ phone: '0166666664', name: 'Not kept yet' })]
  await refuses(whole(more), /fell over/, 'a save that fails')
  await db.exec('DROP TRIGGER trip ON lead_visits; DROP FUNCTION trip()')
  check([await read(more), await read(more), await read(more)].map(x => [x[0], x[4]]), [[1, 'gone through'], [0, 'gone through'], [0, 'passed by']], 'is made again at the next read')
  const person = async () => { const before = await locks(); await as('authenticated', 'leads.edit', `SELECT report_sheet_save(NULL, 'PJ', $1, NULL) r`, [JSON.stringify(more.map((p, i) => ({ line: i + 2, p })))]); return (await locks()) === before }
  check([await person(), (await branch()).seen, (await read(more))[4]], [false, null, 'gone through'], 'Sync now goes through every row, and so does the read after it')
  check((await q("SELECT prosecdef d, has_function_privilege('anon', oid, 'execute') n, has_function_privilege('authenticated', oid, 'execute') a FROM pg_proc WHERE oid = 'public.report_sheet_save(text, text, jsonb, text)'::regprocedure"))[0].d, true, 'made again as it was')
  await boss("SELECT showroom_log_shop_set('PJ', 'link')")
}

// ── A number tried is a number counted (20270103130010) ──
{
  const COUNTED = await file('20270103130010_showroom_link_numbers_counted.sql')
  link.code = (await codes()).PJ
  const PJS = async n => (await shopOf('PJ')).staff.find(x => x.name === n && x.active)?.id ?? await boss("SELECT showroom_log_staff_save($1, 'PJ', $2, true)", [(await shopOf('PJ')).staff.find(x => x.name === n)?.id ?? null, n])
  const [E, J] = [(await signIn(await PJS('Elvis'))).token, (await signIn(await PJS('James'))).token]
  await q('DELETE FROM lead_visits WHERE outlet_id = $1', [id(3)])
  // As it was: told when the guess is somebody's, as often as one asks; and a sheet's visit of another salesperson written over.
  await save(J, 4001, { name: 'Ms Secret', phone: '0127014721' })
  const guess = (n, token = E) => save(token, 4002, { name: 'x', phone: `0127${String(n).padStart(2, '0')}4721` })
  for (let n = 50; n < 70; n++) await guess(n)
  await refuses(guess(1), /already logged that day, by James/, 'before: the whole number of somebody the link shows by four digits')
  await q("INSERT INTO lead_visits (id, outlet_id, visit_on, name, phone, sales_person) VALUES ($1, $2, $3, 'Of the sheet', '0160000000', 'James')", [id(4003), id(3), today])
  await save(E, 4003, { name: 'Written over', phone: '0160000000' })
  check((await q('SELECT name, sales_person FROM lead_visits WHERE id = $1', [id(4003)]))[0], { name: 'Written over', sales_person: 'Elvis' }, 'before: and a colleague’s visit of the sheet')

  await db.exec(COUNTED); await db.exec(COUNTED)
  await refuses(as('anon', '', "SELECT showroom_log_number_counted('PJ')"), /permission denied/, 'the count is not the page’s')
  for (const r of ['anon', 'authenticated']) await refuses(as(r, 'marketing.manage', 'SELECT * FROM showroom_log_numbers'), /permission denied/, 'nor anybody’s to read')
  await q("UPDATE lead_visits SET name = 'Of the sheet', sales_person = 'James', staff_id = NULL WHERE id = $1", [id(4003)])
  await refuses(save(E, 4003, { name: 'Written over', phone: '0160000000' }), /not on your list/, 'a colleague’s visit of the sheet is not theirs')
  check([(await save(J, 4003, { name: 'Came back', phone: '•••• 0000' })).name, (await q('SELECT phone FROM lead_visits WHERE id = $1', [id(4003)]))[0].phone], ['Came back', '0160000000'], 'it is James’s, its number as it was')
  check((await guest('SELECT showroom_log_home($1, $2)', [link.code, J])).visits.map(v => v.id).sort(), [id(4001), id(4003)], 'and everybody’s list is what it was')

  // Forty in an hour, whatever they are and whoever asks; then the same words for one that is there and one that is not.
  const counted = async () => (await q("SELECT count(*)::int n FROM showroom_log_numbers WHERE branch = 'PJ'"))[0].n
  check(await counted(), 0, 'a number that stays, or is sent back as it was shown, is none')
  await refuses(save(E, 4004, { name: '', phone: '0127014721' }), /name, please/, 'a form that is not finished says so')
  await refuses(save(E, 4004, { name: '', phone: '0127994721' }), /name, please/, '…whatever the number is, and counts none')
  for (let n = 50; n < 90; n++) await guess(n)
  check(await counted(), 40, 'one each')
  const words = async n => { try { await guess(n); return 'saved' } catch (e) { return e.message } }
  check([await words(1), await words(91)], Array(2).fill('Too many phone numbers just now. Log the visit without one, and add it later.'), 'the next is told nothing: not whether it is there')
  await refuses(save(J, 4005, { name: 'y', phone: '0199999999' }), /Too many phone numbers/, 'by another name neither')
  check([(await save(J, 4005, { name: 'Without one', phone: '' })).name, (await save(E, 4002, { name: 'The same number', phone: '0127894721' })).name], ['Without one', 'The same number'], 'a visit without a number is logged as ever, and so is one whose number stays')
  await q("UPDATE showroom_log_numbers SET at = at - interval '61 minutes'")
  check((await save(J, 4005, { name: 'With it', phone: '0199999999' })).phone, '•••• 9999', 'an hour later again')
  await q("INSERT INTO showroom_log_numbers SELECT 'PJ', now() - interval '3 hours' FROM generate_series(1, 159)")
  await refuses(save(J, 4006, { name: 'z', phone: '0188888888' }), /Too many phone numbers/, 'two hundred in a day')
  await q("UPDATE showroom_log_numbers SET at = at - interval '1 day'")
  check([(await save(J, 4006, { name: 'z', phone: '0188888888' })).phone, await counted()], ['•••• 8888', 1], 'the next day again, and yesterday’s are gone')
  await q('DELETE FROM lead_visits WHERE outlet_id = $1', [id(3)])
  await q('DELETE FROM showroom_log_numbers WHERE true')
}

// ── The link's Calendar (20270107100000): the same bookings as Lead View's ──
{
  // What a booking stands on in Lead View, and the parts of 20270106100000 that keep one.
  await db.exec(`ALTER TABLE lead_contacts ADD COLUMN brand_id uuid, ADD COLUMN channel text DEFAULT 'messenger', ADD COLUMN name text DEFAULT '', ADD COLUMN ad_id text, ADD COLUMN source_ad text NOT NULL DEFAULT '', ADD COLUMN comment_ig boolean NOT NULL DEFAULT false,
      ADD COLUMN appt text DEFAULT 'unknown', ADD COLUMN shown text DEFAULT 'unknown', ADD COLUMN appt_at timestamptz, ADD COLUMN came_at timestamptz, ADD COLUMN closed_at timestamptz, ADD COLUMN lost_at timestamptz, ADD COLUMN lost_reason text DEFAULT '', ADD COLUMN stage_by_name text, ADD COLUMN updated_at timestamptz;
    CREATE TABLE lead_events (id bigserial, contact_id uuid, what text, actor_name text, actor_user uuid)`)
  const first = await file('20270106100000_lead_bookings.sql')
  await db.exec(first.slice(0, first.indexOf('-- ── 5. The status follows the booking')) + 'COMMIT;')
  await db.exec(await file('20270106100100_lead_bookings_no_show_keeps_its_place.sql'))
  const was = await saveIs(), NEW = await file('20270107100000_showroom_link_calendar.sql')
  await db.exec(NEW); await db.exec(NEW)
  check(await saveIs(), was, 'a visit is saved as it was: a page opened before goes on')
  await q("DELETE FROM lead_visits"); await q('DELETE FROM lead_contacts')

  link.code = (await codes()).PJ
  const personAt = async (b, n) => (await shopOf(b)).staff.find(x => x.name.toLowerCase() === n.toLowerCase() && x.active)?.id ?? await boss('SELECT showroom_log_staff_save($1, $2, $3, true)', [(await shopOf(b)).staff.find(x => x.name.toLowerCase() === n.toLowerCase())?.id ?? null, b, n])
  const PJS = { Elvis: await personAt('PJ', 'Elvis'), James: await personAt('PJ', 'James') }
  const E = (await signIn(PJS.Elvis)).token, J = (await signIn(PJS.James)).token, K = (await guest('SELECT showroom_log_sign_in($1, $2)', [KJ, await personAt('CKJ', 'Mayson')])).token
  const cal = (token = E, seen = null, code = link.code) => guest('SELECT showroom_log_calendar($1, $2, $3)', [code, token, seen])
  const came = (booking, visit, form, token = E) => guest('SELECT showroom_log_came($1, $2, $3, $4, $5)', [link.code, token, booking, visit, JSON.stringify({ ...base, name: 'Mdm Lee', ...form })])
  const say = (booking, state, token = E) => guest('SELECT showroom_log_booking_say($1, $2, $3, $4)', [link.code, token, booking, state])
  const add = (n, over = {}, token = E) => guest('SELECT showroom_log_book($1, $2, $3, $4)', [link.code, token, id(n), JSON.stringify({ start: at(1, '15:00'), name: 'Ms Ong', kinds: ['Mattress'], people: '2', note: '', phone: '', ...over })])
  const setCal = (on, adds, b = 'PJ') => boss('SELECT showroom_log_calendar_set($1, $2, $3)', [b, on, adds])
  const day = n => ago(-n), at = (n, t) => `${day(n)}T${t}:00+08:00`
  const chat = (n, phone, more = {}) => q('INSERT INTO lead_contacts (id, phone, name, brand_id, channel, ad_id, comment_ig) VALUES ($1, $2, $3, $4, $5, $6, $7)', [id(n), phone, more.name ?? 'Chat ' + n, more.brand ?? id(21), more.channel ?? 'messenger', more.ad ?? null, more.ig ?? false])
  // Put there as Lead View or the AI would have: a day of the past or this morning is not booked by anybody now.
  const booked = (n, start, { shop = 'PJ', chat: c = null, name = 'Mdm Lee', phone = '', by = 'cs', who = 'Wei Lam', state = 'booked', kinds = ['Sofa', 'Dining'], products = 'Sellat L-shape', note = '家里有猫，怕抓', people = 3 } = {}) =>
    q(`INSERT INTO lead_bookings (id, shop, starts_at, minutes, contact_id, name, phone, people, kinds, products, note, by_kind, by_name, state) VALUES ($1, $2, $3, 60, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`, [id(n), shop, start, c && id(c), name, phone, people, kinds, products, note, by, who, state])
  const kept = async n => (await q('SELECT state, visit_id, contact_id FROM lead_bookings WHERE id = $1', [id(n)]))[0]
  const visitsNow = async () => (await q('SELECT count(*)::int n FROM lead_visits WHERE deleted_at IS NULL'))[0].n

  // ── Off, until Marketing switches it on ──
  const homeOf = async () => (await guest('SELECT showroom_log_home($1, $2)', [link.code, E])).calendar
  check([await homeOf(), (await shopOf('PJ')).calendar, (await shopOf('PJ')).adds, (await shopOf('PJ')).taking], [false, false, false, false], 'not there until it is switched on')
  for (const no of [() => cal(), () => say(id(2001), 'no_show'), () => came(id(2001), id(3001), {}), () => add(2001)]) await refuses(no(), /not on this link/, '…whatever is asked')
  await refuses(as('authenticated', 'marketing.view', "SELECT showroom_log_calendar_set('PJ', true, true)"), /managers/, 'not everybody in Marketing')
  await refuses(as('anon', '', "SELECT showroom_log_calendar_set('PJ', true, true)"), /permission denied/, 'nor the link')
  await refuses(setCal(true, true, 'NOPE'), /No such showroom/, 'a showroom there is')
  await setCal(true, false)
  check([await homeOf(), (await shopOf('PJ')).calendar, (await shopOf('CKJ')).calendar], [true, true, false], 'on, a showroom at a time')
  for (const f of ["showroom_log_hide('a')", 'showroom_log_booking_json(NULL)', 'showroom_log_calendar_of(NULL)', "lead_booking_became(NULL, 'came', '')", "lead_booking_write(NULL, '{}', 'ai', '')"]) await refuses(as('anon', '', `SELECT ${f}`), /permission denied/, `${f} is not the page's`)
  for (const t of ['lead_bookings', 'lead_calendar_shops']) await refuses(as('anon', '', `SELECT * FROM ${t}`), /permission denied/, `${t} is nobody's to read`)
  await refuses(cal('nope'), /choose your name again/, 'a name picked only')
  await refuses(cal(E, null, KJ), /choose your name again/, 'a name of this showroom opens no other’s')
  await refuses(guest('SELECT showroom_log_calendar($1, $2)', [KJ, K]), /not on this link/, 'nor is the other’s on')

  // ── Nobody's number leaves the database ──
  const X = '••••'
  for (const [said, left] of [['call 012-345 6789 after lunch', `call ${X} after lunch`], ['0123456789', X], ['03-7877 1234', X], ['+60 12 345 6789', `+${X}`], ['60123456789', X], ['her no 011-1234 5678.', `her no ${X}.`], ['+65 8123 4567', `+${X}`], ['8123 4567', X], ['(012) 345-6789', `(${X}`], ['预算2990/3990', '预算2990/3990'], ['RM 12,999 - 15,999', 'RM 12,999 - 15,999'], ['2,990.00 to 3,990.00', '2,990.00 to 3,990.00'], ['1250-1750', '1250-1750'], ['2027-01-09 搬家', '2027-01-09 搬家'], ['012/3456789', X],
    ['012.345.6789', X], ['012–345 6789', X], ['12-345 6789', X], ['太太电话0123456789', `太太电话${X}`], ['太太电话012-345 6789', `太太电话${X}`], ['打给先生012 3456789谢谢', `打给先生${X}谢谢`], ['电话6012-345 6789', `电话${X}`], ['新加坡8123 4567', `新加坡${X}`], ['电话０１２－３４５６７８９', `电话${X}`],
    ['016 - 777 8899', X], ['012-3456789/019-8765432', X], ['012-3456789, 019-8765432', X], ['012-3456789 019-8765432', X], ['012\u00a0345\u00a06789', X], ['012\u2011345\u20116789', X], ['012、345、6789', X], ['O12-345 6789', `O${X}`], ['hp012-345 6789', `hp${X}`], ['IC 900101-14-5566', `IC ${X}`], ['身份证900101-14-5566', `身份证${X}`], ['900101 14 5566', X], ['900101145566', X], ['budget 3000-5000', 'budget 3000-5000'], ['RM 2,990 or 3,990', 'RM 2,990 or 3,990'], ['budget 8000-9000', 'budget 8000-9000'], ['预算8000-9000', '预算8000-9000'],
    ['180 x 200 cm, 2.4 m', '180 x 200 cm, 2.4 m'], ['房间 10x12，09-01-2027 搬家', '房间 10x12，09-01-2027 搬家'], ['09/01/2027 10am', '09/01/2027 10am'], ['3 pm, 2990 or 3990', '3 pm, 2990 or 3990'], ['SO-2611-011', 'SO-2611-011'],
    ['AM 9015, 9023', 'AM 9015, 9023'], ['DSL 8019/8022、8025', 'DSL 8019/8022、8025'], ["[Carress] TH 5086, [2990's] Sofa - Sellat", "[Carress] TH 5086, [2990's] Sofa - Sellat"], ['5576, 9079, 3 pax', '5576, 9079, 3 pax'],
    ['7877 1234, 7877 5678', X], ['03-7877 1234/5678', X], ['8123 4567/8123 4568', X], ['9015, 9023, 012-345 6789', X], ['9015 9023', X], ['', '']])
    check((await q('SELECT showroom_log_hide($1) h', [said]))[0].h, left, said)
  // Here a Chinese letter is none of a word; on production it is one, and a number right after it began no word and stayed (2 Jan 2027, found on a real Postgres with Unicode's letters).
  check(/\\[mMyY<>]/.test((await q("SELECT prosrc FROM pg_proc WHERE proname = 'showroom_log_hide'"))[0].prosrc), false, 'by digits alone, never by where a word begins')
  await chat(1001, '0123456789', { ad: '77' }); await chat(1002, '0177654321', { channel: 'instagram' }); await chat(1003, null, { channel: 'whatsapp' })
  await booked(2001, at(0, '00:00'), { chat: 1001, name: 'Mdm Lee 0123456789', note: '打给先生 012-777 8899', products: 'Sellat, ask 0123456789' })
  await booked(2002, at(1, '14:00'), { chat: 1002, name: 'Mr Tan', kinds: ['Mattress'], by: 'ai', who: '', people: null })
  await booked(2003, at(2, '11:00'), { chat: 1003, name: '60133334444' })
  await booked(2004, at(2, '11:00'), { name: 'Rang up', phone: '0133334444', by: 'showroom', who: 'James' })
  await booked(2005, at(1, '14:00'), { shop: 'CKJ', name: 'Of Kelana Jaya' })
  const c1 = await cal(), one = c1.list[0]
  check([c1.today, c1.days, c1.ahead, c1.adds, c1.places, c1.minutes, c1.week.length, c1.specials], [today, 14, 14, false, 5, 60, 7, []], 'the showroom’s own hours, and no adding while Lead View takes none')
  check(c1.list.map(x => [x.name, x.phone, x.by, x.byName, x.source, x.people]), [['Mdm Lee ••••', '•••• 6789', 'cs', 'Wei Lam', 'facebook', 3], ['Mr Tan', '•••• 4321', 'ai', '', 'instagram', null], ['••••', '', 'cs', 'Wei Lam', 'whatsapp', 3], ['Rang up', '•••• 4444', 'showroom', 'James', '', 3]], 'the whole showroom’s, by the time, and of no other; a number by its last four')
  check([one.note, one.products, one.kinds, one.state, one.logged], ['打给先生 ••••', 'Sellat, ask ••••', ['Sofa', 'Dining'], 'booked', ''], 'typed into a note or a product too')
  const bare = JSON.stringify(c1.list.map(({ id: _, start: __, ...x }) => x)) // eslint-disable-line @typescript-eslint/no-unused-vars
  check([/\d{5,}/.test(bare), Object.keys(one).sort().join()], [false, 'by,byName,id,kinds,logged,minutes,name,note,people,phone,products,source,start,state'], 'no number in the whole of it, no chat, and no story')
  check((await cal(J)).list.length, 4, 'a colleague sees the same')

  // ── Asked each minute ──
  check([await cal(E, c1.key), JSON.stringify(await cal(E, c1.key)).length < 20], [{ same: true }, true], 'nothing changed: so it says, and no more')
  await q("UPDATE lead_bookings SET people = 4 WHERE id = $1", [id(2002)])
  const c2 = await cal(E, c1.key)
  check([c2.list[1].people, c2.key !== c1.key], [4, true], 'something did: the whole of it')
  await q("UPDATE lead_contacts SET phone = '0188889999' WHERE id = $1", [id(1003)])
  check((await cal(E, c2.key)).list[2].phone, '•••• 9999', 'a number given in the chat meanwhile')

  // ── Which days ──
  await q('DELETE FROM lead_bookings')
  for (const [n, d, state] of [[2011, -1, 'booked'], [2012, -14, 'confirmed'], [2013, -15, 'booked'], [2014, -1, 'came'], [2015, -2, 'no_show'], [2016, -1, 'cancelled'], [2017, 0, 'cancelled'], [2018, 0, 'came'], [2019, 1, 'cancelled'], [2020, 14, 'booked'], [2021, 15, 'booked']]) await booked(n, at(d, '13:00'), { state })
  check((await cal()).list.map(x => x.id).sort(), [2011, 2012, 2017, 2018, 2020].map(id), 'from today two weeks on; before it what nobody has said anything of; a cancelled one on its day alone')

  // ── They came: the visit, its booking and the chat in one step ──
  await q('DELETE FROM lead_bookings')
  await booked(2031, at(0, '00:00'), { chat: 1001 }); await booked(2032, at(0, '00:00'), { chat: 1002, name: 'Mr Tan' }); await booked(2033, at(0, '00:00'), { name: 'Rang up', phone: '0133334444' }); await booked(2034, at(1, '14:00'), { name: 'Tomorrow' }); await booked(2035, at(0, '00:00'), { shop: 'CKJ', name: 'Of Kelana Jaya' })
  await refuses(came(id(2031), id(3001), { status: '' }), /Which status/, 'a form that is not finished')
  check([await kept(2031), await visitsNow()], [{ state: 'booked', visit_id: null, contact_id: id(1001) }, 0], 'keeps nothing, and says nothing of the booking')
  await refuses(came(id(2034), id(3001), { phone: '' }), /has not begun/, 'not before their day')
  await refuses(came(id(2035), id(3001), {}), /gone/, 'another showroom’s booking')
  check(await visitsNow(), 0, 'nor is a visit left behind by any of these')
  // The wife came; the husband's number, which is another chat's, goes on the visit.
  const lee = await came(id(2031), id(3001), { name: 'Mr Lee', phone: '0177654321' })
  check([lee.name, lee.phone, await kept(2031)], ['Mr Lee', '•••• 4321', { state: 'came', visit_id: id(3001), contact_id: id(1001) }], 'the visit is kept and the booking came')
  const chatOf = async n => (await q('SELECT contact_id FROM lead_visits WHERE id = $1', [id(n)]))[0].contact_id
  check(await chatOf(3001), id(1001), 'the visit is of the booking’s chat, not of whoever has that number')
  check((await q('SELECT shown, came_at IS NOT NULL came FROM lead_contacts WHERE id = $1', [id(1001)]))[0], { shown: 'came', came: true }, 'and the lead came')
  check((await q('SELECT what, actor_name FROM lead_events ORDER BY id DESC LIMIT 1'))[0], { what: 'Came to the showroom', actor_name: 'Elvis (showroom)' }, 'said by whoever logged it')
  check([(await came(id(2031), id(3001), { name: 'Mr Lee', phone: '0177654321' })).id, await visitsNow()], [id(3001), 1], 'the same press sent twice: one visit')
  await refuses(came(id(2031), id(3002), { phone: '' }, J), /logged already, by Elvis/, 'a colleague a moment later')
  check((await cal()).list.find(x => x.id === id(2031)).logged, 'Elvis', 'who logged it is there to read')
  // They come back and buy, by the form they always had; Lead View corrects it; the sheet's reader looks up the number.
  await save(E, 3001, { name: 'Mr Lee', phone: '•••• 4321', status: 'close_sales', purchaseOn: today, items: ["[2990's] Sofa - Kabbin"], sales: '2990', orderNo: 'SO-7' })
  check([await chatOf(3001), (await q('SELECT sales::int s, phone FROM lead_visits WHERE id = $1', [id(3001)]))[0]], [id(1001), { s: 2990, phone: '0177654321' }], 'still that chat’s when they buy')
  await as('authenticated', 'leads.edit', 'SELECT lead_save_visit($1, $2)', [id(3001), JSON.stringify({ outletId: id(3), visitOn: today, name: 'Mr Lee', phone: '0177654321', source: 'facebook', status: 'follow_up' })])
  check(await chatOf(3001), id(1001), '…and when Lead View changes it')
  // The number as the link shows it, sent back.
  await came(id(2032), id(3003), { name: 'Mr Tan', phone: '•••• 4321', visitOn: ago(1) })
  check((await q('SELECT phone, contact_id FROM lead_visits WHERE id = $1', [id(3003)]))[0], { phone: '0177654321', contact_id: id(1002) }, 'the whole number is kept, and never went out')
  await chat(1004, '0133334444')
  await came(id(2033), id(3004), { name: 'Rang up', phone: '•••• 4444' })
  check([await chatOf(3004), (await kept(2033)).contact_id], [id(1004), null], 'a booking of no chat leaves the visit as any other: its number finds one')

  // ── Logged first, and the booking thought of after ──
  await booked(2041, at(0, '00:00'), { chat: 1003, name: 'Ms Goh' }); await booked(2042, at(0, '00:00'), { name: 'No number yet' })
  await q("UPDATE lead_contacts SET phone = '0188889999' WHERE id = $1", [id(1003)])
  await save(J, 3011, { name: 'Ms Goh', phone: '0188889999' })
  const there = await came(id(2041), id(3012), { name: 'Ms Goh', phone: '•••• 9999' })
  check([there, (await kept(2041)).state, (await q('SELECT 1 FROM lead_visits WHERE id = $1', [id(3012)])).length], [{ there: true, by: 'James' }, 'booked', 0], 'asked whether it is that visit: no second one is made, and neither its name nor its id is told')
  check(await came(id(2042), id(3012), { name: 'Goh', phone: '018-888 9999' }), { there: true, by: 'James' }, 'the same of a number they were given just now')
  check([(await came(id(2041), id(3012), { name: 'Ms Goh', phone: '•••• 9999', same: 'true' })).by, await kept(2041)], ['James', { state: 'came', visit_id: id(3011), contact_id: id(1003) }], 'it is: the two are one')
  await refuses(came(id(2042), id(3013), { name: 'Goh', phone: '0188889999', same: 'true' }), /already logged that day, by James/, 'one visit is not two bookings’')
  check((await came(id(2042), id(3013), { name: 'Somebody else', phone: '', same: 'true' })).name, 'Somebody else', 'nobody has that number: a visit of its own')

  // ── Whether a number is somebody's is not told for nothing (the whole of it, behind the four the link shows) ──
  {
    await booked(2043, at(0, '00:00'), { name: 'Any' }); await booked(2044, at(1, '14:00'), { name: 'Tomorrow’s' }); await booked(2045, at(0, '00:00'), { name: 'Cancelled', state: 'cancelled' })
    await booked(2047, at(0, '00:00'), { name: 'Did not come', state: 'no_show' }); await booked(2048, at(0, '00:00'), { name: 'Came, says the office', state: 'came' })
    await save(J, 3017, { name: 'James’s, of no booking', phone: '0177776666' }); await save(E, 3018, { name: 'Elvis’s, of no booking', phone: '' })
    const says = async (booking, form) => { try { return JSON.stringify(await came(id(booking), id(3020), form)) } catch (e) { return e.message } }
    const counted = async () => (await q("SELECT count(*)::int n FROM showroom_log_numbers WHERE branch = 'PJ'"))[0].n, n0 = await counted()
    // Every booking with every visit, somebody's number and nobody's with the same four at the end, each call taken back: the same words, or a visit for everybody to see and a number counted.
    const asks = async (booking, visit, form) => {
      await db.exec("BEGIN; SET LOCAL test.uid = ''; SET LOCAL test.can = ''; SET LOCAL ROLE anon")
      let r
      try { r = [JSON.stringify(await q('SELECT showroom_log_came($1, $2, $3, $4, $5) x', [link.code, E, id(booking), id(visit), JSON.stringify({ ...base, name: 'x', ...form })]))]; await db.exec('RESET ROLE'); r.push(await counted() > n0) } catch (e) { r = [e.message, false] }
      await db.exec('ROLLBACK')
      return r
    }
    const told = []
    for (const booking of [2041, 2042, 2043, 2044, 2045, 2047, 2048]) for (const visit of [3011, 3013, 3017, 3018, 3019]) for (const form of [{}, { same: 'true' }, { name: '' }, { status: '' }]) for (const [theirs, nobodys] of [['0177776666', '0170006666'], ['0188889999', '0180009999']]) {
      const yes = await asks(booking, visit, { ...form, phone: theirs }), no = await asks(booking, visit, { ...form, phone: nobodys })
      if (yes[0] !== no[0] && !no[1]) told.push([booking, visit, form, yes[0].slice(0, 60), no[0].slice(0, 60)])
    }
    check(told, [], 'whose a number is, told and nothing left behind')
    await came(id(2043), id(3019), { name: 'A wrong guess', phone: '0180009999' })
    check([await counted() - n0, (await kept(2043)).state], [1, 'came'], 'a finished one that is wrong is a visit for everybody to see, and a number counted')
    await q("INSERT INTO showroom_log_numbers SELECT 'PJ' FROM generate_series(1, 40)")
    await booked(2046, at(0, '00:00'), { name: 'After forty' })
    check([await says(2046, { phone: '0188889999' }), await says(2046, { phone: '0180001234' })], Array(2).fill('Too many phone numbers just now. Log the visit without one, and add it later.'), 'after forty nobody is told anything')
    await q('DELETE FROM showroom_log_numbers WHERE true')
  }

  // ── Did not come; taken back; cancelled ──
  await booked(2051, at(0, '00:00'), { chat: 1004, name: 'Mr Ng' }); await booked(2052, at(1, '14:00'), { name: 'Later' }); await booked(2053, at(1, '15:00'), { name: 'Mine', by: 'showroom', who: 'Elvis' })
  await refuses(say(id(2052), 'no_show'), /not their time yet/, 'nobody is late before their time')
  check([(await say(id(2051), 'no_show')).state, (await kept(2051)).state, (await q('SELECT shown FROM lead_contacts WHERE id = $1', [id(1004)]))[0].shown], ['no_show', 'no_show', 'no_show'], 'did not come')
  check((await say(id(2051), 'booked')).state, 'booked', 'pressed by mistake: taken back')
  await say(id(2051), 'no_show')
  await came(id(2051), id(3021), { name: 'Mr Ng', phone: '' })
  check((await kept(2051)).state, 'came', 'came after all, an hour late')
  for (const state of ['came', 'moved', 'x', null]) await refuses(say(id(2052), state), /cannot be said here/, `${state} is not said by this door`)
  await refuses(say(id(2051), 'booked'), /cannot be said here/, 'nor is a visit that is logged taken back')
  await booked(2054, at(0, '00:00'), { name: 'Came, says the office', state: 'came' })
  await refuses(say(id(2054), 'no_show'), /has said that they came/, 'nor what the office saw')
  check((await cal()).list.find(x => x.id === id(2054)).logged, '', 'its visit is still to be logged')
  await q("UPDATE lead_visits SET sales_person = '' WHERE id = $1", [id(3021)])
  check((await cal()).list.find(x => x.id === id(2051)).logged, 'the showroom', 'a logged one says so, whoever’s name went')
  await refuses(say(id(2052), 'cancelled'), /Only a booking the showroom added/, 'what a colleague in the office booked is theirs to cancel')
  await refuses(say(id(2035), 'no_show'), /gone/, 'another showroom’s')
  check([(await say(id(2053), 'cancelled', J)).state, (await say(id(2052), 'booked')).state], ['cancelled', 'booked'], 'one the showroom added')
  await refuses(say(id(2053), 'booked'), /cannot be said here/, 'cancelled is cancelled: it is added again')

  // ── Lead View, of a visit the showroom logged ──
  for (const state of ['booked', 'no_show', 'cancelled']) await refuses(q('SELECT lead_booking_became($1, $2, $3)', [id(2031), state, 'Wei Lam']), /The showroom logged this visit/, `${state}: not while the visit is there`)
  check((await q('SELECT (lead_booking_json(b)) ->> $2 l FROM lead_bookings b WHERE id = $1', [id(2031), 'logged']))[0].l, 'true', 'its card knows')
  await as('authenticated', 'leads.edit', 'SELECT lead_delete_visit($1)', [id(3001)])
  check([await kept(2031), (await q('SELECT shown, came_at FROM lead_contacts WHERE id = $1', [id(1001)]))[0]], [{ state: 'booked', visit_id: null, contact_id: id(1001) }, { shown: 'unknown', came_at: null }], 'the visit deleted: nobody has said anything of the booking')
  check((await came(id(2031), id(3022), { phone: '' })).name, 'Mdm Lee', 'and it can be said again')
  await q('DELETE FROM lead_contacts WHERE id = $1', [id(1001)])
  check([await chatOf(3022), (await kept(2031)).contact_id], [null, null], 'a chat deleted leaves neither pointing at it')

  // ── The showroom adds one ──
  await refuses(add(2061), /not added on this link/, 'looking is one thing, adding another')
  await setCal(true, true)
  check((await cal()).adds, false, 'not while Lead View takes no bookings for it')
  await refuses(add(2061), /takes no bookings/, '…asked straight either')
  await q("UPDATE lead_calendar_shops SET taking = true WHERE shop = 'PJ'")
  check((await cal()).adds, true, 'now it is')
  await q("UPDATE lead_calendar_shops SET days = 5 WHERE shop = 'PJ'")
  check([(await cal()).days, (await cal()).ahead], [14, 5], 'booked less far ahead: whoever is booked beyond it is still seen')
  await q("UPDATE lead_calendar_shops SET days = 14 WHERE shop = 'PJ'")
  for (const [over, re] of [[{ kinds: [] }, /come to see/], [{ name: ' ' }, /name, please/], [{ start: '' }, /day and a time/], [{ start: at(1, '15:20') }, /no booking at that time/], [{ start: at(15, '15:00') }, /next 14 days/], [{ start: at(-1, '15:00') }, /has passed/], [{ phone: '12345' }, /not complete/], [{ people: '99' }, /1 to 30/]])
    await refuses(add(2061, over), re, JSON.stringify(over))
  const ong = await add(2061, { phone: '012-999 8877', note: '房间小，怕放不下 King', contactId: id(1002), shop: 'CKJ', brandId: id(22) })
  check([ong.by, ong.byName, ong.phone, ong.state, ong.kinds], ['showroom', 'Elvis', '•••• 8877', 'booked', ['Mattress']], 'added, by name')
  check((await q('SELECT shop, contact_id, brand_id, phone FROM lead_bookings WHERE id = $1', [id(2061)]))[0], { shop: 'PJ', contact_id: null, brand_id: id(21), phone: '0129998877' }, 'of this showroom and of no chat, whatever is sent along; the whole number is the office’s to read')
  check([(await add(2061)).name, (await q("SELECT count(*)::int n FROM lead_bookings WHERE name = 'Ms Ong'"))[0].n], ['Ms Ong', 1], 'sent twice: once')
  await refuses(add(2052), /gone/, 'an id of somebody else’s booking changes nothing of it')
  for (const n of [2062, 2063, 2064, 2065]) await add(n, { name: 'Party ' + n })
  await refuses(add(2066, { name: 'The sixth' }), /full at/, 'the sixth party of an hour')
  for (const n of [2067, 2068, 2069, 2070]) await add(n, { name: 'Party ' + n, start: at(2, '12:00') }, J)
  await refuses(add(2072, { start: at(3, '12:00') }), /Too many/, 'eleven within the hour')
  await q("UPDATE lead_bookings SET created_at = now() - interval '2 hours' WHERE by_kind = 'showroom'")
  check((await add(2072, { start: at(3, '12:00') })).state, 'booked', 'and an hour later again')
  await q("UPDATE lead_bookings SET created_at = now() - interval '3 hours' WHERE by_kind = 'showroom'")
  await q("INSERT INTO lead_bookings (id, shop, starts_at, minutes, name, kinds, by_kind, created_at) SELECT gen_random_uuid(), 'PJ', $1, 60, 'x', '{Sofa}', 'showroom', now() - interval '5 hours' FROM generate_series(1, 20)", [at(9, '12:00')])
  await refuses(add(2073, { start: at(4, '12:00') }), /Too many/, 'thirty in a day')

  // ── A branch with bookings stays; practice; a link that is closed ──
  const s9 = await addShop(id(21), '2990s Rawang')
  check((await shopOf(s9)).mayDrop, true, 'a new branch may be deleted')
  await booked(2081, at(1, '12:00'), { shop: s9 })
  check((await shopOf(s9)).mayDrop, false, 'not with somebody booked to it')
  await refuses(boss('SELECT showroom_log_shop_drop($1)', [s9]), /has visits/, '…asked straight either')
  await q("UPDATE showroom_log_shops SET link_from = $1::date + 1 WHERE id = 'PJ'", [today])
  check(await homeOf(), false, 'before its first day there is no calendar on it')
  for (const no of [() => cal(), () => say(id(2052), 'no_show'), () => came(id(2052), id(3031), {}), () => add(2091)]) await refuses(no(), /not on this link/, 'practice touches no real booking')
  await q("UPDATE showroom_log_shops SET link_from = $1::date WHERE id = 'PJ'", [ago(30)])
  await boss("SELECT showroom_log_shop_set('PJ', 'sheet')")
  await refuses(cal(), /closed/, 'the link switched off takes it along')
  await boss("SELECT showroom_log_shop_set('PJ', 'link')")
  await setCal(false, true)
  await refuses(cal(), /not on this link/, 'and its own switch')
}

console.log(`showroom visit link: ${checks} checks passed`)
