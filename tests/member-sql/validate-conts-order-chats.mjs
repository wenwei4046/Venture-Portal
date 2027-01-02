// Local PostgreSQL regression for 20261226060000 (a sales order of The Conts ERP names the chat that brought it) and
// 20261226070000 (one made from a quotation links itself), and 20270103190000 (one keyed in there names the chats with its phone). The Conts migrations and these run VERBATIM, these twice, over production's own copies of the CRM functions it changes
// (conts-order-chats-production.sql, md5-checked) and stand-ins for who is who.
// Under test: an order linked makes its customer Won at the ERP's figure, which follows the ERP; taken off, the customer is what
// they were; who may link what; Won asks for the quotation alone; whose orders Insight and the CRM show whom. No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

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

const IR = id(20), DC = id(21), FAIR = id(22), REV = id(10)
// The Principal (the CRM's boss), IR's team leader and their two, another team's, DC's, and one of IR's with no CRM.
const [BOSS, TLA, HEC, WEI, OUT, YAU, NOC] = [41, 42, 43, 44, 45, 46, 47].map(id)
const login = s => s.replace(/0000(\d\d)$/, '0001$1')
await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  CREATE TABLE users (id uuid PRIMARY KEY, name text, email text, role text);
  CREATE TABLE departments (id uuid PRIMARY KEY, name text, payroll_source text NOT NULL DEFAULT 'imported');
  CREATE TABLE companies (id uuid PRIMARY KEY, name text);
  CREATE TABLE hr_staff_costs (id uuid PRIMARY KEY, employee_name text, email text, user_id uuid, department_id uuid, status text NOT NULL DEFAULT 'active', resignation_date date, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE comm_hierarchy (staff_id uuid, effective_from date, effective_to date);
  CREATE TABLE comm_cutovers (sub_department_id uuid PRIMARY KEY, first_paid_month date, set_at timestamptz);
  CREATE TABLE comm_sub_departments (id uuid PRIMARY KEY, name text, department_id uuid);
  CREATE TABLE comm_schemes (id uuid PRIMARY KEY, sub_department_id uuid, is_active boolean NOT NULL DEFAULT true, effective_from date, effective_to date);
  CREATE TABLE comm_brands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid NOT NULL, code text NOT NULL, name text NOT NULL, own_scheme boolean NOT NULL DEFAULT false, note text, UNIQUE (scheme_id, code));
  CREATE TABLE comm_item_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scheme_id uuid NOT NULL, item_group text NOT NULL, commissionable boolean NOT NULL, note text, UNIQUE (scheme_id, item_group));
  CREATE TABLE conts_sku_sync (id boolean PRIMARY KEY DEFAULT true, key_hash text);
  CREATE TABLE comm_order_releases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_no text, sub_department_id uuid);
  CREATE TYPE sales_import_status AS ENUM ('draft', 'committed', 'superseded');
  CREATE TABLE sales_import_batches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), period_month date NOT NULL, file_name text NOT NULL, status sales_import_status NOT NULL DEFAULT 'draft', notes text,
    source text NOT NULL DEFAULT 'file', sub_department_id uuid NOT NULL, CONSTRAINT sales_import_batches_source_check CHECK (source IN ('file', 'erp_sync')));
  CREATE TABLE sales_orders (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES sales_import_batches ON DELETE CASCADE, period_month date NOT NULL, order_no text NOT NULL,
    order_date date NOT NULL, event_date date NOT NULL, customer_name text, agent_name text NOT NULL, agent_key text NOT NULL, staff_id uuid, location text, brand_code text, order_total numeric NOT NULL DEFAULT 0, balance numeric,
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
  -- The months' locks and the batch's counts: validate-conts-orders.mjs holds production's; here no month is paid.
  CREATE FUNCTION lock_commission_order_periods(uuid, date[]) RETURNS void LANGUAGE sql AS 'SELECT';
  CREATE FUNCTION commission_order_period_locked(uuid, date) RETURNS boolean LANGUAGE sql AS 'SELECT false';
  CREATE FUNCTION erp_feed_month_closed(uuid, date) RETURNS boolean LANGUAGE sql AS 'SELECT false';
  CREATE FUNCTION erp_sync_refresh_batch(uuid) RETURNS void LANGUAGE sql AS 'SELECT';
  -- HR's Not counted, as production's trigger leaves the bill.
  CREATE FUNCTION sales_order_exclusions_apply() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    UPDATE sales_orders SET cancelled = TG_OP = 'INSERT', excluded_reason = CASE TG_OP WHEN 'INSERT' THEN 'manual' END WHERE id = coalesce(NEW.order_id, OLD.order_id); RETURN NULL; END $$;
  CREATE TRIGGER sales_order_exclusions_apply AFTER INSERT OR DELETE ON sales_order_exclusions FOR EACH ROW EXECUTE FUNCTION sales_order_exclusions_apply();
  CREATE FUNCTION has_any_action(text[]) RETURNS boolean LANGUAGE sql AS 'SELECT true';
  CREATE FUNCTION has_scope(text[]) RETURNS boolean LANGUAGE sql AS 'SELECT true';
  CREATE FUNCTION may_read(text) RETURNS boolean LANGUAGE sql AS 'SELECT true';
  CREATE FUNCTION tab_write_guard(text[], text[]) RETURNS void LANGUAGE sql AS 'SELECT';
  CREATE TABLE audit_tables (table_name text PRIMARY KEY, mode text, read_keys text[]);
  CREATE FUNCTION audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_keys text[] DEFAULT '{}', p_labels text[] DEFAULT '{}', p_diff boolean DEFAULT false, p_reason text DEFAULT null)
    RETURNS text LANGUAGE sql AS $$ INSERT INTO audit_tables VALUES (p_table, p_mode, p_read) ON CONFLICT (table_name) DO UPDATE SET mode = excluded.mode RETURNING mode $$;

  -- The CRM, as far as an order touches it.
  CREATE TABLE crm_contacts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id text NOT NULL, name text, phone text, status text NOT NULL DEFAULT 'new', lost_reason text, lost_note text, previous_status text, assigned_to uuid, team_id uuid,
    won_amount numeric(15,2) CHECK (won_amount IS NULL OR won_amount > 0), created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE crm_contact_shares (contact_id uuid, staff_id uuid);
  CREATE TABLE crm_events (id bigserial PRIMARY KEY, kind text NOT NULL, contact_id uuid REFERENCES crm_contacts ON DELETE CASCADE, actor uuid, owner uuid, data jsonb NOT NULL DEFAULT '{}', at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT crm_events_kind_check CHECK (kind IN ('won', 'lost', 'moved', 'shared', 'share_declined', 'move_declined', 'assigned', 'first_reply', 'appt_booked', 'appt_changed', 'appt_cancelled', 'visit', 'status', 'reminded', 'up_next')));
  CREATE TABLE crm_showrooms (id text PRIMARY KEY, key_handover boolean NOT NULL DEFAULT false);
  CREATE TABLE crm_appointments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), contact_id uuid REFERENCES crm_contacts ON DELETE CASCADE, showroom text, state text NOT NULL DEFAULT 'booked', outcome text, key_out_path text, key_back_path text,
    marked_by uuid, marked_at timestamptz, won_quote_path text, won_quote_name text, won_slip_path text, won_slip_name text);
  CREATE TABLE file_objects (bucket_id text, name text);
  CREATE TABLE ir_quote_drafts (owner uuid NOT NULL, id text NOT NULL, draft jsonb NOT NULL, PRIMARY KEY (owner, id));
  -- Who is who: their CRM role, the companies it shows, what they may do there, their line.
  CREATE TABLE crew (staff uuid PRIMARY KEY, uid uuid, role text, brands text[], sees text, edits text, line uuid[]);
  CREATE FUNCTION me() RETURNS crew LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT c FROM crew c WHERE c.uid = auth.uid()';
  CREATE FUNCTION crm_me() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT staff FROM crew WHERE uid = auth.uid() AND role IS NOT NULL';
  CREATE FUNCTION crm_my_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT role FROM crew WHERE uid = auth.uid()';
  CREATE FUNCTION crm_brand_line(text) RETURNS uuid LANGUAGE sql STABLE AS 'SELECT null::uuid';
  CREATE FUNCTION crm_my_role_in(uuid) RETURNS text LANGUAGE sql STABLE AS 'SELECT crm_my_role()';
  CREATE FUNCTION crm_my_brands() RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT coalesce((SELECT brands FROM crew WHERE uid = auth.uid()), '{}') $$;
  CREATE FUNCTION crm_can(p_action text, p_scope text DEFAULT 'own') RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$
    SELECT coalesce((SELECT CASE p_action WHEN 'edit' THEN edits ELSE sees END IN ('all', p_scope) FROM crew WHERE uid = auth.uid()), false) $$;
  CREATE FUNCTION crm_sees_all() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT crm_can('view', 'all') $$;
  CREATE FUNCTION crm_my_lines() RETURNS TABLE (brand text, staff uuid) LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT b, unnest(line) FROM crew, unnest(array['conts', 'dc']) b WHERE uid = auth.uid() $$;
  -- The Revenue app: one's own seat, one's team, the Principal's two.
  CREATE FUNCTION member_staff_id() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$ DECLARE v uuid := (SELECT staff FROM crew WHERE uid = auth.uid()); BEGIN
    IF v IS NULL THEN RAISE EXCEPTION 'No active Revenue staff record' USING ERRCODE = '42501'; END IF; RETURN v; END $$;
  CREATE TABLE seats (staff uuid, sub uuid);
  CREATE FUNCTION member_insight_scheme(p uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM seats WHERE staff = member_staff_id() AND sub = p) THEN RAISE EXCEPTION 'This department is not available to your account' USING ERRCODE = '42501'; END IF; RETURN p; END $$;
  CREATE FUNCTION member_team_has(p_scheme uuid, p_leader uuid, p_staff uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT p_staff <> p_leader AND p_staff = ANY (line) FROM crew WHERE staff = p_leader';
  CREATE FUNCTION member_principal_department_scheme(p uuid) RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER AS $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'principal') THEN RAISE EXCEPTION 'An active Principal account is required' USING ERRCODE = '42501'; END IF; RETURN p; END $$;
  CREATE FUNCTION member_principal_context(p_staff uuid, p_sub uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT member_principal_department_scheme(p_sub)';

  INSERT INTO departments VALUES ('${REV}', 'Revenue Department', 'commission');
  INSERT INTO companies VALUES ('${id(90)}', 'The Cont Sdn Bhd'), ('${id(91)}', 'Dream Crafter Sdn Bhd');
  INSERT INTO comm_sub_departments VALUES ('${IR}', 'IR', '${REV}'), ('${DC}', 'DC', '${REV}'), ('${FAIR}', 'Fair', '${REV}');
  INSERT INTO comm_schemes VALUES ('${id(30)}', '${IR}', true, '2026-09-01', null), ('${id(31)}', '${DC}', true, '2026-11-01', null);
  INSERT INTO conts_sku_sync VALUES (true, encode(sha256(convert_to('the key both sides hold', 'UTF8')), 'hex'));
`)
const people = [[BOSS, 'CEO', 'boss', ['conts', 'dc'], 'all', 'all', [BOSS, TLA, HEC, WEI, OUT, YAU, NOC], []], [TLA, 'TLA', 'tl', ['conts', 'dc'], 'own', 'own', [TLA, HEC, WEI, NOC], [IR]], [HEC, 'HECTOR', 'rs', ['conts', 'dc'], 'own', 'own', [HEC], [IR]],
  [WEI, 'WEI SHUN', 'rs', ['conts'], 'own', 'own', [WEI], [IR]], [OUT, 'OUTER', 'rs', ['conts'], 'own', 'own', [OUT], [IR]], [YAU, 'YAU WEI', 'rs', ['dc'], 'own', 'own', [YAU], [DC]], [NOC, 'NO CRM', null, [], null, null, [NOC], [IR]]]
for (const [staff, name, role, brands, sees, edits, line, seats] of people) {
  await q('INSERT INTO users VALUES ($1, $2, $3, $4)', [login(staff), name, `${name.toLowerCase().replace(' ', '')}@x.my`, staff === BOSS ? 'principal' : 'member'])
  await q('INSERT INTO hr_staff_costs (id, employee_name, email, user_id, department_id) VALUES ($1, $2, $3, $4, $5)', [staff, name, `${name.toLowerCase().replace(' ', '')}@x.my`, login(staff), REV])
  await q('INSERT INTO crew VALUES ($1, $2, $3, $4, $5, $6, $7)', [staff, login(staff), role, brands, sees, edits, line])
  for (const s of seats) await q('INSERT INTO seats VALUES ($1, $2)', [staff, s])
}

// Production's own functions, then the migrations in the order it has them.
const snapshot = await text('conts-order-chats-production.sql')
const was = Object.fromEntries([...snapshot.matchAll(/CREATE OR REPLACE FUNCTION public\.(\w+)\([\s\S]*?\$function\$([\s\S]*?)\$function\$/g)].map(m => [m[1], m[2]]))
check(Object.fromEntries(Object.entries(was).map(([n, body]) => [n, md5(body)])), {
  crm_visit_outcome: 'f092cb003094ada2adc6855298c25955', crm_set_won_files: '84dbf4f0bd71f02b39df6586a944ce39', crm_contacts_status_event: '6a6e98f20fab4c4235e564a43dd4b999', crm_can_reply: '7c513a9b910bea738f8d29bf97a2db6f',
  crm_deny: '20bd81941b9a50939b99507889a06c27', crm_brand_of: '2857735ac880df0a9f144628e35a2928', sales_order_parts: '5232a846101d466c329cf34148db4d48', crm_pulse: '72b7bf21e75ed69688e6f094cc4e3ff3' }, 'production’s own functions, 2026-12-26')
await db.exec(snapshot)
await db.exec('CREATE TRIGGER crm_contacts_status_event AFTER UPDATE OF status ON crm_contacts FOR EACH ROW EXECUTE FUNCTION crm_contacts_status_event()')
await db.exec(await migration('20261226010000_conts_sales_orders'))
await db.exec(await migration('20261226030100_conts_first_batch'))

const root = async (sql, params) => { const role = await one('SELECT current_user'); await db.exec('RESET ROLE'); try { return await q(sql, params) } finally { if (role !== 'postgres') await db.exec(`SET ROLE ${role}`) } }
const CONTS = '1438056256053876', DREAM = '1422533724269131'
const customer = async (name, who, over = {}) => (await root('INSERT INTO crm_contacts (account_id, name, status, lost_reason, lost_note, previous_status, assigned_to, won_amount) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
  [over.account ?? CONTS, name, over.status ?? 'follow_up', over.reason ?? null, over.note ?? null, over.before ?? null, who, over.amount ?? null]))[0].id
const of = async c => (await root('SELECT status, won_amount::float AS amount, lost_reason AS reason, lost_note AS note, previous_status AS before FROM crm_contacts WHERE id = $1', [c]))[0]

// Won before today, with an amount somebody typed: one whose log says it, one whose does not.
const typed = await customer('Typed', HEC, { status: 'won', amount: 25800 }), unlogged = await customer('Unlogged', HEC, { status: 'won', amount: 900 })
await q(`INSERT INTO crm_events (kind, contact_id, data) VALUES ('won', $1, '{"amount": 25800}'), ('won', $2, '{"amount": null}')`, [typed, unlogged])

const sql = await migration('20261226060000_a_sales_order_names_its_chat')
await db.exec(sql)
const bodies = () => q(`SELECT proname, md5(prosrc) AS m FROM pg_proc WHERE pronamespace = 'public'::regnamespace ORDER BY 1, 2`)
const once = await bodies()
await db.exec(sql)
check(await bodies(), once, 'run again, it changes nothing')
check([await of(typed).then(c => [c.status, c.amount]), await of(unlogged).then(c => [c.status, c.amount])], [['won', null], ['won', 900]], 'a typed amount gives way to the ERP’s, where its Won’s log line keeps it; what no line keeps stays')

// ── What it changes of production's functions, and nothing else ─────────────
const now = async name => one('SELECT prosrc FROM pg_proc WHERE proname = $1', [name])
const swaps = [...sql.matchAll(/\$q\$([\s\S]*?)\$q\$,\s*\$q\$([\s\S]*?)\$q\$/g)].map(m => [m[1], m[2]])
check(swaps.length, 7, 'seven statements')
const blind = s => new RegExp(s.replace(/[.^$*+?()[\]{}|\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
for (const [name, from, to] of [['crm_visit_outcome', 0, 3], ['crm_set_won_files', 3, 6], ['crm_pulse', 6, 7]])
  check(await now(name), swaps.slice(from, to).reduce((body, [old, next]) => body.replace(blind(old), () => next), was[name]), `${name}: production’s body but for those statements`)
check((await q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('conts_side_brand', 'conts_sales_rows', 'conts_won_amount', 'conts_won_follow', 'conts_orders_won', 'sales_order_exclusions_won', 'conts_link_reach',
  'conts_order_chat_set', 'member_conts_orders', 'crm_sales_orders') AND has_function_privilege('authenticated', p.oid, 'EXECUTE') ORDER BY 1`)).map(r => r.proname), ['conts_order_chat_set', 'crm_sales_orders', 'member_conts_orders'], 'who signs in reaches the three that ask who they are')
