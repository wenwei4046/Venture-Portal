// What a person's AI may change, 20261226040000 (2026-12-26), run VERBATIM on a local PostgreSQL after the connector's
// earlier migrations: nothing is changed by asking; a normal change is taken once, by the app or the person; a high-risk one
// by the person's own session alone; and only what the Principal opened, while the main switch is on. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
// A Windows checkout's line ends are not the migration's.
const sql = async name => (await readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8')).replace(/\r/g, '')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [BOSS, HANA, SAM] = [1, 2, 3].map(id)
const CLAUDE = id(21)

/** `client`: under an AI app's key; without it, at a browser. */
async function as(user, client) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [user ?? '', user ? JSON.stringify({ sub: user, ...(client ? { client_id: client } : {}) }) : ''])
  await db.exec('set role authenticated')
}
const one = async (text, args = []) => Object.values((await db.query(text, args)).rows[0])[0]
const code = async (text, args = []) => { try { await db.query(text, args); return null } catch (e) { return e.code } }
const owner = async (text, args = []) => { await db.exec('reset role'); const r = await db.query(text, args); await db.exec('set role authenticated'); return r.rows[0] && Object.values(r.rows[0])[0] }

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  grant usage on schema auth, public to authenticated;
  create table auth.oauth_clients (id uuid primary key, client_name text, deleted_at timestamptz);
  create table auth.oauth_consents (id uuid default gen_random_uuid(), user_id uuid, client_id uuid, granted_at timestamptz default now(), revoked_at timestamptz);
  create table auth.oauth_authorizations (id uuid default gen_random_uuid(), user_id uuid);
  create table auth.sessions (id uuid primary key, user_id uuid, oauth_client_id uuid, created_at timestamptz default now(), refreshed_at timestamp);
  create type user_role as enum ('principal', 'hr', 'revenue_member');
  create table users (id uuid primary key, name text, email text, role user_role, is_active boolean, department_id uuid, keys text[], acts text[]);
  create table departments (id uuid, name text); create table titles (id uuid, name text);
  create table hr_staff_costs (user_id uuid, employee_name text, title_id uuid, department_id uuid);
  create table access_log (id uuid primary key default gen_random_uuid(), user_id uuid not null, user_email text, user_role user_role, resource_type text not null, resource_id text, action text not null, metadata jsonb default '{}', created_at timestamptz not null default now());
  create table comm_sub_departments (id uuid, is_active boolean);
  create table permission_page_tabs (page text, tab_id text, primary key (page, tab_id));
  create function audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text default 'all', p_keys text[] default '{}', p_reason text default null) returns void language sql as $$ select $$;
  create function has_perm(p_key text) returns boolean language plpgsql stable security definer as $$ begin return (select p_key = any(keys) from public.users where id = auth.uid()); end $$;
  create function has_any_action(p text[]) returns boolean language plpgsql stable security definer as $$ begin return (select acts && p from public.users where id = auth.uid()); end $$;
  create function current_permissions() returns text[] language plpgsql stable security definer as $$ begin return (select keys from public.users where id = auth.uid()); end $$;
  create function current_actions() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  create function current_tabs() returns jsonb language sql stable as $$ select null::jsonb $$;
  create function current_sensitive_fields() returns text[] language sql stable as $$ select '{}'::text[] $$;
  create function my_sub_department_reach() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  insert into users values
    ('${BOSS}', 'Boss', 'b@x', 'principal', true, null, '{view_switch,settings}', '{settings.view,settings.manage}'),
    ('${HANA}', 'Hana', 'h@x', 'hr', true, null, '{hr_costing}', '{hr_costing.view}'),
    ('${SAM}', 'Sam', 's@x', 'revenue_member', true, null, '{member_portal}', '{revenue_app.view}');
