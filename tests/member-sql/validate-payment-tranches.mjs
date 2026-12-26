// Local PostgreSQL regression for 20261226080000 (payment tranches: an order's commission paid out in parts, as Rules › Scheme rules
// sets them). The Conts migrations run VERBATIM, then this one, twice, over production's own copies of the functions it changes
// (payment-tranches-production.sql, md5-checked) and stand-ins for who is who and for payroll's tables.
// Under test: which tranches may be saved, and where; an order waits for our first tranche and not the ERP's first batch; the
// database and the engine open the same share of the same order; a close keeps what it paid on each order, a later one pays the rest
// once, and months are reopened last first; an order begun stays as it was counted while its ERP moves on. Then 20261226100000 (a
// cancelled order's commission comes back), VERBATIM, twice, on top: the day it was cancelled is kept, and nothing waits for a person.
// No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { firstNeeds, openShare, payoutStepsProblem } from '../../src/lib/commission/payout-steps.ts'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const J = JSON.stringify
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refused = async (run, want, what) => { await assert.rejects(run, e => (want instanceof RegExp ? want.test(e.message) : e.code === want) || assert.fail(`${what}: ${e.code} ${e.message}`), what); checks++ }
const text = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/\r/g, '')
const migration = name => text(`../../supabase/migrations/${name}.sql`)
const md5 = s => createHash('md5').update(s).digest('hex')

