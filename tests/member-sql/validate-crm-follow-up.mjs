// Local PostgreSQL regression for 20261222080000 (DAY 3 AND DAY 5 FOLLOW-UP TEMPLATES, 2026-12-22): the save, who is due
// (the hours, the days, the language, everything that stops it), the claim once, the grants. The migration runs VERBATIM,
// twice, on production's bodies (crm-form-template-production.sql and the two migrations since). No live I/O.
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

const as = (reach, manages = true) => db.exec(`select set_config('test.manages', '${manages ? 'on' : ''}', false), set_config('test.reach', '${reach.join(',')}', false), set_config('crm.sub', '', false)`)
await as([IR, DC])
const tpl = (n, sub, status = 'approved', channel = 'whatsapp') => one(`insert into crm_templates (name, body, status, channel, meta_name, language, sub_department_id) values ($1, 'Hi {name}', $2, $3, $4, $5, $6) returning id`,
  [n, status, channel, 'crm_' + n, n.startsWith('zh') ? 'zh_CN' : 'en', sub])
const Z3 = await tpl('zh3', IR), E3 = await tpl('en3', IR), Z5 = await tpl('zh5', IR), E5 = await tpl('en5', IR), DRAFT = await tpl('dr', IR, 'draft'), DCT = await tpl('dc', DC)

// ── The save ──
const ON = { on: true, d3: { zh: Z3, en: E3 }, d5: { zh: Z5, en: E5 } }
const save = v => `select crm_save_follow_up('${JSON.stringify(v)}'::jsonb) as r`
let r = (await q(save(ON)))[0].r.bySub[IR].followUp
check([r.on, r.d3, r.d5, typeof r.since], [true, ON.d3, ON.d5, 'string'], 'saved, read back as followUp, stamped when switched on')
const since = r.since
r = (await q(save({ ...ON, d5: { zh: null, en: E5 } })))[0].r.bySub[IR].followUp
check([r.since, r.d5], [since, { zh: null, en: E5 }], 'another save while on keeps when it began')
check((await q(save({ ...ON, on: false })))[0].r.bySub[IR].followUp.since, null, 'switched off: forgotten')
for (const [v, what] of [[{ ...ON, d3: { zh: DRAFT } }, 'not Approved'], [{ ...ON, d3: { en: DCT } }, "another list's"], [{ ...ON, d5: { en: 'nope' } }, 'not an id'], [{ d3: {} }, 'no on / off']])
  await refuses(save(v), '22023', what)
await as([IR], true)
await refuses(`select crm_save_follow_up_in('${DC}', '{"on":false}'::jsonb)`, '42501', "outside one's reach")
await as([IR, DC], false)
await refuses(save(ON), '42501', 'without CRM · Manage')
await as([IR, DC])
await q(save(ON))
const T0 = '2026-12-01T04:00:00Z' // noon, 1 Dec, Malaysia
await q(`update crm_sub_settings set follow_up = follow_up || '{"since":"2026-11-30T00:00:00Z"}'`)

// ── Who is due ──
const CONTS = await one(`select a from unnest(array['1438056256053876', '1422533724269131', 'x']) a where crm_sub_of(a) = $1 limit 1`, [IR])
let n = 0
const lead = async (o = {}) => { const c = await one(`insert into crm_contacts (channel, account_id, external_id, name, status, lead_form) values ($1, $2, $3, 'Tan Ah Kow', $4, $5) returning id`,
  [o.channel ?? 'whatsapp', CONTS, '6011' + ++n, o.status ?? 'follow_up', o.lang ? JSON.stringify({ answers: [{ q: 'Preferred language', a: o.lang }] }) : null])
  await msg(c, 'in', '2026-12-01T03:50:00Z', { body: o.said ?? 'hello' })
  if (!o.quiet) await msg(c, 'out', T0, { kind: 'template', ...o.first })
  return c }
