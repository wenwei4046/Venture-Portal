// The AI connector per person, 20261224200000 (2026-12-24), run VERBATIM on a local PostgreSQL after the catalogue's own
// migration: who is let in, whose pages are off, what a block and a disconnect take away, and who may do either. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
// A Windows checkout's line ends are not the migration's.
const sql = async name => (await readFile(new URL(`../../supabase/migrations/${name}`, import.meta.url), 'utf8')).replace(/\r/g, '')
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [BOSS, HR, SELLER, GONE] = [1, 2, 3, 4].map(id)
const [S_WEB, S_APP] = [11, 12].map(id)
const CLIENT = id(21)

async function as(user, session) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)", [user ?? '', user ? JSON.stringify({ sub: user, ...(session ? { session_id: session } : {}) }) : ''])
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
  create table auth.sessions (id uuid primary key, user_id uuid, oauth_client_id uuid);
  create table users (id uuid primary key, name text, email text, is_active boolean, department_id uuid, keys text[], acts text[]);
  create table departments (id uuid, name text); create table titles (id uuid, name text);
  create table hr_staff_costs (user_id uuid, employee_name text, title_id uuid, department_id uuid);
  create table access_log (user_id uuid, resource_type text, created_at timestamptz default now());
  create table comm_sub_departments (id uuid, is_active boolean); insert into comm_sub_departments values ('${id(31)}', true), ('${id(32)}', true), ('${id(33)}', false);
  create table permission_page_tabs (page text, tab_id text, primary key (page, tab_id));
  create function audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text default 'all', p_keys text[] default '{}') returns void language sql as $$ select $$;
  create function has_perm(p_key text) returns boolean language plpgsql stable security definer as $$ begin return (select p_key = any(keys) from public.users where id = auth.uid()); end $$;
  create function has_any_action(p text[]) returns boolean language plpgsql stable security definer as $$ begin return (select acts && p from public.users where id = auth.uid()); end $$;
  create function current_permissions() returns text[] language plpgsql stable security definer as $$ begin return (select keys from public.users where id = auth.uid()); end $$;
  create function current_actions() returns jsonb language plpgsql stable security definer as $$ begin return (select jsonb_object_agg(a, 'all') from public.users, unnest(acts) a where id = auth.uid()); end $$;
  create function current_tabs() returns jsonb language sql stable as $$ select null::jsonb $$;
  create function my_sub_department_reach() returns jsonb language sql stable as $$ select '{"comm_cal": ["${id(31)}", "${id(32)}"], "rules": ["${id(31)}"]}'::jsonb $$;
  insert into users values
    ('${BOSS}', 'Boss', 'b@x', true, null, '{view_switch,settings}', '{settings.view,settings.manage}'),
    ('${HR}', 'Hana', 'h@x', true, null, '{hr_costing}', '{hr_costing.view}'),
    ('${SELLER}', 'Sam', 's@x', true, null, '{member_portal}', '{revenue_app.view}'),
    ('${GONE}', 'Gone', 'g@x', false, null, '{view_switch}', '{}');
`)
await db.exec(await sql('20261224090000_ai_connector_catalogue.sql'))
const migration = await sql('20261224200000_ai_connector_access.sql')
await db.exec(migration)
await db.exec(migration)
// Each tool on or off for everybody (2026-12-26).
const switches = await sql('20261226020000_ai_connector_tools_off.sql')
await db.exec(switches)
await db.exec(switches)

const mine = () => one('select ai_connector_mine()')
await as(BOSS)
check((await mine()).allowed, true, 'Ultimate full access is let in with nothing said')
check((await mine()).whole, ['comm_cal'], 'the areas whose every active sub-department is reached, and no other')
await as(HR)
check(await mine(), { allowed: false, connected: true, off: [], tools_off: [], whole: ['comm_cal'] }, 'nobody else is')
check(await code('select ai_connector_catalogue()'), '42501', 'nor reads the catalogue')
await as(GONE)
check((await mine()).allowed, false, 'a closed account is not, whatever it held')

for (const [who, name] of [[HR, 'HR'], [SELLER, 'a seller']]) {
  await as(who)
  check(await code('select ai_connector_people()'), '42501', `${name} does not see the page`)
  check(await code('select ai_connector_person($1)', [BOSS]), '42501', `nor the Principal's pages`)
  check(await code('select ai_connector_set($1, true)', [who]), '42501', 'nor lets themselves in')
  check(await code('select ai_connector_disconnect($1)', [BOSS]), '42501', 'nor signs anybody out')
  check(await code('select ai_connector_default($1)', [BOSS]), '42501', 'nor asks the helper')
  check(await code('select * from ai_connector_access'), '42501', 'nor reads the table')
  check(await code('select ai_connector_tools()'), '42501', 'nor asks which tools are off')
  check(await code("select ai_connector_tools('{read_table}')"), '42501', 'nor turns one off')
  check(await code('select * from ai_connector_switch'), '42501', 'nor reads where that is kept')
}