check(await q(`SELECT p.proname FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('conts_order_chat_set', 'member_conts_orders', 'crm_sales_orders', 'conts_sales_rows') AND has_function_privilege('anon', p.oid, 'EXECUTE')`), [], 'the publishable key, none')
check(await q(`SELECT has_table_privilege('authenticated', 'conts_order_chats', 'SELECT') OR has_table_privilege('anon', 'conts_order_chats', 'SELECT') OR has_table_privilege('authenticated', 'conts_order_chats', 'INSERT') AS open, relrowsecurity AS rls FROM pg_class WHERE oid = 'conts_order_chats'::regclass`), [{ open: false, rls: true }], 'the links are read and written by their functions alone')
check(await q(`SELECT mode, read_keys FROM audit_tables WHERE table_name = 'conts_order_chats'`), [{ mode: 'all', read_keys: ['revenue', 'crm_manage'] }], 'who linked what is in the history')
check((await q(`SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND (proname LIKE 'conts\\_%' OR proname IN ('member_conts_orders', 'crm_sales_orders', 'sales_order_exclusions_won')) AND NOT coalesce(array_to_string(proconfig, ',') LIKE '%search_path=%', false)`)), [], 'every function fixes its search path')

// ── The ERP ─────────────────────────────────────────────────────────────────
const plan = (total, paid, ...bps) => { let left = Math.round(paid * 100); return bps.map((bp, i) => { const due = Math.round(total * bp / 100), got = Math.min(left, due); left -= got
  return { seq: i + 1, label: `PAYMENT ${i + 1}`, bp, amount: (due / 100).toFixed(2), paid: (got / 100).toFixed(2), waiting: '0.00', received: due - got < 100 } }) }