const msg = (c, dir, at, o = {}) => one(`insert into crm_messages (contact_id, direction, kind, body, status, auto, sent_at) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
  [c, dir, o.kind ?? 'text', o.body ?? 'x', o.status ?? (dir === 'in' ? 'received' : 'delivered'), o.auto ?? false, at])
const due = async (now, c = null) => (await q('select contact_id c, day, template_id t from crm_follow_up_due($1, $2)', [c, now]))
const zh = await lead({ lang: 'chinese' }), en = await lead({ lang: 'english' }), cjk = await lead({ said: '你好' }), ms = await lead({ lang: 'malay' })
const by = async (now, ids) => { const rows = await due(now); return ids.map(i => { const x = rows.find(y => y.c === i); return x ? [x.day, x.t] : null }) }
const D = (d, h = 3) => `2026-12-0${d}T0${h}:00:00Z` // 11 am
check(await by(D(4), [zh, en, cjk, ms]), [[3, Z3], [3, E3], [3, Z3], [3, E3]], 'day 3: the form’s language, else what they wrote, else English')
check([(await due(D(3))).length, (await due('2026-12-04T01:59:00Z')).length, (await due('2026-12-04T11:00:00Z')).length, (await due('2026-12-04T02:00:00Z')).length], [0, 0, 0, 4], 'not on day 2, not before 10 am, not from 7 pm')
check(await by(D(6), [zh, en]), [[5, Z5], [5, E5]], 'day 5 has its own')
check((await due(D(9))).length, 0, 'day 8: too late, nothing')
const quietCases = {
  replied: async () => { const c = await lead(); await msg(c, 'in', '2026-12-02T03:00:00Z'); return c },
  won: () => lead({ status: 'won' }), lost: () => lead({ status: 'lost' }), appointment: () => lead({ status: 'appointment' }),
  visit: async () => { const c = await lead(); await q('insert into crm_appointments (contact_id) values ($1)', [c]); return c },
  'written to that morning': async () => { const c = await lead(); await msg(c, 'out', '2026-12-04T01:00:00Z'); return c },
  messenger: () => lead({ channel: 'messenger' }), 'never written to': () => lead({ quiet: true }),
  'only an auto-reply': () => lead({ first: { kind: 'text', auto: true } }), 'our message failed': () => lead({ first: { status: 'failed' } }),
}
for (const [what, make] of Object.entries(quietCases)) check((await due(D(4), await make())).length, 0, 'not due: ' + what)
const cancelled = await lead(); await q("insert into crm_appointments (contact_id, state) values ($1, 'cancelled')", [cancelled])
check((await due(D(4), cancelled)).length, 1, 'a cancelled visit does not stop it')
await q(`update crm_sub_settings set follow_up = follow_up || '{"since":"2026-12-01T05:00:00Z"}'`)
check((await due(D(4))).length, 0, 'first written to before it was switched on: never')
await q(`update crm_sub_settings set follow_up = follow_up || '{"since":"2026-11-30T00:00:00Z"}'`)

// ── The claim, once ──
const claim = (c, day, t, now, b = 'Hi Tan') => one('select crm_follow_up_claim($1, $2, $3, $4, $5)', [c, day, t, b, now])
check([await claim(zh, 5, Z5, D(4)), await claim(zh, 3, E3, D(4)), await claim(zh, 3, Z3, D(4), ' ')], [null, null, null], 'only the day and template due, with words')
const m = await claim(zh, 3, Z3, D(4))
check((await q('select kind, auto, sent_by, follow_day from crm_messages where id = $1', [m]))[0], { kind: 'template', auto: true, sent_by: null, follow_day: 3 }, 'kept as the CRM’s own, day 3')
check([await claim(zh, 3, Z3, D(4)), (await due(D(5), zh)).length], [null, 0], 'once')
await q("select crm_auto_reply_done($1, null, 'refused')", [m])
check((await due('2026-12-05T05:00:00Z', zh)).length, 0, 'a refused one is not tried again')
check(await by(D(6), [zh]), [[5, Z5]], 'day 5 still follows')
await msg(zh, 'in', '2026-12-06T02:30:00Z')
check(await claim(zh, 5, Z5, D(6)), null, 'a reply between the list and the send stops it')
await q("update crm_templates set status = 'rejected' where id = $1", [E3])
check(await by(D(4), [en]), [null], 'a template since rejected: nothing')
await q(save({ ...ON, d3: { zh: Z3, en: null }, on: false }))
check((await due(D(6))).length, 0, 'switched off: nothing')

for (const [fn, who] of [['crm_save_follow_up(jsonb)', true], ['crm_save_follow_up_in(uuid, jsonb)', true], ['crm_follow_up_due(uuid, timestamptz)', false], ['crm_follow_up_claim(uuid, integer, uuid, text, timestamptz)', false]])
  check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a, has_function_privilege('anon', 'public.${fn}', 'execute') n`))[0], { a: who, n: false }, fn + ' grants')
console.log(`crm follow-up: ${checks} checks passed`)
