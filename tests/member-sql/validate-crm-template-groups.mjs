// Local PostgreSQL regression for 20261211120000 (COLD LEAD TEMPLATES IN CATEGORIES — the owner, 2026-12-11: "我要自行
// 选择这个template 可以放进哪个category"; a template in more than one; salespeople filter by category when sending).
// Production's functions come from crm-form-template-production.sql, then 20261130041254 runs as production ran it, and
// crm_sub_settings_json must then be production's body of 2026-12-11 (md5 52a59fad…) — the one this migration swaps a
// statement into. The migration runs VERBATIM, twice. Under test: the list saved and read back as templateGroups, its
// checks, ids kept / made, a category taken off its templates, another sub-department through _in and its reach, one
// template's ticks (its own sub-department's list only), CRM · Manage, the grants, and the refusal when the body moved.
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

const migration = await read('../../supabase/migrations/20261211120000_crm_template_groups.sql')
await db.exec(migration)
const swapped = await one(`select prosrc from pg_proc where proname = 'crm_sub_settings_json'`)
await db.exec(migration)
check(await one(`select prosrc from pg_proc where proname = 'crm_sub_settings_json'`), swapped, 'run twice: the same body')
check(swapped.split("'templateGroups'").length - 1, 1, 'templateGroups swapped in once')
check(swapped.includes("'formTemplate', s.form_template"), true, 'formTemplate kept')

const as = (reach, manages = true) => db.exec(`select set_config('test.manages', '${manages ? 'on' : ''}', false), set_config('test.reach', '${reach.join(',')}', false), set_config('crm.sub', '', false)`)
await as([IR, DC])

const tpl = async (name, sub) => one(`insert into crm_templates (name, body, status, meta_name, sub_department_id) values ($1, 'Hi', 'approved', $2, $3) returning id`, [name, `crm_${name}`, sub])
const A = await tpl('a', IR), B = await tpl('b', IR), D = await tpl('d', DC)
check(await one(`select group_ids from crm_templates where id = $1`, [A]), [], 'a template starts in no category')

// ── The list ──────────────────────────────────────────────────────────────
const save = v => `select crm_save_template_groups('${JSON.stringify(v).replace(/'/g, "''")}'::jsonb) as r`
let r = (await q(save([{ name: ' Video ad A ' }, { name: 'Promo' }])))[0].r
const list = r.bySub[IR].templateGroups
check(list.map(g => g.name), ['Video ad A', 'Promo'], 'saved trimmed, in order, read back as templateGroups')
check(list.every(g => /^[0-9a-f-]{36}$/.test(g.id)), true, 'each given an id')
const [VA, PR] = list.map(g => g.id)
r = (await q(save([{ id: PR, name: 'Promo Dec' }, { id: VA, name: 'Video ad A' }, { name: 'Image ad' }])))[0].r
check(r.bySub[IR].templateGroups.slice(0, 2), [{ id: PR, name: 'Promo Dec' }, { id: VA, name: 'Video ad A' }], 'ids kept, renamed, reordered')
const IMG = r.bySub[IR].templateGroups[2].id
await refuses(save([{ name: 'x' }, { name: 'X ' }]), '22023', 'the same name twice (any case)')
await refuses(save([{ name: '  ' }]), '22023', 'a blank name')
await refuses(save([{ name: 'y'.repeat(41) }]), '22023', 'a name over 40')
await refuses(save([{ id: 'nope', name: 'x' }]), '22023', 'an id that is no uuid')
await refuses(save([{ id: VA, name: 'x' }, { id: VA, name: 'y' }]), '22023', 'one id twice')
await refuses(save(Array.from({ length: 41 }, (_, i) => ({ name: `g${i}` }))), '22023', 'over 40')
await refuses(`select crm_save_template_groups('{}'::jsonb)`, '22023', 'not a list')
await as([IR, DC], false)
await refuses(save([]), '42501', 'without CRM · Manage')
await as([IR, DC])

// ── One template's ticks ──────────────────────────────────────────────────
const set = (t, g) => `select crm_set_template_groups('${t}', array[${g.map(x => `'${x}'`).join(',')}]::text[]) as r`
check((await q(set(A, [VA, PR, VA])))[0].r, [VA, PR], 'two categories, once each')
check((await q(set(B, [PR])))[0].r, [PR], "B's own, A's untouched")
check(await one(`select group_ids from crm_templates where id = $1`, [A]), [VA, PR], 'A kept')
await refuses(set(D, [VA]), '22023', "a category of another sub-department's list")
await refuses(set(A, ['00000000-0000-4000-8000-000000000999']), '22023', 'a category not on the list')
await refuses(`select crm_set_template_groups('${id(999)}', '{}'::text[])`, '22023', 'a template that is gone')
check((await q(set(A, [])))[0].r, [], 'taken out of every category')
await q(set(A, [VA, IMG]))
await as([IR, DC], false)
await refuses(set(A, []), '42501', 'ticks without CRM · Manage')
await as([IR, DC])

// ── A category taken off the list leaves its templates ────────────────────
await q(save([{ id: VA, name: 'Video ad A' }, { id: IMG, name: 'Image ad' }]))
check(await one(`select group_ids from crm_templates where id = $1`, [A]), [VA, IMG], 'A keeps what is still listed')
check(await one(`select group_ids from crm_templates where id = $1`, [B]), [], 'B loses Promo with the list')

// ── Another sub-department ────────────────────────────────────────────────
r = (await q(`select crm_save_template_groups_in('${DC}', '[{"name":"DC promo"}]'::jsonb) as r`))[0].r
const DCG = r.bySub[DC].templateGroups[0].id
check(r.bySub[DC].templateGroups[0].name, 'DC promo', "DC's own list through _in")
check(r.bySub[IR].templateGroups.length, 2, "IR's list untouched")
await db.exec(`select set_config('crm.sub', '', false)`)
check((await q(set(D, [DCG])))[0].r, [DCG], "DC's template in DC's category (its sub-department's reach)")
await as([IR])
await refuses(`select crm_save_template_groups_in('${DC}', '[]'::jsonb)`, '42501', "a sub-department outside one's CRM reach")
await refuses(set(D, []), '42501', "a template of a sub-department outside one's reach")
await as([IR, DC])
await db.exec(`select crm_save_template_groups_in('${DC}', '[]'::jsonb)`)
check(await one(`select group_ids from crm_templates where id = $1`, [D]), [], "DC's list emptied: its template leaves it")
check(await one(`select group_ids from crm_templates where id = $1`, [A]), [VA, IMG], "IR's templates untouched by DC's list")

// ── Grants ────────────────────────────────────────────────────────────────
for (const fn of ['crm_save_template_groups', 'crm_save_template_groups_in', 'crm_set_template_groups']) {
  check(await one(`select has_function_privilege('authenticated', p.oid, 'execute') from pg_proc p where proname = $1`, [fn]), true, `${fn}: authenticated`)
  check(await one(`select has_function_privilege('anon', p.oid, 'execute') from pg_proc p where proname = $1`, [fn]), false, `${fn}: not anon`)
}

// ── Production's body moved: refused ──────────────────────────────────────
const fresh = new PGlite()
await fresh.exec(`create table public.crm_sub_settings (sub_department_id uuid primary key);
  create table public.crm_templates (id uuid primary key);
  create function public.crm_sub_settings_json() returns jsonb language sql as $$ select '{}'::jsonb $$;`)
try { await fresh.exec(migration); assert.fail('a moved body was not refused') } catch (e) { assert.match(e.message, /changed on production/); checks++ }

console.log(`crm template groups: ${checks} checks passed`)
