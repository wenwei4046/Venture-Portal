// Local PostgreSQL regression for 20261214100000 (2026-12-13 — the report's 2990 Sales screen). The tables and the two
// functions it calls stand in with the columns it names; the migration runs VERBATIM, twice. Under test: every
// 2990's Home order is kept whoever sold it, with no customer name, phone, cost or typed remark; an older snapshot changes
// nothing; a deletion takes the order out; another company's order is ignored; the Fair team's orders are copied over; and
// All and Marketing read every order, a showroom's manager that showroom's, the salesperson for All alone. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }

try {
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE TABLE erp_product_models(erp_id uuid PRIMARY KEY, name text);
    CREATE TABLE erp_products(erp_id text PRIMARY KEY, erp_company_id bigint, item_code text, category text, base_model text, module_code text,
      size_label text, size_display text, model_erp_id uuid, synced_at timestamptz DEFAULT now(), removed_at timestamptz);
    CREATE TABLE erp_sync_events(doc_no text, status text, message text);
    CREATE TABLE sales_orders(id int PRIMARY KEY, order_no text, source text, erp_company_id bigint, erp_snapshot_at timestamptz, order_date date,
      erp_status text, agent_name text, venue text, order_total numeric, raw jsonb);
    CREATE TABLE sales_order_lines(order_id int, line_no int, item_group text, product_code text, product_name text, description2 text, qty numeric,
      line_amount numeric, raw jsonb);
    CREATE TABLE report_branches(id text PRIMARY KEY, name text, type text);
    INSERT INTO report_branches VALUES ('PJ', '2990s PJ', 'Showroom'), ('CKJ', 'Carress Kelana Jaya', 'Showroom'), ('IR', 'Revenue Team (IR)', 'Revenue Team');
    CREATE FUNCTION report_scope() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('test.scope')::jsonb $$;
    CREATE FUNCTION audit_register(text, text, text, text[], text DEFAULT 'people', p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ SELECT $$;
    INSERT INTO erp_product_models VALUES ('00000000-0000-4000-8000-000000000001', 'Boaat');
    -- The same code in two companies: the order's own is read.
    INSERT INTO erp_products VALUES ('a', 1, 'BOAAT-2A', 'SOFA', 'WRONG', 'X', null, null, null), ('b', 2, 'BOAAT-2A', 'SOFA', 'BOAAT', '2A(LHF)', null, null, '00000000-0000-4000-8000-000000000001');
    INSERT INTO erp_sync_events VALUES ('2990-SO-1', 'skipped', '2990s order — A is not on the Fair team'), ('2990-SO-9', 'skipped', '2990s order — A is not on the Fair team');
    INSERT INTO sales_orders VALUES (1, '2990-SO-7', 'erp_sync', 2, now(), current_date, 'DELIVERED', 'Ethan', 'Hall', 100, '{"header":{"customer_state":"Kedah"}}'),
      (2, 'HC-SO-1', 'erp_sync', 1, now(), current_date, 'DELIVERED', 'Ethan', 'Hall', 100, '{}');
    INSERT INTO sales_order_lines VALUES (1, 1, 'sofa', 'BOAAT-2A', 'SOFA', 'X', 1, 100, '{}');
  `)
  const sql = (await readFile(new URL('../../supabase/migrations/20261214100000_report_erp_orders.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(sql)
  await db.exec(sql)
  // 20261214110000: the upgrades picked and the fabric add-on.
  const up = (await readFile(new URL('../../supabase/migrations/20261214110000_report_erp_upgrades.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(`UPDATE sales_orders SET raw = '{"header":{"customer_state":"Kedah","fabric_tier_addon_sen":12000}}' WHERE id = 1;
    UPDATE sales_order_lines SET raw = '{"variants":{"specials":["Latex Seat"]}}' WHERE order_id = 1`)
  await db.exec(up)
  await db.exec(up)
  check((await q(`SELECT fabric_addon::float AS f, lines -> 0 -> 'up' AS up FROM report_erp_orders`)), [{ f: 120, up: ['Latex Seat'] }], 'the orders already kept get their upgrades')
  check((await q('SELECT doc_no, salesperson, state FROM report_erp_orders')), [{ doc_no: '2990-SO-7', salesperson: 'Ethan', state: 'Kedah' }], 'the Fair team’s copied, the other company’s not')

  const today = await one('SELECT current_date::text')
  const order = (over = {}) => ({
    docNo: '2990-SO-1', snapshotAt: '2026-12-13T10:00:00Z', deleted: false, status: 'CONFIRMED', orderDate: today, companyId: 2, salespersonName: 'Scarlett',
    customerName: 'SECRET NAME', venue: '2990s PJ', total: 3250, raw: { header: { customer_state: 'Selangor', phone: 'SECRET PHONE' } },
    lines: [
      { itemGroup: 'sofa', itemCode: 'BOAAT-2A', description: 'SOFA BOAAT 2A', description2: 'HG-01 Pearl / SEAT 28', qty: 1, amount: 3000, cost: 777, variants: { fabricCode: 'HG-01', seatHeight: '28', specials: ['Sofa Full Fabric'] } },
      { itemGroup: 'service', itemCode: 'SVC', description: 'Delivery', description2: 'SECRET REMARK', qty: 1, amount: 250 },
    ], ...over,
  })
  const keep = o => one('SELECT report_erp_keep($1)', [JSON.stringify(o)])
  check(await keep(order()), 'kept', 'kept whoever sold it')
  const row = JSON.stringify(await q(`SELECT * FROM report_erp_orders WHERE doc_no = '2990-SO-1'`))
  check(/SECRET|777/.test(row), false, 'no name, phone, remark or cost')
  check(await keep(order({ snapshotAt: '2026-12-13T09:00:00Z', total: 1 })), 'stale', 'an older snapshot')
  check(await keep(order({ snapshotAt: '2026-12-13T11:00:00Z', total: 4000 })), 'kept', 'a newer one')
  check(await keep(order({ docNo: 'HC-SO-2', companyId: 1 })), 'ignored', 'another company’s')
  check(await keep({ docNo: 'HC-SO-2', deleted: true }), 'ignored', 'another company’s deletion')

  const read = async scope => { await q(`SELECT set_config('test.scope', $1, false)`, [JSON.stringify(scope)]); return one('SELECT report_erp_read(current_date - 30)') }
  const all = await read({ all: true })
  const o = all.orders.find(x => x.id === '2990-SO-1')
  check([o.by, Number(o.total), o.state, all.missing], ['Scarlett', 4000, 'Selangor', 1], 'All reads it, and how many have not been sent again')
  check(o.lines[0], { c: 'BOAAT-2A', a: 3000, f: 'HG-01', fl: 'HG-01 Pearl', g: 'sofa', k: 'SOFA', m: 'Boaat', mod: '2A(LHF)', n: 'SOFA BOAAT 2A', q: 1, sh: '28', up: ['Sofa Full Fabric'] }, 'a line with its own company’s model')
  check((await read({ marketing: true })).orders.map(x => x.by), [null, null], 'Marketing: no salesperson')
  await assert.rejects(() => read({ all: false, marketing: false, branches: ['IR'] }), /Not allowed/); checks++
  const ids = async branches => (await read({ all: false, marketing: false, branches })).orders.map(x => [x.id, x.by])
  check(await ids(['PJ']), [['2990-SO-1', null]], 'a showroom’s manager: that showroom’s alone')
  check(await ids(['CKJ']), [], 'another showroom’s manager: none of it')
  for (const s of ['DRAFT', 'CANCELLED']) {
    await keep(order({ snapshotAt: null, status: s }))
    check((await read({ all: true })).orders.length, 1, s + ' is not a sale')
  }
  await keep(order({ snapshotAt: '2026-12-13T12:00:00Z' }))
  check(await keep({ docNo: '2990-SO-1', deleted: true, snapshotAt: '2026-12-13T13:00:00Z' }), 'kept', 'deleted in the ERP')
  check((await read({ all: true })).orders.length, 1, 'and out of the figures')
  check(await one(`SELECT has_table_privilege('authenticated', 'report_erp_orders', 'SELECT') OR has_function_privilege('authenticated', 'report_erp_keep(jsonb)', 'EXECUTE') OR has_function_privilege('anon', 'report_erp_read(date)', 'EXECUTE')`), false, 'closed')
  console.log(`report-erp-orders: ${checks} checks passed`)
} finally {
  await db.close()
}