const order = (docNo, sp, total, over = {}) => { const paid = (over.pays ?? []).reduce((a, [, n]) => a + n, 0); return { docNo, date: '2026-12-01', status: 'CONFIRMED', onHold: false, side: 'conts', sideFrom: 'contract', brand: '', salespersonId: sp, customer: `C ${docNo}`,
  projectCode: '', projectName: 'Setia 12', total: String(total), paid: String(paid), balance: String(total - paid), payments: (over.pays ?? []).map(([on, n]) => ({ on, amount: String(n) })), variations: [], plan: plan(total, paid, ...(over.bps ?? [1500, 5000, 3000, 500])), updatedAt: null, ...over } }
const PEOPLE = [['e-hec', 'hector'], ['e-wei', 'weishun'], ['e-out', 'outer'], ['e-yau', 'yauwei'], ['e-noc', 'nocrm']].map(([i, n]) => ({ id: i, name: n, active: true, orders: 1, email: `${n}@x.my` }))
let ERP = [order('SO-1', 'e-hec', 11000), order('SO-2', 'e-yau', 41930, { side: 'dream_crafter', bps: [] }), order('SO-3', 'e-hec', 20000, { date: '2026-12-05' }), order('SO-4', 'e-out', 7000), order('SO-5', 'e-noc', 3000), order('SO-6', 'e-wei', 5000)]
let who = null
const as = async (staff, role = 'authenticated') => { who = staff; await db.exec('RESET ROLE'); await q(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [staff ? login(staff) : '']); await db.exec(`SET ROLE ${role}`) }
const sync = async () => {
  const back = who, KEY = 'the key both sides hold'
  await as(null, 'anon')
  const { run } = await one('SELECT conts_orders_start($1)', [KEY])
  await one('SELECT conts_orders_people($1, $2, 0, $3)', [run, J(PEOPLE), KEY])
  await one('SELECT conts_orders_ingest($1, $2, $3)', [run, J(ERP), KEY])
  await one('SELECT conts_orders_finish($1, $2, $3)', [run, ERP.map(o => o.docNo), KEY])
  await as(back)
}
const edit = async (docNo, over) => { ERP = ERP.map(o => (o.docNo === docNo ? { ...o, ...over } : o)); await sync() }
const billId = async doc => (await root(`SELECT id FROM sales_orders WHERE order_no = $1 AND source = 'conts_erp'`, [doc]))[0].id
const link = (doc, contact) => one('SELECT conts_order_chat_set($1, $2)', [doc, contact])
const log = async c => (await root('SELECT kind, actor, data FROM crm_events WHERE contact_id = $1 ORDER BY id', [c])).map(e => [e.kind, e.actor === HEC ? 'HEC' : e.actor === TLA ? 'TLA' : e.actor, e.data])
await sync()

