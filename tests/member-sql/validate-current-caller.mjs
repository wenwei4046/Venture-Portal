// Local PostgreSQL regression for 20270101230000 (1 Jan 2027 — Loo, lightening the database): who is calling, in one
// question. current_caller() must answer exactly what the six questions it replaces answer, for everybody: every kind of
// account, with no title, a title from before templates, a template with ticks or without, each thing that can be changed
// for one person, switched on and switched off. Production's own readers run here, each md5-checked (1 Jan 2027); the
// tables stand in with production's shape; the migration runs VERBATIM, twice. Then: whose it is to call, that it reads
// `users` as the caller and never past a row policy, and that one reader raising closes its own part alone. No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const migrations = new URL('../../supabase/migrations/', import.meta.url)
const text = async url => (await readFile(url, 'utf8')).replace(/\r\n/g, '\n')
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refused = async (promise, pattern, what) => { await assert.rejects(promise, pattern, what); checks++ }

await db.exec(`
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
  END $$;
  CREATE SCHEMA IF NOT EXISTS auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
  CREATE TYPE public.user_role AS ENUM ('principal', 'finance', 'hr', 'dept_manager', 'revenue_member', 'staff');
  CREATE TABLE public.users(id uuid PRIMARY KEY, email text, name text, role public.user_role, department_id uuid, is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), last_seen_at timestamptz);
  CREATE TABLE public.permission_templates(id uuid PRIMARY KEY, base_role public.user_role);
  CREATE TABLE public.titles(id uuid PRIMARY KEY, template_id uuid);
  CREATE TABLE public.hr_staff_costs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, title_id uuid, status text DEFAULT 'active');
  CREATE TABLE public.permission_template_grants(template_id uuid, function_key text, action text, scope text);
  CREATE TABLE public.user_permission_cells(user_id uuid, function_key text, action text, scope text);
  CREATE TABLE public.permission_template_sensitive(template_id uuid, field text);
  CREATE TABLE public.user_permission_sensitive(user_id uuid, field text, granted boolean);
  CREATE TABLE public.permission_cell_keys(function_key text, action text, legacy_key text, min_scope text, gate text);
  CREATE TABLE public.title_permissions(title_id uuid, permission_key text);
  CREATE TABLE public.role_default_permissions(role public.user_role, permission_key text);
  CREATE TABLE public.user_permissions(user_id uuid, permission_key text, granted boolean);
  CREATE TABLE public.permission_defs(key text PRIMARY KEY, scope text NOT NULL);
  CREATE TABLE public.permission_key_actions(legacy_key text, function_key text, action text);
  CREATE TABLE public.permission_template_tabs(template_id uuid, tab_id text, action text);
  CREATE TABLE public.user_permission_tabs(user_id uuid, tab_id text, action text, granted boolean);
  CREATE TABLE public.permission_tab_cells(tab_id text, action text, cell text);
  CREATE TABLE public.lead_team(staff_id uuid, role text, can_reply boolean, can_reports boolean);
  CREATE TABLE public.comm_sub_departments(id uuid PRIMARY KEY, name text, is_active boolean);
  CREATE TABLE public.comm_sub_department_directors(sub_department_id uuid, staff_id uuid);
  CREATE TABLE public.comm_schemes(id uuid PRIMARY KEY, sub_department_id uuid, is_active boolean);
  CREATE TABLE public.comm_hierarchy(scheme_id uuid, staff_id uuid, effective_from date, effective_to date);
  CREATE TABLE public.user_sub_department_reach(user_id uuid, area text, sub_department_id uuid, granted boolean);
  -- Lead View's own list stands in by its shape: who is on it, as what (production's also asks the ERP and the outlets).
  CREATE FUNCTION public.lead_team_state(p_user uuid) RETURNS TABLE(staff_id uuid, role text, can_reply boolean, can_reports boolean, outlets uuid[], active boolean, why text)
  LANGUAGE sql STABLE SECURITY DEFINER AS $$
    SELECT s.id, t.role, t.can_reply, t.can_reports, '{}'::uuid[], s.status = 'active', '' FROM public.lead_team t JOIN public.hr_staff_costs s ON s.id = t.staff_id WHERE s.user_id = p_user $$;
`)

