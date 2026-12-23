// Local PostgreSQL regression for 20261223150000 (2026-12-23, "AFTER APPT MEET CUSTOMER APP CANT PICK WON"). The CRM's
// migrations run VERBATIM, then the fix, twice. Under test: a visit marked Follow up may still become Won — with its amount and
// both files — and nothing else may be marked twice. No live I/O.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { CRM_PERMISSION_STANDIN } from './crm-permission-standin.mjs'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;
  create schema if not exists auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  create table public.users (id uuid primary key, is_active boolean not null default true, role text);
  create table public.titles (id uuid primary key, name text);
  create table public.hr_staff_costs (
    id uuid primary key, employee_name text, user_id uuid references public.users(id),
    title_id uuid references public.titles(id), reports_to uuid references public.hr_staff_costs(id), status text not null default 'active');
  grant usage on schema public to anon, authenticated, service_role;
  create function public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text default 'all',
    p_keys text[] default '{}', p_labels text[] default '{}', p_ignore text[] default '{}', p_omit text[] default '{}',
    p_diff boolean default false, p_salary text[] default '{}', p_nric text[] default '{}', p_bank text[] default '{}',
    p_needs text default null, p_actor_column text default null, p_reason text default null)
  returns text language sql as $$ select p_mode $$;
`)
// The CRM asks the permission matrix (20261010030000): each person holds their role's seeded cells.
await db.exec(CRM_PERMISSION_STANDIN)
const dir = new URL('../../supabase/migrations/', import.meta.url)
for (const file of (await readdir(dir)).filter(f => /^20261(00[2-9]|01\d)\d+_crm_.*\.sql$/.test(f)).sort()) {
  await db.exec((await readFile(new URL(file, dir), 'utf8')).replace(/\r\n/g, '\n'))
}

const id = (prefix, who) => {
  const hex = Buffer.from(`${prefix}-${who}`).toString('hex').padEnd(32, '0').slice(0, 32)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}
for (const role of ['boss', 'hod', 'tl', 'rs']) {
  await q(`insert into titles values ($1, $2)`, [id('t', role), role])
  await q(`insert into crm_role_map (title_id, crm_role) values ($1, $2)`, [id('t', role), role])
}
for (const [who, role, upline] of [['boss', 'boss', null], ['hod', 'hod', 'boss'], ['tla', 'tl', 'hod'], ['ann', 'rs', 'tla'], ['ben', 'rs', 'tla']]) {
  await q(`insert into users values ($1, true, $2)`, [id('u', who), who === 'boss' ? 'principal' : null])
  await q(`insert into hr_staff_costs (id, employee_name, user_id, title_id, reports_to) values ($1, $2, $3, $4, $5)`,
    [id('s', who), who, id('u', who), id('t', role), upline ? id('s', upline) : null])
}
const as = async (who, sql, params = []) => {
  await db.exec(`set test.uid = '${who ? id('u', who) : ''}'; set role authenticated`)
  try { return await q(sql, params) } finally { await db.exec(`reset role; set test.uid = ''`) }
}
// The files' table (mig 20261023150000) — only what the check reads.
await db.exec(`create table public.file_objects (bucket_id text not null, name text not null, primary key (bucket_id, name))`)
const run = async m => db.exec((await readFile(new URL(m, dir), 'utf8')).replace(/\r\n/g, '\n'))
for (const m of ['20261025020000_crm_custom_appointments.sql', '20261025040000_crm_appointment_types.sql', '20261028130000_crm_key_photos.sql',
  '20261028130100_crm_key_photos_required.sql', '20261029100000_crm_showroom_keys_order.sql', '20261029120000_crm_place_optional.sql',
  '20261119230000_crm_won_files.sql']) await run(m)

let n = 0
const customer = async () => (await q(`insert into crm_contacts (channel, account_id, external_id, name, assigned_to, status) values ('whatsapp', 'PN1', $1, 'Martin', $2, 'appointment') returning id`, [`won-${++n}`, id('s', 'ann')]))[0].id
const visit = async c => (await q(`insert into crm_appointments (contact_id, showroom, start_at, minutes, state) values ($1, 'kl', now(), 60, 'booked') returning id`, [c]))[0].id
const outcome = (who, v, came, o, amount = null, reason = null) => as(who, `select public.crm_visit_outcome($1, $2, $3, $4, $5)`, [v, came, o, amount, reason])
const files = async (who, c, v) => {
  for (const f of ['q.pdf', 's.jpg']) await q(`insert into file_objects values ('crm-media', $1) on conflict do nothing`, [`${c}/${f}`])
  return as(who, `select public.crm_set_won_files($1, $2, 'q.pdf', $3, 's.jpg')`, [v, `${c}/q.pdf`, `${c}/s.jpg`])
}
const marked = /already marked/

// Before: the fault as reported.
const c0 = await customer(), v0 = await visit(c0)
await outcome('ann', v0, true, 'follow_up')
await assert.rejects(files('ann', c0, v0), marked, 'before the fix the files are refused'); checks++
await assert.rejects(outcome('ann', v0, true, 'won', 1000), marked, 'before the fix Won is refused'); checks++

await run('20261223150000_crm_won_after_follow_up.sql')
const bodies = () => q(`select proname, md5(prosrc) as m from pg_proc where proname in ('crm_visit_outcome', 'crm_set_won_files') order by 1`)
const once = await bodies()
await run('20261223150000_crm_won_after_follow_up.sql')
check(await bodies(), once, 'run again it changes nothing')

// Follow up → Won, on the same visit, with the same rules.
await assert.rejects(outcome('ann', v0, true, 'won', 1000), /quotation and the bank slip/, 'Won still needs both files'); checks++
await assert.rejects(files('ben', c0, v0), /./, 'somebody who may not reply to the customer may not'); checks++
await files('ann', c0, v0)
await assert.rejects(outcome('ann', v0, true, 'won'), /amount/, 'and its amount'); checks++
await assert.rejects(outcome('ben', v0, true, 'won', 1000), /./, 'nor may they mark it'); checks++
for (const [came, o, reason] of [[true, 'follow_up', null], [true, 'lost', 'not_ready'], [false, 'rebooked', null], [false, 'won', null], [null, 'won', null], [true, null, null]]) {
  await assert.rejects(outcome('ann', v0, came, o, 1000, reason), marked, `a Follow up visit takes nothing but Won (${came}, ${o})`); checks++
}
await outcome('ann', v0, true, 'won', 25800.5)
check((await q(`select a.state, a.outcome, c.status, c.won_amount::text as amount from crm_appointments a join crm_contacts c on c.id = a.contact_id where a.id = $1`, [v0]))[0],
  { state: 'attended', outcome: 'won', status: 'won', amount: '25800.50' }, 'Won, on the visit itself')
check((await q(`select count(*)::int as n from crm_appointments where contact_id = $1`, [c0]))[0].n, 1, 'no second appointment')
await assert.rejects(outcome('ann', v0, true, 'won', 1), marked, 'a Won visit is closed'); checks++
await assert.rejects(files('ann', c0, v0), marked, 'its files too'); checks++

// A customer already Won keeps that sale: an older Follow up visit of theirs cannot write over it.
const c1 = await customer(), old = await visit(c1), later = await visit(c1)
await outcome('ann', old, true, 'follow_up')
await files('ann', c1, later); await outcome('ann', later, true, 'won', 500)
await assert.rejects(files('ann', c1, old), marked, 'already Won: no files on another visit'); checks++
await assert.rejects(outcome('ann', old, true, 'won', 9), marked, 'already Won: no second amount'); checks++

// A No show marked Follow up, and a Lost visit, stay as marked; a booked visit goes as before.
const c2 = await customer(), ns = await visit(c2)
await outcome('ann', ns, false, 'follow_up')
await assert.rejects(files('ann', c2, ns), marked, 'a No show is not a sale'); checks++
await assert.rejects(outcome('ann', ns, true, 'won', 5), marked, 'nor is it marked as come'); checks++
const c3 = await customer(), lost = await visit(c3)
await outcome('ann', lost, true, 'lost', null, 'not_ready')
await assert.rejects(files('ann', c3, lost), marked, 'a Lost visit stays Lost'); checks++
await db.exec(`update crm_appointments set state = 'attended', outcome = null where id = '${lost}'`)
await assert.rejects(files('ann', c3, lost), marked, 'an attended visit with no outcome kept is refused, not let through on a null'); checks++
await assert.rejects(outcome('ann', lost, true, 'won', 5), marked, '…by both'); checks++
console.log(`validate-crm-won-later: ${checks} checks passed`)