const goh = await customer('Mr Goh', HEC), lost = await customer('Lost one', HEC, { status: 'lost', reason: 'other', note: 'went quiet' }), dcq = await customer('Ms Mei', YAU, { account: DREAM }), theirs = await customer('Outer’s', OUT), weis = await customer('Wei’s', WEI)

// ── One order, one customer ─────────────────────────────────────────────────
await as(HEC)
check(await link('SO-1', goh), { contact: goh, amount: 11000 }, 'linked, at the ERP’s figure')
check(await of(goh), { status: 'won', amount: 11000, reason: null, note: null, before: null }, 'the customer is Won')
check(await log(goh), [['order', 'HEC', { doc: 'SO-1', amount: 11000, on: true }], ['won', 'HEC', { amount: 11000 }]], 'and their log says by which order')
check(await link('SO-1', goh), { contact: goh, amount: 11000 }, 'pressed twice…')
check((await log(goh)).length, 2, '…is said once')
await edit('SO-1', { total: '12500.00', balance: '12500.00' })
check((await of(goh)).amount, 12500, 'the ERP’s total moves, and so does the customer’s')
await link('SO-3', goh)
check((await of(goh)).amount, 32500, 'a second order of the same customer adds up')
await link('SO-1', null)
check([(await of(goh)).status, (await of(goh)).amount], ['won', 20000], 'one taken off: still Won, by the other')
check((await root(`SELECT was ->> 'status' AS was FROM conts_order_chats WHERE doc_no = 'SO-3'`))[0].was, 'follow_up', 'which now carries what they were')
await link('SO-3', null)
check(await of(goh), { status: 'follow_up', amount: null, reason: null, note: null, before: null }, 'the last one taken off: what they were')
check((await log(goh)).slice(-1), [['order', 'HEC', { doc: 'SO-3', on: false }]], 'said in the log too')
check(await link('SO-3', null), { contact: null }, 'nothing to take off')
await link('SO-1', lost); await link('SO-1', goh)
check([await of(lost), (await of(goh)).status], [{ status: 'lost', amount: null, reason: 'other', note: 'went quiet', before: null }, 'won'], 'moved to another customer: the first is Lost as before, with its reason')