// ── Production's readers, from where the repo holds them as production runs them ───────────────────────────────
const sources = {
  'current-caller-production.sql': { current_actions: 'ca538b176fffda69cb4d69808217a74e', current_permissions: '602976c2322f25aa30dba457c331a031', current_sensitive_fields: 'cafd2f2dd5d3679c02ac150c455cf4db', current_tabs: '069412a94901f945589a95bad0f3713b' },
  'personal-edits-production.sql': { has_perm: '2a720f7f844a1234bbda3da1be45de27', has_scope: '58a0754281440abc45af67a7cd44c445' },
  '20261110220100_lead_team.sql': { lead_team_has: 'aca6dc37f32fe92610266f58d1fb31a9', lead_team_cells: 'b217732ae69569bbc9bee28f15477e8f', lead_team_boxes: '4427c5762918fb0f3b769ac62f343553' },
  '20261016180000_sub_department_reach.sql': { sub_departments_handled: 'b0db2954290e84e3cb7b2e0455a3eb1a', sub_department_reach_in: '64f216a89a08931f06c79c676d47b6d9', my_sub_department_reach: '3359e58b00787df3f192da5784cfbffb' },
}
const readers = {}
for (const [file, wanted] of Object.entries(sources)) {
  const sql = await text(/^\d/.test(file) ? new URL(file, migrations) : new URL(file, import.meta.url))
  for (const [name, md5] of Object.entries(wanted)) {
    const found = [...sql.matchAll(new RegExp(`CREATE(?: OR REPLACE)? FUNCTION public\\.${name}\\([\\s\\S]*?AS (\\$\\w*\\$)([\\s\\S]*?)\\1\\s*;`, 'g'))]
      .find(m => createHash('md5').update(m[2]).digest('hex') === md5)
    assert.ok(found, `${name}: ${file} does not hold production's body`)
    readers[name] = found[0]
  }
}
// In the order they call one another.
for (const name of ['lead_team_has', 'lead_team_cells', 'lead_team_boxes', 'current_permissions', 'current_actions', 'current_sensitive_fields', 'current_tabs', 'has_perm', 'has_scope', 'sub_departments_handled', 'sub_department_reach_in', 'my_sub_department_reach']) {
  await db.exec(readers[name])
  const md5 = Object.values(sources).find(w => w[name])[name]
  check(await one(`SELECT md5(prosrc) FROM pg_proc WHERE proname = $1`, [name]), md5, `${name} is production's`)
}
await db.exec(`
  GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
  ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
  CREATE POLICY users_self_select ON public.users FOR SELECT USING (id = auth.uid());
  CREATE POLICY users_privileged_select ON public.users FOR SELECT USING ((SELECT has_scope(ARRAY['treasury'::text, 'hr'::text]) AS has_scope));
`)

// ── A catalog of every shape the readers branch on ─────────────────────────────────────────────────────────────
const FNS = ['treasury', 'hr_costing', 'team', 'approvals', 'claims', 'crm', 'revenue_app', 'leads', 'documentation', 'settings']
const KEYS = { treasury: 'treasury', hr_costing: 'hr_costing', team: 'team', approvals: 'approvals', claims: 'claims', crm: 'member_crm', revenue_app: 'member_portal', leads: 'leads', documentation: 'documentation', settings: 'settings' }
const GATE = { hr_costing: 'salary', treasury: 'treasury', approvals: 'principal' }
for (const fn of FNS) {
  await q('INSERT INTO permission_cell_keys VALUES ($1, $2, $3, $4, $5)', [fn, 'view', KEYS[fn], fn === 'claims' ? 'own' : fn === 'team' ? 'all' : 'dept', GATE[fn] ?? null])
  for (const a of ['view', 'create', 'edit']) await q('INSERT INTO permission_key_actions VALUES ($1, $2, $3)', [KEYS[fn], fn, a])
  await q('INSERT INTO permission_defs VALUES ($1, $2)', [KEYS[fn], fn === 'treasury' ? 'treasury' : ['hr_costing', 'team'].includes(fn) ? 'hr' : 'none'])
}
for (const [role, keys] of Object.entries({ principal: ['treasury', 'hr_costing', 'team', 'approvals', 'settings', 'salary_individual'], finance: ['treasury', 'claims'], hr: ['hr_costing', 'team', 'salary_individual'], revenue_member: ['member_portal', 'member_crm'], staff: [] })) {
  for (const key of keys) await q('INSERT INTO role_default_permissions VALUES ($1, $2)', [role, key])
}
for (const [tab, actions] of Object.entries({ 'fin.payments': ['view', 'create'], 'lead.inbox': ['view', 'edit'], 'lead.campaigns': ['view', 'edit'], 'lead.settings': ['view'], 'lead.insight': ['view'] })) {
  for (const a of actions) await q('INSERT INTO permission_tab_cells VALUES ($1, $2, $3)', [tab, a, `${tab}.${a}`])
}
const SUBS = [id(901), id(902), id(903)]
await q('INSERT INTO comm_sub_departments VALUES ($1, $2, true), ($3, $4, true), ($5, $6, false)', [SUBS[0], 'Fair', SUBS[1], 'IR', SUBS[2], 'Closed'])
await q('INSERT INTO comm_schemes VALUES ($1, $2, true), ($3, $4, false)', [id(911), SUBS[1], id(912), SUBS[0]])

