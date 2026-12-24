// Local PostgreSQL regression for 20261224110000 — what Houzs Century really paid on each sales order (2026-12-24).
// The migration runs VERBATIM (twice) over stand-ins for what it calls. Under test: a delivery replaces the company's
// whole record and no other's; an older one changes nothing; one that cannot be read, or that lists no closed month
// where some are held, is refused and changes nothing; and who may read and write. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
let checks = 0
const check = (actual, expected, what) => {
  assert.deepEqual(actual, expected, what)
  checks++
}
const FAIR = '00000000-0000-4000-8000-000000000001', IR = '00000000-0000-4000-8000-000000000002'

await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
  CREATE TABLE audited(table_name text PRIMARY KEY);
  CREATE FUNCTION audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text, p_reason text DEFAULT NULL)
    RETURNS text LANGUAGE sql AS $$ INSERT INTO audited VALUES (p_table) ON CONFLICT DO NOTHING; SELECT p_table $$;
  CREATE TABLE viewer(scope boolean, may boolean);
  INSERT INTO viewer VALUES (true, true);
  CREATE FUNCTION has_scope(text[]) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT scope FROM viewer';
  CREATE FUNCTION may_read(text) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT may FROM viewer';
  CREATE FUNCTION erp_sync_sub_department() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${FAIR}'::uuid $$;
`)
const sql = await readFile(new URL('../../supabase/migrations/20261224110000_erp_event_commission.sql', import.meta.url), 'utf8')
await db.exec(sql)
await db.exec(sql)
await db.exec(await readFile(new URL('../../supabase/migrations/20261224140000_tally_invoices_of_closing_companies.sql', import.meta.url), 'utf8'))
check(await one('SELECT count(*)::int FROM audited'), 5, 'every table has its audit line')

const read = (sub = FAIR) => one('SELECT revenue_houzs_commission($1)', [sub])
const ingest = body => one('SELECT ingest_erp_commission($1)', [JSON.stringify(body)])
const refused = async (body, what) => {
  await assert.rejects(ingest(body), e => e.code === '22023', what)
  checks++
}
const delivery = (over = {}) => ({
  companyId: 1, snapshotAt: '2026-12-01T00:00:00Z',
  months: [
    { month: '2026-09', closedAt: '2026-10-12T00:00:00Z', orders: [{ orderNo: 'HC-1', paidSen: 14000 }, { orderNo: ' hc-1', paidSen: 100 }, { orderNo: 'HC-2', paidSen: 5 }, { orderNo: 'HC-2', paidSen: -5 }] },
    { month: '2026-10', closedAt: null, orders: [{ orderNo: 'HC-1', paidSen: -500 }] },
  ],
  marks: [{ orderNo: 'hc-3', kind: 'exclude', reason: '  ' }, { orderNo: 'HC-4', kind: 'defer', month: '2026-10', reason: 'late' }],
  invoices: [{ invoiceNo: 'API-1', month: '2026-09', amountSen: 14100, status: 'paid' }],
  ...over,
})

check(await read(), null, 'nothing taken in yet')
check(await ingest(delivery()), { outcome: 'applied', months: 2, orders: 2, marks: 2, invoices: 1 }, 'applied')
const held = await read()
check(held.months, ['2026-09-01', '2026-10-01'], 'the closed months')
check(held.orders, [{ month: '2026-09-01', orderNo: 'HC-1', paidSen: 14100 }, { month: '2026-10-01', orderNo: 'HC-1', paidSen: -500 }],
  'an order listed twice in a month is added up; one that nets to nothing is no payment')
check(held.marks, [{ kind: 'exclude', month: null, reason: null, orderNo: 'HC-3' }, { kind: 'defer', month: '2026-10-01', reason: 'late', orderNo: 'HC-4' }], 'the marks')
check(held.invoices, [{ month: '2026-09-01', status: 'PAID', amountSen: 14100, invoiceNo: 'API-1' }], 'the invoices')

check((await ingest(delivery({ snapshotAt: '2026-11-30T00:00:00Z', months: [] }))).outcome, 'stale', 'an older snapshot')
await refused(delivery({ snapshotAt: '2026-12-02T00:00:00Z', months: [] }), 'no closed month where some are held')
await refused(delivery({ snapshotAt: '2026-12-02T00:00:00Z', marks: [{ orderNo: 'A', kind: 'skip' }] }), 'a mark it does not know')
await refused(delivery({ snapshotAt: '2026-12-02T00:00:00Z', months: [{ month: '2026-09', orders: [{ orderNo: 'A', paidSen: 'x' }] }] }), 'an amount that is not one')
await refused(delivery({ snapshotAt: null }), 'no time')
await refused(delivery({ marks: undefined }), 'no marks list')
check(await read(), held, 'nothing refused or stale changed anything')

// Another company's record stands apart, and one with nothing closed is fine.
check((await ingest(delivery({ companyId: 2, months: [], marks: [], invoices: [] }))).outcome, 'applied', 'a company with nothing closed')
check((await read()).orders, held.orders, 'the first company is untouched')

// The next delivery is the whole record: what it does not list is gone.
await ingest(delivery({ snapshotAt: '2026-12-03T00:00:00Z', months: [{ month: '2026-10', orders: [{ orderNo: 'HC-9', paidSen: 1 }] }], marks: [], invoices: [] }))
const after = await read()
check([after.months, after.orders.map(o => o.orderNo), after.marks, after.invoices], [['2026-10-01'], ['HC-9'], [], []], 'replaced whole')

check(await read(IR), null, 'only the sub-department the feed belongs to')
await db.exec('UPDATE viewer SET scope = false')
check(await read(), null, 'not HR or the Principal')
await db.exec('UPDATE viewer SET scope = true, may = false')
check(await read(), null, 'may not read the closes')
await db.exec('UPDATE viewer SET scope = NULL, may = NULL')
check(await read(), null, 'an account with no role at all')

// ── The ERP's half, as handed over (docs/erp-sync/houzs-erp-side/04): what it builds is what the receiver takes. ──
await db.exec(`
  UPDATE viewer SET scope = true, may = true;
  CREATE SCHEMA scm;
  CREATE TABLE scm.event_commission_closes(company_id bigint, month date, closed_at timestamptz, paid jsonb, carried jsonb);
  CREATE TABLE scm.event_commission_marks(company_id bigint, so_doc_no text, kind text, month date, reason text);
  CREATE TABLE scm.ap_invoices(id int, company_id bigint, invoice_number text, total_sen bigint, status text, notes text);
  CREATE TABLE scm.ap_invoice_lines(invoice_id int, line_no int, description text);