// ── What the ERP and HR take away ───────────────────────────────────────────
await edit('SO-1', { status: 'CANCELLED' })
check([await of(goh).then(c => [c.status, c.amount]), (await root('SELECT count(*)::int AS n FROM conts_order_chats'))[0].n], [['won', null], 1], 'cancelled in the ERP: no figure; the link and the salesperson’s Won stay')
await refused(() => link('SO-1', lost), /Cancelled in the ERP: it cannot be linked/, 'a cancelled order is nobody’s sale')
await edit('SO-1', { status: 'CONFIRMED' })
check((await of(goh)).amount, 12500, 'back in the ERP: its figure too')
await root('INSERT INTO sales_order_exclusions VALUES ($1, null)', [await billId('SO-1')])
check((await of(goh)).amount, null, 'HR counts it no more: at once')
await root('DELETE FROM sales_order_exclusions WHERE order_id = $1', [await billId('SO-1')])
check((await of(goh)).amount, 12500, 'and counted again')
const all = ERP; ERP = ERP.filter(o => o.docNo !== 'SO-1'); await sync()
check([(await of(goh)).amount, (await one(`SELECT member_conts_orders($1)`, [IR])).orders.map(o => o.doc)], [null, ['SO-3']], 'gone from the ERP: no figure, and not listed')
ERP = all; await sync()
check((await of(goh)).amount, 12500, 'there again: still linked')
await root(`DELETE FROM conts_orders WHERE doc_no = 'SO-1'`)
check((await of(goh)).amount, null, 'left the portal altogether: no figure')
await sync()
check((await of(goh)).amount, 12500, 'and home again to its customer')

// ── Who may ─────────────────────────────────────────────────────────────────
await refused(() => link('SO-4', goh), '42501', 'another team’s order')
await refused(() => link('SO-3', theirs), /may not link this customer/, 'one’s own order to another’s customer')
await refused(() => link('SO-3', id(999)), /may not link this customer/, 'nor to nobody')
await refused(() => link('SO-99', goh), '22023', 'an order that is not here')
await as(TLA)
await link('SO-6', weis); await link('SO-3', lost)
check([(await of(weis)).amount, (await of(lost)).status], [5000, 'won'], 'a team leader, their line’s')
await as(HEC)
await link('SO-3', null)
check((await of(lost)).status, 'lost', 'the customer’s own salesperson may take off a link their leader made')
await refused(() => link('SO-6', null), '42501', 'but not a teammate’s')
await as(BOSS)
await refused(() => link('SO-2', goh), /This order is from Dream Crafter\. Link one of its own customers/, 'a Dream Crafter order is no customer’s of The Conts')
await refused(() => link('SO-3', dcq), /This order is from The Conts\./, 'nor the other way')
await link('SO-2', dcq)
check((await of(dcq)).amount, 41930, 'whoever may edit everybody’s CRM links anybody’s')
await as(YAU); check((await link('SO-2', null)).contact, null, 'and the seller may take it back'); await link('SO-2', dcq)
await as(WEI); await refused(() => link('SO-2', weis), '42501', 'a company one’s CRM does not show')
await as(NOC); await refused(() => link('SO-5', goh), '42501', 'nobody without the CRM, their own order or not')
await as(null); await refused(() => link('SO-3', goh), '42501', 'nor without a sign-in')
await as(null, 'anon'); await refused(() => link('SO-3', goh), '42501', 'nor the publishable key')
// An order two people hold: the other holder does not take it from the first one's customer.
await as(HEC)
await root('INSERT INTO sales_order_shares VALUES ($1, $2, 0.4)', [await billId('SO-1'), WEI])
await as(WEI); await refused(() => link('SO-1', weis), /HECTOR linked this order to another customer\. Ask them to change it\./, 'who linked it is named')

// ── Won, as the visit marks it ──────────────────────────────────────────────
const visit = async (c, state = 'booked') => (await root(`INSERT INTO crm_appointments (contact_id, showroom, state) VALUES ($1, 'kl', $2) RETURNING id`, [c, state]))[0].id
const mark = (v, o = 'won', amount = null) => one('SELECT crm_visit_outcome($1, true, $2, $3)', [v, o, amount])
const attach = (v, c, quote = 'q.pdf', slip = null) => one('SELECT crm_set_won_files($1, $2, $3, $4, $5)', [v, quote && `${c}/${quote}`, quote, slip && `${c}/${slip}`, slip])
await as(HEC)
const fresh = await customer('Fresh', HEC), v1 = await visit(fresh)
await root(`INSERT INTO file_objects VALUES ('crm-media', $1), ('crm-media', $2)`, [`${fresh}/q.pdf`, `${fresh}/s.jpg`])
await refused(() => mark(v1), /Attach the quotation first\./, 'Won wants its quotation')
await refused(() => attach(v1, fresh, null), /Attach the quotation\./, 'so do its files')
await refused(() => attach(v1, fresh, 'missing.pdf'), /did not arrive/, 'one that did arrive')
await refused(() => attach(v1, goh), /not in this customer/, 'and in their own folder')
await attach(v1, fresh)
await mark(v1)
check(await of(fresh).then(c => [c.status, c.amount]), ['won', null], 'the quotation alone, no amount and no bank slip: Won, its figure to come from the ERP')
await link('SO-3', fresh)
check((await of(fresh)).amount, 20000, 'with its order')
await link('SO-3', null)
check(await of(fresh).then(c => [c.status, c.amount]), ['won', null], 'taken off: still Won, the salesperson marked it so')
const old = await customer('Old page', HEC), v2 = await visit(old)
await root(`INSERT INTO file_objects VALUES ('crm-media', $1), ('crm-media', $2)`, [`${old}/q.pdf`, `${old}/s.jpg`])
check((await attach(v2, old, 'q.pdf', 's.jpg')).won_slip_name, 's.jpg', 'a page from before still hands its slip over')
check((await attach(v2, old)).won_slip_name, 's.jpg', 'and none sent later leaves it')
await refused(() => attach(v2, old, 'q.pdf', 'none.jpg'), /did not arrive/, 'a slip that did not arrive is still said')
await link('SO-3', old)
await mark(v2, 'won', 999999)
check((await of(old)).amount, 20000, 'whatever amount a page sends, the ERP’s stands')
await link('SO-3', null)
check(await of(old).then(c => [c.status, c.amount]), ['won', null], 'Won by the visit since: the link taken off leaves it')

