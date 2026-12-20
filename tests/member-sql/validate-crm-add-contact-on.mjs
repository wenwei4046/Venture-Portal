// Local PostgreSQL regression for 20261210230000 (ADD CUSTOMER KEEPS THE VIEW'S NUMBER — 2026-12-10: PETER added a
// customer in IR's view right after a DC lead came in, and crm_add_contact kept it on DC's number, the newest customer's;
// IR's list never showed it, and each try again answered that DC customer). The migration runs VERBATIM, twice, over
// stand-ins for what its body calls. Under test: the view's number wins over the newest customer's, no number keeps the
// old pick, a number that is no brand's WhatsApp number or a brand the caller does not hold is refused, the same phone on
// the same number answers its customer, the same phone on the other brand's number is a customer of its own, and the
// grants. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refuses = async (sql, code, what) => {
  try { await db.query(sql) } catch (e) { assert.equal(e.code, code, `${what}: ${e.message}`); checks++; return e }
  assert.fail(`${what}: not refused`)
}
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const PETER = id(101)
const CONTS_NO = '1438056256053876', DC_NO = '1422533724269131', DC_PAGE = '478652958664343'

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;
  -- The columns crm_add_contact_on touches, as production has them.
  create table public.crm_contacts (id uuid primary key default gen_random_uuid(), channel text not null, account_id text not null, external_id text not null,
    name text, phone text, status text, assigned_to uuid, team_id text, assigned_at timestamptz, assigned_by uuid, created_at timestamptz not null default now());

  -- Stand-ins: who calls, what they may, which brand a number is, which brands they hold.
  create function public.crm_me() returns uuid language sql stable as $$ select '${PETER}'::uuid $$;
  create function public.crm_can(p_action text, p_reach text) returns boolean language sql stable as $$ select true $$;
  create function public.crm_manages() returns boolean language sql stable as $$ select false $$;
  create function public.crm_team_of(p_who uuid) returns text language sql stable as $$ select 'team-peter' $$;
  create function public.crm_deny(p_what text) returns void language plpgsql as $$ begin raise exception 'You may not %.', p_what using errcode = '42501'; end $$;
  create function public.crm_follow_account_line(p_account text) returns void language plpgsql as $$ begin perform set_config('test.line', p_account, false); end $$;
  create function public.crm_brand_of(p_account text) returns text language sql immutable as $$
    select case p_account when '${CONTS_NO}' then 'conts' when '${DC_NO}' then 'dc' when '${DC_PAGE}' then 'dc' end $$;
  create function public.crm_my_brands() returns text[] language sql stable as $$
    select coalesce(string_to_array(nullif(current_setting('test.brands', true), ''), ','), array['conts', 'dc']) $$;

  -- An IR customer this morning, then a DC lead at 13:41 MYT: DC's number is the newest.
  insert into public.crm_contacts (channel, account_id, external_id, name, created_at) values
    ('whatsapp', '${CONTS_NO}', '60111111111', 'IR customer', '2026-12-10 03:32:19+00'),
    ('whatsapp', '${DC_NO}', '60122222222', 'JP', '2026-12-10 05:41:33+00');
`)
const migration = (await readFile(new URL('../../supabase/migrations/20261210230000_crm_add_contact_on_view.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(migration)
await db.exec(migration) // runs again without harm
const add = (name, phone, account) => one(`select public.crm_add_contact_on($1, $2, null, $3)`, [name, phone, account])
const row = cid => q(`select account_id, external_id, name, phone, status, assigned_to, team_id, assigned_by from public.crm_contacts where id = $1`, [cid]).then(r => r[0])

// IR's view: The Conts' number, though DC's had the newest customer.
const ir = await add('peter', '011-2885 8819', CONTS_NO)
check(await row(ir), { account_id: CONTS_NO, external_id: '601128858819', name: 'peter', phone: '+601128858819', status: 'new', assigned_to: PETER, team_id: 'team-peter', assigned_by: PETER }, 'IR view → The Conts\' number')
check(await one(`select current_setting('test.line', true)`), CONTS_NO, 'the line follows the number it went on')
// Again in IR's view: the same customer, not a second.
check(await add('peter again', '0112885 8819', CONTS_NO), ir, 'the same phone on the same number answers its customer')
check(await one(`select count(*)::int from public.crm_contacts where external_id = '601128858819'`), 1, 'no second IR customer')
// In DC's view the same phone is DC's customer of its own.
const dc = await add('peter', '011-2885 8819', DC_NO)
assert.notEqual(dc, ir); checks++
check((await row(dc)).account_id, DC_NO, 'DC view → Dream Crafter\'s number')
// No view (null or blank): the old pick, the newest WhatsApp customer's number.
await db.exec(`update public.crm_contacts set created_at = '2026-12-10 01:00+00' where external_id = '601128858819'`)
check((await row(await add('no view', '0133333333', null))).account_id, DC_NO, 'no number → the newest customer\'s')
check((await row(await add('blank', '0144444444', '  '))).account_id, DC_NO, 'a blank number is no number')
// Refused: a number that is no brand's WhatsApp number, and a brand the caller does not hold.
await refuses(`select public.crm_add_contact_on('x', '0155555555', null, '999')`, '22023', 'an unknown number')
await refuses(`select public.crm_add_contact_on('x', '0155555555', null, 'abc')`, '22023', 'not a number id')
await refuses(`select public.crm_add_contact_on('x', '0155555555', null, '${DC_PAGE}')`, '22023', 'a Messenger Page is no WhatsApp number')
await db.exec(`set test.brands = 'conts'`)
await refuses(`select public.crm_add_contact_on('x', '0155555555', null, '${DC_NO}')`, '42501', 'a brand the caller does not hold')
check((await row(await add('ok', '0155555555', CONTS_NO))).account_id, CONTS_NO, 'a brand the caller holds')
await db.exec(`reset test.brands`)
// The rest of crm_add_contact's checks stand.
await refuses(`select public.crm_add_contact_on('  ', '0155555555', null, '${CONTS_NO}')`, '22023', 'a name')
await refuses(`select public.crm_add_contact_on('x', '01', null, '${CONTS_NO}')`, '22023', 'a phone')
await refuses(`select public.crm_add_contact_on('x', '0166666666', '${id(102)}', '${CONTS_NO}')`, '42501', 'giving away needs CRM · Manage')
// Grants: signed-in sessions, never anon or PUBLIC.
check(await one(`select has_function_privilege('authenticated', 'public.crm_add_contact_on(text, text, uuid, text)', 'execute')`), true, 'authenticated may call it')
check(await one(`select has_function_privilege('anon', 'public.crm_add_contact_on(text, text, uuid, text)', 'execute')`), false, 'anon may not')
check(await one(`select prosecdef from pg_proc where proname = 'crm_add_contact_on'`), true, 'SECURITY DEFINER')

console.log(`validate-crm-add-contact-on: ${checks} checks passed`)
