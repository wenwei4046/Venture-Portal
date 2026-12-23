// The CRM's day 3 / day 5 follow-up (20261222080000) and its removal (20261223040100, 2026-12-23): put on production's
// bodies and taken off again, twice, the settings reader is the one there was before. No live I/O.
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
const IR = id(11), DC = id(12), BOSS = id(101)
const read = async file => (await readFile(new URL(file, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;
  create table public.comm_sub_departments (id uuid primary key, name text, is_active boolean not null default true);
  create table public.crm_settings (id boolean primary key default true, sub_department_id uuid);
  create table public.crm_sub_settings (sub_department_id uuid primary key, reply_soon_h integer not null default 3, reply_urgent_h integer not null default 6,
    reply_overdue_h integer not null default 9, suggest_template boolean not null default true, auto_assign boolean not null default true,
    push_messages boolean not null default true, reminders boolean not null default true, team_alerts boolean not null default false,
    send_auto_reply boolean not null default true, ft_even boolean not null default false, appt_types jsonb, updated_by uuid,
    updated_at timestamptz not null default now(), crm_director uuid);
  create table public.crm_templates (id uuid primary key default gen_random_uuid(), name text not null, channel text not null default 'whatsapp', body text not null,
    status text not null default 'draft', is_on boolean not null default false, meta_name text, language text not null default 'en',
    parts jsonb not null default '{}', sub_department_id uuid);
  create table public.crm_contacts (id uuid primary key default gen_random_uuid(), channel text not null, account_id text not null, external_id text not null,
    name text, status text, lead_form jsonb, created_at timestamptz not null default now());
  create table public.crm_messages (id uuid primary key default gen_random_uuid(), contact_id uuid not null references public.crm_contacts(id), external_id text,
    direction text not null, kind text not null default 'text', body text, status text, error text, auto boolean not null default false, sent_by uuid,
    sent_at timestamptz not null default now(), created_at timestamptz not null default now());
  create function public.crm_scope() returns uuid language sql stable as $$ select sub_department_id from public.crm_settings where id $$;
  create function public.crm_brand_of(p_account text) returns text language sql immutable as $$ select null::text $$;
  create function public.crm_brand_sub(p_brand text) returns uuid language sql stable as $$ select public.crm_scope() $$;
  create function public.crm_manages() returns boolean language sql stable as $$ select coalesce(current_setting('test.manages', true), '') = 'on' $$;
  create function public.crm_my_role() returns text language sql stable as $$ select 'boss' $$;
  create function public.crm_me() returns uuid language sql stable as $$ select '${BOSS}'::uuid $$;
  create function public.crm_deny(p_what text) returns void language plpgsql as $$ begin raise exception 'You may not %.', p_what using errcode = '42501'; end $$;
  create function public.my_sub_departments(p_area text) returns uuid[] language sql stable as $$
    select coalesce(string_to_array(nullif(current_setting('test.reach', true), ''), ',')::uuid[], '{}') $$;
  insert into public.comm_sub_departments values ('${IR}', 'IR', true), ('${DC}', 'DC', true);
  insert into public.crm_settings values (true, '${IR}');
  insert into public.crm_sub_settings (sub_department_id) values ('${IR}');
`)
await db.exec('set check_function_bodies = off')
await db.exec(await read('./crm-form-template-production.sql'))
await db.exec('set check_function_bodies = on')
await db.exec(await read('../../supabase/migrations/20261130041254_crm_form_template.sql'))
check(await one(`select md5(prosrc) from pg_proc where proname = 'crm_sub_settings_json'`), '52a59fad083f74a52b58cb35407b4f25',
  "crm_sub_settings_json is production's body of 2026-12-11")

await db.exec(await read('../../supabase/migrations/20261211120000_crm_template_groups.sql'))
check(await one(`select md5(prosrc) from pg_proc where proname = 'crm_sub_settings_json'`), '705cb6ee71d8d37d35bcbfa51c7ebe06', "production's body of 2026-12-22")
await db.exec(`
  create table if not exists public.crm_contacts (id uuid primary key default gen_random_uuid());
  alter table public.crm_contacts add column if not exists channel text, add column if not exists account_id text, add column if not exists external_id text,
    add column if not exists name text, add column if not exists status text, add column if not exists lead_form jsonb;
  create table if not exists public.crm_messages (id uuid primary key default gen_random_uuid());
  alter table public.crm_messages add column if not exists contact_id uuid, add column if not exists external_id text, add column if not exists direction text,
    add column if not exists kind text default 'text', add column if not exists body text, add column if not exists status text, add column if not exists error text,
    add column if not exists auto boolean not null default false, add column if not exists sent_by uuid, add column if not exists sent_at timestamptz default now();
  create table public.crm_appointments (id uuid primary key default gen_random_uuid(), contact_id uuid, state text not null default 'booked');`)

const migration = await read('../../supabase/migrations/20261222080000_crm_follow_up_templates.sql')
await db.exec(migration)
const swapped = await one(`select prosrc from pg_proc where proname = 'crm_sub_settings_json'`)
await db.exec(migration)
check(await one(`select prosrc from pg_proc where proname = 'crm_sub_settings_json'`), swapped, 'run twice: the same body')
check([swapped.includes("'templateGroups', s.template_groups"), swapped.split("'followUp'").length - 1], [true, 1], 'followUp swapped in once, the rest kept')

await db.exec(await read('../../supabase/migrations/20261223040100_crm_follow_up_removed.sql'))
await db.exec(await read('../../supabase/migrations/20261223040100_crm_follow_up_removed.sql'))
check(await one(`select md5(prosrc) from pg_proc where proname = 'crm_sub_settings_json'`), '705cb6ee71d8d37d35bcbfa51c7ebe06', 'the settings reader as it was')
check(await one(`select count(*)::int from pg_proc where proname like 'crm%follow_up%'`), 0, 'its functions are gone')
check(await one(`select count(*)::int from information_schema.columns where column_name in ('follow_day', 'follow_up')`), 0, 'and its columns')
console.log(`crm follow-up removed: ${checks} checks passed`)
