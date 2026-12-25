// Local PostgreSQL regression for 20261226010000 (The Conts ERP's sales orders on Commission Calculation) and 20261226030100 (the
// first payment is the ERP's own first batch). Both run VERBATIM, twice, over production's own month locks, batch / order / line guards, manual exclusion, ignored agents and moves
// (cut from the migrations that hold them, md5-checked against production, 2026-12-26) and stand-ins for the permissions.
// Under test: only our people's orders are kept; The Conts' are IR's bills and Dream Crafter's DC's; what the ERP changes is
// followed, and what was paid is not touched; 10% claimed in two parts, the first when the ERP says its first batch is in, which
// is also what its bill waits for; who may do what; Fair is left as it was. No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refused = async (run, code, what) => { await assert.rejects(run, e => (code instanceof RegExp ? code.test(e.message) : e.code === code) || assert.fail(`${what}: ${e.code} ${e.message}`), what); checks++ }
const migration = async name => (await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')).replace(/\r/g, '')

// Production's functions, as the repo holds them (the text, or the text without its comment lines: one was applied so).
const live = {
  '20260911020000_commission_order_sub_departments': { commission_order_period_locked: '1cc2abf204556e6e500458bc2ed65e1c', lock_commission_order_periods: '110b114fb8379b47c2a0beeaa5bf29cc',
    guard_commission_batch_scope: '322735621698a7136c2d305761c280c0', guard_commission_order_scope: 'f249b59d7f9b4834adfd38076cd3666f', guard_commission_order_child: 'dde376b3715ff2f75859127e5f8ac7d2' },
  '20260905010000_erp_live_sync': { erp_sync_refresh_batch: '4cfbe35751c9235139941174b4782470' },
  '20260927020000_bills_not_counted_by_hand': { sales_order_excluded_by_hand: '7216ddf2b362a0254079edc04d69f217', sales_orders_apply_manual_exclusion: 'd710c06b20487cbebe24cdd9d4711d1e', sales_order_exclusions_apply: '184f8f92c12bc9f51e0d6781865f6989', sales_order_exclusions_guard: '668b2cdb68a609f97e0854e345b09a23' },
  '20260919030000_ignored_agents': { erp_sync_agent_ignored: '7ca880e4f7894848713d3553c9c7179b', sales_orders_apply_ignored_agent: '88456e3f3ba78a7a4bcf0692e81179c4' },
  '20261012170000_move_a_bill_to_another_salesperson': { sales_orders_keep_reassignment: '48ef4003af12569d354a4c870f704898', sales_order_reassignments_apply: '72df69f45f06a0fe8a29c10991c3782a', sales_order_reassignments_guard: 'fbe31d63435ebfb9a9cfee79c7b714df' },
  '20260924010000_sales_order_shares': { sales_order_shares_guard: '682faa11fa480ba73f56122390a9ff1f' },
  // Production's copy of this one ends its lines with a carriage return: the same text without them.
  '20261110160000_half_comm': { sales_order_half_comm_guard: '1aea05047a3f2ce6ae2a07e047536699' },
  '20261114200000_bill_no_commission': { sales_order_no_comm_guard: '69699d0b45f93713872d2eecf9aa3675' },
  '20261127140500_fair_margin_ladder_comm_ratio': { sales_order_comm_ratios_guard: '9329bc96b7b9eae674668e357fac8f24' },
}
const production = {}
for (const [file, names] of Object.entries(live)) {
  const text = await migration(file)
  for (const [name, md5] of Object.entries(names)) {
    const at = [...text.matchAll(new RegExp(`create\\s+or\\s+replace\\s+function\\s+(?:public\\.)?${name}\\s*\\(`, 'gi'))].at(-1).index
    const quote = /\bas\s+(\$[a-z_]*\$)/i.exec(text.slice(at)), from = at + quote.index + quote[0].length, to = text.indexOf(quote[1], from)
    const bare = text.slice(from, to).replace(/^[ \t]*--[^\n]*\n/gm, '')
    check([text.slice(from, to), bare].some(t => createHash('md5').update(t).digest('hex') === md5), true, `${name} is production's`)
    production[name] = text.slice(at, text.indexOf(';', to) + 1)
  }
}

const EDITOR = id(1), MANAGER = id(2), VIEWER = id(3), NOBODY = id(4), CYRUS_LOGIN = id(5)
const REV = id(10), FIN = id(11), IR = id(20), DC = id(21), FAIR = id(22), IR_SCHEME = id(30), DC_SCHEME = id(31)
const ADA = id(41), BEN = id(42), CYRUS = id(43), JIN = id(44), FAY = id(45), ZOE = id(46)
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  CREATE TABLE users (id uuid PRIMARY KEY, name text, email text);
  CREATE TABLE departments (id uuid PRIMARY KEY, name text, payroll_source text NOT NULL DEFAULT 'imported');
  CREATE TABLE companies (id uuid PRIMARY KEY, name text);
  CREATE TABLE hr_staff_costs (id uuid PRIMARY KEY, employee_name text, email text, user_id uuid, department_id uuid, status text NOT NULL DEFAULT 'active', resignation_date date, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE comm_hierarchy (staff_id uuid, effective_from date, effective_to date);
  CREATE TABLE comm_cutovers (sub_department_id uuid PRIMARY KEY, first_paid_month date, set_at timestamptz);
  CREATE FUNCTION erp_feed_month_closed(uuid, date) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM comm_cutovers WHERE sub_department_id = $1 AND $2 < first_paid_month) $$;
  CREATE TABLE comm_sub_departments (id uuid PRIMARY KEY, name text, department_id uuid);
  CREATE TABLE comm_schemes (id uuid PRIMARY KEY, sub_department_id uuid, is_active boolean NOT NULL DEFAULT true, effective_from date, effective_to date);
  CREATE TABLE comm_brands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid NOT NULL, code text NOT NULL, name text NOT NULL, own_scheme boolean NOT NULL DEFAULT false, note text, UNIQUE (scheme_id, code));
  CREATE TABLE comm_item_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid NOT NULL, item_group text NOT NULL, commissionable boolean NOT NULL, note text, UNIQUE (scheme_id, item_group));
  CREATE TABLE conts_sku_sync (id boolean PRIMARY KEY DEFAULT true, key_hash text);
  CREATE TABLE comm_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sub_department_id uuid, period_month date, status text);
  CREATE TABLE comm_order_releases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_no text, run_id uuid, sub_department_id uuid, order_period_month date);
  CREATE TABLE comm_ignored_agents (agent_key text PRIMARY KEY, erp_salesperson_id text);
  CREATE TYPE sales_import_status AS ENUM ('draft', 'committed', 'superseded');
  CREATE TABLE sales_import_batches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), period_month date NOT NULL, file_name text NOT NULL, row_count int NOT NULL DEFAULT 0, order_count int NOT NULL DEFAULT 0,
    cancelled_count int NOT NULL DEFAULT 0, unmatched_agent_count int NOT NULL DEFAULT 0, status sales_import_status NOT NULL DEFAULT 'draft', notes text, superseded_at timestamptz,
    source text NOT NULL DEFAULT 'file', last_synced_at timestamptz, sub_department_id uuid NOT NULL,
    CONSTRAINT sales_import_batches_source_check CHECK (source IN ('file', 'erp_sync')));
  CREATE UNIQUE INDEX uq_sales_batch_committed_per_sub_period ON sales_import_batches (sub_department_id, period_month) WHERE status = 'committed';
  CREATE TABLE sales_orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES sales_import_batches ON DELETE CASCADE, period_month date NOT NULL, order_no text NOT NULL,
    order_date date NOT NULL, event_date date NOT NULL, customer_name text, agent_name text NOT NULL, agent_key text NOT NULL, staff_id uuid, location text, brand_code text,
    order_total numeric NOT NULL DEFAULT 0, balance numeric, deposit_needed numeric(15,2), deposit_reached boolean, cancelled boolean NOT NULL DEFAULT false, raw jsonb, source text NOT NULL DEFAULT 'file', erp_status text, erp_on_hold boolean NOT NULL DEFAULT false,
    erp_salesperson_id text, erp_company_id bigint, synced_at timestamptz, excluded_reason text, UNIQUE (batch_id, order_no),
    CONSTRAINT sales_orders_source_check CHECK (source IN ('file', 'erp_sync')));
  CREATE TABLE sales_order_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES sales_orders ON DELETE CASCADE, line_no int NOT NULL, item_group text NOT NULL, product_code text NOT NULL,
    product_name text, qty numeric NOT NULL DEFAULT 0, unit_price numeric NOT NULL DEFAULT 0, line_amount numeric NOT NULL DEFAULT 0, brand_code text, cost_source text);
  CREATE TABLE sales_order_exclusions (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, note text);
  CREATE TABLE sales_order_reassignments (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, staff_id uuid, from_staff_id uuid);
  CREATE TABLE comm_agent_aliases (agent_key text, erp_salesperson_id text, staff_id uuid);
  CREATE TABLE sales_order_half_comm (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, note text);
  CREATE TABLE sales_order_no_comm (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, note text);
  CREATE TABLE sales_order_comm_ratios (order_id uuid PRIMARY KEY REFERENCES sales_orders ON DELETE CASCADE, ratio numeric(5,4) NOT NULL, note text);
  CREATE TABLE sales_order_shares (order_id uuid REFERENCES sales_orders ON DELETE CASCADE, staff_id uuid, share_pct numeric(5,4) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (order_id, staff_id));
  CREATE TABLE comm_salesperson_closes (reopened_at timestamptz, order_ids uuid[]);
  CREATE FUNCTION erp_sync_sub_department() RETURNS uuid LANGUAGE sql AS $$ SELECT '${FAIR}'::uuid $$;
  -- What each login may: the actions of its title.
  CREATE FUNCTION has_any_action(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT CASE auth.uid() WHEN '${EDITOR}' THEN p && array['revenue.view', 'revenue.edit'] WHEN '${MANAGER}' THEN p && array['revenue.view', 'revenue.edit', 'revenue.manage']
                           WHEN '${VIEWER}' THEN p && array['revenue.view'] ELSE false END $$;
  CREATE FUNCTION has_scope(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IN ('${EDITOR}', '${MANAGER}', '${VIEWER}') AND 'hr' = ANY (p) $$;
  CREATE FUNCTION may_read(text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT has_any_action(array['revenue.view']) $$;
  CREATE FUNCTION tab_write_guard(text[], text[]) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
    IF current_setting('test.box_closed', true) = 'on' THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $$;
  CREATE TABLE audit_tables (table_name text PRIMARY KEY, mode text);
  CREATE FUNCTION audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_keys text[] DEFAULT '{}', p_labels text[] DEFAULT '{}', p_diff boolean DEFAULT false, p_reason text DEFAULT null)
    RETURNS text LANGUAGE sql AS $$ INSERT INTO audit_tables VALUES (p_table, p_mode) ON CONFLICT (table_name) DO UPDATE SET mode = excluded.mode RETURNING mode $$;
`)
for (const body of Object.values(production)) await db.exec(body)
await db.exec(`
  CREATE TRIGGER sales_import_batches_scope BEFORE INSERT OR DELETE OR UPDATE ON sales_import_batches FOR EACH ROW EXECUTE FUNCTION guard_commission_batch_scope();
  CREATE TRIGGER sales_orders_commission_scope BEFORE INSERT OR DELETE OR UPDATE ON sales_orders FOR EACH ROW EXECUTE FUNCTION guard_commission_order_scope();
  CREATE TRIGGER sales_order_lines_commission_scope BEFORE INSERT OR DELETE OR UPDATE ON sales_order_lines FOR EACH ROW EXECUTE FUNCTION guard_commission_order_child();
  CREATE TRIGGER sales_orders_ignored_agent BEFORE INSERT OR UPDATE ON sales_orders FOR EACH ROW EXECUTE FUNCTION sales_orders_apply_ignored_agent();
  CREATE TRIGGER sales_orders_manual_exclusion BEFORE INSERT OR UPDATE ON sales_orders FOR EACH ROW EXECUTE FUNCTION sales_orders_apply_manual_exclusion();
  CREATE TRIGGER sales_orders_reassigned BEFORE UPDATE OF staff_id ON sales_orders FOR EACH ROW EXECUTE FUNCTION sales_orders_keep_reassignment();
  CREATE TRIGGER sales_order_reassignments_apply AFTER INSERT OR DELETE OR UPDATE ON sales_order_reassignments FOR EACH ROW EXECUTE FUNCTION sales_order_reassignments_apply();
  CREATE TRIGGER sales_order_exclusions_apply AFTER INSERT OR DELETE ON sales_order_exclusions FOR EACH ROW EXECUTE FUNCTION sales_order_exclusions_apply();
  CREATE TRIGGER sales_order_exclusions_guard BEFORE INSERT OR DELETE OR UPDATE ON sales_order_exclusions FOR EACH ROW EXECUTE FUNCTION sales_order_exclusions_guard();
  CREATE TRIGGER sales_order_reassignments_guard BEFORE INSERT OR DELETE OR UPDATE ON sales_order_reassignments FOR EACH ROW EXECUTE FUNCTION sales_order_reassignments_guard();
  CREATE TRIGGER sales_order_shares_guard BEFORE INSERT OR DELETE OR UPDATE ON sales_order_shares FOR EACH ROW EXECUTE FUNCTION sales_order_shares_guard();
  CREATE TRIGGER sales_order_half_comm_guard BEFORE INSERT OR DELETE OR UPDATE ON sales_order_half_comm FOR EACH ROW EXECUTE FUNCTION sales_order_half_comm_guard();
  CREATE TRIGGER sales_order_no_comm_guard BEFORE INSERT OR DELETE OR UPDATE ON sales_order_no_comm FOR EACH ROW EXECUTE FUNCTION sales_order_no_comm_guard();
  CREATE TRIGGER sales_order_comm_ratios_guard BEFORE INSERT OR DELETE OR UPDATE ON sales_order_comm_ratios FOR EACH ROW EXECUTE FUNCTION sales_order_comm_ratios_guard();
  INSERT INTO users VALUES ('${EDITOR}', 'HR', 'hr@x.my'), ('${MANAGER}', 'Principal', 'p@x.my'), ('${VIEWER}', 'Looks', 'v@x.my'), ('${CYRUS_LOGIN}', 'CYRUS', 'Shared@x.my');
  INSERT INTO departments VALUES ('${REV}', 'Revenue Department', 'commission'), ('${FIN}', 'Finance', 'imported');
  INSERT INTO companies VALUES ('${id(90)}', 'The Cont Sdn Bhd'), ('${id(91)}', 'Dream Crafter Sdn Bhd');
  INSERT INTO comm_sub_departments VALUES ('${IR}', 'IR', '${REV}'), ('${DC}', 'DC', '${REV}'), ('${FAIR}', 'Fair', '${REV}');
  INSERT INTO comm_schemes VALUES ('${IR_SCHEME}', '${IR}', true, '2026-09-01', null), ('${DC_SCHEME}', '${DC}', true, '2026-11-01', null), ('${id(32)}', '${FAIR}', true, '2026-06-01', null);
  INSERT INTO hr_staff_costs (id, employee_name, email, user_id, department_id) VALUES ('${ADA}', 'ADA', ' Ada@X.my ', null, '${REV}'), ('${BEN}', 'BEN', null, null, '${REV}'),
    ('${JIN}', 'TAN JIN YANG', 'shared@x.my', null, '${REV}'), ('${CYRUS}', 'CYRUS', null, '${CYRUS_LOGIN}', '${REV}'), ('${FAY}', 'FAY', 'fay@x.my', null, '${FIN}'), ('${ZOE}', 'ZOE', 'zoe@x.my', null, '${REV}');
  INSERT INTO conts_sku_sync VALUES (true, encode(sha256(convert_to('the key both sides hold, long enough', 'UTF8')), 'hex'));
  INSERT INTO sales_import_batches (id, period_month, file_name, source, status, sub_department_id) VALUES ('${id(70)}', '2026-10-01', 'ERP', 'erp_sync', 'committed', '${FAIR}');
  INSERT INTO sales_orders (batch_id, period_month, order_no, order_date, event_date, agent_name, agent_key, staff_id, order_total, balance, source, erp_status)
    VALUES ('${id(70)}', '2026-10-01', 'HC-SO-2610-001', '2026-10-05', '2026-10-05', 'ADA', 'ADA', '${ADA}', 5000, 0, 'erp_sync', 'CONFIRMED');
`)
const fair = () => q(`SELECT o.*, b.order_count, b.last_synced_at FROM sales_orders o JOIN sales_import_batches b ON b.id = o.batch_id WHERE o.source = 'erp_sync'`)
const fairBefore = await fair()

// In the order production has them, and each again: the second changes nothing.
const sql = await migration('20261226010000_conts_sales_orders'), firstBatch = await migration('20261226030100_conts_first_batch')
await db.exec(sql)
await db.exec(sql)
// production's md5 of the four functions the second one changes, 2026-12-26
check(await q(`SELECT proname, md5(prosrc) AS md5 FROM pg_proc WHERE proname IN ('conts_orders_ingest', 'conts_order_bill', 'conts_claim_rows', 'conts_orders_overview') ORDER BY 1`), [
  { proname: 'conts_claim_rows', md5: '01e67f9077cacc6012bfde88920fd4cd' }, { proname: 'conts_order_bill', md5: '6dd5d971f1bbf79de5775afeb363562e' },
  { proname: 'conts_orders_ingest', md5: 'c3d5ad6ee3937084961f2e4d54b19eb8' }, { proname: 'conts_orders_overview', md5: 'a99adae421e938dfac5ef7c3483cee87' }], 'the functions it changes are production’s')
await db.exec(firstBatch)
const once4 = await q(`SELECT proname, prosrc FROM pg_proc WHERE proname LIKE 'conts\\_%' ORDER BY 1`)
await db.exec(firstBatch)
check(await q(`SELECT proname, prosrc FROM pg_proc WHERE proname LIKE 'conts\\_%' ORDER BY 1`), once4, 'run again, it changes nothing')

// ── What it leaves in place ──────────────────────────────────────────────────
check(await q(`SELECT s.name, f.side, c.name AS company, f.brand_code, f.bill_pct::float, f.first_part::float, f.from_date::text FROM conts_order_feeds f JOIN comm_sub_departments s ON s.id = f.sub_department_id JOIN companies c ON c.id = f.company_id ORDER BY 1`), [
  { name: 'DC', side: 'dream_crafter', company: 'Dream Crafter Sdn Bhd', brand_code: 'DREAM CRAFTER', bill_pct: 0.1, first_part: 0.5, from_date: '2026-09-01' },
  { name: 'IR', side: 'conts', company: 'The Cont Sdn Bhd', brand_code: 'THE CONTS', bill_pct: 0.1, first_part: 0.5, from_date: '2026-09-01' }], 'The Conts → IR, Dream Crafter → DC, 10% in halves')
check(await q('SELECT scheme_id, code, own_scheme FROM comm_brands ORDER BY code'), [{ scheme_id: DC_SCHEME, code: 'DREAM CRAFTER', own_scheme: true }, { scheme_id: IR_SCHEME, code: 'THE CONTS', own_scheme: true }], 'each brand on its own scheme, once')
check(await q('SELECT scheme_id, item_group, commissionable FROM comm_item_groups ORDER BY scheme_id'), [{ scheme_id: IR_SCHEME, item_group: 'RENOVATION', commissionable: true }, { scheme_id: DC_SCHEME, item_group: 'RENOVATION', commissionable: true }], 'what an order sells earns')
check((await q('SELECT table_name FROM audit_tables ORDER BY 1')).map(r => r.table_name), ['conts_claim_lines', 'conts_claims', 'conts_order_feeds', 'conts_order_sync', 'conts_orders', 'conts_salespeople'], 'every table has its line in the audit')
// The live database refuses an API call's UPDATE without a WHERE (safeupdate); PGlite does not, so the functions' text is read.
const bodies = await q(`SELECT proname, prosrc, prosecdef, proconfig FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname LIKE '%conts\\_%'`)
check(bodies.length >= 18, true, 'the functions are read')
const writes = bodies.flatMap(b => [...b.prosrc.replace(/--[^\n]*/g, '').matchAll(/(?:^|;|\bthen|\belse|\bloop|\bbegin)\s+((?:update|delete)\s[^;]*)/gi)].map(m => [b.proname, /\swhere\s/i.test(m[1])]))
check([writes.length > 20, writes.filter(([, named]) => !named)], [true, []], 'every update names its rows')
check(bodies.filter(b => !b.proconfig?.some(c => c.startsWith('search_path='))).map(b => b.proname), [], 'every function fixes its search path')
const may = role => q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE '%conts\\_%' AND has_function_privilege($1, p.oid, 'EXECUTE') ORDER BY 1`, [role]).then(r => r.map(x => x.proname))
const SYNC = ['conts_orders_finish', 'conts_orders_ingest', 'conts_orders_people', 'conts_orders_start', 'conts_orders_stop']
check(await may('anon'), SYNC, 'the publishable key reaches the sync alone, which asks for the ERP’s key')
check(await may('authenticated'), ['conts_claim_cancel', 'conts_claim_save', 'conts_feed_save', 'conts_feeds', 'conts_orders_overview', 'conts_salesperson_decide', 'guard_conts_batch'].sort((a, b) => (a < b ? -1 : 1)), 'and who is signed in, the page’s')
for (const t of ['conts_order_feeds', 'conts_salespeople', 'conts_orders', 'conts_order_sync', 'conts_claims', 'conts_claim_lines'])
  check(await q(`SELECT has_table_privilege('anon', $1, 'SELECT') OR has_table_privilege('authenticated', $1, 'SELECT') OR has_table_privilege('authenticated', $1, 'INSERT') AS open, relrowsecurity AS rls FROM pg_class WHERE oid = $1::regclass`, [t]), [{ open: false, rls: true }], `${t} is read and written by its functions alone`)

// ── Who is asking ────────────────────────────────────────────────────────────
const KEY = 'the key both sides hold, long enough'
const as = async (user, role = 'authenticated') => { await db.exec('RESET ROLE'); await q(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']); await db.exec(`SET ROLE ${role}`) }
const root = async (text, params) => { const was = await one('SELECT current_user'); await db.exec('RESET ROLE'); try { return await q(text, params) } finally { if (was !== 'postgres') await db.exec(`SET ROLE ${was}`) } }
const J = JSON.stringify

await as(null, 'anon')
await refused(() => one('SELECT conts_orders_start(null)'), '42501', 'no key')
await refused(() => one('SELECT conts_orders_start($1)', ['another key']), '42501', 'a wrong key')
await refused(() => one('SELECT conts_orders_overview($1)', [IR]), '42501', 'the page is not the publishable key’s')
await as(MANAGER); await refused(() => one('SELECT conts_orders_start($1)', [KEY]), '42501', 'nor is a sync anybody’s who signs in: a browser hands in no order')
await as(null, 'anon')

// ── People: ours by email, the rest wait for an answer ───────────────────────
const PEOPLE = [{ id: 'e-ada', name: 'Ada', active: true, orders: 3, email: 'ada@x.my' }, { id: 'e-ben', name: 'Ben Ooi', active: true, orders: 2, email: null },
  { id: 'e-shared', name: 'Cyrus', active: true, orders: 1, email: 'shared@x.my' }, { id: 'e-out', name: 'Outsider', active: true, orders: 9, email: null }, { id: 'e-zoe', name: 'Zoe', active: true, orders: 0, email: 'zoe@x.my' }]
const first = await one('SELECT conts_orders_start($1)', [KEY])
check(first.emails, ['ada@x.my', 'shared@x.my', 'zoe@x.my'], 'the Revenue department’s own emails, sign-ins included; nobody else’s')
check(await one('SELECT conts_orders_start($1)', [KEY]), null, 'one sync at a time')
check(await one('SELECT conts_orders_people($1, $2, 4, $3)', [first.run, J(PEOPLE), KEY]), ['e-ada', 'e-shared', 'e-zoe'], 'whose orders to ask for: our people’s alone')
check(await root(`SELECT erp_id, staff_id, matched_by FROM conts_salespeople ORDER BY erp_id`), [{ erp_id: 'e-ada', staff_id: ADA, matched_by: 'email' }, { erp_id: 'e-ben', staff_id: null, matched_by: null },
  { erp_id: 'e-out', staff_id: null, matched_by: null }, { erp_id: 'e-shared', staff_id: CYRUS, matched_by: 'email' }, { erp_id: 'e-zoe', staff_id: ZOE, matched_by: 'email' }], 'one email, two people: the one who signs in with it')

const row = (docNo, over = {}) => ({ docNo, date: '2026-10-08', status: 'CONFIRMED', onHold: false, side: 'conts', sideFrom: 'contract', brand: 'The Conts', salespersonId: 'e-ada', customer: 'MR LIM', projectCode: 'P1', projectName: 'Setia 12',
  total: '100000.00', paid: '0.00', balance: '100000.00', payments: [], variations: [], plan: [], updatedAt: '2026-10-08T03:00:00Z', ...over })
// The payment terms the ERP set, 30% · 50% · 20% unless an order says its own (`terms`, as [label, amount]; none: []). Its money fills them in order: what finance
// confirmed (all of it, unless `unconfirmed` says what is not) and then what still waits. Under a ringgit short is received.
const withTerms = ({ terms, unconfirmed = 0, ...o }) => {
  if (o.plan.length > 0) return o
  const total = Number(o.total), sen = n => Math.round(n * 100)
  let confirmed = sen(Number(o.paid) - unconfirmed), waits = sen(unconfirmed)
  return { ...o, plan: (terms ?? (total > 0 ? [['1ST PAYMENT', total * 0.3], ['2ND PAYMENT', total * 0.5], ['LAST PAYMENT', total * 0.2]] : [])).map(([label, amount], i) => {
    const due = sen(amount), paid = Math.min(Math.max(confirmed, 0), due), waiting = Math.min(waits, due - paid)
    confirmed -= paid; waits -= waiting
    return { seq: i + 1, label, bp: total > 0 ? Math.round((amount / total) * 10000) : 0, amount: (due / 100).toFixed(2), paid: (paid / 100).toFixed(2), waiting: (waiting / 100).toFixed(2), received: due - paid < 100 }
  }) }
}
const pay = (row, ...pays) => { const paid = pays.reduce((a, [, n]) => a + n, 0); return { ...row, paid: String(paid), balance: String(Number(row.total) - paid), payments: pays.map(([on, n]) => ({ on, amount: String(n) })) } }
let ERP = [row('SO-1'), pay(row('SO-2', { side: 'dream_crafter', brand: 'Dream Crafter', salespersonId: 'e-shared', customer: 'MS ONG' }), ['2026-10-09', 30000]), row('SO-3', { date: '2026-11-02', total: '110000.00', balance: '110000.00', variations: [{ no: 'VO-1', on: '2026-11-20', amount: '10000.00' }] }),
  row('SO-0', { date: '2026-08-30' })]
await one('SELECT conts_orders_ingest($1, $2, $3)', [first.run, J([row('SO-9', { salespersonId: 'e-out' })]), KEY])
check(await root('SELECT count(*)::int AS n FROM conts_orders'), [{ n: 0 }], 'an order nobody of ours sold is not kept, even if it were sent')
check(await one('SELECT conts_orders_ingest($1, $2, $3)', [first.run, J(ERP.map(withTerms)), KEY]), 3, 'three kept; one dated before September is not')
check(await one('SELECT conts_orders_finish($1, $2, $3)', [first.run, ERP.map(o => o.docNo), KEY]), { orders: 4, gone: 0, held: 0 }, 'the first sync')
await refused(() => one('SELECT conts_orders_ingest($1, $2, $3)', [first.run, '[]', KEY]), 'PT409', 'a finished run writes nothing more')

// A whole sync, as the portal's server runs one: no session, the ERP's key. Answers how many orders changed.
let who = null
const signIn = async user => { who = user; await as(user) }
const sync = async (orders = ERP, people = PEOPLE) => {
  await as(null, 'anon')
  try {
    const { run } = await one('SELECT conts_orders_start($1)', [KEY]), ours = await one('SELECT conts_orders_people($1, $2, 4, $3)', [run, J(people), KEY])
    const mine = orders.filter(o => ours.includes(o.salespersonId)).map(withTerms), n = await one('SELECT conts_orders_ingest($1, $2, $3)', [run, J(mine), KEY])
    return { changed: n, ...(await one('SELECT conts_orders_finish($1, $2, $3)', [run, mine.map(o => o.docNo), KEY])) }
  } finally { await as(who) }
}
await signIn(EDITOR)
const edit = (docNo, over) => { ERP = ERP.map(o => (o.docNo === docNo ? { ...o, ...(typeof over === 'function' ? over(o) : over) } : o)) }
const bill = async docNo => (await root(`SELECT s.name AS sub, o.period_month::text AS month, o.staff_id, o.order_total::float AS total, o.balance::float AS balance, o.cancelled FROM sales_orders o JOIN sales_import_batches b ON b.id = o.batch_id
  JOIN comm_sub_departments s ON s.id = b.sub_department_id WHERE o.order_no = $1 AND o.source = 'conts_erp'`, [docNo]))[0] ?? null
const state = async docNo => { const r = (await root('SELECT bill_state, bill_note FROM conts_orders WHERE doc_no = $1', [docNo]))[0]; return r ? [r.bill_state, r.bill_note] : null }

const claimRows = async sub => Object.fromEntries((await one('SELECT conts_orders_overview($1)', [sub])).orders.map(o => [o.docNo, [o.part, o.open, o.claimed]]))

// ── The bills ────────────────────────────────────────────────────────────────
check(await bill('SO-1'), { sub: 'IR', month: '2026-10-01', staff_id: ADA, total: 100000, balance: 100000, cancelled: false }, 'The Conts’ order is IR’s bill of its month')
check(await bill('SO-2'), { sub: 'DC', month: '2026-10-01', staff_id: CYRUS, total: 100000, balance: 70000, cancelled: false }, 'Dream Crafter’s is DC’s')
check(await root(`SELECT l.line_no, l.item_group, l.product_code, l.line_amount::float AS amount, l.cost_source, l.brand_code FROM sales_order_lines l JOIN sales_orders o ON o.id = l.order_id WHERE o.order_no = 'SO-3' ORDER BY 1`), [
  { line_no: 1, item_group: 'RENOVATION', product_code: 'ORDER', amount: 100000, cost_source: 'manual', brand_code: 'THE CONTS' }, { line_no: 2, item_group: 'RENOVATION', product_code: 'VO-1', amount: 10000, cost_source: 'manual', brand_code: 'THE CONTS' }], 'as signed, then its variation: the lines are the total')
check(await root(`SELECT order_count, row_count, unmatched_agent_count FROM sales_import_batches WHERE source = 'conts_erp' AND period_month = '2026-11-01'`), [{ order_count: 1, row_count: 2, unmatched_agent_count: 0 }], 'the month’s own counts')
check((await root(`SELECT raw -> 'payments' AS p FROM sales_orders WHERE order_no = 'SO-2'`))[0].p, [{ paid_at: '2026-10-09', amount_sen: 3000000 }], 'its payments, in the shape a bill’s page reads')

check(await sync(), { changed: 0, orders: 4, gone: 0, held: 0 }, 'nothing moved, nothing written')
edit('SO-1', o => pay(o, ['2026-10-10', 40000]))
check([(await sync()).changed, (await bill('SO-1')).balance], [1, 60000], 'a payment follows')
edit('SO-1', { total: '120000.00', balance: '80000.00', variations: [{ no: 'VO-7', on: '2026-10-12', amount: '20000.00' }] }); await sync()
check((await bill('SO-1')).total, 120000, 'so does a variation')
edit('SO-1', { status: 'CANCELLED' }); await sync()
check([(await bill('SO-1')).cancelled, await state('SO-1')], [true, ['out', 'Cancelled in the ERP']], 'cancelled: kept, not counted')
edit('SO-1', { status: 'CONFIRMED', onHold: true }); await sync()
check([(await bill('SO-1')).cancelled, await state('SO-1')], [true, ['out', 'On hold in the ERP']], 'on hold: the same')
edit('SO-1', { onHold: false }); await sync()
check([(await bill('SO-1')).cancelled, await state('SO-1')], [false, ['written', null]], 'and back')
edit('SO-1', { date: '2026-09-30' }); await sync()
check([(await bill('SO-1')).month, await root(`SELECT order_count FROM sales_import_batches b WHERE source = 'conts_erp' AND period_month = '2026-10-01' AND sub_department_id = $1`, [IR])], ['2026-09-01', [{ order_count: 0 }]], 're-dated: its new month')
edit('SO-1', { date: '2026-10-08', side: 'dream_crafter', brand: 'Dream Crafter' }); await sync()
check([(await bill('SO-1')).sub, await root(`SELECT count(*)::int AS n FROM sales_orders WHERE order_no = 'SO-1'`)], ['DC', [{ n: 1 }]], 'the other company’s now: DC’s, and only DC’s')
edit('SO-1', { side: 'conts', brand: 'The Conts' }); await sync()
check((await bill('SO-1')).sub, 'IR', 'and back')

ERP = ERP.filter(o => o.docNo !== 'SO-3')
check([(await sync()).gone, (await bill('SO-3')).cancelled, await state('SO-3')], [1, true, ['out', 'No longer one of our people’s in the ERP']], 'no longer in the ERP: not counted')
ERP.push(row('SO-3', { date: '2026-11-02' }))
check([(await sync()).changed, (await bill('SO-3')).cancelled], [1, false], 'there again')
for (const n of [4, 5, 6, 7]) ERP.push(row(`SO-${n}`, { date: '2026-11-05', customer: `C${n}` }))
await sync()
check([(await sync(ERP.slice(0, 1))).short, await root('SELECT count(*)::int AS n FROM conts_orders WHERE gone'), (await one('SELECT conts_orders_overview($1)', [IR])).sync.error],
  ['The Conts ERP answered only 1 of 7 orders. Nothing was taken out.', [{ n: 0 }], 'The Conts ERP answered only 1 of 7 orders. Nothing was taken out.'], 'a short answer takes nothing out, and is said')
check([(await sync(ERP.slice(0, 1))).gone, (await sync()).changed], [6, 6], 'the same answer again is believed; and back when they are')
const listed = async () => (await one('SELECT conts_orders_overview($1)', [IR])).people.map(p => p.name)
await sync(ERP, PEOPLE.filter(p => p.id !== 'e-out')); check([(await listed()).includes('Outsider'), (await listed()).includes('Ada')], [false, true], 'somebody the ERP no longer lists is nobody to match')
await sync(); check((await listed()).includes('Outsider'), true, 'and listed again, they are')
await as(null, 'anon'); await one('SELECT conts_orders_start($1)', [KEY]); await as(EDITOR)
await as(null, 'anon')
check(await one('SELECT conts_orders_start($1)', [KEY]), null, 'a run cut short is waited for…')
const cut = (await root('SELECT run_id FROM conts_order_sync'))[0].run_id
await refused(() => one('SELECT conts_orders_stop($1, $2, $3)', [cut, 'x', 'another key']), '42501', 'nobody else stops it')
await one('SELECT conts_orders_stop($1, $2, $3)', [cut, 'The Conts ERP did not answer.', KEY])
await signIn(EDITOR)
const said = (await one('SELECT conts_orders_overview($1)', [IR])).sync
check([said.running, said.error, Boolean(said.finishedAt), Boolean(said.failedAt)], [false, 'The Conts ERP did not answer.', true, true], '…unless it said it could not go on: why is kept, with the last that went through')
await sync(); check((await one('SELECT conts_orders_overview($1)', [IR])).sync.error, null, 'the next one through clears it')
await as(null, 'anon')
check(typeof (await one('SELECT conts_orders_start($1)', [KEY])).run, 'string', 'and one that dies without a word…')
await root(`UPDATE conts_order_sync SET started_at = now() - interval '5 minutes' WHERE id`)
check(await sync(), { changed: 0, orders: 8, gone: 0, held: 0 }, '…holds the next for a few minutes')

// ── What was paid stays as it was paid ───────────────────────────────────────
await root(`INSERT INTO comm_runs (sub_department_id, period_month, status) VALUES ($1, '2026-10-01', 'applied')`, [IR])
edit('SO-1', { total: '90000.00', balance: '50000.00', variations: [] })
check([(await sync()).held, (await bill('SO-1')).total, await state('SO-1')], [1, 120000, ['held', 'Changed in the ERP after its commission was given in October 2026']], 'a paid month’s bill is not touched')
ERP.push(row('SO-10', { date: '2026-10-20' })); await sync()
check([(await bill('SO-10')).month, await state('SO-10')], ['2026-11-01', ['written', 'Opened after October 2026 was paid, so it counts in November 2026']], 'an order that comes in late counts in the next open month')
edit('SO-10', { total: '101000.00' }); await sync()
check((await bill('SO-10')).month, '2026-11-01', 'and stays there')
await root(`UPDATE comm_runs SET status = 'computed' WHERE sub_department_id = $1`, [IR])
check([(await sync()).held, (await bill('SO-1')).total, await state('SO-1')], [0, 90000, ['written', null]], 'the month reopened: the next sync brings it in')
await root(`INSERT INTO comm_order_releases (order_no, sub_department_id, order_period_month) VALUES ('SO-1', $1, '2026-10-01')`, [IR])
edit('SO-1', { status: 'CANCELLED' }); await sync()
check([(await bill('SO-1')).cancelled, await state('SO-1')], [false, ['held', 'Changed in the ERP after its commission was given in October 2026: cancelled in the ERP']], 'one salesperson’s close is a payment too')
check((await claimRows(IR))['SO-1'], [null, 0, 0], 'but nothing is claimed on it: the ERP cancelled it')
edit('SO-1', { status: 'CONFIRMED', paid: '60000.00', balance: '30000.00' }); await sync()
check([(await bill('SO-1')).balance, await state('SO-1')], [30000, ['written', null]], 'money that comes in after the close is followed on the bill')
const whole = ERP
ERP = ERP.filter(o => o.docNo !== 'SO-1'); await sync()
check([(await bill('SO-1')).cancelled, (await state('SO-1'))[0]], [false, 'held'], 'gone from the ERP after its commission was given: held')
await root(`DELETE FROM comm_order_releases WHERE order_no = 'SO-1'`); await sync()
check([(await bill('SO-1')).cancelled, await state('SO-1')], [true, ['out', 'No longer one of our people’s in the ERP']], 'reopened: it no longer counts, though the ERP says nothing of it any more')
ERP = whole
edit('SO-1', { paid: '40000.00', balance: '50000.00' }); await sync()
const months = []; for (let d = new Date(Date.UTC(2026, 8, 1)); d.getTime() <= Date.now() + 9 * 3600e3; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 10))
for (const m of months) await root(`INSERT INTO comm_runs (sub_department_id, period_month, status) VALUES ($1, $2, 'locked')`, [DC, m])
ERP.push(row('SO-11', { date: '2026-09-15', side: 'dream_crafter', salespersonId: 'e-shared' })); await sync()
check([await bill('SO-11'), (await state('SO-11'))[0]], [null, 'held'], 'every month paid: it waits, and is said')
await root(`DELETE FROM comm_runs WHERE sub_department_id = $1 AND period_month >= '2026-10-01'`, [DC]); await sync()
check((await bill('SO-11')).month, '2026-10-01', 'and lands once one opens')
await root(`DELETE FROM comm_runs WHERE sub_department_id = $1`, [DC])

await root(`INSERT INTO comm_cutovers VALUES ($1, '2026-12-01', now() - interval '1 minute')`, [IR])
const today = await one(`SELECT (now() - interval '20 days')::date::text`)
await root(`UPDATE comm_cutovers SET first_paid_month = date_trunc('month', now() + interval '1 month') WHERE sub_department_id = $1`, [IR])
ERP.push(row('SO-12', { date: today })); await sync()
check([(await bill('SO-12')).month, /was settled by hand: its commission is not paid here$/.test((await state('SO-12'))[1])], [`${today.slice(0, 7)}-01`, true], 'an order that comes in after its month was settled by hand stays there, and is said')
edit('SO-12', { customer: 'AGAIN' }); await sync()
check(/was settled by hand/.test((await state('SO-12'))[1]), true, 'and still is, after a change')
await root('DELETE FROM comm_cutovers WHERE sub_department_id = $1', [IR]); ERP = ERP.filter(o => o.docNo !== 'SO-12'); await sync()

// ── HR's own answers on a bill ───────────────────────────────────────────────
const billId = async docNo => (await root(`SELECT id FROM sales_orders WHERE order_no = $1 AND source = 'conts_erp'`, [docNo]))[0].id
await root('INSERT INTO sales_order_exclusions VALUES ($1, $2)', [await billId('SO-4'), 'a test'])
edit('SO-4', { total: '1.00', balance: '1.00' }); await sync()
check((await bill('SO-4')).cancelled, true, 'taken out by hand: a sync keeps it out')
edit('SO-4', { status: 'CANCELLED' }); await sync()
await root('DELETE FROM sales_order_exclusions WHERE order_id = $1', [await billId('SO-4')])
check((await bill('SO-4')).cancelled, true, 'counted again by hand, but the ERP cancelled it meanwhile: still out')
edit('SO-4', { status: 'CONFIRMED' }); await sync()
await root('INSERT INTO sales_order_exclusions VALUES ($1, null)', [await billId('SO-4')])
await root('DELETE FROM sales_order_exclusions WHERE order_id = $1', [await billId('SO-4')])
check((await bill('SO-4')).cancelled, false, 'counted again')
const move = async (docNo, to, was) => root('INSERT INTO sales_order_reassignments (order_id, staff_id, from_staff_id) VALUES ($1, $2, $3)', [await billId(docNo), to, was])
const unmove = async docNo => root('DELETE FROM sales_order_reassignments WHERE order_id = $1', [await billId(docNo)])
const share = async (docNo, staff, pct) => root('INSERT INTO sales_order_shares (order_id, staff_id, share_pct) VALUES ($1, $2, $3)', [await billId(docNo), staff, pct])
await move('SO-5', ZOE, ADA)
edit('SO-5', { customer: 'NEW NAME' }); await sync()
check((await bill('SO-5')).staff_id, ZOE, 'moved to somebody else by hand: a sync keeps it theirs')
await share('SO-5', ADA, 0.2); await share('SO-5', CYRUS, 0.1)
for (const [table, value] of [['sales_order_exclusions (order_id, note)', 'a duplicate'], ['sales_order_half_comm (order_id, note)', 'half'], ['sales_order_no_comm (order_id, note)', 'none'], ['sales_order_comm_ratios (order_id, ratio)', 0.4]])
  await root(`INSERT INTO ${table} VALUES ($1, $2)`, [await billId('SO-5'), value])
edit('SO-5', { side: 'dream_crafter' }); await sync()
const said5 = async () => (await root(`SELECT (SELECT note FROM sales_order_exclusions WHERE order_id = o.id) AS out, (SELECT note FROM sales_order_half_comm WHERE order_id = o.id) AS half, (SELECT note FROM sales_order_no_comm WHERE order_id = o.id) AS none,
  (SELECT ratio::float FROM sales_order_comm_ratios WHERE order_id = o.id) AS ratio, (SELECT from_staff_id FROM sales_order_reassignments WHERE order_id = o.id) AS moved_from,
  (SELECT jsonb_object_agg(staff_id, share_pct::float) FROM sales_order_shares WHERE order_id = o.id) AS shares FROM sales_orders o WHERE o.id = $1`, [await billId('SO-5')]))[0]
check([await bill('SO-5').then(b => [b.sub, b.staff_id, b.cancelled]), await said5()],
  [['DC', ZOE, true], { out: 'a duplicate', half: 'half', none: 'none', ratio: 0.4, moved_from: ADA, shares: { [ADA]: 0.2, [CYRUS]: 0.1 } }], 'the other company’s now: what people said of it goes with it, whose it is and who shares it too')
await root('DELETE FROM sales_order_exclusions WHERE order_id = $1', [await billId('SO-5')])
await root('DELETE FROM sales_order_shares WHERE order_id = $1 AND staff_id = $2', [await billId('SO-5'), ADA]); await unmove('SO-5')
check((await bill('SO-5')).staff_id, ADA, 'the move taken back: the ERP’s salesperson')
await share('SO-5', ZOE, 0.3); edit('SO-5', { side: 'conts', salespersonId: 'e-zoe' }); await sync()
check([(await bill('SO-5')).staff_id, (await bill('SO-5')).sub, (await said5()).shares, await state('SO-5')], [ZOE, 'IR', { [CYRUS]: 0.1 }, ['written', null]], 'back, and to somebody who held a part of it: all of it is theirs')
await move('SO-5', BEN, ZOE); edit('SO-5', { salespersonId: 'e-ada' }); await sync()
check((await bill('SO-5')).staff_id, BEN, 'the ERP names somebody else meanwhile: still where HR put it')
await unmove('SO-5')
check((await bill('SO-5')).staff_id, ADA, '…and the move taken back gives it to who the ERP names now, not to who had it then')
for (const t of ['sales_order_shares', 'sales_order_half_comm', 'sales_order_no_comm', 'sales_order_comm_ratios']) await root(`DELETE FROM ${t} WHERE order_id = $1`, [await billId('SO-5')])

// ── 10%, in two parts ────────────────────────────────────────────────────────
ERP = ERP.map(o => (['SO-6', 'SO-7', 'SO-10'].includes(o.docNo) ? { ...o, total: '100000.00', balance: '100000.00' } : o)); await sync()
check([(await claimRows(IR))['SO-6'], (await claimRows(IR))['SO-1'], (await claimRows(IR))['SO-2']], [[null, 0, 0], ['first', 4500, 0], undefined], 'nothing before the first payment; 10% of half of RM 90,000 after it; DC’s is not IR’s')
edit('SO-6', o => pay(o, ['2026-11-06', 30000])); edit('SO-7', o => pay(o, ['2026-11-06', 100000])); await sync()
check([(await claimRows(IR))['SO-6'], (await claimRows(IR))['SO-7']], [['first', 5000, 0], ['full', 10000, 0]], 'paid in full at once: both parts at once')
const save = (docs, total, over = {}) => one('SELECT conts_claim_save($1, $2, $3, $4, $5, $6)', [over.sub ?? IR, docs, total, '2026-12-01', over.invoice ?? 'INV-1', null])
await refused(() => save(['SO-6', 'SO-7'], 14000), 'PT409', 'not the figures of now')
await refused(() => save(['SO-6', 'SO-5'], 5000), 'PT409', 'an order with nothing to claim')
await refused(() => save([], 0), '22023', 'no orders')
await refused(() => save(['SO-6'], 5000, { sub: FAIR }), '22023', 'Fair has no such claims')
await signIn(VIEWER); await refused(() => save(['SO-6'], 5000), '42501', 'a reader records nothing'); await signIn(EDITOR)
const claim = await save(['SO-6', 'SO-7'], 15000)
check([(await claimRows(IR))['SO-6'], (await claimRows(IR))['SO-7']], [[null, 0, 5000], [null, 0, 10000]], 'claimed')
await refused(() => save(['SO-6'], 5000), 'PT409', 'never twice')
// The first batch was billed before the variation, so it stays what it was.
edit('SO-6', o => pay({ ...o, total: '120000.00', terms: [['1ST PAYMENT', 30000], ['2ND PAYMENT', 60000], ['LAST PAYMENT', 30000]], variations: [{ no: 'VO-2', on: '2026-11-09', amount: '20000.00' }] }, ['2026-11-06', 30000], ['2026-11-20', 40000])); await sync()
check((await claimRows(IR))['SO-6'], [null, 0, 5000], 'between the two payments nothing more is due, variation or not')
edit('SO-6', o => pay(o, ['2026-11-06', 30000], ['2026-11-20', 40000], ['2026-12-02', 50000])); await sync()
check((await claimRows(IR))['SO-6'], ['balance', 7000, 5000], 'the last payment in: the whole of 10% of RM 120,000, less what was claimed')
check(await root(`SELECT first_paid_on::text, fully_paid_on::text FROM conts_orders WHERE doc_no = 'SO-6'`), [{ first_paid_on: '2026-11-06', fully_paid_on: '2026-12-02' }], 'the days of both')
const second = await save(['SO-6'], 7000, { invoice: ' INV-2 ' })
edit('SO-6', { onHold: true }); await sync()
check([(await claimRows(IR))['SO-6'], (await bill('SO-6')).cancelled], [[null, 0, 12000], true], 'on hold: it does not count, and nothing is asked for or given back')
edit('SO-6', { onHold: false, status: 'CANCELLED' }); await sync()
check((await claimRows(IR))['SO-6'], ['back', -12000, 12000], 'cancelled after it was claimed: to give back')
await one('SELECT conts_claim_cancel($1)', [second])
check((await claimRows(IR))['SO-6'], ['back', -5000, 5000], 'a claim taken back is not counted')
await refused(() => one('SELECT conts_claim_cancel($1)', [second]), '22023', 'once')
edit('SO-6', { status: 'CONFIRMED' }); await sync()
check((await claimRows(IR))['SO-6'], ['balance', 7000, 5000], 'counting again, due again')
await root('INSERT INTO sales_order_exclusions VALUES ($1, null)', [await billId('SO-7')])
check((await claimRows(IR))['SO-7'], ['back', -10000, 10000], 'taken out by hand: given back too')
const once = await save(['SO-1'], 4500), given = (edit('SO-1', { status: 'CANCELLED' }), await sync(), await save(['SO-1'], -4500))
edit('SO-1', { status: 'CONFIRMED' }); await sync(); await one('SELECT conts_claim_cancel($1)', [once])
check((await claimRows(IR))['SO-1'], ['balance', 9000, -4500], 'the first claim taken back while what was given back stands: both are due again')
await one('SELECT conts_claim_cancel($1)', [given])
check((await claimRows(IR))['SO-1'], ['first', 4500, 0], 'and as at first without either')
await root('DELETE FROM sales_order_exclusions WHERE order_id = $1', [await billId('SO-7')])
edit('SO-10', { paid: '30000', balance: '70000' }); edit('SO-3', { paid: '100000', balance: '0' }); await sync()
check(await root(`SELECT doc_no, first_paid_on, fully_paid_on FROM conts_orders WHERE doc_no IN ('SO-10', 'SO-3') ORDER BY 1`), [{ doc_no: 'SO-10', first_paid_on: null, fully_paid_on: null }, { doc_no: 'SO-3', first_paid_on: null, fully_paid_on: null }], 'paid before the ERP kept payments: no day is made up')
check([(await claimRows(IR))['SO-10'], (await claimRows(IR))['SO-3']], [['first', 5000, 0], ['full', 10000, 0]], 'and still to claim')

// ── The first payment is the ERP's first batch, and commission waits for it too ──
const standing = async docNo => {
  const o = (await one('SELECT conts_orders_overview($1)', [IR])).orders.find(x => x.docNo === docNo)
  const [b] = await root(`SELECT deposit_needed::float AS needed, deposit_reached AS reached FROM sales_orders WHERE order_no = $1 AND source = 'conts_erp'`, [docNo])
  return { part: o.part, open: o.open, batches: o.batches && [o.batches.received, o.batches.count, o.batches.first], paidOn: [o.firstPaidOn, o.fullyPaidOn], bill: [b.needed, b.reached] }
}
const batch1 = (paid, waiting = 0, amount = 30000, label = '1ST PAYMENT') => ({ label, amount, paid, waiting })
ERP.push(row('SO-40', { date: '2026-11-07' })); await sync()
check(await standing('SO-40'), { part: null, open: 0, batches: [0, 3, batch1(0)], paidOn: [null, null], bill: [30000, false] }, 'nothing paid: nothing to claim, and its bill pays nothing')
edit('SO-40', o => pay(o, ['2026-11-08', 12000])); await sync()
check(await standing('SO-40'), { part: null, open: 0, batches: [0, 3, batch1(12000)], paidOn: [null, null], bill: [30000, false] }, 'money in, but not the whole of the first batch: still nothing')
edit('SO-40', o => ({ ...pay(o, ['2026-11-08', 12000], ['2026-11-15', 18000]), unconfirmed: 18000 })); await sync()
check(await standing('SO-40'), { part: null, open: 0, batches: [0, 3, batch1(12000, 18000)], paidOn: [null, null], bill: [30000, false] }, 'all of it recorded, and finance has not confirmed the second: the ERP does not say it is received')
edit('SO-40', { unconfirmed: 0 }); await sync()
check(await standing('SO-40'), { part: 'first', open: 5000, batches: [1, 3, batch1(30000)], paidOn: ['2026-11-15', null], bill: [30000, true] }, 'confirmed: the first half may be claimed and its commission is paid; the day is the one the batch was full')
edit('SO-40', o => pay(o, ['2026-11-08', 29999.5])); await sync()
check([(await standing('SO-40')).part, (await standing('SO-40')).bill, (await standing('SO-40')).paidOn], ['first', [30000, true], ['2026-11-08', null]], 'fifty sen short is received: the ERP’s own allowance')
edit('SO-40', o => pay({ ...o, terms: [['BOOKING', 0], ['1ST PAYMENT', 50000], ['2ND PAYMENT', 50000]] }, ['2026-11-08', 30000])); await sync()
check(await standing('SO-40'), { part: null, open: 0, batches: [0, 2, batch1(30000, 0, 50000)], paidOn: [null, null], bill: [50000, false] }, 'its terms changed to 50 · 50: the first batch is the first that asks for money, and RM 30,000 does not fill it')
edit('SO-40', { terms: [] }); await sync()
check(await standing('SO-40'), { part: null, open: 0, batches: null, paidOn: [null, null], bill: [null, false] }, 'no terms in the ERP: no first batch to go by, however much is in')
edit('SO-40', o => pay(o, ['2026-11-08', 30000], ['2026-12-01', 70000])); await sync()
check(await standing('SO-40'), { part: 'full', open: 10000, batches: null, paidOn: ['2026-12-01', '2026-12-01'], bill: [null, true] }, '…until it is paid in full')
edit('SO-40', { terms: undefined, unconfirmed: 20000 }); await sync()
check([(await standing('SO-40')).part, (await standing('SO-40')).batches.slice(0, 2)], ['first', [2, 3]], 'the last batch recorded and not confirmed: only the first half')
edit('SO-40', { unconfirmed: 0 }); await sync()
check([(await standing('SO-40')).part, (await standing('SO-40')).paidOn], ['full', ['2026-11-08', '2026-12-01']], 'confirmed: all of it, each part on its own day')
edit('SO-40', o => ({ ...pay(o, ['2026-11-08', 30000]), terms: [['ONLY PAYMENT', 30000]] })); await sync()
check([(await standing('SO-40')).part, (await standing('SO-40')).bill], ['first', [30000, true]], 'terms that ask for less than the total: received, but RM 70,000 is still owed, so not the rest')
edit('SO-40', { plan: [{ seq: 1, label: '1ST PAYMENT', bp: 3000 }] }); await sync()
check([(await standing('SO-40')).batches, (await standing('SO-40')).bill], [null, [null, false]], 'terms without their amounts say nothing')
edit('SO-40', { plan: [], terms: undefined, total: '0.00', paid: '0.00', balance: '0.00', payments: [] }); await sync()
check([(await standing('SO-40')).part, (await standing('SO-40')).bill], [null, [null, true]], 'an order of nothing waits for nothing')
// Paid out, and the ERP takes the payment back: the bill keeps the answer it was paid on.
edit('SO-40', o => pay({ ...o, total: '100000.00' }, ['2026-11-08', 30000])); await sync()
await root(`INSERT INTO comm_order_releases (order_no, sub_department_id, order_period_month) VALUES ('SO-40', $1, '2026-11-01')`, [IR])
edit('SO-40', o => pay(o, ['2026-11-08', 10000])); await sync()
check([(await standing('SO-40')).part, (await standing('SO-40')).bill, (await bill('SO-40')).balance], [null, [30000, true], 90000], 'its commission is given: that stands, and nothing is to claim')
// What the migration does for the orders that are here before it.
await root(`UPDATE conts_orders SET first_due = null, first_in = false, paid_up = false, first_paid_on = null WHERE doc_no IN ('SO-6', 'SO-7', 'SO-40')`)
await root(`UPDATE sales_orders SET deposit_needed = null, deposit_reached = null WHERE source = 'conts_erp'`)
await root(firstBatch.slice(firstBatch.lastIndexOf('update public.conts_orders o'), firstBatch.lastIndexOf('update public.sales_orders b')))
await root(firstBatch.slice(firstBatch.lastIndexOf('update public.sales_orders b'), firstBatch.lastIndexOf('notify ')))
check([await root(`SELECT doc_no, first_due::float, first_in, paid_up, first_paid_on::text FROM conts_orders WHERE doc_no IN ('SO-6', 'SO-7', 'SO-40') ORDER BY 1`), await root(`SELECT order_no, deposit_reached AS reached FROM sales_orders WHERE order_no IN ('SO-7', 'SO-40', 'SO-5') ORDER BY 1`)],
  [[{ doc_no: 'SO-40', first_due: 30000, first_in: false, paid_up: false, first_paid_on: null }, { doc_no: 'SO-6', first_due: 30000, first_in: true, paid_up: true, first_paid_on: '2026-11-06' }, { doc_no: 'SO-7', first_due: 30000, first_in: true, paid_up: true, first_paid_on: '2026-11-06' }],
    [{ order_no: 'SO-40', reached: null }, { order_no: 'SO-5', reached: false }, { order_no: 'SO-7', reached: true }]], 'the orders already here are read the same way, and one already paid out is left as it is')
await root(`DELETE FROM comm_order_releases WHERE order_no = 'SO-40'`); ERP = ERP.filter(o => o.docNo !== 'SO-40'); await sync(); await root(`DELETE FROM sales_orders WHERE order_no = 'SO-40'`); await root(`DELETE FROM conts_orders WHERE doc_no = 'SO-40'`)

// Down after the first claim: less than was claimed, once it is paid off, is given back; and given to the other company, all of it is.
edit('SO-6', { terms: undefined, total: '40000.00', paid: '40000.00', balance: '0.00', variations: [{ no: 'VO-9', on: '2026-12-05', amount: '-60000.00' }], payments: [{ on: '2026-11-06', amount: '30000' }, { on: '2026-12-06', amount: '10000' }] }); await sync()
check((await claimRows(IR))['SO-6'], ['back', -1000, 5000], '10% of RM 40,000 is RM 4,000: RM 1,000 too much was claimed')
const less = await save(['SO-6'], -1000, { invoice: 'CN-1' })
check((await claimRows(IR))['SO-6'], [null, 0, 4000], 'given back, and settled')
await one('SELECT conts_claim_cancel($1)', [less])
edit('SO-6', { side: 'dream_crafter' }); await sync()
check([(await claimRows(IR))['SO-6'], (await claimRows(DC))['SO-6'], (await one('SELECT conts_orders_overview($1)', [IR])).orders.find(o => o.docNo === 'SO-6').orderId], [['back', -5000, 5000], ['full', 4000, 0], null], 'the other company’s now: given back to one, claimed from the other')
edit('SO-6', o => ({ ...pay({ ...o, side: 'conts', total: '120000.00', variations: [] }, ['2026-11-06', 30000], ['2026-11-20', 40000], ['2026-12-02', 50000]) })); await sync()

// ── Who somebody is ──────────────────────────────────────────────────────────
const decide = (erpId, staff, notOurs = false) => one('SELECT conts_salesperson_decide($1, $2, $3)', [erpId, staff, notOurs])
await signIn(VIEWER); await refused(() => decide('e-ben', BEN), '42501', 'a reader matches nobody'); await signIn(EDITOR)
await db.exec(`SELECT set_config('test.box_closed', 'on', false)`)
for (const [run, what] of [[() => decide('e-ben', BEN), 'match'], [() => save(['SO-7'], 0), 'claim'], [() => one('SELECT conts_claim_cancel($1)', [claim]), 'take back']]) await refused(run, /Not open to you/, `a box unticked on the page: no ${what}`)
await db.exec(`SELECT set_config('test.box_closed', 'off', false)`)
await refused(() => decide('e-ben', FAY), '22023', 'somebody of Finance is not on the Revenue team')
await refused(() => decide('e-ben', BEN, true), '22023', 'both answers at once')
await refused(() => decide('e-nobody', BEN), '22023', 'not in the ERP’s list')
ERP.push(row('SO-20', { salespersonId: 'e-ben', date: '2026-11-11' })); await sync()
check(await state('SO-20'), null, 'before the answer, none of their orders are here')
await decide('e-ben', BEN); await sync()
check((await bill('SO-20')).staff_id, BEN, 'matched by hand: their orders come with the next update')
await decide('e-ben', null, true)
check([await state('SO-20'), await bill('SO-20')], [null, null], 'not ours: their orders leave the portal altogether')
await sync()
check(await state('SO-20'), null, 'and stay away')
await decide('e-ada', null, true)
check([await state('SO-4'), (await claimRows(IR))['SO-6'], await bill('SO-6'), Object.keys(await claimRows(IR)).sort()], [null, ['back', -5000, 5000], null, ['SO-1', 'SO-6', 'SO-7']], 'somebody whose orders were ever claimed: those stay, to give back; the rest leave')
await sync()
check((await root(`SELECT staff_id FROM conts_salespeople WHERE erp_id = 'e-ada'`)), [{ staff_id: null }], 'an answer given by hand is not undone by the email')
await decide('e-ada', ADA); await sync()
check([(await bill('SO-6')).sub, (await claimRows(IR))['SO-6']], ['IR', ['balance', 7000, 5000]], 'ours again: everything back')

// Only while they are on the team: a leaver's orders of their own days stay, one dated after does not come; and so for a move.
ERP.push(row('SO-21', { salespersonId: 'e-zoe', date: '2026-11-15' }), row('SO-22', { salespersonId: 'e-zoe', date: '2026-12-10' })); await sync()
check([Boolean(await bill('SO-21')), Boolean(await bill('SO-22'))], [true, true], 'both ours')
await root(`UPDATE hr_staff_costs SET status = 'inactive', resignation_date = '2026-11-30' WHERE id = $1`, [ZOE]); await sync()
check([Boolean(await bill('SO-21')), await state('SO-22')], [true, null], 'they left on 30 November: the order of 10 December is not ours')
await root(`UPDATE hr_staff_costs SET status = 'active', resignation_date = null, department_id = $2 WHERE id = $1`, [ZOE, FIN]); await sync()
check([await state('SO-21'), await state('SO-22')], [null, null], 'in another department, never on the team by its record: none')
await root(`INSERT INTO comm_hierarchy VALUES ($1, '2026-09-01', '2026-11-30')`, [ZOE]); await sync()
check([Boolean(await bill('SO-21')), await state('SO-22')], [true, null], 'moved to Finance on 30 November: ours until then')
await root(`UPDATE hr_staff_costs SET department_id = $2 WHERE id = $1`, [ZOE, REV]); ERP = ERP.filter(o => !['SO-21', 'SO-22'].includes(o.docNo)); await sync()

// ── The terms ────────────────────────────────────────────────────────────────
const terms = (pct, part, from, sub = IR) => one('SELECT conts_feed_save($1, $2, $3, $4)', [sub, pct, part, from])
await refused(() => terms(0.12, 0.5, '2026-09-01'), '42501', 'Revenue · Edit changes no terms')
await signIn(MANAGER)
await refused(() => terms(1.2, 0.5, '2026-09-01'), '22023', 'a share above 100%')
await terms(0.12, 0.25, '2026-12-01')
check([await state('SO-4'), await state('SO-10'), (await claimRows(IR))['SO-6'], (await claimRows(IR))['SO-7'], (await bill('SO-7')).cancelled], [null, null, ['balance', 7000, 5000], [null, 0, 10000], false],
  'a later first day: earlier orders leave, never one something is claimed on, which keeps the share it was first claimed at')
await terms(0.12, 0.25, '2026-11-01'); await signIn(EDITOR); await sync(); await signIn(MANAGER)
check([(await claimRows(IR))['SO-3'], (await claimRows(IR))['SO-5']], [['full', 12000, 0], [null, 0, 0]], 'one not claimed yet is billed at the new share')
await terms(0.10, 0.5, '2026-09-01'); await signIn(EDITOR); await sync()
check([(await bill('SO-1')).total, (await claimRows(IR))['SO-7']], [90000, [null, 0, 10000]], 'as before')

// ── What the page reads ──────────────────────────────────────────────────────
const page = await one('SELECT conts_orders_overview($1)', [IR])
check([page.feed.side, page.feed.company, page.feed.billPct, page.feed.updatedByName, page.sync.unnamed, page.people.map(p => p.name)], ['conts', 'The Cont Sdn Bhd', 0.1, 'Principal', 4, ['Outsider', 'Ada', 'Ben Ooi', 'Cyrus', 'Zoe']], 'the feed, the last sync, who sells there')
check([page.claims.filter(c => !c.cancelledAt).map(c => [c.invoiceNo, c.total, c.byName, c.lines.length]), page.claims.filter(c => c.cancelledAt).map(c => c.total).sort((a, b) => a - b)], [[['INV-1', 15000, 'HR', 2]], [-4500, -1000, 4500, 7000]], 'the claims, and apart from them those taken back')
check([page.orders.every(o => o.counts), page.orders.find(o => o.docNo === 'SO-6').orderId === await billId('SO-6'), page.orders.some(o => o.docNo === 'SO-2')], [true, true, false], 'IR’s orders alone, each with its bill')
await signIn(VIEWER); check((await one('SELECT conts_orders_overview($1)', [DC])).orders.map(o => o.docNo).sort(), ['SO-11', 'SO-2'], 'a reader reads DC’s')
await signIn(EDITOR); check(await one('SELECT conts_orders_overview($1)', [FAIR]), null, 'Fair has none')
await signIn(NOBODY); check(await one('SELECT conts_orders_overview($1)', [IR]), null, 'nobody else reads any')
await signIn(EDITOR)

// ── The month is the ERP's, and Fair is Fair's ───────────────────────────────
await refused(() => root(`UPDATE sales_import_batches SET status = 'superseded' WHERE source = 'conts_erp' AND period_month = '2026-11-01'`), '23514', 'a file cannot take a month’s place')
await refused(() => root(`INSERT INTO sales_import_batches (sub_department_id, period_month, file_name, source, status) VALUES ($1, '2026-12-01', 'x', 'conts_erp', 'committed')`, [FAIR]), '23514', 'nor does this ERP feed Fair')
await root(`INSERT INTO sales_import_batches (sub_department_id, period_month, file_name, source, status) VALUES ($1, '2026-08-01', 'by hand.xlsx', 'file', 'committed')`, [IR])
await signIn(MANAGER); await terms(0.10, 0.5, '2026-08-01'); await signIn(EDITOR)
ERP.push(row('SO-30', { date: '2026-08-03' }))
check([(await sync()).held, await bill('SO-30'), await state('SO-30')], [2, null, ['held', 'August 2026 was imported from a file']], 'nor does it write into a month somebody imported: both of its orders wait')
await db.exec('RESET ROLE')
check(await fair(), fairBefore, 'Fair’s bills and months are exactly as they were')

console.log(`conts orders: ${checks} checks passed`)
await db.close()
