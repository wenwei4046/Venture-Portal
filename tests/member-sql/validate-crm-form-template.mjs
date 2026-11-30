// Local PostgreSQL regression for 20261130041254 (FORM LEADS GET THEIR TEMPLATE AT ONCE — the owner, 2026-11-30: an
// Instant Form lead is sent its WhatsApp template by the CRM itself, chosen by the answer to "Preferred language"; the
// owner sets which template goes for each). The functions it builds on or swaps a statement into are loaded from
// crm-form-template-production.sql — production's own definitions, each md5-checked here against production's prosrc —
// and the migration runs VERBATIM, twice. Under test: the setting read back as formTemplate, the save (CRM · Manage, this
// sub-department's Approved WhatsApp templates only, another sub-department through _in and its reach), the language
// mapping, who is due (an Instant Form within the hour, nothing of ours yet but auto-replies, the customer's OWN
// sub-department's row and template), the claim (once, as ours, by nobody), done, the grants, and the refusal when
// production's body moved. No live I/O.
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
const CONTS_NO = '1438056256053876', DC_NO = '1422533724269131'

// Production's md5(prosrc) of each body in the fixture, read 2026-11-30.
const PRODUCTION = {
  crm_cur_sub: 'dd40b672fdca92077b1d5fd44744991e',
  crm_set_sub: '6b75a5fb1e89732f054bcb4d649b1624',
  crm_sub_of: '8dc5319d266ac8ddce29933cd9957ef8',
  crm_settings_of_sub: 'f1bede68bb6779952e7d3536a48a740c',
  crm_sub_settings_ensure: '48a81be53534e237727475a3b587caad',
  crm_sub_settings_json: '2e24cbf6e2822c8aea5e732f034e8825',
  crm_settings_read: '2b777f342afe37099bc7010cd72dbed7',
  crm_auto_reply_done: '3f2acc4812b6e0616fb1fd49412aee26',
}

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;
  create table public.comm_sub_departments (id uuid primary key, name text, is_active boolean not null default true);
  create table public.crm_settings (id boolean primary key default true, sub_department_id uuid);
  -- The tables as production has them (information_schema, 2026-11-30), the columns these functions touch.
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

  -- Stand-ins for what the bodies call: who manages, whose reach, which brand a number is.
  create function public.crm_scope() returns uuid language sql stable as $$ select sub_department_id from public.crm_settings where id $$;
  create function public.crm_brand_of(p_account text) returns text language sql immutable as $$
    select case when p_account = '${CONTS_NO}' then 'conts' when p_account = '${DC_NO}' then 'dc' end $$;
  create function public.crm_brand_sub(p_brand text) returns uuid language sql stable as $$
    select case p_brand when 'conts' then public.crm_scope() when 'dc' then '${DC}'::uuid end $$;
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
await db.exec((await readFile(new URL('./crm-form-template-production.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
await db.exec('set check_function_bodies = on')
for (const [fn, md5] of Object.entries(PRODUCTION)) check(await one(`select md5(prosrc) from pg_proc where proname = $1`, [fn]), md5, `${fn} is production's body`)

const migration = (await readFile(new URL('../../supabase/migrations/20261130041254_crm_form_template.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(migration)
const swapped = await one(`select prosrc from pg_proc where proname = 'crm_sub_settings_json'`)
await db.exec(migration) // again: the swap finds itself done, the rest is CREATE OR REPLACE
check(await one(`select prosrc from pg_proc where proname = 'crm_sub_settings_json'`), swapped, 'run twice: the same body')
check(swapped.split("'formTemplate'").length - 1, 1, 'formTemplate swapped in once')
check(await one(`select md5(prosrc) from pg_proc where proname = 'crm_auto_reply_done'`), PRODUCTION.crm_auto_reply_done, 'crm_auto_reply_done untouched')

const as = (reach, manages = true) => db.exec(`select set_config('test.manages', '${manages ? 'on' : ''}', false), set_config('test.reach', '${reach.join(',')}', false), set_config('crm.sub', '', false)`)
await as([IR, DC])

// ── Templates ─────────────────────────────────────────────────────────────
const tpl = async (name, sub, status = 'approved', channel = 'whatsapp', body = 'Hi {name}, thanks!') =>
  one(`insert into crm_templates (name, body, status, channel, meta_name, language, sub_department_id) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [name, body, status, channel, `crm_${name}`, name.startsWith('zh') ? 'zh_CN' : 'en', sub])
const ZH = await tpl('zh_hi', IR), EN = await tpl('en_hi', IR), OTHER = await tpl('ms_hi', IR)
const DRAFT = await tpl('draft', IR, 'draft'), MSG = await tpl('msg', IR, 'approved', 'messenger'), DC_T = await tpl('dc_hi', DC)

// ── The language of an answer ─────────────────────────────────────────────
const lang = a => one(`select crm_form_language($1::jsonb)`, [JSON.stringify(a)])
const ask = v => [{ q: 'Full name', a: 'Tan' }, { q: 'Preferred language', a: v }]
check([await lang(ask('chinese')), await lang(ask('中文')), await lang(ask('Mandarin')), await lang(ask('华语'))], ['zh', 'zh', 'zh', 'zh'], 'chinese → zh')
check([await lang(ask('english')), await lang(ask('English')), await lang(ask('英文'))], ['en', 'en', 'en'], 'english → en')
check([await lang(ask('malay')), await lang(ask('')), await lang([{ q: 'Full name', a: 'chinese' }]), await lang(null)], ['other', 'other', 'other', 'other'],
  'malay, blank, no language question, nothing → other')

// ── The save ──────────────────────────────────────────────────────────────
const save = v => `select crm_save_form_template('${JSON.stringify(v)}'::jsonb) as r`
const r = (await q(save({ on: true, zh: ZH, en: EN, other: null })))[0].r
check(r.bySub[IR].formTemplate, { on: true, zh: ZH, en: EN, other: null }, 'saved, and read back as formTemplate (crm_settings_read)')
check(await one(`select form_template from crm_sub_settings where sub_department_id = $1`, [IR]), { on: true, zh: ZH, en: EN, other: null }, "on IR's own row")
await refuses(save({ on: true, zh: DRAFT }), '22023', 'a template not Approved')
await refuses(save({ on: true, en: MSG }), '22023', 'a Messenger template')
await refuses(save({ on: true, other: DC_T }), '22023', "another sub-department's template")
await refuses(save({ on: true, zh: 'nope' }), '22023', 'not an id')
await refuses(save({ zh: ZH }), '22023', 'no on / off')
await refuses(`select crm_save_form_template(null)`, '22023', 'nothing')
await as([IR, DC], false)
await refuses(save({ on: false }), '42501', 'without CRM · Manage')
await as([IR, DC])
await q(`select crm_save_form_template_in('${DC}', '${JSON.stringify({ on: true, zh: null, en: null, other: DC_T })}'::jsonb)`)
check(await q(`select sub_department_id::text as s, form_template->>'other' as o, reply_soon_h as h from crm_sub_settings order by 1`),
  [{ s: IR, o: null, h: 3 }, { s: DC, o: DC_T, h: 3 }], "DC's through _in, on a row of its own made as a copy of IR's")
await as([IR])
await refuses(`select crm_save_form_template_in('${DC}', '{"on":false}'::jsonb)`, '42501', "a sub-department outside one's CRM reach")
await as([IR, DC])
await db.exec(`select set_config('crm.sub', '${DC}', false)`)
await refuses(save({ on: true, zh: ZH }), '22023', "IR's template on DC's list")
await db.exec(`select set_config('crm.sub', '', false)`)

// ── Who is due ────────────────────────────────────────────────────────────
const mins = m => new Date(Date.now() - m * 60_000).toISOString()
const lead = async (leadId, account, answers, at = mins(2), extra = {}) => one(`insert into crm_contacts (channel, account_id, external_id, name, lead_form)
  values ($1, $2, $3, $4, $5) returning id`, [extra.channel ?? 'whatsapp', account, `60${leadId}`, extra.name ?? 'Tan Ah Kow',
  JSON.stringify({ kind: extra.kind ?? 'instant', leadId, at, answers })])
const cZh = await lead('1001', CONTS_NO, ask('chinese')), cEn = await lead('1002', CONTS_NO, ask('english')), cMs = await lead('1003', CONTS_NO, ask('malay'))
const cOld = await lead('1004', CONTS_NO, ask('chinese'), mins(61)), cMsgr = await lead('1005', CONTS_NO, ask('chinese'), mins(1), { kind: 'messenger' })
const cDc = await lead('1006', DC_NO, ask('malay')), cDcZh = await lead('1007', DC_NO, ask('chinese'))
const due = async ids => (await q(`select contact_id, customer, first_name, lang, template_id, meta_name, language, body from crm_form_template_due($1)`, [ids]))
  .sort((a, b) => a.customer.localeCompare(b.customer))
const all = ['1001', '1002', '1003', '1004', '1005', '1006', '1007', 'nope']
check((await due(all)).map(d => [d.contact_id, d.lang, d.template_id]), [[cZh, 'zh', ZH], [cEn, 'en', EN], [cDc, 'other', DC_T]],
  "due: zh and en on IR's slots, malay on IR's empty Other gets none, DC's Other its own; not a lead an hour old, not a Messenger lead ad's, not DC's empty Chinese")
check((await due(['1001']))[0], { contact_id: cZh, customer: '601001', first_name: 'Tan', lang: 'zh', template_id: ZH, meta_name: 'crm_zh_hi', language: 'zh_CN', body: 'Hi {name}, thanks!' },
  'with the number, first name, Meta name, language and words')
// A sub-department with no row of its own never reads IR's in its place.
await q(`delete from crm_sub_settings where sub_department_id = $1`, [DC])
check((await due(['1006'])).length, 0, "a sub-department with no row of its own: nothing — never IR's")
await q(`select crm_save_form_template_in('${DC}', '${JSON.stringify({ on: true, zh: null, en: null, other: DC_T })}'::jsonb)`)
// An auto-reply sent first does not stop it; a person's message or a template does.
await q(`insert into crm_messages (contact_id, direction, kind, body, status, auto) values ($1, 'out', 'text', 'Hi!', 'sent', true)`, [cZh])
check((await due(['1001'])).length, 1, 'an auto-reply already sent: still due')
await q(`insert into crm_messages (contact_id, direction, kind, body, status, auto, sent_by) values ($1, 'out', 'text', 'kept, not sent', 'failed', false, $2)`, [cEn, BOSS])
check((await due(['1002'])).length, 1, "a person's message that never went (past the window): still due")
await q(`insert into crm_messages (contact_id, direction, kind, body, status, auto, sent_by) values ($1, 'out', 'text', 'Hello!', 'sent', false, $2)`, [cEn, BOSS])
check((await due(['1002'])).length, 0, "a person's message sent: not due")
// Off: nothing.
await q(save({ on: false, zh: ZH, en: EN, other: OTHER }))
check((await due(all)).map(d => d.contact_id), [cDc], "IR switched off: IR's none (DC's own still on)")
await q(save({ on: true, zh: ZH, en: EN, other: OTHER }))
check((await due(['1003']))[0]?.template_id, OTHER, 'malay → Other once a template is picked for it')
// A template no longer Approved is not sent.
await q(`update crm_templates set status = 'rejected' where id = $1`, [OTHER])
check((await due(['1003'])).length, 0, 'a template since rejected: nothing')
await q(`update crm_templates set status = 'approved' where id = $1`, [OTHER])

// ── The claim, once ───────────────────────────────────────────────────────
const claim = (c, t, b = 'Hi Tan, thanks!') => one(`select crm_form_template_claim($1, $2, $3)`, [c, t, b])
const out = await claim(cZh, ZH)
check(typeof out, 'string', 'claimed')
check(await claim(cZh, ZH), null, 'a second claim: nothing (a retried delivery)')
check(await claim(cMs, DC_T), null, "another sub-department's template: nothing")
check(await claim(cMs, OTHER, '   '), null, 'empty words: nothing')
check((await q(`select direction, kind, body, status, auto, sent_by, external_id from crm_messages where id = $1`, [out]))[0],
  { direction: 'out', kind: 'template', body: 'Hi Tan, thanks!', status: 'sent', auto: true, sent_by: null, external_id: null }, 'kept as an auto template of ours, by nobody')
check((await due(['1001'])).length, 0, 'claimed: no longer due')
await q(`select crm_auto_reply_done($1, 'wamid.T', null)`, [out])
check(await one(`select external_id from crm_messages where id = $1`, [out]), 'wamid.T', 'done: Meta’s id kept')
const out2 = await claim(cMs, OTHER)
await q(`select crm_auto_reply_done($1, null, 'WhatsApp refused the message')`, [out2])
check((await q(`select status, error from crm_messages where id = $1`, [out2]))[0], { status: 'failed', error: 'WhatsApp refused the message' }, 'a refused send: failed, with why')
check((await due(['1003'])).length, 0, 'a failed template is not sent again on a retry')

// ── Grants ────────────────────────────────────────────────────────────────
const acl = async fn => (await q(`select prosecdef, coalesce(proacl::text, '') as acl from pg_proc where proname = $1`, [fn]))[0]
for (const fn of ['crm_form_template_due', 'crm_form_template_claim']) {
  const f = await acl(fn)
  check(f.prosecdef && /service_role=X/.test(f.acl) && !/(^|[{,])(anon|authenticated)=/.test(f.acl) && !/(^|[{,])=X/.test(f.acl), true, `${fn}: the service role's alone`)
}
for (const fn of ['crm_save_form_template', 'crm_save_form_template_in']) {
  const f = await acl(fn)
  check(f.prosecdef && /authenticated=X/.test(f.acl) && !/(^|[{,])anon=/.test(f.acl) && !/(^|[{,])=X/.test(f.acl), true, `${fn}: authenticated, not anon or PUBLIC`)
}
check(/(^|[{,])(anon|authenticated)=|(^|[{,])=X/.test((await acl('crm_form_language')).acl), false, 'crm_form_language: no session calls it')

// ── Refused when production's body moved ──────────────────────────────────
await db.exec(`create or replace function public.crm_sub_settings_json() returns jsonb language plpgsql stable security definer set search_path = public
  as $f$ begin return '{}'::jsonb; end $f$`)
try { await db.exec(migration); assert.fail('not refused') } catch (e) {
  assert.match(e.message, /crm_sub_settings_json changed on production/); checks++
}

console.log(`crm form template: ${checks} checks passed`)