await as(BOSS)
await db.query('select ai_connector_set($1, true)', [HR])
await as(HR)
check((await mine()).allowed, true, 'allowed')
check(await code('select ai_connector_catalogue()'), null, 'and the catalogue opens')

// Two people close different pages from the same screen: both stay closed.
await as(BOSS)
await db.query("select ai_connector_set($1, null, '{hr.payroll}')", [HR])
await db.query("select ai_connector_set($1, null, '{hr.people,hr.payment}')", [HR])
await db.query("select ai_connector_set($1, null, '{}', '{hr.payment}')", [HR])
await db.query("select ai_connector_set($1, null, '{fin.fund_in}')", [BOSS])
check(await code("select ai_connector_set($1, null, '{x;y}')", [HR]), '22023', 'only tabs')
check(await code('select ai_connector_set($1, true)', [GONE]), 'P0002', 'nobody closed')
await as(HR)
check((await mine()).off, ['hr.payroll', 'hr.people'], 'what was taken off, less what was given back')
await as(BOSS)
check([(await mine()).allowed, (await mine()).off], [true, ['fin.fund_in']], 'closing one page keeps an undecided account as it was')

const person = await one('select ai_connector_person($1)', [HR])
check([person.permissions, person.actions, person.off], [['hr_costing'], { 'hr_costing.view': 'all' }, ['hr.payroll', 'hr.people']], 'a person is answered as themselves')
check(await one('select auth.uid()'), BOSS, 'and the caller is the caller again')

// A tool off is off for everybody's AI. Two people turn different ones from the same screen: both stay.
check(await one('select ai_connector_tools()'), [], 'every tool is on to begin with')
await db.query("select ai_connector_tools('{read_table,payroll_month}')")
check(await one("select ai_connector_tools('{payroll_month}', '{read_table}')"), ['payroll_month'], 'off, less what was turned on again')
check(await code("select ai_connector_tools('{x;y}')"), '22023', 'only names')
check(await code('select ai_connector_tools(array[null]::text[])'), '22023', 'and no blank')
for (const who of [HR, BOSS]) { await as(who); check((await mine()).tools_off, ['payroll_month'], 'everybody’s AI is told') }
check(await owner('select updated_by from ai_connector_switch'), BOSS, 'and who did it is kept')

// Connected on the web and through an app.
await db.exec('reset role')
await db.exec(`
  insert into auth.oauth_clients values ('${CLIENT}', 'Claude');
  insert into auth.oauth_consents (user_id, client_id) values ('${HR}', '${CLIENT}');
  insert into auth.sessions values ('${S_WEB}', '${HR}', null), ('${S_APP}', '${HR}', '${CLIENT}');
  insert into access_log values ('${HR}', 'ai_connector', now()), ('${HR}', 'ai_connector', now() - interval '20 days'), ('${HR}', 'page', now());
`)
await as(BOSS)
const row = (await one('select ai_connector_people()')).find(p => p.id === HR)
check([row.allowed, row.decided, row.apps.map(a => a.name), row.asked_week], [true, true, ['Claude'], 1], 'the page shows the link and its week')
check((await one('select ai_connector_people()')).map(p => [p.name, p.allowed]), [['Boss', true], ['Hana', true], ['Sam', false]], 'everybody active, in or not')
await as(HR, S_APP)
check((await mine()).connected, true, 'a live key')

await as(BOSS)
await db.query('select ai_connector_disconnect($1)', [HR])
await as(HR, S_APP)
check([(await mine()).allowed, (await mine()).connected], [true, false], 'disconnected: the key stops at once, and they may connect again')
check(await owner('select array_agg(id) from auth.sessions'), [S_WEB], 'they stay signed in to the portal')

await db.exec('reset role')
await db.exec(`insert into auth.oauth_consents (user_id, client_id) values ('${HR}', '${CLIENT}'); insert into auth.sessions values ('${S_APP}', '${HR}', '${CLIENT}')`)
await as(BOSS)
await db.query('select ai_connector_set($1, false)', [HR])
await as(HR, S_APP)
check(await mine(), { allowed: false, connected: false, off: ['hr.payroll', 'hr.people'], tools_off: ['payroll_month'], whole: ['comm_cal'] }, 'blocked: out, signed out, and the pages remembered')
check(await owner('select count(*)::int from auth.oauth_consents where revoked_at is null'), 0, 'no link left')
await db.exec('reset role; set role anon')
check(await code('select ai_connector_mine()'), '42501', 'a stranger asks nothing')
check(await code('select ai_connector_tools()'), '42501', 'of the tools neither')

console.log(`AI connector access: ${checks} checks passed`)