`)
for (const name of ['20261224090000_ai_connector_catalogue', '20261224200000_ai_connector_access', '20261225200000_ai_connector_activity', '20261226020000_ai_connector_tools_off']) await db.exec(await sql(`${name}.sql`))
const migration = await sql('20261226040000_ai_connector_changes.sql')
await db.exec(migration)
await db.exec(migration)

const file = (risk = 'normal', tab = 'hr.rooms', tool = 'book_room') => one('select ai_connector_change_file($1, $2, $3, $4, $5)', [tool, tab, risk, { room: 1 }, { title: 'Book Room 1', lines: [] }])
const refused = (risk = 'normal', tab = 'hr.rooms', tool = 'book_room') => code('select ai_connector_change_file($1, $2, $3, $4, $5)', [tool, tab, risk, { room: 1 }, { title: 'Book Room 1', lines: [] }])
const take = of => code('select ai_connector_change_take($1)', [of])
const level = (user, levels) => db.query('select ai_connector_level($1, $2)', [user, levels])
const status = async of => (await one('select ai_connector_change_read($1)', [of]))?.status ?? null

// ── What the Principal sets ──
for (const who of [HANA, SAM]) {
  await as(who)
  check(await code('select ai_connector_main()'), '42501', 'nobody else sees the main switch')
  check(await code('select ai_connector_main(true)'), '42501', 'nor turns it')
  check(await code('select ai_connector_level($1, $2)', [who, { 'hr.rooms': 'high' }]), '42501', 'nor gives their own AI a level')
  check(await code('select * from ai_connector_changes'), '42501', 'nor reads the table')
  for (const helper of ["ai_connector_may_change('a.b', 'normal')", 'ai_connector_client()', 'ai_connector_may_set()']) check(await code(`select ${helper}`), '42501', 'nor asks a helper')
}
// The Principal's own AI reads the settings and sets none: it would open itself.
await as(BOSS, CLAUDE)
check(await one('select ai_connector_main()'), false, 'the Principal’s AI reads the main switch')
for (const [fn, args] of [['ai_connector_main($1)', [true]], ['ai_connector_level($1, $2)', [BOSS, { 'pri.approvals': 'high' }]], ['ai_connector_set($1, true)', [SAM]], ["ai_connector_tools('{}', '{approve_requests}')", []], ['ai_connector_disconnect($1)', [HANA]]]) {
  check(await code(`select ${fn}`, args), '42501', `and sets nothing: ${fn}`)
}
await as(BOSS)
check(await one('select ai_connector_main()'), false, 'the main switch is off until it is turned')
await db.query('select ai_connector_set($1, true)', [HANA])
await level(HANA, { 'hr.rooms': 'normal', 'pri.approvals': 'high', 'hr.payroll': 'off' })
// Somebody else presses other pages on the same screen.
await level(HANA, { 'hr.payroll': 'read', 'hr.people': 'off' })
for (const bad of [{}, { 'x;y': 'read' }, { 'hr.rooms': 'everything' }, { 'hr.rooms': null }]) check(await code('select ai_connector_level($1, $2)', [HANA, bad]), '22023', 'only pages and levels')
await level(SAM, { 'rev.rooms': 'read' })
const person = async who => (await one('select ai_connector_people()')).find(p => p.id === who)
check([(await person(HANA)).off, (await person(HANA)).changes], [['hr.people'], { 'hr.rooms': 'normal', 'pri.approvals': 'high' }], 'only what moved moves')
check((await person(SAM)).allowed, false, 'a level lets nobody in')
const answered = await one('select ai_connector_person($1)', [HANA])
check([answered.changes, answered.changes_on], [{ 'hr.rooms': 'normal', 'pri.approvals': 'high' }, false], 'the page and the tools list read them')

// ── Asking ──
await as(HANA, CLAUDE)
check((await one('select ai_connector_mine()')).changes_on, false, 'the AI is told the switch is off')
check(await refused(), '42501', 'and nothing can be asked while it is')
await as(BOSS)
check(await one('select ai_connector_main(true)'), true, 'on')
await as(HANA)
check(await refused(), '42501', 'only an AI app asks: a browser session does it on the page')
await as(HANA, CLAUDE)
check(await refused('high'), '42501', 'a normal page gives no high-risk change')
check(await refused('normal', 'hr.payroll'), '42501', 'nor a page that is Read')
check(await refused('normal', 'hr.people'), '42501', 'nor one that is Off')
check(await refused('normal', 'hr.rooms', 'Book it!'), '22023', 'a tool by its name')
check(await refused(null), '42501', 'and never without saying how much is at stake')
for (const card of [{}, { title: 'Book' }, { title: 1, lines: [] }]) check(await code("select ai_connector_change_file('book_room', 'hr.rooms', 'normal', '{}', $1)", [card]), '22023', 'and in words the person can read')
await as(SAM, CLAUDE)
check(await refused('normal', 'rev.rooms'), '42501', 'nor somebody nobody let in')

// ── The yes ──
await as(HANA, CLAUDE)
const a = (await file()).id
check(await status(a), 'waiting', 'asking changes nothing: it waits')
await as(SAM, CLAUDE)
check([await status(a), await take(a)], [null, 'P0002'], 'and is nobody else’s')
await as(HANA, CLAUDE)
check([await take(a), await take(a)], [null, 'P0002'], 'taken once, by the app after a yes in the chat')
await db.query("select ai_connector_change_end($1, true, 'Booked: BK-301')", [a])
const did = await one('select ai_connector_change_read($1)', [a])
check([did.status, did.said, did.settled], ['done', 'Booked: BK-301', { room: 1 }], 'and how it came out is kept')

const h = (await file('high', 'pri.approvals', 'approve_requests')).id
check(await take(h), '42501', 'an AI app’s key never takes a high-risk one')
check(await status(h), 'waiting', 'it still waits')
await as(HANA)
check(await take(h), null, 'the person does, signed in themselves')
await as(HANA, CLAUDE)
await db.query("select ai_connector_change_end($1, true, 'All approved!')", [h])
check(await status(h), 'running', 'the app says nothing of what the person did')
await as(HANA)
await db.query("select ai_connector_change_end($1, false, 'The bank holds less.')", [h])
check(await status(h), 'failed', 'they do')

// ── Too late, taken back, too many ──
await as(HANA, CLAUDE)
const late = (await file()).id, dropped = (await file()).id, shut = (await file('normal', 'pri.approvals')).id, lost = (await file()).id
await owner("update ai_connector_changes set expires_at = now() - interval '1 second' where id = $1", [late])
check([await status(late), await take(late)], ['expired', 'P0002'], 'a yes that comes too late is none')
await db.query('select ai_connector_change_drop($1)', [dropped])
check([await status(dropped), await take(dropped)], ['dropped', 'P0002'], 'one they did not want')
await as(BOSS)
await level(HANA, { 'pri.approvals': 'read' })
await as(HANA, CLAUDE)
check(await take(shut), '42501', 'the page closed meanwhile: a waiting one goes no further')
await take(lost)
await owner("update ai_connector_changes set decided_at = now() - interval '11 minutes' where id = $1", [lost])
check(await status(lost), 'unsure', 'one that never said how it came out')
// Eleven minutes ago may have been yesterday.
await owner("update ai_connector_changes set status = 'failed' where id = $1", [lost])
const mine = await one('select ai_connector_changes_mine()')
check([mine.waiting.map(c => c.id), mine.decided.length], [[shut], 5], 'their list: what waits, then the rest')
const off = (await file()).id
await as(BOSS)
await one("select ai_connector_tools('{book_room}', '{}')")
await as(HANA, CLAUDE)
check([await take(off), await refused()], ['42501', '42501'], 'a tool turned off meanwhile: what waits goes no further, and nothing more is asked')
await as(HANA)
check(await take(off), '42501', 'not by the person’s own press either')
await as(BOSS)
await one("select ai_connector_tools('{}', '{book_room}')")
await as(HANA, CLAUDE)
await db.query('select ai_connector_change_drop($1)', [off])

await owner("insert into ai_connector_changes (user_id, client_id, tool, tab, risk, settled, card, status, expires_at, decided_at) select $1, $2, 'book_room', 'hr.rooms', 'normal', '{}', '{}', 'done', now(), now() from generate_series(1, 29)", [HANA, CLAUDE])
const last = (await file()).id
check(await take(last), 'P0001', 'thirty a day, the ones refused not counted')
await owner("update ai_connector_changes set decided_at = decided_at - interval '1 day' where user_id = $1", [HANA])
check(await take(last), null, 'and thirty more the next')
await owner("insert into ai_connector_changes (user_id, client_id, tool, tab, risk, settled, card, expires_at) select $1, $2, 'book_room', 'hr.rooms', 'normal', '{}', '{}', now() + interval '1 hour' from generate_series(1, 30)", [HANA, CLAUDE])
check(await refused(), 'P0001', 'thirty waiting are enough')
await as(BOSS)
await db.query('select ai_connector_main(false)')
await as(HANA, CLAUDE)
check(await take((await one('select ai_connector_changes_mine()')).waiting[0].id), '42501', 'the main switch stops what waits, too')

// ── Read back ──
await as(HANA, CLAUDE)
const line = await one("select ai_connector_asked('book_room', '', '{}')")
await as(BOSS)
await db.query('select ai_connector_main(true)')
await as(HANA, CLAUDE)
await owner("delete from ai_connector_changes where status = 'waiting'")
await one('select ai_connector_change_file($1, $2, $3, $4, $5, $6)', ['book_room', 'hr.rooms', 'normal', {}, { title: 'Book', lines: [] }, line])
await as(BOSS)
check((await one('select ai_connector_activity()')).rows.map(r => [r.tool, r.change]), [['book_room', 'waiting']], 'the Principal reads where each stands, beside the question')
await db.exec('reset role; set role anon')
for (const fn of ['ai_connector_changes_mine()', `ai_connector_change_take('${last}')`, 'ai_connector_main()']) check(await code(`select ${fn}`), '42501', 'a stranger asks nothing')

console.log(`AI connector changes: ${checks} checks passed`)
