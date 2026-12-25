// What people's AIs asked, 20261225200000 (2026-12-25), run VERBATIM on a local PostgreSQL after the connector's two earlier
// migrations: a question is written down under an AI app's key alone, how it came out once and by its own person, and who
// may read it back. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
// A Windows checkout's line ends are not the migration's.
const sql = async name => (await readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8')).replace(/\r/g, '')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [BOSS, HR, SELLER] = [1, 2, 3].map(id)
const [WEB, APP, OLD_APP] = [11, 12, 13].map(id)
const [CLAUDE, NEVER_CAME] = [21, 22].map(id)

async function as(user, client) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [user ?? '', user ? JSON.stringify({ sub: user, ...(client ? { client_id: client } : {}) }) : ''])
  await db.exec('set role authenticated')
}
const one = async (text, args = []) => Object.values((await db.query(text, args)).rows[0])[0]
const code = async (text, args = []) => { try { await db.query(text, args); return null } catch (e) { return e.code } }
const owner = async (text, args = []) => { await db.exec('reset role'); const v = await one(text, args); await db.exec('set role authenticated'); return v }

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
  create function audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text default 'all', p_keys text[] default '{}') returns void language sql as $$ select $$;
  create function has_perm(p_key text) returns boolean language plpgsql stable security definer as $$ begin return (select p_key = any(keys) from public.users where id = auth.uid()); end $$;
  create function has_any_action(p text[]) returns boolean language plpgsql stable security definer as $$ begin return (select acts && p from public.users where id = auth.uid()); end $$;
  create function current_permissions() returns text[] language plpgsql stable security definer as $$ begin return (select keys from public.users where id = auth.uid()); end $$;
  create function current_actions() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  create function current_tabs() returns jsonb language sql stable as $$ select null::jsonb $$;
  create function current_sensitive_fields() returns text[] language plpgsql stable security definer as $$ begin return (select case role when 'hr' then array['bank', 'nric'] else '{}'::text[] end from public.users where id = auth.uid()); end $$;
  create function my_sub_department_reach() returns jsonb language plpgsql stable security definer as $$ begin return (select jsonb_build_object('crm', jsonb_build_array(id)) from public.users where id = auth.uid()); end $$;
  insert into users values
    ('${BOSS}', 'Boss', 'b@x', 'principal', true, null, '{view_switch,settings}', '{settings.view,settings.manage}'),
    ('${HR}', 'Hana', 'h@x', 'hr', true, null, '{hr_costing}', '{hr_costing.view}'),
    ('${SELLER}', 'Sam', 's@x', 'revenue_member', true, null, '{member_portal}', '{revenue_app.view}');
  insert into auth.oauth_clients values ('${CLAUDE}', 'Claude'), ('${NEVER_CAME}', 'Claude');
  insert into auth.oauth_consents (user_id, client_id) values ('${HR}', '${CLAUDE}'), ('${HR}', '${NEVER_CAME}');
  insert into auth.sessions values ('${WEB}', '${HR}', null, now(), null), ('${APP}', '${HR}', '${CLAUDE}', '2026-12-24T01:00:00Z', null);