const HR = id(1), REV = id(10), IR = id(20), DC = id(21), FAIR = id(22), IR_SCHEME = id(30), DC_SCHEME = id(31), FAIR_SCHEME = id(32)
const ADA = id(41), BEN = id(42), CYRUS = id(43)
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  CREATE TABLE users (id uuid PRIMARY KEY, name text, email text);
  CREATE TABLE departments (id uuid PRIMARY KEY, name text, payroll_source text NOT NULL DEFAULT 'imported');
  CREATE TABLE companies (id uuid PRIMARY KEY, name text);
  CREATE TABLE hr_staff_costs (id uuid PRIMARY KEY, employee_name text, email text, user_id uuid, department_id uuid, status text NOT NULL DEFAULT 'active', resignation_date date, basic_salary numeric DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE comm_hierarchy (staff_id uuid, effective_from date, effective_to date);
  CREATE TABLE comm_cutovers (sub_department_id uuid PRIMARY KEY, first_paid_month date, set_at timestamptz);
  CREATE TABLE comm_sub_departments (id uuid PRIMARY KEY, name text, department_id uuid);
  CREATE TABLE comm_schemes (id uuid PRIMARY KEY, sub_department_id uuid, is_active boolean NOT NULL DEFAULT true, effective_from date, effective_to date, deposit_threshold_pct numeric);
  CREATE TABLE comm_brands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid NOT NULL, code text NOT NULL, name text NOT NULL, own_scheme boolean NOT NULL DEFAULT false, note text, UNIQUE (scheme_id, code));
  CREATE TABLE comm_item_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid NOT NULL, item_group text NOT NULL, commissionable boolean NOT NULL, note text, UNIQUE (scheme_id, item_group));
  CREATE TABLE conts_sku_sync (id boolean PRIMARY KEY DEFAULT true, key_hash text);
  CREATE TABLE comm_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sub_department_id uuid, period_month date, status text NOT NULL DEFAULT 'draft', UNIQUE (sub_department_id, period_month));
  CREATE TABLE comm_order_releases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sub_department_id uuid NOT NULL, order_no text NOT NULL, run_id uuid NOT NULL, staff_id uuid NOT NULL, period_month date NOT NULL,
    order_period_month date NOT NULL, product_revenue numeric NOT NULL DEFAULT 0, UNIQUE (sub_department_id, order_no));
  CREATE TYPE sales_import_status AS ENUM ('draft', 'committed', 'superseded');
  CREATE TABLE sales_import_batches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), period_month date NOT NULL, file_name text NOT NULL, status sales_import_status NOT NULL DEFAULT 'draft', notes text,
    source text NOT NULL DEFAULT 'file', sub_department_id uuid NOT NULL, CONSTRAINT sales_import_batches_source_check CHECK (source IN ('file', 'erp_sync')));
  CREATE UNIQUE INDEX uq_sales_batch_committed_per_sub_period ON sales_import_batches (sub_department_id, period_month) WHERE status = 'committed';
  CREATE TABLE sales_orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES sales_import_batches ON DELETE CASCADE, period_month date NOT NULL, order_no text NOT NULL,
    order_date date NOT NULL, event_date date NOT NULL, customer_name text, agent_name text NOT NULL, agent_key text NOT NULL, staff_id uuid, location text, brand_code text, order_total numeric NOT NULL DEFAULT 0, balance numeric,
    paid_amount numeric GENERATED ALWAYS AS (order_total - coalesce(balance, 0)) STORED,
    deposit_needed numeric(15,2), deposit_reached boolean, cancelled boolean NOT NULL DEFAULT false, raw jsonb, source text NOT NULL DEFAULT 'file', erp_status text, erp_on_hold boolean NOT NULL DEFAULT false, synced_at timestamptz,
    excluded_reason text, CONSTRAINT sales_orders_source_check CHECK (source IN ('file', 'erp_sync')));
  CREATE TABLE sales_order_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES sales_orders ON DELETE CASCADE, line_no int NOT NULL, item_group text NOT NULL, product_code text NOT NULL,
    product_name text, qty numeric NOT NULL DEFAULT 0, unit_price numeric NOT NULL DEFAULT 0, line_amount numeric NOT NULL DEFAULT 0, brand_code text, cost_source text);
  CREATE TABLE sales_order_exclusions (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, note text);
  CREATE TABLE sales_order_reassignments (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, staff_id uuid, from_staff_id uuid);
  CREATE TABLE sales_order_half_comm (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, note text);
  CREATE TABLE sales_order_no_comm (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, note text);
  CREATE TABLE sales_order_comm_ratios (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, ratio numeric(5,4), note text);
  CREATE TABLE sales_order_shares (order_id uuid REFERENCES sales_orders ON DELETE CASCADE, staff_id uuid, share_pct numeric(5,4) NOT NULL, PRIMARY KEY (order_id, staff_id));
  CREATE TABLE comm_salesperson_closes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sub_department_id uuid NOT NULL, period_month date NOT NULL, staff_id uuid NOT NULL, total_commission numeric NOT NULL, personal_commission numeric NOT NULL,
    override_commission numeric NOT NULL, group_incentive numeric NOT NULL DEFAULT 0, summary jsonb NOT NULL, statement jsonb, released_orders jsonb NOT NULL DEFAULT '[]', deferred_orders jsonb NOT NULL DEFAULT '[]', penalised_orders jsonb NOT NULL DEFAULT '[]',
    order_ids uuid[] NOT NULL DEFAULT '{}', run_id uuid, closed_at timestamptz NOT NULL DEFAULT now(), closed_by uuid, closed_by_name text, reopened_at timestamptz, reopened_by uuid, reopened_by_name text);
  CREATE UNIQUE INDEX uq_comm_salesperson_close_standing ON comm_salesperson_closes (sub_department_id, period_month, staff_id) WHERE reopened_at IS NULL;
  -- The months' locks: validate-conts-orders.mjs holds production's; here a month is locked by an applied run.
  CREATE FUNCTION lock_commission_order_periods(uuid, date[]) RETURNS void LANGUAGE sql AS 'SELECT';
  CREATE FUNCTION commission_order_period_locked(uuid, date) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM comm_runs WHERE sub_department_id = $1 AND period_month = $2 AND status = 'applied') $$;
  CREATE FUNCTION erp_feed_month_closed(uuid, date) RETURNS boolean LANGUAGE sql AS 'SELECT false';
  CREATE FUNCTION erp_sync_refresh_batch(uuid) RETURNS void LANGUAGE sql AS 'SELECT';
  -- Payroll, as far as a close touches it.
  CREATE TYPE hr_monthly_payroll_status AS ENUM ('draft', 'completed', 'submitted', 'paid');
  CREATE TABLE hr_monthly_payroll (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), staff_id uuid NOT NULL, period_month date NOT NULL, basic_salary numeric, commission_synced_amount numeric NOT NULL DEFAULT 0, source text, status hr_monthly_payroll_status NOT NULL DEFAULT 'draft',
    created_by uuid, completed_at timestamptz, completed_by uuid, topup_opened_at timestamptz, topup_opened_by uuid, UNIQUE (staff_id, period_month));
  CREATE FUNCTION payroll_month_closed(date) RETURNS boolean LANGUAGE sql AS 'SELECT false';
  CREATE FUNCTION payroll_row_delta(text, uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"lines": 0}'::jsonb $$;
  CREATE FUNCTION payroll_money_label(text) RETURNS text LANGUAGE sql AS 'SELECT $1';
  CREATE FUNCTION payroll_row_settled_status(text, uuid, date) RETURNS text LANGUAGE sql AS $$ SELECT 'completed' $$;
  CREATE FUNCTION comm_month_run_for_releases(p_sub uuid, p_period date) RETURNS uuid LANGUAGE plpgsql AS $$ DECLARE v uuid; BEGIN
    INSERT INTO comm_runs (sub_department_id, period_month) VALUES (p_sub, p_period) ON CONFLICT (sub_department_id, period_month) DO UPDATE SET status = comm_runs.status RETURNING id INTO v; RETURN v; END $$;
  CREATE FUNCTION has_any_action(text[]) RETURNS boolean LANGUAGE sql AS 'SELECT true';
  CREATE FUNCTION has_scope(text[]) RETURNS boolean LANGUAGE sql AS 'SELECT auth.uid() IS NOT NULL';
  CREATE FUNCTION may_read(text) RETURNS boolean LANGUAGE sql AS 'SELECT true';
  CREATE FUNCTION tab_write_guard(text[], text[]) RETURNS void LANGUAGE sql AS 'SELECT';
  CREATE TABLE audit_tables (table_name text PRIMARY KEY, mode text);
  CREATE FUNCTION audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_keys text[] DEFAULT '{}', p_labels text[] DEFAULT '{}', p_diff boolean DEFAULT false, p_reason text DEFAULT null)
    RETURNS text LANGUAGE sql AS $$ INSERT INTO audit_tables VALUES (p_table, p_mode) ON CONFLICT (table_name) DO UPDATE SET mode = excluded.mode RETURNING mode $$;
  -- What the Revenue app's reader leans on.
  CREATE TABLE conts_order_chats (doc_no text PRIMARY KEY, contact_id uuid, linked_by_name text, linked_at timestamptz);
  CREATE FUNCTION conts_side_brand(p_side text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE p_side WHEN 'conts' THEN 'conts' WHEN 'dream_crafter' THEN 'dc' END $$;
  CREATE FUNCTION conts_link_reach(p_brand text, OUT everybody boolean, OUT staff uuid[]) LANGUAGE sql AS $$ SELECT false, '{}'::uuid[] $$;
  CREATE FUNCTION member_principal_department_scheme(p uuid) RETURNS uuid LANGUAGE sql AS 'SELECT p';
  CREATE FUNCTION member_principal_context(uuid, p uuid) RETURNS uuid LANGUAGE sql AS 'SELECT p';
  CREATE FUNCTION member_insight_scheme(p uuid) RETURNS uuid LANGUAGE sql AS 'SELECT p';
  CREATE FUNCTION member_staff_id() RETURNS uuid LANGUAGE sql AS $$ SELECT '${ADA}'::uuid $$;
  CREATE FUNCTION member_team_has(uuid, uuid, uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false';
  CREATE FUNCTION sales_order_parts(p_orders uuid[]) RETURNS TABLE(order_id uuid, staff_id uuid, part numeric, owner_staff_id uuid) LANGUAGE sql AS 'SELECT id, staff_id, 1::numeric, staff_id FROM sales_orders WHERE id = ANY (p_orders)';

  INSERT INTO users VALUES ('${HR}', 'HR', 'hr@x.my');
  INSERT INTO departments VALUES ('${REV}', 'Revenue Department', 'commission');
  INSERT INTO companies VALUES ('${id(90)}', 'The Cont Sdn Bhd'), ('${id(91)}', 'Dream Crafter Sdn Bhd');
  INSERT INTO comm_sub_departments VALUES ('${IR}', 'IR', '${REV}'), ('${DC}', 'DC', '${REV}'), ('${FAIR}', 'Fair', '${REV}');
  INSERT INTO comm_schemes VALUES ('${IR_SCHEME}', '${IR}', true, '2026-09-01', null, null), ('${DC_SCHEME}', '${DC}', true, '2026-11-01', null, null), ('${FAIR_SCHEME}', '${FAIR}', true, '2026-06-01', null, 0.3);
  INSERT INTO hr_staff_costs (id, employee_name, email, department_id) VALUES ('${ADA}', 'ADA', 'ada@x.my', '${REV}'), ('${BEN}', 'BEN', 'ben@x.my', '${REV}'), ('${CYRUS}', 'CYRUS', 'cyrus@x.my', '${REV}');
  INSERT INTO conts_sku_sync VALUES (true, encode(sha256(convert_to('the key both sides hold', 'UTF8')), 'hex'));
`)

const snapshot = await text('payment-tranches-production.sql')
const was = Object.fromEntries([...snapshot.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\([\s\S]*?\$function\$([\s\S]*?)\$function\$/g)].map(m => [m[1], m[2]]))
check(Object.fromEntries(Object.entries(was).map(([n, body]) => [n, md5(body)])), {
  comm_close_salespeople: 'a312e65fe1572b15d237ae774d0fefe7', comm_salesperson_closes_guard: '9b0f05da0c15c35721570013439babe0', comm_reopen_salespeople: '8fe85e08830a4be853a1f291c556533d',
  comm_close_sync_payroll: '80a2ef46f0efdde0061a337ffa024b98', comm_standing_close_total: 'a77babcafc460678bfb77288403e9ab4', conts_sales_rows: 'da4aacafc7fa50b11c0c05ecd81d0d0c',
  member_conts_orders: 'fb02631aebbdc11990ee54d880ac5454', comm_first_paid_month: 'de958b50317b12f5c5362450235c6112' }, 'production’s own functions, 2026-12-26')
await db.exec(await migration('20261226010000_conts_sales_orders'))
await db.exec(await migration('20261226030100_conts_first_batch'))
await db.exec(snapshot)
await db.exec(`
  CREATE TRIGGER comm_salesperson_closes_guard BEFORE UPDATE ON comm_salesperson_closes FOR EACH ROW EXECUTE FUNCTION comm_salesperson_closes_guard();
  CREATE TRIGGER comm_salesperson_closes_payroll AFTER INSERT OR UPDATE OF reopened_at ON comm_salesperson_closes FOR EACH ROW EXECUTE FUNCTION comm_close_sync_payroll();
  GRANT SELECT, INSERT, UPDATE ON comm_salesperson_closes, comm_schemes TO authenticated; GRANT SELECT ON users, hr_staff_costs, comm_cutovers TO authenticated;`)
const bodies = () => q(`SELECT proname, md5(prosrc) AS md5 FROM pg_proc WHERE proname IN ('conts_order_bill', 'conts_orders_finish', 'member_conts_orders', 'comm_close_salespeople', 'comm_salesperson_closes_guard') ORDER BY 1`)
check(await bodies(), [{ proname: 'comm_close_salespeople', md5: 'a312e65fe1572b15d237ae774d0fefe7' }, { proname: 'comm_salesperson_closes_guard', md5: '9b0f05da0c15c35721570013439babe0' },
  { proname: 'conts_order_bill', md5: '3a6c95bf00cc5f3656f717f06e309356' }, { proname: 'conts_orders_finish', md5: 'a3e77dd38f441bbf9c2a1c06657484fb' }, { proname: 'member_conts_orders', md5: 'fb02631aebbdc11990ee54d880ac5454' }], 'the five it changes are production’s')

// ── The ERP, as it answers ───────────────────────────────────────────────────
const KEY = 'the key both sides hold', TODAY = await one(`SELECT (now() at time zone 'Asia/Kuala_Lumpur')::date::text`), THIS = `${TODAY.slice(0, 7)}-01`
const as = async (user, role = 'authenticated') => { await db.exec('RESET ROLE'); await q(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']); await db.exec(`SET ROLE ${role}`) }
const root = async (sql, params) => { const role = await one('SELECT current_user'); await db.exec('RESET ROLE'); try { return await q(sql, params) } finally { if (role !== 'postgres') await db.exec(`SET ROLE ${role}`) } }
const PEOPLE = [{ id: 'e-ada', name: 'Ada', active: true, orders: 3, email: 'ada@x.my' }, { id: 'e-ben', name: 'Ben', active: true, orders: 1, email: 'ben@x.my' }]
/** 15 · 50 · 30 · 5 % of the total, filled in turn by what finance confirmed, then by what it has not; `terms: false` for an order with none. */
const order = (docNo, total, paid = 0, { unconfirmed = 0, terms = true, ...over } = {}) => {
  let confirmed = paid, waits = unconfirmed
  const plan = !terms ? [] : [0.15, 0.5, 0.3, 0.05].map((share, i) => {
    const amount = Math.round(total * share * 100) / 100, got = Math.min(confirmed, amount), waiting = Math.min(waits, amount - got)
    confirmed = Math.round((confirmed - got) * 100) / 100; waits -= waiting
    return { seq: i + 1, label: `PAYMENT ${i + 1}`, bp: share * 10_000, amount: amount.toFixed(2), paid: got.toFixed(2), waiting: waiting.toFixed(2), received: amount - got < 1 }
  })
  return { docNo, date: '2026-10-08', status: 'CONFIRMED', onHold: false, side: 'conts', sideFrom: 'contract', brand: 'The Conts', salespersonId: 'e-ada', customer: 'MR LIM', projectCode: 'P1', projectName: 'Setia 12',
    total: total.toFixed(2), paid: (paid + unconfirmed).toFixed(2), balance: (total - paid - unconfirmed).toFixed(2), payments: [], variations: [], plan, updatedAt: null, ...over }
}
let ERP = []
const sync = async () => {
  await as(null, 'anon')
  const { run } = await one('SELECT conts_orders_start($1)', [KEY])
  await one('SELECT conts_orders_people($1, $2, 0, $3)', [run, J(PEOPLE), KEY])
  await one('SELECT conts_orders_ingest($1, $2, $3)', [run, J(ERP), KEY])
  const done = await one('SELECT conts_orders_finish($1, $2, $3)', [run, ERP.map(o => o.docNo), KEY])
  await as(HR); return done
}
const put = async (...orders) => { for (const o of orders) ERP = [...ERP.filter(x => x.docNo !== o.docNo), o]; return sync() }
const bill = async doc => (await root(`SELECT order_total::float AS total, paid_amount::float AS paid, deposit_needed::float AS needs, deposit_reached AS open, standing, cancelled FROM sales_orders WHERE order_no = $1`, [doc]))[0]
const state = async doc => Object.values((await root('SELECT bill_state, bill_note FROM conts_orders WHERE doc_no = $1', [doc]))[0])

// Before: an order waits for the ERP's first batch. One is already paid out whole.
await put(order('SO-1', 11_000), order('SO-2', 40_000, 8000, { terms: false }), order('SO-3', 20_000, 3000), order('DC-1', 30_000, 0, { side: 'dream_crafter', brand: 'Dream Crafter', salespersonId: 'e-ben' }))
await db.exec('RESET ROLE')
await q(`INSERT INTO comm_order_releases (sub_department_id, order_no, run_id, staff_id, period_month, order_period_month) VALUES ($1, 'SO-3', gen_random_uuid(), $2, '2026-10-01', '2026-10-01')`, [IR, ADA])
const before = await q(`SELECT order_no, deposit_needed::float AS needs, deposit_reached AS open FROM sales_orders ORDER BY 1`)
check(before, [{ order_no: 'DC-1', needs: 4500, open: false }, { order_no: 'SO-1', needs: 1650, open: false }, { order_no: 'SO-2', needs: null, open: false }, { order_no: 'SO-3', needs: 3000, open: true }], 'before: the ERP’s own first batch')
const months = () => root(`SELECT s.name, b.period_month::text AS month FROM sales_import_batches b JOIN comm_sub_departments s ON s.id = b.sub_department_id WHERE b.source = 'conts_erp' AND b.period_month <> '2026-10-01' ORDER BY 1`)
check(await months(), [], 'a month was there only once an order was signed in it')

// ── The migration, twice ─────────────────────────────────────────────────────
const sql = await migration('20261226080000_payment_tranches')
await db.exec(sql)
const once = await bodies()
await db.exec(sql)
check(await bodies(), once, 'run again, it changes nothing')
check(await q(`SELECT order_no, deposit_needed::float AS needs, deposit_reached AS open FROM sales_orders ORDER BY 1`), before, 'with no tranches set, every order waits for what it did')
check((await bill('SO-1')).standing, { total: 11000, collected: 0, stopped: null }, 'where each order stands is kept')
check((await bill('SO-2')).standing, { total: 40000, collected: 8000, stopped: null }, 'one with no terms: what the ERP counts as paid')

// ── Which tranches may be saved ──────────────────────────────────────────────
const HALVES = [{ paid: 0.15, pays: 0.5 }, { paid: 1, pays: 0.5 }]
const setSteps = async (scheme, steps) => { await as(HR); return q('UPDATE comm_schemes SET payout_steps = $2 WHERE id = $1 RETURNING id', [scheme, steps === null ? null : J(steps)]) }
const many = Array.from({ length: 13 }, (_, i) => ({ paid: i / 100, pays: i === 0 ? 1 : 0 }))
for (const [steps, what] of [[[], 'none'], [[{ paid: 0.15, pays: 0.5 }], '50% in all'], [[{ paid: 0.5, pays: 0.5 }, { paid: 0.5, pays: 0.5 }], 'two at the same share'], [[{ paid: 1, pays: 0.5 }, { paid: 0.15, pays: 0.5 }], 'out of order'],
  [[{ paid: 1.2, pays: 1 }], 'more than the order'], [[{ paid: 0.5, pays: 1.5 }, { paid: 1, pays: -0.5 }], 'a negative payout'], [[{ paid: '0.5', pays: 1 }], 'words'], [[{ paid: 0.5 }], 'half a tranche'], [many, 'thirteen']]) {
  await refused(() => setSteps(IR_SCHEME, steps), '23514', `refused: ${what}`)
  if (steps.every(s => typeof s.paid === 'number' && typeof s.pays === 'number')) check(payoutStepsProblem(steps) === null, false, `and the page refuses the same: ${what}`)
}
await refused(() => setSteps(FAIR_SCHEME, HALVES), /comes? from The Conts ERP/, 'Fair keeps its deposit')
check(await one('SELECT comm_payout_steps_ok($1)', [J([{ paid: 0.1, pays: 0.3333 }, { paid: 0.5, pays: 0.3333 }, { paid: 1, pays: 0.3334 }])]), true, 'thirds, to the hundredth')

// ── Set: what each order waits for changes at once ───────────────────────────
await setSteps(IR_SCHEME, HALVES)
check(await root(`SELECT order_no, deposit_needed::float AS needs, deposit_reached AS open FROM sales_orders ORDER BY 1`), [{ order_no: 'DC-1', needs: 4500, open: false }, { order_no: 'SO-1', needs: 1650, open: false },
  { order_no: 'SO-2', needs: 6000, open: true }, { order_no: 'SO-3', needs: 3000, open: true }], 'one with no terms in the ERP waits for ours — RM 8,000 of 40,000 is 20%; DC’s follow DC’s scheme')
await setSteps(IR_SCHEME, [{ paid: 0.3, pays: 1 }])
check([(await bill('SO-1')).needs, (await bill('SO-2')).needs, (await bill('SO-2')).open, (await bill('SO-3')).needs], [3300, 12000, false, 3000], 'changed, they follow; one already paid out keeps the answer it was paid on')
await setSteps(IR_SCHEME, null)
check([(await bill('SO-1')).needs, (await bill('SO-2')).needs], [1650, null], 'switched off, the ERP’s first batch again')
await setSteps(IR_SCHEME, HALVES)

// ── The database and the engine open the same share ──────────────────────────
await db.exec('RESET ROLE')
const sets = [HALVES, [{ paid: 0, pays: 0.2 }, { paid: 0.3333, pays: 0.3 }, { paid: 0.95, pays: 0 }, { paid: 1, pays: 0.5 }], [{ paid: 0.1, pays: 0 }, { paid: 0.65, pays: 1 }]]
const cases = sets.flatMap(steps => [11_000, 85_594, 55_855.5, 333.33, 1, 0, -500].flatMap(total => [0, 0.5, 0.01, 0.1, 0.15, 1 / 3, 0.65, 0.95, 1].flatMap(share => [-1.01, -1, -0.99, 0].map(off => ({ steps, total, paid: Math.max(0, Math.round((total * share + off) * 100) / 100) })))))
const answers = await q(`SELECT comm_payout_share(x -> 'steps', (x ->> 'total')::numeric, (x ->> 'paid')::numeric)::float AS share, comm_payout_needs(x -> 'steps', (x ->> 'total')::numeric)::float AS needs FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS t(x, n) ORDER BY n`, [J(cases)])
const apart = cases.flatMap((c, i) => (answers[i].share === openShare(c.steps, c.total, c.paid) && answers[i].needs === firstNeeds(c.steps, c.total) ? [] : [{ ...c, database: answers[i], engine: [openShare(c.steps, c.total, c.paid), firstNeeds(c.steps, c.total)] }]))
check([cases.length > 700, apart], [true, []], 'every order, one share and one first payment')

// ── Money that is in, and money finance has not confirmed ────────────────────
await as(HR)
await put(order('SO-1', 11_000, 0, { unconfirmed: 1650 }))
check([(await bill('SO-1')).paid, (await bill('SO-1')).standing.collected, (await bill('SO-1')).open], [1650, 0, false], 'recorded, not confirmed: not in')
await put(order('SO-1', 11_000, 1650))
check([(await bill('SO-1')).standing.collected, (await bill('SO-1')).open], [1650, true], 'confirmed: its first tranche is open')

// ── A close keeps what it paid ───────────────────────────────────────────────
const part = (order_no, over = {}) => ({ order_id: id(900), order_no, order_date: '2026-10-08', sale_month: '2026-10-01', component: 'own', seller_id: ADA, brand: 'THE CONTS', total: 11000, basis: 11000, rate: 0.03, factor: 1, share: 0.5, amount: 165, paid_before: 0, ...over })
const close = async (staff, month, parts, released = []) => { await as(HR); return one('SELECT comm_close_salespeople($1, $2, $3)', [IR, month, J([{ staff_id: staff, total_commission: parts.reduce((s, p) => s + p.amount, 0), personal_commission: 0, override_commission: 0,
  summary: {}, statement: null, released_orders: released.map(order_no => ({ order_no, staff_id: staff, order_period_month: '2026-10-01', product_revenue: 11000 })), order_ids: [], payout_parts: parts }])]) }
const reopen = async (staff, month) => { await as(HR); return one('SELECT comm_reopen_salespeople($1, $2, $3)', [IR, month, [staff]]) }
const parts = staff => root(`SELECT c.period_month::text AS month, p ->> 'order_no' AS doc, (p ->> 'amount')::float AS amount FROM comm_salesperson_closes c, jsonb_array_elements(c.payout_parts) p WHERE c.staff_id = $1 AND c.reopened_at IS NULL ORDER BY 1, 2`, [staff])
await refused(() => close(ADA, '2026-10-01', [part('SO-1', { paid_before: 10 })]), /What was paid on SO-1 has changed/, 'a first part that says something was paid before')
check(await close(ADA, '2026-10-01', [part('SO-1')], ['SO-1']), 1, 'October pays half')
check(await parts(ADA), [{ month: '2026-10-01', doc: 'SO-1', amount: 165 }], 'kept with the close')
check(await root(`SELECT order_no, period_month::text AS month FROM comm_order_releases WHERE order_no = 'SO-1'`), [{ order_no: 'SO-1', month: '2026-10-01' }], 'and the sale is counted once, in October')
await refused(() => close(ADA, '2026-11-01', [part('SO-1', { share: 1, amount: 165 })]), /What was paid on SO-1 has changed/, 'a balance worked out before October paid')
check(await close(ADA, '2026-11-01', [part('SO-1', { share: 1, amount: 165, paid_before: 165 })]), 1, 'November pays the rest')
check(await root('SELECT period_month::text AS month, commission_synced_amount::float AS amount FROM hr_monthly_payroll WHERE staff_id = $1 ORDER BY 1', [ADA]), [{ month: '2026-10-01', amount: 165 }, { month: '2026-11-01', amount: 165 }], 'each month’s payroll takes its own')
await refused(() => close(ADA, '2026-12-01', [part('SO-1', { share: 1, amount: 165, paid_before: 165 })]), /What was paid on SO-1 has changed/, 'the same balance again')
await close(BEN, '2026-10-01', [part('SO-1', { component: 'override', rate: 0.005, amount: 27.5 })])
check(await parts(BEN), [{ month: '2026-10-01', doc: 'SO-1', amount: 27.5 }], 'whoever overrides them has their own')

await refused(() => reopen(ADA, '2026-10-01'), /ADA was paid the rest of SO-1 in November 2026 — reopen that month first/, 'October waits for November')
await refused(() => root(`UPDATE comm_salesperson_closes SET payout_parts = '[]' WHERE staff_id = $1`, [ADA]), /A closed month is locked/, 'what a close paid is locked with it')
await refused(() => root(`UPDATE comm_salesperson_closes SET payout_parts = '[]', reopened_at = now() WHERE staff_id = $1 AND period_month = '2026-11-01'`, [ADA]), /A closed month is locked/, 'reopening changes nothing else of it')
check([await reopen(ADA, '2026-11-01'), await parts(ADA)], [1, [{ month: '2026-10-01', doc: 'SO-1', amount: 165 }]], 'November reopened: its half is not paid any more')
check(await reopen(ADA, '2026-10-01'), 1, 'then October may be')
check(await reopen(BEN, '2026-10-01'), 1, 'one person’s months never hold another’s')
await close(ADA, '2026-10-01', [part('SO-1')], ['SO-1'])

// ── Its ERP moves on, its bill stays as it was counted ───────────────────────
await put(order('SO-1', 11_000, 11_000))
check([await bill('SO-1'), await state('SO-1')], [{ total: 11000, paid: 11000, needs: 1650, open: true, cancelled: false, standing: { total: 11000, collected: 11000, stopped: null } }, ['written', null]], 'paid in full: the rest of its commission may be')
await put(order('SO-1', 16_000, 11_000, { variations: [{ no: 'VO-1', on: '2026-11-20', amount: '5000.00' }] }))
check([await bill('SO-1'), await state('SO-1')], [{ total: 11000, paid: 11000, needs: 1650, open: true, cancelled: false, standing: { total: 16000, collected: 11000, stopped: null } },
  ['written', 'Its total changed after its commission began: the next tranche follows it']], 'a variation: October’s bill stands, the next tranche follows the order')
await put(order('SO-1', 16_000, 11_000, { onHold: true }))
check([(await bill('SO-1')).standing.stopped, (await bill('SO-1')).cancelled, (await state('SO-1'))[0]], ['On hold in the ERP', false, 'held'], 'on hold: a person looks, and nothing more is paid on it')
await put(order('SO-1', 16_000, 16_000))
check([(await bill('SO-1')).standing, (await state('SO-1'))[0]], [{ total: 16000, collected: 16000, stopped: null }, 'written'], 'and back')
await put(order('SO-3', 21_000, 3000))
check([(await bill('SO-3')).total, (await state('SO-3'))[1]], [20000, 'Changed in the ERP after its commission was given in October 2026'], 'an order paid out whole is held as before when it changes')
await db.exec('RESET ROLE'); await q(`UPDATE comm_runs SET status = 'applied' WHERE sub_department_id = $1 AND period_month = '2026-10-01'`, [IR]); await as(HR)
await put(order('SO-1', 17_000, 16_000))
check((await bill('SO-1')).standing.total, 16000, 'a month a whole run paid is not touched at all')
await db.exec('RESET ROLE'); await q(`UPDATE comm_runs SET status = 'draft' WHERE sub_department_id = $1 AND period_month = '2026-10-01'`, [IR]); await as(HR)
await put(order('SO-2', 42_000, 8000, { terms: false }))
check(await bill('SO-2'), { total: 42000, paid: 8000, needs: 6300, open: true, cancelled: false, standing: { total: 42000, collected: 8000, stopped: null } }, 'an order nobody was paid on follows its ERP whole')
await put(order('SO-2', 42_000, 8000, { terms: false, status: 'CANCELLED' }))
check([(await bill('SO-2')).cancelled, (await bill('SO-2')).standing.stopped], [true, 'Cancelled in the ERP'], 'cancelled before anything was paid')

// ── A month to pay the rest in ───────────────────────────────────────────────
check(await months(), [{ name: 'DC', month: THIS }, { name: 'IR', month: THIS }], 'the current month is there, though no order was signed in it')
await sync()
check((await months()).length, 2, 'once')

// ── What the Revenue app reads ───────────────────────────────────────────────
const book = await one('SELECT member_conts_orders($1, null, true)', [IR])
check([book.tranches, book.orders.find(o => o.doc === 'SO-1').collected, book.orders.find(o => o.doc === 'SO-1').total], [HALVES, 16000, 17000], 'the tranches, and what of each order counts toward them')
check((await one('SELECT member_conts_orders($1, null, true)', [DC])).tranches, null, 'DC has none')

// ── Who may call what ────────────────────────────────────────────────────────
await db.exec('RESET ROLE')
const may = (role, fn) => one('SELECT has_function_privilege($1, $2::regprocedure, $3)', [role, fn, 'EXECUTE'])
const inside = ['comm_payout_share(jsonb,numeric,numeric)', 'comm_payout_needs(jsonb,numeric)', 'conts_collected(numeric,jsonb)', 'conts_order_standing(conts_orders,text)', 'comm_payout_steps_guard()', 'comm_payout_steps_follow()']
check(await Promise.all(inside.flatMap(fn => [may('anon', fn), may('authenticated', fn)])), inside.flatMap(() => [false, false]), 'the helpers are the database’s own')
check([await may('anon', 'comm_payout_steps_ok(jsonb)'), await may('authenticated', 'comm_payout_steps_ok(jsonb)')], [false, true], 'the check runs as whoever saves the rules')
check(await q(`SELECT proname FROM pg_proc WHERE proname ~ '^(comm_payout|conts_collected|conts_order_standing)' AND NOT coalesce(proconfig::text LIKE '%search_path=%', false)`), [], 'every one of them fixes its search path')

// ── 20261226100000: a cancelled order's commission comes back by itself ──────
const second = await migration('20261226100000_a_cancelled_order_s_commission_comes_back')
const two = async () => (await bodies()).filter(r => r.proname.startsWith('conts_'))
check(await two(), [{ proname: 'conts_order_bill', md5: '217ea6255d6089c9b1782884741301fe' }, { proname: 'conts_orders_finish', md5: '4355797d8a95ab357bc748cd9f3fcdab' }], 'the two it changes are production’s, as the tranches left them')
await db.exec(second)
const later = await two()
await db.exec(second)
check(await two(), later, 'run again, it changes nothing')
check([(await bill('SO-1')).standing, (await bill('SO-2')).standing.cancelled_on, (await bill('SO-3')).standing.cancelled_on], [{ total: 17000, collected: 16000, first_due: 2550, first_in: true, stopped: null, cancelled_on: null }, TODAY, null], 'the orders already here say it: one standing, one cancelled, one standing')
check([await one(`SELECT to_regprocedure('conts_order_standing(conts_orders,text)')::text`), await may('anon', 'conts_order_standing(conts_orders,text,jsonb)'), await may('authenticated', 'conts_order_standing(conts_orders,text,jsonb)')], [null, false, false], 'one reading of where an order stands, the database’s own')

await as(HR)
await put(order('SO-1', 17_000, 16_000, { status: 'CANCELLED' }))
const BACK = 'Cancelled in the ERP: what was paid of its commission is taken back'
check([await bill('SO-1'), await state('SO-1')], [{ total: 11000, paid: 16000, needs: 1650, open: true, cancelled: false, standing: { total: 17000, collected: 16000, first_due: 2550, first_in: true, stopped: 'Cancelled in the ERP', cancelled_on: TODAY } }, ['out', BACK]],
  'cancelled after October paid on it: its bill stands as it was counted, the day is kept, and nobody has to look')
await root(`UPDATE sales_orders SET standing = standing || '{"cancelled_on": "2026-11-20"}' WHERE order_no = 'SO-1'`)
await put(order('SO-1', 17_000, 0, { status: 'CANCELLED' }))
check([(await bill('SO-1')).standing.collected, (await bill('SO-1')).standing.cancelled_on], [0, '2026-11-20'], 'its money given back later: the day stays the first')
await put(order('SO-1', 17_000, 16_000))
check([(await bill('SO-1')).standing.cancelled_on, (await state('SO-1'))[0]], [null, 'written'], 'back in the ERP: it stands again')
await put(order('SO-1', 17_000, 16_000, { onHold: true }))
check([(await bill('SO-1')).standing.stopped, (await bill('SO-1')).standing.cancelled_on, (await state('SO-1'))[0]], ['On hold in the ERP', null, 'held'], 'on hold is no cancellation: a person looks, as before')
ERP = ERP.filter(o => o.docNo !== 'SO-1')
await sync()
check([(await bill('SO-1')).standing.cancelled_on, (await state('SO-1'))[0], /^No longer one of our people’s in the ERP: what was paid/.test((await state('SO-1'))[1])], [TODAY, 'out', true], 'gone from the ERP: the same as cancelled')
await put(order('SO-3', 20_000, 3000, { status: 'CANCELLED' }))
check(await state('SO-3'), ['held', 'Changed in the ERP after its commission was given in October 2026: cancelled in the ERP'], 'one whose close kept nothing of it (from before there were parts) still waits for a person')

// Whether the ERP's own first batch is in, for an order no tranches are set for: of the total as it is now.
await put(order('SO-1', 30_000, 2000))
check([(await bill('SO-1')).standing.first_due, (await bill('SO-1')).standing.first_in], [4500, false], 'a variation: what was in is not the first payment of the bigger order')

// A month reopened takes the ERP's word at the next sync, though nothing has changed there since.
await put(order('SO-1', 17_000, 16_000, { status: 'CANCELLED' }))
check([await reopen(ADA, '2026-10-01'), (await bill('SO-1')).cancelled], [1, false], 'October reopened')
await sync()
check([(await bill('SO-1')).cancelled, (await bill('SO-1')).standing.cancelled_on, await state('SO-1')], [true, TODAY, ['out', 'Cancelled in the ERP']], 'the cancelled order leaves it')
await put(order('SO-1', 11_000, 11_000))
await close(ADA, '2026-10-01', [part('SO-1')], ['SO-1'])
await put(order('SO-1', 12_000, 11_000))
check([(await bill('SO-1')).total, await state('SO-1')], [11000, ['written', 'Its total changed after its commission was given: a later month settles it']], 'a total that moved is the next month’s to settle')
await reopen(ADA, '2026-10-01')
await sync()
check([(await bill('SO-1')).total, (await state('SO-1'))[1]], [12000, null], 'and reopened, October counts it as it is now')

console.log(`payment tranches: ${checks} checks passed`)
console.log(Object.fromEntries(later.map(r => [r.proname, r.md5])))
console.log(Object.fromEntries(once.map(r => [r.proname, r.md5])))