let next = 1000
const title = async template => { const t = id(next++); await q('INSERT INTO titles VALUES ($1, $2)', [t, template]); return t }
const template = async (role, cells, { ticks = [], sensitive = [] } = {}) => {
  const t = id(next++)
  await q('INSERT INTO permission_templates VALUES ($1, $2)', [t, role])
  for (const [fn, action, scope] of cells) await q('INSERT INTO permission_template_grants VALUES ($1, $2, $3, $4)', [t, fn, action, scope])
  for (const box of ticks) await q('INSERT INTO permission_template_tabs VALUES ($1, $2, $3)', [t, box.slice(0, box.lastIndexOf('.')), box.slice(box.lastIndexOf('.') + 1)])
  for (const f of sensitive) await q('INSERT INTO permission_template_sensitive VALUES ($1, $2)', [t, f])
  return t
}
const every = scope => FNS.flatMap(fn => ['view', 'create', 'edit'].map(a => [fn, a, scope]))
const old = await title(null) // a title from before templates, its keys its own
for (const key of ['treasury', 'claims', 'leads']) await q('INSERT INTO title_permissions VALUES ($1, $2)', [old, key])
const TITLES = {
  'no title': null,
  'a title with no template': await title(null),
  'a title from before templates': old,
  'a template gone since': await title(id(999999)),
  'everything, all three fields': await title(await template('principal', every('all'), { sensitive: ['salary', 'nric', 'bank'] })),
  'cells alone, no ticks kept': await title(await template('staff', [['claims', 'view', 'own'], ['claims', 'create', 'own'], ['team', 'view', 'dept'], ['leads', 'view', 'all'], ['hr_costing', 'view', 'all']])),
  'ticks kept': await title(await template('finance', [['treasury', 'view', 'all'], ['treasury', 'create', 'all'], ['claims', 'view', 'dept']], { ticks: ['fin.payments.view', 'fin.payments.create', 'fin.receipt.view', 'lead.inbox.view'], sensitive: ['bank'] })),
  'the Revenue app': await title(await template('revenue_member', [['revenue_app', 'view', 'own'], ['crm', 'view', 'own'], ['crm', 'edit', 'own']], { ticks: ['rev.today.view', 'rev.leads.view'] })),
}
// Each thing that can be changed for one person, over whatever their title gives.
const OWN = {
  'nothing of their own': async () => {},
  'a cell given and one held back': async u => { await q(`INSERT INTO user_permission_cells VALUES ($1, 'settings', 'view', 'all'), ($1, 'treasury', 'create', NULL), ($1, 'claims', 'view', 'all')`, [u]) },
  'boxes given and held back': async u => { await q(`INSERT INTO user_permission_tabs VALUES ($1, 'fin.receipt', 'create', true), ($1, 'fin.payments', 'create', false), ($1, 'lead.inbox', 'edit', true)`, [u]) },
  'salary given, bank held back': async u => { await q(`INSERT INTO user_permission_sensitive VALUES ($1, 'salary', true), ($1, 'bank', false)`, [u]) },
  'old keys given and denied': async u => { await q(`INSERT INTO user_permissions VALUES ($1, 'documentation', true), ($1, 'treasury', false), ($1, 'member_portal', false)`, [u]) },
  'a sub-department ticked on and off': async u => { await q(`INSERT INTO user_sub_department_reach VALUES ($1, 'crm', $2, false), ($1, 'rules', $3, true)`, [u, SUBS[0], SUBS[1]]) },
  'a director and a member': async (u, staff) => { await q('INSERT INTO comm_sub_department_directors VALUES ($1, $2)', [SUBS[0], staff]); await q(`INSERT INTO comm_hierarchy VALUES ($1, $2, '2026-01-01', NULL)`, [id(911), staff]) },
  'on Lead View’s team, as its admin': async (u, staff) => { await q(`INSERT INTO lead_team VALUES ($1, 'admin', true, true)`, [staff]) },
  'on Lead View’s team, reading only': async (u, staff) => { await q(`INSERT INTO lead_team VALUES ($1, 'sales', false, false)`, [staff]) },
}
const accounts = []
for (const role of ['principal', 'finance', 'hr', 'revenue_member', 'staff']) {
  for (const [name, t] of Object.entries(TITLES)) {
    for (const [own, give] of Object.entries(OWN)) {
      for (const active of [true, false]) {
        const u = id(next++)
        await q('INSERT INTO users (id, email, name, role, department_id, is_active, last_seen_at) VALUES ($1, $2, $3, $4, $5, $6, $7)', [u, `${u}@example.test`, `${role} ${next}`, role, active ? id(77) : null, active, active ? '2026-12-31T16:00:00.123456Z' : null])
        const staff = await one('INSERT INTO hr_staff_costs (user_id, title_id) VALUES ($1, $2) RETURNING id', [u, t])
        await give(u, staff)
        accounts.push({ u, active, what: `${role}, ${name}, ${own}, ${active ? 'active' : 'switched off'}` })
      }
    }
  }
}