`)
await db.exec(await sql('20261224090000_ai_connector_catalogue.sql'))
await db.exec(await sql('20261224200000_ai_connector_access.sql'))
const migration = await sql('20261225200000_ai_connector_activity.sql')
await db.exec(migration)
await db.exec(migration)

// ── Writing it down ──
await as(BOSS)
await db.query('select ai_connector_set($1, true)', [HR])
await as(HR)
check(await code(`select ai_connector_asked('whoami', '', '{}')`), '42501', "a browser's own session writes no AI question")
await as(SELLER, CLAUDE)
check(await code(`select ai_connector_asked('whoami', '', '{}')`), '42501', 'nor somebody nobody let in, whatever the key')
await as(HR, CLAUDE)
const first = await one(`select ai_connector_asked('payroll_month', '', '{"month":"2026-11"}')`)
await db.exec('reset role')
check((await db.query('select user_id, user_email, resource_type, resource_id, action, metadata from access_log where id = $1', [first])).rows[0],
  { user_id: HR, user_email: 'h@x', resource_type: 'ai_connector', resource_id: '', action: 'payroll_month', metadata: { client_id: CLAUDE, args: '{"month":"2026-11"}' } },
  'the person, the tool, what it was given, and the app the key is of')

// ── How it came out ──
await as(BOSS, CLAUDE)
await db.query(`select ai_connector_answered($1, 'ok', 5, 120, null)`, [first])
check(await owner(`select metadata ? 'outcome' from access_log where id = $1`, [first]), false, "nobody answers for somebody else's question")
await as(HR, CLAUDE)
check(await code(`select ai_connector_answered($1, 'perfect', 5, 120, null)`, [first]), '22023', 'only the four outcomes')
await db.query(`select ai_connector_answered($1, 'ok', 5, 120, null)`, [first])
await db.query(`select ai_connector_answered($1, 'failed', null, 1, 'again')`, [first])
check(await owner(`select metadata - 'client_id' - 'args' from access_log where id = $1`, [first]), { outcome: 'ok', rows: 5, ms: 120 }, 'once, and what says nothing is left out')
const none = await one(`select ai_connector_asked('find_data', 'cash flow', '{"query":"cash flow"}')`)
await db.query(`select ai_connector_answered($1, 'empty', 0, 30, null)`, [none])
const shut = await one(`select ai_connector_asked('read_table', 'loans', '{"table":"loans"}')`)
await db.query(`select ai_connector_answered($1, 'refused', null, 12, 'There is no table loans.')`, [shut])
await db.exec('reset role')
const [older] = (await db.query(`insert into access_log (user_id, resource_type, resource_id, action, metadata, created_at)
  values ('${HR}', 'ai_connector', '', 'whoami', '{"client_id":"${CLAUDE}","args":"{}"}', now() - interval '20 days') returning id`)).rows
await as(HR, CLAUDE)
await db.query(`select ai_connector_answered($1, 'ok', null, null, null)`, [older.id])
check(await owner(`select metadata ? 'outcome' from access_log where id = $1`, [older.id]), false, 'not one of long ago')
await db.exec(`reset role; insert into access_log (user_id, resource_type, resource_id, action) values ('${HR}', 'page', '/dashboard', 'view')`)

// ── Its turn: four of one person's at a time, eight of everybody's ──
await db.exec('begin')
const four = []
for (let i = 0; i < 4; i++) four.push(await one(`select ai_connector_asked('whoami', '', '{}')`))
check(await (async () => { await db.exec('savepoint s'); const c = await code(`select ai_connector_asked('whoami', '', '{}')`); await db.exec('rollback to s'); return c })(), 'PT429', 'the fifth waits')
await as(BOSS, CLAUDE)
check(typeof (await one(`select ai_connector_asked('whoami', '', '{}')`)), 'string', 'somebody else’s does not wait for hers')
await as(HR, CLAUDE)
await db.query(`select ai_connector_answered($1, 'ok', null, 1, null)`, [four[0]])
check(typeof (await one(`select ai_connector_asked('whoami', '', '{}')`)), 'string', 'one answered, the next goes')
await db.exec(`reset role; insert into access_log (user_id, resource_type, action) select '${SELLER}', 'ai_connector', 'whoami' from generate_series(1, 4)`)
await as(BOSS, CLAUDE)
check(await code(`select ai_connector_asked('whoami', '', '{}')`), 'PT429', 'eight of everybody’s: all wait')
await db.exec('rollback')

// ── Reading it back ──
for (const who of [HR, SELLER]) {
  await as(who)
  check(await code('select ai_connector_activity()'), '42501', 'not open to them')
  check(await code('select ai_connector_usage(now())'), '42501', 'nor how often')
  check(await code('select ai_connector_persons()'), '42501', 'nor what anybody opens')
}
await as(BOSS)
const act = async (args = '') => one(`select ai_connector_activity(${args})`)
const all = await act()
check([all.more, all.rows.map(r => [r.tool, r.subject, r.outcome])],
  [false, [['read_table', 'loans', 'refused'], ['find_data', 'cash flow', 'empty'], ['payroll_month', null, 'ok'], ['whoami', null, null]]],
  'the AIs’ questions and no page view, newest first')
check(all.rows[0], { ...all.rows[0], user_id: HR, person: 'Hana', args: '{"table":"loans"}', note: 'There is no table loans.', ms: 12, rows: null }, 'with the words the AI was told')
check((await act(`p_outcome => 'unanswered'`)).rows.map(r => r.tool), ['read_table', 'find_data'], 'those that got no answer')
check((await act(`p_search => 'CASH'`)).rows.map(r => r.tool), ['find_data'], 'by a word')
check((await act(`p_search => 'Payroll month'`)).rows.map(r => r.tool), ['payroll_month'], 'a tool by its title')
check((await act(`p_user => '${SELLER}'`)).rows, [], 'one person’s')
check((await act(`p_from => (now() at time zone 'Asia/Kuala_Lumpur')::date`)).rows.length, 3, "today, by the office's day")
check((await act(`p_to => ((now() at time zone 'Asia/Kuala_Lumpur')::date - 1)`)).rows.map(r => r.tool), ['whoami'], 'until yesterday')

// Four asked in one moment: a page ends among them, and the next goes on where it stopped.
await db.exec(`reset role; insert into access_log (user_id, resource_type, action, metadata, created_at) select '${HR}', 'ai_connector', 'burst', '{}', '2026-12-01T00:00:00Z' from generate_series(1, 4)`)
await as(BOSS)
const page1 = await act(`p_tool => 'burst', p_limit => 3`)
const last = page1.rows.at(-1)
const page2 = await act(`p_tool => 'burst', p_limit => 3, p_before => '${last.at}', p_before_id => '${last.id}'`)
check([page1.more, page1.rows.length, page2.more, page2.rows.length, new Set([...page1.rows, ...page2.rows].map(r => r.id)).size], [true, 3, false, 1, 4], 'each once')

check((await one(`select ai_connector_usage(now() - interval '1 day')`)).map(r => [r.user_id, r.tool, r.subject, r.asked]).sort(),
  [[HR, 'find_data', null, 1], [HR, 'payroll_month', null, 1], [HR, 'read_table', 'loans', 1]], 'how often each was asked')

// Who is let in, each answered as THEM: what a tool's own gate asks is here too.
check((await one('select ai_connector_persons()')).map(p => [p.id, p.kind, p.permissions, p.sensitive, p.reach]),
  [[BOSS, 'principal', ['view_switch', 'settings'], [], { crm: [BOSS] }], [HR, 'hr', ['hr_costing'], ['bank', 'nric'], { crm: [HR] }]], 'the two let in, and nobody else')
check(await one('select auth.uid()'), BOSS, 'and the reader is still themselves')

const hana = (await one('select ai_connector_people()')).find(p => p.id === HR)
check(hana.apps.map(a => [a.name, a.since.slice(0, 10), a.last_asked !== null]), [['Claude', '2026-12-24', true]], 'the app signed in, not a consent whose app never came')
check([hana.asked_today, hana.asked_week, hana.asked_total >= 8, hana.unanswered_week], [3, 3, true, 2], "today's, the week's, and the ones without an answer")
await db.query('select ai_connector_disconnect($1)', [HR])
check((await one('select ai_connector_people()')).find(p => p.id === HR).apps, [], 'signed out: no app')
await db.exec('reset role; set role anon')
for (const text of [`select ai_connector_asked('whoami', '', '{}')`, `select ai_connector_answered('${first}', 'ok')`, 'select ai_connector_activity()', 'select ai_connector_people()', 'select ai_connector_persons()', 'select ai_connector_usage(now())'])
  check(await code(text), '42501', 'a stranger, nothing')

console.log(`AI connector activity: ${checks} checks passed`)
