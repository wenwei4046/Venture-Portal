// Local PostgreSQL regression for 20261224210000 (2026-12-24, "当我点回appointment 我可以再次去remark ，即使过了很久"). The CRM's
// migrations run VERBATIM, then the change, twice. Under test: a marked visit takes a new result until its customer is Won,
// each result with its rules, and the key's photo is still asked where it is due. No live I/O.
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
const customer = async () => (await q(`insert into crm_contacts (channel, account_id, external_id, name, assigned_to, status) values ('whatsapp', 'PN1', $1, 'Demo', $2, 'appointment') returning id`, [`won-${++n}`, id('s', 'ann')]))[0].id
const visit = async c => (await q(`insert into crm_appointments (contact_id, showroom, start_at, minutes, state) values ($1, 'kl', now(), 60, 'booked') returning id`, [c]))[0].id
const outcome = (who, v, came, o, amount = null, reason = null) => as(who, `select public.crm_visit_outcome($1, $2, $3, $4, $5)`, [v, came, o, amount, reason])
const files = async (who, c, v) => {
  for (const f of ['q.pdf', 's.jpg']) await q(`insert into file_objects values ('crm-media', $1) on conflict do nothing`, [`${c}/${f}`])
  return as(who, `select public.crm_set_won_files($1, $2, 'q.pdf', $3, 's.jpg')`, [v, `${c}/q.pdf`, `${c}/s.jpg`])
}
const marked = /already marked/
const no = async (p, re, what) => { await assert.rejects(p, re, what); checks++ }
const now = async v => (await q(`select a.state, a.outcome, c.status, c.lost_reason as reason, c.won_amount::float as amount from crm_appointments a join crm_contacts c on c.id = a.contact_id where a.id = $1`, [v]))[0]
await run('20261223150000_crm_won_after_follow_up.sql')

const c0 = await customer(), v0 = await visit(c0)
await outcome('ann', v0, true, 'follow_up')
await no(outcome('ann', v0, true, 'lost', null, 'not_ready'), marked, 'before: a Follow up visit takes no Lost')

await run('20261224210000_crm_visit_remark.sql')
const bodies = () => q(`select proname, md5(prosrc) as m from pg_proc where proname in ('crm_visit_outcome', 'crm_set_won_files', 'crm_set_key_photo') order by 1`)
const once = await bodies()
await run('20261224210000_crm_visit_remark.sql')
check(await bodies(), once, 'run again it changes nothing')

// Round and round until Won, on the one visit, a month old.
await q(`update crm_appointments set start_at = now() - interval '40 days' where id = $1`, [v0])
await no(outcome('ben', v0, true, 'lost', null, 'not_ready'), /./, 'somebody who may not reply to the customer may not')
await no(outcome('ann', v0, true, 'lost'), /reason/, 'Lost still needs its reason')
await outcome('ann', v0, true, 'lost', null, 'not_ready')
check(await now(v0), { state: 'attended', outcome: 'lost', status: 'lost', reason: 'not_ready', amount: null }, 'Follow up → Lost')
await outcome('ann', v0, true, 'follow_up')
check(await now(v0), { state: 'attended', outcome: 'follow_up', status: 'follow_up', reason: null, amount: null }, 'Lost → Follow up, the reason gone')
await outcome('ann', v0, false, 'follow_up')
check((await now(v0)).state, 'no_show', 'Show up → No show')
await no(outcome('ann', v0, false, 'won', 5), /did not come/, 'a No show is not Won')
await no(outcome('ann', v0, false, 'rebooked'), marked, 'Rebooked is for a booked visit')
await no(outcome('ann', v0, true, null), marked, 'no result is no mark')
await no(outcome('ann', v0, null, 'follow_up'), /Choose what happened/, 'nor is neither come nor not')
await no(outcome('ann', v0, true, 'won', 900), /quotation and the bank slip/, 'Won still needs both files')
await files('ann', c0, v0)
await outcome('ann', v0, true, 'won', 900)
check(await now(v0), { state: 'attended', outcome: 'won', status: 'won', reason: null, amount: 900 }, 'No show → Won')
check((await q(`select count(*)::int as n from crm_appointments where contact_id = $1`, [c0]))[0].n, 1, 'no second appointment')
for (const o of ['follow_up', 'won', 'lost']) await no(outcome('ann', v0, true, o, 1, 'not_ready'), marked, `a Won visit is closed (${o})`)
await no(files('ann', c0, v0), marked, 'its files too')
await q(`update crm_contacts set status = 'follow_up' where id = $1`, [c0])
await no(outcome('ann', v0, true, 'follow_up'), marked, 'even when the customer was moved off Won')

// Another visit of a customer already Won, and a cancelled one, stay as they are.
const c1 = await customer(), old = await visit(c1), sale = await visit(c1)
await outcome('ann', old, true, 'follow_up')
await files('ann', c1, sale); await outcome('ann', sale, true, 'won', 500)
await no(outcome('ann', old, true, 'lost', null, 'not_ready'), marked, 'the sale is not written over')
const c2 = await customer(), gone = await visit(c2)
await q(`update crm_appointments set state = 'cancelled' where id = $1`, [gone])
await no(outcome('ann', gone, true, 'follow_up'), marked, 'a cancelled visit')
await no(files('ann', c2, gone), marked, 'nor its files')

// The key: due before a visit is first marked Show up, and when a No show becomes one; not asked of a visit marked Show up.
const key = async (who, c, v) => { await q(`insert into file_objects values ('crm-media', $1) on conflict do nothing`, [`${c}/k.jpg`]); return as(who, `select public.crm_set_key_photo($1, 'back', $2)`, [v, `${c}/k.jpg`]) }
const c3 = await customer(), before = await visit(c3)
await outcome('ann', before, true, 'follow_up')
await q(`update crm_showrooms set key_handover = true where id = 'kl'`)
await outcome('ann', before, true, 'lost', null, 'not_ready')
check((await now(before)).outcome, 'lost', 'marked before the showroom handed keys over: no photo asked')
const c4 = await customer(), k = await visit(c4)
await no(outcome('ann', k, true, 'follow_up'), /photo of the key returned/i, 'first marked Show up: the photo first')
await outcome('ann', k, false, 'follow_up')
await no(outcome('ann', k, true, 'follow_up'), /photo of the key returned/i, 'a No show that did come: the photo first')
await no(key('ben', c4, k), /./, 'not from somebody else')
await key('ann', c4, k)
await outcome('ann', k, true, 'follow_up')
check((await now(k)).state, 'attended', 'then it is marked')
await no(key('ann', c0, v0), marked, 'a Won visit takes no more photos')
console.log(`validate-crm-visit-remark: ${checks} checks passed`)