// ── The migration, verbatim, twice ─────────────────────────────────────────────────────────────────────────────
const sql = await text(new URL('20270101230000_current_caller.sql', migrations))
await db.exec(sql)
const readersNow = () => q(`SELECT proname, md5(prosrc) AS md5 FROM pg_proc WHERE pronamespace = 'public'::regnamespace ORDER BY 1, 2`)
const once = await readersNow()
await db.exec(sql)
check(await readersNow(), once, 'a second run changes nothing')
for (const [name, md5] of Object.entries(Object.assign({}, ...Object.values(sources)))) check(once.find(f => f.proname === name).md5, md5, `${name} is left as production runs it`)
check(await q(`SELECT prosecdef, provolatile, pronargs::int, l.lanname, proconfig FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE proname = 'current_caller'`),
  [{ prosecdef: false, provolatile: 's', pronargs: 0, lanname: 'plpgsql', proconfig: ['search_path=public, pg_temp'] }], 'INVOKER, STABLE, no argument, plpgsql')

// ── One question, the six answers ──────────────────────────────────────────────────────────────────────────────
const as = async (u, statement, role = 'authenticated') => {
  await db.exec(`SET test.uid = '${u ?? ''}'; SET ROLE ${role}`)
  try { return await q(statement) } finally { await db.exec('RESET ROLE') }
}
const sorted = me => ({ ...me, permissions: [...(me.permissions ?? [])].sort() })
const inSix = async u => sorted((await as(u, `SELECT true AS whole, (SELECT to_jsonb(x) FROM (SELECT * FROM public.users WHERE id = auth.uid()) x) AS "user",
  to_jsonb(public.current_permissions()) AS permissions, public.current_actions() AS actions, to_jsonb(public.current_sensitive_fields()) AS sensitive,
  public.current_tabs() AS tabs, public.my_sub_department_reach() AS reach`))[0])
const inOne = async u => sorted((await as(u, 'SELECT public.current_caller() AS me'))[0].me)
const kinds = new Set()
for (const { u, active, what } of accounts) {
  const six = await inSix(u), me = await inOne(u)
  assert.equal(six.user?.id, u, `${what}: the row is theirs`)
  assert.equal(six.user.is_active, active, what)
  check(me, six, what)
  if (!active) check([me.permissions, me.actions, me.tabs, me.reach], [[], {}, null, null], `${what}: holds nothing`)
  kinds.add(JSON.stringify([me.permissions, me.actions, me.sensitive, me.tabs, me.reach]))
}
// Enough variety for "the same" to mean something: a templated account does not go by its kind, so not every one differs.
assert.ok(kinds.size > 100, `the accounts really differ: ${kinds.size} different answers`)
check((await inOne(id(5))), await inSix(id(5)), 'a sign-in with no portal account')
check((await inOne(id(5))).user, null, '…is nobody')
check((await inOne(null)).user, null, 'no sign-in is nobody')

