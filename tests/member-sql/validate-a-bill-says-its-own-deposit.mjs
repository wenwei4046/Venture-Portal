// Local PostgreSQL regression for 20261226030000 (2026-12-26 — the user, of The Conts' and Dream Crafter's orders: "only when pay the
// first bacth payment set in erp , then only payout"): a bill whose own ERP says whether its first payment is in waits for that answer;
// every other bill waits for the scheme's share of its total, exactly as before. The migration runs VERBATIM, twice, on production's own
// four functions (a-bill-says-its-own-deposit-production.sql, md5-checked). Then 20261226101000 on top, VERBATIM, twice (the same day —
// "once got sales order, then consider sales"): an order of The Conts ERP is a sale of the Revenue app's from the day it is signed, at its
// total now; Comm Cal's list, and every bill of Fair's, are as they were. Then 20270108140000 on top, VERBATIM, twice (2027-01-02 — the
// user, of a solo fair over seven days: its week 1, its week 2): in both books a bill of such a fair is in the week it was sold in.
// No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const n = v => (v === null || v === undefined ? null : Number(v))
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const text = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r/g, '')

const FAIR = id(1), IR = id(2), FAIR_SCHEME = id(3), IR_SCHEME = id(4), ADA = id(11), BEN = id(12)
await db.exec(`
  CREATE TABLE hr_staff_costs (id uuid PRIMARY KEY, employee_name text, employee_code text, title_id uuid);
  CREATE TABLE titles (id uuid PRIMARY KEY, is_department_head boolean NOT NULL DEFAULT false);
  CREATE TABLE comm_schemes (id uuid PRIMARY KEY, sub_department_id uuid, is_active boolean NOT NULL DEFAULT true, effective_from date NOT NULL DEFAULT '2026-01-01', enable_kpi boolean NOT NULL DEFAULT false,
    enable_margin_penalty boolean NOT NULL DEFAULT false, margin_penalty_from date, deposit_threshold_pct numeric, revenue_cost_divisor numeric);
  CREATE TABLE comm_brands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid, code text, own_scheme boolean NOT NULL DEFAULT false, is_active boolean NOT NULL DEFAULT true);
  CREATE TABLE comm_margin_bands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid, brand_id uuid, kind text, margin_pct numeric, commission_multiplier numeric, sort_order integer);
  CREATE TABLE comm_kpi_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid, brand_id uuid);
  CREATE TABLE comm_item_groups (scheme_id uuid, item_group text, commissionable boolean);
  CREATE TABLE comm_cost_ratios (scheme_id uuid, product_code text, ratio numeric);
  CREATE TABLE comm_cost_ratio_brands (scheme_id uuid, product_code text, brand_code text, ratio numeric);
  CREATE TABLE comm_brand_cost_ratios (scheme_id uuid, brand_code text, ratio numeric);
  CREATE TABLE comm_venues (venue_key text PRIMARY KEY, canonical_key text, display_name text);
  CREATE TABLE comm_venue_events (id uuid PRIMARY KEY, venue_key text, period_month date, start_date date, end_date date, organiser_id uuid, erp_organiser_text text);
  CREATE TABLE comm_organisers (id uuid PRIMARY KEY, name text);
  CREATE TABLE erp_feed_settings (sub_department_id uuid PRIMARY KEY, min_order_date date);
  CREATE TABLE sales_import_batches (id uuid PRIMARY KEY, sub_department_id uuid, period_month date, status text);
  CREATE TABLE sales_orders (id uuid PRIMARY KEY, batch_id uuid, source text NOT NULL, order_no text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), order_date date NOT NULL, event_date date, period_month date NOT NULL,
    customer_name text, debtor_code text, venue text, location text, brand_code text, order_total numeric NOT NULL, balance numeric, paid_amount numeric GENERATED ALWAYS AS (order_total - COALESCE(balance, 0)) STORED,
    cancelled boolean NOT NULL DEFAULT false, excluded_reason text, erp_status text, erp_on_hold boolean NOT NULL DEFAULT false, sequence_in_day integer, staff_id uuid, agent_name text, manual_margin_pct numeric,
    fair_event_id uuid, fair_source text, raw jsonb, bill_ref text);
  CREATE TABLE sales_order_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid, line_no integer, product_code text, product_name text, item_group text, brand_code text, qty numeric NOT NULL DEFAULT 1,
    line_amount numeric, cost_amount numeric, option_charge_amount numeric);
  CREATE TABLE sales_order_comm_ratios (order_id uuid PRIMARY KEY, ratio numeric, set_by_name text, set_at timestamptz, note text);
  CREATE TABLE comm_order_releases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_no text, sub_department_id uuid);
  CREATE TABLE comm_salesperson_closes (staff_id uuid, sub_department_id uuid, period_month date, reopened_at timestamptz, penalised_orders jsonb, order_ids uuid[]);
  CREATE TABLE comm_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid, sub_department_id uuid, period_month date, status text, penalised_orders jsonb);
  CREATE FUNCTION comm_first_paid_month(uuid) RETURNS date LANGUAGE sql STABLE AS $$ SELECT '2026-10-01'::date $$;
  CREATE FUNCTION comm_kpi_hits(uuid, uuid[], date) RETURNS TABLE (order_id uuid, line_id uuid, item_id uuid, qty numeric, unit_amount numeric) LANGUAGE sql STABLE AS $$ SELECT null::uuid, null::uuid, null::uuid, null::numeric, null::numeric WHERE false $$;
  CREATE FUNCTION comm_kpi_hits_charged(uuid, uuid[], date) RETURNS TABLE (order_id uuid, line_id uuid, item_id uuid, qty numeric, unit_amount numeric, charge numeric) LANGUAGE sql STABLE AS $$ SELECT null::uuid, null::uuid, null::uuid, null::numeric, null::numeric, null::numeric WHERE false $$;
  CREATE FUNCTION sales_order_gwp_free(uuid[]) RETURNS TABLE (line_id uuid, free_qty numeric) LANGUAGE sql STABLE AS $$ SELECT null::uuid, null::numeric WHERE false $$;
  CREATE FUNCTION sales_order_parts(p uuid[]) RETURNS TABLE (order_id uuid, staff_id uuid, part numeric, owner_staff_id uuid) LANGUAGE sql STABLE AS $$ SELECT id, staff_id, 1::numeric, staff_id FROM sales_orders WHERE id = ANY (p) $$;
  CREATE FUNCTION sales_order_old_bill(text, date, date, date) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT false $$;
  CREATE FUNCTION member_erp_brand_weeks(uuid, uuid) RETURNS TABLE (week date, brand text) LANGUAGE sql STABLE AS $$ SELECT null::date, null::text WHERE false $$;
  CREATE FUNCTION erp_sync_brand_code(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT upper(btrim($1)) $$;
  CREATE FUNCTION member_insight_window(p_from text, p_until text) RETURNS daterange LANGUAGE sql IMMUTABLE AS $$ SELECT daterange(to_date(p_from || '-01', 'YYYY-MM-DD'), (to_date(p_until || '-01', 'YYYY-MM-DD') + interval '1 month')::date) $$;
  CREATE FUNCTION member_principal_department_scheme(uuid) RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT id FROM comm_schemes WHERE sub_department_id = $1 AND is_active LIMIT 1 $$;
  CREATE FUNCTION venue_key(text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lower(btrim($1)) $$;
  CREATE FUNCTION ref_no(sales_orders) RETURNS text LANGUAGE sql STABLE AS $$ SELECT $1.debtor_code $$;
  CREATE FUNCTION paper_no(sales_orders) RETURNS text LANGUAGE sql STABLE AS $$ SELECT lower($1.debtor_code) $$;
`)
const FNS = ['member_order_book_for_staff', 'member_order_facts_with_old_bills', 'member_principal_department_order_book', 'revenue_month_orders']
const bodies = () => q('SELECT proname, md5(prosrc) AS md5 FROM pg_proc WHERE proname = ANY ($1) ORDER BY 1', [FNS])
for (const block of (await text('./a-bill-says-its-own-deposit-production.sql')).split(/\n(?=-- [a-z_]+\()/).slice(1)) await db.exec(block)
check(await bodies(), [{ proname: FNS[0], md5: '619d829993d8b85c69c62a256ccb6597' }, { proname: FNS[1], md5: 'f24cb787bcd0dcb51c1fb8fb8d2a3bb0' }, { proname: FNS[2], md5: 'e4c1d75c323fafe0376733774e7c0249' },
  { proname: FNS[3], md5: 'e0eed935cedfa92e6bf5436fad2f49a5' }], 'production’s bodies, as the migration was written from')

// Fair asks 30% of the total; IR asks nothing. [number, sub-department, month, total, paid, released]
const BILLS = [
  ['F-IN', 'fair', '2026-10-01', 1000, 300], ['F-SHORT', 'fair', '2026-10-01', 1000, 299.99], ['F-NOTHING', 'fair', '2026-10-01', 0, 0], ['F-CREDIT', 'fair', '2026-10-01', -500, 0],
  ['F-PAID-OUT', 'fair', '2026-10-01', 1000, 0, true], ['F-BEFORE', 'fair', '2026-09-01', 1000, 0],
  ['C-PART', 'ir', '2026-10-01', 1000, 100], ['C-FINANCE', 'ir', '2026-10-01', 1000, 300], ['C-IN', 'ir', '2026-10-01', 1000, 300], ['C-NO-TERMS', 'ir', '2026-10-01', 1000, 900], ['C-ALL-IN', 'ir', '2026-10-01', 1000, 1000],
  ['C-PAID-OUT', 'ir', '2026-10-01', 1000, 100, true], ['C-BY-HAND', 'ir', '2026-10-01', 1000, 0],
]
const at = { fair: { sub: FAIR, scheme: FAIR_SCHEME, staff: ADA, source: 'erp_sync' }, ir: { sub: IR, scheme: IR_SCHEME, staff: BEN, source: 'conts_erp' } }
await db.exec(`
  INSERT INTO hr_staff_costs VALUES ('${ADA}', 'ADA', 'HV1', null), ('${BEN}', 'BEN', 'HV2', null);
  INSERT INTO comm_schemes (id, sub_department_id, deposit_threshold_pct, revenue_cost_divisor) VALUES ('${FAIR_SCHEME}', '${FAIR}', 0.3, 0.7), ('${IR_SCHEME}', '${IR}', null, 1);
  INSERT INTO comm_item_groups VALUES ('${FAIR_SCHEME}', 'MATTRESS', true), ('${IR_SCHEME}', 'MATTRESS', true);
  INSERT INTO sales_import_batches VALUES ('${id(21)}', '${FAIR}', '2026-10-01', 'committed'), ('${id(22)}', '${FAIR}', '2026-09-01', 'committed'), ('${id(23)}', '${IR}', '2026-10-01', 'committed');
`)
for (const [i, [no, sub, month, total, paid, released]] of BILLS.entries()) {
  const batch = sub === 'ir' ? id(23) : month === '2026-09-01' ? id(22) : id(21)
  await q(`INSERT INTO sales_orders (id, batch_id, source, order_no, order_date, event_date, period_month, brand_code, order_total, balance, staff_id, agent_name) VALUES ($1, $2, $3, $4, $5::date + 4, $5::date + 4, $5, 'AKEMI', $6, $7, $8, 'X')`,
    [id(100 + i), batch, at[sub].source, no, month, total, total - paid, at[sub].staff])
  await q(`INSERT INTO sales_order_lines (order_id, line_no, product_code, product_name, item_group, brand_code, line_amount, cost_amount) VALUES ($1, 1, 'M', 'Mattress', 'MATTRESS', 'AKEMI', $2, $3)`, [id(100 + i), total, total / 2])
  if (released) await q('INSERT INTO comm_order_releases (order_no, sub_department_id) VALUES ($1, $2)', [no, at[sub].sub])
}

/** Every bill as the four functions answer it: [what it needs, is it in] on Comm Cal's list, and in the Revenue app's two books. */
const answers = async () => {
  const out = {}
  for (const sub of ['fair', 'ir']) {
    const { sub: subId, scheme, staff } = at[sub]
    const listed = [...await q('SELECT order_no, deposit_required, deposit_met FROM revenue_month_orders($1, $2)', [subId, '2026-10-01']), ...await q('SELECT order_no, deposit_required, deposit_met FROM revenue_month_orders($1, $2)', [subId, '2026-09-01'])]
    const facts = new Map((await q('SELECT order_no, cleared FROM member_order_facts_with_old_bills($1, null, null)', [scheme])).map(r => [r.order_no, r.cleared]))
    const book = (await one('SELECT member_order_book_for_staff($1, $2, $3, $4)', [staff, scheme, '2026-09-01', '2026-11-01'])).orders
    const whole = (await one('SELECT member_principal_department_order_book($1, $2, $3)', [subId, '2026-09', '2026-10'])).orders
    for (const r of listed) {
      const mine = book.find(o => o.number === r.order_no), all = whole.find(o => o.number === r.order_no)
      out[r.order_no] = { list: [n(r.deposit_required), r.deposit_met], facts: facts.get(r.order_no), book: [n(mine.depositNeeded), mine.cleared], whole: [n(all.depositNeeded), all.cleared] }
    }
  }
  return out
}
const same = (needed, met, cleared = met) => ({ list: [needed, met], facts: cleared, book: [needed, cleared], whole: [needed, cleared] })
const before = await answers()
check(Object.keys(before).length, BILLS.length, 'every bill is answered for')
check([before['F-IN'], before['F-SHORT'], before['F-PAID-OUT'], before['C-PART']], [same(300, true), same(300, false), same(300, false, true), same(null, true)], 'as it was: Fair by its 30%, IR by nothing')

const sql = await text('../../supabase/migrations/20261226030000_a_bill_says_its_own_deposit.sql')
await db.exec(sql)
const after = await bodies()
await db.exec(sql)
check(await bodies(), after, 'run again, it changes nothing')
check(await answers(), before, 'with no answer of its own, no bill moves: Fair’s, and any other’s')

const say = (no, reached, needed) => q('UPDATE sales_orders SET deposit_reached = $2, deposit_needed = $3 WHERE order_no = $1', [no, reached, needed])
await say('C-PART', false, 300); await say('C-FINANCE', false, 300); await say('C-IN', true, 300); await say('C-NO-TERMS', false, null); await say('C-ALL-IN', true, null); await say('C-PAID-OUT', false, 300)
const now = await answers()
check(now['C-PART'], same(300, false), 'part of the first payment in: it waits, and for how much')
check(now['C-FINANCE'], same(300, false), 'all of it recorded, but its ERP does not say it is in: it still waits')
check(now['C-IN'], same(300, true), 'in: cleared')
check([now['C-NO-TERMS'], now['C-ALL-IN']], [same(null, false), same(null, true)], 'no terms in its ERP: waits, for nobody knows how much, until all of it is in')
check(now['C-PAID-OUT'], same(300, false, true), 'paid out already: cleared in the app, whatever its ERP says since')
check([now['C-BY-HAND'], Object.fromEntries(Object.entries(now).filter(([no]) => no.startsWith('F-')))], [same(null, true), Object.fromEntries(Object.entries(before).filter(([no]) => no.startsWith('F-')))], 'the bills with no answer of their own are as they were')
await q('UPDATE comm_schemes SET deposit_threshold_pct = 0.5 WHERE id = $1', [IR_SCHEME])
const asked = await answers()
check([asked['C-IN'], asked['C-NO-TERMS'], asked['C-BY-HAND']], [same(300, true), same(null, false), same(500, false)], 'a share asked by the scheme too: its own answer still stands, and the rest follow the share')

// ── 20261226101000: a signed order is a sale ─────────────────────────────────
await q('UPDATE comm_schemes SET deposit_threshold_pct = null WHERE id = $1', [IR_SCHEME])
await db.exec('ALTER TABLE sales_orders ADD COLUMN standing jsonb')  // 20261226080000's
const FACTS = 'member_order_facts_with_old_bills', factsMd5 = async () => (await bodies()).find(r => r.proname === FACTS).md5
check(await factsMd5(), '0ae8b32e6872580aaf47c309856d7fd6', 'the one it changes is production’s, 2026-12-26')
const sales = async scheme => Object.fromEntries((await q(`SELECT order_no, cleared, revenue::text, goods_revenue::text, full_revenue::text, margin_pct::text, no_sales_cost::text FROM ${FACTS}($1, null, null) ORDER BY 1`, [scheme])).map(({ order_no, ...r }) => [order_no, r]))
const fair = await sales(FAIR_SCHEME), conts = await sales(IR_SCHEME), lists = await answers()
const signed = await text('../../supabase/migrations/20261226101000_a_signed_order_is_a_sale.sql')
await db.exec(signed)
const swapped = await factsMd5()
await db.exec(signed)
check([await factsMd5(), swapped === '0ae8b32e6872580aaf47c309856d7fd6'], [swapped, false], 'run again, it changes nothing')
check(await sales(FAIR_SCHEME), fair, 'Fair’s sales are as they were, to the character')
check(await sales(IR_SCHEME), Object.fromEntries(Object.entries(conts).map(([no, r]) => [no, { ...r, cleared: true }])), 'IR’s all count: nothing paid, part of it, no terms, or in')
check(Object.values(conts).some(r => !r.cleared), true, 'some of them did not before')
check(Object.fromEntries(Object.entries(await answers()).map(([no, a]) => [no, a.list])), Object.fromEntries(Object.entries(lists).map(([no, a]) => [no, a.list])), 'Comm Cal’s list still asks for the money')
const stand = (no, standing) => q('UPDATE sales_orders SET standing = $2 WHERE order_no = $1', [no, standing && JSON.stringify(standing)])
await stand('C-PAID-OUT', { total: 1500, collected: 100, stopped: null, cancelled_on: null }); await stand('C-IN', { total: 1000, collected: 300, stopped: 'Cancelled in the ERP', cancelled_on: '2026-10-20' }); await stand('C-PART', { total: 1000, collected: 100, stopped: 'On hold in the ERP', cancelled_on: null })
const moved = await sales(IR_SCHEME)
check([moved['C-PAID-OUT'].revenue, moved['C-PAID-OUT'].full_revenue, moved['C-ALL-IN'].revenue], ['1500.00', '1500', '1000.00'], 'its total now, though its month’s bill stays as it was counted')
check([moved['C-IN'], moved['C-PART'], Object.keys(moved).length], [undefined, undefined, Object.keys(conts).length - 2], 'cancelled or on hold since: no sale')

// ── 20270108140000: a bill of a fair of more than seven days is in the week it was sold in ─────────────
await db.exec('CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role')
const BOOK = 'member_order_book_for_staff', WHOLE = 'member_principal_department_order_book'
const booksMd5 = async () => Object.fromEntries((await bodies()).filter(r => [BOOK, WHOLE].includes(r.proname)).map(r => [r.proname, r.md5]))
check(await booksMd5(), { [BOOK]: 'c2d9e0b33f2c3d18da6fb4475fb06ffc', [WHOLE]: 'fe3fd81c31b0292dba0b3c3ced7e1eb9' }, 'the two books are production’s, 2027-01-02')
// October 2026: Fridays 2, 9, 16, 23, 30. Five weeks of a standing booth; Friday to Tuesday; seven days; eight; and one with no end.
const FAIRS = { standing: [id(61), '2026-10-01', '2026-10-29'], five: [id(62), '2026-10-02', '2026-10-06'], seven: [id(63), '2026-10-07', '2026-10-13'], eight: [id(64), '2026-10-07', '2026-10-14'], open: [id(65), '2026-10-07', null] }
for (const [venue, [fairId, from, to]] of Object.entries(FAIRS)) await q(`INSERT INTO comm_venue_events (id, venue_key, period_month, start_date, end_date) VALUES ($1, $2, '2026-10-01', $3, $4)`, [fairId, venue, from, to])
// [number, fair, the day of the fair the ERP names, order date, the week it was in, the week it is in]
const SOLD = [
  ['W-FIRST-SUNDAY', 'standing', '2026-10-04', '2026-10-09', '2026-10-02', '2026-10-02'], ['W-MONDAY', 'standing', '2026-10-05', '2026-10-05', '2026-10-02', '2026-10-09'],
  ['W-KEYED-LATER', 'standing', '2026-10-18', '2026-10-20', '2026-10-02', '2026-10-16'], ['W-NO-DAY', 'standing', null, '2026-10-21', '2026-10-02', '2026-10-23'],
  ['W-NOT-A-DAY', 'standing', '2026-10-32', '2026-10-21', '2026-10-02', '2026-10-23'], ['W-ANOTHER-FAIR’S-DAY', 'standing', '2026-11-05', '2026-10-13', '2026-10-02', '2026-10-16'],
  ['W-BEFORE-IT-OPENED', 'standing', null, '2026-09-28', '2026-10-02', '2026-10-02'], ['W-LAST-DAYS', 'standing', '2026-10-29', '2026-10-29', '2026-10-02', '2026-10-30'], ['W-AFTER-IT-CLOSED', 'standing', null, '2026-11-04', '2026-10-02', '2026-10-30'],
  ['W-FIVE-DAYS', 'five', '2026-10-06', '2026-10-06', '2026-10-02', '2026-10-02'], ['W-SEVEN-DAYS', 'seven', '2026-10-13', '2026-10-13', '2026-10-09', '2026-10-09'], ['W-EIGHT-DAYS', 'eight', '2026-10-13', '2026-10-13', '2026-10-09', '2026-10-16'],
  ['W-NO-END', 'open', '2026-10-20', '2026-10-20', '2026-10-09', '2026-10-09'], ['W-NO-FAIR', null, null, '2026-10-21', '2026-10-23', '2026-10-23'],
]
for (const [i, [no, at, fairDay, ordered]] of SOLD.entries()) {
  await q(`INSERT INTO sales_orders (id, batch_id, source, order_no, order_date, event_date, period_month, brand_code, order_total, balance, staff_id, agent_name, fair_event_id, fair_source, raw) VALUES ($1, $2, 'erp_sync', $3, $4, $4, '2026-10-01', 'AKEMI', 1000, 0, $5, 'X', $6, 'erp', $7)`,
    [id(200 + i), id(21), no, ordered, ADA, at && FAIRS[at][0], JSON.stringify(at ? { fair: { projectId: 1, brand: 'AKEMI', status: 'confirmed', fairDate: fairDay } } : {})])
  await q(`INSERT INTO sales_order_lines (order_id, line_no, product_code, product_name, item_group, brand_code, line_amount, cost_amount) VALUES ($1, 1, 'M', 'Mattress', 'MATTRESS', 'AKEMI', 1000, 500)`, [id(200 + i)])
}
const books = async () => [await one('SELECT member_order_book_for_staff($1, $2, $3, $4)', [ADA, FAIR_SCHEME, '2026-09-01', '2026-12-01']), await one('SELECT member_principal_department_order_book($1, $2, $3)', [FAIR, '2026-09', '2026-11'])].map(({ asOf, ...b }) => b)
const weeks = all => all.map(b => Object.fromEntries(b.orders.filter(o => o.number.startsWith('W-')).map(o => [o.number, o.week])))
const noWeek = all => all.map(b => ({ ...b, orders: b.orders.map(({ week, ...o }) => o) }))
const expected = col => { const w = Object.fromEntries(SOLD.map(r => [r[0], r[col]])); return [w, w] }
const booksBefore = await books()
check(weeks(booksBefore), expected(4), 'before: every bill in the week its fair opened in')
const byWeek = await text('../../supabase/migrations/20270108140000_bills_by_the_week_sold.sql')
await db.exec(byWeek)
const made = await booksMd5()
await db.exec(byWeek)
check([await booksMd5(), Object.values(made).every(m => byWeek.includes(`'${m}'`))], [made, true], 'run again, it changes nothing; and each is what the migration says it makes')
const booksAfter = await books()
check(weeks(booksAfter), expected(5), 'after: of a fair over seven days, the week it was sold in — in both books')
check(noWeek(booksAfter), noWeek(booksBefore), 'and nothing else of either book moves')
check(booksAfter.map(b => b.orders.filter(o => !o.number.startsWith('W-'))), booksBefore.map(b => b.orders.filter(o => !o.number.startsWith('W-'))), 'a bill with no fair is in the week it was written in, as it was')
check(await q(`SELECT r, has_function_privilege(r, 'public.comm_bill_week(date, date, text, date)', 'EXECUTE') AS may FROM unnest(ARRAY['anon', 'authenticated', 'service_role']) r ORDER BY 1`), [{ r: 'anon', may: false }, { r: 'authenticated', may: false }, { r: 'service_role', may: true }], 'the week is asked by the books alone')
await db.exec((await one(`SELECT pg_get_functiondef('public.${BOOK}(uuid, uuid, date, date)'::regprocedure)`)).replace("'lines',(SELECT", "'lines', (SELECT"))
await assert.rejects(() => db.exec(byWeek), /member_order_book_for_staff\(uuid, uuid, date, date\) is md5 [0-9a-f]{32}, not the body this migration was written from/, 'a changed body is refused')
await db.exec('ROLLBACK')
checks++

console.log(`a bill says its own deposit, and the week it was sold in: ${checks} checks passed`)
console.log({ [FACTS]: swapped, ...made })
await db.close()