// ── Insight ─────────────────────────────────────────────────────────────────
await edit('SO-3', { ...order('SO-3', 'e-hec', 20000, { date: '2026-12-05', pays: [['2026-12-06', 1000], ['2026-12-10', 2000]] }) })
const insight = async (staff = null, whole = false, sub = IR) => one('SELECT member_conts_orders($1, $2, $3)', [sub, staff, whole])
const mine = await insight()
check([mine.orders.map(o => o.doc), typeof mine.syncedAt], [['SO-3', 'SO-1'], 'string'], 'one’s own orders, the newest first, and when the ERP was read')
const { id: bill, ...three } = mine.orders[0]
check(bill, await billId('SO-3'), 'by its bill, for Share order and the rest')
check(three, { doc: 'SO-3', date: '2026-12-05', month: '2026-12', customer: 'C SO-3', project: 'Setia 12', total: 20000, paid: 3000, balance: 17000,
  steps: [{ label: 'PAYMENT 1', bp: 1500, amount: 3000, paid: 3000, waiting: 0, received: true }, { label: 'PAYMENT 2', bp: 5000, amount: 10000, paid: 0, waiting: 0, received: false }, { label: 'PAYMENT 3', bp: 3000, amount: 6000, paid: 0, waiting: 0, received: false }, { label: 'PAYMENT 4', bp: 500, amount: 1000, paid: 0, waiting: 0, received: false }],
  payments: [{ on: '2026-12-06', amount: 1000 }, { on: '2026-12-10', amount: 2000 }], firstIn: true, firstOn: '2026-12-10', paidUp: false, fullOn: null, stopped: null, seller: { id: HEC, name: 'HECTOR' }, holders: [{ id: HEC, name: 'HECTOR', part: 1 }], chat: null, canLink: true }, 'what was signed, what came in by its terms, no margin and no cost')
check([mine.orders[1].holders, { ...mine.orders[1].chat, at: null }], [[{ id: HEC, name: 'HECTOR', part: 0.6 }, { id: WEI, name: 'WEI SHUN', part: 0.4 }], { contact: goh, by: 'HECTOR', at: null }], 'each holder’s part, and whose chat it came from')
await as(WEI)
check((await insight()).orders.map(o => [o.doc, o.canLink]), [['SO-6', true], ['SO-1', true]], 'one they hold a part of is theirs too')
await as(TLA)
check((await insight()).orders.map(o => [o.doc, o.seller.name, o.canLink]), [['SO-3', 'HECTOR', true], ['SO-6', 'WEI SHUN', true], ['SO-5', 'NO CRM', true], ['SO-1', 'HECTOR', true]], 'a leader, their team’s; not another team’s')
await as(NOC)
check((await insight()).orders.map(o => [o.doc, o.canLink]), [['SO-5', false]], 'with no CRM, one’s orders are there and nothing links them')
await refused(() => insight(null, false, DC), '42501', 'a sub-department that is not one’s')
await refused(() => insight(HEC), '42501', 'nobody but the Principal looks at somebody')
await refused(() => insight(null, true), '42501', 'or at everybody')
await as(BOSS)
check([(await insight(HEC)).orders.map(o => o.doc), (await insight(TLA)).orders.map(o => o.doc)], [['SO-3', 'SO-1'], ['SO-3', 'SO-6', 'SO-5', 'SO-1']], 'the Principal viewing a person reads what they read')
check([(await insight(null, true)).orders.map(o => o.doc), (await insight(null, true, DC)).orders.map(o => o.doc)], [['SO-3', 'SO-6', 'SO-5', 'SO-4', 'SO-1'], ['SO-2']], 'and the whole of each sub-department, its own')
check(await insight(null, true, FAIR), null, 'Fair’s are not The Conts ERP’s')
await edit('SO-6', { onHold: true })
check((await insight(null, true)).orders.find(o => o.doc === 'SO-6').stopped, 'On hold in the ERP', 'on hold: listed, and said')
await edit('SO-6', { onHold: false, status: 'DRAFT' })
check((await insight(null, true)).orders.some(o => o.doc === 'SO-6'), false, 'a draft is not listed')
await edit('SO-6', { status: 'CONFIRMED' })
await root(`UPDATE sales_orders SET period_month = '2027-01-01' WHERE order_no = 'SO-6'`)
check((await insight(null, true)).orders.find(o => o.doc === 'SO-6').month, '2027-01', 'an order counts in its bill’s month')

