// Local PostgreSQL regression for 20261211180000 (COLD LEAD TEMPLATES IN GROUPS; AN AD OFFERS ITS GROUPS FIRST — the
// owner, 2026-12-11). The migration rewrites no live function, so what it calls is stood in for: who manages, who is me,
// the sub-department being written (crm_set_sub / crm_cur_sub as production's: the reach, then crm.sub), audit_register.
// The migration runs VERBATIM, twice. Under test: the group column and its check, a template's group (Manage, empty takes
// it off, too long, gone, another list through _in), an ad's groups (trimmed, each once in the order given, an empty list
// deletes, 20 at most, per sub-department), the read policy (placed in the CRM only), the grants. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refuses = async (sql, code, what, params = []) => {
  try { await db.query(sql, params) } catch (e) { assert.equal(e.code, code, `${what}: ${e.message}`); checks++; return e }
  assert.fail(`${what}: not refused`)
}
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const IR = id(11), DC = id(12), BOSS = id(101)

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;
  create table public.comm_sub_departments (id uuid primary key, name text, is_active boolean not null default true);
  create table public.hr_staff_costs (id uuid primary key);
  create table public.crm_settings (id boolean primary key default true, sub_department_id uuid);
  create table public.crm_templates (id uuid primary key default gen_random_uuid(), name text not null, channel text not null default 'whatsapp',
    body text not null default 'Hi', status text not null default 'approved', is_on boolean not null default true, meta_name text,
    language text not null default 'en', sub_department_id uuid, updated_by uuid, updated_at timestamptz);
  create table public.audit_tables (table_name text primary key, read_keys text[] not null default '{}');

  create function public.crm_scope() returns uuid language sql stable as $$ select sub_department_id from public.crm_settings where id $$;
  create function public.crm_manages() returns boolean language sql stable as $$ select coalesce(current_setting('test.manages', true), '') = 'on' $$;
  create function public.crm_my_role() returns text language sql stable as $$ select nullif(current_setting('test.role', true), '') $$;
  create function public.crm_me() returns uuid language sql stable as $$ select '${BOSS}'::uuid $$;
  create function public.crm_deny(p_what text) returns void language plpgsql as $$ begin raise exception 'You may not %.', p_what using errcode = '42501'; end $$;
  create function public.my_sub_departments(p_area text) returns uuid[] language sql stable as $$
    select coalesce(string_to_array(nullif(current_setting('test.reach', true), ''), ',')::uuid[], '{}') $$;
  -- As production's (mig 20261124210000): Manage, an active sub-department in one's CRM reach, then crm.sub.
  create function public.crm_set_sub(p_sub uuid) returns void language plpgsql as $$ begin
    if not crm_manages() then perform crm_deny('change the CRM'); end if;
    if not exists (select 1 from comm_sub_departments where id = p_sub and is_active) or not (p_sub = any (my_sub_departments('crm'))) then
      raise exception 'Not your sub-department.' using errcode = '42501'; end if;
    perform set_config('crm.sub', p_sub::text, true);
  end $$;
  create function public.crm_cur_sub() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('crm.sub', true), '')::uuid, public.crm_scope()) $$;
  create function public.audit_register(p_table text, p_label text, p_area text, p_read_keys text[], p_mode text,
    p_keys text[] default null, p_labels text[] default null) returns void language sql as $$
    insert into public.audit_tables values (p_table, p_read_keys) on conflict (table_name) do nothing $$;

  insert into public.comm_sub_departments values ('${IR}', 'IR', true), ('${DC}', 'DC', true);
  insert into public.hr_staff_costs values ('${BOSS}');
  insert into public.crm_settings values (true, '${IR}');