`)
const erp = await readFile(new URL('../../docs/erp-sync/houzs-erp-side/04_scm_vp_commission.sql', import.meta.url), 'utf8')
await db.exec(erp)
await db.exec(erp)
await db.exec(`
  INSERT INTO scm.event_commission_closes VALUES
    (1, '2026-10-01', '2026-11-13T13:30:23Z', '{"so_date":{"HC-1":1000,"HC-2":500}}',
     '{"so_date":[{"month":"2026-09","docNo":"HC-1","sen":-300,"leftOutBy":null},{"month":"2026-09","docNo":"HC-3","sen":70},{"month":"2026-09","docNo":"HC-2","sen":-500,"leftOutBy":"Chew"}]}'),
    (2, '2026-10-01', now(), '{"so_date":{"OTHER":9}}', '{}');
  INSERT INTO scm.event_commission_marks VALUES (1, 'HC-9', 'exclude', NULL, 'Old Bill'), (1, 'HC-8', 'defer', '2026-10-01', NULL);
  INSERT INTO scm.ap_invoices VALUES
    (1, 1, 'API-AUG', 25522802, 'PAID', 'REVENUE TEAM PAYROLL TO COLLECT BACK AUG26'),
    (2, 1, 'API-SEP', 23367754, 'PAID', 'REVENUE TEAM PAYROLL TO COLLECT BACK - SEP''26 (RM 244,877.54 - (RM 80,000*14%))'),
    (3, 1, 'API-OCT', 30424863, 'POSTED', NULL),
    (4, 1, 'API-NOV', 1, 'CANCELLED', 'REVENUE TEAM PAYROLL TO COLLECT BACK - NOV''26'),
    (5, 1, 'RENT', 5, 'PAID', 'RENTAL OCT''26');
  INSERT INTO scm.ap_invoice_lines VALUES (3, 1, 'REVENUE TEAM PAYROLL TO COLLECT BACK - OCT''26 (OCT 1 – OCT 31, 2026)');
`)
const snapshot = await one('SELECT scm.vp_commission_snapshot(1)')
check((await ingest(snapshot.body)).outcome, 'applied', 'the ERP body is one the receiver takes')
const relayed = await read()
check(relayed.orders.map(o => [o.orderNo, o.paidSen]), [['HC-1', 700], ['HC-2', 500], ['HC-3', 70]], 'paid, plus the carried lines Finance did not leave out')
check(relayed.invoices.map(i => [i.invoiceNo, i.month, i.status]),
  [['API-AUG', '2026-08-01', 'PAID'], ['API-SEP', '2026-09-01', 'PAID'], ['API-OCT', '2026-10-01', 'POSTED']], 'each invoice by the month its text names')
check(relayed.marks.map(m => [m.orderNo, m.kind, m.month, m.reason]), [['HC-8', 'defer', '2026-10-01', null], ['HC-9', 'exclude', null, 'Old Bill']], 'its marks')
check(await one('SELECT scm.vp_commission_digest(1)'), snapshot.digest, 'the digest is the body without its time')
check(await one('SELECT count(*)::int FROM scm.venture_portal_commission_changes'), 3, 'each source marks a change, a statement at a time')

// A company that never closed by order (2990): its invoice would read as money no order explains.
check((await ingest({ companyId: 2, snapshotAt: '2026-12-24T06:05:37Z', months: [], marks: [],
  invoices: [{ invoiceNo: '2990-API', month: '2026-10', amountSen: 1884640, status: 'PAID' }] })).outcome, 'applied', 'a company with an invoice and no close is taken in')
check((await read()).invoices.map(i => i.invoiceNo), ['API-AUG', 'API-SEP', 'API-OCT'], 'and its invoice stays out of the months')

const may = (role, fn) => one(`SELECT has_function_privilege($1, $2, 'EXECUTE')`, [role, fn])
for (const role of ['anon', 'authenticated']) check(await may(role, 'ingest_erp_commission(jsonb)'), false, `${role} cannot write`)
check(await may('service_role', 'ingest_erp_commission(jsonb)'), true, 'the receiver writes')
check([await may('anon', 'revenue_houzs_commission(uuid)'), await may('authenticated', 'revenue_houzs_commission(uuid)')], [false, true], 'who may ask')
for (const table of ['months', 'orders', 'marks', 'invoices', 'deliveries']) {
  check(await one(`SELECT has_table_privilege('authenticated', 'erp_commission_${table}', 'SELECT')`), false, `erp_commission_${table} is closed to a session`)
}
console.log(`validate-erp-commission: ${checks} checks passed`)