// ── The CRM ─────────────────────────────────────────────────────────────────
const crm = async () => one('SELECT crm_sales_orders()')
check((await crm()).map(o => [o.doc, o.brand, o.sellerName, o.total, o.contact]), [['SO-3', 'conts', 'HECTOR', 20000, null], ['SO-6', 'conts', 'WEI SHUN', 5000, weis], ['SO-5', 'conts', 'NO CRM', 3000, null], ['SO-4', 'conts', 'OUTER', 7000, null], ['SO-2', 'dc', 'YAU WEI', 41930, dcq], ['SO-1', 'conts', 'HECTOR', 12500, goh]], 'whoever sees everybody’s CRM: every order, linked or not')
check(Object.keys((await crm())[0]).sort(), ['brand', 'contact', 'customer', 'date', 'doc', 'firstIn', 'holders', 'paid', 'paidUp', 'project', 'seller', 'sellerName', 'stopped', 'total'], 'nothing of a margin')
await as(HEC); check((await crm()).map(o => o.doc), ['SO-3', 'SO-1'], 'a salesperson, their own')
await as(YAU); check((await crm()).map(o => o.doc), ['SO-2'], 'DC’s, DC’s')
await as(TLA); check((await crm()).map(o => o.doc), ['SO-3', 'SO-6', 'SO-5', 'SO-1'], 'a leader, their line’s')
await as(NOC); check(await crm(), [], 'nobody without the CRM')
// A shared order: whoever sees everybody's has each part; a leader and a salesperson, their own people's alone.
await as(null)
await root('INSERT INTO sales_order_shares VALUES ($1, $2, 0.25)', [await billId('SO-3'), OUT])
const partsOf3 = async () => ((await crm()).find(o => o.doc === 'SO-3')?.holders ?? []).map(h => [h.name, h.part])
await as(BOSS); check(await partsOf3(), [['HECTOR', 0.75], ['OUTER', 0.25]], 'a shared order, every part')
await as(TLA); check(await partsOf3(), [['HECTOR', 0.75]], 'a leader, the part of their line')
await as(OUT); check([(await crm()).map(o => o.doc), await partsOf3()], [['SO-3', 'SO-4'], [['OUTER', 0.25]]], 'and whoever it is shared with, theirs')

// ── An order made from one of our quotations links itself ───────────────────
await db.exec('RESET ROLE')
const itself = await migration('20261226070000_a_quotation_s_order_links_itself')
await db.exec(itself)
const onceMore = await bodies()
await db.exec(itself)
check(await bodies(), onceMore, 'run again, it changes nothing')
check(await q(`SELECT has_function_privilege('anon', 'conts_orders_quotes(uuid, jsonb, text)', 'EXECUTE') AS server, has_function_privilege('authenticated', 'conts_orders_quotes(uuid, jsonb, text)', 'EXECUTE') AS person,
  has_table_privilege('authenticated', 'conts_order_quotes', 'SELECT') OR has_table_privilege('anon', 'conts_order_quotes', 'SELECT') AS read, (SELECT relrowsecurity FROM pg_class WHERE oid = 'conts_order_quotes'::regclass) AS rls`), [{ server: true, person: false, read: false, rls: true }], 'the sync’s alone')
const quoted = async (staff, quote, contact) => { await root('INSERT INTO ir_quote_drafts VALUES ($1, $2, $3)', [login(staff), quote, { id: quote, done: 1, s: { crmId: contact } }]); return `${login(staff)}:${quote}` }
/** The sync, with what the ERP says each order was made from. */
const made = async pairs => {
  const back = who, KEY = 'the key both sides hold'
  await as(null, 'anon')
  const { run } = await one('SELECT conts_orders_start($1)', [KEY])
  await one('SELECT conts_orders_ingest($1, $2, $3)', [run, J(ERP), KEY])
  const n = await one('SELECT conts_orders_quotes($1, $2, $3)', [run, J(pairs.map(([doc, quote]) => ({ doc, quote }))), KEY])
  check(await one(`SELECT current_setting('request.jwt.claim.sub', true)`), '', 'and is nobody again after it')
  await one('SELECT conts_orders_finish($1, $2, $3)', [run, ERP.map(o => o.docNo), KEY])
  await as(back)
  return n
}
const chatOf = async doc => (await root('SELECT contact_id AS c, linked_by_name AS by FROM conts_order_chats WHERE doc_no = $1', [doc]))[0] ?? null
const looked = async doc => (await root('SELECT linked, note FROM conts_order_quotes WHERE doc_no = $1', [doc]))[0] ?? null
await as(null)
ERP = [...ERP, order('SO-7', 'e-hec', 9000), order('SO-8', 'e-hec', 8000, { onHold: true }), order('SO-9', 'e-hec', 600), order('SO-10', 'e-wei', 700), order('SO-11', 'e-hec', 500)]
const ong = await customer('Ms Ong', HEC), kim = await customer('Mr Kim', HEC)
const ofOng = await quoted(HEC, 'dmq1', ong), ofKim = await quoted(HEC, 'dmq2', kim), typedIn = await quoted(HEC, 'dmq3', null), notTheirs = await quoted(HEC, 'dmq4', theirs)
await sync()
check(await made([['SO-7', ofOng], ['SO-8', ofKim], ['SO-9', typedIn], ['SO-10', ofOng], ['SO-11', notTheirs], ['SO-3', 'not a reference'], ['SO-99', ofKim]]), 1, 'the one that can be')
check([await chatOf('SO-7'), await of(ong).then(c => [c.status, c.amount])], [{ c: ong, by: 'HECTOR' }, ['won', 9000]], 'linked as its salesperson would: the quotation’s customer is Won at the ERP’s figure')
check(await log(ong), [['order', 'HEC', { doc: 'SO-7', amount: 9000, on: true, quote: true }], ['won', 'HEC', { amount: 9000 }]], 'and their log says the quotation did it')
check([await looked('SO-7'), await looked('SO-9'), await looked('SO-10'), await looked('SO-11')], [{ linked: true, note: null }, { linked: false, note: 'Its quotation names no CRM customer' }, { linked: false, note: 'You may not link this sales order.' }, { linked: false, note: 'You may not link this customer.' }],
  'a customer typed by hand, another person’s order, another person’s customer: left to a person')