`)

const migration = (await readFile(new URL('../../supabase/migrations/20261211180000_crm_template_groups.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(migration)
await db.exec(migration) // again: every part is if-not-exists or create-or-replace
check(await one(`select count(*)::int from pg_constraint where conname = 'crm_templates_grp_check'`), 1, 'run twice: one check')
check(await one(`select read_keys from audit_tables where table_name = 'crm_ad_template_groups'`), ['crm_manage', 'revenue'], 'audited, crm_manage reads it')

const as = (reach, manages = true) => db.exec(`select set_config('test.manages', '${manages ? 'on' : ''}', false),
  set_config('test.reach', '${reach.join(',')}', false), set_config('crm.sub', '', false)`)
await as([IR, DC])

const tpl = async (name, sub) => one(`insert into crm_templates (name, sub_department_id) values ($1, $2) returning id`, [name, sub])
const HI = await tpl('hi', IR), VIDEO = await tpl('video', IR), DC_T = await tpl('dc', DC)

// ── A template's group ───────────────────────────────────────────────────
check(await one(`select crm_template_group($1, '  Opening  ')`, [HI]), 'Opening', 'trimmed and kept')
check((await q(`select grp, updated_by from crm_templates where id = $1`, [HI]))[0], { grp: 'Opening', updated_by: BOSS }, 'on the row, by whom')
check(await one(`select crm_template_group($1, '   ')`, [HI]), null, 'blank takes it off')
check(await one(`select grp from crm_templates where id = $1`, [HI]), null, 'off')
await refuses(`select crm_template_group($1, $2)`, '22023', 'longer than 40', [HI, 'x'.repeat(41)])
await refuses(`select crm_template_group($1, 'A')`, 'P0002', 'a template gone', [id(999)])
await refuses(`update crm_templates set grp = ' ' where id = $1`, '23514', 'the column refuses blank', [HI])
await as([IR, DC], false)
await refuses(`select crm_template_group($1, 'A')`, '42501', 'without CRM · Manage', [HI])
await as([IR, DC])
check(await one(`select crm_template_group_in($1, $2, 'DC calls')`, [DC, DC_T]), 'DC calls', "DC's template through _in")
await refuses(`select crm_template_group_in($1, $2, 'X')`, '22023', "IR's template on DC's list", [DC, VIDEO])
await as([IR])
await refuses(`select crm_template_group_in($1, $2, 'X')`, '42501', "a sub-department outside one's reach", [DC, DC_T])
await as([IR, DC])

// ── An ad's groups ───────────────────────────────────────────────────────
const save = (ad, groups) => one(`select crm_save_ad_groups($1, $2::text[])`, [ad, groups])
check(await save('ad1', [' Video ', 'Opening', 'Video', '', null]), ['Video', 'Opening'], 'trimmed, each once, in the order given, blanks dropped')
check((await q(`select sub_department_id::text as s, ad_source_id as a, groups, updated_by from crm_ad_template_groups`))[0],
  { s: IR, a: 'ad1', groups: ['Video', 'Opening'], updated_by: BOSS }, "on IR's list (the CRM's own)")
check(await save('ad1', ['Follow up']), ['Follow up'], 'saved again: replaced')
check(await one(`select count(*)::int from crm_ad_template_groups`), 1, 'one row an ad')
check(await save('ad1', []), [], 'an empty list')
check(await one(`select count(*)::int from crm_ad_template_groups`), 0, '… takes the row off')
await refuses(`select crm_save_ad_groups('', '{A}')`, '22023', 'no ad')
await refuses(`select crm_save_ad_groups('ad1', $1::text[])`, '22023', 'a group longer than 40', [['x'.repeat(41)]])
await refuses(`select crm_save_ad_groups('ad1', $1::text[])`, '22023', 'more than 20', [Array.from({ length: 21 }, (_, i) => `g${i}`)])
check((await save("ad1", Array.from({ length: 20 }, (_, i) => `g${i}`))).length, 20, '20 is fine')
check(await one(`select crm_save_ad_groups_in($1, 'ad1', '{DC calls}')`, [DC]), ['DC calls'], "DC's own row for the same ad")
check(await q(`select sub_department_id::text as s, cardinality(groups) as n from crm_ad_template_groups order by 1`),
  [{ s: IR, n: 20 }, { s: DC, n: 1 }], 'the same ad on two lists, apart')
await as([IR, DC], false)
await refuses(`select crm_save_ad_groups('ad1', '{A}')`, '42501', 'without CRM · Manage')
await refuses(`select crm_save_ad_groups_in($1, 'ad1', '{A}')`, '42501', '_in without CRM · Manage', [DC])
await as([IR, DC])

// ── Who reads it ─────────────────────────────────────────────────────────
await db.exec(`grant usage on schema public to authenticated; grant execute on function public.crm_my_role() to authenticated`)
const readAs = async role => {
  await db.exec(`select set_config('test.role', '${role}', false)`)
  await db.exec('set role authenticated')
  try { return await one(`select count(*)::int from crm_ad_template_groups`) } finally { await db.exec('reset role') }
}
check(await readAs('rs'), 2, 'anybody placed in the CRM reads it')
check(await readAs(''), 0, 'nobody else')
await db.exec('set role authenticated')
await refuses(`insert into crm_ad_template_groups (sub_department_id, ad_source_id) values ('${IR}', 'x')`, '42501', 'no write straight to the table')
await db.exec('reset role')

// ── Grants ───────────────────────────────────────────────────────────────
for (const fn of ['crm_template_group', 'crm_template_group_in', 'crm_save_ad_groups', 'crm_save_ad_groups_in']) {
  const f = (await q(`select prosecdef, coalesce(proacl::text, '') as acl from pg_proc where proname = $1`, [fn]))[0]
  check(f.prosecdef && /authenticated=X/.test(f.acl) && /service_role=X/.test(f.acl) && !/(^|[{,])anon=/.test(f.acl) && !/(^|[{,])=X/.test(f.acl), true,
    `${fn}: DEFINER, authenticated and service_role, not anon or PUBLIC`)
}

console.log(`crm template groups: ${checks} checks passed`)