// ── Whose it is, and whose row it reads ────────────────────────────────────────────────────────────────────────
const boss = accounts.find(a => a.active && a.what.startsWith('finance, ticks kept, nothing')).u
await refused(as(boss, 'SELECT public.current_caller()', 'anon'), /permission denied for function current_caller/, 'not the publishable key’s')
await refused(as(boss, 'SELECT public.current_caller()', 'service_role'), /permission denied for function current_caller/, 'not the service role’s')
check((await as(boss, 'SELECT count(*)::int AS n FROM public.users'))[0].n, accounts.length, 'Treasury reads every account’s row')
check((await inOne(boss)).user.id, boss, '…and is still handed their own')
// As the caller: with the table closed to them it refuses, where a DEFINER function would have read on.
await db.exec('REVOKE SELECT ON public.users FROM authenticated')
await refused(inOne(boss), /permission denied for table users/, 'it reads users as the caller')
await db.exec('GRANT SELECT ON public.users TO authenticated; DROP POLICY users_self_select ON public.users')
const member = accounts.find(a => a.active && a.what.startsWith('revenue_member, the Revenue app, nothing')).u
check((await inOne(member)).user, null, 'and under the row policies: none lets them, none is read')
await db.exec(`CREATE POLICY users_self_select ON public.users FOR SELECT USING (id = auth.uid())`)
check((await inOne(member)).user.id, member, 'their own policy gives it back')

// ── One reader raising closes its own part, as when each was asked apart ───────────────────────────────────────
const TICKS_NOTHING = { ticks: ['nothing.view'], boxes: [], cells: false }
/** Asked one by one; one that raises is nothing held — and for the tabs a template that ticks nothing, not "no template". */
const apart = async u => {
  let whole = true
  const ask = async (statement, closed) => { try { return (await as(u, `SELECT ${statement} AS x`))[0].x } catch { whole = false; return closed } }
  const user = await ask('(SELECT to_jsonb(x) FROM (SELECT * FROM public.users WHERE id = auth.uid()) x)', 'raised')
  const parts = { user, permissions: await ask('to_jsonb(public.current_permissions())', []), actions: await ask('public.current_actions()', {}),
    sensitive: await ask('to_jsonb(public.current_sensitive_fields())', []), tabs: await ask('public.current_tabs()', TICKS_NOTHING), reach: await ask('public.my_sub_department_reach()', null) }
  return user === 'raised' ? 'nobody' : sorted({ ...parts, whole })
}
const inOneOrNobody = async u => { try { return await inOne(u) } catch { return 'nobody' } }
const raising = async (name, code) => {
  const returns = await one(`SELECT pg_get_function_result(oid) FROM pg_proc WHERE proname = $1`, [name])
  await db.exec(`CREATE OR REPLACE FUNCTION public.${name}() RETURNS ${returns} LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $x$ BEGIN RAISE EXCEPTION 'not answered' USING ERRCODE = '${code}'; END $x$`)
}
const some = ['finance, ticks kept, nothing', 'hr, no title, nothing', 'revenue_member, the Revenue app, boxes', 'staff, cells alone, no ticks kept, a director'].map(start => accounts.find(a => a.active && a.what.startsWith(start)).u)
for (const name of ['current_permissions', 'current_actions', 'current_sensitive_fields', 'current_tabs', 'my_sub_department_reach']) {
  const before = await Promise.all([inOne(some[0])])
  await raising(name, 'P0001')
  for (const u of some) check(await inOneOrNobody(u), await apart(u), `${name} raising: as when each was asked apart`)
  if (name === 'current_tabs') check(await inOne(some[0]), { ...before[0], tabs: TICKS_NOTHING, whole: false }, 'the tabs unread close every box, and nothing else moves')
  if (name === 'my_sub_department_reach') check(await inOne(some[0]), { ...before[0], reach: null, whole: false }, 'the reach unread is none, and nothing else moves')
  // A statement timeout is the question's, not a reader's: a database that cannot answer is not asked for the rest.
  await raising(name, '57014')
  await refused(inOne(some[0]), /not answered/, `${name} out of time: no answer at all`)
  await db.exec(readers[name])
}
for (const u of some) check(await inOne(u), await inSix(u), 'and whole again')

console.log(`current_caller: ${checks} checks over ${accounts.length} accounts, ${kinds.size} different answers`)
await db.close()