check([await looked('SO-8'), await looked('SO-3'), await looked('SO-99')], [null, null, null], 'one on hold, one with no reference, one not here: nothing said yet')
await edit('SO-8', { onHold: false })
check([await made([['SO-7', ofOng], ['SO-8', ofKim]]), (await chatOf('SO-8')).c], [1, kim], 'off hold: at the next sync')
await as(HEC); await link('SO-7', null); await link('SO-8', ong); await as(null)
check([await made([['SO-7', ofOng], ['SO-8', ofKim]]), await chatOf('SO-7'), (await chatOf('SO-8')).c], [0, null, ong], 'taken off, or moved, by a person: it stays as they left it')
await as(HEC); await link('SO-9', kim); await as(null)
await root(`DELETE FROM conts_order_quotes WHERE doc_no = 'SO-9'`)
check([await made([['SO-9', ofOng]]), (await chatOf('SO-9')).c, (await looked('SO-9')).note], [0, kim, 'Linked by hand first'], 'linked by a person before the sync looked: theirs stands')
await as(null, 'anon'); await refused(() => one('SELECT conts_orders_quotes($1, $2, $3)', [id(1), '[]', 'another key']), '42501', 'a wrong key')
await as(null)

// ── An order keyed straight into the ERP names the chats with its phone ─────
await db.exec('RESET ROLE')
const digits = await migration('20261117200000_lead_visits_overview')
await db.exec(digits.slice(digits.indexOf('CREATE OR REPLACE FUNCTION public.lead_phone_digits'), digits.indexOf('REVOKE ALL ON FUNCTION public.lead_phone_digits')))
const byPhone = await migration('20270103190000_a_sales_order_finds_its_chat_by_phone')
const pulseWas = await now('crm_pulse')
await db.exec(byPhone)
const twice = await bodies()
await db.exec(byPhone)
check(await bodies(), twice, 'run again, it changes nothing')
const pulseLine = t => `(SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.${t}),`
check((await now('crm_pulse')).replace(/\s+/g, ' '), pulseWas.replace(pulseLine('conts_order_chats'), `${pulseLine('conts_order_chats')} ${pulseLine('conts_order_phones')}`).replace(/\s+/g, ' '), 'the pulse watches one table more')
check(await q(`SELECT has_function_privilege('anon', 'conts_orders_phones(uuid, jsonb, text)', 'EXECUTE') AS server, has_function_privilege('authenticated', 'conts_orders_phones(uuid, jsonb, text)', 'EXECUTE') AS person,
  has_function_privilege('anon', 'crm_sales_orders()', 'EXECUTE') AS open, has_table_privilege('authenticated', 'conts_order_phones', 'SELECT') OR has_table_privilege('anon', 'conts_order_phones', 'SELECT') AS read,
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'conts_order_phones'::regclass) AS rls`), [{ server: true, person: false, open: false, read: false, rls: true }], 'the sync writes them, nobody reads them')
await as(null)
ERP = [...ERP, order('SO-20', 'e-hec', 12800, { customer: 'LEE MEI MEI' }), order('SO-21', 'e-hec', 50), order('SO-22', 'e-hec', 60)]
await sync()
const phones = async pairs => {
  const back = who, KEY = 'the key both sides hold'
  await as(null, 'anon')
  const { run } = await one('SELECT conts_orders_start($1)', [KEY])
  const n = await one('SELECT conts_orders_phones($1, $2, $3)', [run, J(pairs.map(([doc, phone]) => ({ doc, phone }))), KEY])
  await one('SELECT conts_orders_stop($1, $2, $3)', [run, 'done', KEY])
  await as(back)
  return n
}
const withPhone = async (name, staff, phone, over) => { const c = await customer(name, staff, over); await root('UPDATE crm_contacts SET phone = $2 WHERE id = $1', [c, phone]); return c }
const rose = await withPhone('Rose', HEC, '018-222 3344', { status: 'won' }), sister = await withPhone('Of Wei', WEI, '+60182223344')
await withPhone('Of DC', HEC, '60182223344', { account: DREAM }); await withPhone('No number', HEC, null); await withPhone('Keyed anyhow', HEC, '0000000000')
check(await phones([['SO-20', '+60182223344'], ['SO-21', '0000000000'], ['SO-22', ''], ['SO-99', '+60182223344']]), 1, 'one number; not one digit over and over, not none, not an order that is not here')
check(await phones([['SO-20', '60 18-222 3344']]), 0, 'the same number, written another way: nothing changed')
const same = async doc => (await crm()).find(o => o.doc === doc)?.samePhone
await as(HEC); check([await same('SO-20'), await same('SO-21'), await same('SO-22')], [[rose], [], []], 'her salesperson is told whose phone it is: not a colleague’s customer, not another company’s')
check(J(await crm()).includes('2223344'), false, 'and never the number')
await as(BOSS); check((await same('SO-20')).sort(), [rose, sister].sort(), 'whoever works everybody’s, both')
check((await chatOf('SO-20')), null, 'nothing linked itself')
await as(HEC); await link('SO-20', rose)
check([await same('SO-20'), (await of(rose)).amount], [[], 12800], 'linked by a person: no longer asked about')
await link('SO-20', null); check(await same('SO-20'), [rose], 'taken off: asked again')
await as(null); check(await phones([['SO-20', '']]), 1, 'the phone taken off the order…')
await as(HEC); check(await same('SO-20'), [], '…is forgotten')
await as(null, 'anon'); await refused(() => one('SELECT conts_orders_phones($1, $2, $3)', [id(1), '[]', 'another key']), '42501', 'a wrong key')

// A customer deleted takes their link along; the order stays.
await as(null)
await root('DELETE FROM crm_contacts WHERE id = $1', [goh])
check(await root(`SELECT (SELECT count(*)::int FROM conts_order_chats WHERE doc_no = 'SO-1') AS links, (SELECT count(*)::int FROM conts_orders WHERE doc_no = 'SO-1') AS orders`), [{ links: 0, orders: 1 }], 'the customer’s gone, the sale is not')

console.log(`validate-conts-order-chats: ${checks} checks passed`)
await db.close()
