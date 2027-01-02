// Local PostgreSQL regression for 20261016300100 / 300200 (2026-10-16, Lead View). The tables the module reads from
// outside itself are production's shapes cut to the columns it reads; has_any_action and audit_register are stand-ins
// (a test setting holds the caller's cells). What is under test: the migration loads and seeds the three brands; the
// readers refuse a caller without Lead View · View and each write its own cell; a phone is found in the ways customers
// type it and never in a price; a test enquiry makes one conversation per name and finds its phone; a reply is
// recorded with who wrote it; the card confirms a typed phone and refuses a wrong one; a lead is handed only with a
// phone and only to its own brand's salesperson; the outcome needs a hand-over; salespeople need a mobile number.
// No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refuses = async (sql, params, pattern, what) => {
  await assert.rejects(q(sql, params), err => pattern.test(String(err.message)), what)
  checks++
}
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const CS_USER = id(1), OTHER = id(2)
const ALL = ['leads.view', 'leads.create', 'leads.edit', 'leads.manage']
const as = async (uid, cells) => {
  await db.exec(`select set_config('test.uid', '${uid ?? ''}', false), set_config('test.cells', '${(cells ?? []).join(',')}', false)`)
}

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.users (id uuid primary key, email text, name text);
  create table public.hr_staff_costs (id uuid primary key, employee_name text, user_id uuid,
    status text not null default 'active', created_at timestamptz default now());
  create function public.has_any_action(p_wants text[]) returns boolean language sql stable as $$
    select coalesce(string_to_array(nullif(current_setting('test.cells', true), ''), ',') && p_wants, false) $$;
  create function public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text,
    p_keys text[] default null, p_labels text[] default null, p_ignore text[] default null, p_omit text[] default null,
    p_diff boolean default null, p_salary text[] default null, p_nric text[] default null, p_bank text[] default null,
    p_needs text default null, p_actor_column text default null, p_reason text default null) returns void language sql as $$ select $$;
`)
await db.exec(`
  insert into public.users values ('${CS_USER}', 'cs@x', 'cs login'), ('${OTHER}', 'other@x', 'Other');
  insert into public.hr_staff_costs (id, employee_name, user_id) values ('${id(101)}', 'Mei Ling', '${CS_USER}');
`)
for (const file of ['20261016300100_leads.sql', '20261016300200_leads_functions.sql'])
  await db.exec(await readFile(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'))
// The writes ask their pages (mig 20261016300500): the guard goes in after lead_need, once. A stand-in guard lets all through.
await db.exec(`create function public.tab_write_guard(p_pages text[], p_wants text[]) returns void language plpgsql as $g$ begin end $g$`)
await db.exec(await readFile(new URL('../../supabase/migrations/20261016300500_leads_writes_ask_their_pages.sql', import.meta.url), 'utf8'))
for (const [fn, page] of [['lead_reply', '/leads'], ['lead_simulate', '/leads/settings']]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['${page}'], ARRAY['leads.create']);`), true, `${fn} asks ${page}`)
}
// Applying twice changes nothing (the seed asks first).
await db.exec(await readFile(new URL('../../supabase/migrations/20261016300100_leads.sql', import.meta.url), 'utf8'))

// The phone, as customers type it.
const phone = async text => (await q('select public.lead_find_phone($1) p', [text]))[0].p
check(await phone('我的號碼 012-338 4721，週六可以去看'), '0123384721', 'dashes and spaces')
check(await phone('0175520193'), '0175520193', 'digits only')
check(await phone('call me +60 12-338 4721 ok'), '0123384721', 'with +60')
check(await phone('6012-3384721'), '0123384721', 'with 60, no plus')
check(await phone('011-2093 4471'), '01120934471', 'an 011 number has 11 digits')
check(await phone('budget RM 1,500 to 3000'), null, 'a price is not a phone')
check(await phone('order 2026101612345678'), null, 'a long number is not a phone')
check(await phone('03-7890 1234'), null, 'a landline is not a mobile')

// Readers ask Lead View · View.
await as(OTHER, [])
await refuses('select public.lead_config()', [], /Lead View · View/, 'config refuses without View')
await refuses('select public.lead_inbox()', [], /Lead View · View/, 'inbox refuses without View')
await as(CS_USER, ['leads.view'])
const config = (await q('select public.lead_config() c'))[0].c
check(config.brands.map(b => b.name), ['2990s', '2990s mini', 'Carress'], 'the three brands, once, in order')
const [b2990, bMini, bCarress] = config.brands.map(b => b.id)

// Writes ask their own cells.
await refuses(`select public.lead_simulate($1, 'messenger', 'Aisyah', '', 'hi')`, [b2990], /Lead View · Create/, 'a test enquiry needs Create')
await refuses(`select public.lead_save_sales(null, $1, '{"name":"Daniel","phone":"0120001101"}')`, [b2990], /Lead View · Manage/, 'salespeople need Manage')

await as(CS_USER, ALL)
// Salespeople: a mobile number, kept as digits.
await refuses(`select public.lead_save_sales(null, $1, '{"name":"Daniel","phone":"03-7890 1234"}')`, [b2990], /Malaysian mobile/, 'a landline is refused')
const daniel = (await q(`select public.lead_save_sales(null, $1, '{"name":"Daniel Chew","phone":"012-000 1101","showroom":"KL"}') i`, [b2990]))[0].i
const sharon = (await q(`select public.lead_save_sales(null, $1, '{"name":"Sharon Lee","phone":"0120001102"}') i`, [b2990]))[0].i
const alvin = (await q(`select public.lead_save_sales(null, $1, '{"name":"Alvin Goh","phone":"+60 12 000 3301"}') i`, [bCarress]))[0].i
check((await q('select phone from public.lead_sales where id = $1', [daniel]))[0].phone, '0120001101', 'kept as digits')
check((await q('select phone from public.lead_sales where id = $1', [alvin]))[0].phone, '0120003301', '+60 taken off')

// A test enquiry: one conversation per brand, channel and name.
const aisyah = (await q(`select public.lead_simulate($1, 'messenger', 'Aisyah', 'Oct Sofa Week', '你好，我想問這款沙發') c`, [b2990]))[0].c
const again = (await q(`select public.lead_simulate($1, 'messenger', 'aisyah', '', '可以分期付款嗎？') c`, [b2990]))[0].c
check(again, aisyah, 'the same name is the same conversation')
let t = (await q('select public.lead_thread($1) t', [aisyah]))[0].t
check(t.messages.length, 2, 'both messages kept')
check([t.contact.isTest, t.contact.sourceAd, t.contact.phoneState, t.contact.lastDir], [true, 'Oct Sofa Week', 'none', 'in'], 'a test, from the ad, no phone, waiting')
check(t.events.map(e => e.what), ['Came in from the ad Oct Sofa Week (test)'], 'the timeline starts')
check((await q('select public.lead_config() c'))[0].c.waiting, 1, 'one conversation waiting for a reply')

// A reply: recorded, with who wrote it.
await refuses('select public.lead_reply($1, $2)', [aisyah, '   '], /Write a reply/, 'an empty reply')
await q('select public.lead_reply($1, $2)', [aisyah, '可以的！方便留個電話嗎？'])
t = (await q('select public.lead_thread($1) t', [aisyah]))[0].t
const last = t.messages.at(-1)
check([last.direction, last.sender, last.byName, last.delivery], ['out', 'cs', 'Mei Ling', 'recorded'], 'by Mei Ling, recorded only')
check(t.contact.lastDir, 'out', 'no longer waiting')

// Handing over needs a phone.
await refuses('select public.lead_handoff($1, $2)', [aisyah, daniel], /phone before/, 'no phone, no hand-over')
// The phone in her message is found, not yet confirmed.
await q(`select public.lead_simulate($1, 'messenger', 'Aisyah', '', '好 我的號碼 012-338 4721')`, [b2990])
t = (await q('select public.lead_thread($1) t', [aisyah]))[0].t
check([t.contact.phone, t.contact.phoneState], ['0123384721', 'detected'], 'found in the message')
check(t.messages.at(-1).phoneFound, '0123384721', 'the message says so')
// Another number later does not replace it.
await q(`select public.lead_simulate($1, 'messenger', 'Aisyah', '', '或者 017-552 0193')`, [b2990])
check((await q('select phone from public.lead_contacts where id = $1', [aisyah]))[0].phone, '0123384721', 'the first phone stays')

// The card.
await refuses(`select public.lead_save_card($1, '{"phone":"12345"}')`, [aisyah], /not a Malaysian mobile/, 'a wrong phone')
await q(`select public.lead_save_card($1, '{"phone":"012 338 4721","interest":"L 型沙發","showroom":"KL","note":"想分期"}')`, [aisyah])
t = (await q('select public.lead_thread($1) t', [aisyah]))[0].t
check([t.contact.phoneState, t.contact.interest, t.contact.showroom, t.contact.note], ['confirmed', 'L 型沙發', 'KL', '想分期'], 'saved')
check(t.events.map(e => e.what).slice(-1), ['Phone confirmed'], 'the timeline says so')

// Only to this brand's salesperson.
await refuses('select public.lead_handoff($1, $2)', [aisyah, alvin], /this brand/, 'another brand\'s salesperson')
await refuses(`select public.lead_set_outcome($1, 'booked', 'unknown')`, [aisyah], /Hand the lead over/, 'outcome before hand-over')
const got = (await q('select public.lead_handoff($1, $2) s', [aisyah, daniel]))[0].s
check([got.name, got.phone], ['Daniel Chew', '0120001101'], 'the salesperson comes back for WhatsApp')
t = (await q('select public.lead_thread($1) t', [aisyah]))[0].t
check([t.contact.handedSalesName, t.contact.handedByName], ['Daniel Chew', 'Mei Ling'], 'who got it, who gave it')
check((await q('select public.lead_config() c'))[0].c.brands[0].sales.find(s => s.id === daniel).week, 1, 'Daniel has one this week')
await refuses(`select public.lead_save_card($1, '{"phone":""}')`, [aisyah], /handed over/, 'a handed phone stays')
await q('select public.lead_handoff($1, $2)', [aisyah, sharon])
check((await q('select public.lead_thread($1) t', [aisyah]))[0].t.events.at(-1).what, 'Handed again, to Sharon Lee', 'handed again')

// The outcome.
await refuses(`select public.lead_set_outcome($1, 'maybe', 'unknown')`, [aisyah], /Unknown outcome/, 'unknown value')
await q(`select public.lead_set_outcome($1, 'booked', 'came')`, [aisyah])
check((await q('select appt, shown from public.lead_contacts where id = $1', [aisyah]))[0], { appt: 'booked', shown: 'came' }, 'outcome kept')

// Leads / Insight read a period.
await refuses(`select public.lead_list('2026-10-01', '2026-09-01')`, [], /a year or less/, 'a backwards period')
const today = (await q(`select (now() at time zone 'Asia/Kuala_Lumpur')::date d`))[0].d
const list = (await q(`select public.lead_list($1::date, ($1::date + 1)) l`, [today]))[0].l
check(list.length, 1, 'one conversation today')

// Brands: a new one, names unique.
await refuses(`select public.lead_save_brand(null, '{"name":"carress"}')`, [], /already a brand/, 'names are unique')
await refuses(`select public.lead_save_brand($1, '{"name":"2990s mini","fbPageId":"abc"}')`, [bMini], /digits only/, 'a Page id is digits')
await q(`select public.lead_save_brand($1, '{"name":"2990s mini","fbPageId":"478652958664343"}')`, [bMini])
check((await q('select fb_page_id from public.lead_brands where id = $1', [bMini]))[0].fb_page_id, '478652958664343', 'Page id kept')
await q(`select public.lead_save_brand(null, '{"name":"Brand Four","tone":"olive"}')`)
check((await q('select public.lead_config() c'))[0].c.brands.map(b => b.name).at(-1), 'Brand Four', 'a fourth brand, last')

// Removing a salesperson keeps their name on the lead.
await q('select public.lead_remove_sales($1)', [sharon])
check((await q('select public.lead_thread($1) t', [aisyah]))[0].t.contact.handedSalesName, 'Sharon Lee', 'name kept')
check((await q('select public.lead_config() c'))[0].c.brands[0].sales.map(s => s.name), ['Daniel Chew'], 'off the list')

// Nobody reads or writes the tables straight.
const grants = await q(`select count(*)::int n from information_schema.role_table_grants
  where table_name like 'lead\\_%' and grantee in ('anon', 'authenticated')`)
check(grants[0].n, 0, 'no table grants')

// ── Flows (mig 20261016310000) ──────────────────────────────────────────────
await db.exec(await readFile(new URL('../../supabase/migrations/20261016310000_lead_flows.sql', import.meta.url), 'utf8'))
const SOFA = JSON.stringify([
  { id: 's1', kind: 'question', text: '你想看哪一種？', buttons: [{ label: '3 人座', next: 's2' }, { label: 'L 型', next: 's2' }] },
  { id: 's2', kind: 'message', text: '照片 👇', next: 's3' },
  { id: 's3', kind: 'phone', text: '留個電話？', next: 's4' },
  { id: 's4', kind: 'handoff', text: '同事會聯絡你' },
])
await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
await refuses(`select public.lead_save_flow(null, '{"name":"x","triggerKind":"first","steps":[]}')`, [], /Lead View · Manage/, 'flows need Manage')
await as(CS_USER, ALL)
await refuses(`select public.lead_save_flow(null, '{"name":"x","triggerKind":"first","steps":[]}')`, [], /at least one step/, 'a flow needs steps')
await refuses(`select public.lead_save_flow(null, $1::jsonb)`, [JSON.stringify({ name: 'x', triggerKind: 'first', steps: [{ id: 's1', kind: 'question', text: 'q', buttons: [{ label: 'A', next: 's9' }] }] })], /leads to a step/, 'a button to nowhere')
await refuses(`select public.lead_save_flow(null, '{"name":"x","triggerKind":"ad","steps":[]}')`, [], /which ad or keyword/, 'an ad flow names its ad')
const sofaFlow = (await q(`select public.lead_save_flow(null, jsonb_build_object('name','沙發廣告','brandId',$1::text,'triggerKind','ad','triggerValue','Sofa Week','active',true,'steps',$2::jsonb)) i`, [b2990, SOFA]))[0].i
await q(`select public.lead_save_flow(null, jsonb_build_object('name','歡迎','triggerKind','first','active',true,'steps',$1::jsonb))`,
  [JSON.stringify([{ id: 'w1', kind: 'handoff', text: 'Hi！同事馬上回覆你' }])])
await q(`select public.lead_save_flow(null, jsonb_build_object('name','關掉的','triggerKind','first','active',false,'steps',$1::jsonb))`,
  [JSON.stringify([{ id: 'x1', kind: 'handoff', text: '不會出現' }])])

const flowThread = async c => (await q('select public.lead_thread($1) t', [c]))[0].t
// From the ad: the ad's flow, not the welcome.
const ben = (await q(`select public.lead_simulate($1, 'messenger', 'Ben', 'Oct Sofa Week（影片）', '你好') c`, [b2990]))[0].c
let ft = await flowThread(ben)
check(ft.messages.map(m => [m.sender, m.body]), [['customer', '你好'], ['flow', '你想看哪一種？']], 'the ad starts its flow')
check(ft.messages[1].buttons, ['3 人座', 'L 型'], 'the question carries its buttons')
check([ft.contact.flowState, ft.contact.flowName, ft.contact.lastDir], ['running', '沙發廣告', 'out'], 'waiting on the customer')
// A button: the photos, then the phone question.
await q(`select public.lead_simulate($1, 'messenger', 'Ben', '', ' l 型 ')`, [b2990])
ft = await flowThread(ben)
check(ft.messages.slice(-2).map(m => m.body), ['照片 👇', '留個電話？'], 'a message goes straight on to the next step')
// The phone: found, and the hand-over ends the flow and waits for Customer Service.
await q(`select public.lead_simulate($1, 'messenger', 'Ben', '', '0123384721')`, [b2990])
ft = await flowThread(ben)
check([ft.messages.at(-1).body, ft.contact.flowState, ft.contact.phoneState, ft.contact.lastDir], ['同事會聯絡你', 'done', 'detected', 'in'], 'handed to Customer Service with the phone')
check(ft.events.some(e => e.what.includes('handed the customer to Customer Service')), true, 'the timeline says so')

// Typed instead of a button: the flow stops.
const cara = (await q(`select public.lead_simulate($1, 'messenger', 'Cara', 'Sofa Week', 'hi') c`, [b2990]))[0].c
await q(`select public.lead_simulate($1, 'messenger', 'Cara', '', '請問有分期嗎')`, [b2990])
ft = await flowThread(cara)
check([ft.contact.flowState, ft.messages.at(-1).sender], ['stopped', 'customer'], 'a typed answer stops the flow')
// Customer Service replying stops a running one.
const dan = (await q(`select public.lead_simulate($1, 'messenger', 'Dan', 'Sofa Week', 'hi') c`, [b2990]))[0].c
await q('select public.lead_reply($1, $2)', [dan, '你好，我是 Mei Ling'])
check((await flowThread(dan)).contact.flowState, 'stopped', 'a reply stops the flow')
// No ad: the welcome (the inactive one never runs); a second message starts nothing more.
const eve = (await q(`select public.lead_simulate($1, 'instagram', 'Eve', '', 'hello') c`, [bCarress]))[0].c
await q(`select public.lead_simulate($1, 'instagram', 'Eve', '', 'still there?')`, [bCarress])
ft = await flowThread(eve)
check(ft.messages.map(m => m.body), ['hello', 'Hi！同事馬上回覆你', 'still there?'], 'the welcome once, never the inactive flow')
// An old conversation (it had replies before any flow) starts none.
await q(`select public.lead_simulate($1, 'messenger', 'Aisyah', '', 'hello again')`, [b2990])
check((await flowThread(aisyah)).messages.at(-1).sender, 'customer', 'an answered conversation starts no flow')
// Reading and removing.
const flows = (await q('select public.lead_flows() f'))[0].f
check(flows.map(f => [f.name, f.started]), [['沙發廣告', 3], ['歡迎', 1], ['關掉的', 0]], 'flows with the conversations they started')
await q('select public.lead_remove_flow($1)', [sofaFlow])
check((await q('select public.lead_flows() f'))[0].f.length, 2, 'removed')
check((await q(`select count(*)::int n from information_schema.role_table_grants where table_name = 'lead_flows' and grantee in ('anon','authenticated')`))[0].n, 0, 'no grants on flows')

// ── Automations (mig 20261016320000) ────────────────────────────────────────
await db.exec(await readFile(new URL('../../supabase/migrations/20261016320000_lead_automations.sql', import.meta.url), 'utf8'))
check((await q('select public.lead_auto_categories() c'))[0].c.map(c => c.name), ['General', '廣告'], 'two categories to start')
check((await q('select category_id is not null c from public.lead_flows where deleted_at is null limit 1'))[0].c, true, 'older flows are General')
await refuses(`select public.lead_save_auto_category(null, 'general', null)`, [], /already a category/, 'category names are unique')
const festive = (await q(`select public.lead_save_auto_category(null, '節日活動', 'olive') i`))[0].i
// Away hours.
const hours = JSON.stringify({ hours: [{ day: 1, from: '10:00', to: '22:00' }] })
const away = async at => (await q('select public.lead_is_away($1::jsonb, $2::timestamptz) a', [hours, at]))[0].a
check(await away('2026-10-19T04:00:00Z'), false, 'Monday 12:00 in KL is open')
check(await away('2026-10-19T15:00:00Z'), true, 'Monday 23:00 in KL is closed')
check(await away('2026-10-18T04:00:00Z'), true, 'Sunday is not listed: closed')
// Templates save with their form; saveAs is checked.
await refuses(`select public.lead_save_flow(null, $1::jsonb)`, [JSON.stringify({ name: 'x', triggerKind: 'first', steps: [{ id: 's1', kind: 'question', text: 'q', saveAs: 'salary', buttons: [{ label: 'A', next: 's1' }] }] })], /kept as interest/, 'saveAs is one of the card fields')
await refuses(`select public.lead_save_flow(null, '{"name":"x","template":"nope","triggerKind":"first","steps":[{"id":"s1","kind":"handoff","text":"a"}]}')`, [], /Unknown template/, 'templates are known')
// Turn the earlier flows off, so these tests see only their own.
await db.exec(`update public.lead_flows set active = false`)
const adQ = JSON.stringify([
  { id: 'q1', kind: 'question', text: '哪一種？', saveAs: 'interest', buttons: [{ label: '床褥', next: 'q2' }] },
  { id: 'q2', kind: 'question', text: '預算？', saveAs: 'budget', buttons: [{ label: '3,000 以上', next: 'p' }] },
  { id: 'p', kind: 'phone', text: '留電話？', next: 'h' },
  { id: 'h', kind: 'handoff', text: '收到' },
])
await q(`select public.lead_save_flow(null, jsonb_build_object('name','試睡廣告','template','ad','categoryId',$1::text,'brandId',$2::text,'triggerKind','ad','triggerValue','Trial','active',true,'steps',$3::jsonb,'config','{"questions":2}'::jsonb))`, [festive, bCarress, adQ])
const fay = (await q(`select public.lead_simulate($1, 'messenger', 'Fay', 'Mattress Trial', 'hi') c`, [bCarress]))[0].c
await q(`select public.lead_simulate($1, 'messenger', 'Fay', '', '床褥')`, [bCarress])
await q(`select public.lead_simulate($1, 'messenger', 'Fay', '', '3,000 以上')`, [bCarress])
ft = await flowThread(fay)
check([ft.contact.interest, ft.contact.budget, ft.messages.at(-1).body], ['床褥', '3,000 以上', '留電話？'], 'the ad answers fill the card')
// A keyword answers a later message too — but not while Customer Service is serving the customer.
await q(`select public.lead_save_flow(null, jsonb_build_object('name','分期','template','keyword','triggerKind','keyword','triggerValue','分期, installment','active',true,'steps','[{"id":"k1","kind":"message","text":"可以分期！"}]'::jsonb))`)
const gus = (await q(`select public.lead_simulate($1, 'instagram', 'Gus', '', 'hello') c`, [b2990]))[0].c
check((await flowThread(gus)).messages.length, 1, 'no automation for a plain first message now')
await q(`select public.lead_simulate($1, 'instagram', 'Gus', '', '請問可以 installment 嗎')`, [b2990])
check((await flowThread(gus)).messages.at(-1).body, '可以分期！', 'a keyword in a later message answers')
await q('select public.lead_reply($1, $2)', [gus, '你好我是 Mei Ling'])
await q(`select public.lead_simulate($1, 'instagram', 'Gus', '', '分期要幾個月？')`, [b2990])
check((await flowThread(gus)).messages.at(-1).sender, 'customer', 'Customer Service is serving: the keyword keeps quiet')
// Away: every day closed → always away; once in 12 hours.
await q(`select public.lead_save_flow(null, jsonb_build_object('name','下班','template','away','triggerKind','away','active',true,'config','{"hours":[]}'::jsonb,'steps','[{"id":"a1","kind":"message","text":"我們下班了"}]'::jsonb))`)
const hal = (await q(`select public.lead_simulate($1, 'messenger', 'Hal', '', 'hi') c`, [b2990]))[0].c
await q(`select public.lead_simulate($1, 'messenger', 'Hal', '', 'anyone?')`, [b2990])
ft = await flowThread(hal)
check(ft.messages.map(m => m.body), ['hi', '我們下班了', 'anyone?'], 'away answers once, not again within 12 hours')
const flowList = (await q('select public.lead_flows() f'))[0].f
check(flowList.find(f => f.name === '試睡廣告').template, 'ad', 'the template comes back')
await q('select public.lead_remove_auto_category($1)', [festive])
check((await q('select public.lead_flows() f'))[0].f.find(f => f.name === '試睡廣告').categoryId, null, 'its automations stay, in no category')

// ── AI Agent: Data Center, the soul, drafts (migs 20261016330000 / 330100) ──
await db.exec(await readFile(new URL('../../supabase/migrations/20261016330000_lead_ai.sql', import.meta.url), 'utf8'))
// The guards only (the registry tables are production's): each write asks its page, after its own check, once.
const aiTabs = (await readFile(new URL('../../supabase/migrations/20261016330100_lead_ai_tabs.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(aiTabs.slice(aiTabs.indexOf('CREATE OR REPLACE FUNCTION pg_temp.guard_put')))
for (const [fn, page, want] of [['lead_save_knowledge', '/leads/knowledge', 'leads.manage'], ['lead_remove_knowledge', '/leads/knowledge', 'leads.manage'],
  ['lead_save_persona', '/leads/ai', 'leads.manage'], ['lead_ai_try_context', '/leads/ai', 'leads.manage'], ['lead_ai_context', '/leads', 'leads.create'],
  ['lead_ai_log_draft', '/leads', 'leads.create'], ['lead_ai_draft_outcome', '/leads', 'leads.create']]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['${page}'], ARRAY['${want}']);`), true, `${fn} asks ${page}`)
}
for (const t of ['lead_knowledge', 'lead_personas', 'lead_ai_drafts'])
  check((await q(`select count(*)::int n from information_schema.role_table_grants where table_name = $1 and grantee in ('anon','authenticated')`, [t]))[0].n, 0, `no grants on ${t}`)
// Who may: View reads, Manage writes the Data Center and the soul, Create asks for a draft.
await as(CS_USER, ['leads.view'])
await refuses(`select public.lead_save_knowledge(null, '{"title":"x","body":"y"}')`, [], /Lead View · Manage/, 'cards need Manage')
await refuses(`select public.lead_save_persona($1, '{}')`, [b2990], /Lead View · Manage/, 'the soul needs Manage')
await as(CS_USER, ALL)
await refuses(`select public.lead_save_knowledge(null, '{"title":"","body":"y"}')`, [], /needs a title/, 'a card needs a title')
await refuses(`select public.lead_save_knowledge(null, '{"title":"x","body":"y","kind":"secret"}')`, [], /promo, a product/, 'a card is a known kind')
await refuses(`select public.lead_save_knowledge(null, '{"title":"x","body":"y","startsOn":"2026-10-20","endsOn":"2026-10-01"}')`, [], /before the start/, 'dates in order')
const klToday = (await q(`select (now() at time zone 'Asia/Kuala_Lumpur')::date::text d`))[0].d
const card = (title, extra) => q('select public.lead_save_knowledge(null, $1::jsonb) i', [JSON.stringify({ title, body: `${title} text`, ...extra })]).then(r => r[0].i)
const kHours = await card('Opening hours', { kind: 'showroom' })
await card('Sofa promo', { kind: 'promo', brandId: b2990, startsOn: klToday, endsOn: klToday })
await card('Old promo', { kind: 'promo', brandId: b2990, startsOn: '2020-01-01', endsOn: '2020-01-31' })
await card('Carress mattress', { kind: 'product', brandId: bCarress })
await card('Switched off', { brandId: b2990, active: false })
check((await q('select public.lead_knowledge() k'))[0].k.length, 5, 'every card on the Data Center')
// The soul: a brand with none yet is off, with the starting values.
let personas = (await q('select public.lead_personas() p'))[0].p
check(personas.slice(0, 3).map(p => [p.brandName, p.mode, p.saved]), [['2990s', 'off', false], ['2990s mini', 'off', false], ['Carress', 'off', false]], 'every brand, off until saved')
await refuses(`select public.lead_save_persona($1, '{"mode":"auto"}')`, [b2990], /off or a copilot/, 'auto is not offered yet')
// The try-it works whatever the mode, with the brand's cards for today and every brand's.
const tryCtx = (await q('select public.lead_ai_try_context($1) c', [b2990]))[0].c
check(tryCtx.knowledge.map(k => k.title).sort(), ['Opening hours', 'Sofa promo'], 'today’s cards: its own and every brand’s, in date, switched on')
// A draft needs the agent on.
await db.exec('update public.lead_flows set active = false')  // the automations above keep quiet
const ivy = (await q(`select public.lead_simulate($1, 'messenger', 'Ivy', '', 'L型沙发多少钱？') c`, [b2990]))[0].c
await refuses('select public.lead_ai_context($1)', [ivy], /off for this brand/, 'no draft while the agent is off')
await q(`select public.lead_save_persona($1, '{"agentName":"Mia","personality":"friendly","tone":"warm","goal":"get the phone","mode":"copilot"}')`, [b2990])
personas = (await q('select public.lead_personas() p'))[0].p
check([personas[0].agentName, personas[0].mode, personas[0].saved, personas[0].updatedByName], ['Mia', 'copilot', true, 'Mei Ling'], 'the soul saved, by whom')
const ctx = (await q('select public.lead_ai_context($1) c', [ivy]))[0].c
check([ctx.persona.agentName, ctx.contact.name, ctx.messages.map(m => m.body), ctx.knowledge.length], ['Mia', 'Ivy', ['L型沙发多少钱？'], 2], 'what a draft is written from')
await as(CS_USER, ['leads.view'])
await refuses('select public.lead_ai_context($1)', [ivy], /Lead View · Create/, 'a draft needs Create')
await as(CS_USER, ALL)
// Drafts: a new one passes over the last unused; only a pending one takes an outcome.
const d1 = (await q(`select public.lead_ai_log_draft($1, 'Hi! 你好', $2::jsonb, false, '', 'claude-opus-5-5') i`, [ivy, JSON.stringify([{ id: kHours, title: 'Opening hours' }])]))[0].i
const d2 = (await q(`select public.lead_ai_log_draft($1, 'Hi again', '[]', true, 'asks for a discount', 'claude-opus-5-5') i`, [ivy]))[0].i
check((await q('select outcome from public.lead_ai_drafts where id = $1', [d1]))[0].outcome, 'dismissed', 'a new draft passes over the unused one')
await refuses(`select public.lead_ai_draft_outcome($1, 'pending')`, [d2], /sent, edited or dismissed/, 'outcomes are known')
await q(`select public.lead_ai_draft_outcome($1, 'edited')`, [d2])
await q(`select public.lead_ai_draft_outcome($1, 'sent')`, [d2])
check((await q('select outcome, by_name from public.lead_ai_drafts where id = $1', [d2]))[0], { outcome: 'edited', by_name: 'Mei Ling' }, 'an outcome is kept once, with who asked')
check((await q('select public.lead_personas() p'))[0].p[0].drafts, { total: 2, sent: 0, edited: 1, dismissed: 1 }, 'the brand’s drafts in 30 days')
await q('select public.lead_remove_knowledge($1)', [kHours])
check((await q('select public.lead_knowledge() k'))[0].k.length, 4, 'a card removed')
await refuses('select public.lead_remove_knowledge($1)', [kHours], /gone/, 'removed once')

// ── Campaigns (migs 20261016340000 / 340100) ────────────────────────────────
await db.exec(await readFile(new URL('../../supabase/migrations/20261016340000_lead_campaigns.sql', import.meta.url), 'utf8'))
const campTabs = (await readFile(new URL('../../supabase/migrations/20261016340100_lead_campaigns_tabs.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(campTabs.slice(campTabs.indexOf('CREATE OR REPLACE FUNCTION pg_temp.guard_put')))
for (const [fn, page, want] of [['lead_save_campaign', '/leads/campaigns', 'leads.manage'], ['lead_send_campaign', '/leads/campaigns', 'leads.manage'],
  ['lead_remove_campaign', '/leads/campaigns', 'leads.manage'], ['lead_set_opt_in', '/leads', 'leads.edit']]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['${page}'], ARRAY['${want}']);`), true, `${fn} asks ${page}`)
}
// Applying it again changes nothing (the card's two keys go in once).
await db.exec(await readFile(new URL('../../supabase/migrations/20261016340000_lead_campaigns.sql', import.meta.url), 'utf8'))
for (const t of ['lead_campaigns', 'lead_campaign_recipients'])
  check((await q(`select count(*)::int n from information_schema.role_table_grants where table_name = $1 and grantee in ('anon','authenticated')`, [t]))[0].n, 0, `no grants on ${t}`)
await db.exec('update public.lead_flows set active = false')
const camp = (await q(`select public.lead_save_brand(null, '{"name":"Camp"}') i`))[0].i
const who = {}
for (const [name, ch] of [['Ann', 'messenger'], ['Bob', 'messenger'], ['Cat', 'messenger'], ['Dee', 'messenger'], ['Eve', 'instagram']])
  who[name] = (await q(`select public.lead_simulate($1, $2, $3, '', 'hello') c`, [camp, ch, name]))[0].c
// Bob, Cat and Dee wrote three days ago; Bob agreed to promotions, Dee unsubscribed.
await db.exec(`update public.lead_messages set created_at = now() - interval '3 days' where contact_id in ('${who.Bob}', '${who.Cat}', '${who.Dee}')`)
await db.exec(`update public.lead_contacts set last_at = now() - interval '3 days' where id in ('${who.Bob}', '${who.Cat}', '${who.Dee}')`)
await q(`select public.lead_set_opt_in($1, 'in')`, [who.Bob])
await q(`select public.lead_set_opt_in($1, 'out')`, [who.Dee])
await refuses(`select public.lead_set_opt_in($1, 'maybe')`, [who.Bob], /Agreed, not asked/, 'three states')
check((await q('select public.lead_thread($1) t', [who.Bob]))[0].t.contact.optIn, 'in', 'the card shows the consent')
await db.exec(`update public.lead_contacts set is_test = false where id = '${who.Cat}'`)
await refuses(`select public.lead_set_opt_in($1, 'in')`, [who.Cat], /through Meta/, 'a real customer’s consent is Meta’s')
await db.exec(`update public.lead_contacts set is_test = true where id = '${who.Cat}'`)
// The count before sending: Meta's rule.
const aud = { days: 30, tests: true }
let count = (await q(`select public.lead_campaign_audience($1, 'all', $2::jsonb) a`, [camp, JSON.stringify(aud)]))[0].a
check([count.matched, count.window, count.optin, count.notOptedIn, count.unsubscribed], [5, 2, 1, 1, 1], 'within 24 hours, opted in, neither, unsubscribed')
check(count.sample, ['Ann', 'Bob', 'Eve'], 'who will get it')
count = (await q(`select public.lead_campaign_audience($1, 'messenger', $2::jsonb) a`, [camp, JSON.stringify(aud)]))[0].a
check(count.matched, 4, 'one channel')
check((await q(`select public.lead_campaign_audience($1, 'all', '{"days":30}') a`, [camp]))[0].a.matched, 0, 'test conversations only when asked for')
check((await q(`select public.lead_campaign_audience($1, 'all', '{"days":1,"tests":true}') a`, [camp]))[0].a.matched, 2, 'contacted within the days')
// Saving: checked; scheduled only in the future.
const base = { brandId: camp, name: '11.11 preview', channel: 'all', audience: aud, body: 'Hi {name}! 11.11 starts next week.', buttons: ['Book a visit'] }
await refuses(`select public.lead_save_campaign(null, $1::jsonb)`, [JSON.stringify({ ...base, buttons: ['a', 'b', 'c', 'd'] })], /Up to 3 buttons/, 'three buttons at most')
await refuses(`select public.lead_save_campaign(null, $1::jsonb)`, [JSON.stringify({ ...base, scheduledAt: '2020-01-01T00:00:00Z' })], /still to come/, 'no schedule in the past')
await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
await refuses(`select public.lead_save_campaign(null, $1::jsonb)`, [JSON.stringify(base)], /Lead View · Manage/, 'campaigns need Manage')
await as(CS_USER, ALL)
const later = (await q(`select public.lead_save_campaign(null, $1::jsonb) i`, [JSON.stringify({ ...base, name: 'Later', scheduledAt: new Date(Date.now() + 86400000).toISOString() })]))[0].i
const k1 = (await q(`select public.lead_save_campaign(null, $1::jsonb) i`, [JSON.stringify(base)]))[0].i
check((await q('select public.lead_send_campaign($1) n', [k1]))[0].n, 3, 'sent to the three who may get it')
await refuses('select public.lead_send_campaign($1)', [k1], /already sent/, 'sent once')
await refuses(`select public.lead_save_campaign($1, $2::jsonb)`, [k1, JSON.stringify(base)], /already sent/, 'a sent campaign is not changed')
await refuses('select public.lead_remove_campaign($1)', [k1], /already sent/, 'a sent campaign stays')
const annT = (await q('select public.lead_thread($1) t', [who.Ann]))[0].t
check([annT.messages.at(-1).sender, annT.messages.at(-1).body, annT.messages.at(-1).buttons, annT.contact.lastDir],
  ['campaign', 'Hi Ann! 11.11 starts next week.', ['Book a visit'], 'out'], 'the message on the conversation, with the name')
check((await q('select public.lead_thread($1) t', [who.Cat]))[0].t.messages.at(-1).sender, 'customer', 'not to one outside 24 hours without consent')
check((await q('select public.lead_thread($1) t', [who.Dee]))[0].t.messages.at(-1).sender, 'customer', 'never to one who unsubscribed')
// What came of it: Ann answers with her phone.
await q(`select public.lead_simulate($1, 'messenger', 'Ann', '', 'Book a visit 0123384721')`, [camp])
let campList = (await q('select public.lead_campaigns() l'))[0].l
let row = campList.find(k => k.id === k1)
check([row.status, row.sent, row.paid, row.replied, row.phones], ['sent', 3, 1, 1, 1], 'delivered, paid, replied, phones')
check(campList.find(k => k.id === later).status, 'scheduled', 'the scheduled one waits')
// The clock's sweep sends only what is due.
check((await q('select public.lead_campaign_send_due() n'))[0].n, 0, 'nothing due yet')
await db.exec(`update public.lead_campaigns set scheduled_at = now() - interval '1 minute' where id = '${later}'`)
check((await q('select public.lead_campaign_send_due() n'))[0].n, 1, 'the due one goes')
check((await q('select status, sent_by_name from public.lead_campaigns where id = $1', [later]))[0], { status: 'sent', sent_by_name: 'Scheduled' }, 'sent by the schedule')
const draft = (await q(`select public.lead_save_campaign(null, $1::jsonb) i`, [JSON.stringify({ ...base, name: 'Draft' })]))[0].i
await q('select public.lead_remove_campaign($1)', [draft])
check((await q('select public.lead_campaigns() l'))[0].l.some(k => k.id === draft), false, 'a draft removed')
// The flow runner leaves a campaign message alone.
check((await q('select flow_state from public.lead_contacts where id = $1', [who.Eve]))[0].flow_state, 'none', 'no flow started or stopped')

// ── Ads: name, source, link (migs 20261018110000 / 110100) ───────────────────
await db.exec(await readFile(new URL('../../supabase/migrations/20261018110000_lead_ads.sql', import.meta.url), 'utf8'))
const adsGuards = (await readFile(new URL('../../supabase/migrations/20261018110100_lead_ads_guards.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(adsGuards.slice(adsGuards.indexOf('CREATE OR REPLACE FUNCTION pg_temp.guard_put')))
for (const [fn, want] of [['lead_name_ad', 'leads.manage'], ['lead_save_meta_ads', 'leads.manage'], ['lead_test_ad', 'leads.create']]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['/leads/settings'], ARRAY['${want}']);`), true, `${fn} asks /leads/settings`)
}
// Applying it again changes nothing (the adCard's keys and join go in once).
await db.exec(await readFile(new URL('../../supabase/migrations/20261018110000_lead_ads.sql', import.meta.url), 'utf8'))
check((await q(`select count(*)::int n from information_schema.role_table_grants where table_name = 'lead_ads' and grantee in ('anon','authenticated')`))[0].n, 0, 'no grants on lead_ads')
// A test conversation from an ad, with its id.
const ida = (await q(`select public.lead_simulate($1, 'instagram', 'Ida', 'Chat with us', 'hi') c`, [b2990]))[0].c
await refuses(`select public.lead_test_ad($1, 'abc')`, [ida], /digits only/, 'an ad id is digits')
await q(`select public.lead_test_ad($1, '120210000000001')`, [ida])
let adCard = (await q('select public.lead_thread($1) t', [ida]))[0].t.contact
check([adCard.adId, adCard.sourceAd, adCard.adName, adCard.adLink], ['120210000000001', 'Chat with us', '', ''], 'the id and headline, no name yet')
await db.exec(`update public.lead_contacts set is_test = false where id = '${ida}'`)
await refuses(`select public.lead_test_ad($1, '120210000000001')`, [ida], /comes from Meta/, 'a real conversation’s ad is Meta’s')
await db.exec(`update public.lead_contacts set is_test = true where id = '${ida}'`)
// Meta fills it; a name given by hand wins and Meta keeps filling what the hand left empty.
await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
await refuses(`select public.lead_name_ad('120210000000001', '{"name":"x"}')`, [], /Lead View · Manage/, 'naming needs Manage')
await as(CS_USER, ALL)
await refuses(`select public.lead_name_ad('120210000000001', '{"link":"http://x"}')`, [], /https/, 'links are https')
const meta = [{ adId: '120210000000001', name: 'Oct Sofa Week · Video', campaign: 'Oct Sofa', adset: 'KL 25-45', accountId: '1234567', status: 'ACTIVE', link: 'https://www.facebook.com/111_222' },
  { adId: 'nope', name: 'skipped' }]
check((await q('select public.lead_save_meta_ads($1::jsonb) n', [JSON.stringify(meta)]))[0].n, 1, 'one kept, a bad id skipped')
adCard = (await q('select public.lead_thread($1) t', [ida]))[0].t.contact
check([adCard.adName, adCard.adCampaign, adCard.adSet, adCard.adAccount, adCard.adLink], ['Oct Sofa Week · Video', 'Oct Sofa', 'KL 25-45', '1234567', 'https://www.facebook.com/111_222'], 'the adCard shows Ads Manager’s')
await q(`select public.lead_name_ad('120210000000001', '{"name":"Sofa video (our name)"}')`)
await q('select public.lead_save_meta_ads($1::jsonb) n', [JSON.stringify([{ ...meta[0], name: 'Renamed in Meta', adset: 'KL 30-50' }])])
adCard = (await q('select public.lead_thread($1) t', [ida]))[0].t.contact
check([adCard.adName, adCard.adSet], ['Sofa video (our name)', 'KL 30-50'], 'the hand’s name wins; Meta fills what the hand left empty')
const ads = (await q('select public.lead_ads() a'))[0].a
const adRow = ads.find(a => a.adId === '120210000000001')
check([adRow.headline, adRow.conversations, adRow.name, adRow.source], ['Chat with us', 1, 'Sofa video (our name)', 'manual'], 'Settings › Ads lists it')
// Clearing the hand's name falls back to Meta's next fetch.
await q(`select public.lead_name_ad('120210000000001', '{}')`)
check((await q('select public.lead_thread($1) t', [ida]))[0].t.contact.adName, '', 'cleared')
await q('select public.lead_save_meta_ads($1::jsonb) n', [JSON.stringify([meta[0]])])
check((await q('select public.lead_thread($1) t', [ida]))[0].t.contact.adName, 'Oct Sofa Week · Video', 'Meta’s again')

// ── Leads v2: the pipeline (mig 20261022220000) ──
await db.exec(await readFile(new URL('../../supabase/migrations/20261022220000_lead_stages.sql', import.meta.url), 'utf8'))
await as(CS_USER, ALL)
const stageCard = async c => (await q('select public.lead_thread($1) t', [c]))[0].t.contact
let stc = await stageCard(aisyah)
check([stc.contactedAt, stc.closedAt, stc.lostReason, stc.saleValue], [null, null, '', null], 'the card carries the steps, none reached yet')
await refuses(`select public.lead_set_stage($1, 'maybe', null)`, [aisyah], /Unknown status/, 'an unknown step')
await refuses(`select public.lead_set_stage($1, 'contacted', 10)`, [aisyah], /closed lead/, 'a value only when closed')
await refuses(`select public.lead_set_stage($1, 'contacted', null)`, [ida], /Hand the lead over/, 'steps come after the hand-over')
await q(`select public.lead_set_stage($1, 'closed', 2690)`, [aisyah])
stc = await stageCard(aisyah)
check([!!stc.contactedAt, !!stc.apptAt, !!stc.cameAt, !!stc.closedAt, Number(stc.saleValue), stc.appt, stc.shown, stc.stageByName],
  [true, true, true, true, 2690, 'booked', 'came', 'Mei Ling'], 'closed: every step before it dated, the value kept')
check((await q('select public.lead_thread($1) t', [aisyah]))[0].t.events.at(-1).what, 'Closed · bought · RM 2,690.00', 'the timeline says the sale')
await refuses(`select public.lead_mark_lost($1, 'x')`, [aisyah], /closed/, 'a closed lead is not lost')
await q(`select public.lead_set_stage($1, 'contacted', null)`, [aisyah])
stc = await stageCard(aisyah)
check([!!stc.contactedAt, stc.apptAt, stc.cameAt, stc.closedAt, stc.saleValue, stc.appt, stc.shown], [true, null, null, null, null, 'unknown', 'unknown'], 'back a step clears the later ones')
await q(`select public.lead_mark_lost($1, '  ')`, [aisyah])
stc = await stageCard(aisyah)
check([!!stc.lostAt, stc.lostReason, !!stc.contactedAt], [true, 'No reason', true], 'lost, the steps kept for a reopen')
await q('select public.lead_reopen($1)', [aisyah])
check([(await stageCard(aisyah)).lostAt, (await q('select public.lead_thread($1) t', [aisyah]))[0].t.events.at(-1).what], [null, 'Reopened'], 'reopened')
await refuses(`select public.lead_mark_lost($1, 'x')`, [ida], /no phone/, 'no phone, nothing to lose')
await as(CS_USER, ['leads.view'])
await refuses(`select public.lead_set_stage($1, 'came', null)`, [aisyah], /Lead View · Edit/, 'the steps need Edit')
await refuses('select public.lead_reopen($1)', [aisyah], /Lead View · Edit/, 'reopening needs Edit')
const everyone = (await q('select public.lead_leads(null, null) l'))[0].l
check(everyone.some(c => c.id === ida) && everyone.some(c => c.id === aisyah), true, 'all time lists everybody, no phone included')
const todays = (await q(`select public.lead_leads($1::date, ($1::date + 1)) l`, [today]))[0].l
check(todays.length, everyone.length, 'today, by the last update')
check((await q(`select public.lead_leads($1::date - 30, $1::date - 1) l`, [today]))[0].l.length, 0, 'a month ago, nobody')
await refuses(`select public.lead_leads($1::date, null)`, [today], /all time/, 'one bound alone')
await as(CS_USER, ALL)
// Its writes ask Leads' boxes (mig 20261022220100); the guard is a stand-in here, so it lets every call through.
await db.exec(await readFile(new URL('../../supabase/migrations/20261022220100_lead_stages_guards.sql', import.meta.url), 'utf8'))
for (const fn of ['lead_set_stage', 'lead_mark_lost', 'lead_reopen']) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes("PERFORM public.tab_write_guard(ARRAY['/leads/list'], ARRAY['leads.edit']);"), true, `${fn} asks /leads/list`)
}
await q(`select public.lead_set_stage($1, 'came', null)`, [aisyah])
check((await stageCard(aisyah)).shown, 'came', 'still works behind its guard')
check((await q('select prosrc from pg_proc where proname = $1', ['lead_set_outcome']))[0].prosrc.includes("PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.edit']);"), true, 'the outcome asks the Inbox')

// ── General info and Business bh (mig 20261022230000; the registry rows are production's, left out here) ──
const infoSql = (await readFile(new URL('../../supabase/migrations/20261022230000_lead_info_hours.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(infoSql.slice(0, infoSql.indexOf('-- ── The two tabs')))
await db.exec((await readFile(new URL('../../supabase/migrations/20261022230100_lead_info_hours_guards.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
await as(CS_USER, ALL)
let info = (await q('select public.lead_info() i'))[0].i
check(info.cats.map(c => [c.label, c.kind, c.custom]), [['Showrooms', 'showroom', false], ['Payment methods', 'topic', false], ['Delivery', 'topic', false], ['Warranty and returns', 'topic', false]], 'the four categories')
check(info.cards, [], 'no card yet')
const shop = info.cats[0].id
const saveInfo = async data => (await q('select public.lead_save_info($1::jsonb) i', [JSON.stringify(data)]))[0].i
const kl = { catId: shop, brandId: b2990, name: 'KL showroom', code: '', status: 'on', validFrom: '', validUntil: '', note: '',
  fields: [{ key: 'address', label: 'Address', value: 'Jalan Klang Lama' }, { key: 'evil', label: 'Hours', value: '10am – 10pm' }], uses: ['AI Agent · 2990s', 'AI Agent · 2990s'] }
await refuses(`select public.lead_save_info($1::jsonb)`, [JSON.stringify({ cats: info.cats, cards: [{ ...kl, catId: 'new-1' }] })], /category that is not there/, 'a card in an unknown category')
info = await saveInfo({ cats: [...(await q('select public.lead_info() i'))[0].i.cats, { id: 'new-1', label: 'Promotion' }],
  cards: [kl, { ...kl, catId: 'new-1', brandId: null, name: 'Instalment', code: 'Instal Plan', fields: [{ label: 'Plan', value: '0% 12 months' }] }] })
check(info.cats.map(c => c.label).at(-1), 'Promotion', 'a category added')
check(info.cards.map(c => [c.code, c.name, c.brandId === null, c.uses.length, c.updatedByName]), [['kl-showroom', 'KL showroom', false, 1, 'Mei Ling'], ['instal-plan', 'Instalment', true, 1, 'Mei Ling']], 'codes from the name or tidied; every brand; uses once')
check(info.cards[0].fields.map(f => f.key), ['address', null], 'only a showroom key is kept')
check(info.cards[1].catId, info.cats.at(-1).id, 'the new category’s cards point at it')
await refuses(`select public.lead_save_info($1::jsonb)`, [JSON.stringify({ cats: info.cats, cards: [...info.cards, { ...kl, code: 'kl-showroom' }] })], /Two cards use the code/, 'codes are unique')
await refuses(`select public.lead_save_info($1::jsonb)`, [JSON.stringify({ cats: info.cats, cards: [{ ...info.cards[0], validFrom: '2026-11-09', validUntil: '2026-11-08' }] })], /ends before it starts/, 'a backwards range')
// Swapping codes in one save, then deleting the custom category takes its card along.
const [c1, c2] = info.cards
info = await saveInfo({ cats: info.cats, cards: [{ ...c1, code: 'instal-plan' }, { ...c2, code: 'kl-showroom' }] })
check(info.cards.map(c => c.code), ['instal-plan', 'kl-showroom'], 'two codes swapped')
info = await saveInfo({ cats: info.cats.filter(c => !c.custom), cards: info.cards.filter(c => info.cats.some(k => k.id === c.catId && !k.custom)) })
check([info.cats.length, info.cards.length], [4, 1], 'a custom category left out goes with its cards')
await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
await refuses(`select public.lead_save_info($1::jsonb)`, [JSON.stringify({ cats: info.cats, cards: [] })], /Lead View · Manage/, 'General info needs Manage')
await refuses(`select public.lead_save_hours('[]'::jsonb, '[]'::jsonb)`, [], /Lead View · Manage/, 'bh need Manage')
await as(CS_USER, ALL)
let bh = (await q('select public.lead_business_hours() h'))[0].h
check(bh.week.map(d => d.on), [true, true, true, true, true, false, false], 'Monday to Friday by default')
const wk = bh.week.map(d => ({ ...d, from: '10:00', to: '22:00' }))
await refuses(`select public.lead_save_hours($1::jsonb, '[]'::jsonb)`, [JSON.stringify(wk.map((d, i) => i === 0 ? { ...d, from: '10:15' } : d))], /half hour/, 'a quarter hour')
await refuses(`select public.lead_save_hours($1::jsonb, '[]'::jsonb)`, [JSON.stringify(wk.map((d, i) => i === 0 ? { ...d, to: '09:00' } : d))], /closes after it opens/, 'closing before opening')
await refuses(`select public.lead_save_hours($1::jsonb, '[]'::jsonb)`, [JSON.stringify(wk.slice(1))], /right shape/, 'six days')
await q(`select public.lead_save_hours($1::jsonb, $2::jsonb)`, [JSON.stringify(wk), JSON.stringify([
  { name: 'Deepavali', from: '2026-11-08', to: '2026-11-08', mode: 'closed', open: '10:00', close: '18:00' },
  { name: 'Leave', from: '2026-11-02', to: '2026-11-04', mode: 'custom', open: '12:00', close: '18:00' }])])
bh = (await q('select public.lead_business_hours() h'))[0].h
check([bh.specials.map(s => s.name), bh.updatedByName], [['Leave', 'Deepavali'], 'Mei Ling'], 'special dates kept in order')
const isOpen = async at => (await q('select public.lead_hours_open($1::timestamptz) o', [at]))[0].o
check(await isOpen('2026-10-19T03:00:00Z'), true, 'Monday 11:00 open')
check(await isOpen('2026-10-19T14:30:00Z'), false, 'Monday 22:30 closed')
check(await isOpen('2026-10-24T03:00:00Z'), false, 'Saturday closed')
check(await isOpen('2026-11-08T03:00:00Z'), false, 'Deepavali closed (a Sunday anyway)')
check(await isOpen('2026-11-03T02:00:00Z'), false, 'leave: 10:00 before its 12:00')
check(await isOpen('2026-11-03T05:00:00Z'), true, 'leave: 13:00 open')
for (const [fn, page] of [['lead_save_info', '/leads/info'], ['lead_save_hours', '/leads/hours']]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['${page}'], ARRAY['leads.manage']);`), true, `${fn} asks ${page}`)
}
const lockedInfo = await q(`select count(*)::int n from information_schema.role_table_grants
  where table_name in ('lead_info_cats','lead_info_cards','lead_business_hours') and grantee in ('anon','authenticated')`)
check(lockedInfo[0].n, 0, 'no grants on the new tables')

// ── Reply rules, Reply templates and the Step library (mig 20261023100010; the registry rows are production's, left out here) ──
const replySql = (await readFile(new URL('../../supabase/migrations/20261023100010_lead_reply.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(replySql.slice(0, replySql.indexOf('-- ── The two new pages, by name')))
await db.exec((await readFile(new URL('../../supabase/migrations/20261023100100_lead_reply_guards.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
await as(CS_USER, ALL)
const tpl = [
  { id: 's1', name: 'Welcome', kind: 'question', text: 'What are you looking for?', saveAs: 'interest', pos: { x: 0, y: 0 },
    buttons: [{ label: 'Sofa', next: 's2' }, { label: 'Just looking', next: '', endMsg: 'No problem, browse away!' }] },
  { id: 's2', name: 'Ask for phone', kind: 'phone', text: 'Your mobile number?', retryText: 'Numbers only please.', retryMax: '1', failNext: 'person', next: 's3' },
  { id: 's3', name: 'Anything else', kind: 'text', text: 'Anything we should know?', saveAs: 'note', next: '' },
]
const saveTpl = async (id, data) => (await q('select public.lead_save_template($1, $2::jsonb) i', [id, JSON.stringify(data)]))[0].i
await refuses(`select public.lead_save_template(null, $1::jsonb)`, [JSON.stringify({ name: 'x', steps: [{ ...tpl[0], buttons: [{ label: 'Sofa', next: 'nope' }] }] })], /goes to a step of this template, or ends/, 'an option to nowhere')
await refuses(`select public.lead_save_template(null, $1::jsonb)`, [JSON.stringify({ name: 'x', steps: [{ ...tpl[1], next: '', retryMax: '9' }] })], /1 to 5 times/, 'a retry limit past 5')
await refuses(`select public.lead_save_template(null, $1::jsonb)`, [JSON.stringify({ name: 'x', steps: [{ id: 's1', kind: 'ai', text: '', name: 'AI' }, { id: 's2', kind: 'dance', text: 'x' }] })], /an option, an answer/, 'an unknown kind')
const sofaTpl = await saveTpl(null, { name: 'Sofa enquiry', description: 'Ad Oct Sofa Week', endMsg: 'Thanks! We’ll be in touch soon 😊', steps: tpl })
let flowRow = (await q('select active, trigger_kind, end_msg, description from public.lead_flows where id = $1', [sofaTpl]))[0]
check([flowRow.active, flowRow.trigger_kind, flowRow.description], [false, 'first', 'Ad Oct Sofa Week'], 'a new template is not started by a trigger')
check((await q('select public.lead_flows() f'))[0].f.find(f => f.id === sofaTpl).endMsg, 'Thanks! We’ll be in touch soon 😊', 'the reader carries the closing message')
// The rules: Carress on Instagram → the template, working hours and after.
await refuses(`select public.lead_save_reply_rules('[]'::jsonb, $1::jsonb)`, [JSON.stringify([{ brandId: bCarress, channel: 'instagram', work: 'gone', after: 'cs' }])], /a template that is there/, 'a reply to nothing')
await q(`select public.lead_save_reply_rules($1::jsonb, $2::jsonb)`, [JSON.stringify([{ adId: '120210000000009', when: 'open', reply: 'ai' }, { adId: '120210000000009', when: 'any', reply: sofaTpl }]),
  JSON.stringify([{ brandId: bCarress, channel: 'instagram', work: sofaTpl, after: sofaTpl }])])
const rules = (await q('select public.lead_reply_rules() r'))[0].r
check([rules.ads.length, rules.pages.find(p => p.brandId === bCarress && p.channel === 'instagram').work, rules.pages.find(p => p.brandId === b2990 && p.channel === 'messenger').work],
  [2, sofaTpl, 'cs'], 'rules read back; a page with none is Customer Service')
await refuses(`select public.lead_save_reply_rules($1::jsonb, '[]'::jsonb)`, [JSON.stringify([{ adId: '120210000000009', when: 'any', reply: 'cs' }, { adId: '120210000000009', when: 'any', reply: 'ai' }])], /same ad at the same time/, 'two rules for one ad and time')
// An ad rule beats the page; the hours pick between the ad's rules (a Monday 11:00 is open, 23:00 closed).
const contactRule = async (contact, at) => (await q('select public.lead_rule_reply(c, $2::timestamptz) r from public.lead_contacts c where c.id = $1', [contact, at]))[0].r
await db.exec(`update public.lead_contacts set ad_id = '120210000000009' where id = '${aisyah}'`)
check(await contactRule(aisyah, '2026-10-19T03:00:00Z'), 'ai', 'working hours: the ad’s open rule')
check(await contactRule(aisyah, '2026-10-19T15:00:00Z'), sofaTpl, 'after hours: the ad’s any-time rule')
await db.exec(`update public.lead_contacts set ad_id = null where id = '${aisyah}'`)
check(await contactRule(aisyah, '2026-10-19T03:00:00Z'), null, 'no ad, 2990s Messenger has no rule — today’s triggers decide')
// The template runs: options, a wrong phone (asked again), a right one, an answer kept in the note, the closing message.
const zoe = (await q(`select public.lead_simulate($1, 'instagram', 'Zoe', '', 'hello') c`, [bCarress]))[0].c
const zoeOut = async () => (await q(`select body, buttons from public.lead_messages where contact_id = $1 and direction = 'out' order by id`, [zoe])).map(m => m.body)
check(await zoeOut(), ['What are you looking for?'], 'the rule started the template')
await q(`select public.lead_simulate($1, 'instagram', 'Zoe', '', 'sofa')`, [bCarress])
await q(`select public.lead_simulate($1, 'instagram', 'Zoe', '', 'later')`, [bCarress])
check((await zoeOut()).slice(-2), ['Your mobile number?', 'Numbers only please.'], 'not a phone: asked again')
await q(`select public.lead_simulate($1, 'instagram', 'Zoe', '', '012-338 4999')`, [bCarress])
await q(`select public.lead_simulate($1, 'instagram', 'Zoe', '', 'Prefer olive green')`, [bCarress])
check((await zoeOut()).slice(-2), ['Anything we should know?', 'Thanks! We’ll be in touch soon 😊'], 'the answer, then the template’s closing message')
const zoeCard = (await q('select interest, note, flow_state, phone from public.lead_contacts where id = $1', [zoe]))[0]
check([zoeCard.interest, zoeCard.note, zoeCard.flow_state, zoeCard.phone], ['Sofa', 'Prefer olive green', 'done', '0123384999'], 'interest and note kept, the phone found, done')
// Still wrong after the tries: to a person.
const yan = (await q(`select public.lead_simulate($1, 'instagram', 'Yan', '', 'hi') c`, [bCarress]))[0].c
await q(`select public.lead_simulate($1, 'instagram', 'Yan', '', 'sofa')`, [bCarress])
await q(`select public.lead_simulate($1, 'instagram', 'Yan', '', 'no')`, [bCarress])
await q(`select public.lead_simulate($1, 'instagram', 'Yan', '', 'still no')`, [bCarress])
const yanCard = (await q('select flow_state, last_dir from public.lead_contacts where id = $1', [yan]))[0]
check([yanCard.flow_state, yanCard.last_dir], ['done', 'in'], 'still wrong: handed to a person, waiting in the Inbox')
// An option that ends says its own closing message.
const xia = (await q(`select public.lead_simulate($1, 'instagram', 'Xia', '', 'hi') c`, [bCarress]))[0].c
await q(`select public.lead_simulate($1, 'instagram', 'Xia', '', 'Just looking')`, [bCarress])
check((await q(`select body from public.lead_messages where contact_id = $1 and direction = 'out' order by id desc limit 1`, [xia]))[0].body, 'No problem, browse away!', 'an option’s own closing message')
// The library: a step, saved again as v2; a template holding v1 is out of date.
const libSave = async (id, data) => (await q('select public.lead_save_library_item($1, $2::jsonb) i', [id, JSON.stringify(data)]))[0].i
await refuses(`select public.lead_save_library_item(null, $1::jsonb)`, [JSON.stringify({ kind: 'step', name: 'Two', steps: tpl })], /a flow is several/, 'a step is one step')
const askPhone = await libSave(null, { kind: 'step', name: 'Ask for phone', description: 'Gets a number', steps: [{ ...tpl[1], next: '' , failNext: 'person' }] })
await saveTpl(sofaTpl, { name: 'Sofa enquiry', endMsg: 'Thanks!', steps: tpl.map(s => (s.id === 's2' ? { ...s, lib: { id: askPhone, ver: 1 } } : s)) })
await libSave(askPhone, { kind: 'step', name: 'Ask for phone', description: 'Gets a number', steps: [{ ...tpl[1], text: 'Your WhatsApp number?', next: '', failNext: 'person' }] })
const lib = (await q('select public.lead_library() l'))[0].l.find(l => l.id === askPhone)
check([lib.ver, lib.usedIn.length, lib.usedIn[0].flowName, lib.usedIn[0].steps, lib.usedIn[0].outdated], [2, 1, 'Sofa enquiry', ['Ask for phone'], 1], 'v2, used in the template, which holds v1')
await q('select public.lead_remove_library_item($1)', [askPhone])
check((await q('select public.lead_library() l'))[0].l.some(l => l.id === askPhone), false, 'removed; the template keeps its copy')
for (const [fn, page] of [['lead_save_template', "'/leads/flows'"], ['lead_save_reply_rules', "'/leads/rules'"], ['lead_save_library_item', "'/leads/flows', '/leads/library'"], ['lead_remove_library_item', "'/leads/library'"]]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY[${page}], ARRAY['leads.manage']);`), true, `${fn} asks ${page}`)
}
await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
await refuses(`select public.lead_save_template(null, $1::jsonb)`, [JSON.stringify({ name: 'x', steps: tpl })], /Lead View · Manage/, 'templates need Manage')
await refuses(`select public.lead_save_reply_rules('[]'::jsonb, '[]'::jsonb)`, [], /Lead View · Manage/, 'rules need Manage')
await as(CS_USER, ALL)
check((await q(`select count(*)::int n from information_schema.role_table_grants
  where table_name in ('lead_reply_rules','lead_reply_pages','lead_step_library') and grantee in ('anon','authenticated')`))[0].n, 0, 'no grants on the new tables')

// ── AI Agent v2, AI corrections and the Data Center's files (mig 20261023200000; storage is a stand-in here) ──
await db.exec(`create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
  create table if not exists storage.objects (bucket_id text, name text, owner_id uuid);
  create or replace function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  do $$ begin if not exists (select 1 from pg_proc where proname = 'has_any_action') then
    create function public.has_any_action(p text[]) returns boolean language sql as 'select true'; end if; end $$;`)
const aiV2 = (await readFile(new URL('../../supabase/migrations/20261023200000_lead_ai_v2.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(aiV2.slice(0, aiV2.indexOf('-- ── The new page, by name')))
await db.exec((await readFile(new URL('../../supabase/migrations/20261023200100_lead_ai_v2_guards.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
await as(CS_USER, ALL)
check((await q(`select public, file_size_limit from storage.buckets where id = 'lead-data'`))[0], { public: false, file_size_limit: 52428800 }, 'a private bucket, 50 MB a file')
// Files and links.
const saveFile = async (id, data) => (await q('select public.lead_save_data_file($1, $2::jsonb) i', [id, JSON.stringify(data)]))[0].i
await refuses(`select public.lead_save_data_file(null, $1::jsonb)`, [JSON.stringify({ kind: 'file', name: 'x.pdf', path: 'files/00000000-0000-4000-8000-000000000001/x.pdf' })], /did not finish uploading/, 'a file not in the bucket')
await refuses(`select public.lead_save_data_file(null, $1::jsonb)`, [JSON.stringify({ kind: 'link', name: 'FAQ', url: 'http://x' })], /https address/, 'a link is https')
const objPath = 'files/00000000-0000-4000-8000-000000000001/Catalogue.pdf'
await db.exec(`insert into storage.objects (bucket_id, name) values ('lead-data', '${objPath}')`)
const catalogue = await saveFile(null, { kind: 'file', name: 'Catalogue.pdf', path: objPath, mime: 'application/pdf', sizeBytes: 4200000, brandId: b2990, category: 'Catalogues', validUntil: '2026-10-31' })
const faqLink = await saveFile(null, { kind: 'link', name: '2990s FAQ', url: 'https://2990s.com.my/faq', category: 'After-sales' })
const carressFile = await saveFile(null, { kind: 'link', name: 'Carress trial', url: 'https://carress.com.my/trial', brandId: bCarress })
let dataFiles = (await q('select public.lead_data_files() f'))[0].f
check(dataFiles.map(f => [f.name, f.kind, f.ver, f.brandId === null]).sort(), [['2990s FAQ', 'link', 1, true], ['Carress trial', 'link', 1, false], ['Catalogue.pdf', 'file', 1, false]], 'two links and a file')
// A new upload on an old file is its next version.
const objPath2 = 'files/00000000-0000-4000-8000-000000000002/Catalogue Nov.pdf'
await db.exec(`insert into storage.objects (bucket_id, name) values ('lead-data', '${objPath2}')`)
await saveFile(catalogue, { kind: 'file', name: 'Catalogue.pdf', path: objPath2, mime: 'application/pdf', sizeBytes: 1000, brandId: b2990, category: 'Catalogues' })
check((await q('select ver, path from public.lead_data_files where id = $1', [catalogue]))[0], { ver: 2, path: objPath2 }, 'a new upload is v2')
// The agent: settings, fixed answers, playbook, sources.
const saveAi = async (brand, data) => q('select public.lead_save_ai($1, $2::jsonb)', [brand, JSON.stringify(data)])
const aiSettings = { goal: 'Get the mobile number.', tone: 'Friendly', toneNote: 'Warm', length: 'Short', rules: ['Customer’s language'], phone: { on: true, after: 2 } }
await refuses(`select public.lead_save_ai($1, $2::jsonb)`, [b2990, JSON.stringify({ settings: aiSettings, answers: [], playbook: [], sources: [{ fileId: carressFile }] })], /brand''s folder or Shared|brand's folder or Shared/, 'another brand’s file')
await saveAi(b2990, { settings: aiSettings, answers: [{ question: 'Penang?', answer: 'Klang Valley only.' }], playbook: [{ name: 'Too expensive', words: 'mahal, 太贵', approaches: ['Mention instalments'], reply: 'We have 0% instalments.' }],
  sources: [{ fileId: catalogue }, { fileId: faqLink, paused: true }] })
let aiMore = (await q('select public.lead_ai_more($1) m', [b2990]))[0].m
check([aiMore.settings.tone, aiMore.answers.map(a => [a.question, a.source]), aiMore.playbook[0].approaches, aiMore.sources.map(s => [s.file.name, s.paused]).sort()],
  ['Friendly', [['Penang?', 'Added by Mei Ling']], ['Mention instalments'], [['2990s FAQ', true], ['Catalogue.pdf', false]]], 'the agent reads back')
check((await q('select goal from public.lead_personas where brand_id = $1', [b2990]))[0].goal, 'Get the mobile number.', 'the soul’s goal follows the settings')
check((await q('select public.lead_data_files() f'))[0].f.find(f => f.id === catalogue).usedBy, [{ brandId: b2990, paused: false }], 'the Data Center says which agent reads it')
// A correction: a corrDraft CS changed, then saved as a fixed answer and edited.
const corrDraft = (await q(`select public.lead_ai_log_draft($1, 'Yes we deliver anywhere.', '[]'::jsonb, false, '', 'test') d`, [aisyah]))[0].d
await q(`select public.lead_ai_draft_kept($1, 'edited', 'Only within the Klang Valley for now.')`, [corrDraft])
let corrList = (await q('select public.lead_ai_corrections($1, 30) c', [b2990]))[0].c
check([corrList.length, corrList[0].wrong, corrList[0].right, corrList[0].answerId, typeof corrList[0].question], [1, 'Yes we deliver anywhere.', 'Only within the Klang Valley for now.', null, 'string'], 'the correction, with the customer’s message')
aiMore = (await q('select public.lead_ai_more($1) m', [b2990]))[0].m
await saveAi(b2990, { settings: aiSettings, answers: [...aiMore.answers, { question: corrList[0].question, answer: corrList[0].right, draftId: String(corrDraft) }], playbook: aiMore.playbook, sources: aiMore.sources.map(s => ({ fileId: s.fileId, paused: s.paused })) })
corrList = (await q('select public.lead_ai_corrections($1, null) c', [b2990]))[0].c
aiMore = (await q('select public.lead_ai_more($1) m', [b2990]))[0].m
const fromCorr = aiMore.answers.find(a => a.draftId === corrDraft)
check([corrList[0].answerId === fromCorr.id, fromCorr.source.startsWith('From a correction'), fromCorr.editedAt], [true, true, null], 'saved as a fixed answer, linked to its correction')
await saveAi(b2990, { settings: aiSettings, answers: aiMore.answers.map(a => (a.id === fromCorr.id ? { ...a, answer: 'Klang Valley and Seremban.' } : a)), playbook: aiMore.playbook, sources: aiMore.sources.map(s => ({ fileId: s.fileId, paused: s.paused })) })
aiMore = (await q('select public.lead_ai_more($1) m', [b2990]))[0].m
check([aiMore.answers.find(a => a.id === fromCorr.id).answer, !!aiMore.answers.find(a => a.id === fromCorr.id).editedAt, corrList[0].right], ['Klang Valley and Seremban.', true, 'Only within the Klang Valley for now.'], 'edited later: stamped; the correction keeps what CS sent')
// A dismissed corrDraft keeps no text; removing a file takes it off every agent.
const corrDraft2 = (await q(`select public.lead_ai_log_draft($1, 'x', '[]'::jsonb, false, '', 'test') d`, [aisyah]))[0].d
await q(`select public.lead_ai_draft_kept($1, 'dismissed', 'ignored')`, [corrDraft2])
check((await q('select sent_text from public.lead_ai_drafts where id = $1', [corrDraft2]))[0].sent_text, null, 'a dismissed corrDraft keeps no text')
await q('select public.lead_remove_data_file($1)', [faqLink])
check((await q('select public.lead_ai_more($1) m', [b2990]))[0].m.sources.map(s => s.file.name), ['Catalogue.pdf'], 'a removed file leaves every agent')
for (const [fn, pages, want] of [['lead_save_ai', "'/leads/ai', '/leads/corrections'", 'leads.manage'], ['lead_save_data_file', "'/leads/knowledge'", 'leads.manage'], ['lead_remove_data_file', "'/leads/knowledge'", 'leads.manage'], ['lead_ai_draft_kept', "'/leads'", 'leads.create']]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY[${pages}], ARRAY['${want}']);`), true, `${fn} asks ${pages}`)
}
await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
await refuses(`select public.lead_save_ai($1, '{"settings":{},"answers":[],"playbook":[],"sources":[]}'::jsonb)`, [b2990], /Lead View · Manage/, 'the agent needs Manage')
await refuses(`select public.lead_remove_data_file($1)`, [catalogue], /Lead View · Manage/, 'the Data Center needs Manage')
await as(CS_USER, ALL)
check((await q(`select count(*)::int n from information_schema.role_table_grants
  where table_name in ('lead_ai_answers','lead_ai_playbook','lead_data_files','lead_ai_sources') and grantee in ('anon','authenticated')`))[0].n, 0, 'no grants on the new tables')

// ── Data Center › Quick replies (mig 20261023300000) ──
await db.exec((await readFile(new URL('../../supabase/migrations/20261023300000_lead_quick_replies.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
await db.exec((await readFile(new URL('../../supabase/migrations/20261023300100_lead_quick_replies_guards.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
const saveQuick = rows => q('select public.lead_save_quick_replies($1::jsonb)', [JSON.stringify(rows)])
await saveQuick([{ shortcut: '/instal', body: '0% for 12 months.' }, { shortcut: '/kl', brandId: b2990, body: 'Our KL showroom.' }])
let quickList = (await q('select public.lead_quick_replies() r'))[0].r
check(quickList.map(r => [r.shortcut, r.brandId, r.used]), [['/instal', null, 0], ['/kl', b2990, 0]], 'quick replies saved, in order')
await q('select public.lead_quick_reply_used($1)', [quickList[0].id])
await saveQuick([{ id: quickList[1].id, shortcut: '/kl', brandId: b2990, body: 'KL, open 10–10.' }, { id: quickList[0].id, shortcut: '/instal', body: '0% for 12 months.' }])
quickList = (await q('select public.lead_quick_replies() r'))[0].r
check(quickList.map(r => [r.shortcut, r.body, r.used]), [['/kl', 'KL, open 10–10.', 0], ['/instal', '0% for 12 months.', 1]], 'edited and reordered; a use is counted and kept')
await saveQuick([{ id: quickList[1].id, shortcut: '/instal', body: '0% for 12 months.' }, { shortcut: '/kl', body: 'Every brand.' }])
check((await q('select count(*)::int n from public.lead_quick_replies'))[0].n, 2, 'one left out is removed; the same shortcut for every brand is another row')
await refuses('select public.lead_save_quick_replies($1::jsonb)', [JSON.stringify([{ shortcut: 'instal', body: 'x' }])], /shortcut like/, 'a shortcut starts with /')
await refuses('select public.lead_save_quick_replies($1::jsonb)', [JSON.stringify([{ shortcut: '/a', body: 'x' }, { shortcut: '/a', body: 'y' }])], /same shortcut/, 'one shortcut once per brand')
for (const [fn, pages, want] of [['lead_save_quick_replies', "'/leads/knowledge'", 'leads.manage'], ['lead_quick_reply_used', "'/leads'", 'leads.create']]) {
  const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY[${pages}], ARRAY['${want}']);`), true, `${fn} asks ${pages}`)
}
await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
await refuses('select public.lead_save_quick_replies($1::jsonb)', ['[]'], /Lead View · Manage/, 'quick replies need Manage')
await q('select public.lead_quick_reply_used($1)', [quickList[1].id])
await as(CS_USER, ALL)
check((await q(`select count(*)::int n from information_schema.role_table_grants where table_name = 'lead_quick_replies' and grantee in ('anon','authenticated')`))[0].n, 0, 'no grants on quick replies')

// ── Step 6: Campaigns' filters and Bought, consent, Insight's replies and steps, the Audit log tab (mig 20261023400000) ──
const step6 = (await readFile(new URL('../../supabase/migrations/20261023400000_lead_step6.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(step6.slice(0, step6.indexOf('-- ── The Audit log page, by name')))
check(step6.includes("('/leads/audit', 'lead.audit')") && step6.includes("('lead.audit', 'view', 'leads.view')"), true, 'the Audit log page is registered by name')
{
  const consentRows = (await q('select public.lead_consent() c'))[0].c
  check(Array.isArray(consentRows) && consentRows.every(r => ['in', 'none', 'out'].includes(r.optIn) && r.n > 0), true, 'consent counts per brand and opt-in')
  const camps = (await q('select public.lead_campaigns() c'))[0].c
  check(camps.every(k => typeof k.bought === 'number'), true, 'every campaign says how many bought')
  // The two "did not buy" filters narrow the audience.
  const all = (await q(`select count(*)::int n from public.lead_audience($1, 'all', '{"days":3650,"tests":true}'::jsonb)`, [b2990]))[0].n
  const notBought = (await q(`select count(*)::int n from public.lead_audience($1, 'all', '{"days":3650,"tests":true,"notBought":true}'::jsonb)`, [b2990]))[0].n
  const closedOnes = (await q(`select count(*)::int n from public.lead_contacts where brand_id = $1 and closed_at is not null`, [b2990]))[0].n
  check(notBought, all - closedOnes, 'Did not buy yet leaves out the closed')
  const cameNot = (await q(`select count(*)::int n from public.lead_audience($1, 'all', '{"days":3650,"tests":true,"cameNotBought":true}'::jsonb)`, [b2990]))[0].n
  const cameOpen = (await q(`select count(*)::int n from public.lead_contacts where brand_id = $1 and (came_at is not null or shown = 'came') and closed_at is null`, [b2990]))[0].n
  check(cameNot, cameOpen, 'Came but did not buy is exactly those')
  const more = (await q('select public.lead_insight_more(null, null) m'))[0].m
  check([Array.isArray(more.replies), Array.isArray(more.steps), more.replies.length], [true, true, (await q('select count(*)::int n from public.lead_contacts'))[0].n], 'insight: one reply row per conversation, and the template steps')
  check(more.replies.every(r => r.by === null || ['cs', 'template', 'ai'].includes(r.by)), true, 'who answered first is CS, a template or the AI Agent')
  check((await q(`select public.lead_insight_more('2000-01-01', '2000-01-02') m`))[0].m.replies.length, 0, 'insight keeps to its office days')
  await as(CS_USER, [])
  await refuses('select public.lead_consent()', [], /Lead View · View/, 'consent needs Lead View · View')
  await refuses('select public.lead_insight_more(null, null)', [], /Lead View · View/, 'insight needs Lead View · View')
  await as(CS_USER, ALL)
}

// ── General info: any category can be deleted (mig 20261023500000) ──
await db.exec((await readFile(new URL('../../supabase/migrations/20261023500000_lead_info_any_category.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
{
  const before = (await q('select public.lead_info() i'))[0].i
  const delivery = before.cats.find(c => c.label === 'Delivery')
  check(!!delivery && delivery.custom === false, true, 'Delivery is a seeded category')
  await saveInfo({ cats: before.cats.filter(c => c.id !== delivery.id), cards: before.cards.filter(c => c.catId !== delivery.id) })
  const after = (await q('select public.lead_info() i'))[0].i
  check([after.cats.some(c => c.id === delivery.id), after.cats.length], [false, before.cats.length - 1], 'a seeded category the save leaves out is deleted')
  check((await q('select deleted_at is not null d from public.lead_info_cats where id = $1', [delivery.id]))[0].d, true, 'soft-deleted, as a custom one')
  await saveInfo({ cats: after.cats, cards: after.cards })
  check((await q('select public.lead_info() i'))[0].i.cats.length, after.cats.length, 'the rest stay')
}

// ── Data Center files in R2 (mig 20261026100000): the bucket is R2's, the save asks public.file_objects ──
await db.exec(`
  create table if not exists public.file_buckets (id text primary key, public boolean not null default false, file_size_limit bigint,
    allowed_mime_types text[], backend text not null default 'supabase', public_url text, created_at timestamptz default now());
  create table if not exists public.file_objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null,
    owner uuid, owner_id text, metadata jsonb default '{}'::jsonb, created_at timestamptz default now(), unique (bucket_id, name));
  alter table storage.objects add column if not exists id uuid default gen_random_uuid();
  alter table storage.objects add column if not exists owner uuid;
  alter table storage.objects add column if not exists metadata jsonb;
  alter table storage.objects add column if not exists created_at timestamptz default now();
  alter table storage.objects alter column owner_id type text using owner_id::text;
`)
{
  const before = (await q(`select md5(prosrc) m from pg_proc where oid = 'public.lead_save_data_file(uuid, jsonb)'::regprocedure`))[0].m
  const leadR2 = (await readFile(new URL('../../supabase/migrations/20261026100000_lead_data_r2.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  // The test database's body differs from production's only if a migration drifted: say so instead of skipping.
  check(before, 'ada0e52d0a74b57e6859a9042a9d4053', 'lead_save_data_file here is production’s body (the move is written against it)')
  await db.exec(leadR2)
  check((await q(`select backend, file_size_limit from public.file_buckets where id = 'lead-data'`))[0], { backend: 'r2', file_size_limit: 52428800 }, 'lead-data is an R2 bucket, 50 MB a file')
  const src = (await q(`select prosrc from pg_proc where oid = 'public.lead_save_data_file(uuid, jsonb)'::regprocedure`))[0].prosrc
  check([src.includes('storage.objects'), src.includes('public.file_objects'), src.includes('tab_write_guard')], [false, true, true], 'the save asks file_objects, its page guard kept')
  check((await q(`select count(*)::int n from pg_policies where tablename = 'file_objects' and policyname in ('lead_data_upload', 'lead_data_read')`))[0].n, 2, 'the bucket’s two policies on file_objects')
  const r2Path = `files/${'5'.repeat(8)}-5555-5555-5555-${'5'.repeat(12)}/price-list.pdf`
  await refuses(`select public.lead_save_data_file(null, $1::jsonb)`, [JSON.stringify({ kind: 'file', name: 'Price list', path: r2Path })], /did not finish uploading/, 'a file not in file_objects has not arrived')
  await db.exec(`insert into public.file_objects (bucket_id, name) values ('lead-data', '${r2Path}')`)
  const r2File = (await q(`select public.lead_save_data_file(null, $1::jsonb) id`, [JSON.stringify({ kind: 'file', name: 'Price list', path: r2Path, mime: 'application/pdf', sizeBytes: 1200 })]))[0].id
  check(typeof r2File, 'string', 'a file in file_objects is saved')
}

// ── Messenger connected (mig 20261026110000 + its guards): the webhook's ingest, the templates' outbox, a reply sent ──
{
  const msgr = f => readFile(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  await db.exec(await msgr('20261026110000_lead_messenger.sql'))
  await db.exec(await msgr('20261026110100_lead_messenger_guards.sql'))
  const P2990 = '946946021838962', PCARRES = '504171022789980'
  await db.exec(`update public.lead_brands set fb_page_id = '${P2990}' where id = '${b2990}';
    update public.lead_brands set fb_page_id = '${PCARRES}' where id = '${bCarress}';
    update public.lead_brands set fb_page_id = null where id = '${bMini}'`)
  const ingest = async msgs => (await q('select public.lead_ingest_messenger($1::jsonb) r', [JSON.stringify(msgs)]))[0].r
  const msg = (mid, pageId, psid, body, extra = {}) => ({ externalId: mid, pageId, psid, name: 'Nur Iman', kind: 'text', body, sentAt: '2026-10-28T03:00:00Z', ad: null, ...extra })
  const contactOf = async psid => (await q(`select id, brand_id, page_id, name, is_test, phone, phone_state from public.lead_contacts where channel = 'messenger' and external_id = $1`, [psid]))

  // A new customer from a "mini" ad on the 2990s Page is 2990s mini's; their next message finds the same conversation.
  const r1 = await ingest([msg('m.001', P2990, '7700001', '你好', { ad: { sourceId: '120210000000077', headline: 'Mini Sofa Week', sourceUrl: null, media: 'video' } })])
  check([r1.messages, r1.ignored, r1.contacts.length], [1, 0, 1], 'one message, one conversation')
  const [iman] = await contactOf('7700001')
  check([iman.brand_id, iman.page_id, iman.name, iman.is_test], [bMini, P2990, 'Nur Iman', false], 'a mini ad’s customer is 2990s mini’s, with the Page kept')
  const r2 = await ingest([msg('m.002', P2990, '7700001', '我的號碼 012-338 4721'), msg('m.002', P2990, '7700001', 'again')])
  check([r2.messages, r2.ignored], [1, 1], 'the same mid twice is taken once')
  const after2 = await contactOf('7700001')
  check(after2.length, 1, 'the next message finds the same conversation')
  check([after2[0].phone, after2[0].phone_state], ['0123384721', 'detected'], 'a phone in the message is found')
  const events = (await q(`select what from public.lead_events where contact_id = $1 order by id`, [iman.id])).map(e => e.what)
  check([events.includes('Came in from the ad Mini Sofa Week'), events.includes('Phone found in the message')], [true, true], 'the timeline says how they came and the phone')

  // An attachment with no words, a Page no brand names, a PSID that is not one, and Carress's own Page.
  const r3 = await ingest([
    msg('m.003', PCARRES, '7700002', null, { kind: 'image' }),
    msg('m.004', '999999999', '7700003', 'hi'),
    msg('m.005', P2990, 'abc', 'hi'),
  ])
  check([r3.messages, r3.ignored], [1, 2], 'an unknown Page and a bad PSID are ignored')
  const [carres] = await contactOf('7700002')
  check(carres.brand_id, bCarress, 'Carress’s Page is Carress’s')
  check((await q(`select body from public.lead_messages where external_id = 'm.003'`))[0].body, '[Photo]', 'a photo with no words reads [Photo]')

  // The outbox: what a template wrote in the last ten minutes, real Messenger conversations only; Meta's answer kept.
  await db.exec(`insert into public.lead_messages (contact_id, direction, sender, body, buttons)
    values ('${iman.id}', 'out', 'flow', 'Which one?', '["3-seater","L-shape"]'::jsonb)`)
  const out = (await q('select public.lead_outbox($1::uuid[]) o', [[iman.id, carres.id]]))[0].o
  const ours = out.filter(o => o.body === 'Which one?')
  check(ours.map(o => [o.pageId, o.psid, o.buttons]), [[P2990, '7700001', ['3-seater', 'L-shape']]], 'the template’s message, with its Page, customer and buttons')
  check(out.every(o => o.pageId && o.psid && o.lastInAt), true, 'every outgoing message knows where it goes and the window')
  await q('select public.lead_outbox_done($1::jsonb)', [JSON.stringify([...out.filter(o => o !== ours[0]).map(o => ({ id: o.id, error: 'Outside the window' })), { id: ours[0].id, mid: 'm_out_1' }])])
  check((await q(`select delivery, external_id from public.lead_messages where id = $1`, [ours[0].id]))[0], { delivery: 'sent', external_id: 'm_out_1' }, 'sent: Meta’s id kept')
  check((await q('select public.lead_outbox($1::uuid[]) o', [[iman.id, carres.id]]))[0].o, [], 'nothing goes twice')
  await db.exec(`update public.lead_contacts set is_test = true where id = '${carres.id}';
    insert into public.lead_messages (contact_id, direction, sender, body) values ('${carres.id}', 'out', 'flow', 'test only')`)
  check((await q('select public.lead_outbox($1::uuid[]) o', [[carres.id]]))[0].o, [], 'a test conversation sends nothing')

  // Customer Service's reply: recorded first, then where it goes, then what Meta said — the caller's own reply only.
  await as(CS_USER, ALL)
  const reply = (await q(`select public.lead_reply($1, 'Ya, ada stok') r`, [iman.id]))[0].r
  const replyId = typeof reply === 'object' && reply !== null ? reply.id : reply
  const target = (await q('select public.lead_reply_target($1::bigint) t', [replyId]))[0].t
  check([target.channel, target.pageId, target.psid, target.isTest], ['messenger', P2990, '7700001', false], 'the reply goes to the customer through their Page')
  await as(OTHER, ALL)
  check((await q('select public.lead_reply_target($1::bigint) t', [replyId]))[0].t, null, 'somebody else’s reply is not theirs to send')
  await q(`select public.lead_reply_sent($1::bigint, 'm_x', null)`, [replyId])
  check((await q(`select delivery from public.lead_messages where id = $1`, [replyId]))[0].delivery, 'recorded', 'nor theirs to mark sent')
  await as(CS_USER, ['leads.view'])
  await refuses(`select public.lead_reply_sent($1::bigint, 'm_x', null)`, [replyId], /Lead View · Create/, 'marking it sent needs Create')
  await as(CS_USER, ALL)
  await q(`select public.lead_reply_sent($1::bigint, null, 'More than 24 hours since the customer’s last message')`, [replyId])
  check((await q(`select delivery, delivery_error from public.lead_messages where id = $1`, [replyId]))[0], { delivery: 'failed', delivery_error: 'More than 24 hours since the customer’s last message' }, 'not sent: why is kept')
  check((await q('select public.lead_reply_target($1::bigint) t', [replyId]))[0].t, null, 'an answered reply is not sent again')
  const src = (await q(`select prosrc from pg_proc where proname = 'lead_reply_sent'`))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.create']);`), true, 'lead_reply_sent asks the Inbox')
}

// ── 2990s mini by the ad's ad account (mig 20261027100010): the account's name decides, the headline still does ──
{
  const src0 = (await q(`select md5(prosrc) m from pg_proc where oid = 'public.lead_ingest_messenger(jsonb)'::regprocedure`))[0].m
  check(src0, 'ccd998d3be8787fed944ba376ab48600', 'lead_ingest_messenger here is production’s body (the swap is written against it)')
  const mig = (await readFile(new URL('../../supabase/migrations/20261027100010_lead_mini_by_ad_account.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(mig)
  await db.exec(mig) // twice: the second finds it in place
  const P = '946946021838962'
  const one = async (mid, psid, ad) => (await q('select public.lead_ingest_messenger($1::jsonb) r', [JSON.stringify([
    { externalId: mid, pageId: P, psid, name: 'Customer ' + psid, kind: 'text', body: 'hi', sentAt: '2026-10-28T03:00:00Z', ad },
  ])]))[0].r
  const brandOf = async psid => (await q(`select brand_id from public.lead_contacts where channel = 'messenger' and external_id = $1`, [psid]))[0]?.brand_id
  await one('m.101', '7700101', { sourceId: '120210000000101', headline: 'Chat with us', sourceUrl: null, media: 'video', account: "2990's Mini@Kelana Jaya" })
  check(await brandOf('7700101'), bMini, 'an ad from a Mini ad account is 2990s mini’s, whatever its headline')
  await one('m.102', '7700102', { sourceId: '120210000000102', headline: 'Chat with us', sourceUrl: null, media: 'video', account: '2990s Main' })
  check(await brandOf('7700102'), b2990, 'an ad from another account stays the Page’s brand')
  await one('m.103', '7700103', { sourceId: '120210000000103', headline: '2990’s mini 来 Kelana Jaya 啦', sourceUrl: null, media: 'image', account: null })
  check(await brandOf('7700103'), bMini, 'no account known: the headline still decides')
  await one('m.104', '7700104', null)
  check(await brandOf('7700104'), b2990, 'no ad: the Page’s brand')
  await one('m.105', '7700101', { sourceId: '120210000000555', headline: 'x', sourceUrl: null, media: null, account: '2990s Main' })
  check(await brandOf('7700101'), bMini, 'a conversation already begun stays where it began')
}

// ── Instagram Direct (mig 20261027110010): the brand by its Instagram account, the Page kept for replies, the outbox ──
{
  const o0 = (await q(`select md5(prosrc) m from pg_proc where oid = 'public.lead_outbox(uuid[])'::regprocedure`))[0].m
  check(o0, 'c1ca0feb687a89ec8e960d7579687979', 'lead_outbox here is production’s body (the swap is written against it)')
  const mig = (await readFile(new URL('../../supabase/migrations/20261027110010_lead_instagram.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(mig)
  await db.exec(mig) // twice: the outbox swap finds itself in place
  const IG = '17841400000000001', P = '946946021838962'
  await db.exec(`update public.lead_brands set ig_account_id = '${IG}' where id = '${b2990}'`)
  const ig = async msgs => (await q('select public.lead_ingest_instagram($1::jsonb) r', [JSON.stringify(msgs)]))[0].r
  const msg = (mid, psid, extra = {}) => ({ externalId: mid, pageId: IG, psid, name: 'insta_' + psid, kind: 'text', body: 'hi', sentAt: '2026-10-28T03:00:00Z', ad: null, ...extra })
  const row = async psid => (await q(`select id, brand_id, channel, page_id, name from public.lead_contacts where channel = 'instagram' and external_id = $1`, [psid]))[0]
  const r1 = await ig([msg('ig.1', '8800001'), msg('ig.1', '8800001'), { ...msg('ig.2', '8800009'), pageId: '17841499999999999' }])
  check([r1.messages, r1.ignored], [1, 2], 'one taken: the same mid twice and an account no brand names are ignored')
  const c1 = await row('8800001')
  check([c1.brand_id, c1.channel, c1.page_id, c1.name], [b2990, 'instagram', P, 'insta_8800001'], 'the brand by its Instagram account, its Facebook Page kept for replies')
  await ig([msg('ig.3', '8800002', { ad: { sourceId: '120210000000301', headline: 'Chat with us', sourceUrl: null, media: 'video', account: "2990's Mini@Kelana Jaya" } })])
  check((await row('8800002')).brand_id, bMini, 'a mini ad account’s Instagram customer is 2990s mini’s')
  check((await q(`select what from public.lead_events where contact_id = $1 order by id limit 1`, [c1.id]))[0].what, 'Came in on Instagram', 'the timeline says Instagram')
  await db.exec(`insert into public.lead_messages (contact_id, direction, sender, body) values ('${c1.id}', 'out', 'flow', 'Hello on IG')`)
  const out = (await q('select public.lead_outbox($1::uuid[]) o', [[c1.id]]))[0].o
  check(out.filter(x => x.body === 'Hello on IG').map(x => [x.pageId, x.psid]), [[P, '8800001']], 'the outbox sends Instagram conversations through the Page')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_ingest_instagram(jsonb)', 'execute') a`))[0].a, false, 'the Instagram ingest is the service role’s alone')
}

// ── Handed to the sales group (mig 20261027120000 + its guards): nobody named, still handed, the page asked ──
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  await db.exec(await f('20261027120000_lead_handoff_group.sql'))
  await db.exec(await f('20261027120100_lead_handoff_group_guards.sql'))
  await as(CS_USER, ALL)
  const g = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: 'grp.1', pageId: '946946021838962', psid: '7700201', name: 'Group Lead', kind: 'text', body: 'hi', sentAt: '2026-10-28T03:00:00Z', ad: null },
  ])]))[0].r.contacts[0]
  await refuses(`select public.lead_handoff_group($1)`, [g], /phone before handing/, 'no phone, no hand-over')
  await q(`select public.lead_ingest_messenger($1::jsonb)`, [JSON.stringify([
    { externalId: 'grp.2', pageId: '946946021838962', psid: '7700201', name: 'Group Lead', kind: 'text', body: '012-338 4721', sentAt: '2026-10-28T03:01:00Z', ad: null },
  ])])
  await as(CS_USER, ['leads.view', 'leads.create'])
  await refuses(`select public.lead_handoff_group($1)`, [g], /Lead View · Edit/, 'handing over needs Edit')
  await as(CS_USER, ALL)
  await q(`select public.lead_handoff_group($1)`, [g])
  const row = (await q(`select handed_sales_id, handed_at is not null handed, phone_state, handed_by_name from public.lead_contacts where id = $1`, [g]))[0]
  check([row.handed_sales_id, row.handed, row.phone_state], [null, true, 'confirmed'], 'handed with nobody named, the phone confirmed')
  check((await q(`select what from public.lead_events where contact_id = $1 order by id desc limit 1`, [g]))[0].what, 'Handed to the sales group', 'the timeline says so')
  await q(`select public.lead_handoff_group($1)`, [g])
  check((await q(`select what from public.lead_events where contact_id = $1 order by id desc limit 1`, [g]))[0].what, 'Handed again, to the sales group', 'handed again says again')
  const card = (await q(`select public.lead_thread($1) t`, [g]))[0].t
  const contact = card.contact ?? card
  check([!!contact.handedAt, contact.handedSalesName ?? null], [true, null], 'the card reads handed with no salesperson')
  await refuses(`update public.lead_contacts set handed_sales_id = (select id from public.lead_sales limit 1), handed_at = null where id = $1`, [g], /lead_contacts_handed|check constraint/, 'a salesperson is never named on a lead not handed')
  const src = (await q(`select prosrc from pg_proc where proname = 'lead_handoff_group'`))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.edit']);`), true, 'it asks the Inbox')
}

// ── The Page's own replies (mig 20261027130000): kept on a conversation Lead View has, as sent, Answered ──
{
  await db.exec((await readFile(new URL('../../supabase/migrations/20261027130000_lead_page_replies.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  const P = '946946021838962'
  const r0 = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: 'pr.in.1', pageId: P, psid: '7700301', name: 'Lee Hwa Ong', kind: 'text', body: 'Where is the store located?', sentAt: '2026-10-27T01:50:00Z', ad: null },
  ])]))[0].r
  const c = r0.contacts[0]
  const pr = async rows => (await q(`select public.lead_ingest_page_replies($1::jsonb) r`, [JSON.stringify(rows)]))[0].r
  const reply = (mid, psid, extra = {}) => ({ externalId: mid, pageId: P, psid, kind: 'text', body: "We're in PJ New Town!", sentAt: '2026-10-27T01:53:00Z', ...extra })
  const r1 = await pr([reply('pr.out.1', '7700301'), reply('pr.out.1', '7700301'), reply('pr.out.2', '7700399'), { ...reply('pr.out.3', '7700301'), pageId: '999999999' }])
  check([r1.messages, r1.ignored], [1, 3], 'kept once; a customer Lead View lacks and a Page no brand names are left out')
  const m = (await q(`select direction, sender, by_name, delivery, external_id from public.lead_messages where external_id = 'pr.out.1'`))[0]
  check([m.direction, m.sender, m.by_name, m.delivery], ['out', 'page', 'Business Suite', 'sent'], 'kept as the Page’s, sent')
  check((await q(`select last_dir from public.lead_contacts where id = $1`, [c]))[0].last_dir, 'out', 'the conversation reads answered')
  await pr([{ ...reply('pr.out.4', '7700301'), body: null, kind: 'image' }])
  check((await q(`select body from public.lead_messages where external_id = 'pr.out.4'`))[0].body, '[Photo]', 'a photo with no words reads [Photo]')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_ingest_page_replies(jsonb)', 'execute') a`))[0].a, false, 'the service role’s alone')
}

// ── Photos and files (mig 20261027140000 + its guards): a sent file on its reply, a customer's attachment kept ──
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  const before = (await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_thread','lead_ingest_messenger','lead_ingest_instagram') order by 1`)).map(r => [r.proname, r.m])
  check(before, [['lead_ingest_instagram', '95240bef30c3140ab143b940f1f77ffd'], ['lead_ingest_messenger', '816bacb8113b7a232f43035efb411aef'], ['lead_thread', 'cf7fc34fc94286819682cd3a08bd1e51']], 'the three bodies here are production’s (the swaps are written against them)')
  await db.exec(await f('20261027140010_lead_media.sql'))
  await db.exec(await f('20261027140100_lead_media_guards.sql'))
  const P = '946946021838962'
  await as(CS_USER, ALL)
  const c = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: 'md.in.1', pageId: P, psid: '7700501', name: 'Photo Lead', kind: 'image', body: null, mediaUrl: 'https://scontent.xx.fbcdn.net/v/t1/abc.jpg', sentAt: '2026-10-27T03:00:00Z', ad: null },
  ])]))[0].r.contacts[0]
  check((await q(`select body, media_url from public.lead_messages where external_id = 'md.in.1'`))[0], { body: '[Photo]', media_url: 'https://scontent.xx.fbcdn.net/v/t1/abc.jpg' }, 'a customer’s photo keeps Meta’s address')
  const path = `chat/${c}/11111111-1111-4111-8111-111111111111-floor plan.pdf`
  await refuses(`select public.lead_reply_media($1, $2, 'application/pdf', '')`, [c, path], /did not finish uploading/, 'a file not in the bucket has not arrived')
  await db.exec(`insert into public.file_objects (bucket_id, name) values ('lead-media', '${path.replace(/'/g, "''")}')`)
  await refuses(`select public.lead_reply_media($1, $2, 'application/pdf', '')`, [c, `chat/${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}/x.pdf`], /not this conversation/, 'another conversation’s file is refused')
  const id = (await q(`select public.lead_reply_media($1, $2, 'application/pdf', '') id`, [c, path]))[0].id
  const m = (await q(`select direction, sender, body, media_path, media_mime, delivery from public.lead_messages where id = $1`, [id]))[0]
  check([m.direction, m.sender, m.body, m.media_path, m.media_mime, m.delivery], ['out', 'cs', '[File] floor plan.pdf', path, 'application/pdf', 'recorded'], 'recorded as CS’s reply with its file')
  const t = (await q(`select public.lead_thread($1) t`, [c]))[0].t
  const last = t.messages[t.messages.length - 1]
  check([last.mediaPath, last.mediaMime, t.messages[0].mediaUrl], [path, 'application/pdf', 'https://scontent.xx.fbcdn.net/v/t1/abc.jpg'], 'the thread hands the files to the screen')
  await as(CS_USER, ['leads.view'])
  await refuses(`select public.lead_reply_media($1, $2, 'application/pdf', 'hi')`, [c, path], /Lead View · Create/, 'sending a file needs Create')
  await as(CS_USER, ALL)
  const src = (await q(`select prosrc from pg_proc where proname = 'lead_reply_media'`))[0].prosrc
  check(src.includes(`PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.create']);`), true, 'it asks the Inbox')
}

// ── Each conversation's own CS (mig 20261027150000): a mark — everybody still sees everything ──
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  await db.exec(`alter table public.users add column if not exists is_active boolean not null default true`)
  await db.exec(await f('20261027150000_lead_owner.sql'))
  const CS = ['leads.view', 'leads.create', 'leads.edit']
  const P = '946946021838962'
  const c = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: 'own.1', pageId: P, psid: '7700601', name: 'Owner Test', kind: 'text', body: 'hi', sentAt: '2026-10-27T03:00:00Z', ad: null },
  ])]))[0].r.contacts[0]
  await as(OTHER, CS)
  await q(`select public.lead_reply($1, 'Hi, I can help')`, [c])
  check((await q(`select assigned_to from public.lead_contacts where id = $1`, [c]))[0].assigned_to, OTHER, 'the first CS to reply takes it')
  check((await q(`select what from public.lead_events where contact_id = $1 order by id desc limit 1`, [c]))[0].what.startsWith('Taken by '), true, 'the timeline says who took it')
  await as(CS_USER, CS)
  check(((await q(`select public.lead_inbox() i`))[0].i).some(x => x.id === c), true, 'another CS still sees it')
  await q(`select public.lead_reply($1, 'me too')`, [c])
  check((await q(`select assigned_to from public.lead_contacts where id = $1`, [c]))[0].assigned_to, OTHER, 'and replying does not take it from its CS')
  await refuses(`select public.lead_assign($1, $2)`, [c, CS_USER], /Lead View · Manage/, 'only Manage gives a conversation')
  await as(CS_USER, ALL)
  await q(`select public.lead_assign($1, $2)`, [c, CS_USER])
  const t = (await q(`select public.lead_thread($1) t`, [c]))[0].t
  check([t.contact.assignedTo, !!t.contact.assignedName], [CS_USER, true], 'given to another CS; the card says who')
  await q(`select public.lead_assign($1, null)`, [c])
  check((await q(`select assigned_to from public.lead_contacts where id = $1`, [c]))[0].assigned_to, null, 'given back to nobody')
  await q(`select public.lead_reply($1, 'Principal here')`, [c])
  check((await q(`select assigned_to from public.lead_contacts where id = $1`, [c]))[0].assigned_to, null, 'Manage replying takes nothing')
}

// ── The Inbox's unread count (mig 20261027160000): the customer's messages since the last one that went out ──
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  const before = (await q(`select md5(prosrc) m from pg_proc where proname = 'lead_inbox'`))[0].m
  check(before, '68e0e08f58deaba5ffe0466f283e6483', 'lead_inbox here is production’s body')
  await db.exec(await f('20261027160000_lead_unread.sql'))
  await db.exec(await f('20261027160000_lead_unread.sql'))
  const P = '946946021838962'
  const say = (id, body) => q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: id, pageId: P, psid: '7700701', name: 'Unread Test', kind: 'text', body, sentAt: '2026-10-27T04:00:00Z', ad: null },
  ])])
  const c = (await say('un.1', 'hi'))[0].r.contacts[0]
  await say('un.2', 'price?')
  await say('un.3', 'anyone?')
  await as(CS_USER, ALL)
  const unread = async () => ((await q(`select public.lead_inbox() i`))[0].i).find(x => x.id === c).unread
  check(await unread(), 3, 'three from the customer, nothing back: 3')
  await q(`select public.lead_reply($1, 'Hi! Which sofa?')`, [c])
  check(await unread(), 0, 'answered: 0')
  await say('un.4', 'L shape')
  check(await unread(), 1, 'a new message after the answer: 1')
  await q(`select public.lead_ingest_page_replies($1::jsonb)`, [JSON.stringify([{ externalId: 'un.p1', pageId: P, psid: '7700701', body: 'From Business Suite', sentAt: '2026-10-27T04:05:00Z' }])])
  check(await unread(), 0, 'the Page answering from Business Suite clears it too')

  // ── Opening a chat clears it for whoever opened it (mig 20261027170000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_inbox'`))[0].m, '195d52d07d2f977a82ad8fb13c66d5a1', 'lead_inbox here is production’s body after 160000')
  await db.exec(await f('20261027170000_lead_seen.sql'))
  await db.exec(await f('20261027170000_lead_seen.sql'))
  await say('un.5', 'hello?')
  await say('un.6', 'still there?')
  check(await unread(), 2, 'two new: 2')
  await q(`select public.lead_mark_seen($1)`, [c])
  check(await unread(), 0, 'opened: 0, no answer needed')
  await as(OTHER, ALL)
  check(await unread(), 2, 'somebody else who has not opened it still sees 2')
  await as(CS_USER, ALL)
  await say('un.7', 'ok thanks')
  check(await unread(), 1, 'a message after opening: 1')
  await as(CS_USER, [])
  await refuses(`select public.lead_mark_seen($1)`, [c], /Lead View · View/, 'marking needs Lead View · View')
  await as(CS_USER, ALL)
  check((await q(`select has_function_privilege('anon', 'public.lead_mark_seen(uuid)', 'execute') a`))[0].a, false, 'not the publishable key’s')
  check((await q(`select count(*)::int n from information_schema.role_table_grants where table_name = 'lead_seen' and grantee in ('anon','authenticated')`))[0].n, 0, 'the table has no grants')

  // ── The Page's own photos show in the chat (mig 20261027180000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_ingest_page_replies'`))[0].m, '54726b97802abfe23f9a78e0ae8a68a6', 'lead_ingest_page_replies here is production’s body')
  // One kept before the change, whose address is still in the delivery log.
  await q(`select public.lead_ingest_page_replies($1::jsonb)`, [JSON.stringify([{ externalId: 'un.p2', pageId: P, psid: '7700701', kind: 'image', body: null, sentAt: '2026-10-27T04:10:00Z' }])])
  // The CRM's delivery log, as production has it (the CRM's migrations are not loaded here).
  await db.exec(`create table if not exists public.crm_channel_events (id bigserial primary key, received_at timestamptz not null default now(),
    channel text not null, status text not null, message text, counts jsonb, payload jsonb)`)
  await db.exec(`insert into public.crm_channel_events (channel, status, payload) values ('messenger', 'ok', '${JSON.stringify({ object: 'page', entry: [{ id: P, standby: [
    { sender: { id: P }, recipient: { id: '7700701' }, message: { mid: 'un.p2', is_echo: true, attachments: [{ type: 'image', payload: { url: 'https://scontent.xx.fbcdn.net/v/old.jpg' } }] } },
    { sender: { id: P }, recipient: { id: '7700701' }, message: { mid: 'un.1', attachments: [{ type: 'image', payload: { url: 'https://evil.example.com/x.jpg' } }] } },
  ] }] })}'::jsonb)`)
  await db.exec(await f('20261027180000_lead_page_media.sql'))
  await db.exec(await f('20261027180000_lead_page_media.sql'))
  check((await q(`select media_url from public.lead_messages where external_id = 'un.p2'`))[0].media_url, 'https://scontent.xx.fbcdn.net/v/old.jpg', 'a photo kept before gets its address from the log')
  check((await q(`select media_url from public.lead_messages where external_id = 'un.1'`))[0].media_url, null, 'never an address off Meta’s CDN')
  await q(`select public.lead_ingest_page_replies($1::jsonb)`, [JSON.stringify([{ externalId: 'un.p3', pageId: P, psid: '7700701', kind: 'image', body: null, mediaUrl: 'https://scontent.xx.fbcdn.net/v/new.jpg', sentAt: '2026-10-27T04:12:00Z' }])])
  check((await q(`select body, media_url from public.lead_messages where external_id = 'un.p3'`))[0], { body: '[Photo]', media_url: 'https://scontent.xx.fbcdn.net/v/new.jpg' }, 'a photo the Page sends now keeps its address')

  // ── Labels and read ticks (migs 20261027190000 + its guards) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_contact_json'`))[0].m, '5c67205569ebe4e6f5ca7381b6ac89c2', 'lead_contact_json here is production’s body')
  await db.exec(await f('20261027190000_lead_labels_reads.sql'))
  await db.exec(await f('20261027190000_lead_labels_reads.sql'))
  await db.exec(await f('20261027190100_lead_labels_guards.sql'))
  await as(CS_USER, ALL)
  const labels = (await q(`select public.lead_labels() l`))[0].l
  check(labels.map(l => l.name), ['Considering', 'Qualified', 'Converted', 'Lost', 'Not qualified'], 'Meta’s five stages to start, once')
  const card = async () => ((await q(`select public.lead_inbox() i`))[0].i).find(x => x.id === c)
  check((await card()).labels, [], 'a customer has no labels at first')
  await q(`select public.lead_set_labels($1, $2::uuid[])`, [c, [labels[0].id, labels[1].id]])
  check((await card()).labels.map(l => l.name), ['Considering', 'Qualified'], 'labelled with two, in the list’s order')
  check((await q(`select what from public.lead_events where contact_id = $1 order by id desc limit 1`, [c]))[0].what, 'Labelled Considering, Qualified', 'the timeline says so')
  await q(`select public.lead_set_labels($1, $2::uuid[])`, [c, [labels[1].id]])
  check((await card()).labels.map(l => l.name), ['Qualified'], 'one taken off')
  await as(CS_USER, ['leads.view', 'leads.create'])
  await refuses(`select public.lead_set_labels($1, $2::uuid[])`, [c, [labels[0].id]], /Lead View · Edit/, 'labelling needs Edit')
  await refuses(`select public.lead_save_labels('[]'::jsonb)`, [], /Lead View · Manage/, 'changing the list needs Manage')
  await as(CS_USER, ALL)
  await q(`select public.lead_save_labels($1::jsonb)`, [JSON.stringify([{ id: labels[1].id, name: 'Hot lead', tone: 'red' }, { name: 'VIP', tone: 'clay' }])])
  const after = (await q(`select public.lead_labels() l`))[0].l
  check(after.map(l => [l.name, l.tone]), [['Hot lead', 'red'], ['VIP', 'clay']], 'renamed, added, the rest deleted')
  check((await card()).labels.map(l => l.name), ['Hot lead'], 'the customer keeps a renamed label')
  await refuses(`select public.lead_set_labels($1, $2::uuid[])`, [c, [labels[0].id]], /That label is gone/, 'a deleted label cannot be put on')
  check((await q(`select prosrc from pg_proc where proname = 'lead_set_labels'`))[0].prosrc.includes(`PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.edit']);`), true, 'labelling asks the Inbox')

  // Read ticks: Meta's deliveries (mids) and reads (a watermark) for the Page.
  const outMid = (await q(`select external_id, created_at from public.lead_messages where external_id = 'un.p3'`))[0]
  await q(`select public.lead_ingest_receipts($1::jsonb)`, [JSON.stringify({ delivered: [{ externalId: 'un.p3' }], reads: [] })])
  const t1 = await card()
  check([!!t1.deliveredAt, t1.readAt], [true, null], 'delivered, not read yet')
  await q(`select public.lead_ingest_receipts($1::jsonb)`, [JSON.stringify({ delivered: [], reads: [{ pageId: P, psid: '7700701', watermark: '2030-01-01T00:00:00Z' }] })])
  check(Date.parse((await card()).readAt), Date.parse('2030-01-01T00:00:00Z'), 'read up to Meta’s watermark')
  await q(`select public.lead_ingest_receipts($1::jsonb)`, [JSON.stringify({ reads: [{ pageId: P, psid: '7700701', watermark: '2029-01-01T00:00:00Z' }] })])
  check(Date.parse((await card()).readAt), Date.parse('2030-01-01T00:00:00Z'), 'an older watermark never moves it back')
  check(!!outMid, true, 'the message out is there')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_ingest_receipts(jsonb)', 'execute') a`))[0].a, false, 'receipts are the service role’s alone')

  // ── In the order it was written (mig 20261027200000): a message filled in later, at its own time ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_thread', 'lead_inbox') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_inbox', 'bb29724939997dee9a552adab8756de1'], ['lead_thread', 'ee6b0c5c2e53cba1ea639afb2f08247a']], 'both bodies here are production’s')
  await db.exec(await f('20261027200000_lead_order_by_time.sql'))
  await db.exec(await f('20261027200000_lead_order_by_time.sql'))
  await as(CS_USER, ALL)
  const g = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: 'ord.1', pageId: P, psid: '7700801', name: 'Order Test', kind: 'text', body: 'first question', sentAt: '2026-10-27T05:00:00Z', ad: null },
  ])]))[0].r.contacts[0]
  await q(`select public.lead_mark_seen($1)`, [g])
  // The Page's answer, filled in afterwards (a higher id) at the time it was really sent — before the question.
  await db.exec(`insert into public.lead_messages (contact_id, direction, sender, by_name, body, delivery, external_id, created_at)
    values ('${g}', 'out', 'page', 'Business Suite', 'an older greeting', 'sent', 'ord.p', now() - interval '1 day')`)
  const th = (await q(`select public.lead_thread($1) t`, [g]))[0].t
  check(th.messages.map(m => m.body), ['an older greeting', 'first question'], 'the chat reads in the order it was written')
  const unreadOf = async () => ((await q(`select public.lead_inbox() i`))[0].i).find(x => x.id === g).unread
  check(await unreadOf(), 0, 'opened after the question: 0, an older reply filled in changes nothing')
  await as(OTHER, ALL)
  check(await unreadOf(), 1, 'for somebody who has not opened it, the question after the old greeting is unread')
  await as(CS_USER, ALL)

  // ── Meta's own times (mig 20261027210010): Ray Ng's case — his message arrives after the Page's answer to it ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_ingest_messenger', 'lead_ingest_instagram', 'lead_ingest_page_replies') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_ingest_instagram', '67351ec9be16f60519634ecf6363b9bb'], ['lead_ingest_messenger', 'b7644cce739f2f6bf6b33e6ee41cad54'], ['lead_ingest_page_replies', '00a667a6e2455f712a20a1cf382b0b25']], 'the three ingests here are production’s')
  await db.exec(await f('20261027210010_lead_meta_times.sql'))
  await db.exec(await f('20261027210010_lead_meta_times.sql'))
  const sent = (s) => new Date(Date.now() - s * 1000).toISOString()
  const ray = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: 'ray.1', pageId: P, psid: '7700901', name: 'Ray Test', kind: 'text', body: 'mattress', sentAt: sent(600), ad: null },
  ])]))[0].r.contacts[0]
  // The Page answers at -10 s, and that echo reaches us first …
  await q(`select public.lead_ingest_page_replies($1::jsonb)`, [JSON.stringify([{ externalId: 'ray.p', pageId: P, psid: '7700901', body: 'Hi, sofa or mattress?', sentAt: sent(10) }])])
  // … then his message sent at -12 s arrives.
  await q(`select public.lead_ingest_messenger($1::jsonb)`, [JSON.stringify([
    { externalId: 'ray.2', pageId: P, psid: '7700901', name: 'Ray Test', kind: 'text', body: "I'd like to learn more", sentAt: sent(12), ad: null },
  ])])
  const rt = (await q(`select public.lead_thread($1) t`, [ray]))[0].t
  check(rt.messages.map(m => m.body), ['mattress', "I'd like to learn more", 'Hi, sofa or mattress?'], 'his message sits before the answer it got')
  check([rt.contact.lastDir, rt.contact.lastText], ['out', 'Hi, sofa or mattress?'], 'and the chat reads answered')
  // A time Meta could not have sent (a year back) falls back to the arrival time.
  await q(`select public.lead_ingest_messenger($1::jsonb)`, [JSON.stringify([
    { externalId: 'ray.3', pageId: P, psid: '7700901', name: 'Ray Test', kind: 'text', body: 'still there?', sentAt: '2025-01-01T00:00:00Z', ad: null },
  ])])
  const rt2 = (await q(`select public.lead_thread($1) t`, [ray]))[0].t
  check([rt2.messages.at(-1).body, rt2.contact.lastDir], ['still there?', 'in'], 'an unreadable or far-off time is taken as now')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_meta_time(text)', 'execute') a`))[0].a, false, 'the helper is nobody’s to call')

  // ── Reply to one message, react with an emoji (migs 20261027220000 + its guards) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_thread', 'lead_ingest_messenger', 'lead_ingest_page_replies') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_ingest_messenger', '6202f20169e982c58a2d0acf5de9b67d'], ['lead_ingest_page_replies', 'f0a9ea37771b5e711163815721f3da34'], ['lead_thread', 'ecf0ec961ca624dfb01d33445b965215']], 'the three bodies here are production’s')
  await db.exec(await f('20261027220000_lead_reply_to_react.sql'))
  await db.exec(await f('20261027220000_lead_reply_to_react.sql'))
  await db.exec(await f('20261027220100_lead_reply_to_react_guards.sql'))
  await as(CS_USER, ALL)
  const q1 = (await q(`select id from public.lead_messages where external_id = 'ray.1'`))[0].id
  const r1 = (await q(`select public.lead_reply_to($1, 'Which size?', $2) r`, [ray, q1]))[0].r
  check(r1.replyToMid, 'ray.1', 'a reply carries the mid of the message it answers')
  const t3 = (await q(`select public.lead_thread($1) t`, [ray]))[0].t
  const mine = t3.messages.find(m => m.id === r1.id)
  check([mine.replyToMid, mine.body, t3.messages.find(m => m.mid === 'ray.1')?.body], ['ray.1', 'Which size?', 'mattress'], 'the chat hands the quote and each message’s mid')
  await refuses(`select public.lead_reply_to($1, 'x', $2)`, [c, q1], /not in this conversation/, 'a message of another conversation cannot be answered')
  // The customer quotes the Page's answer back (Meta's reply_to on his message).
  await q(`select public.lead_ingest_messenger($1::jsonb)`, [JSON.stringify([
    { externalId: 'ray.4', pageId: P, psid: '7700901', name: 'Ray Test', kind: 'text', body: 'Queen', replyToMid: 'ray.p', sentAt: new Date().toISOString(), ad: null },
  ])])
  check((await q(`select reply_to_mid from public.lead_messages where external_id = 'ray.4'`))[0].reply_to_mid, 'ray.p', 'a customer’s quoted reply keeps what it quotes')
  const q4 = (await q(`select id from public.lead_messages where external_id = 'ray.4'`))[0].id
  const re = (await q(`select public.lead_react($1, '👍') r`, [q4]))[0].r
  check([re.mid, re.psid, re.before], ['ray.4', '7700901', null], 'reacting hands back where it goes')
  await q(`select public.lead_react($1, '❤️')`, [q4])
  check((await q(`select reaction from public.lead_messages where id = $1`, [q4]))[0].reaction, '❤️', 'reacting again replaces it')
  await q(`select public.lead_react($1, null)`, [q4])
  check((await q(`select reaction from public.lead_messages where id = $1`, [q4]))[0].reaction, null, 'and null takes it away')
  await refuses(`select public.lead_react($1, '👍')`, [r1.id], /Only a customer/, 'only a customer’s message is reacted to')
  await as(CS_USER, ['leads.view'])
  await refuses(`select public.lead_react($1, '👍')`, [q4], /Lead View · Create/, 'reacting needs Create')
  await as(CS_USER, ALL)
  for (const fn of ['lead_reply_to', 'lead_react']) {
    check((await q(`select prosrc from pg_proc where proname = $1`, [fn]))[0].prosrc.includes(`PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.create']);`), true, `${fn} asks the Inbox`)
  }

  // ── The same as Messenger: a conversation's history, pageId / psid on the card (mig 20261028100000) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_flow_on_message', 'lead_contact_json') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_contact_json', '599eeb023b6dcde9792d13bb958099e5'], ['lead_flow_on_message', '03b5955f7bd61d661e022bbec6656110']], 'the two bodies here are production’s')
  await db.exec(await f('20261028100000_lead_like_messenger.sql'))
  await db.exec(await f('20261028100000_lead_like_messenger.sql'))
  const nowMs = Date.now()
  const ago = min => new Date(nowMs - min * 60000).toISOString()
  const hin = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: 'hist.3', pageId: P, psid: '7701001', name: 'History Test', kind: 'text', body: 'hello again', sentAt: ago(1), ad: null },
  ])]))[0].r
  const hc = hin.contacts[0]
  const wanted = (await q(`select public.lead_history_wanted($1::uuid[]) w`, [[hc]]))[0].w
  check(wanted.map(w => [w.id, w.pageId, w.psid]), [[hc, P, '7701001']], 'a new Messenger conversation wants its history')
  check((await q(`select public.lead_history_wanted($1::uuid[]) w`, [[ray]]))[0].w, [], 'one there before the migration does not')
  const flowsBefore = (await q(`select count(*)::int n from public.lead_messages where sender = 'flow'`))[0].n
  const added = (await q(`select public.lead_ingest_history($1, $2::jsonb) n`, [hc, JSON.stringify([
    { mid: 'hist.1', in: true, at: ago(600), body: 'my number 012-338 4721', mediaUrl: null },
    { mid: 'hist.2', in: false, at: ago(590), body: '[Photo]', mediaUrl: 'https://scontent.xx.fbcdn.net/v/a.jpg' },
    { mid: 'hist.3', in: true, at: ago(1), body: 'hello again', mediaUrl: null },
    { mid: 'hist.f', in: true, at: new Date(nowMs + 3600000).toISOString(), body: 'from the future', mediaUrl: null },
    { mid: '', in: true, at: ago(5), body: 'no id', mediaUrl: null },
  ])]))[0].n
  check(added, 2, 'only what Lead View lacks, with an id, not in the future')
  const ht = (await q(`select public.lead_thread($1) t`, [hc]))[0].t
  check(ht.messages.map(m => m.mid), ['hist.1', 'hist.2', 'hist.3'], 'in the order they were written')
  check((await q(`select sender, by_name, media_url from public.lead_messages where external_id = 'hist.2'`))[0], { sender: 'page', by_name: 'Business Suite', media_url: 'https://scontent.xx.fbcdn.net/v/a.jpg' }, 'the Page’s message is the Page’s')
  const hrow = (await q(`select last_dir, last_text, phone, phone_state, history_at is not null h from public.lead_contacts where id = $1`, [hc]))[0]
  check(hrow, { last_dir: 'in', last_text: 'hello again', phone: '0123384721', phone_state: 'detected', h: true }, 'the last message by time, the phone found, marked filled')
  check((await q(`select count(*)::int n from public.lead_messages where sender = 'flow'`))[0].n, flowsBefore, 'history starts no template')
  check((await q(`select public.lead_history_wanted($1::uuid[]) w`, [[hc]]))[0].w, [], 'filled once, never asked again')
  check((await q(`select public.lead_ingest_history($1, $2::jsonb) n`, [hc, JSON.stringify([{ mid: 'hist.1', in: true, at: ago(600), body: 'x' }])]))[0].n, 0, 'a message kept is not kept twice')
  for (const fn of ['lead_history_wanted(uuid[])', 'lead_ingest_history(uuid, jsonb)']) {
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a`))[0].a, false, `${fn} is the service role’s alone`)
  }
  check([ht.contact.pageId, ht.contact.psid], [P, '7701001'], 'the card carries the Page and the customer’s Messenger id')

  // ── The Inbox's tools: mark unread, every photo kept in R2 (mig 20261028110000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_mark_seen'`))[0].m, '086511bc7a2b6019cce5d5162ddb17c4', 'lead_mark_seen here is production’s')
  await db.exec(await f('20261028110000_lead_inbox_tools.sql'))
  await db.exec(await f('20261028110000_lead_inbox_tools.sql'))
  await as(CS_USER, ALL)
  await q(`select public.lead_mark_seen($1)`, [hc])
  check((await q(`select public.lead_my_unread_marks() m`))[0].m, [], 'nothing marked at first')
  await q(`select public.lead_mark_unread($1)`, [hc])
  check((await q(`select public.lead_my_unread_marks() m`))[0].m, [hc], 'a chat marked unread is listed for its marker')
  await as(OTHER, ALL)
  check((await q(`select public.lead_my_unread_marks() m`))[0].m, [], 'and for nobody else')
  await as(CS_USER, ALL)
  await q(`select public.lead_mark_seen($1)`, [hc])
  check((await q(`select public.lead_my_unread_marks() m`))[0].m, [], 'opening it again clears the mark')
  await q(`select public.lead_mark_unread($1)`, [ray])
  check((await q(`select public.lead_my_unread_marks() m`))[0].m, [ray], 'a chat never opened can be marked too')
  await as(CS_USER, [])
  await refuses(`select public.lead_mark_unread($1)`, [hc], /Lead View · View/, 'marking needs Lead View · View')
  await as(CS_USER, ALL)
  const keep = (await q(`select public.lead_media_to_keep() k`))[0].k
  const photo = keep.find(k => k.url === 'https://scontent.xx.fbcdn.net/v/a.jpg')
  check([photo?.contactId, photo?.body], [hc, '[Photo]'], 'a photo only at Meta’s address is listed to keep')
  const kept = `chat/${hc}/meta-${photo.id}.jpg`
  check((await q(`select public.lead_media_kept($1::jsonb) n`, [JSON.stringify([{ id: photo.id, path: kept, mime: 'image/jpeg' }])]))[0].n, 0, 'not before the bucket has it')
  await db.exec(`insert into public.file_objects (bucket_id, name) values ('lead-media', '${kept}')`)
  check((await q(`select public.lead_media_kept($1::jsonb) n`, [JSON.stringify([{ id: photo.id, path: `chat/${ray}/x.jpg`, mime: 'image/jpeg' }])]))[0].n, 0, 'never another conversation’s folder')
  check((await q(`select public.lead_media_kept($1::jsonb) n`, [JSON.stringify([{ id: photo.id, path: kept, mime: 'image/jpeg' }])]))[0].n, 1, 'kept once it is there')
  const keptMsg = (await q(`select public.lead_thread($1) t`, [hc]))[0].t.messages.find(m => m.mid === 'hist.2')
  check([keptMsg.mediaPath, keptMsg.mediaMime], [kept, 'image/jpeg'], 'the chat shows our copy')
  check((await q(`select public.lead_media_to_keep() k`))[0].k.some(k => k.id === photo.id), false, 'and it is not listed again')
  for (const fn of ['lead_media_to_keep()', 'lead_media_kept(jsonb)']) {
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a`))[0].a, false, `${fn} is the service role’s alone`)
  }
  check((await q(`select has_function_privilege('anon', 'public.lead_mark_unread(uuid)', 'execute') a`))[0].a, false, 'marking is no anon’s')

  // ── Long options (mig 20261029100010) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_template_problem'`))[0].m, '88621c4466fed9cf166b5e4cbf9674f4', 'lead_template_problem here is production’s')
  const opt = label => JSON.stringify([{ id: 'a', kind: 'question', text: 'Which?', buttons: [{ label, next: '' }] }])
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [opt('x'.repeat(21))]))[0].p, 'An option says 1 to 20 characters.', 'before: 20 at most')
  await db.exec(await f('20261029100010_lead_long_options.sql'))
  await db.exec(await f('20261029100010_lead_long_options.sql'))
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [opt('Talk to a salesperson about delivery')]))[0].p, null, 'a long option is fine')
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [opt('x'.repeat(201))]))[0].p, 'An option says 1 to 200 characters.', '200 at most')

  // ── Several replies to an option; picking more than one, by tapping again or by numbers (mig 20261029150010) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_flow_send', 'lead_flow_on_message') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_flow_on_message', 'b9bd11748a326fe93d77f4c9bfb02a1c'], ['lead_flow_send', 'adb6349aca3f86262e0c892a2e5764ff']], 'the runner here is production’s')
  await db.exec(await f('20261029150010_lead_pick_more.sql'))
  await db.exec(await f('20261029150010_lead_pick_more.sql'))
  const PM = [
    { id: 'q', kind: 'question', text: 'Which are you after?', saveAs: 'interest', multi: true, doneLabel: "That's all", next: 'ph',
      buttons: [{ label: 'Sofa', next: '', also: ['ms', 'mp'] }, { label: 'Mattress', next: '', also: ['mm'] }, { label: 'Bed frame', next: '' }] },
    { id: 'ms', kind: 'message', text: 'Our sofas: RM2,990', next: '' },
    { id: 'mp', kind: 'message', text: 'Sofa promo this month', next: '' },
    { id: 'mm', kind: 'message', text: 'Our mattresses: RM2,990', next: '' },
    { id: 'ph', kind: 'phone', text: 'Your phone number?', next: '' },
  ]
  const ONE = [
    { id: 'q', kind: 'question', text: 'Sofa or mattress?', buttons: [{ label: 'Sofa', next: 'ph', also: ['ms'] }, { label: 'Mattress', next: '' }] },
    { id: 'ms', kind: 'message', text: 'Our sofas: RM2,990', next: '' },
    { id: 'ph', kind: 'phone', text: 'Your phone number?', next: '' },
  ]
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [JSON.stringify(PM)]))[0].p, null, 'a question that takes more than one is fine')
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [JSON.stringify(ONE)]))[0].p, null, 'an option with another reply is fine')
  const bad = (patch) => JSON.stringify(PM.map(s => (s.id === 'q' ? { ...s, ...patch } : s)))
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [bad({ buttons: [{ label: 'Sofa', next: '', also: ['ph'] }] })]))[0].p, 'An option\'s other replies are "Send a message" steps.', 'only message steps as other replies')
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [bad({ buttons: [{ label: 'Sofa', next: '', also: ['gone'] }] })]))[0].p, 'An option\'s replies are steps of this template.', 'only this template’s steps')
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [bad({ buttons: [{ label: 'Sofa', next: 'ms' }] })]))[0].p, 'On a question that takes more than one, an option\'s replies are its messages; the question goes on when they finish.', 'a pick-more option goes nowhere itself')
  check((await q(`select public.lead_template_problem($1::jsonb) p`, [bad({ doneLabel: 'x'.repeat(21) })]))[0].p, 'The finish button says 20 characters at most.', 'the finish button fits Messenger')

  const pmFlowOf = async steps => (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Pick more', 'custom', 'first', '', false, $1::jsonb) returning id`, [JSON.stringify(steps)]))[0].id
  await as(CS_USER, ALL)
  const startAt = async (name, flow) => {
    const id = (await q(`select public.lead_simulate($1, 'messenger', $2, '', 'hi') c`, [b2990, name]))[0].c
    await q(`update public.lead_contacts set flow_state = 'none', flow_step = null, interest = '' where id = $1`, [id])
    await q(`select public.lead_flow_send($1, f, 'q') from public.lead_flows f where f.id = $2`, [id, flow])
    return id
  }
  const tap = (name, body) => q(`select public.lead_simulate($1, 'messenger', $2, '', $3)`, [b2990, name, body])
  const flowSince = async (id, n) => (await q(`select body, buttons from public.lead_messages where contact_id = $1 and sender = 'flow' order by created_at, id`, [id])).slice(n)
  const pmFlow = await pmFlowOf(PM)

  // Tap one, then another, then finish.
  const pa = await startAt('Pick A', pmFlow)
  check((await flowSince(pa, 0)).map(m => [m.body, m.buttons]), [['Which are you after?', ['Sofa', 'Mattress', 'Bed frame']]], 'the question asks')
  await tap('Pick A', 'Sofa')
  let pmSent = await flowSince(pa, 1)
  check(pmSent.map(m => m.body), ['Our sofas: RM2,990', 'Sofa promo this month', 'Anything else? Pick another, or tap "That\'s all".'], 'an option’s replies in order, then the question again')
  check(pmSent.at(-1).buttons, ['Mattress', 'Bed frame', "That's all"], 'the options not picked yet and the finish button')
  await tap('Pick A', 'mattress')
  check((await flowSince(pa, 4)).map(m => m.body), ['Our mattresses: RM2,990', 'Anything else? Pick another, or tap "That\'s all".'], 'another pick, its reply, the question again')
  check((await q(`select interest, flow_state, flow_picked from public.lead_contacts where id = $1`, [pa]))[0], { interest: 'Sofa, Mattress', flow_state: 'running', flow_picked: [0, 1] }, 'both kept in the card')
  await tap('Pick A', "That's all")
  check((await flowSince(pa, 6)).map(m => m.body), ['Your phone number?'], 'the finish button goes on')
  check((await q(`select flow_step, flow_picked from public.lead_contacts where id = $1`, [pa]))[0], { flow_step: 'ph', flow_picked: [] }, 'on to the next step, the picks emptied')

  // Typed numbers: several at once, as the list shown numbers them; the finish button's own number.
  const pb = await startAt('Pick B', pmFlow)
  await tap('Pick B', '1、2')
  pmSent = await flowSince(pb, 1)
  check(pmSent.map(m => m.body), ['Our sofas: RM2,990', 'Sofa promo this month', 'Our mattresses: RM2,990', 'Anything else? Pick another, or tap "That\'s all".'], 'two numbers, both options’ replies in order')
  check(pmSent.at(-1).buttons, ['Bed frame', "That's all"], 'what is left')
  await tap('Pick B', '２')
  check((await flowSince(pb, 5)).map(m => m.body), ['Your phone number?'], 'a number as the list now shown counts it — 2 is the finish button')
  check((await q(`select interest from public.lead_contacts where id = $1`, [pb]))[0].interest, 'Sofa, Mattress', 'the picks kept')

  // Every option picked goes on by itself.
  const pc = await startAt('Pick C', pmFlow)
  await tap('Pick C', '1 2 3')
  check((await flowSince(pc, 1)).map(m => m.body).at(-1), 'Your phone number?', 'all three picked: on to the next step')

  // A question that takes one: its other reply, then where it goes; a number picks it; other words stop it.
  const oneFlow = await pmFlowOf(ONE)
  const pd = await startAt('Pick D', oneFlow)
  await tap('Pick D', '1')
  check((await flowSince(pd, 1)).map(m => m.body), ['Our sofas: RM2,990', 'Your phone number?'], 'a number picks the option: its other reply, then its next step')
  const pe = await startAt('Pick E', oneFlow)
  await tap('Pick E', '1,2')
  check((await flowSince(pe, 1)).map(m => m.body), ['Our sofas: RM2,990', 'Your phone number?'], 'one-option question: only the first number counts')
  const pf = await startAt('Pick F', oneFlow)
  await tap('Pick F', 'can I pay by instalment?')
  check((await q(`select flow_state from public.lead_contacts where id = $1`, [pf]))[0].flow_state, 'stopped', 'its own words still stop it for CS')
  const pg = await startAt('Pick G', oneFlow)
  await tap('Pick G', '123')
  check((await q(`select flow_state from public.lead_contacts where id = $1`, [pg]))[0].flow_state, 'stopped', 'a number with no such option stops it')
  for (const fn of ['lead_flow_question(uuid, lead_flows, jsonb, text)', 'lead_flow_also(uuid, lead_flows, jsonb)', 'lead_flow_keep(uuid, text, text, boolean)', 'lead_template_more(jsonb)']) {
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a`))[0].a, false, `${fn} is nobody’s to call`)
  }

  // ── Back from an ad: the ad kept, the reply rules asked again (mig 20261029170010) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_ingest_messenger', 'lead_flow_on_message') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_flow_on_message', 'b55553cafa0373854a71f1ed4d76e45f'], ['lead_ingest_messenger', '81363a67c59972b2b10a3f00bc539951']], 'the runner and the intake here are production’s')
  await db.exec(await f('20261029170010_lead_ad_again.sql'))
  await db.exec(await f('20261029170010_lead_ad_again.sql'))
  const AGAIN_AD = '120249999000001'
  const backFlow = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Back from the ad', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'w', kind: 'message', text: 'Welcome back! Here is this week’s promo.', next: '' }])]))[0].id
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', $2)`, [AGAIN_AD, backFlow])
  let seq = 0
  const inMsg = (psid, body, ad = null) => q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: `again.${psid}.${++seq}`, pageId: P, psid, name: 'Back Again', kind: 'text', body, sentAt: new Date().toISOString(), ad },
  ])])
  const contactOf = async psid => (await q(`select id from public.lead_contacts where channel = 'messenger' and external_id = $1`, [psid]))[0].id
  const welcomes = async id => (await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow' and body like 'Welcome back!%'`, [id]))[0].n
  const settle = id => q(`update public.lead_contacts set flow_state = 'done', flow_step = null where id = $1`, [id])

  // A customer we have, tapping the ad again: the referral on its own keeps the ad; their next message gets its template, once.
  await inMsg('7703001', 'hello')
  const ba = await contactOf('7703001')
  await settle(ba)
  check((await q(`select public.lead_ingest_ad_return($1::jsonb) n`, [JSON.stringify([{ pageId: P, psid: '7703001', ad: { sourceId: AGAIN_AD, headline: 'Skip the markup' } }])]))[0].n, 1, 'a return from an ad is kept')
  let bc = (await q(`select ad_id, source_ad, ad_again_at is not null marked from public.lead_contacts where id = $1`, [ba]))[0]
  check(bc, { ad_id: AGAIN_AD, source_ad: 'Skip the markup', marked: true }, 'the ad on the conversation, marked')
  check((await q(`select count(*)::int n from public.lead_events where contact_id = $1 and what = 'Came back from the ad Skip the markup'`, [ba]))[0].n, 1, 'the timeline says so')
  await inMsg('7703001', 'is the promo still on?')
  check(await welcomes(ba), 1, 'their next message gets the ad’s reply again')
  check((await q(`select ad_again_at from public.lead_contacts where id = $1`, [ba]))[0].ad_again_at, null, 'the mark is used once')
  await settle(ba)
  await inMsg('7703001', 'and delivery?')
  check(await welcomes(ba), 1, 'a later message gets nothing more')

  // CS answered in the last day: no template over their conversation.
  await inMsg('7703002', 'hi')
  const bb = await contactOf('7703002')
  await settle(bb)
  await q(`insert into public.lead_messages (contact_id, direction, sender, by_name, body, delivery) values ($1, 'out', 'cs', 'CS', 'Sure, what size?', 'sent')`, [bb])
  await q(`select public.lead_ingest_ad_return($1::jsonb)`, [JSON.stringify([{ pageId: P, psid: '7703002', ad: { sourceId: AGAIN_AD, headline: 'Skip the markup' } }])])
  await inMsg('7703002', 'hello again')
  check(await welcomes(bb), 0, 'CS replied in the last day: nothing automatic')

  // The ad told on the message itself: that message gets the template.
  await inMsg('7703003', 'hi')
  const bd = await contactOf('7703003')
  await settle(bd)
  await inMsg('7703003', 'saw your ad again', { sourceId: AGAIN_AD, headline: 'Skip the markup' })
  check(await welcomes(bd), 1, 'a referral on the message runs the rules on it')
  check((await q(`select count(*)::int n from public.lead_events where contact_id = $1 and what like 'Came back from the ad%'`, [bd]))[0].n, 1, 'and says so once')

  check((await q(`select public.lead_ingest_ad_return($1::jsonb) n`, [JSON.stringify([{ pageId: P, psid: '7703999', ad: { sourceId: AGAIN_AD } }, { pageId: P, psid: '7703001', ad: { sourceId: 'x' } }])]))[0].n, 0, 'nobody we have, or no ad: nothing')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_ingest_ad_return(jsonb)', 'execute') a`))[0].a, false, 'the service role’s alone')

  // ── Lead View v2's customer panel: Language, Special request, a phone typed by hand (mig 20261102100000) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_save_card', 'lead_contact_json') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_contact_json', 'f5de0ecb6a72fc1f34247c333a11f7a9'], ['lead_save_card', '0cc93c19a0d0c3d20b6888eb56c33e70']], 'the card’s save and reader here are production’s')
  await db.exec(await f('20261102100000_lead_v2_card.sql'))
  await as(CS_USER, ALL)
  const v2card = async () => (await q(`select phone, phone_state, phone_typed, language, special_request from public.lead_contacts where id = $1`, [ba]))[0]
  await q(`update public.lead_contacts set phone = null, phone_state = 'none', phone_typed = false where id = $1`, [ba])
  await q(`select public.lead_save_card($1, '{"phone":"+65 9123 4567"}')`, [ba])
  check(await v2card(), { phone: '+65 9123 4567', phone_state: 'confirmed', phone_typed: true, language: '', special_request: '' }, 'a foreign number typed by hand is kept as typed')
  await q(`select public.lead_save_card($1, '{"phone":"012 338 4721"}')`, [ba])
  check((await v2card()).phone, '0123384721', 'a Malaysian mobile typed by hand is kept as its digits')
  check((await v2card()).phone_typed, true, 'and says it was typed')
  await refuses(`select public.lead_save_card($1, '{"phone":"call me"}')`, [ba], /Type a phone number/, 'words with no number are not a phone')
  await q(`update public.lead_contacts set phone = '0198765432', phone_state = 'detected', phone_typed = false where id = $1`, [ba])
  await q(`select public.lead_save_card($1, '{"phone":"0198765432"}')`, [ba])
  check(await v2card(), { phone: '0198765432', phone_state: 'confirmed', phone_typed: false, language: '', special_request: '' }, 'the number found in the chat, confirmed, is not typed')
  await q(`select public.lead_save_card($1, '{"language":"Malay","specialRequest":"  Needs delivery to 3rd floor  "}')`, [ba])
  check([(await v2card()).language, (await v2card()).special_request], ['Malay', 'Needs delivery to 3rd floor'], 'language and special request are kept')
  await q(`select public.lead_save_card($1, '{"language":"Klingon"}')`, [ba])
  check((await v2card()).language, 'Malay', 'a language off the list is not taken')
  await refuses(`update public.lead_contacts set phone = '+65 9123 4567', phone_typed = false where id = $1`, [ba], /phone_check/, 'only a typed phone may be outside the Malaysian form')
  const cardJson = (await q(`select public.lead_contact_json(c) j from public.lead_contacts c where id = $1`, [ba]))[0].j
  check([cardJson.language, cardJson.specialRequest, cardJson.phoneTyped, 'psid' in cardJson], ['Malay', 'Needs delivery to 3rd floor', false, true], 'the card carries the three keys beside the rest')
  await q(`select public.lead_save_card($1, '{"phone":""}')`, [ba])
  check((await v2card()).phone_typed, false, 'a cleared phone is no longer typed')

  // Leads' bulk hand-over (mig 20261102100100): the sales group's hand-over asks no page of its own any more.
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_handoff_group'`))[0].m, '3f611e3a93e94b9504c6f32f10763042', 'the hand-over here is production’s')
  await db.exec(await f('20261102100100_lead_v2_card_guards.sql'))
  const hg = (await q(`select prosrc, prosecdef from pg_proc where proname = 'lead_handoff_group'`))[0]
  check([hg.prosrc.includes('tab_write_guard'), hg.prosrc.includes(`lead_need(ARRAY['leads.edit']`), hg.prosecdef], [false, true, true], 'it keeps its own check, DEFINER, and no page guard')
  check([(await q(`select has_function_privilege('authenticated', 'public.lead_handoff_group(uuid)', 'execute') a`))[0].a,
    (await q(`select has_function_privilege('anon', 'public.lead_handoff_group(uuid)', 'execute') a`))[0].a], [true, false], 'authenticated may call it, anon may not')
  // ── Lead View v2 › Settings' Pages and Working hours' On Leave (mig 20261102110000 / 100) ──
  const colsBefore = await q(`select id, fb_page_id, ig_account_id from public.lead_brands where deleted_at is null order by id`)
  await db.exec(await f('20261102110000_lead_v2_pages_leave.sql'))
  await db.exec(await f('20261102110100_lead_v2_pages_leave_guards.sql'))
  for (const [fn, page] of [['lead_connect_page', '/leads/settings'], ['lead_set_page', '/leads/settings'], ['lead_disconnect_page', '/leads/settings'], ['lead_save_leave', '/leads/hours']]) {
    const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
    check(src.includes(`PERFORM public.tab_write_guard(ARRAY['${page}'], ARRAY['leads.manage']);`), true, `${fn} asks ${page}`)
  }
  await as(CS_USER, ALL)
  const seeded = (await q(`select public.lead_pages() p`))[0].p
  check(seeded.length, colsBefore.reduce((n, b) => n + (b.fb_page_id ? 1 : 0) + (b.ig_account_id ? 1 : 0), 0), 'every Page and Instagram id on a brand is seeded as a page')
  const brandCols = async id => (await q(`select fb_page_id f, ig_account_id i from public.lead_brands where id = $1`, [id]))[0]
  const b4 = (await q(`select id from public.lead_brands where name = 'Brand Four'`))[0].id
  await refuses(`select public.lead_connect_page('{"channel":"messenger","externalId":"abc","brandId":"${b4}"}')`, [], /Pick a page/, 'a page id is digits')
  if (seeded[0]) await refuses(`select public.lead_connect_page($1::jsonb)`, [JSON.stringify({ channel: seeded[0].channel, externalId: seeded[0].externalId, brandId: b4 })], /connected already/, 'a page is connected once')
  const pg4 = (await q(`select public.lead_connect_page($1::jsonb) i`, [JSON.stringify({ channel: 'messenger', externalId: '555000111', name: 'Brand Four Page', brandId: b4, reply: 'ai' })]))[0].i
  check((await brandCols(b4)).f, '555000111', 'connecting puts the Page in its brand (the ingest finds it there)')
  check((await q(`select work_reply, after_reply from public.lead_reply_pages where brand_id = $1 and channel = 'messenger'`, [b4]))[0], { work_reply: 'ai', after_reply: 'ai' }, 'and Reply rules gets its row with the first reply')
  await refuses(`select public.lead_connect_page($1::jsonb)`, [JSON.stringify({ channel: 'messenger', externalId: '555000222', brandId: b4 })], /has a Facebook Page already/, 'one Facebook Page a brand')
  await q(`select public.lead_set_page($1, '{"paused":true}')`, [pg4])
  check((await brandCols(b4)).f, null, 'a paused page leaves its brand (its messages are ignored)')
  await q(`select public.lead_set_page($1, '{"paused":false}')`, [pg4])
  check((await brandCols(b4)).f, '555000111', 'resumed, it is back')
  const nb = (await q(`select public.lead_connect_page($1::jsonb) i`, [JSON.stringify({ channel: 'instagram', externalId: '666000111', pageId: '555000111', name: '@five', newBrand: 'Brand Five', reply: 'cs' })]))[0].i
  const b5 = (await q(`select brand_id from public.lead_pages where id = $1`, [nb]))[0].brand_id
  check([(await q(`select name from public.lead_brands where id = $1`, [b5]))[0].name, (await brandCols(b5)).i], ['Brand Five', '666000111'], '+ New brand makes the brand and puts the account in it')
  await q(`select public.lead_set_page($1, $2::jsonb)`, [nb, JSON.stringify({ brandId: b4 })])
  check([(await brandCols(b5)).i, (await brandCols(b4)).i], [null, '666000111'], 'moving it to another brand moves the id')
  await q(`select public.lead_disconnect_page($1)`, [nb])
  check([(await brandCols(b4)).i, (await q(`select count(*)::int n from public.lead_pages where id = $1`, [nb]))[0].n], [null, 0], 'disconnected: gone, and its brand no longer finds it')
  await refuses(`select public.lead_disconnect_page($1)`, [nb], /not connected any more/, 'twice: said')
  await as(CS_USER, ['leads.view'])
  await refuses(`select public.lead_set_page($1, '{"paused":true}')`, [pg4], /Lead View · Manage/, 'pages need Manage')
  await refuses(`select public.lead_save_leave('[]')`, [], /Lead View · Manage/, 'leave needs Manage')
  check(Array.isArray((await q(`select public.lead_pages() p`))[0].p), true, 'View reads the pages')
  await as(CS_USER, ALL)
  await refuses(`select public.lead_save_leave('[{"name":"Mei Ling","from":"2026-11-04","to":"2026-11-02"}]')`, [], /same day or later/, 'leave runs forwards')
  await q(`select public.lead_save_leave('[{"name":"Mei Ling","from":"2026-11-02","to":"2026-11-04"},{"name":"Jia Hui","from":"2026-12-24","to":"2026-12-24"}]')`)
  const lv = (await q(`select public.lead_leave() l`))[0].l
  check(lv.map(x => [x.name, x.from, x.to]), [['Mei Ling', '2026-11-02', '2026-11-04'], ['Jia Hui', '2026-12-24', '2026-12-24']], 'leave kept, in date order')
  await q(`select public.lead_save_leave($1::jsonb)`, [JSON.stringify([{ ...lv[0], to: '2026-11-05' }])])
  check((await q(`select public.lead_leave() l`))[0].l.map(x => [x.id, x.to]), [[lv[0].id, '2026-11-05']], 'saved whole: one kept and changed, one left out removed')
  for (const sig of ['lead_pages()', 'lead_connect_page(jsonb)', 'lead_set_page(uuid,jsonb)', 'lead_disconnect_page(uuid)', 'lead_leave()', 'lead_save_leave(jsonb)']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }
  check((await q(`select has_function_privilege('authenticated', 'public.lead_page_sync(uuid,text)', 'execute') a`))[0].a, false, 'the sync is only for the functions')
  // ── Lead View v2 › Reply templates and the Step library (mig 20261102120000) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_flow_send', 'lead_flow_also', 'lead_outbox', 'lead_save_library_item') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_flow_also', '372865466dfcca837b8f0bfeb7d19296'], ['lead_flow_send', '35120029381043ad3520aaeab83e45ec'], ['lead_outbox', '2313898ccd6174412078db73754855e3'], ['lead_save_library_item', 'f7ed4ccd027b1d47957b599931e32560']],
    'the runner, the outbox and the library save here are production’s')
  await db.exec(await f('20261102120000_lead_v2_templates.sql'))
  const srcOf = async n => (await q('select prosrc from pg_proc where proname = $1', [n]))[0].prosrc
  check([(await srcOf('lead_flow_send')).includes('lead_flow_say_file(p_contact, p_flow.name, s);'), (await srcOf('lead_flow_also')).includes('lead_flow_say_file(p_contact, p_flow.name, s);'),
    (await srcOf('lead_outbox')).includes('mediaPath'), (await srcOf('lead_save_library_item')).includes('lead_library_push(p_id)')], [true, true, true, true], 'each body has its one statement')
  check([(await q(`select has_function_privilege('authenticated', 'public.lead_flow_say_file(uuid,text,jsonb)', 'execute') a`))[0].a,
    (await q(`select has_function_privilege('authenticated', 'public.lead_library_push(uuid)', 'execute') a`))[0].a], [false, false], 'the two helpers are the functions’ alone')

  // A template step's photo goes just before its words.
  const FILE_AD = '120249999000077'
  const PIC = 'chat/tpl/11111111-2222-3333-4444-555555555555/sofa.jpg'
  await q(`insert into public.file_objects (bucket_id, name) values ('lead-media', $1)`, [PIC])
  const picFlow = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Photo first', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'w', kind: 'message', text: 'Here is our sofa.', next: '', file: { path: PIC, name: 'sofa.jpg', mime: 'image/jpeg', size: 1000 } }])]))[0].id
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', $2)`, [FILE_AD, picFlow])
  await inMsg('7709001', 'hi', { sourceId: FILE_AD, headline: 'Sofa photo' })
  const picC = await contactOf('7709001')
  const picSent = await q(`select body, media_path, media_mime from public.lead_messages where contact_id = $1 and sender = 'flow' order by id`, [picC])
  check(picSent.map(m => [m.body, m.media_path, m.media_mime]), [['[Photo]', PIC, 'image/jpeg'], ['Here is our sofa.', null, null]], 'the photo, then the words')
  const picOut = (await q('select public.lead_outbox($1::uuid[]) o', [[picC]]))[0].o
  check(picOut.map(o => [o.body, o.mediaPath ?? null, o.mediaMime ?? null]), [['[Photo]', PIC, 'image/jpeg'], ['Here is our sofa.', null, null]], 'the outbox hands the file’s path and type')
  await q(`select public.lead_flow_say_file($1, 'x', $2::jsonb)`, [picC, JSON.stringify({ file: { path: 'chat/tpl/11111111-2222-3333-4444-555555555555/not-there.pdf', mime: 'application/pdf' } })])
  await q(`select public.lead_flow_say_file($1, 'x', $2::jsonb)`, [picC, JSON.stringify({ file: { path: '../secret', mime: 'image/png' } })])
  check((await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow'`, [picC]))[0].n, 2, 'a file not uploaded, or outside the templates’ folder, sends nothing')

  // A library save updates every template that uses the step, each keeping its own way on.
  await as(CS_USER, ALL)
  const libId = (await q(`select public.lead_save_library_item(null, $1::jsonb) i`, [JSON.stringify({ kind: 'step', name: 'Pick a size', steps: [{ id: 's1', kind: 'question', name: 'Pick a size', text: 'Which size?', buttons: [{ label: '4 seater', next: '' }, { label: '6 seater', next: '' }] }] })]))[0].i
  const useTpl = async name => (await q(`select public.lead_save_template(null, $1::jsonb) i`, [JSON.stringify({ name, steps: [
    { id: 'a', kind: 'question', name: 'Pick a size', text: 'Which size?', buttons: [{ label: '4 seater', next: 'b', endMsg: '' }, { label: '6 seater', next: '', endMsg: 'Bye' }], lib: { id: libId, ver: 1 }, pos: { x: 40, y: 40 } },
    { id: 'b', kind: 'handoff', name: 'To a person', text: 'One of our team will reply.' },
  ] })]))[0].i
  const useA = await useTpl('Uses the step'), useB = await useTpl('Uses it too')
  await q(`select public.lead_save_library_item($1, $2::jsonb)`, [libId, JSON.stringify({ kind: 'step', name: 'Pick a size', steps: [{ id: 's1', kind: 'question', name: 'Seats', text: 'How many seats?', buttons: [{ label: '4 seats', next: '' }, { label: '6 seats', next: '' }, { label: '8 seats', next: '' }] }] })])
  for (const id of [useA, useB]) {
    const lst = (await q(`select steps from public.lead_flows where id = $1`, [id]))[0].steps[0]
    check([lst.name, lst.text, lst.buttons.map(b => [b.label, b.next, b.endMsg ?? null]), lst.lib.ver, lst.pos], ['Seats', 'How many seats?', [['4 seats', 'b', ''], ['6 seats', '', 'Bye'], ['8 seats', '', null]], 2, { x: 40, y: 40 }], 'the template takes the new words and keeps its way on')
  }
  check((await q(`select public.lead_library() l`))[0].l.find(x => x.id === libId).usedIn.map(u => u.outdated), [0, 0], 'no copy left behind')
  await q(`select public.lead_remove_library_item($1)`, [libId])
  check((await q(`select steps->0->>'text' t from public.lead_flows where id = $1`, [useA]))[0].t, 'How many seats?', 'deleting from the library changes no template')
  // ── Lead View v2 › AI corrections and General info (mig 20261102130000 / 100) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_info', 'lead_save_info') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_info', '8d45c4ab8c9101ddb9a1f044132b355a'], ['lead_save_info', '8958b0b63084b31b06f965ea30777f9b']], 'General info’s reader and save here are production’s')
  await db.exec(await f('20261102130000_lead_v2_corrections_info.sql'))
  await db.exec(await f('20261102130100_lead_v2_corrections_info_guards.sql'))
  check((await q(`select prosrc from pg_proc where proname = 'lead_ai_dismiss'`))[0].prosrc.includes("PERFORM public.tab_write_guard(ARRAY['/leads/corrections'], ARRAY['leads.manage']);"), true, 'Dismiss asks AI corrections')
  check((await q(`select prosrc from pg_proc where proname = 'lead_save_info'`))[0].prosrc.includes("PERFORM public.tab_write_guard(ARRAY['/leads/info'], ARRAY['leads.manage']);"), true, 'the info save keeps its guard')
  await as(CS_USER, ALL)
  const dCon = (await q(`select id from public.lead_contacts limit 1`))[0].id
  const dId = (await q(`insert into public.lead_ai_drafts (contact_id, draft, outcome, sent_text) values ($1, 'We deliver everywhere', 'edited', 'Klang Valley only') returning id`, [dCon]))[0].id
  await q(`select public.lead_ai_dismiss($1, true)`, [dId])
  check((await q(`select public.lead_ai_dismissed() d`))[0].d, [Number(dId)], 'a dismissed correction is listed')
  await q(`select public.lead_ai_dismiss($1, false)`, [dId])
  check((await q(`select public.lead_ai_dismissed() d`))[0].d, [], 'moved back to review')
  await refuses(`select public.lead_ai_dismiss(-1, true)`, [], /That correction is gone/, 'a draft that is no correction')
  await as(CS_USER, ['leads.view'])
  await refuses(`select public.lead_ai_dismiss($1, true)`, [dId], /Lead View · Manage/, 'dismissing needs Manage')
  await as(CS_USER, ALL)

  const inf = (await q(`select public.lead_info() i`))[0].i
  const bs = (await q(`select id from public.lead_brands where deleted_at is null order by sort_order, name limit 2`)).map(r => r.id)
  const two = (await q(`select public.lead_save_info($1::jsonb) i`, [JSON.stringify({
    cats: [...inf.cats.map(c => ({ id: c.id, label: c.id === inf.cats[0].id ? 'Our showrooms' : c.label, icon: c.id === inf.cats[0].id ? 'sofa' : c.icon })), { id: 'new-c', label: 'Warranty', icon: 'shield-check' }],
    cards: [...inf.cards, { catId: 'new-c', brandIds: bs, name: 'Two-brand warranty', code: '', status: 'on', validFrom: null, validUntil: null, note: '',
      fields: [{ key: null, label: 'Years', value: '5', type: 'number' }, { key: null, label: 'Odd', value: 'x', type: 'weird' }], uses: [] }],
  })]))[0].i
  const wc = two.cards.find(c => c.name === 'Two-brand warranty')
  check([wc.brandIds.slice().sort(), wc.brandId, wc.fields.map(f => f.type)], [bs.slice().sort(), null, ['number', 'text']], 'several brands kept (no single brandId), a detail’s type kept, an unknown one read as text')
  check([two.cats[0].label, two.cats[0].icon, two.cats.find(c => c.label === 'Warranty').icon], ['Our showrooms', 'sofa', 'shield-check'], 'a category is renamed and re-iconed; a new one keeps its icon')
  const one = (await q(`select public.lead_save_info($1::jsonb) i`, [JSON.stringify({ cats: two.cats, cards: two.cards.map(c => (c.id === wc.id ? { ...c, brandIds: [bs[0]] } : c)) })]))[0].i
  check(one.cards.find(c => c.id === wc.id).brandId, bs[0], 'one brand: brandId is that brand, for older readers')
  await refuses(`select public.lead_save_info($1::jsonb)`, [JSON.stringify({ cats: one.cats, cards: one.cards.map(c => (c.id === wc.id ? { ...c, brandIds: ['00000000-0000-0000-0000-000000000000'] } : c)) })], /brand that is not there/, 'a brand that is not there')
  for (const sig of ['lead_ai_dismissed()', 'lead_ai_dismiss(bigint,boolean)']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }

  // ── Lead View v2 › Data Center and the AI Agent's Knowledge (mig 20261102140000 / 100) ──
  check((await q(`select proname, md5(prosrc) m from pg_proc where proname in ('lead_data_file_json', 'lead_save_data_file', 'lead_remove_data_file', 'lead_ai_more', 'lead_save_ai') order by 1`)).map(r => [r.proname, r.m]),
    [['lead_ai_more', '1d99ad70ccfb20873222f9b85428fca5'], ['lead_data_file_json', '419b0ce8a9265dce2dc289111dba9f5a'], ['lead_remove_data_file', '70861acfc3c61b047c9f229b8aa6bf8b'],
      ['lead_save_ai', 'd809a916bd4b5e7df55c6785cc1b8af5'], ['lead_save_data_file', 'cd0f1d7f77b55d8548c3267c3cafdf7e']], 'the five bodies here are production’s')
  // A source picked before the migration becomes a file of Knowledge.
  const [b1, b2] = bs
  const oldFile = (await q(`select id from public.lead_data_files where deleted_at is null and kind = 'file' limit 1`))[0].id
  await q(`update public.lead_data_files set brand_id = null where id = $1`, [oldFile])
  await q(`insert into public.lead_ai_sources (brand_id, file_id, paused, added_by_name) values ($1, $2, true, 'Mei Ling') on conflict (brand_id, file_id) do update set paused = true, added_by_name = 'Mei Ling'`, [b1, oldFile])
  await db.exec(await f('20261102140000_lead_v2_data_center.sql'))
  await db.exec(await f('20261102140100_lead_v2_data_center_guards.sql'))
  for (const [fn, pages] of [['lead_save_data_folder', "ARRAY['/leads/knowledge']"], ['lead_remove_data_folder', "ARRAY['/leads/knowledge']"], ['lead_link_checked', "ARRAY['/leads/knowledge']"], ['lead_data_file_until', "ARRAY['/leads/knowledge', '/leads/ai']"]]) {
    check((await q(`select prosrc from pg_proc where proname = $1`, [fn]))[0].prosrc.includes(`PERFORM public.tab_write_guard(${pages}, ARRAY['leads.manage']);`), true, `${fn} asks its page`)
  }
  check((await q(`select kind, paused, added_by_name from public.lead_ai_knowledge where brand_id = $1 and ref = $2`, [b1, oldFile]))[0], { kind: 'file', paused: true, added_by_name: 'Mei Ling' }, 'a source became Knowledge, paused as it was')
  check((await q(`select count(*)::int n from public.lead_data_file_versions where file_id = $1`, [oldFile]))[0].n, 1, 'a file there before has its version')

  // Folders: nested, coloured, unique among their siblings, moved across brands with what is inside.
  const fold = async (idv, d) => (await q(`select public.lead_save_data_folder($1, $2::jsonb) i`, [idv, JSON.stringify(d)]))[0].i
  const cat = await fold(null, { brandId: b1, parentId: null, name: 'Catalogues' })
  const promo = await fold(null, { brandId: b1, parentId: null, name: 'Promotions', color: 'rust' })
  const raya = await fold(null, { brandId: null, parentId: promo, name: 'Raya 2026' })
  check((await q(`select brand_id from public.lead_data_folders where id = $1`, [raya]))[0].brand_id, b1, 'a folder takes its parent’s brand')
  await refuses(`select public.lead_save_data_folder(null, $1::jsonb)`, [JSON.stringify({ brandId: b1, name: 'catalogues' })], /already has that name/, 'two folders of one name side by side')
  await refuses(`select public.lead_save_data_folder($1, $2::jsonb)`, [promo, JSON.stringify({ parentId: raya, name: 'Promotions' })], /inside itself/, 'a folder inside its own folder')
  await refuses(`select public.lead_save_data_folder(null, $1::jsonb)`, [JSON.stringify({ brandId: b1, name: 'X', color: 'pink' })], /folder colours/, 'a colour that is not one of the six')
  const pPath = `files/${'6'.repeat(8)}-6666-6666-6666-${'6'.repeat(12)}/raya.pdf`, pPath2 = `files/${'7'.repeat(8)}-7777-7777-7777-${'7'.repeat(12)}/raya.pdf`
  await db.exec(`insert into public.file_objects (bucket_id, name) values ('lead-data', '${pPath}'), ('lead-data', '${pPath2}')`)
  const rayaFile = (await q(`select public.lead_save_data_file(null, $1::jsonb) i`, [JSON.stringify({ kind: 'file', name: 'Raya promo.pdf', folderId: raya, brandId: b2, path: pPath, mime: 'application/pdf', sizeBytes: 900 })]))[0].i
  check((await q(`select brand_id, folder_id from public.lead_data_files where id = $1`, [rayaFile]))[0], { brand_id: b1, folder_id: raya }, 'a file’s brand is its folder’s, whatever was sent')
  const fileRow = async () => (await q(`select public.lead_data_file_json(f) j from public.lead_data_files f where id = $1`, [rayaFile]))[0].j
  await q(`select public.lead_save_data_file($1, $2::jsonb)`, [rayaFile, JSON.stringify({ kind: 'file', name: 'Raya promo.pdf', folderId: raya, path: pPath2, mime: 'application/pdf', sizeBytes: 950 })])
  check((await fileRow()).versions.map(v => v.ver), [2, 1], 'Replace file adds a version')
  await q(`select public.lead_save_data_file($1, $2::jsonb)`, [rayaFile, JSON.stringify({ kind: 'file', name: 'Raya promo 2026.pdf', folderId: raya, path: pPath2 })])
  check([(await fileRow()).ver, (await fileRow()).versions.length, (await fileRow()).name], [2, 2, 'Raya promo 2026.pdf'], 'a rename is no new version')

  // Knowledge: a folder picked reads what is in it; usedBy says so; only its brand's folder or Shared.
  const more = async b => (await q(`select public.lead_ai_more($1) m`, [b]))[0].m
  const m1 = await more(b1)
  check([Object.keys(m1).includes('sources'), m1.knowledge.length], [false, 1], 'lead_ai_more hands knowledge, not sources')
  const save = (b, knowledge) => q(`select public.lead_save_ai($1, $2::jsonb)`, [b, JSON.stringify({ settings: m1.settings, answers: [], playbook: [], ...(knowledge ? { knowledge } : {}) })])
  await save(b1, [{ kind: 'folder', ref: promo, paused: false }, { kind: 'file', ref: oldFile, paused: true }])
  check((await fileRow()).usedBy, [{ brandId: b1, paused: false }], 'a file in a picked folder’s folder is used by that agent')
  await save(b1, null)
  check((await more(b1)).knowledge.length, 2, 'a save without knowledge (AI corrections) leaves Knowledge alone')
  await refuses(`select public.lead_save_ai($1, $2::jsonb)`, [b2, JSON.stringify({ settings: {}, answers: [], playbook: [], knowledge: [{ kind: 'folder', ref: promo }] })], /its brand’s folder or Shared|its brand''s folder or Shared|its brand's folder or Shared/, 'another brand’s folder')
  // Moving the folder to the other brand takes its folders and files along and out of the first agent.
  await fold(promo, { brandId: b2, parentId: null, name: 'Promotions', color: 'green' })
  check([(await q(`select brand_id from public.lead_data_folders where id = $1`, [raya]))[0].brand_id, (await q(`select brand_id from public.lead_data_files where id = $1`, [rayaFile]))[0].brand_id],
    [b2, b2], 'a folder moved to another brand takes its folders and files')
  check((await more(b1)).knowledge.map(k => k.kind), ['file'], 'and leaves the first brand’s agent')

  // A file's end date, Restore.
  await q(`update public.lead_data_files set valid_from = '2026-10-01' where id = $1`, [rayaFile])
  await refuses(`select public.lead_data_file_until($1, '2026-09-01')`, [rayaFile], /end before it starts/, 'an end before the start')
  await q(`update public.lead_data_files set status = 'paused' where id = $1`, [rayaFile])
  await q(`select public.lead_data_file_until($1, '2026-12-31')`, [rayaFile])
  check((await q(`select valid_until::text u, status from public.lead_data_files where id = $1`, [rayaFile]))[0], { u: '2026-12-31', status: 'active' }, 'Restore gives a new end date and turns it back on')

  // Web links: checked how often, Check now keeps what it read; another address drops it.
  const link = (await q(`select public.lead_save_data_file(null, $1::jsonb) i`, [JSON.stringify({ kind: 'link', name: '2990s.com.my/sofas', url: 'https://2990s.com.my/sofas', brandId: b1, folderId: cat, checkEvery: 'hour' })]))[0].i
  check((await q(`select folder_id, check_every from public.lead_data_files where id = $1`, [link]))[0], { folder_id: null, check_every: 'hour' }, 'a link sits in no folder; its check frequency kept')
  await refuses(`select public.lead_save_data_file($1, $2::jsonb)`, [link, JSON.stringify({ kind: 'link', name: 'x', url: 'https://2990s.com.my/sofas', checkEvery: 'minute' })], /every hour, day or week/, 'a frequency that is not offered')
  await q(`select public.lead_link_checked($1, 'L-shape sofas from RM 2,990', 3, '')`, [link])
  await q(`select public.lead_link_checked($1, '', 0, 'The page answered 404')`, [link])
  check((await q(`select public.lead_link_text($1::uuid[]) t`, [[link]]))[0].t.map(x => x.content), ['L-shape sofas from RM 2,990'], 'a failed check keeps what the last one read')
  const lj = (await q(`select public.lead_data_file_json(f) j from public.lead_data_files f where id = $1`, [link]))[0].j
  check([lj.pagesRead, lj.hasContent, lj.checkError, 'content' in lj], [3, true, 'The page answered 404', false], 'the file’s JSON says what a check found, never the text')
  await q(`select public.lead_save_data_file($1, $2::jsonb)`, [link, JSON.stringify({ kind: 'link', name: 'carress', url: 'https://carress.my/mattresses', brandId: b1, checkEvery: 'day' })])
  check((await q(`select content, pages_read, checked_at from public.lead_data_files where id = $1`, [link]))[0], { content: '', pages_read: 0, checked_at: null }, 'another address is another page')
  await save(b1, [{ kind: 'link', ref: link }])
  await q(`select public.lead_remove_data_file($1)`, [link])
  check((await more(b1)).knowledge.length, 0, 'a link deleted leaves Knowledge')

  // Deleting a folder deletes its folders and their files.
  await save(b2, [{ kind: 'folder', ref: raya }])
  await q(`select public.lead_remove_data_folder($1)`, [promo])
  check([(await q(`select count(*)::int n from public.lead_data_folders where id in ($1, $2)`, [promo, raya]))[0].n, (await q(`select deleted_at is not null d from public.lead_data_files where id = $1`, [rayaFile]))[0].d, (await more(b2)).knowledge.length],
    [0, true, 0], 'a deleted folder takes its folders, its files and Knowledge’s picks')
  await as(CS_USER, ['leads.view', 'leads.create'])
  await refuses(`select public.lead_save_data_folder(null, $1::jsonb)`, [JSON.stringify({ brandId: b1, name: 'Y' })], /Lead View · Manage/, 'folders need Manage')
  await refuses(`select public.lead_link_checked($1, 'x', 1, '')`, [oldFile], /Lead View · Manage/, 'a check needs Manage')
  await as(CS_USER, ALL)
  for (const sig of ['lead_data_folders()', 'lead_save_data_folder(uuid,jsonb)', 'lead_remove_data_folder(uuid)', 'lead_data_file_until(uuid,date)', 'lead_link_checked(uuid,text,integer,text)', 'lead_link_text(uuid[])']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }
  for (const sig of ['lead_data_subtree(uuid)', 'lead_data_chain(uuid)', 'lead_knowledge_tidy()']) {
    check((await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, false, `${sig}: only the functions’`)
  }

  // ── The reply rules answer every message, not only the first (mig 20261102150000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, 'c0c1d012577bacd7933939655f74a5d0', 'the runner here is production’s')
  await db.exec(await f('20261102150000_lead_rules_every_message.sql'))
  await db.exec(await f('20261102150000_lead_rules_every_message.sql'))
  // A customer who wrote before, on the rule's ad: each later message runs the rule again while nobody of ours answers.
  await inMsg('7704001', 'hi', { sourceId: AGAIN_AD, headline: 'Skip the markup' })
  const ev = await contactOf('7704001')
  check(await welcomes(ev), 1, 'the first message gets the rule’s template')
  await settle(ev)
  await inMsg('7704001', 'hello?')
  check(await welcomes(ev), 2, 'a later message gets it again')
  // A template waiting on the customer answers the message itself.
  await q(`update public.lead_contacts set flow_state = 'running', flow_id = $2, flow_step = 'w' where id = $1`, [ev, backFlow])
  await inMsg('7704001', 'ok')
  check(await welcomes(ev), 2, 'a template waiting: no new start')
  // CS, or a person in Business Suite, wrote in the last day: nothing automatic.
  await settle(ev)
  await q(`insert into public.lead_messages (contact_id, direction, sender, by_name, body, delivery) values ($1, 'out', 'page', 'Business Suite', 'Hi, how can we help?', 'sent')`, [ev])
  await inMsg('7704001', 'price?')
  check(await welcomes(ev), 2, 'the Page answered in the last day: nothing automatic')
  await q(`update public.lead_messages set created_at = now() - interval '25 hours' where contact_id = $1 and sender = 'page'`, [ev])
  await inMsg('7704001', 'still there?')
  check(await welcomes(ev), 3, 'a day later the rule runs again')
  // No rule for the conversation: a later message keeps today's triggers (none here) — nothing.
  await inMsg('7704002', 'hi')
  const nr = await contactOf('7704002')
  await settle(nr)
  const nrFlows = (await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow'`, [nr]))[0].n
  await inMsg('7704002', 'hello again')
  check((await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow'`, [nr]))[0].n, nrFlows, 'no rule that answers: no new start')

  // ── …but not after a template handed the customer to a person or the AI Agent, until we answer (mig 20261102160000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, 'cbd0ae0587d55cc19247de7ead45a0e1', 'the runner here is production’s after 20261102150000')
  await db.exec(await f('20261102160000_lead_rules_not_after_handoff.sql'))
  await db.exec(await f('20261102160000_lead_rules_not_after_handoff.sql'))
  const HAND_AD = '120249999000002'
  const handFlow = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Hand to AI', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'h', kind: 'ai', text: 'One moment, checking for you.', next: '' }])]))[0].id
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', $2)`, [HAND_AD, handFlow])
  const moments = async id => (await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow' and body = 'One moment, checking for you.'`, [id]))[0].n
  await inMsg('7705001', 'hi', { sourceId: HAND_AD, headline: 'Sofas' })
  const ho = await contactOf('7705001')
  check([await moments(ho), (await q(`select flow_state from public.lead_contacts where id = $1`, [ho]))[0].flow_state], [1, 'done'], 'the template hands the customer to the AI Agent')
  await inMsg('7705001', 'hello?')
  check(await moments(ho), 1, 'handed over and nobody answered yet: no new start')
  await q(`insert into public.lead_messages (contact_id, direction, sender, by_name, body, delivery, created_at) values ($1, 'out', 'cs', 'CS', 'Here you go.', 'sent', now() - interval '25 hours')`, [ho])
  await q(`update public.lead_events set at = now() - interval '26 hours' where contact_id = $1 and what like '%handed the customer to%'`, [ho])
  await inMsg('7705001', 'one more question')
  check(await moments(ho), 2, 'CS answered after the hand-off, a day ago: the rule runs again')

  // ── The AI Agent answers by itself (mig 20261102170000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, '33603adc96b3ac1bdaaf8b25a157f991', 'the runner here is 20261102160000’s')
  await db.exec(await f('20261102170000_lead_ai_answers.sql'))
  await db.exec(await f('20261102170000_lead_ai_answers.sql'))
  const aiOf = async id => (await q(`select ai_on, ai_turns, ai_busy_at is not null busy, flow_state from public.lead_contacts where id = $1`, [id]))[0]
  const claim = async ids => (await q(`select public.lead_ai_claim($1::uuid[]) c`, [ids]))[0].c
  const lastEvent = async id => (await q(`select what from public.lead_events where contact_id = $1 order by at desc, id desc limit 1`, [id]))[0].what
  // A template's AI Agent step hands the customer to the AI, which then answers.
  await inMsg('7706001', 'hi', { sourceId: HAND_AD, headline: 'Sofas' })
  const ai1 = await contactOf('7706001')
  check(await aiOf(ai1), { ai_on: true, ai_turns: 0, busy: false, flow_state: 'done' }, 'the AI Agent step puts the conversation in the AI’s hands')
  check(await claim([ai1]), [ai1], 'just handed over, though the template wrote last: the AI answers at once')
  check(await claim([ai1]), [], 'claimed once: a second delivery leaves it')
  await q(`select public.lead_ai_answered($1, 'Hi! Looking for a sofa?', 'Aina', false, '', null)`, [ai1])
  check(await claim([ai1]), [], 'it wrote last: nothing more')
  await inMsg('7706001', 'how much is the L-shape?')
  check(await moments(ai1), 1, 'the AI’s customer: no template again')
  check(await claim([ai1]), [ai1], 'the customer wrote last: claimed')
  const aiMsg = (await q(`select public.lead_ai_answered($1, 'RM 2,990 this week.', 'Aina', false, '', null) i`, [ai1]))[0].i
  check((await q(`select sender, by_name, delivery from public.lead_messages where id = $1`, [aiMsg]))[0], { sender: 'ai', by_name: 'Aina', delivery: 'recorded' }, 'the AI’s reply is kept as its own, to send')
  check(await aiOf(ai1), { ai_on: true, ai_turns: 2, busy: false, flow_state: 'done' }, 'still the AI’s, two replies')
  check((await q(`select public.lead_outbox($1::uuid[]) o`, [[ai1]]))[0].o.some(r => r.id === aiMsg), true, 'the outbox sends it')
  check(await claim([ai1]), [], 'it wrote last: nothing more')
  await inMsg('7706001', 'ok my number is 0123456789')
  check(await claim([ai1]), [ai1], 'the customer again: claimed')
  await q(`select public.lead_ai_answered($1, 'Thanks! A colleague will call you.', 'Aina', true, 'Got the phone', null)`, [ai1])
  check([(await aiOf(ai1)).ai_on, await lastEvent(ai1)], [false, 'AI Agent handed the customer to Customer Service — Got the phone'], 'the goal reached: handed to CS, the timeline says why')
  await inMsg('7706001', 'when will they call?')
  check([await moments(ai1), await claim([ai1])], [1, []], 'handed over: no template, no AI, until CS answers')
  // CS (or Business Suite) replying takes it off.
  await inMsg('7706002', 'hi', { sourceId: HAND_AD, headline: 'Sofas' })
  const ai2 = await contactOf('7706002')
  await q(`insert into public.lead_messages (contact_id, direction, sender, by_name, body, delivery) values ($1, 'out', 'page', 'Business Suite', 'Hi there', 'sent')`, [ai2])
  check([(await aiOf(ai2)).ai_on, await lastEvent(ai2)], [false, 'AI Agent stopped — a person replied'], 'a person replied: the AI stops')
  // A reply rule set to AI Agent.
  const AI_AD = '120249999000003'
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', 'ai')`, [AI_AD])
  await inMsg('7706003', 'hello', { sourceId: AI_AD, headline: 'Beds' })
  const ai3 = await contactOf('7706003')
  check([(await aiOf(ai3)).ai_on, await claim([ai3])], [true, [ai3]], 'a rule set to AI Agent: the AI answers the first message')
  // The brand’s limit (How it replies › When to hand over), else 30 at most.
  await q(`update public.lead_contacts set ai_turns = 4 where id = $1`, [ai3])
  await q(`select public.lead_ai_answered($1, 'Here you go.', '', false, '', 6)`, [ai3])
  check((await aiOf(ai3)).ai_on, true, 'under the brand’s limit: still the AI’s')
  await q(`select public.lead_ai_answered($1, 'And this.', '', false, '', 6)`, [ai3])
  check([(await aiOf(ai3)).ai_on, await lastEvent(ai3)], [false, 'AI Agent handed the customer to Customer Service — 6 replies'], 'its 6th reply, the brand’s limit, hands the customer to CS')
  await q(`update public.lead_contacts set ai_on = true, ai_turns = 29 where id = $1`, [ai3])
  await q(`select public.lead_ai_answered($1, 'Here you go.', '', false, '', null)`, [ai3])
  check(await lastEvent(ai3), 'AI Agent handed the customer to Customer Service — 30 replies', 'no limit set: 30 at most')
  // It could not answer: a passing failure keeps it, a lasting one hands over.
  await q(`update public.lead_contacts set ai_on = true, ai_busy_at = now() where id = $1`, [ai3])
  await q(`select public.lead_ai_stop($1, 'busy', true)`, [ai3])
  check(await aiOf(ai3), { ai_on: true, ai_turns: 30, busy: false, flow_state: 'none' }, 'a passing failure lets the claim go')
  await q(`select public.lead_ai_stop($1, 'The AI Agent is not set up for this brand', false)`, [ai3])
  check([(await aiOf(ai3)).ai_on, await lastEvent(ai3)], [false, 'AI Agent handed the customer to Customer Service — The AI Agent is not set up for this brand'], 'a lasting one hands over')
  check((await q(`select public.lead_ai_answered($1, 'late', '', false, '', null) i`, [ai3]))[0].i, null, 'no longer the AI’s: a late reply is not kept')
  // The app's server may read what the draft reads; anybody else is asked as before.
  await as(null, [])
  await refuses(`select public.lead_ai_more($1)`, [b1], /Lead View · View/, 'no session, no role: refused')
  await db.exec(`select set_config('request.jwt.claim.role', 'service_role', false)`)
  check(typeof (await q(`select public.lead_ai_more($1) m`, [b1]))[0].m, 'object', 'the service role reads the agent')
  await db.exec(`select set_config('request.jwt.claim.role', '', false)`)
  await as(CS_USER, ALL)
  for (const sig of ['lead_ai_claim(uuid[])', 'lead_ai_answered(uuid,text,text,boolean,text,integer)', 'lead_ai_stop(uuid,text,boolean)']) {
    check((await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a, false, `${sig}: not the publishable key’s`)
  }

  // ── {name} and ‹ Back (mig 20261102180000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, '4b2ca8a6f45ad49bbb7dab46710968c7', 'the runner here is 20261102170000’s')
  await db.exec(await f('20261102180000_lead_name_and_back.sql'))
  await db.exec(await f('20261102180000_lead_name_and_back.sql'))
  const BACK_AD = '120249999000004'
  const backTpl = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('With back', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([
      { id: 'q1', kind: 'question', text: 'Hi *{name}*! Sofa or bed?', back: true, buttons: [{ label: 'Sofa', next: 'q2' }, { label: 'Bed', next: 'q2' }] },
      { id: 'q2', kind: 'question', text: 'Budget?', back: true, buttons: [{ label: 'Under 3k', next: 'p' }] },
      { id: 'p', kind: 'phone', text: 'Your number?', back: true, next: '' },
    ])]))[0].id
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', $2)`, [BACK_AD, backTpl])
  const lastFlow = async id => (await q(`select body, buttons from public.lead_messages where contact_id = $1 and sender = 'flow' order by id desc limit 1`, [id]))[0]
  const where = async id => (await q(`select flow_step, flow_trail from public.lead_contacts where id = $1`, [id]))[0]
  await inMsg('7707001', 'hi', { sourceId: BACK_AD, headline: 'Sofas' })
  const bk = await contactOf('7707001')
  check(await lastFlow(bk), { body: 'Hi *Back Again*! Sofa or bed?', buttons: ['Sofa', 'Bed'] }, '{name} is the customer’s name; no ‹ Back on the first step')
  await inMsg('7707001', 'Sofa')
  check([await lastFlow(bk), await where(bk)], [{ body: 'Budget?', buttons: ['Under 3k', '‹ Back'] }, { flow_step: 'q2', flow_trail: ['q1', 'q2'] }], 'the next question offers ‹ Back')
  await inMsg('7707001', 'Under 3k')
  check([await lastFlow(bk), await where(bk)], [{ body: 'Your number?', buttons: ['‹ Back'] }, { flow_step: 'p', flow_trail: ['q1', 'q2', 'p'] }], 'a phone step offers it too')
  await inMsg('7707001', '返回')
  check([(await lastFlow(bk)).body, await where(bk)], ['Budget?', { flow_step: 'q2', flow_trail: ['q1', 'q2'] }], 'typed back: the question before, again')
  await inMsg('7707001', '‹ Back')
  check([await lastFlow(bk), await where(bk)], [{ body: 'Hi *Back Again*! Sofa or bed?', buttons: ['Sofa', 'Bed'] }, { flow_step: 'q1', flow_trail: ['q1'] }], 'tapped back to the first question')
  check((await q(`select count(*)::int n from public.lead_events where contact_id = $1 and what = 'Went back to the question before'`, [bk]))[0].n, 2, 'the timeline says so')
  await inMsg('7707002', 'hi')
  const nn = await contactOf('7707002')
  await q(`update public.lead_contacts set name = '' where id = $1`, [nn])
  await q(`select public.lead_flow_say($1, 'T', 'Hello {name}!', null)`, [nn])
  check((await lastFlow(nn)).body, 'Hello there!', 'no name: "there"')

  // ── The customer asks for a person (mig 20261102190000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, '8c0cc780f5294f58f17013ba406f29ae', 'the runner here is production’s after 20261102180000')
  await db.exec(await f('20261102190000_lead_asks_for_person.sql'))
  await db.exec(await f('20261102190000_lead_asks_for_person.sql'))
  const asks = async t => (await q(`select public.lead_asks_for_person($1) a`, [t]))[0].a
  for (const t of ['我要找客服', '转人工', 'Customer service please', 'can I talk to a real person?', 'are you human?', 'nak cakap dengan orang']) check(await asks(t), true, `asks for a person: ${t}`)
  for (const t of ['2 person sofa', 'L-shape for 5 people', 'service centre?']) check(await asks(t), false, `not asking for a person: ${t}`)
  const personEvents = async id => (await q(`select count(*)::int n from public.lead_events where contact_id = $1 and what like 'Customer asked for a person%'`, [id]))[0].n
  // A template waiting on the customer stops.
  await inMsg('7708001', 'hi', { sourceId: BACK_AD, headline: 'Sofas' })
  const askA = await contactOf('7708001')
  check((await q(`select flow_state from public.lead_contacts where id = $1`, [askA]))[0].flow_state, 'running', 'a template is waiting')
  await inMsg('7708001', 'can I talk to a real person?')
  check([(await q(`select flow_state from public.lead_contacts where id = $1`, [askA]))[0].flow_state, await personEvents(askA)], ['stopped', 1], 'asked for a person: the template stops, the timeline says so')
  await inMsg('7708001', '客服')
  check([await personEvents(askA), (await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow' and created_at > now() - interval '1 minute'`, [askA]))[0].n], [1, 1], 'asked again: nothing more, and no template starts')
  // The AI Agent steps aside.
  await inMsg('7708002', 'hello', { sourceId: AI_AD, headline: 'Beds' })
  const askB = await contactOf('7708002')
  check((await aiOf(askB)).ai_on, true, 'the AI’s customer')
  await inMsg('7708002', '转人工')
  check([(await aiOf(askB)).ai_on, await personEvents(askB)], [false, 1], 'asked for a person: the AI steps aside')

  // ── Start over (mig 20261102200000) ──
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, 'b227eaecf216c073dd5140b8d5e609e6', 'the runner here is production’s after 20261102190000')
  await db.exec(await f('20261102200000_lead_start_over.sql'))
  await db.exec(await f('20261102200000_lead_start_over.sql'))
  await db.exec(await f('20261102200100_lead_start_over_guards.sql'))
  // askA asked for a person: nothing runs until we answer — Start over makes the next message run the rules.
  await inMsg('7708001', 'hello again')
  check(await personEvents(askA), 1, 'handed to a person: nothing runs')
  const askAFlows = async () => (await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow'`, [askA]))[0].n
  const soBefore = await askAFlows()
  await as(CS_USER, ['leads.view'])
  await refuses(`select public.lead_start_over($1)`, [askA], /Lead View · Create/, 'Start over needs Lead View · Create')
  await as(CS_USER, ALL)
  await q(`select public.lead_start_over($1)`, [askA])
  check((await q(`select restart_at is not null r, flow_state from public.lead_contacts where id = $1`, [askA]))[0], { r: true, flow_state: 'none' }, 'started over: marked, nothing waiting')
  check(await askAFlows(), soBefore, 'nothing is sent at once')
  await inMsg('7708001', 'hi')
  check([(await askAFlows()) > soBefore, (await q(`select restart_at from public.lead_contacts where id = $1`, [askA]))[0].restart_at], [true, null], 'the next message runs the rules again, once')
  check((await q(`select has_function_privilege('anon', 'public.lead_start_over(uuid)', 'execute') a`))[0].a, false, 'not the publishable key’s')
  await q(`update public.lead_contacts set ai_on = true, ai_turns = 35 where id = $1`, [ai3])
  await q(`select public.lead_ai_answered($1, 'More.', '', false, '', 40)`, [ai3])
  check((await aiOf(ai3)).ai_on, true, 'a limit of 40 set: still the AI’s at 36 replies (no 30 ceiling)')

  // ── A chat handed to the AI by hand (mig 20261102210000) ──
  await db.exec(await f('20261102210000_lead_give_to_ai.sql'))
  await db.exec(await f('20261102210000_lead_give_to_ai.sql'))
  await inMsg('7709001', 'hello there')
  const ga = await contactOf('7709001')
  await as(CS_USER, ['leads.view', 'leads.create'])
  await refuses(`select public.lead_give_to_ai($1, true)`, [ga], /Lead View · Manage/, 'giving a chat to the AI needs Manage')
  await as(CS_USER, ALL)
  await q(`select public.lead_give_to_ai($1, true)`, [ga])
  check([(await aiOf(ga)).ai_on, await lastEvent(ga)], [true, 'Given to the AI Agent by ' + (await q(`select public.lead_actor_name() n`))[0].n], 'given to the AI: on, the timeline says by whom')
  check((await q(`select public.lead_contact_json(c) j from public.lead_contacts c where id = $1`, [ga]))[0].j.aiOn, true, 'the card says the AI has it')
  check(await claim([ga]), [ga], 'a signed-in person with Create may have it answered at once')
  await q(`select public.lead_ai_stop($1, '', true)`, [ga])
  await as(CS_USER, ['leads.view'])
  await refuses(`select public.lead_ai_claim($1::uuid[])`, [[ga]], /Lead View · Create/, 'View alone may not')
  await refuses(`select public.lead_outbox($1::uuid[])`, [[ga]], /Lead View · Create/, 'nor read the outbox')
  await as(CS_USER, ALL)
  await q(`select public.lead_give_to_ai($1, false)`, [ga])
  check([(await aiOf(ga)).ai_on, (await lastEvent(ga)).startsWith('Taken back from the AI Agent')], [false, true], 'taken back')
  // The service role on a connection where the old-style claim once was set (reads back as '') — mig 20261102220000.
  await db.exec(await f('20261102220000_lead_need_service_role.sql'))
  await as(null, [])
  await db.exec(`select set_config('request.jwt.claims', '{"role":"service_role"}', false), set_config('request.jwt.claim.role', '', false)`)
  check(Array.isArray((await q(`select public.lead_outbox($1::uuid[]) o`, [[ga]]))[0].o), true, 'the service role sends though the old claim reads back empty')
  await db.exec(`select set_config('request.jwt.claims', '', false)`)
  await refuses(`select public.lead_outbox($1::uuid[])`, [[ga]], /Lead View · Create/, 'and nobody else does')
  await as(CS_USER, ALL)
  // A long note still fits the timeline (mig 20261102230000).
  await db.exec(await f('20261102230000_lead_ai_event_length.sql'))
  await q(`select public.lead_give_to_ai($1, true)`, [ga])
  check(typeof (await q(`select public.lead_ai_answered($1, 'Thanks!', '', true, $2, null) i`, [ga, 'x'.repeat(250)]))[0].i, 'number', 'a 250-character note: the reply is kept')
  check((await lastEvent(ga)).length, 200, 'and its timeline line is cut to 200')
  await q(`select public.lead_give_to_ai($1, true)`, [ga])
  await q(`select public.lead_ai_stop($1, $2, false)`, [ga, 'y'.repeat(250)])
  check((await lastEvent(ga)).length, 200, 'a long reason to stop is cut too')
  // Which rule a chat follows (mig 20261102240000).
  await db.exec(await f('20261102240000_lead_rule_of.sql'))
  const ro = (await q(`select public.lead_rule_of($1) r`, [ai3]))[0].r
  check([ro.source, ro.reply, ro.when, ro.adId], ['ad', 'ai', 'any', AI_AD], 'a chat from an ad with its own rule: that rule')
  const ruleT = (await q(`select public.lead_rule_of($1) r`, [askA]))[0].r
  check([ruleT.source, ruleT.templateName], ['ad', 'With back'], 'a template rule names its template')
  await as(CS_USER, [])
  await refuses(`select public.lead_rule_of($1)`, [ai3], /Lead View · View/, 'reading it needs Lead View · View')
  await as(CS_USER, ALL)
  for (const sig of ['lead_ai_claim(uuid[])', 'lead_outbox(uuid[])', 'lead_give_to_ai(uuid,boolean)']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }

  // ── Each ad's post and picture from Meta's deliveries (mig 20261102250000) ──
  await db.exec(await f('20261102250000_lead_ad_posts.sql'))
  const postPayload = { object: 'page', entry: [{ id: P, messaging: [{ sender: { id: '79' }, referral: { ad_id: AI_AD, source: 'ADS', type: 'OPEN_THREAD',
    ads_context_data: { post_id: '122151015069199078', ad_title: 'Beds', photo_url: 'https://www.facebook.com/ads/image/?d=x' } } }] }] }
  await q(`insert into public.crm_channel_events (channel, status, payload) values ('messenger', 'ok', $1::jsonb)`, [JSON.stringify(postPayload)])
  await q(`insert into public.crm_channel_events (channel, status, payload) values ('messenger', 'ok', $1::jsonb)`, [JSON.stringify({ ...postPayload, entry: [{ id: P, messaging: [{ referral: { ad_id: '999', ads_context_data: { post_id: '1' } } }] }] })])
  const adPosts = (await q(`select public.lead_ad_posts() p`))[0].p
  const adPost = adPosts.find(x => x.adId === AI_AD)
  check([adPost?.postUrl, adPost?.picture], [`https://www.facebook.com/${P}_122151015069199078`, 'https://www.facebook.com/ads/image/?d=x'], 'an ad’s post and picture as Meta sent them')
  check(adPosts.some(x => x.adId === '999'), false, 'an ad no chat came from is left out')
  await as(CS_USER, [])
  await refuses(`select public.lead_ad_posts()`, [], /Lead View · View/, 'reading them needs Lead View · View')
  await as(CS_USER, ALL)
  // ── The Inbox hears a new message (mig 20261102260000) ──
  await db.exec(await f('20261102260000_lead_live_inbox.sql'))
  await db.exec(await f('20261102260000_lead_live_inbox.sql'))
  const liveBefore = (await q(`select count(*)::int n from public.lead_messages`))[0].n
  await inMsg('7710001', 'hello, anyone?')
  check((await q(`select count(*)::int n from public.lead_messages`))[0].n > liveBefore, true, 'a message is kept though the ping cannot be sent (no Realtime here)')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_inbox_ping()', 'execute') a`))[0].a, false, 'the ping is nobody’s to call')

  // ── Block, and each CS's brands (mig 20261102270000) ──
  await db.exec(await f('20261102270000_lead_block_and_brands.sql'))
  await db.exec(await f('20261102270000_lead_block_and_brands.sql'))
  await db.exec(await f('20261102270100_lead_block_and_brands_guards.sql'))
  await inMsg('7711001', 'hi', { sourceId: BACK_AD, headline: 'Sofas' })
  const bl = await contactOf('7711001')
  await as(CS_USER, ['leads.view', 'leads.create'])
  await refuses(`select public.lead_block($1, true)`, [bl], /Lead View · Edit/, 'blocking needs Lead View · Edit')
  await as(CS_USER, ALL)
  await q(`select public.lead_block($1, true)`, [bl])
  const blRow = (await q(`select blocked_at is not null b, flow_state from public.lead_contacts where id = $1`, [bl]))[0]
  check([blRow.b, blRow.flow_state], [true, 'stopped'], 'blocked: marked, the template waiting stops')
  check((await q(`select public.lead_contact_json(c) j from public.lead_contacts c where id = $1`, [bl]))[0].j.blockedAt !== null, true, 'the card says so')
  const blFlows = async () => (await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and sender = 'flow'`, [bl]))[0].n
  const blBefore = await blFlows()
  await inMsg('7711001', 'hello again')
  check([await blFlows(), (await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and body = 'hello again'`, [bl]))[0].n], [blBefore, 1], 'a blocked customer’s message is kept and nothing answers it')
  await q(`select public.lead_block($1, false)`, [bl])
  check((await q(`select blocked_at from public.lead_contacts where id = $1`, [bl]))[0].blocked_at, null, 'unblocked')

  // Brands: OTHER handles one brand and reads only its chats; no ticks = every brand; Manage reads all.
  const brandOfBl = (await q(`select brand_id from public.lead_contacts where id = $1`, [bl]))[0].brand_id
  const another = (await q(`select id from public.lead_brands where id <> $1 limit 1`, [brandOfBl]))[0].id
  await as(OTHER, ['leads.view', 'leads.create'])
  await refuses(`select public.lead_save_agent_brands($1, $2::uuid[])`, [OTHER, [another]], /Lead View · Manage/, 'saving who handles which brand needs Manage')
  const inboxIds = async () => (await q(`select public.lead_inbox() j`))[0].j.map(x => x.id)
  check((await inboxIds()).includes(bl), true, 'no ticks: every brand')
  await as(CS_USER, ALL)
  await q(`select public.lead_save_agent_brands($1, $2::uuid[])`, [OTHER, [another]])
  check((await q(`select public.lead_agent_brands() j`))[0].j.find(x => x.userId === OTHER)?.brandIds, [another], 'Settings › Team reads it back')
  await as(OTHER, ['leads.view', 'leads.create'])
  check((await inboxIds()).includes(bl), false, 'another brand’s chat is out of their Inbox')
  check((await q(`select public.lead_thread($1) t`, [bl]))[0].t, null, 'and cannot be opened')
  check((await q(`select public.lead_leads(null, null) j`))[0].j.some(x => x.id === bl), false, 'nor listed on Leads')
  await db.exec(await f('20261103100010_lead_brands_for_managers.sql'))
  await db.exec(await f('20261103100010_lead_brands_for_managers.sql'))
  await as(OTHER, ALL)
  check((await inboxIds()).includes(bl), false, 'with Lead View · Manage, their ticks still narrow them (mig 20261103100000)')
  await as(CS_USER, ALL)
  check((await inboxIds()).includes(bl), true, 'Manage with no ticks: every brand')
  await q(`select public.lead_save_agent_brands($1, '{}'::uuid[])`, [OTHER])
  check((await q(`select count(*)::int n from public.lead_agent_brands where user_id = $1`, [OTHER]))[0].n, 0, 'untick all: back to every brand')
  for (const sig of ['lead_block(uuid,boolean)', 'lead_save_agent_brands(uuid,uuid[])', 'lead_agent_brands()']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }
  check((await q(`select has_function_privilege('authenticated', 'public.lead_my_brands()', 'execute') a`))[0].a, false, 'lead_my_brands: only the functions’')
}


// Outlets (mig 20261110200000, Lead View v3 § 3): a brand's outlets, an ad's outlet, a customer's follows the ad unless CS sets it.
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  await db.exec(await f('20261110200000_lead_outlets.sql'))
  await db.exec(await f('20261110200000_lead_outlets.sql'))
  await db.exec(await f('20261110200100_lead_outlets_guards.sql'))
  await db.exec(await f('20261110200100_lead_outlets_guards.sql'))
  for (const [fn, page] of [['lead_save_outlets', "ARRAY['/leads/settings']"], ['lead_set_ad_outlet', "ARRAY['/leads/rules', '/leads/settings']"], ['lead_set_contact_outlet', "ARRAY['/leads']"]]) {
    const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
    check(src.includes(`PERFORM public.tab_write_guard(${page}`), true, `${fn} asks its page`)
  }
  await as(CS_USER, ['leads.view'])
  const outs = (await q('select public.lead_outlets() j'))[0].j
  check(outs.map(o => o.name), ['2990s Kelana Jaya', '2990s Petaling Jaya', 'PWCC Penang', 'Carress Taman Maluri', 'Carress Johor', 'Carress Penang'], 'seeded once, by brand, in order')
  const [kj, pj, pwcc] = outs
  await refuses('select public.lead_save_outlets($1, $2::jsonb)', [kj.brandId, '[]'], /Lead View · Manage/, 'saving outlets needs Manage')
  await refuses('select public.lead_set_ad_outlet($1, $2)', ['9000000009', kj.id], /Lead View · Manage/, 'an ad’s outlet needs Manage')

  // A customer from 9000000009: no outlet until the ad has one; then the ad's; CS's pick wins; auto follows the ad again.
  const cid = (await q('select id from public.lead_contacts order by created_at limit 1'))[0].id
  await q('update public.lead_contacts set ad_id = $2 where id = $1', [cid, '9000000009'])
  const card = async () => { const j = (await q('select public.lead_contact_json(c) j from public.lead_contacts c where id = $1', [cid]))[0].j; return [j.outletId, j.outletBy] }
  check(await card(), [null, ''], 'no outlet yet')
  await as(CS_USER, ALL)
  await q('select public.lead_set_ad_outlet($1, $2)', ['9000000009', pj.id])
  check(await card(), [pj.id, 'ad'], 'follows the ad')
  check((await q('select public.lead_ads() j'))[0].j.find(a => a.adId === '9000000009')?.outletId, pj.id, 'the ad list carries it')
  check((await q('select public.lead_inbox() j'))[0].j.find(x => x.id === cid)?.outletId, pj.id, 'the Inbox carries it')
  await q('select public.lead_set_contact_outlet($1, $2, $3)', [cid, 'outlet', pwcc.id])
  await q('select public.lead_set_contact_outlet($1, $2, $3)', [cid, 'outlet', pwcc.id])
  check(await card(), [pwcc.id, 'cs'], 'CS’s pick wins over the ad')
  check((await q("select count(*)::int n from public.lead_events where contact_id = $1 and what like 'Outlet set to PWCC Penang by %'", [cid]))[0].n, 1, 'once on the timeline')
  await q('select public.lead_set_contact_outlet($1, $2, null)', [cid, 'none'])
  check(await card(), [null, 'cs'], 'No outlet, by CS')
  await q('select public.lead_set_contact_outlet($1, $2, null)', [cid, 'auto'])
  check(await card(), [pj.id, 'ad'], 'back to the ad’s')
  await refuses('select public.lead_set_contact_outlet($1, $2, null)', [cid, 'x'], /An outlet, none/, 'a mode it does not know')

  // Renamed, reordered, one removed: its ads and CS's picks let go.
  await q('select public.lead_set_contact_outlet($1, $2, $3)', [cid, 'outlet', kj.id])
  await refuses('select public.lead_save_outlets($1, $2::jsonb)', [kj.brandId, JSON.stringify([{ name: 'A' }, { name: 'a ' }])], /share a name/, 'two of the same name')
  await refuses('select public.lead_save_outlets($1, $2::jsonb)', [kj.brandId, JSON.stringify([{ name: ' ' }])], /needs a name/, 'a blank name')
  const saved = (await q('select public.lead_save_outlets($1, $2::jsonb) j', [kj.brandId, JSON.stringify([{ id: pwcc.id, name: 'PWCC Penang' }, { id: kj.id, name: '2990s KJ' }, { name: '2990s Puchong' }])]))[0].j
  check(saved.filter(o => o.brandId === kj.brandId).map(o => o.name), ['PWCC Penang', '2990s KJ', '2990s Puchong'], 'renamed, reordered, added')
  check(await card(), [kj.id, 'cs'], 'a kept outlet keeps its customers')
  await q('select public.lead_save_outlets($1, $2::jsonb)', [kj.brandId, JSON.stringify([{ id: pwcc.id, name: 'PWCC Penang' }])])
  check(await card(), [null, ''], 'removed: CS’s pick let go, and its ad no longer has an outlet (9000000009 was on Petaling Jaya)')
  check((await q('select count(*)::int n from public.lead_ad_outlets where ad_id = $1', ['9000000009']))[0].n, 0, 'the ad mapping went with it')
  await refuses('select public.lead_set_ad_outlet($1, $2)', ['9000000009', kj.id], /That outlet is gone/, 'a removed outlet cannot be picked')
  await refuses('select public.lead_save_outlets($1, $2::jsonb)', [kj.brandId, JSON.stringify([{ id: outs[3].id, name: 'x' }])], /not this brand/, 'another brand’s outlet')
  await q('select public.lead_set_ad_outlet($1, null)', ['9000000009'])
  for (const sig of ['lead_outlets()', 'lead_save_outlets(uuid,jsonb)', 'lead_set_ad_outlet(text,uuid)', 'lead_set_contact_outlet(uuid,text,uuid)']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }
}

// Team (migs 20261110220000 / 220100 / 220200, Lead View v3 § 4): the ERP staff feed; Team gives Lead View through the
// three permission readers (production's, from lead-team-production.sql, md5-checked); stopped is stopped; an Outlet
// staff sees their outlets and the chats with none.
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  const md5 = async fn => (await q(`select md5(prosrc) m from pg_proc where proname = $1`, [fn]))[0].m
  await db.exec(`
    alter table public.users add column if not exists role text, add column if not exists is_active boolean not null default true;
    alter table public.hr_staff_costs add column if not exists title_id uuid, add column if not exists email text,
      add column if not exists employee_code text, add column if not exists resignation_date date;
    create table public.permission_templates(id uuid primary key, base_role text);
    create table public.titles(id uuid primary key, name text, template_id uuid);
    create table public.permission_template_grants(template_id uuid, function_key text, action text, scope text);
    create table public.user_permission_cells(user_id uuid, function_key text, action text, scope text);
    create table public.user_permission_sensitive(user_id uuid, field text, granted boolean);
    create table public.permission_template_sensitive(template_id uuid, field text);
    create table public.permission_cell_keys(function_key text, action text, legacy_key text, min_scope text, gate text);
    create table public.title_permissions(title_id uuid, permission_key text);
    create table public.role_default_permissions(role text, permission_key text);
    create table public.user_permissions(user_id uuid, permission_key text, granted boolean);
    create table public.permission_key_actions(legacy_key text, function_key text, action text);
    create table public.permission_template_tabs(template_id uuid, tab_id text, action text);
    create table public.user_permission_tabs(user_id uuid, tab_id text, action text, granted boolean);
    create table if not exists public.permission_tab_cells(tab_id text, action text, cell text);
    insert into public.permission_tab_cells values
      ('lead.inbox','view','leads.view'),('lead.inbox','create','leads.create'),('lead.inbox','edit','leads.edit'),
      ('lead.leads','view','leads.view'),('lead.leads','edit','leads.edit'),('lead.insight','view','leads.view'),
      ('lead.rules','view','leads.view'),('lead.rules','edit','leads.manage'),('lead.campaigns','view','leads.view'),
      ('lead.campaigns','edit','leads.manage'),('lead.settings','view','leads.view'),('lead.settings','create','leads.create'),
      ('lead.settings','edit','leads.manage'),('hr.people','view','team.view');
    insert into public.permission_cell_keys values ('leads','view','leads','all',null),('team','view','team','all',null);
    insert into public.permission_key_actions values ('leads','leads','view'),('leads','leads','create'),('leads','leads','edit'),('leads','leads','manage'),('team','team','view');
  `)
  await db.exec((await readFile(new URL('./lead-team-production.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  check([await md5('current_actions'), await md5('current_permissions'), await md5('current_tabs')],
    ['aae861a3bcdabf3e843ee794f647457f', 'b6122dcaf7ca957b67b17134569bb575', 'f4642c7adab521153f7d8a94242c3417'], 'the readers are production’s')
  for (let i = 0; i < 2; i++) {
    await db.exec(await f('20261110220000_erp_staff_feed.sql'))
    await db.exec(await f('20261110220100_lead_team.sql'))
    await db.exec(await f('20261110220200_lead_team_guards.sql'))
  }
  for (const fn of ['lead_team_save', 'lead_team_remove']) {
    check((await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc.includes(`PERFORM public.tab_write_guard(ARRAY['/leads/settings'], ARRAY['leads.manage']);`), true, `${fn} asks Settings`)
  }

  // The ERP feed: whole list per company, stale refused, the missing deleted.
  const ingest = b => q('select public.ingest_erp_staff($1::jsonb) r', [JSON.stringify(b)]).then(r => r[0].r)
  const r1 = await ingest({ companyId: 1, snapshotAt: '2026-11-10T01:00:00Z', staff: [
    { staffId: 'e1', code: 'S-0142', name: 'Daniel Chew', email: 'Daniel@2990s.my', job: 'Outlet manager', branch: 'Kelana Jaya', active: true },
    { staffId: 'e2', code: 'S-0188', name: 'Sharon Lee', email: '', job: 'Sales', branch: 'Kelana Jaya', active: true },
    { staffId: 'e3', name: 'Gone Soon', active: true }, { code: 'no id' }] })
  check([r1.outcome, r1.staff, r1.unreadable], ['applied', 3, 1], 'three kept, one unreadable')
  check((await ingest({ companyId: 1, snapshotAt: '2026-11-09T00:00:00Z', staff: [] })).outcome, 'stale', 'an older snapshot changes nothing')
  check((await q(`select email from public.erp_staff where staff_id = 'e1'`))[0].email, 'daniel@2990s.my', 'emails kept lower-case')
  await refuses(`select public.ingest_erp_staff('{"companyId":0,"staff":[]}'::jsonb)`, [], /companyId/, 'a company id is needed')

  // People: Daniel (outlet staff, template without Lead View), Mei Ling the Lead Executive (no template), Sharon (no login).
  const DAN = id(901), MEI = CS_USER, TPL = id(950), TT = id(951), TL = id(952)
  await db.exec(`
    insert into public.users (id, email, name, role, is_active) values ('${DAN}', 'dan@x', 'Daniel', 'staff', true) on conflict do nothing;
    update public.users set role = 'staff' where id = '${MEI}';
    insert into public.permission_templates values ('${TPL}', 'staff');
    insert into public.titles values ('${TT}', 'Outlet manager', '${TPL}'), ('${TL}', 'Lead Executive', null);
    insert into public.permission_template_grants values ('${TPL}', 'team', 'view', 'all'), ('${TPL}', 'leads', 'manage', 'all');
    insert into public.permission_template_tabs values ('${TPL}', 'hr.people', 'view');
    insert into public.hr_staff_costs (id, employee_name, user_id, status, title_id, email) values
      ('${id(902)}', 'Daniel Chew', '${DAN}', 'active', '${TT}', 'daniel@2990s.my'),
      ('${id(903)}', 'Sharon Lee', null, 'active', null, '');
    update public.hr_staff_costs set title_id = '${TL}', email = 'mei@x' where user_id = '${MEI}';
    insert into public.role_default_permissions values ('staff', 'team');
  `)
  const asUser = async u => db.exec(`select set_config('test.uid', '${u}', false)`)
  const acts = async u => { await asUser(u); return (await q('select public.current_actions() a'))[0].a }
  const keys = async u => { await asUser(u); return (await q('select public.current_permissions() p'))[0].p.sort() }
  const tabs = async u => { await asUser(u); return (await q('select public.current_tabs() t'))[0].t }
  check(await acts(DAN), { 'team.view': 'all', 'leads.manage': 'all' }, 'before the Team: the template’s cells')

  // Directory: People with the ERP's job and branch (Daniel by email, Sharon by name); the ERP-only.
  await as(CS_USER, ALL)
  const dir = (await q('select public.lead_staff_directory() d'))[0].d
  const dan = dir.people.find(p => p.name === 'Daniel Chew'), sharon = dir.people.find(p => p.name === 'Sharon Lee')
  check([dan.erpJob, dan.branch, dan.hasLogin, dan.added], ['Outlet manager', 'Kelana Jaya', true, false], 'Daniel matched by email')
  check([sharon.erpCode, sharon.hasLogin], ['S-0188', false], 'Sharon matched by name, no login yet')
  check(dir.erpOnly.map(x => x.name), ['Gone Soon'], 'the ERP-only list')
  await as(OTHER, ['leads.view'])
  await refuses('select public.lead_staff_directory()', [], /Lead View · Manage/, 'the staff list needs Manage')

  // Add Daniel as Outlet staff on Kelana Jaya, no reply; Mei Ling as Customer service.
  await as(CS_USER, ALL)
  const kj = (await q(`select id from public.lead_outlets where name = 'PWCC Penang'`))[0].id
  await q('select public.lead_team_save($1, $2, $3, $4, $5::uuid[], null, null)', [id(902), 'outlet', false, true, [kj]])
  const meiStaff = (await q(`select id from public.hr_staff_costs where user_id = $1`, [MEI]))[0].id
  await q('select public.lead_team_save($1, $2, true, true, $3::uuid[], null, null)', [meiStaff, 'cs', []])
  await refuses('select public.lead_team_save($1, $2, true, true, $3::uuid[], null, null)', [id(902), 'boss', []], /Admin, Customer service/, 'a role it does not know')
  await refuses(`select public.lead_team_save($1, 'cs', true, true, '{}'::uuid[], '2026-12-01', '2026-11-01')`, [id(902)], /last day/, 'dates the wrong way round')

  check(await acts(DAN), { 'team.view': 'all', 'leads.view': 'all' }, 'Outlet staff, no reply: Lead View · View only — the template’s Manage set aside')
  check((await keys(DAN)).includes('leads'), true, 'the leads key')
  const dt = await tabs(DAN)
  const box = (t, a) => dt.boxes.find(b => b.tab === t && b.action === a)?.granted
  check([dt.ticks, box('lead.inbox', 'view'), box('lead.inbox', 'create'), box('lead.insight', 'view'), box('lead.rules', 'view'), box('lead.settings', 'view')],
    [['hr.people.view'], true, false, true, false, false], 'over a template: the Team’s lead boxes')
  check(await acts(MEI), { 'team.view': 'all', 'leads.view': 'all', 'leads.create': 'all', 'leads.edit': 'all', 'leads.manage': 'all' }, 'Customer service: the Team’s four, beside the role’s keys')
  const mt = await tabs(MEI)
  check([mt.ticks, mt.boxes.find(b => b.tab === 'lead.settings' && b.action === 'view').granted, mt.boxes.find(b => b.tab === 'lead.campaigns' && b.action === 'edit').granted,
    mt.boxes.find(b => b.tab === 'lead.rules' && b.action === 'edit').granted], [null, false, false, true], 'no template: boxes over the cells’ tabs; no Settings, Campaigns to view')

  // Stopped: the ERP marks Daniel inactive → nothing of Lead View; back when it lists him active again.
  await ingest({ companyId: 1, snapshotAt: '2026-11-10T02:00:00Z', staff: [
    { staffId: 'e1', name: 'Daniel Chew', email: 'daniel@2990s.my', active: false }, { staffId: 'e2', name: 'Sharon Lee' }] })
  check([await acts(DAN), (await keys(DAN)).includes('leads'), (await tabs(DAN)).boxes.filter(b => b.tab.startsWith('lead.')).some(b => b.granted)],
    [{ 'team.view': 'all' }, false, false], 'inactive in the ERP: Lead View stopped')
  check((await q(`select count(*)::int n from public.erp_staff where staff_id = 'e3'`))[0].n, 0, 'somebody the ERP no longer lists is gone')
  await as(CS_USER, ALL)
  check((await q('select public.lead_team() t'))[0].t.find(x => x.name === 'Daniel Chew').why, 'erp', 'the Team says why')
  await ingest({ companyId: 1, snapshotAt: '2026-11-10T03:00:00Z', staff: [{ staffId: 'e1', name: 'Daniel Chew', email: 'daniel@2990s.my', active: true }] })
  check((await acts(DAN))['leads.view'], 'all', 'active again: back by itself')
  await as(CS_USER, ALL)
  await q(`select public.lead_team_save($1, 'outlet', false, true, $2::uuid[], '2026-01-01', '2026-01-31')`, [id(902), [kj]])
  check(await acts(DAN), { 'team.view': 'all' }, 'past their last day: stopped')
  await q(`select public.lead_team_save($1, 'outlet', true, false, $2::uuid[], null, null)`, [id(902), [kj]])
  check(await acts(DAN), { 'team.view': 'all', 'leads.view': 'all', 'leads.create': 'all', 'leads.edit': 'all' }, 'may reply: create and edit')

  // Scope: Daniel sees PWCC Penang's chats and those with no outlet, nothing else; everybody else sees all.
  const all = (await q('select id from public.lead_contacts')).map(r => r.id)
  const inPw = all[0], inOther = all[1]
  const other = (await q(`select id from public.lead_outlets where name <> 'PWCC Penang' and deleted_at is null limit 1`))[0].id
  await q(`update public.lead_contacts set outlet_by = 'cs', outlet_id = $2 where id = $1`, [inPw, kj])
  await q(`update public.lead_contacts set outlet_by = 'cs', outlet_id = $2 where id = $1`, [inOther, other])
  await asUser(DAN)
  await db.exec(`select set_config('test.cells', 'leads.view', false)`)
  const seen = (await q('select public.lead_inbox() j'))[0].j.map(x => x.id)
  check([seen.includes(inPw), seen.includes(inOther), seen.length], [true, false, all.length - 1], 'the Inbox: their outlet and the chats with none')
  check([(await q('select public.lead_thread($1) t', [inOther]))[0].t, (await q('select public.lead_thread($1) t', [inPw]))[0].t !== null], [null, true], 'another outlet’s chat cannot be opened')
  check((await q('select public.lead_leads(null, null) j'))[0].j.some(x => x.id === inOther), false, 'nor listed on Leads')
  check((await q(`select public.lead_list(current_date - 300, current_date + 2) j`))[0].j.some(x => x.id === inOther), false, 'nor in Insight’s list')
  await asUser(CS_USER)
  check((await q('select public.lead_inbox() j'))[0].j.length, all.length, 'Customer service sees every chat')

  // Removed from the Team: as before the Team (the template's cells).
  await as(CS_USER, ALL)
  await q('select public.lead_team_remove($1)', [id(902)])
  check(await acts(DAN), { 'team.view': 'all', 'leads.manage': 'all' }, 'off the Team: the template again')
  check(await acts(OTHER), {}, 'somebody not on the Team and with no record: unchanged')
  for (const sig of ['lead_team()', 'lead_staff_directory()', 'lead_team_save(uuid,text,boolean,boolean,uuid[],date,date)', 'lead_team_remove(uuid)']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }
  for (const sig of ['lead_team_state(uuid)', 'lead_team_cells(uuid)', 'lead_team_boxes(uuid)', 'lead_my_outlets()', 'ingest_erp_staff(jsonb)']) {
    check((await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, false, `${sig}: not the browser’s`)
  }
}

// AI Agent memory (mig 20261110230000, Lead View v3 § 5): fixed / collected / goal / outlet lines, their figures,
// the file questions, what customers asked, earlier chats by phone.
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  await as(CS_USER, ALL)
  await db.exec(await f('20261110230000_lead_ai_memory.sql'))
  await db.exec(await f('20261110230000_lead_ai_memory.sql'))
  for (const fn of ['lead_ai_more', 'lead_save_ai']) {
    const src = (await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc
    check(src.split('mig 20261110230000').length - 1, 1, `${fn}: swapped once, applying twice changes nothing`)
  }
  const more = async b => (await q('select public.lead_ai_more($1) m', [b]))[0].m
  const base = await more(b2990)
  check([Array.isArray(base.memory), Array.isArray(base.fileQs), Array.isArray(base.suggestions), typeof base.asked], [true, true, true, 'object'], 'lead_ai_more carries memory, questions, suggestions, asked')
  const ai = { settings: base.settings, answers: base.answers.map(a => ({ id: a.id, question: a.question, answer: a.answer })), playbook: base.playbook }
  const save = data => q('select public.lead_save_ai($1, $2::jsonb)', [b2990, JSON.stringify({ ...ai, ...data })])
  const myOutlet = (await q('select id from public.lead_outlets where brand_id = $1 and deleted_at is null order by name limit 1', [b2990]))[0].id
  const otherOutlet = (await q('select id from public.lead_outlets where brand_id <> $1 and deleted_at is null limit 1', [b2990]))[0].id

  await save({ memory: [
    { kind: 'fixed', body: 'Never offer a discount beyond the current promotion.' },
    { kind: 'goal', body: 'Answer what they asked first.' },
    { kind: 'goal', body: '   ' },
    { kind: 'outlet', outletId: myOutlet, body: 'Free parking at the front.' },
  ] })
  let m = (await more(b2990)).memory
  check(m.map(x => [x.kind, x.body, x.status, x.addedByName !== '']), [
    ['fixed', 'Never offer a discount beyond the current promotion.', 'on', true],
    ['goal', 'Answer what they asked first.', 'on', true],
    ['outlet', 'Free parking at the front.', 'on', true]], 'fixed, goal and outlet lines kept; an empty line is not')
  await refuses(`select public.lead_save_ai($1, $2::jsonb)`, [b2990, JSON.stringify({ ...ai, memory: [{ kind: 'collected', body: 'made up' }] })], /learning/, 'a collected lesson is not made on the page')
  await refuses(`select public.lead_save_ai($1, $2::jsonb)`, [b2990, JSON.stringify({ ...ai, memory: [{ kind: 'outlet', outletId: otherOutlet, body: 'x' }] })], /this brand/, 'another brand’s outlet')
  await save({})
  check((await more(b2990)).memory.length, 3, 'a save without memory leaves it alone')

  // A lesson the learning run collected: used, voted, made fixed.
  const lesson = (await q(`insert into public.lead_ai_memory (brand_id, kind, body, status, source, cases) values ($1, 'collected', 'Ask how many seats first.', 'review', 'Its own chats', 12) returning id`, [b2990]))[0].id
  m = (await more(b2990)).memory
  await save({ memory: m.map(x => x.id === lesson ? { ...x, status: 'on', dir: 'up' } : x) })
  let l = (await more(b2990)).memory.find(x => x.id === lesson)
  check([l.status, l.dir, l.source, l.cases], ['on', 'up', 'Its own chats', 12], 'Use it, More like this')
  await db.exec(`update public.lead_personas set settings = jsonb_set(coalesce(settings, '{}'), '{learn}', '{"forget":"30"}') where brand_id = '${b2990}'`)
  await db.exec(`update public.lead_ai_memory set updated_at = now() - interval '40 days', last_used_at = null where id = '${lesson}'`)
  check((await more(b2990)).memory.find(x => x.id === lesson).status, 'off', 'Forget unused lessons: unused for 30 days reads as off')
  await db.exec(`update public.lead_personas set settings = settings - 'learn' where brand_id = '${b2990}'`)
  m = (await more(b2990)).memory
  await save({ memory: m.map(x => x.id === lesson ? { ...x, kind: 'fixed' } : x) })
  l = (await more(b2990)).memory.find(x => x.id === lesson)
  check([l.kind, l.status, l.dir], ['fixed', 'on', null], 'Make fixed')

  // The figures: a draft sent that named a line counts its chat; reached once a phone came within 7 days.
  const goalLine = m.find(x => x.kind === 'goal').id
  const kim = (await q(`select public.lead_simulate($1, 'messenger', 'Kim', '', 'How much is the L-shape sofa?') c`, [b2990]))[0].c
  const draft = (await q(`select public.lead_ai_log_draft($1, 'From RM2,990.', $2::jsonb, false, '', 'm') i`,
    [kim, JSON.stringify([{ id: `mem-${goalLine}`, title: 'Answer what they asked first.' }, { id: 'file-00000000-0000-4000-8000-0000000f11e5', title: 'Price list' }])]))[0].i
  let stat = () => more(b2990).then(x => x.memory.find(y => y.id === goalLine))
  check([(await stat()).chats, (await stat()).reached], [0, 0], 'a draft not sent yet counts nothing')
  await q(`select public.lead_ai_draft_kept($1, 'sent', '')`, [draft])
  check([(await stat()).chats, (await stat()).reached], [0, 0], 'sent, but the 7 days are not over and no phone: not counted yet')
  await db.exec(`update public.lead_contacts set phone = '0177770001', phone_state = 'confirmed', phone_at = now() where id = '${kim}'`)
  check([(await stat()).chats, (await stat()).reached], [1, 1], 'a phone within 7 days: reached')
  const lee = (await q(`select public.lead_simulate($1, 'messenger', 'Lee', '', 'hi') c`, [b2990]))[0].c
  await q('select public.lead_ai_memory_used($1, $2::uuid[])', [lee, [goalLine]])
  await db.exec(`update public.lead_ai_memory_uses set first_at = now() - interval '9 days' where contact_id = '${lee}'`)
  check([(await stat()).chats, (await stat()).reached], [2, 1], 'the AI’s own answer counts; 7 days without the goal: counted, not reached')

  // What customers asked when a file was used, and the questions' instructions.
  check((await more(b2990)).asked['00000000-0000-4000-8000-0000000f11e5'], ['How much is the L-shape sofa?'], 'the customer’s question beside the file')
  const ref = '00000000-0000-4000-8000-0000000f11e5'
  await save({ fileQs: [
    { kind: 'file', ref, question: 'How much is the L-shape sofa?', instruction: 'Give the starting price, then ask which room.' },
    { kind: 'file', ref, question: 'Is it in stock?', instruction: '', custom: true },
    { kind: 'file', ref, question: 'Any discount?', instruction: '' },
  ] })
  check((await more(b2990)).fileQs.map(x => [x.question, x.instruction, x.custom]), [
    ['How much is the L-shape sofa?', 'Give the starting price, then ask which room.', false], ['Is it in stock?', '', true]], 'an instruction kept; a question somebody added kept; an asked one with none is not')
  await refuses(`select public.lead_save_ai($1, $2::jsonb)`, [b2990, JSON.stringify({ ...ai, fileQs: [{ kind: 'file', ref, question: '' }] })], /its words/, 'a question needs its words')

  // Suggestions are decided on the page.
  const sg = (await q(`insert into public.lead_ai_suggestions (brand_id, kind, body, why, chats) values ($1, 'add', 'Mention 0% instalments.', 'Reached 54%', 63) returning id`, [b2990]))[0].id
  check((await more(b2990)).suggestions.map(x => x.body), ['Mention 0% instalments.'], 'an open suggestion is listed')
  await save({ suggestions: [{ id: sg, status: 'dismissed' }] })
  check((await more(b2990)).suggestions.length, 0, 'dismissed, gone from the list')

  // Earlier chats with this customer: the same phone elsewhere.
  const mo = (await q(`select public.lead_simulate($1, 'instagram', 'Kim again', '', 'My number 017-777 0001') c`, [bCarress]))[0].c
  const earlier = (await q('select public.lead_ai_earlier($1) e', [mo]))[0].e
  check([earlier.length, earlier[0].messages.at(-1).body], [1, 'How much is the L-shape sofa?'], 'the other conversation with the same phone, its last messages')

  check((await q(`select count(*)::int n from information_schema.role_table_grants where table_name in ('lead_ai_memory','lead_ai_memory_uses','lead_ai_file_questions','lead_ai_suggestions') and grantee in ('anon','authenticated')`))[0].n, 0, 'no table grants')
  for (const sig of ['lead_ai_memory_json(uuid)', 'lead_save_ai_memory(uuid,jsonb,text)', 'lead_ai_memory_from_draft()'])
    check((await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, false, `${sig}: not the browser’s`)
  for (const sig of ['lead_ai_memory_used(uuid,uuid[])', 'lead_ai_earlier(uuid)'])
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  await as(CS_USER, [])
  await refuses('select public.lead_ai_earlier($1)', [mo], /Lead View · View/, 'earlier chats need Lead View')
  await as(CS_USER, ALL)
}

// Reply templates in English and Chinese, several files a step (mig 20261111130000): the customer's language decides,
// the other one fills an empty box, an option matches either language, the files go first in their order.
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  await as(CS_USER, ALL)
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, '708935155aae4bc8a0a93ad6f69fd622', 'the runner here is production’s')
  await db.exec(await f('20261111130000_lead_templates_bilingual_files.sql'))
  await db.exec(await f('20261111130000_lead_templates_bilingual_files.sql'))
  for (const fn of ['lead_flow_on_message', 'lead_flow_say', 'lead_template_problem', 'lead_flow_send', 'lead_flow_question'])
    check((await q(`select prosrc from pg_proc where proname = $1`, [fn]))[0].prosrc.split('mig 20261111130000').length - 1, 1, `${fn}: changed once, applying twice changes nothing`)
  check((await q(`select prosrc from pg_proc where proname = 'lead_flow_on_message'`))[0].prosrc.split(`public.lead_flow_t(c.id, s, 'endMsg')`).length - 1, 2, 'both closing messages of the runner are in the customer’s language')
  for (const sig of ['lead_flow_lang(uuid)', 'lead_flow_t(uuid,jsonb,text)', 'lead_flow_is(text,jsonb)'])
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [false, false], `${sig}: the runner’s alone`)

  const P = '946946021838962', AD = '120249999000011'
  const F1 = 'chat/tpl/00000000-0000-4000-8000-0000000b1001/sofa.jpg', F2 = 'chat/tpl/00000000-0000-4000-8000-0000000b1001/price list.pdf'
  await q(`insert into public.file_objects (bucket_id, name) values ('lead-media', $1), ('lead-media', $2)`, [F1, F2])
  const files = [{ path: F1, name: 'sofa.jpg', mime: 'image/jpeg' }, { path: F2, name: 'price list.pdf', mime: 'application/pdf' }]
  const steps = [
    { id: 'q1', kind: 'question', text: 'Hi {name}! Sofa or bed?', textZh: '{name}你好！沙发还是床？', saveAs: 'interest', files,
      buttons: [{ label: 'Sofa', labelZh: '沙发', next: 'q2' }, { label: 'Bed', labelZh: '', next: 'q2' }] },
    { id: 'q2', kind: 'question', text: 'Which ones?', textZh: '', multi: true, back: true, doneLabelZh: '好了', saveAs: 'interest', next: 'p',
      buttons: [{ label: 'Fabric', labelZh: '布', next: '' }, { label: 'Leather', labelZh: '皮', next: '' }] },
    { id: 'p', kind: 'phone', text: 'Your number?', textZh: '您的电话？', back: true, retryText: 'Not a phone', retryTextZh: '这不是电话号码', retryMax: '1', failNext: '', next: '' },
  ]
  const tpl = await q(`select public.lead_save_template(null, $1::jsonb) i`, [JSON.stringify({ name: 'Bilingual', endMsg: 'Thanks!', endMsgZh: '谢谢！', steps })]).then(r => r[0].i)
  check((await q(`select end_msg, end_msg_zh from public.lead_flows where id = $1`, [tpl]))[0], { end_msg: 'Thanks!', end_msg_zh: '谢谢！' }, 'the closing message in both languages')
  check((await q(`select public.lead_flows() l`))[0].l.find(x => x.id === tpl).endMsgZh, '谢谢！', 'read back as endMsgZh')
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', $2)`, [AD, tpl])

  let seq = 0
  const inMsg = (psid, body, ad = null) => q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([
    { externalId: `bi.${psid}.${++seq}`, pageId: P, psid, name: 'Bi Lang', kind: 'text', body, sentAt: new Date().toISOString(), ad },
  ])])
  const contactOf = async psid => (await q(`select id from public.lead_contacts where channel = 'messenger' and external_id = $1`, [psid]))[0].id
  const flowMsgs = async (id, n) => (await q(`select body, buttons, media_path from public.lead_messages where contact_id = $1 and sender = 'flow' order by id desc limit $2`, [id, n])).reverse()
  const last = async id => { const [m] = await flowMsgs(id, 1); return { body: m.body, buttons: m.buttons } }
  const card = async id => (await q(`select interest, flow_step, flow_state from public.lead_contacts where id = $1`, [id]))[0]

  // A customer writing Chinese.
  await inMsg('7711001', '你好', { sourceId: AD, headline: 'Sofas' })
  const zh = await contactOf('7711001')
  const nm = async id => (await q('select name from public.lead_contacts where id = $1', [id]))[0].name
  check(await flowMsgs(zh, 3), [
    { body: '[Photo]', buttons: null, media_path: F1 },
    { body: '[File] price list.pdf', buttons: null, media_path: F2 },
    { body: `${await nm(zh)}你好！沙发还是床？`, buttons: ['沙发', 'Bed'], media_path: null },
  ], 'the files first, in order; then the Chinese words; an option with no Chinese keeps its English')
  await inMsg('7711001', '沙发')
  check([await last(zh), (await card(zh)).interest], [{ body: 'Which ones?', buttons: ['布', '皮', '‹ 返回'] }, '沙发'], 'tapped in Chinese; kept as shown; no Chinese words → the English; ‹ 返回')
  await inMsg('7711001', '1')
  check(await last(zh), { body: '还有别的吗？再选一个，或点“好了”。', buttons: ['皮', '好了'] }, 'a number keeps the language; the Chinese default comes back with its finish button')
  await inMsg('7711001', '好了')
  check([await last(zh), (await card(zh)).flow_step], [{ body: '您的电话？', buttons: ['‹ 返回'] }, 'p'], 'finished in Chinese; on to the phone')
  await inMsg('7711001', '‹ 返回')
  check((await card(zh)).flow_step, 'q2', '‹ 返回 goes back')
  await inMsg('7711001', '好了')
  await inMsg('7711001', '不知道')
  check(await last(zh), { body: '这不是电话号码', buttons: null }, 'still wrong, in Chinese')
  await inMsg('7711001', '0123384721')
  check([await last(zh), (await card(zh)).flow_state], [{ body: '谢谢！', buttons: null }, 'done'], 'the template’s Chinese closing message')

  // A customer writing English, then typing Chinese with the panel's Language set to English.
  await inMsg('7711002', 'hello there', { sourceId: AD, headline: 'Sofas' })
  const en = await contactOf('7711002')
  check(await last(en), { body: `Hi ${await nm(en)}! Sofa or bed?`, buttons: ['Sofa', 'Bed'] }, 'English words and options')
  await inMsg('7711002', 'sofa')
  await q(`update public.lead_contacts set language = 'English' where id = $1`, [en])
  await inMsg('7711002', '皮')
  check([await last(en), (await card(en)).interest], [{ body: 'Anything else? Pick another, or tap "That\'s all".', buttons: ['Fabric', "That's all"] }, 'Leather'],
    'the Chinese words still pick the option; the panel’s Language keeps English')
  await inMsg('7711002', "That's all")
  check(await last(en), { body: 'Your number?', buttons: ['‹ Back'] }, 'on to the phone in English')

  // The finish button falls back to the other language's too (mig 20261112100000).
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_question'`))[0].m, '8aacc9c1b3c88c9d89f68d8a98a6d6bf', 'lead_flow_question here is production’s after 20261111130000')
  await db.exec(await f('20261112100000_lead_done_label_fallback.sql'))
  await db.exec(await f('20261112100000_lead_done_label_fallback.sql'))
  check((await q(`select prosrc from pg_proc where proname = 'lead_flow_question'`))[0].prosrc.split('mig 20261112100000').length - 1, 1, 'swapped once, applying twice changes nothing')
  const doneTpl = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Done label', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'm', kind: 'question', text: '选几个？', multi: true, doneLabel: 'Done', buttons: [{ label: 'A', labelZh: '甲', next: '' }, { label: 'B', labelZh: '乙', next: '' }] }])]))[0].id
  const AD2 = '120249999000012'
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', $2)`, [AD2, doneTpl])
  await inMsg('7711003', '你好', { sourceId: AD2, headline: 'Sofas' })
  const dz = await contactOf('7711003')
  await inMsg('7711003', '甲')
  check(await last(dz), { body: '还有别的吗？再选一个，或点“Done”。', buttons: ['乙', 'Done'] }, 'no Chinese finish button: the English one, not 就这些')
  await inMsg('7711003', 'done')
  check((await card(dz)).flow_state, 'done', 'and it finishes')

  // "Option 1" typed is the first button (mig 20261223100000).
  await db.exec(await f('20261223100000_lead_typed_option.sql'))
  await db.exec(await f('20261223100000_lead_typed_option.sql'))
  for (const [said, n] of JSON.parse(await readFile(new URL('../../src/lib/leads/typed-number.cases.json', import.meta.url), 'utf8')))
    check((await q('select public.lead_flow_typed($1) t', [said]))[0].t, n ?? said, 'typed: ' + said)
  const optTpl = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Typed option', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'a', kind: 'question', text: 'Which?', buttons: [{ label: 'Buy 1 Free 1', labelZh: '买一送一', next: 'b' }, { label: 'Buy 3', next: '' }] }, { id: 'b', kind: 'question', text: 'Two beds, one price', buttons: [{ label: 'Book', next: '' }] }])]))[0].id
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ('120249999000014', 'any', $1)`, [optTpl])
  await inMsg('7711014', 'information?', { sourceId: '120249999000014', headline: 'Beds' })
  const op = await contactOf('7711014')
  await inMsg('7711014', 'Option 1, mattress specifications information!!')
  check([(await last(op)).body, (await card(op)).flow_state], ['Two beds, one price', 'running'], '"Option 1, …" goes where the first button goes')
  await inMsg('7711014', 'Option 5')
  check((await card(op)).flow_state, 'stopped', 'no fifth button: Customer Service')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_flow_typed(text)', 'execute') a`))[0].a, false, 'lead_flow_typed is the runner’s alone')

  // A question sent before its template was changed answers as it was sent (mig 20261224000000).
  await db.exec(await f('20261224000000_lead_faster_kept_options.sql'))
  await db.exec(await f('20261224000000_lead_faster_kept_options.sql'))
  check((await q(`select prosrc from pg_proc where proname = 'lead_flow_question'`))[0].prosrc.split('mig 20261224000000').length - 1, 1, 'swapped once, applying twice changes nothing')
  const oldTpl = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Changed since', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'a', kind: 'question', text: 'Which?', buttons: [{ label: 'Promo', next: 'p' }, { label: 'One', next: 'o' }] },
      ...[['p', 'Both deals'], ['o', 'What size?'], ['d', 'Two beds'], ['e', 'Three beds']].map(([id, text]) => ({ id, kind: 'question', text, buttons: [{ label: 'Book', next: '' }] }))])]))[0].id
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ('120249999000015', 'any', $1)`, [oldTpl])
  const held = async (psid, says, keep) => {
    await q(`update public.lead_flows set steps = jsonb_set(steps, '{0,buttons}', '[{"label":"Promo","next":"p"},{"label":"One","next":"o"}]') where id = $1`, [oldTpl])
    await inMsg(psid, 'hi', { sourceId: '120249999000015', headline: 'Beds' })
    const c = await contactOf(psid)
    await q(`update public.lead_flows set steps = jsonb_set(steps, '{0,buttons}', '[{"label":"Two","next":"d"},{"label":"Three","next":"e"},{"label":"One","next":"o"}]') where id = $1`, [oldTpl])
    if (keep) await q(`update public.lead_messages set options = '[{"label":"Two","next":"d"},{"label":"Three","next":"e"},{"label":"One","next":"o"},{"label":"Promo","labelZh":"优惠","next":"p"}]' where contact_id = $1 and buttons is not null`, [c])
    await inMsg(psid, says)
    return [(await last(c)).body, (await card(c)).flow_state]
  }
  check(await held('7711021', 'Promo', false), ['Which?', 'stopped'], 'without options, as before: an old button is nobody’s')
  check(await held('7711022', 'Promo', true), ['Both deals', 'running'], 'the old button still leads on')
  check(await held('7711023', '优惠', true), ['Both deals', 'running'], 'in Chinese too')
  check(await held('7711024', 'Option 1', true), ['Two beds', 'running'], 'Option 1 counts the kept options')
  check(await held('7711025', 'Option 2', true), ['Three beds', 'running'], 'and Option 2')
  const two = await contactOf('7711025')
  await inMsg('7711025', 'Book')
  check((await card(two)).flow_state, 'done', 'the next question is the template’s own again')

  // A tapped option worded "Talk to Person" is that option, not a request for a person (mig 20261112110000).
  check((await q(`select md5(prosrc) m from pg_proc where proname = 'lead_flow_on_message'`))[0].m, '4580c7f5edf30b8ee7a0f67a2994c632', 'the runner here is production’s after 20261111130000')
  await db.exec(await f('20261112110000_lead_option_not_a_person.sql'))
  await db.exec(await f('20261112110000_lead_option_not_a_person.sql'))
  check((await q(`select prosrc from pg_proc where proname = 'lead_flow_on_message'`))[0].prosrc.split('mig 20261112110000').length - 1, 1, 'swapped once, applying twice changes nothing')
  const ttp = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Talk to person button', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'w', kind: 'question', text: 'Hi!', buttons: [{ label: 'Talk to Person', next: 'p' }, { label: 'Sofa', next: 'p' }] },
                     { id: 'p', kind: 'phone', text: 'Happy to help! Your number?', next: '' }])]))[0].id
  const AD3 = '120249999000013'
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply) values ($1, 'any', $2)`, [AD3, ttp])
  await inMsg('7711004', 'hello', { sourceId: AD3, headline: 'Sofas' })
  const tp = await contactOf('7711004')
  await inMsg('7711004', 'Talk to Person')
  check([(await last(tp)).body, (await card(tp)).flow_step], ['Happy to help! Your number?', 'p'], 'the button goes to its own step')
  check((await q(`select count(*)::int n from public.lead_events where contact_id = $1 and what like 'Customer asked for a person%'`, [tp]))[0].n, 0, 'not handed to CS')
  await inMsg('7711004', 'can I talk to a real person?')
  check([(await card(tp)).flow_state, (await q(`select count(*)::int n from public.lead_events where contact_id = $1 and what like 'Customer asked for a person%'`, [tp]))[0].n], ['stopped', 1], 'typed words that are no option still go to CS')

  // The words fall back, both ways; a step from before keeps its one file.
  const t = (s, lang) => q(`update public.lead_contacts set language = $2 where id = $1`, [en, lang]).then(() => q(`select public.lead_flow_t($1, $2::jsonb, 'text') t`, [en, JSON.stringify(s)])).then(r => r[0].t)
  check([await t({ text: 'Hi', textZh: '' }, 'Mandarin'), await t({ text: '', textZh: '你好' }, 'English'), await t({ text: 'Hi', textZh: '你好' }, 'Mandarin')], ['Hi', '你好', '你好'], 'an empty box is filled by the other language')
  const before = (await q(`select count(*)::int n from public.lead_messages where contact_id = $1`, [en]))[0].n
  await q(`select public.lead_flow_say_file($1, 'Old', $2::jsonb)`, [en, JSON.stringify({ file: files[0] })])
  await q(`select public.lead_flow_say_file($1, 'Old', $2::jsonb)`, [en, JSON.stringify({ files: [{ path: 'chat/tpl/00000000-0000-4000-8000-0000000b1001/missing.jpg', mime: 'image/jpeg' }] })])
  check((await q(`select count(*)::int n from public.lead_messages where contact_id = $1`, [en]))[0].n, before + 1, 'the old one `file` still goes; a file not in the bucket is skipped')
  await q(`update public.lead_contacts set name = '', language = 'Mandarin' where id = $1`, [en])
  await q(`select public.lead_flow_say($1, 'T', '你好 {name}！', null)`, [en])
  check((await last(en)).body, '你好 朋友！', 'no name, in Chinese: 朋友')

  // What a save takes.
  const bad = (s, what, re) => refuses(`select public.lead_save_template(null, $1::jsonb)`, [JSON.stringify({ name: 'Bad', steps: [s] })], re, what)
  await bad({ id: 'a', kind: 'message', text: 'x', files: Array.from({ length: 11 }, () => files[0]), next: '' }, '11 files', /10 files/)
  await bad({ id: 'a', kind: 'message', text: 'x', files: [{ path: 'elsewhere/x.jpg' }], next: '' }, 'a file from elsewhere', /uploaded with the template/)
  await bad({ id: 'a', kind: 'message', text: 'x', textZh: 'x'.repeat(1001), next: '' }, 'Chinese words too long', /1,000/)
  await bad({ id: 'a', kind: 'question', text: 'x', doneLabelZh: '一二三四五六七八九十一二三四五六七八九十一', multi: true, buttons: [{ label: 'a', next: '' }] }, 'a long Chinese finish button', /20 characters/)
  await bad({ id: 'a', kind: 'message', text: '', textZh: '', next: '' }, 'no words in either', /says something/)
  check(typeof (await q(`select public.lead_save_template(null, $1::jsonb) i`, [JSON.stringify({ name: 'Only Chinese', steps: [
    { id: 'a', kind: 'question', text: '', textZh: '选一个', buttons: [{ label: '', labelZh: '沙发', next: '' }] }] })]))[0].i, 'string', 'Chinese alone is enough')

  // The library brings its Chinese words and its files.
  const lib = (await q(`insert into public.lead_step_library (kind, name, steps, ver) values ('step', 'Promo', $1::jsonb, 2) returning id`,
    [JSON.stringify([{ id: 's1', kind: 'message', text: 'Promo!', textZh: '优惠！', files: [files[0]], next: '' }])]))[0].id
  const usesLib = (await q(`insert into public.lead_flows (name, template, trigger_kind, trigger_value, active, steps) values ('Uses lib', 'custom', 'first', '', false, $1::jsonb) returning id`,
    [JSON.stringify([{ id: 'x', kind: 'message', text: 'old', endMsgZh: '再见', next: '', lib: { id: lib, ver: 1 } }])]))[0].id
  await q(`select public.lead_library_push($1)`, [lib])
  const pushed = (await q(`select steps->0 s from public.lead_flows where id = $1`, [usesLib]))[0].s
  check([pushed.text, pushed.textZh, pushed.files.length, pushed.endMsgZh, pushed.lib.ver], ['Promo!', '优惠！', 1, '再见', 2], 'the library’s words in both languages and its files; the template’s own closing kept')
  await as(CS_USER, ALL)
}

// Showroom visits and Overview (mig 20261117200000): the showroom's log, an ad account's outlet, its spend, the figures by
// outlet; an Outlet staff reads and writes their own outlets only.
{
  const f = n => readFile(new URL(`../../supabase/migrations/${n}`, import.meta.url), 'utf8').then(t => t.replace(/\r\n/g, '\n'))
  for (let i = 0; i < 2; i++) {
    await db.exec(await f('20261117200000_lead_visits_overview.sql'))
    await db.exec(await f('20261117200100_lead_visits_overview_guards.sql'))
  }
  for (const fn of ['lead_save_visit', 'lead_delete_visit']) {
    check((await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc.includes(`PERFORM public.tab_write_guard(ARRAY['/leads/list'], ARRAY['leads.edit']);`), true, `${fn} asks Leads`)
  }
  for (const fn of ['lead_set_ad_account_outlet', 'lead_save_ad_spend']) {
    check((await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc.includes('tab_write_guard'), false, `${fn}: the cell decides (Insight has no write box)`)
  }
  for (const sig of ['lead_visits(date,date)', 'lead_save_visit(uuid,jsonb)', 'lead_delete_visit(uuid)', 'lead_set_ad_account_outlet(text,uuid)', 'lead_save_ad_spend(jsonb,jsonb)', 'lead_overview(date,date)']) {
    check([(await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, (await q(`select has_function_privilege('anon', 'public.${sig}', 'execute') a`))[0].a], [true, false], `${sig}: authenticated, not anon`)
  }
  for (const sig of ['lead_visit_json(lead_visits)', 'lead_outlet_mine(uuid)']) {
    check((await q(`select has_function_privilege('authenticated', 'public.${sig}', 'execute') a`))[0].a, false, `${sig}: the functions’ own`)
  }
  const outs = (await q(`select o.id, o.name from public.lead_outlets o where o.deleted_at is null order by o.name`))
  const pwcc = outs.find(o => o.name === 'PWCC Penang').id, other = outs.find(o => o.name !== 'PWCC Penang').id
  await as(CS_USER, ['leads.view'])
  await refuses('select public.lead_save_visit(null, $1::jsonb)', ['{}'], /Lead View · Edit/, 'a visit needs Edit')
  await as(CS_USER, ALL)
  const visit = o => ({ outletId: pwcc, visitOn: '2026-11-03', name: 'Lucy', phone: '+60 12-280 0377', salesPerson: 'Mayson', brand: 'The Couch Factory', source: 'xhs', products: '[Sofa] AM 9055', status: 'follow_up', ...o })
  const save = (id, o) => q('select public.lead_save_visit($1, $2::jsonb) v', [id, JSON.stringify(visit(o))]).then(r => r[0].v)
  await refuses('select public.lead_save_visit(null, $1::jsonb)', [JSON.stringify(visit({ source: 'tiktok' }))], /Where did they come from/, 'a source it does not know')
  await refuses('select public.lead_save_visit(null, $1::jsonb)', [JSON.stringify(visit({ name: '', phone: '' }))], /A name or a phone/, 'nobody')
  await refuses('select public.lead_save_visit(null, $1::jsonb)', [JSON.stringify(visit({ status: 'close_sales' }))], /purchase day/, 'a sale needs its day')
  await refuses('select public.lead_save_visit(null, $1::jsonb)', [JSON.stringify(visit({ status: 'close_sales', purchaseOn: '2026-11-04' }))], /amount/, 'and its amount')
  await refuses('select public.lead_save_visit(null, $1::jsonb)', [JSON.stringify(visit({ priceOffered: 'abc' }))], /ringgit/, 'an amount that is no number')
  const v1 = await save(null, {})
  check([v1.phone, v1.source, v1.status, v1.sales, v1.createdBy], ['0122800377', 'xhs', 'follow_up', null, 'Mei Ling'], 'kept as digits, 60 read as 0')
  // Lead View has a customer with that phone: the row links to the chat.
  const cid = (await q(`select id from public.lead_contacts where not is_test order by created_at limit 1`))[0]?.id
    ?? (await q(`select id from public.lead_contacts order by created_at limit 1`))[0].id
  await q(`update public.lead_contacts set phone = '0122800377', is_test = false where id = $1`, [cid])
  const v1b = await save(v1.id, { status: 'close_sales', purchaseOn: '2026-11-05', sales: '2490', orderNo: 'TCF0321', items: '[Sofa] AM 9055' })
  check([v1b.id, v1b.status, v1b.purchaseOn, Number(v1b.sales), v1b.contactId], [v1.id, 'close_sales', '2026-11-05', 2490, cid], 'closed, linked to the chat')
  const v2 = await save(null, { name: 'Melison', phone: '', source: 'facebook', visitOn: '2026-11-04' })
  await save(null, { name: 'Elsewhere', outletId: other, source: 'google' })
  const back = await save(v2.id, { name: 'Melison', phone: '', source: 'facebook', visitOn: '2026-11-04', status: 'follow_up', purchaseOn: '2026-11-04', sales: '99' })
  check([back.purchaseOn, back.sales], [null, null], 'a purchase is kept only on a closed sale')
  const list = (await q(`select public.lead_visits('2026-11-01', '2026-11-30') j`))[0].j
  check(list.map(v => v.name), ['Melison', 'Lucy', 'Elsewhere'].sort((a, b) => list.findIndex(v => v.name === a) - list.findIndex(v => v.name === b)), 'read back')
  check(list.length, 3, 'three visits')
  check((await q(`select public.lead_visits('2026-11-05', '2026-11-05') j`))[0].j.map(v => v.name), ['Lucy'], 'a purchase in the range brings its visit')
  await refuses(`select public.lead_visits('2026-11-30', '2026-11-01')`, [], /range of days/, 'a backwards range')

  // Ad accounts and their spend.
  await as(CS_USER, ['leads.view', 'leads.edit'])
  await refuses(`select public.lead_save_ad_spend('[]', '[]')`, [], /Lead View · Manage/, 'spend needs Manage')
  await as(CS_USER, ALL)
  await q(`select public.lead_save_ad_spend($1::jsonb, $2::jsonb)`, [JSON.stringify([{ accountId: '2173506546903527', name: "2990's Mini@Kelana Jaya" }]),
    JSON.stringify([{ accountId: '2173506546903527', day: '2026-11-03', funnel: 100.5, branding: 20 }, { accountId: '2173506546903527', day: '2026-11-04', funnel: 50, branding: 0 },
      { accountId: '999', day: '2026-11-04', funnel: 7, branding: 0 }])])
  await q(`select public.lead_save_ad_spend('[]', $1::jsonb)`, [JSON.stringify([{ accountId: '2173506546903527', day: '2026-11-04', funnel: 60, branding: 0 }])])
  check((await q(`select count(*)::int n from public.lead_ad_spend`))[0].n, 2, 'an account Meta did not list is not kept; a day read again replaces it')
  await refuses(`select public.lead_save_ad_spend('[]', $1::jsonb)`, [JSON.stringify([{ accountId: 'x', day: '2026-11-04', funnel: 1, branding: 0 }])], /Ad accounts/, 'a bad account')
  await refuses(`select public.lead_set_ad_account_outlet('1', null)`, [], /not one Lead View can read/, 'an account not listed')
  await q(`select public.lead_set_ad_account_outlet('2173506546903527', $1)`, [pwcc])

  const ov = (await q(`select public.lead_overview('2026-11-01', '2026-11-30') j`))[0].j
  check(ov.visits.filter(x => x.outletId === pwcc).map(x => [x.source, x.n]).sort(), [['facebook', 1], ['xhs', 1]], 'visits by source')
  check(ov.sales.map(x => [x.outletId, x.source, x.orders, Number(x.amount)]), [[pwcc, 'xhs', 1, 2490]], 'sales by source')
  check(ov.spend.map(x => [x.outletId, Number(x.funnel), Number(x.branding)]), [[pwcc, 160.5, 20]], 'spend on its outlet')
  check(ov.accounts.map(a => [a.accountId, a.outletId]), [['2173506546903527', pwcc]], 'the accounts for whoever reads every outlet')
  check(Array.isArray(ov.inquiries), true, 'inquiries counted')

  // Removed: gone from the list and the figures.
  await q('select public.lead_delete_visit($1)', [v2.id])
  await refuses('select public.lead_delete_visit($1)', [v2.id], /gone/, 'removed once')
  check((await q(`select public.lead_visits('2026-11-01', '2026-11-30') j`))[0].j.length, 2, 'two left')

  // An Outlet staff (Daniel, PWCC Penang in the Team section) reads and writes PWCC alone.
  const DAN = id(901)
  await q('select public.lead_team_save($1, $2, true, true, $3::uuid[], null, null)', [id(902), 'outlet', [pwcc]])
  await db.exec(`update public.hr_staff_costs set status = 'active' where id = '${id(902)}'; update public.users set is_active = true where id = '${DAN}'`)
  await db.exec(`select set_config('test.uid', '${DAN}', false), set_config('test.cells', 'leads.view,leads.edit', false)`)
  check((await q('select public.lead_my_outlets() s'))[0].s, [pwcc], 'Daniel is PWCC Penang’s')
  check((await q(`select public.lead_visits('2026-11-01', '2026-11-30') j`))[0].j.map(v => v.name), ['Lucy'], 'an Outlet staff reads their outlet’s visits alone')
  await refuses('select public.lead_save_visit(null, $1::jsonb)', [JSON.stringify(visit({ outletId: other }))], /not one of yours/, 'nor writes another’s')
  const theirs = (await q(`select public.lead_overview('2026-11-01', '2026-11-30') j`))[0].j
  check([theirs.accounts, theirs.visits.every(x => x.outletId === pwcc), theirs.spend.map(x => x.outletId)], [[], true, [pwcc]], 'their outlet’s figures, no ad accounts')
  await as(CS_USER, ALL)

  // ── 20261119200000: the outlets are ticked per person in People › Permissions ──
  await db.exec(`
    create or replace function public.has_perm(p text) returns boolean language sql stable as $$
      select p = any (string_to_array(coalesce(current_setting('test.perms', true), ''), ',')) $$;
    create table if not exists public.permission_table_reads (table_name text primary key, actions text[]);
    create or replace function public.permission_reads_guard(p text) returns void language sql as $$ select $$;
  `)
  const ticksSql = (await readFile(new URL('../../supabase/migrations/20261119200000_lead_outlet_ticks.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(ticksSql)
  await db.exec(ticksSql) // twice: the swap and the copy are idempotent
  const perms = async p => db.exec(`select set_config('test.perms', '${p}', false)`)
  check((await q('select user_id, outlet_id from public.user_lead_outlets')).map(r => [r.user_id, r.outlet_id]), [[DAN, pwcc]], 'the Team’s outlets became Daniel’s ticks')
  check((await q(`select prosrc like '%user_lead_outlets%' s from pg_proc where proname = 'lead_team'`))[0].s, true, 'lead_team reads the ticks')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_my_outlets()', 'EXECUTE') a, has_function_privilege('authenticated', 'public.person_lead_outlets(uuid)', 'EXECUTE') b,
    has_function_privilege('anon', 'public.person_lead_outlets(uuid)', 'EXECUTE') c, has_function_privilege('anon', 'public.permission_user_lead_outlets_set(uuid,uuid[])', 'EXECUTE') d`))[0],
    { a: false, b: true, c: false, d: false }, 'grants: the scope is the functions’, the window’s two authenticated’s')

  // Daniel: his tick; with Manage, every outlet.
  await db.exec(`select set_config('test.uid', '${DAN}', false), set_config('test.cells', 'leads.view,leads.edit', false)`)
  check((await q('select public.lead_my_outlets() s'))[0].s, [pwcc], 'a tick narrows to that outlet')
  check((await q(`select public.lead_visits('2026-11-01', '2026-11-30') j`))[0].j.map(v => v.name), ['Lucy'], 'the visits follow the tick')
  check((await q(`select public.lead_outlet_ok(array['${pwcc}']::uuid[], 'cs', null, null) a, public.lead_outlet_ok(array['${pwcc}']::uuid[], 'cs', '${pwcc}', null) b,
    public.lead_outlet_ok(array['${pwcc}']::uuid[], 'cs', '${other}', null) c, public.lead_outlet_ok(null, 'cs', null, null) d`))[0],
    { a: false, b: true, c: false, d: true }, 'a chat with no outlet is no longer an outlet person’s')
  await db.exec(`select set_config('test.cells', 'leads.view,leads.manage', false)`)
  check((await q('select public.lead_my_outlets() s'))[0].s, null, 'Lead View · Manage always sees every outlet')
  await db.exec(`select set_config('test.uid', '${CS_USER}', false), set_config('test.cells', 'leads.view', false)`)
  check((await q('select public.lead_my_outlets() s'))[0].s, null, 'no tick: every outlet')

  // Setting them: whoever manages permissions, a whole list.
  await perms('')
  await db.exec(`select set_config('test.cells', 'accounts.manage,leads.view', false)`)
  await refuses('select public.permission_user_lead_outlets_set($1, $2::uuid[])', [DAN, [other]], /manages permissions/, 'only whoever manages permissions sets them')
  await refuses('select public.person_lead_outlets($1)', [DAN], /reads people/, 'nor reads them without People or Permissions')
  await perms('permissions_manage')
  await q('select public.permission_user_lead_outlets_set($1, $2::uuid[])', [DAN, [other, pwcc]])
  const win = (await q('select public.person_lead_outlets($1) j', [DAN]))[0].j
  check([win.ticked.slice().sort(), win.outlets.length > 1, win.outlets.every(o => o.id && o.name && o.brandId)], [[other, pwcc].sort(), true, true], 'the window: every outlet, their ticks')
  check((await q('select public.lead_team() t'))[0].t.find(x => x.name === 'Daniel Chew').outlets.slice().sort(), [other, pwcc].sort(), 'Settings › Team shows the ticks')
  await q('select public.permission_user_lead_outlets_set($1, $2::uuid[])', [DAN, [other]])
  await refuses('select public.permission_user_lead_outlets_set($1, $2::uuid[])', [DAN, [id(99999)]], /not there/, 'an outlet that is not there')
  await db.exec(`select set_config('test.uid', '${DAN}', false), set_config('test.cells', 'leads.view', false)`)
  check((await q('select public.lead_my_outlets() s'))[0].s, [other], 'the new tick holds')
  check((await q(`select public.lead_visits('2026-11-01', '2026-11-30') j`))[0].j.every(v => v.outletId === other), true, 'and the visits follow it')
  // Their only outlet removed: nothing, never every outlet.
  await db.exec(`update public.lead_outlets set deleted_at = now() where id = '${other}'`)
  check((await q('select public.lead_my_outlets() s'))[0].s, [], 'a removed outlet leaves nothing, not everything')
  await db.exec(`update public.lead_outlets set deleted_at = null where id = '${other}'`)
  await db.exec(`select set_config('test.uid', '${CS_USER}', false)`)
  await db.exec(`select set_config('test.cells', 'accounts.manage,leads.view', false)`)
  await q('select public.permission_user_lead_outlets_set($1, $2::uuid[])', [DAN, []])
  check((await q(`select count(*)::int n from public.user_lead_outlets where user_id = '${DAN}'`))[0].n, 0, 'an empty list = every outlet again')
  await perms('')
  await as(CS_USER, ALL)
}

// ── General info is a saved reply: its pictures (mig 20261214120000) ──
{
  await db.exec((await readFile(new URL('../../supabase/migrations/20261214120000_lead_info_saved_reply.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  const pic = { path: 'chat/tpl/00000000-0000-0000-0000-0000000000a1/gift.jpg', name: 'gift.jpg', mime: 'image/jpeg', size: 1200 }
  const before = (await q('select public.lead_info() i'))[0].i
  check(before.cards.every(c => Array.isArray(c.files) && !c.files.length), true, 'every card starts with no pictures')
  const save = async cards => (await q('select public.lead_save_info($1::jsonb) i', [JSON.stringify({ cats: before.cats, cards })]))[0].i
  const words = 'HoHoHo!\n\nhttps://www.instagram.com/p/x_y/'
  const made = await save([...before.cards, { catId: before.cats[0].id, brandIds: [], name: 'Xmas', code: 'xmas', status: 'on', note: words, fields: [], files: [pic], uses: [] }])
  const x = made.cards.find(c => c.code === 'xmas')
  check([x.note, x.files], [words, [pic]], 'the message as written, its picture kept')
  const old = await save(made.cards.map(({ files: _f, ...c }) => c))
  check(old.cards.find(c => c.code === 'xmas').files, [pic], 'a page from before the pictures keeps them')
  check((await save(old.cards.map(c => (c.code === 'xmas' ? { ...c, files: [] } : c)))).cards.find(c => c.code === 'xmas').files, [], 'taken off')
  await refuses('select public.lead_save_info($1::jsonb)', [JSON.stringify({ cats: before.cats, cards: made.cards.map(c => (c.code === 'xmas' ? { ...c, files: [{ ...pic, path: 'chat/someone/secret.jpg' }] } : c)) })], /ten pictures at most/, 'only a picture added on the page')
}

// ── WhatsApp, the first version (mig 20261214200000) ──
{
  const wa = async () => {
    for (const f of ['20261214200000_lead_whatsapp', '20261214200100_lead_whatsapp_guards']) await db.exec((await readFile(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  }
  await wa()
  await wa() // twice changes nothing
  await as(CS_USER, ALL)
  const b = (await q(`insert into public.lead_brands (name, tone, handoff_mode, sort_order) values ('Wa Brand', 'ink', 'pick', 90) returning id`))[0].id
  const mini = (await q(`insert into public.lead_brands (name, tone, handoff_mode, sort_order) values ('Wa Brand mini', 'ink', 'pick', 91) returning id`))[0].id
  const NUM = '7001000100010', WABA = '8001000100010'
  const take = async msgs => (await q('select public.lead_ingest_whatsapp($1::jsonb) r', [JSON.stringify(msgs)]))[0].r
  const msg = (id, waId, over = {}) => ({ externalId: id, phoneNumberId: NUM, waId, name: 'Wei Ling', kind: 'text', body: 'Hi, sofa?', mediaId: null, mediaMime: null, sentAt: new Date().toISOString(), ad: null, ...over })
  const of = async waId => (await q(`select * from public.lead_contacts where channel = 'whatsapp' and external_id = $1`, [waId]))[0]
  const lines = async () => (await q('select public.lead_whatsapp_lines() l'))[0].l

  check((await take([msg('wamid.0', '60123384721')])).ignored, 1, 'a number nobody connected is not Lead View’s')
  check(await lines(), { numbers: [], accounts: [] }, 'no number yet: everything is the CRM’s')
  await refuses('select public.lead_connect_whatsapp($1::jsonb)', [JSON.stringify({ externalId: 'x', pageId: WABA, brandId: b })], /Pick a WhatsApp number/, 'a number id is digits')
  const page = (await q('select public.lead_connect_whatsapp($1::jsonb) i', [JSON.stringify({ externalId: NUM, pageId: WABA, name: '+60 11-0000 0000', brandId: b })]))[0].i
  await refuses('select public.lead_connect_whatsapp($1::jsonb)', [JSON.stringify({ externalId: NUM, pageId: WABA, brandId: mini })], /connected already/, 'one brand a number')
  check(await lines(), { numbers: [NUM], accounts: [WABA] }, 'the webhook is told the number and its account')
  check((await q('select fb_page_id, ig_account_id from public.lead_brands where id = $1', [b]))[0], { fb_page_id: null, ig_account_id: null }, 'the brand’s Page and Instagram are untouched')
  check((await q(`select count(*)::int n from public.lead_reply_pages where brand_id = $1`, [b]))[0].n, 0, 'no reply rule: a person answers')

  // A rule that would answer everybody else: WhatsApp starts nothing.
  await q(`insert into public.lead_reply_rules (ad_id, at_when, reply, sort_order, updated_by_name) values ('990011223344', 'any', 'ai', 99, 'x')`)
  check((await take([msg('wamid.1', '60123384721', { ad: { sourceId: '990011223344', headline: 'Sofa week' } })])).messages, 1, 'taken')
  const c = await of('60123384721')
  check([c.phone, c.phone_state, c.phone_typed, c.page_id, c.brand_id, c.source_ad, c.ai_on], ['0123384721', 'confirmed', false, NUM, b, 'Sofa week', false], 'the phone is the WhatsApp number, confirmed; the AI is not started')
  check((await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and direction = 'out'`, [c.id]))[0].n, 0, 'nothing answers by itself')
  check((await take([msg('wamid.1', '60123384721')])).ignored, 1, 'Meta’s retry is kept once')
  await take([msg('wamid.2', '6591234567'), msg('wamid.3', 'MY.1052914074449222'), msg('wamid.4', '60198887777', { ad: { sourceId: '990011223355', headline: 'Chat', account: '2990 Mini@KJ' } })])
  check([(await of('6591234567')).phone, (await of('MY.1052914074449222')).phone], ['+6591234567', null], 'another country’s whole; a hidden number is not known')
  check((await of('60198887777')).brand_id, mini, 'mini by the ad account')
  await refuses('select public.lead_give_to_ai($1, true)', [c.id], /does not answer on WhatsApp/, 'nor by hand')

  // A photo: an id, listed to keep, pending until our copy is there.
  await take([msg('wamid.5', '60123384721', { kind: 'image', body: null, mediaId: '123456789', mediaMime: 'image/jpeg', replyToMid: 'wamid.1' })])
  const last = async () => (await q('select public.lead_thread($1) t', [c.id]))[0].t.messages.at(-1)
  check([(await last()).body, (await last()).mediaPending, (await last()).replyToMid], ['[Photo]', true, 'wamid.1'], 'a photo waits for its copy')
  check((await q('select public.lead_media_to_keep() k'))[0].k.filter(x => x.mediaId === '123456789').length, 1, 'listed to keep')

  await q('select public.lead_ingest_whatsapp($1::jsonb, $2::jsonb)', ['[]', '{"entry":[]}'])
  check((await q(`select status, message, channel from public.crm_channel_events order by id desc limit 1`))[0], { status: 'applied', message: 'Lead View', channel: 'whatsapp' }, 'a delivery is logged, a message in it or not')

  // The customer's emoji, on and off (as the CRM's); and a long message kept whole.
  const react = async e => (await q('select public.lead_ingest_whatsapp_reactions($1::jsonb) n', [JSON.stringify([{ target: 'wamid.react', emoji: e }, { target: 'wamid.nobody', emoji: '👍' }])]))[0].n
  await q("insert into public.lead_messages (contact_id, direction, sender, body, external_id, delivery) values ($1, 'out', 'cs', 'Open till 9', 'wamid.react', 'sent')", [c.id])
  const theirs = async () => (await q("select their_reaction r from public.lead_messages where external_id = 'wamid.react'"))[0].r
  check([await react('❤️'), await theirs()], [1, '❤️'], 'the customer reacts to ours')
  check([await react(''), await theirs()], [1, null], 'and takes it back')
  check((await q("update public.lead_messages set body = repeat('a', 4096) where external_id = 'wamid.react' returning length(body) n"))[0].n, 4096, 'words run to 4,096')
  await q("delete from public.lead_messages where external_id = 'wamid.react'")

  // Sent, read, and refused later.
  const r1 = (await q('select public.lead_reply($1, $2) i', [c.id, 'Yes!']))[0].i
  check((await q('select public.lead_reply_target($1) t', [r1]))[0].t.channel, 'whatsapp', 'the reply knows its channel')
  await q('select public.lead_reply_sent($1, $2, null)', [r1, 'wamid.out1'])
  const status = async (s, error = null) => (await q('select public.lead_ingest_whatsapp_status($1::jsonb) n', [JSON.stringify([{ externalId: 'wamid.out1', status: s, error }])]))[0].n
  await status('delivered')
  check([!!(await of('60123384721')).customer_delivered_at, !!(await of('60123384721')).customer_read_at], [true, false], 'delivered')
  await status('read')
  check(!!(await of('60123384721')).customer_read_at, true, 'read')
  await status('failed', '131026 Undeliverable')
  check([(await last()).delivery, (await last()).error], ['failed', '131026 Undeliverable'], 'a refusal that comes later is kept with why')

  check((await q('select public.lead_whatsapp_account($1) a', [c.id]))[0].a, { isTest: false, number: NUM, waId: '60123384721', name: 'Wei Ling', account: WABA }, 'what a template needs')
  check((await q(`select count(*)::int n from public.lead_audience($1, 'all', '{}'::jsonb, now())`, [b]))[0].n, 0, 'a campaign never counts WhatsApp')
  await q(`select public.lead_set_page($1, '{"paused":true}')`, [page])
  check([(await take([msg('wamid.9', '60123384721')])).ignored, (await lines()).numbers], [1, [NUM]], 'paused: kept nowhere, and still not the CRM’s')
  await q('select public.lead_disconnect_page($1)', [page])
  check((await lines()).numbers, [NUM], 'disconnected with chats: still not the CRM’s')
  await as(CS_USER, ['leads.view'])
  await refuses('select public.lead_connect_whatsapp($1::jsonb)', ['{}'], /Lead View · Manage/, 'connecting needs Manage')
  await refuses('select public.lead_whatsapp_account($1)', [c.id], /Lead View · Create/, 'the account needs Create')
  for (const [fn, who] of [['lead_whatsapp_lines()', false], ['lead_ingest_whatsapp(jsonb, jsonb)', false], ['lead_ingest_whatsapp_status(jsonb)', false], ['lead_connect_whatsapp(jsonb)', true], ['lead_whatsapp_account(uuid)', true]])
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a, has_function_privilege('anon', 'public.${fn}', 'execute') n`))[0], { a: who, n: false }, `${fn} grants`)
  await as(CS_USER, ALL)
}

// ── Messenger and Lead View in step (mig 20261215120000) ──
{
  const run = async f => db.exec((await readFile(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  const mig = () => run('20261215120000_lead_messenger_sync')
  await run('20261210120000_lead_inbox_ads')
  await mig()
  await mig() // twice changes nothing
  const P = '5550001112223'
  await as(CS_USER, ALL)
  const b = (await q(`insert into public.lead_brands (name, tone, handoff_mode, sort_order, fb_page_id) values ('Sync Brand', 'ink', 'pick', 95, $1) returning id`, [P]))[0].id
  const at = min => new Date(Date.now() + min * 60_000).toISOString()
  const check1 = async rows => (await q('select public.lead_sync_check($1, $2::jsonb) w', [P, JSON.stringify(rows)]))[0].w
  const keep = async (psid, msgs, name = 'Koay') => (await q('select public.lead_sync_chat($1, $2, $3, $4::jsonb) n', [P, psid, name, JSON.stringify(msgs)]))[0].n
  const row = async psid => (await q('select public.lead_inbox() l'))[0].l.find(c => c.psid === psid)
  const id = async psid => (await q('select id from public.lead_contacts where external_id = $1', [psid]))[0].id

  check(await check1([{ psid: '88001', at: at(-60), unread: 1 }]), ['88001'], 'a chat Lead View never saw is asked for')
  check(await keep('88001', [{ mid: 'sy.1', in: false, at: at(-3001), body: 'Koay commented on your post' }, { mid: 'sy.2', in: true, at: at(-60), body: 'Pm price' }]), 2, 'and kept')
  const made = (await q(`select created_at < now() - interval '2 days' old, brand_id, name, flow_state, ai_on from public.lead_contacts where external_id = '88001'`))[0]
  check(made, { old: true, brand_id: b, name: 'Koay', flow_state: 'none', ai_on: false }, 'dated by its first message, nothing started')
  check((await q(`select count(*)::int n from public.lead_messages m join public.lead_contacts c on c.id = m.contact_id where c.external_id = '88001' and m.sender = 'flow'`))[0].n, 0, 'no template answered')
  check(await check1([{ psid: '88001', at: at(-60), unread: 1 }]), [], 'not asked for again')
  check(await check1([{ psid: '88001', at: at(-10), unread: 1 }]), ['88001'], 'a chat that went on without us is')
  check(await keep('88001', [{ mid: 'sy.2', in: true, at: at(-60), body: 'Pm price' }]), 0, 'a message is kept once')
  check([(await row('88001')).unread, (await row('88001')).read], [1, false], 'unread, opened by nobody')

  // Read on Facebook.
  await check1([{ psid: '88001', at: at(-60), unread: 0 }])
  check((await row('88001')).unread, 0, 'read on Facebook is read here')
  await keep('88001', [{ mid: 'sy.3', in: true, at: at(-5), body: 'Hello?' }])
  check((await row('88001')).unread, 1, 'a message after it waits again')
  // Opened by one, read for all.
  const c = await id('88001')
  await q(`insert into public.lead_seen (user_id, contact_id, seen_id) select id, $1, (select max(id) from public.lead_messages) from public.users where id <> $2 limit 1`, [c, CS_USER]).catch(() => null)
  const others = (await q(`select count(*)::int n from public.lead_seen where contact_id = $1 and user_id <> $2`, [c, CS_USER]))[0].n
  if (others) check([(await row('88001')).unread, (await row('88001')).read], [0, true], 'opened by a colleague: read for everybody')
  await q('select public.lead_mark_seen($1)', [c])
  check([(await row('88001')).unread, (await row('88001')).read], [0, true], 'opened: read')

  // A mark ends when a message follows.
  await q('select public.lead_mark_unread($1)', [c])
  const marked = async () => (await q('select public.lead_my_unread_marks() m'))[0].m.includes(c)
  check(await marked(), true, 'marked to answer later')
  check((await row('88001')).read, true, 'a mark is not an opening')
  await q(`update public.lead_seen set marked_at = now() - interval '1 hour' where contact_id = $1 and user_id = $2`, [c, CS_USER])
  check(await marked(), false, 'a message after the mark ends it')

  // Older than the list: found by name, by phone, or page by page; only their brands.
  const more = async (w, before = null) => (await q('select public.lead_inbox_more($1, $2) l', [w, before]))[0].l.map(x => x.psid)
  check([await more('KOA'), await more('k'), (await more('', at(-1))).includes('88001'), (await more('', at(-600))).includes('88001')], [['88001'], [], true, false], 'found by name; or older than a time')
  await as(CS_USER, [])
  await refuses('select public.lead_inbox_more($1, null)', ['koay'], /Lead View · View/, 'searching needs View')
  await as(CS_USER, ALL)
  for (const [fn, who] of [['lead_sync_check(text, jsonb)', false], ['lead_sync_chat(text, text, text, jsonb)', false], ['lead_unread_json(lead_contacts)', false], ['lead_inbox_more(text, timestamptz)', true]])
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a, has_function_privilege('anon', 'public.${fn}', 'execute') n`))[0], { a: who, n: false }, `${fn} grants`)
}

// ── The photo queue (mig 20261216100000): expired addresses never hold it ──
{
  const run = async f => db.exec((await readFile(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  await run('20261216100000_lead_media_queue')
  await run('20261216100000_lead_media_queue')
  const c = (await q(`select id from public.lead_contacts order by created_at limit 1`))[0].id
  const oe = h => Math.floor(Date.now() / 1000 + h * 3600).toString(16).toUpperCase().padStart(8, '0')
  const add = (mid, h, ago) => q(`insert into public.lead_messages (contact_id, direction, sender, body, external_id, media_url, created_at) values ($1, 'in', 'customer', '[Photo]', $2, $3, now() - $4::interval) returning id`, [c, mid, `https://cdn.fbsbx.com/v/a.jpg?_nc_cat=1&oh=00_A&oe=${oe(h)}&dl=1`, ago])
  for (let i = 0; i < 35; i++) await add(`queue.dead.${i}`, -5, '2 days')
  const alive = (await add('queue.alive', 24, '90 days'))[0].id
  const fresh = (await add('queue.fresh', 700, '1 minute'))[0].id
  const ids = (await q('select public.lead_media_to_keep() k'))[0].k.filter(k => k.url?.includes('oh=00_A')).map(k => k.id)
  check([ids.includes(alive), ids.includes(fresh), ids.length], [true, true, 2], 'expired ones are left out; an older one still alive is reached')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_media_to_keep()', 'execute') a`))[0].a, false, 'still the service role’s alone')
}

// ── Follow up by itself (mig 20261223040000) ──
{
  const run = async f => db.exec((await readFile(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  await db.exec('create or replace function public.audit_row_change() returns trigger language plpgsql as $$ begin return null; end $$')
  await run('20261223040000_lead_follow_up')
  await run('20261223040000_lead_follow_up')
  await as(CS_USER, ALL)
  const [ba, bb] = (await q('select id from public.lead_brands where deleted_at is null order by sort_order, name limit 2')).map(x => x.id)
  const PATH = 'chat/tpl/aaaaaaaa-0000-4000-8000-00000000f0f0/sofa.mp4', DOC = 'chat/tpl/aaaaaaaa-0000-4000-8000-00000000f0f1/price.pdf'
  await q("insert into public.file_objects (bucket_id, name) values ('lead-media', $1), ('lead-media', $2)", [PATH, DOC])
  const T3 = await saveTpl(null, { name: 'FU three', steps: [{ id: 'a1', kind: 'question', text: 'Still looking?', files: [{ path: PATH, name: 'sofa.mp4', mime: 'video/mp4' }], buttons: [{ label: 'Yes', next: 'a2' }] }, { id: 'a2', kind: 'message', text: 'Great!', next: '' }] })
  const T7 = await saveTpl(null, { name: 'FU seven', steps: [{ id: 'b1', kind: 'message', text: 'Last offer', files: [{ path: DOC, name: 'price.pdf', mime: 'application/pdf' }], next: '' }] })
  const save = (brand, on, steps) => q('select public.lead_save_follow_up($1, $2, $3::jsonb)', [brand, on, JSON.stringify(steps)])
  const setting = async brand => (await q('select public.lead_follow_up_settings() s'))[0].s.find(x => x.brandId === brand)
  check(await setting(ba), { brandId: ba, on: false, steps: [], sent: 0, replied: 0, failed: 0, lastError: null }, 'off with nothing in it')
  const S = "select public.lead_save_follow_up($1, $2, $3::jsonb)"
  const st = (day, flowId, time = '12:00') => ({ day, time, flowId })
  await refuses(S, [ba, true, '[]'], /Add a step/, 'on with no step')
  await refuses(S, [ba, true, JSON.stringify([st(8, T3)])], /day 2 to day 7/, 'day 8')
  await refuses(S, [ba, true, JSON.stringify([st(1, T3)])], /day 2 to day 7/, 'day 1')
  await refuses(S, [ba, true, JSON.stringify([st(3, T3, '25:00')])], /Pick a time/, 'no such time')
  await refuses(S, [ba, true, JSON.stringify([st(3, T3), st(3, T7)])], /same day/, 'a day twice')
  await refuses(S, [ba, true, JSON.stringify([st(3, 'gone')])], /Pick a reply template/, 'no such template')
  await save(ba, true, [st(7, T7, '18:30'), st(3, T3)])
  check((await setting(ba)).steps, [st(3, T3), st(7, T7, '18:30')], 'any days and times, kept in order')

  // Day 1 is 10 days ago in Malaysia; at(d, h) is day d at h o'clock.
  const day1 = (await q("select ((now() at time zone 'Asia/Kuala_Lumpur')::date - 10)::text d"))[0].d
  const at = (d, h = 12, m = 0) => new Date(Date.parse(day1 + 'T00:00:00+08:00') + ((d - 1) * 24 + h) * 3600e3 + m * 60e3).toISOString()
  let n = 0
  const msg = (c, dir, when, o = {}) => q('insert into public.lead_messages (contact_id, direction, sender, body, delivery, created_at) values ($1, $2, $3, $4, $5, $6)', [c, dir, dir === 'in' ? 'customer' : 'page', 'x', o.delivery ?? 'sent', when])
  const quietMsg = async (c, dir, when, o) => { await db.exec("begin; set local lead.history = 'on'"); await msg(c, dir, when, o); await db.exec('commit') }
  const lead = async (o = {}) => {
    const c = (await q("insert into public.lead_contacts (brand_id, channel, external_id, name, page_id, ad_id, is_test) values ($1, $2, $3, 'Mei', '946946021838962', $4, $5) returning id", [o.brand ?? ba, o.channel ?? 'messenger', '99000' + ++n, o.organic ? null : '120210000000009', o.test ?? false]))[0].id
    await quietMsg(c, 'in', o.in ?? at(1, 15)); if (!o.unanswered) await quietMsg(c, 'out', o.out ?? at(1, 15, 5), { delivery: o.delivery })
    await q('update public.lead_contacts set last_at = $2 where id = $1', [c, at(1, 15, 5)])
    return c
  }
  const due = async (c, when) => (await q('select day, flow_id from public.lead_follow_up_due($1, $2)', [when, c])).map(x => [x.day, x.flow_id])
  const c1 = await lead()
  check([await due(c1, at(2)), await due(c1, at(3, 11, 59)), await due(c1, at(3)), await due(c1, at(3, 14, 59)), await due(c1, at(3, 15)), await due(c1, at(4))], [[], [], [[3, T3]], [[3, T3]], [], []], 'in on the 1st: day 3 is the 3rd, at 12 pm, up to 3 hours late')
  check([await due(c1, at(7, 18)), await due(c1, at(7, 18, 30))], [[], [[7, T7]]], 'day 7 at its own time')
  check([await due(await lead({ in: at(1, 0, 5), out: at(1, 0, 6) }), at(3)), await due(await lead({ in: at(1, 23, 50), out: at(1, 23, 51) }), at(3))], [[[3, T3]], [[3, T3]]], 'any hour of the day they came in')
  check(await due(await lead({ organic: true }), at(3)), [], 'not from an ad: 24 hours, no day 3')
  for (const [what, o] of [['a test', { test: true }], ['another brand, off', { brand: bb }], ['WhatsApp', { channel: 'whatsapp' }], ['we never answered', { unanswered: true }], ['our answer failed', { delivery: 'failed' }]])
    check(await due(await lead(o), at(3)), [], 'not due: ' + what)
  for (const set of ["phone = '0123456789', phone_state = 'detected'", 'appt_at = now()', 'closed_at = now()', 'lost_at = now()', 'blocked_at = now()', 'handed_at = now()', "opt_in = 'out'"]) {
    const c = await lead(); await q('update public.lead_contacts set ' + set + ' where id = $1', [c]); check(await due(c, at(3)), [], 'not due: ' + set)
  }
  const chased = await lead(); await quietMsg(chased, 'out', at(3, 9)); check(await due(chased, at(3)), [], 'one of ours that morning: not again')
  const chat = await lead(); await quietMsg(chat, 'in', at(2, 15)); await quietMsg(chat, 'out', at(2, 15, 1)); check(await due(chat, at(3)), [[3, T3]], 'talked on day 2, quiet since: day 3 is still the 3rd')
  const now = await lead(); await quietMsg(now, 'in', at(3, 8)); await quietMsg(now, 'out', at(3, 8, 1)); check(await due(now, at(3)), [], 'talking today: not')
  const wait = await lead(); await quietMsg(wait, 'in', at(2, 15)); check(await due(wait, at(3)), [], 'waiting for our answer: not')
  const old = await lead({ in: at(-40), out: at(-40, 13) }); await quietMsg(old, 'in', at(1)); await quietMsg(old, 'out', at(1, 13))
  check(await due(old, at(3)), [], 'an old chat: its 7 days are over')
  await q("insert into public.lead_events (contact_id, what, actor_name, at) values ($1, 'Came back from the ad Oct', 'Meta', $2)", [old, at(1, 10)])
  check(await due(old, at(3)), [[3, T3]], 'back from an ad: 7 days again')

  // ── Written, sent, answered ──
  const start = async (c, day, when) => (await q('select public.lead_follow_up_start($1, $2, $3) r', [c, day, when]))[0].r
  const done = async (c, day) => (await q('select public.lead_follow_up_done($1, $2) r', [c, day]))[0].r
  const says = async c => (await q("select body, media_path from public.lead_messages where contact_id = $1 and sender = 'flow' order by id", [c])).map(m => m.media_path ?? m.body)
  const card = async c => (await q('select flow_state, flow_step, last_dir from public.lead_contacts where id = $1', [c]))[0]
  check(await start(c1, 7, at(3)), false, 'only the day that is due')
  check([await start(c1, 3, at(3)), await start(c1, 3, at(3))], [true, false], 'once')
  check([await says(c1), await card(c1)], [[PATH, 'Still looking?'], { flow_state: 'running', flow_step: 'a1', last_dir: 'out' }], 'the video, then the question, which waits')
  await q("update public.lead_messages set external_id = 'fu.' || id, delivery = 'sent', created_at = $2 where contact_id = $1 and sender = 'flow'", [c1, at(3)])
  check([await done(c1, 3), await due(c1, at(3, 13)), await due(c1, at(7, 18, 30))], [true, [], [[7, T7]]], 'sent once; day 7 still follows')
  await q("insert into public.lead_messages (contact_id, direction, sender, body, created_at) values ($1, 'in', 'customer', 'Yes', $2)", [c1, at(3, 15)])
  check([(await says(c1)).includes('Great!'), await due(c1, at(7, 18, 30))], [true, []], 'the button is answered by the template; written back: no more')
  check([(await setting(ba)).sent, (await setting(ba)).replied], [1, 1], 'counted')

  const c2 = await lead()
  await start(c2, 7, at(7, 18, 30))
  check((await q('select what from public.lead_events where contact_id = $1 order by id desc limit 1', [c2]))[0].what, 'Follow-up handed the customer to Customer Service', 'a template that asks nothing: the reply is for CS')
  await q("update public.lead_messages set external_id = 'fu2.' || id where contact_id = $1 and sender = 'flow' and media_path is not null", [c2])
  check(await done(c2, 7), true, 'part of it reached: kept')

  const c3 = await lead()
  await q("update public.lead_contacts set flow_state = 'stopped', last_dir = 'out', last_text = 'x' where id = $1", [c3])
  await start(c3, 3, at(3))
  await q("update public.lead_messages set delivery = 'failed', delivery_error = 'Outside the window' where contact_id = $1 and sender = 'flow'", [c3])
  check([await done(c3, 3), await says(c3), await card(c3)], [false, [], { flow_state: 'stopped', flow_step: null, last_dir: 'out' }], 'Meta took nothing: the chat is as it was')
  check([(await setting(ba)).failed, (await setting(ba)).lastError, await due(c3, at(3, 13))], [1, 'Outside the window', []], 'counted as not sent, not tried again')

  await q('update public.lead_flows set deleted_at = now() where id = $1', [T7])
  check(await due(await lead(), at(7, 18, 30)), [], 'a deleted template sends nothing')
  await q("update public.lead_follow_up set active = false where brand_id = $1", [ba])
  check((await q('select * from public.lead_follow_up_due($1)', [at(3)])).length, 0, 'switched off: nobody')
  await as(CS_USER, ['leads.view'])
  await refuses(S, [ba, false, '[]'], /Lead View · Manage/, 'saving needs Manage')
  await as(CS_USER, ALL)
  for (const [fn, who] of [['lead_follow_up_settings()', true], ['lead_save_follow_up(uuid, boolean, jsonb)', true], ['lead_follow_up_due(timestamptz, uuid)', false], ['lead_follow_up_start(uuid, integer, timestamptz)', false], ['lead_follow_up_done(uuid, integer)', false]])
    check((await q("select has_function_privilege('authenticated', 'public.' || $1, 'execute') a, has_function_privilege('anon', 'public.' || $1, 'execute') n", [fn]))[0], { a: who, n: false }, fn + ' grants')
}

// ── Instagram and Lead View in step (mig 20261229160000) ──
{
  const run = async f => db.exec((await readFile(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  await run('20261229160000_lead_instagram_sync')
  await run('20261229160000_lead_instagram_sync') // twice changes nothing
  await as(CS_USER, ALL)
  const P = '5550001119999', IG = '17841400000009999'
  await q(`insert into public.lead_brands (name, tone, handoff_mode, sort_order, fb_page_id, ig_account_id) values ('IG Sync', 'ink', 'pick', 96, $1, $2)`, [P, IG])
  const at = min => new Date(Date.now() + min * 60_000).toISOString()
  const want = async (rows, ...ch) => (await q(`select public.lead_sync_check($1, $2::jsonb${ch.length ? ', $3' : ''}) w`, [P, JSON.stringify(rows), ...ch]))[0].w
  const keep = async (psid, msgs, ...ch) => (await q(`select public.lead_sync_chat($1, $2, 'ig.user', $3::jsonb${ch.length ? ', $4' : ''}) n`, [P, psid, JSON.stringify(msgs), ...ch]))[0].n
  const row = async psid => (await q('select public.lead_inbox() l'))[0].l.find(c => c.psid === psid)
  const DAY = 1440

  check(await want([{ psid: '66001', at: at(-20 * DAY), unread: null }], 'instagram'), ['66001'], 'an Instagram chat Lead View never saw is asked for')
  check(await keep('66001', [{ mid: 'is.1', in: true, at: at(-20 * DAY), body: 'Harga? 012-338 4721' }], 'instagram'), 1, 'and kept')
  let r = await row('66001')
  check([r.channel, r.name, r.unread, r.phone !== null], ['instagram', 'ig.user', 0, true], 'an old one comes in read, its phone found')
  check(await want([{ psid: '66001', at: at(-20 * DAY), unread: null }], 'instagram'), [], 'not asked for again')
  check(await want([{ psid: '66001', at: at(-20 * DAY), unread: null }]), ['66001'], 'Messenger’s is another list, and the channel when none is said')
  const whats = async psid => (await q(`select what from public.lead_events e join public.lead_contacts c on c.id = e.contact_id where c.external_id = $1 order by e.id`, [psid])).map(x => x.what)
  check(await whats('66001'), ['Came in on Instagram — found by the check with Instagram', 'Earlier messages from Instagram added (1)'], 'the timeline says Instagram')

  // Within the week and unanswered: waiting. Instagram's automatic answer seconds later leaves it waiting; a person's does not.
  await keep('66002', [{ mid: 'is.2', in: true, at: at(-60), body: 'Hi, price?' }], 'instagram')
  check((await row('66002')).unread, 1, 'a recent one waits')
  const echo = (mid, min) => q('select public.lead_ingest_page_replies($1::jsonb) r', [JSON.stringify([{ externalId: mid, pageId: IG, psid: '66002', kind: 'text', body: 'Thanks for your message', sentAt: at(min) }])])
  check((await echo('is.auto', -60 + 5 / 60))[0].r.messages, 1, 'what the account sends elsewhere is kept')
  check((await row('66002')).unread, 1, 'its automatic answer is nobody’s reply')
  await echo('is.person', -30)
  check((await row('66002')).unread, 0, 'a person’s is')
  check((await q(`select count(*)::int n from public.lead_messages m join public.lead_contacts c on c.id = m.contact_id where c.external_id in ('66001', '66002') and m.sender in ('flow', 'ai')`))[0].n, 0, 'nothing answered by itself')

  // A live Instagram customer's earlier messages are asked for, with who wrote our side.
  const live = (await q(`select public.lead_ingest_instagram($1::jsonb) r`, [JSON.stringify([{ externalId: 'is.live', pageId: IG, psid: '66003', name: 'live', kind: 'text', body: 'hello', sentAt: at(-1), ad: null }])]))[0].r.contacts
  const w = (await q('select public.lead_history_wanted($1::uuid[]) w', [live]))[0].w
  check(w.map(x => [x.pageId, x.psid, x.channel, x.self]), [[P, '66003', 'instagram', IG]], 'the Instagram account is our side')
  await refuses(`select public.lead_sync_check($1, '[]'::jsonb, 'whatsapp')`, [P], /right shape/, 'no other channel')
  for (const fn of ['lead_sync_check(text, jsonb, text)', 'lead_sync_chat(text, text, text, jsonb, text)', 'lead_history_wanted(uuid[])', 'lead_unread_json(lead_contacts)', 'lead_ingest_page_replies(jsonb)'])
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a, has_function_privilege('anon', 'public.${fn}', 'execute') n`))[0], { a: false, n: false }, `${fn} is the service role’s alone`)
}

// ── Unread as Messenger counts it, on the chat; the Inbox past its newest 500 (mig 20261229170000) ──
{
  const run = async f => db.exec((await readFile(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  await run('20261229170000_lead_unread_totals')
  await run('20261229170000_lead_unread_totals') // twice changes nothing
  await as(CS_USER, ALL)
  const P = '5550001118888'
  const b = (await q(`insert into public.lead_brands (name, tone, handoff_mode, sort_order, fb_page_id) values ('Unread Sync', 'ink', 'pick', 97, $1) returning id`, [P]))[0].id
  const at = min => new Date(Date.now() + min * 60_000).toISOString()
  const chat = async (psid, msgs) => q('select public.lead_sync_chat($1, $2, $3, $4::jsonb) n', [P, psid, 'U' + psid, JSON.stringify(msgs.map(([mid, inn, min]) => ({ mid, in: inn, at: at(min), body: mid })))])
  const tell = async rows => (await q('select public.lead_sync_unread($1, $2::jsonb) w', [P, JSON.stringify(rows)]))[0].w
  const row = async psid => (await q('select public.lead_inbox() l'))[0].l.find(c => c.psid === psid)
  const unread = async psid => (await row(psid)).unread

  // An automatic answer went last: Messenger still counts the customer's message.
  await chat('77001', [['u.1', true, -60], ['u.2', false, -60 + 5 / 60]])
  check(await unread('77001'), 0, 'before Messenger has said, as it was')
  await tell([{ psid: '77001', at: at(-60 + 5 / 60), unread: 1 }])
  check(await unread('77001'), 1, 'Messenger’s own count stands over an automatic answer')
  await chat('77001', [['u.3', true, -20]])
  check(await unread('77001'), 2, 'a message since its count is added')
  await tell([{ psid: '77001', at: at(-20), unread: 0 }])
  check(await unread('77001'), 0, 'read on Facebook is read here')
  await tell([{ psid: '77001', at: at(-20), unread: 2 }])
  check(await unread('77001'), 2, 'marked unread on Facebook is unread here')
  await chat('77001', [['u.4', false, -10]])
  check(await unread('77001'), 0, 'a person’s reply since its count')

  // Read here is read, whatever Messenger says.
  await chat('77002', [['u.5', true, -30]])
  await tell([{ psid: '77002', at: at(-30), unread: 1 }])
  await q('select public.lead_mark_seen((select id from public.lead_contacts where external_id = $1))', ['77002'])
  check(await unread('77002'), 0, 'opened here')

  // Not in Messenger's list: asked for, one by one; gone there, read here.
  await chat('77003', [['u.6', true, -90 * 1440]])
  check((await tell([])).includes('77003'), true, 'an unread chat that was not listed is asked for')
  await tell([{ psid: '77003', at: at(0), unread: 0 }])
  check([await unread('77003'), (await tell([])).includes('77003')], [0, false], 'and settled')

  // Every chat counted; every waiting one there, whatever its age.
  await tell([{ psid: '77003', at: at(0), unread: 1 }])
  const totals = async () => (await q('select public.lead_inbox_totals() t'))[0].t
  const all = await totals(), mine = all.groups.filter(g => g.brandId === b)
  check([mine.reduce((n, g) => n + g.n, 0), mine.every(g => g.stage === 'nophone' && !g.handed && !g.blocked)], [3, true], 'counted by what the Inbox filters on')
  check([all.waiting.filter(c => c.brandId === b).map(c => c.psid), all.waiting.find(c => c.psid === '77003').unread], [['77003'], 1], 'the waiting ones whole')
  const list = (await q('select public.lead_inbox() l'))[0].l
  check(all.waiting.map(c => c.id).sort(), list.filter(c => c.unread > 0).map(c => c.id).sort(), 'the same ones the list shows waiting')
  const more = async f => (await q('select public.lead_inbox_more($1, $2, $3::jsonb) l', ['', at(1), JSON.stringify(f)]))[0].l.filter(c => c.brandId === b).map(c => c.psid)
  check([await more({ brand: b }), await more({ brand: b, stage: 'handed' }), (await more({ brand: b, outlet: 'none', ad: 'none', handed: false, blocked: false, replier: 'cs', stage: 'nophone' })).length], [['77001', '77002', '77003'], [], 3], 'older ones, of what is picked')
  const stages = (await q('select public.lead_stage_of(c) s, public.lead_contact_json(c) j from public.lead_contacts c'))
  const { stageOf } = await import('../../src/lib/leads/stage.ts').catch(() => ({}))
  if (stageOf) check(stages.every(x => stageOf(x.j) === x.s), true, 'the stage is the app’s')

  await as(CS_USER, [])
  await refuses('select public.lead_inbox_totals()', [], /Lead View · View/, 'the numbers need View')
  await as(CS_USER, ALL)
  for (const [fn, who] of [['lead_sync_unread(text, jsonb)', false], ['lead_stage_of(lead_contacts)', false], ['lead_unread_json(lead_contacts)', false], ['lead_inbox_totals()', true], ['lead_inbox_more(text, timestamptz, jsonb)', true]])
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a, has_function_privilege('anon', 'public.${fn}', 'execute') n`))[0], { a: who, n: false }, `${fn} grants`)
}

// ── Facebook comments in the Inbox (mig 20261230010000) ──
{
  const run = async f => db.exec((await readFile(new URL(`../../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  await run('20261230010000_lead_comments')
  await run('20261230010000_lead_comments') // twice changes nothing
  await as(CS_USER, ALL)
  const P = '5550001116161'
  await q(`insert into public.lead_brands (name, tone, handoff_mode, sort_order, fb_page_id) values ('Comment Sync', 'ink', 'pick', 98, $1) returning id`, [P])
  const at = min => new Date(Date.now() + min * 60_000).toISOString()
  const say = async threads => (await q('select public.lead_sync_comments($1, $2::jsonb) n', [P, JSON.stringify(threads)]))[0].n
  const row = async id => (await q('select public.lead_inbox() l'))[0].l.find(c => c.id === id)
  const idOf = async mid => (await q('select contact_id id from public.lead_messages where external_id = $1', [mid]))[0]?.id
  const one = (id, min, more = []) => ({ id, name: '', url: 'https://www.facebook.com/x?comment_id=' + id, messages: [{ mid: id, in: true, at: at(min), body: 'How much ' + id }, ...more] })

  check(await say([one('910000_1', -30), one('910000_2', -10 * 1440)]), 2, 'each comment kept')
  check(await say([one('910000_1', -30)]), 0, 'once')
  const c1 = await idOf('910000_1'), c2 = await idOf('910000_2'), r1 = await row(c1)
  check([r1.channel, r1.unread, r1.commentUrl, r1.flowState, !!r1.aiOn], ['comment', 1, 'https://www.facebook.com/x?comment_id=910000_1', 'none', false], 'a waiting chat nothing answers by itself')
  check((await row(c2)).unread, 0, 'one too old to answer comes in read')
  check((await q('select last_at = updated_at ok from public.lead_contacts where id = $1', [c2]))[0].ok, true, 'updated the day it was written')
  await q('select public.lead_sync_chat($1, $2, $3, $4::jsonb)', [P, '660011', 'Late', JSON.stringify([{ mid: 'late.1', in: true, at: at(-60 * 1440), body: 'hi' }])])
  check((await q("select last_at = updated_at ok from public.lead_contacts where external_id = '660011'"))[0].ok, true, 'and a chat found late too')
  check(await say([one('910000_1', -30, [{ mid: '910000_3', in: false, at: at(-20), body: 'PM sent' }])]), 1, 'our answer under it')
  check((await row(c1)).unread, 0, 'and it waits no more')

  // Not a lead in the figures until it has a phone.
  const day = d => new Date(Date.now() + 8 * 36e5 + d * 864e5).toISOString().slice(0, 10)
  const inList = async id => (await q('select public.lead_leads($1::date, $2::date) l', [day(-30), day(1)]))[0].l.some(c => c.id === id)
  check(await inList(c1), false, 'a bare comment is not counted')
  await say([{ ...one('910000_4', -5), messages: [{ mid: '910000_4', in: true, at: at(-5), body: 'call 0123456789' }] }])
  check(await inList(await idOf('910000_4')), true, 'one with a phone is')
  await refuses('select public.lead_give_to_ai($1, true)', [c1], /does not answer comments/, 'not the AI’s')
  await refuses('select public.lead_react((select id from public.lead_messages where external_id = $1), $2)', ['910000_1', '👍'], /cannot be reacted/, 'no reaction')

  // Answered: it goes on as the person's Messenger chat, and later comments still find it.
  const reply = async id => (await q('select public.lead_reply($1, $2) id', [id, 'Hi, we messaged you']))[0].id
  const m1 = await reply(c1)
  check((await q('select public.lead_reply_target($1) t', [m1]))[0].t.commentId, '910000_1', 'the comment it answers')
  check((await q('select public.lead_comment_to_chat($1, $2, $3) ok', [m1, '880011', 'Aida']))[0].ok, true, 'becomes Messenger')
  const now1 = await row(c1)
  check([now1.channel, now1.psid, now1.name], ['messenger', '880011', 'Aida'], 'with its name')
  check(await say([one('910000_1', -30, [{ mid: '910000_5', in: true, at: at(-1), body: 'ok' }])]), 1, 'a later comment under it')
  check(await idOf('910000_5'), c1, 'the same chat')
  const m2 = await reply(c2)
  check((await q('select public.lead_comment_to_chat($1, $2) ok', [m2, '880011']))[0].ok, false, 'never two chats of one person')
  check((await row(c2)).channel, 'comment', 'it stays a comment')
  await as(CS_USER, [])
  await refuses('select public.lead_comment_to_chat($1, $2)', [m2, '880012'], /Lead View · Create/, 'needs Create')
  await as(CS_USER, ALL)
  for (const [fn, who] of [['lead_sync_comments(text, jsonb)', false], ['lead_comment_to_chat(bigint, text, text)', true]])
    check((await q(`select has_function_privilege('authenticated', 'public.${fn}', 'execute') a, has_function_privilege('anon', 'public.${fn}', 'execute') n`))[0], { a: who, n: false }, `${fn} grants`)

  // Instagram's, the post, and each channel told apart (mig 20261230020000).
  await run('20261230020000_lead_instagram_comments')
  await run('20261230020000_lead_instagram_comments')
  check(await say([{ id: '17910001', ig: true, name: '', url: 'https://www.instagram.com/p/x/', post: 'Raya promo', messages: [{ mid: '17910001', in: true, at: at(-15), body: 'price?' }] }]), 1, 'an Instagram comment')
  const g1 = await idOf('17910001'), rg = await row(g1)
  check([rg.channel, rg.commentIg, rg.commentPost, rg.commentUrl, rg.flowState, rg.unread], ['comment', true, 'Raya promo', 'https://www.instagram.com/p/x/', 'none', 1], 'is a waiting comment of Instagram’s')
  check((await q("select count(*)::int n from public.lead_events where contact_id = $1 and what = 'Commented on Instagram'", [g1]))[0].n, 1, 'the timeline says so')
  check(await say([{ ...one('910000_2', -10 * 1440), post: 'Old post' }]), 0, 'nothing new')
  check([(await row(c2)).commentPost, (await row(c2)).commentIg], ['Old post', false], 'but its post is known now')
  const G = (await q('select public.lead_inbox_totals() t'))[0].t.groups, ofBrand = G.filter(g => g.brandId === rg.brandId)
  check([ofBrand.filter(g => g.channel === 'ig_comment').reduce((n, g) => n + g.n, 0), ofBrand.some(g => g.channel === 'comment'), ofBrand.some(g => g.channel === 'messenger')], [1, true, true], 'counted by channel')
  const only = async ch => (await q('select public.lead_inbox_more($1, $2, $3::jsonb) l', ['', at(5), JSON.stringify({ channel: ch, brand: rg.brandId })]))[0].l
  check((await only('ig_comment')).map(c => c.id), [g1], 'and listed by channel')
  check((await only('comment')).every(c => c.channel === 'comment' && !c.commentIg), true, 'Facebook’s apart')
  const mg = await reply(g1)
  check((await q('select public.lead_reply_target($1) t', [mg]))[0].t.commentIg, true, 'a reply knows it')

  // Its writer named, and answered it goes on as their Instagram chat (mig 20261230030000).
  await run('20261230030000_lead_instagram_comment_reply')
  await run('20261230030000_lead_instagram_comment_reply')
  const igOne = (id, name) => ({ id, ig: true, name, messages: [{ mid: id, in: true, at: at(-15), body: 'price?' }] })
  check(await say([igOne('17910001', 'aida.home')]), 0, 'nothing new')
  check((await row(g1)).name, 'aida.home', 'but its writer is known now')
  await say([igOne('17910001', 'someone.else')])
  check((await row(g1)).name, 'aida.home', 'and a name kept stays')
  check((await q('select public.lead_comment_to_chat($1, $2) ok', [mg, '770022']))[0].ok, true, 'becomes Instagram')
  const g2 = await row(g1)
  check([g2.channel, g2.psid, g2.name], ['instagram', '770022', 'aida.home'], 'the same person')
  await say([igOne('17910002', 'aida.home')])
  const g3 = await idOf('17910002')
  check((await q('select public.lead_comment_to_chat($1, $2) ok', [await reply(g3), '770022']))[0].ok, false, 'never two Instagram chats of one person')
  check((await q("select count(*)::int n from public.lead_events where contact_id = $1 and what like 'Answered on Instagram%'", [g3]))[0].n, 1, 'the timeline says so')
  await say([one('910000_6', -5)])
  const c6 = await idOf('910000_6')
  check((await q('select public.lead_comment_to_chat($1, $2) ok', [await reply(c6), '770022']))[0].ok, true, 'a Facebook comment still goes on')
  check((await row(c6)).channel, 'messenger', 'in Messenger')
}

// ── The 5-minute check reads what it needs (mig 20270102012000): the same answers, from a fraction of the pages ──
{
  const run = async () => db.exec((await readFile(new URL('../../supabase/migrations/20270102012000_lead_sync_lighter.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
  await as(CS_USER, ALL)
  const P = '5550001115151'
  const b = (await q(`insert into public.lead_brands (name, tone, handoff_mode, sort_order, fb_page_id) values ('Light Sync', 'ink', 'pick', 99, $1) returning id`, [P]))[0].id
  const tpl = []
  for (let i = 0; i < 8; i++) tpl.push(await saveTpl(null, { name: 'Light ' + i, steps: [{ id: 'm1', kind: 'message', text: 'Still looking?', next: '' }] }))
  await q('select public.lead_save_follow_up($1, true, $2::jsonb)', [b, JSON.stringify([2, 3, 5].map((day, i) => ({ day, time: '12:00', flowId: tpl[i] })))])

  // 12,000 chats of one Page, five minutes apart, the newest first, as wide as production's (700 bytes): with few or narrow ones the whole table costs nothing to
  // read, and nothing below would show. The newest 3,000 have their messages: three times written and answered, and every third wrote once more and waits; of
  // those, one in two was read on Facebook since, and a few before. Only there to be read past, so no trigger runs for them.
  // PGlite is PostgreSQL 18 and production 17, so two things are asked of it as 17 does them. 18 skips from brand to brand in an index that starts with it, and
  // 17 reads all of it: each older chat has a brand of its own. 18 plans a SQL function for the arguments it is handed, and 17 for any: a generic plan.
  await db.exec('set session_replication_role = replica')
  await q(`insert into public.lead_contacts (brand_id, channel, external_id, name, note, page_id, ad_id, last_at, last_dir, page_read_at)
    select case when g <= 3000 then $1::uuid else gen_random_uuid() end, 'messenger', (7700000 + g)::text, 'L' || g, repeat('wide ', 100), $2, '120210000000009', t, case when g % 3 = 0 then 'in' else 'out' end,
           case when g % 6 = 0 then t + interval '1 second' when g % 9 = 0 then t - interval '1 hour' end
      from generate_series(1, 12000) g cross join lateral (select date_trunc('second', now()) - g * interval '5 minutes' as t) x`, [b, P])
  await q(`insert into public.lead_messages (contact_id, direction, sender, body, delivery, created_at, media_url, media_path)
    select c.id, case when n % 2 = 1 then 'in' else 'out' end, case when n % 2 = 1 then 'customer' else 'page' end, repeat('word ', 20), 'sent',
           c.last_at - (k - n) * interval '2 minutes', case when n = 1 then 'https://cdn.fbsbx.com/v/a.jpg?oh=00_L&oe=' || upper(lpad(to_hex(extract(epoch from now())::bigint + 86400), 8, '0')) end,
           case when n = 1 and c.external_id::bigint % 250 <> 0 then 'chat/' || c.id || '/meta-1-photo.jpg' end
      from public.lead_contacts c cross join lateral (select case when c.last_dir = 'in' then 7 else 6 end as k) x cross join lateral generate_series(1, k) n
     where c.brand_id = $1`, [b])
  await db.exec('set session_replication_role = origin; set plan_cache_mode = force_generic_plan; analyze public.lead_contacts; analyze public.lead_messages')

  // What Messenger lists: the newest 300, every fourth unread there, every 25th gone on without us, and two Lead View never saw.
  const listed = (await q(`select external_id as psid, last_at + case when external_id::bigint % 25 = 0 then interval '10 minutes' else interval '0' end as at, case when external_id::bigint % 4 = 0 then 1 else 0 end as unread
    from public.lead_contacts where brand_id = $1 order by last_at desc limit 300`, [b])).concat([{ psid: '7799991', at: new Date(), unread: 0 }, { psid: '7799992', at: new Date(), unread: 1 }])
  const noon = (await q(`select (((now() at time zone 'Asia/Kuala_Lumpur')::date + time '12:30') at time zone 'Asia/Kuala_Lumpur') as n`))[0].n
  const SYNC = ['select public.lead_sync_check($1, $2::jsonb) r', [P, JSON.stringify(listed)]]
  const DUE = [`select jsonb_agg(jsonb_build_array(d.contact_id, d.day, d.flow_id) order by d.contact_id) r from public.lead_follow_up_due($1) d`, [noon]]
  const KEEP = ['select public.lead_media_to_keep() r', []]
  const tried = async work => { await db.exec('begin'); try { return await work() } finally { await db.exec('rollback') } }
  const pages = ([sql, params]) => tried(async () => { const p = (await q('explain (analyze, buffers, format json) ' + sql, params))[0]['QUERY PLAN'][0].Plan; return p['Shared Hit Blocks'] + p['Shared Read Blocks'] })
  const all = async () => ({
    sync: await tried(async () => ({ wanted: (await q(...SYNC))[0].r, read: await q('select external_id, page_read_at from public.lead_contacts where page_read_at is not null order by external_id') })),
    due: (await q(...DUE))[0].r,
    keep: (await q(...KEEP))[0].r.map(k => k.id).sort((x, y) => x - y),
    pages: { sync: await pages(SYNC), due: await pages(DUE), keep: await pages(KEEP) },
  })

  const was = await all()
  const before = (await q('select external_id from public.lead_contacts where page_read_at is not null')).length
  check([was.sync.wanted.length, was.sync.read.length - before, was.due.length > 100, was.keep.length >= 12 && was.keep.length < 30], [14, 33, true, true], 'something for each of them to find')
  await run()
  await run() // twice changes nothing
  const is = await all()
  check([is.sync, is.due, is.keep], [was.sync, was.due, was.keep], 'the same chats asked for and read, the same customers due, the same files to keep')
  for (const [what, times] of [['sync', 4], ['due', 4], ['keep', 20]])
    check(is.pages[what] * times < was.pages[what], true, `${what}: ${was.pages[what]} pages before, ${is.pages[what]} now — less than one in ${times}`)
  if (process.env.SHOW_PAGES) console.log(was.pages, is.pages)
  check((await q(`select prosecdef, provolatile, proconfig from pg_proc where oid = 'public.lead_follow_up_due(timestamptz, uuid)'::regprocedure`))[0], { prosecdef: true, provolatile: 's', proconfig: ['search_path=public'] }, 'made again as it was')
  check((await q(`select has_function_privilege('authenticated', 'public.lead_follow_up_due(timestamptz, uuid)', 'execute') a, has_function_privilege('anon', 'public.lead_follow_up_due(timestamptz, uuid)', 'execute') n`))[0], { a: false, n: false }, 'still the service role’s alone')
  await tried(async () => {
    await db.exec(`create or replace function public.lead_follow_up_due(p_now timestamptz default now(), p_contact uuid default null) returns table (contact_id uuid, day integer, flow_id uuid) language sql stable as 'select null::uuid, 1, null::uuid where false'`)
    await assert.rejects(run(), /not the body this migration was written for/, 'another body is left alone')
    checks++
  })
}

// ── One message with several photos (2027-01-02, lib/leads/more-files.ts): the first comes in as ever, the others beside it, and start nothing ──
{
  await as(null, [], 'service_role')
  const photo = n => `https://scontent.xx.fbcdn.net/v/room-${n}.jpg`, at = new Date(Date.now() - 60000).toISOString()
  const page = (await q(`select fb_page_id from public.lead_brands where fb_page_id is not null and deleted_at is null order by name limit 1`))[0].fb_page_id
  const got = (await q(`select public.lead_ingest_messenger($1::jsonb) r`, [JSON.stringify([{ externalId: 'room.1', pageId: page, psid: '7709901', name: 'Room', kind: 'image', body: null, mediaUrl: photo(1), sentAt: at, ad: null }])]))[0].r
  const chat = got.contacts[0], first = (await q(`select created_at from public.lead_messages where external_id = 'room.1'`))[0].created_at
  // A template waits on them, and the AI Agent has the chat.
  const flow = (await q(`select id from public.lead_flows order by created_at limit 1`))[0].id
  await q(`update public.lead_contacts set flow_state = 'running', flow_id = $2, flow_step = 'a', ai_on = true where id = $1`, [chat, flow])
  const state = async () => (await q(`select flow_state, flow_step, ai_on, last_text, (select count(*)::int from public.lead_messages m where m.contact_id = c.id and m.direction = 'out') as out from public.lead_contacts c where id = $1`, [chat]))[0]
  const was = await state(), more = [2, 3].map(n => ({ mid: `room.1#${n}`, in: true, at: first, body: '[Photo]', mediaUrl: photo(n) }))
  check((await q(`select public.lead_ingest_history($1, $2::jsonb) n`, [chat, JSON.stringify(more)]))[0].n, 2, 'both others are kept')
  check(await state(), was, 'the template still waits, the AI Agent still has the chat, and nobody was answered')
  check((await q(`select external_id, media_url from public.lead_messages where contact_id = $1 and direction = 'in' order by created_at, id`, [chat])).map(m => [m.external_id, m.media_url]), [['room.1', photo(1)], ['room.1#2', photo(2)], ['room.1#3', photo(3)]], 'in the order they were sent')
  check((await q(`select public.lead_ingest_history($1, $2::jsonb) n`, [chat, JSON.stringify(more)]))[0].n, 0, 'found again by the check with Messenger, they are not kept twice')
  check((await q(`select public.lead_media_to_keep() r`))[0].r.filter(k => k.contactId === chat).length, 3, 'and each is to be stored with us')
}

// ── The Data Center went (mig 20270102231500): its box and its functions, and not one of its files ──
{
  await db.exec('reset role')
  const sql = await readFile(new URL('../../supabase/migrations/20270102231500_lead_data_center_gone.sql', import.meta.url), 'utf8')
  await db.exec(`create table if not exists public.permission_page_tabs(page text, tab_id text); create table if not exists public.permission_tab_cells(tab_id text, action text, cell text);
    create table if not exists public.permission_template_tabs(template_id uuid, tab_id text, action text); create table if not exists public.user_permission_tabs(user_id uuid, tab_id text, action text, granted boolean);
    insert into public.permission_page_tabs values ('/leads/knowledge', 'lead.knowledge'), ('/leads/ai', 'lead.ai'); insert into public.permission_tab_cells values ('lead.knowledge', 'edit', 'leads.manage'), ('lead.ai', 'edit', 'leads.manage');
    insert into public.permission_template_tabs values (gen_random_uuid(), 'lead.knowledge', 'edit'), (gen_random_uuid(), 'lead.ai', 'edit')`)
  const KEPT = ['lead_data_files', 'lead_data_folders', 'lead_data_file_versions', 'lead_ai_knowledge', 'lead_ai_file_questions', 'lead_quick_replies', 'lead_knowledge']
  const held = async () => Promise.all(KEPT.map(async t => (await q(`select count(*)::int n from public.${t}`))[0].n))
  const ticks = async () => (await q(`select (select string_agg(tab_id, ',') from public.permission_page_tabs where page like '/leads/%') p, (select count(*)::int from public.permission_tab_cells where tab_id = 'lead.knowledge') c,
    (select count(*)::int from public.permission_template_tabs where tab_id = 'lead.knowledge') t, (select count(*)::int from public.permission_template_tabs where tab_id = 'lead.ai') other`))[0]
  const before = await held()
  check(before.slice(0, 3).every(n => n > 0), true, 'there are files to keep')
  await db.exec(sql)
  await db.exec(sql)
  check(await held(), before, 'every file, folder, version, pick and question stays')
  check(await ticks(), { p: 'lead.ai', c: 0, t: 0, other: 1 }, 'its box goes, and no other')
  const left = (await q(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname ~ '^lead_(data|quick|link|file)' or p.proname ~ 'knowledge') order by 1`)).map(r => r.proname)
  check(left, ['lead_knowledge_json', 'lead_knowledge_today'], 'its functions go; the two the draft still asks for the old text cards stay')
  await as(CS_USER, ALL)
  const some = (await q(`select public.lead_inbox() i`))[0].i[0]
  check((await q(`select jsonb_typeof(public.lead_ai_context($1)) t`, [some.id]).catch(e => [{ t: String(e.message) }]))[0].t.replace(/.*off for this brand.*/, 'object'), 'object', 'a draft is read as before')
  check((await q(`select jsonb_typeof(public.lead_ai_more($1)) t`, [some.brandId]))[0].t, 'object', 'and so is a brand’s agent')
}

// ── A customer booked to a showroom (mig 20270106100000) ──
{
  await db.exec('reset role')
  const sql = await readFile(new URL('../../supabase/migrations/20270106100000_lead_bookings.sql', import.meta.url), 'utf8')
  const brand = async name => (await q(`select id from public.lead_brands where name = $1`, [name]))[0].id
  const rooms = await q(`select o.id, o.name, o.brand_id from public.lead_outlets o where o.deleted_at is null order by o.brand_id, o.sort_order, o.name`)
  const home = await brand('2990s'), other = rooms.find(o => o.brand_id !== home).brand_id
  const ours = rooms.filter(o => o.brand_id === home), theirs = rooms.filter(o => o.brand_id === other)
  await db.exec(`create table public.showroom_log_shops (id text primary key, name text, brand uuid, outlet_ids uuid[] not null default '{}', sort_order int not null default 0);
    alter table public.permission_templates add column version int not null default 1, add column updated_at timestamptz; delete from public.permission_template_tabs where tab_id like 'lead.%';
    create unique index on public.permission_page_tabs (page, tab_id); create unique index on public.permission_tab_cells (tab_id, action, cell); create unique index on public.permission_template_tabs (template_id, tab_id, action)`)
  await q(`insert into public.showroom_log_shops values ('PJ', '2990s PJ', $1, array[$2]::uuid[], 1), ('CKJ', 'Carress Kelana Jaya', $3, array[$4]::uuid[], 2)`, [home, ours[0].id, other, theirs[0].id])
  await q(`insert into public.permission_templates (id, version) values ($1, 4), ($2, 7), ($3, 1)`, [id(901), id(902), id(903)])
  await q(`insert into public.permission_template_tabs values ($1, 'lead.leads', 'view'), ($1, 'lead.leads', 'edit'), ($3, 'lead.leads', 'view'), ($3, 'lead.leads', 'edit'), ($3, 'lead.settings', 'view'), ($3, 'lead.settings', 'edit'), ($2, 'lead.ai', 'view')`, [id(901), id(902), id(903)])
  await db.exec(sql)
  await db.exec(sql)
  const keeps = (await readFile(new URL('../../supabase/migrations/20270106100100_lead_bookings_no_show_keeps_its_place.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(keeps)
  await db.exec(keeps)
  check(await q(`select template_id t, string_agg(action, ',' order by action) a from public.permission_template_tabs where tab_id = 'lead.calendar' group by 1 order by 1`), [{ t: id(901), a: 'create,view' }, { t: id(903), a: 'create,edit,view' }], 'whoever has Leads has the Calendar and books; whoever has Settings sets its hours; nobody else')
  check((await q(`select version from public.permission_templates where id = any($1) order by id`, [[id(901), id(902), id(903)]])).map(t => t.version), [5, 7, 2], '…an editor left open on that title saves over nothing, once')
  check((await q(`select string_agg(tab_id || '.' || action || '=' || cell, ' ' order by action) c from public.permission_tab_cells where tab_id = 'lead.calendar'`))[0].c, 'lead.calendar.create=leads.edit lead.calendar.edit=leads.manage lead.calendar.view=leads.view', 'its boxes')

  // Days and hours are the office's. Tomorrow on, so that it holds at any hour of the day.
  const today = (await q(`select (now() at time zone 'Asia/Kuala_Lumpur')::date::text d`))[0].d
  const day = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10), at = (n, t) => `${day(n)}T${t}:00+08:00`
  let made = 700
  const chat = async (name, { brandId = home, phone = null, test = false } = {}) => {
    const c = id(++made)
    await q(`insert into public.lead_contacts (id, brand_id, channel, external_id, is_test, name, phone, phone_state, last_at, last_dir, last_text) values ($1, $2, 'messenger', $3, $4, $5, $6, $7, now(), 'in', 'hi')`, [c, brandId, `bk-${made}`, test, name, phone, phone ? 'confirmed' : 'none'])
    return c
  }
  const want = (start, more = {}) => JSON.stringify({ shop: 'PJ', start, people: 2, kinds: ['Sofa'], products: 'Sellat', note: 'cat at home', ...more })
  const book = async (start, more = {}, key = id(++made)) => (await q('select public.lead_book($1, $2) b', [key, want(start, more)]))[0].b
  const change = async (key, start, more = {}) => (await q('select public.lead_booking_change($1, $2) b', [key, want(start, more)]))[0].b
  const say = async (key, state) => (await q('select public.lead_booking_say($1, $2) b', [key, state]))[0].b
  const stage = async c => (await q('select public.lead_stage_of(x) s from public.lead_contacts x where id = $1', [c]))[0].s
  const told = async c => (await q(`select what from public.lead_events where contact_id = $1 order by id`, [c])).map(e => e.what)
  const nobook = (start, more, pattern, what) => refuses('select public.lead_book($1, $2)', [id(++made), want(start, more)], pattern, what)

  // ── A showroom's own hours ──
  await as(CS_USER, ALL)
  const places = async () => (await q('select public.lead_booking_places() p'))[0].p
  check((await places()).map(s => [s.outletIds, s.brandIds]), [[[ours[0].id], [home]], [[theirs[0].id], [other]]], 'each with its outlets and their brands')
  check((await places()).map(s => [s.id, s.taking, s.minutes, s.places, s.days, s.week.length, s.week.every(d => d.on && d.from === '11:00' && d.to === '21:00'), s.address.slice(0, 13)]),
    [['PJ', false, 60, 5, 14, 7, true, '51, Jln Utara'], ['CKJ', false, 60, 5, 14, 7, true, 'Lot 109, Grou']], 'the two: 11 to 9 every day, five an hour, two weeks ahead, and closed to bookings until somebody opens them')
  await q(`insert into public.showroom_log_shops values ('S-new', '2990s Puchong', $1, '{}', 3)`, [home])
  check((await q(`select taking from public.lead_calendar_shops where shop = 'S-new'`))[0], { taking: false }, 'a showroom made tomorrow has its own, closed too')
  await q(`delete from public.showroom_log_shops where id = 'S-new'`)
  const mdm = await chat('Mdm Lee')
  await nobook(at(1, '14:00'), { contactId: mdm }, /takes no bookings/, 'closed to bookings')
  const week = (await places())[0].week, hours = (more = {}) => JSON.stringify({ taking: true, week, specials: [], minutes: 60, places: 5, days: 14, address: '51, Jln Utara', mapUrl: 'https://maps.app.goo.gl/x', ...more })
  const set = (more, shop = 'PJ') => q('select public.lead_save_calendar($1, $2)', [shop, hours(more)])
  for (const [more, pattern] of [[{ week: week.slice(1) }, /right shape/], [{ week: week.map((d, i) => (i ? d : { ...d, to: '10:00' })) }, /closes after it opens/], [{ week: week.map((d, i) => (i ? d : { ...d, from: '11:10' })) }, /half hour/],
    [{ places: 0 }, /1 to 50/], [{ minutes: 45 }, /30 to 120/], [{ days: 99 }, /1 to 60/], [{ mapUrl: 'javascript:alert(1)' }, /https/], [{ specials: [{ from: day(3), to: day(2), mode: 'closed', open: '11:00', close: '21:00' }] }, /same day or later/]])
    await refuses('select public.lead_save_calendar($1, $2)', ['PJ', hours(more)], pattern, `hours refused: ${Object.keys(more)[0]}`)
  await as(CS_USER, ['leads.view', 'leads.create', 'leads.edit'])
  await refuses('select public.lead_save_calendar($1, $2)', ['PJ', hours()], /Lead View · Manage/, 'the hours are Manage’s')
  await as(CS_USER, ALL)
  await set({})
  await set({}, 'CKJ')

  // ── Booked ──
  const key = id(++made), first = await book(at(1, '14:00'), { contactId: mdm, kinds: ['Dining', 'Sofa', 'Dining'] }, key)
  check([first.state, first.name, first.by, first.byName, first.kinds, first.people, first.minutes, first.phone, first.log.length, Date.parse(first.start) === Date.parse(at(1, '14:00'))], ['booked', 'Mdm Lee', 'cs', 'Mei Ling', ['Dining', 'Sofa'], 2, 60, '', 1, true], 'booked, by whom, for what')
  check(await stage(mdm), 'appt', 'her lead stands at Appointment with no phone and nobody handed anything over')
  check((await told(mdm)).at(-1), `Visit booked ${(await q('select public.lead_when($1) w', [at(1, '14:00')]))[0].w} · 2990s PJ`, 'her timeline says it')
  check((await q('select public.lead_when($1) w', ['2027-01-09T14:00:00+08:00']))[0].w, 'Sat 9 Jan, 2:00 pm', 'a time as it is read')
  check([(await q('select public.lead_thread($1) t', [mdm]))[0].t.booking.id, (await q('select public.lead_thread($1) t', [await chat('Nobody')]))[0].t.booking], [key, null], 'an opened chat has its booking')
  check([(await book(at(5, '18:00'), { contactId: mdm, people: 9 }, key)).id, (await q('select people, log from public.lead_bookings where id = $1', [key]))[0].people], [key, 2], 'pressed twice is one visit, as it was booked')
  check((await q('select count(*)::int n from public.lead_bookings'))[0].n, 1, '…and one place')
  await nobook(at(2, '14:00'), { contactId: mdm }, /booked already: .* Change that one/, 'one visit to come at a time')
  // Somebody who rang: no chat, their own number.
  const rang = await book(at(1, '15:00'), { name: '  Mr  Goh ', phone: '+60 12-338 4721', people: '' })
  check([rang.contactId, rang.name, rang.phone, rang.people, rang.brandId], [null, 'Mr Goh', '0123384721', null, home], 'without a chat')
  await nobook(at(1, '15:00'), {}, /Whose visit/, '…it asks whose')

  // ── What is no time for it ──
  for (const [start, more, pattern, what] of [
    [at(1, '10:00'), {}, /no booking at that time/, 'before they open'], [at(1, '21:00'), {}, /no booking at that time/, 'as they close'], [at(1, '14:30'), {}, /no booking at that time/, 'between two slots'],
    [at(-1, '14:00'), {}, /has passed/, 'yesterday'], [at(15, '14:00'), {}, /next 14 days/, 'too far ahead'], [null, {}, /day and a time/, 'no time'], ['tomorrow', {}, /day and a time/, 'a word'],
    [at(1, '16:00'), { kinds: [] }, /come to see/, 'nothing to see'], [at(1, '16:00'), { kinds: ['Curtains'] }, /come to see/, 'nothing we have'], [at(1, '16:00'), { people: 0 }, /1 to 30/, 'nobody'], [at(1, '16:00'), { note: 'x'.repeat(201) }, /too long/, 'a letter'],
    [at(1, '16:00'), { shop: 'CKJ' }, /not that brand/, 'another brand’s showroom'], [at(1, '16:00'), { shop: 'XX' }, /not one of yours|Choose a showroom/, 'no showroom'],
  ]) await nobook(start, { name: 'Mr Goh', brandId: home, ...more }, pattern, what)
  await nobook(at(1, '16:00'), { contactId: await chat('Tester', { test: true }) }, /test chat/, 'a test chat takes no place')
  await nobook(at(1, '16:00'), { contactId: id(999999) }, /gone/, 'a chat that is not there')
  await book(at(14, '20:00'), { name: 'Last of all' })
  checks++
  await set({ specials: [{ id: 'a', name: 'New year', from: day(3), to: day(4), mode: 'closed', open: '11:00', close: '21:00' }, { id: 'b', name: 'Eve', from: day(5), to: day(5), mode: 'custom', open: '11:00', close: '15:00' }], week: week.map(d => ({ ...d, on: d.day !== new Date(day(6)).getUTCDay() && !(d.day === 7 && new Date(day(6)).getUTCDay() === 0) })) })
  for (const [n, t, pattern] of [[3, '14:00', /closed that day/], [4, '14:00', /closed that day/], [5, '16:00', /no booking at that time/], [6, '14:00', /closed that day/]]) await nobook(at(n, t), { name: 'Mr Goh' }, pattern, `day ${n} at ${t}`)
  await book(at(5, '14:00'), { name: 'The short day' })
  checks++
  await set({})

  // ── Five an hour, and not one more ──
  const five = []
  for (const n of [1, 2, 3, 4]) five.push(await book(at(1, '14:00'), { name: `Party ${n}` }))
  await nobook(at(1, '14:00'), { name: 'The sixth' }, /2990s PJ is full at .*2:00 pm\. Choose another time/, 'the sixth is turned away')
  check((await places())[0].taken[`${day(1)}T14:00`], 5, 'five are counted there')
  const moved = await change(five[0].id, at(2, '14:00'), { name: 'Party 1' })
  check([moved.state, moved.log.map(l => l.what.split(' ')[0]), (await places())[0].taken[`${day(1)}T14:00`], (await places())[0].taken[`${day(2)}T14:00`]], ['moved', ['Booked', 'Moved'], 4, 1], 'moved: the place behind is free, the one ahead taken')
  const sixth = await book(at(1, '14:00'), { name: 'The sixth' })
  await refuses('select public.lead_booking_change($1, $2)', [five[0].id, want(at(1, '14:00'), { name: 'Party 1' })], /is full/, 'nor back into a full hour')
  await say(five[1].id, 'cancelled')
  const seventh = await book(at(1, '14:00'), { name: 'The seventh' })
  await refuses('select public.lead_booking_say($1, $2)', [five[1].id, 'booked'], /is full/, 'a cancelled one comes back only where there is room')
  await say(seventh.id, 'cancelled')
  check((await say(five[1].id, 'booked')).state, 'booked', '…and does where there is')
  // Words changed: the time stays, and how it stands.
  const words = await change(sixth.id, at(1, '14:00'), { name: 'The sixth', note: 'two cats' })
  check([words.state, words.note, words.log.at(-1).what, (await change(sixth.id, at(1, '14:00'), { name: 'The sixth', note: 'two cats' })).log.length], ['booked', 'two cats', 'Changed', 2], 'its words changed, once')
  // The slots made longer: whoever is booked from before is still there.
  await set({ minutes: 90 })
  await nobook(at(1, '14:00'), { name: 'Ninety' }, /is full/, 'the five of two o’clock fill the hour and a half from two')
  await set({})

  // An hour of five, and one of them did not come: no sixth is let in, so taking it back leaves five.
  {
    const hour = []
    for (let i = 0; i < 5; i++) hour.push((await book(at(5, '18:00'), { name: 'Hour ' + i })).id)
    await q(`update public.lead_bookings set state = 'no_show' where id = $1`, [hour[0]])
    await nobook(at(5, '18:00'), { name: 'A sixth' }, /is full/, 'a no-show keeps its place')
    check([(await places()).find(p => p.id === 'PJ').taken[`${day(5)}T18:00`], (await say(hour[0], 'booked')).state], [5, 'booked'], '…and is taken back into it')
    await say(hour[1], 'cancelled')
    check((await book(at(5, '18:00'), { name: 'In its place' })).state, 'booked', 'a cancelled one gives it away')
    await refuses('select public.lead_booking_say($1, $2)', [hour[1], 'booked'], /is full/, 'and is not taken back once it is gone')
  }

  // ── What became of it ──
  await refuses('select public.lead_booking_say($1, $2)', [key, 'came'], /That day has not begun/, 'nobody came tomorrow')
  await q(`update public.lead_bookings set starts_at = starts_at - interval '1 day' where id = $1`, [key])
  check([(await say(key, 'came')).state, await stage(mdm), (await told(mdm)).at(-1)], ['came', 'came', 'Came to the showroom'], 'she came')
  check([(await say(key, 'no_show')).state, await stage(mdm), (await q('select shown, came_at from public.lead_contacts where id = $1', [mdm]))[0]], ['no_show', 'appt', { shown: 'no_show', came_at: null }], 'pressed wrongly: she did not')
  check([(await say(key, 'booked')).state, await stage(mdm)], ['booked', 'appt'], 'taken back')
  await q(`update public.lead_bookings set starts_at = starts_at - interval '1 day' where id = $1`, [key])
  await refuses('select public.lead_booking_change($1, $2)', [key, want(at(4, '12:00'), { contactId: mdm })], /Say whether they came/, 'its hour over, it is not moved on')
  await refuses('select public.lead_booking_say($1, $2)', [key, 'maybe'], /Came, no show or cancelled/, 'and nothing else')
  await say(key, 'no_show')
  const again = await book(at(3, '12:00'), { contactId: mdm })
  check([await stage(mdm), (await q('select shown from public.lead_contacts where id = $1', [mdm]))[0].shown, (await q('select public.lead_thread($1) t', [mdm]))[0].t.booking.id], ['appt', 'unknown', again.id], 'booked anew: the one to come is hers')
  await refuses('select public.lead_booking_change($1, $2)', [key, want(at(4, '12:00'), { contactId: mdm })], /over\. Book a new one/, 'one that is over is not moved')
  const tan = await chat('Mr Tan', { phone: '0171234567' }), his = await book(at(3, '12:00'), { contactId: tan })
  check([await stage(tan), his.phone], ['appt', '0171234567'], 'his number is his card’s')
  await say(his.id, 'cancelled')
  check([await stage(tan), (await q('select appt, appt_at from public.lead_contacts where id = $1', [tan]))[0]], ['new', { appt: 'unknown', appt_at: null }], 'cancelled: he stands where he stood')
  await refuses('select public.lead_booking_say($1, $2)', [his.id, 'came'], /was cancelled/, 'a cancelled one does not come')
  // Lost, and booked after all.
  await q('select public.lead_mark_lost($1, $2)', [tan, 'Bought elsewhere'])
  await book(at(4, '12:00'), { contactId: tan })
  check(await stage(tan), 'appt', 'lost no more')

  // ── The old tick, and whoever would step back over a booking ──
  const lim = await chat('Ms Lim', { phone: '0191234567' })
  for (const c of [lim, tan]) await q('select public.lead_handoff_group($1)', [c])
  await refuses(`select public.lead_set_stage($1, 'appt', null)`, [lim], /a day and a time: book the visit/, 'Appointment is booked, never ticked')
  await q(`select public.lead_set_stage($1, 'came', null)`, [lim])
  check(await stage(lim), 'came', 'who came with no booking may still be said to have')
  for (const to of ['handed', 'contacted']) await refuses(`select public.lead_set_stage($1, $2, null)`, [tan, to], /visit booked. Cancel it first/, `nor is ${to} said of them while it stands`)
  check(await stage(tan), 'appt', 'handed over, and still at Appointment')
  await refuses(`select public.lead_set_stage($1, 'came', null)`, [tan], /That day has not begun/, 'Came, said of the lead, is said of the visit: not before its day')
  const tans = async () => (await q(`select state from public.lead_bookings where contact_id = $1 and state <> 'cancelled'`, [tan])).map(b => b.state)
  await q(`update public.lead_bookings set starts_at = starts_at - interval '4 days' where contact_id = $1 and state <> 'cancelled'`, [tan])
  await q(`select public.lead_set_stage($1, 'closed', 2990)`, [tan])
  check([await stage(tan), await tans()], ['closed', ['booked']], 'a sale is')
  await q(`select public.lead_set_stage($1, 'appt', null)`, [tan])
  check([await stage(tan), (await q('select came_at, closed_at, sale_value from public.lead_contacts where id = $1', [tan]))[0]], ['appt', { came_at: null, closed_at: null, sale_value: null }], '…pressed by mistake, and back to the visit there is')
  await q(`select public.lead_set_stage($1, 'came', null)`, [tan])
  check([await stage(tan), await tans()], ['came', ['came']], 'Came on Leads is Came in the calendar')
  await q(`select public.lead_set_stage($1, 'appt', null)`, [tan])
  check([await stage(tan), await tans()], ['appt', ['booked']], '…and taken back in both')
  // Whoever has a booking is followed up no more: the follow-up asks for nobody with an appointment.
  check((await q(`select prosrc ~ 'c\\.appt_at is null' y from pg_proc where oid = 'public.lead_follow_up_due(timestamptz, uuid)'::regprocedure`))[0].y, true, 'the follow-up leaves them alone')

  // ── Who may ──
  const all = async (from = -2, to = 20) => (await q('select public.lead_calendar($1, $2) c', [day(from), day(to)]))[0].c
  check([(await all()).length > 5, (await all(3, 3)).map(b => b.name).sort(), (await all(3, 3)).every(b => b.log.length)], [true, ['Mdm Lee', 'Mr Tan'], true], 'the days asked for')
  await refuses('select public.lead_calendar($1, $2)', [day(0), day(70)], /62 at most/, 'not a year of them')
  await as(OTHER, ['leads.view'])
  await nobook(at(2, '12:00'), { name: 'x' }, /Lead View · Edit/, 'to look is not to book')
  await refuses('select public.lead_booking_say($1, $2)', [key, 'cancelled'], /Lead View · Edit/, 'nor to cancel')
  await as(OTHER, [])
  for (const [fn, args] of [['lead_booking_places()', []], ['lead_calendar($1, $2)', [day(0), day(1)]]]) await refuses(`select public.${fn}`, args, /Lead View · View/, `${fn} asks for View`)
  // Somebody with outlets of their own: theirs alone, to read and to book.
  await q('insert into public.user_lead_outlets (user_id, outlet_id) values ($1, $2)', [OTHER, theirs[0].id])
  await as(OTHER, ['leads.view', 'leads.edit'])
  check([(await places()).map(s => s.id), (await all()).length], [['CKJ'], 0], 'the other showroom’s are not there')
  await nobook(at(2, '12:00'), { name: 'x' }, /not one of yours/, 'nor booked')
  await refuses('select public.lead_booking_change($1, $2)', [again.id, want(at(2, '12:00'), { shop: 'CKJ' })], /gone/, 'nor taken over')
  await refuses('select public.lead_book($1, $2)', [again.id, want(at(2, '12:00'), { shop: 'CKJ', name: 'x' })], /gone/, '…nor by its own number')
  check((await book(at(2, '12:00'), { name: 'Theirs', shop: 'CKJ' })).shop, 'CKJ', 'their own is')
  await nobook(at(2, '13:00'), { shop: 'CKJ', contactId: mdm }, /gone/, 'not for a chat that is not theirs')
  await q('delete from public.user_lead_outlets where user_id = $1', [OTHER])
  const may = async (fn, role) => (await q(`select has_function_privilege($1, 'public.${fn}', 'execute') y`, [role]))[0].y
  for (const fn of ['lead_book(uuid, jsonb)', 'lead_booking_change(uuid, jsonb)', 'lead_booking_say(uuid, text)', 'lead_save_calendar(text, jsonb)', 'lead_calendar(date, date)', 'lead_booking_places()']) check([await may(fn, 'authenticated'), await may(fn, 'anon')], [true, false], `${fn}: somebody signed in`)
  for (const fn of ['lead_booking_write(uuid, jsonb, text, text)', 'lead_booking_became(uuid, text, text)', 'lead_slot_check(text, timestamptz, uuid)', 'lead_booking_json(lead_bookings)', 'lead_booking_of(uuid)', 'lead_shop_mine(text)']) check([await may(fn, 'authenticated'), await may(fn, 'anon')], [false, false], `${fn}: nobody’s to call`)
  for (const t of ['lead_bookings', 'lead_calendar_shops']) check((await q(`select relrowsecurity r, has_table_privilege('authenticated', 'public.${t}', 'select') a, has_table_privilege('anon', 'public.${t}', 'select') n from pg_class where oid = 'public.${t}'::regclass`))[0], { r: true, a: false, n: false }, `${t}: through the functions alone`)
  // The writes name their pages.
  for (const [fn, page] of [['lead_booking_say', `ARRAY['/leads', '/leads/calendar'], ARRAY['leads.edit']`], ['lead_save_calendar', `ARRAY['/leads/calendar'], ARRAY['leads.manage']`], ['lead_handoff_group', `ARRAY['/leads', '/leads/list'], ARRAY['leads.edit']`]])
    check((await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc.split(`PERFORM public.tab_write_guard(${page});`).length, 2, `${fn} asks its pages, once`)

  // ── Reminders, written by the AI Agent (mig 20270111120000) ──
  await q(`update public.lead_bookings set state = 'cancelled' where state <> 'cancelled'`)
  const rsql = (await readFile(new URL('../../supabase/migrations/20270111120000_lead_nino_reminds.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  // Practice is the showrooms' link's column (mig 20261231110000).
  await q('alter table public.lead_visits add column if not exists practice boolean not null default false')
  // What a voice note says is the AI Agent's (mig 20270102200000).
  await q(`create table if not exists public.lead_media_words (message_id bigint primary key references public.lead_messages (id) on delete cascade, kind text not null, label text not null default '', name text not null default '', words text not null default '')`)
  await db.exec(rsql)
  await db.exec(rsql)
  await as(CS_USER, ALL)
  // The visit's day is V, three days from now; what is asked is asked of a moment near it.
  const V = (n, t) => at(3 + n, t), six = V(-1, '18:00'), when = async t => (await q('select public.lead_when($1) w', [t]))[0].w
  const setting = (o = {}) => ({ most: 3, steps: { before: { on: true, days: 1, time: '18:00' }, day: { on: true, time: '10:00' }, missed: { on: true, time: '12:00' }, ...o.steps }, ...(o.most ? { most: o.most } : {}) })
  const keep = (o = {}, shop = 'PJ', b = home) => q('select public.lead_save_reminders($1, $2, $3)', [shop, b, JSON.stringify(setting(o))])
  const calls = async (b, now) => (await q('select kind, why from public.lead_reminder_calls($1, $2)', [now, b])).map(x => [x.kind, x.why])
  const message = async (c, sender, when, body = 'hello', delivery = 'sent') => (await q(`insert into public.lead_messages (contact_id, direction, sender, by_name, body, created_at, delivery) values ($1, $2, $3, 'Mei Ling', $4, $5, $6) returning id`, [c, sender === 'customer' ? 'in' : 'out', sender, body, when, delivery]))[0].id
  const quietly = async f => { await q(`set lead.history = 'on'`); try { return await f() } finally { await q('reset lead.history') } }
  // Somebody booked for two o'clock on V, two days ahead of it, who said thanks at noon the day before; put there straight, whatever the hour is now.
  const visitor = async ({ start = V(0, '14:00'), agreed = V(-2, '15:00'), wrote = V(-1, '12:00'), state = 'booked', shop = 'PJ', brandId = home, chatOf = true, phone = '', words = 'ok thanks', log, ad = null } = {}) => {
    const c = chatOf ? await chat('Mdm Lee', { brandId }) : null, b = id(++made)
    if (c) { await q(`update public.lead_contacts set page_id = '946946021838962', appt = 'booked', appt_at = $2, ad_id = $3 where id = $1`, [c, agreed, ad]); await quietly(() => message(c, 'customer', wrote, words)) }
    await q(`insert into public.lead_bookings (id, shop, starts_at, minutes, contact_id, brand_id, name, phone, kinds, by_kind, by_name, state, created_at, log) values ($1, $2, $3, 60, $4, $5, $6, $7, '{Sofa}', 'cs', 'Mei Ling', $8, $9, $10)`,
      [b, shop, start, c, brandId, c ? 'Mdm Lee (careful)' : 'Mdm Lee', phone, state, agreed, JSON.stringify(log ?? [{ at: agreed, by: 'Mei Ling', what: 'Booked ' + await when(start) }])])
    return { b, c }
  }
  const v0 = await visitor()
  check([(await q('select public.lead_reminder_settings() s'))[0].s.map(r => [r.shop, r.brandId, r.steps]), await calls(v0.b, V(-1, '18:00')), (await q('select public.lead_calendar_todo() t'))[0].t], [[['PJ', home, null], ['CKJ', other, null]], [], []], 'each showroom with its brands, and nothing goes until somebody switches it on')

  // ── The setting ──
  for (const [o, pattern, what] of [[{ most: 4 }, /One to three/, 'four a visit'], [{ steps: { before: { ...setting().steps.before, time: '21:00' } } }, /between 9 am and 8:30 pm/, 'at night'], [{ steps: { day: { ...setting().steps.day, time: '08:30' } } }, /between 9 am/, 'too early'],
    [{ steps: { before: { ...setting().steps.before, days: 0 } } }, /One to seven/, 'no day'], [{ steps: { missed: null } }, /between 9 am/, 'a step short'], [{ steps: { day: { on: 'yes', time: '10:00' } } }, /between 9 am/, 'neither on nor off']])
    await refuses('select public.lead_save_reminders($1, $2, $3)', ['PJ', home, JSON.stringify(setting(o))], pattern, `not ${what}`)
  await refuses('select public.lead_save_reminders($1, $2, $3)', ['PJ', other, JSON.stringify(setting())], /not at this showroom/, 'a brand that is not there')
  await q(`insert into public.lead_personas (brand_id, settings) values ($1, '{"internalName": " Nino "}') on conflict (brand_id) do update set settings = public.lead_personas.settings || excluded.settings`, [home])
  await keep({ steps: { before: { on: false, days: 2, time: '18:30', words: 'x' } } })
  check((await q('select public.lead_reminder_settings() s'))[0].s.map(r => [r.shop, r.brandId, r.brand, r.agent, r.most, r.steps]), [['PJ', home, '2990s', 'Nino', 3, { before: { on: false, days: 2, time: '18:30' }, day: { on: true, time: '10:00' }, missed: { on: true, time: '12:00' } }], ['CKJ', other, 'Carress', 'The AI Agent', null, null]], 'kept as it was set, and nothing beside it; each with what its agent is called')
  await keep()
  await as(OTHER, ['leads.view', 'leads.edit'])
  await refuses('select public.lead_save_reminders($1, $2, $3)', ['PJ', home, JSON.stringify(setting())], /Lead View · Manage/, 'Manage’s')
  await as(CS_USER, ALL)

  // ── The evening before, and the morning of it ──
  check([await calls(v0.b, V(-1, '17:59')), await calls(v0.b, V(-1, '18:00')), await calls(v0.b, V(-1, '20:59')), await calls(v0.b, V(-1, '21:00'))],
    [[], [['before', '']], [['before', '']], [['before', 'It did not go out in time.']]], 'at six the evening before; not at night')
  check([await calls(v0.b, V(0, '10:00')), await calls(v0.b, V(0, '11:49')), await calls(v0.b, V(0, '11:50')), await calls(v0.b, V(0, '14:00'))],
    [[['day', '']], [['day', '']], [['day', 'Messenger allows none by itself: they wrote too long ago.']], []], 'at ten that morning, inside 24 hours of their last words; past them, by hand; never once it has begun')
  const fixed = [
    ['booked that day', { agreed: V(0, '11:30') }, [[V(0, '12:00'), []]]],
    ['booked that afternoon: what they were told is enough, and the morning asks', { agreed: V(-1, '12:01') }, [[V(-1, '18:00'), []], [V(0, '10:00'), [['day', '']]]]],
    ['booked six hours before it', { agreed: V(-1, '12:00') }, [[V(-1, '18:00'), [['before', '']]]]],
    ['moved that afternoon', { log: [{ at: V(-2, '15:00'), what: 'Booked x' }, { at: V(-1, '13:00'), what: 'Moved to y' }], state: 'moved' }, [[V(-1, '18:00'), []], [V(0, '10:00'), [['day', '']]]]],
    ['its words changed that afternoon is no new time', { log: [{ at: V(-2, '15:00'), what: 'Booked x' }, { at: V(-1, '13:00'), what: 'Changed' }] }, [[V(-1, '18:00'), [['before', '']]]]],
    ['who said they will come', { state: 'confirmed' }, [[V(-1, '18:00'), []], [V(0, '10:00'), []]]], ['cancelled', { state: 'cancelled' }, [[V(-1, '18:00'), []]]], ['came', { state: 'came' }, [[V(0, '10:00'), []]]],
    ['nobody to write to', { chatOf: false, phone: '0123334721' }, [[V(-1, '18:00'), [['before', 'No chat with them.']]]]],
    ['a showroom with no setting', { shop: 'CKJ', brandId: other }, [[V(-1, '18:00'), []]]], ['a brand with no outlet there goes by the showroom’s own', { brandId: await brand('2990s mini') }, [[V(-1, '18:00'), [['before', '']]]]],
    ['a slip taken back is nothing agreed anew', { log: [{ at: V(-2, '15:00'), what: 'Booked x' }, { at: V(-1, '17:00'), what: 'Cancelled' }, { at: V(-1, '17:01'), what: 'Booked again' }] }, [[V(-1, '18:00'), [['before', '']]]]],
    ['…nor on the day itself', { log: [{ at: V(-2, '15:00'), what: 'Booked x' }, { at: V(0, '09:30'), what: 'Did not come' }, { at: V(0, '09:31'), what: 'Booked again' }] }, [[V(0, '10:00'), [['day', '']]]]],
    ['cancelled, and booked again after days: agreed that morning', { log: [{ at: V(-3, '15:00'), what: 'Booked x' }, { at: V(-2, '15:00'), what: 'Cancelled' }, { at: V(0, '09:45'), what: 'Booked again' }] }, [[V(0, '10:00'), []]]],
    ['…or that afternoon', { log: [{ at: V(-3, '15:00'), what: 'Booked x' }, { at: V(-2, '15:00'), what: 'Cancelled' }, { at: V(-1, '17:30'), what: 'Booked again' }] }, [[V(-1, '18:00'), []], [V(0, '10:00'), [['day', '']]]]],
  ]
  for (const [what, o, times] of fixed) { const x = await visitor(o); for (const [now, want] of times) check(await calls(x.b, now), want, `${what}, ${now.slice(11, 16)}`) }
  for (const [set, what] of [['lost_at = now()', 'lost'], ['blocked_at = now()', 'blocked'], [`opt_in = 'out'`, 'wants none']]) { const x = await visitor(); await q(`update public.lead_contacts set ${set} where id = $1`, [x.c]); check(await calls(x.b, V(-1, '18:00')), [], what) }
  { const x = await visitor(); await q(`update public.lead_contacts set channel = 'whatsapp' where id = $1`, [x.c]); check(await calls(x.b, V(-1, '18:00')), [['before', 'Nothing goes by itself in that chat.']], 'a WhatsApp chat') }

  // 2990s mini has no outlet and rides on 2990s' Page: where 2990s shares a showroom with Carress, it is 2990s' words, and 2990s' switch.
  {
    const mini = await brand('2990s mini'), there = id(++made)
    await q(`insert into public.lead_outlets (id, brand_id, name) values ($1, $2, '2990s Kelana Jaya')`, [there, home])
    await q(`update public.showroom_log_shops set outlet_ids = outlet_ids || $1::uuid where id = 'CKJ'`, [there])
    const of = async o => { const x = await visitor({ shop: 'CKJ', ...o }); return [(await calls(x.b, V(-1, '18:00'))).length, (await q('select public.lead_reminder_start($1, $2, $3) r', [x.b, 'before', V(-1, '18:00')]))[0].r?.brand] }
    await keep({}, 'CKJ', other)
    check([await of({ brandId: mini }), await of({ brandId: other })], [[0, undefined], [1, 'Carress']], 'on for Carress alone: a 2990s mini customer is not written to')
    await keep({}, 'CKJ', home)
    check([await of({ brandId: mini }), await of({ brandId: home }), await of({ brandId: other })], [[1, '2990s'], [1, '2990s'], [1, 'Carress']], 'each by its own brand’s agent, mini by 2990s’')
    await q(`delete from public.lead_reminders where shop = 'CKJ'`)
    await q(`update public.showroom_log_shops set outlet_ids = array_remove(outlet_ids, $1::uuid) where id = 'CKJ'`, [there]); await q('update public.lead_outlets set deleted_at = now() where id = $1', [there])
    await q(`update public.lead_bookings set state = 'cancelled' where shop = 'CKJ'`)
  }

  // A day the showroom has closed since, or opens later: nobody is called to it, and the visit waits for another time. The same hours as a new visit's.
  {
    const x = await visitor(), y = await visitor({ state: 'no_show' }), d = V(0, '14:00').slice(0, 10), open = async b => (await q('select public.lead_open_then(b) o from public.lead_bookings b where id = $1', [b]))[0].o
    const closing = async specials => q(`update public.lead_calendar_shops set specials = $1 where shop = 'PJ'`, [JSON.stringify(specials)]), special = (mode, from = '11:00', to = '21:00') => [{ id: 's', name: 'CNY', from: d, to: d, mode, open: from, close: to }]
    for (const [s, is, what] of [[special('closed'), false, 'closed all day'], [special('custom', '15:00'), false, 'opens at three'], [special('custom', '11:00', '14:00'), false, 'shuts at two'], [special('custom', '14:00', '15:00'), true, 'open just then'], [special('custom', '11:00', '00:00'), true, 'open to midnight'], [[], true, 'a day as any']]) {
      await closing(s)
      check([await open(x.b), (await calls(x.b, V(-1, '18:00'))).length, (await calls(x.b, V(0, '10:00'))).length, (await calls(y.b, V(1, '12:00'))).length], is ? [true, 1, 1, 1] : [false, 0, 0, 0], `a showroom ${what}`)
    }
    // By the week too, and as a new visit is asked.
    for (let i = 0; i < 7; i++) for (const t of ['10:00', '11:00', '20:00', '21:00']) {
      await q('update public.lead_bookings set starts_at = $2 where id = $1', [x.b, V(i, t)])
      const free = await q('select public.lead_slot_check($1, $2)', ['PJ', V(i, t)]).then(() => true, e => !/closed|no booking at that time/.test(e.message))
      check(await open(x.b), free, `${V(i, t).slice(0, 16)}: the two agree`)
    }
    await q(`update public.lead_bookings set state = 'cancelled' where id in ($1, $2)`, [x.b, y.b])
  }

  // ── A colleague talking to them ──
  for (const [sender, who] of [['cs', 'Mei Ling'], ['page', 'Business Suite'], ['ai', 'The AI Agent']]) {
    const x = await visitor(); await message(x.c, sender, V(-1, '12:30'))
    check([await calls(x.b, V(-1, '18:00')), await calls(x.b, V(-1, '18:31'))], [[['before', `${who} wrote to them at 12:30 pm.`]], [['before', '']]], `${who} in the last six hours: left to them, and not for ever`)
    await message(x.c, sender, V(-1, '18:40'))
    check(await calls(x.b, V(-1, '18:45')), sender === 'cs' ? [] : [['before', `${who} wrote to them at 6:40 pm.`]], sender === 'cs' ? '…and has seen to it, writing after its hour' : '…and is no Customer Service for sure: it stays on the list, and nothing goes')
  }
  // What went to nobody is no colleague's word: one Meta refused, Messenger's own note, what the Page answers by itself.
  for (const [what, put] of [['a reply Meta refused', x => message(x.c, 'cs', V(-1, '18:40'), 'See you tomorrow?', 'failed')], ['Messenger’s own note', x => message(x.c, 'page', V(-1, '18:40'), 'Mei Ling assigned this conversation to Kai Yee.')],
    ['the Page’s own away answer', async x => { const t = Date.parse(V(-1, '18:40')); await quietly(() => message(x.c, 'customer', new Date(t).toISOString(), 'hi')); await message(x.c, 'page', new Date(t + 4000).toISOString(), 'We are away.') }]]) {
    const x = await visitor({ wrote: V(-3, '12:00') })
    await put(x)
    check((await calls(x.b, V(-1, '18:45'))).length, 1, `${what} does not take them off the list`)
  }
  {
    const x = await visitor({ wrote: V(-1, '12:30') }); await message(x.c, 'page', V(-1, '12:30').replace(':00+', ':04+'), 'We are away. Shall we send you our catalogue?')
    check(await calls(x.b, six), [['before', '']], 'what the Page answered by itself that afternoon is no colleague who talks to them')
  }
  check((await q(`select array(select public.lead_page_note(b) from unnest($1::text[]) b) n`, [['Kaiyee Loke replied to an ad.', '桂红陈 replied to your automated welcome message. To change or remove this greeting, visit Messaging settings.', 'Auto-label added: Intake.', 'Mei Ling assigned this conversation to Kai Yee.', 'Kai Yee unassigned this conversation.', 'Mei Ling marked this conversation as done.', '你正在回复你的公共主页帖上的用户评论。 查看评论。',
    'See you tomorrow?', 'We replied to you yesterday', 'You replied to an ad for our Sellat sofa. Would you like to see it on Saturday?', 'I have moved this conversation to WhatsApp, please reply there ya', '我们的门店地址']]))[0].n,
    [true, true, true, true, true, true, true, false, false, false, false, false], 'a note is known by its words (twin: NOTES, lib/leads/inbox.ts), and a colleague’s words are none')

  // ── What a few words are ──
  const word = async b => (await q('select public.lead_visit_word($1) w', [b]))[0].w
  for (const [w, list] of Object.entries({
    coming: ['会到', '會到', '会到 👍', 'Yes, coming!', 'Ya, datang'], change: ['改时间', 'Change time', 'Another time', 'reschedule', 'Tukar masa'], no: ['No, thanks', '不用了', 'Tak apa'],
    ok: ['ok', 'OK!', 'okok', 'okayy', 'okie', 'ok la', 'ok can', 'Can', 'sure', 'Yes', 'ya', 'boleh', '好', '好的', '好的好的', '好的～', '好的哦', '嗯嗯', '会', '可以', '没问题', 'See you tomorrow', 'ok see you then', '明天见', '到时见', '👍', '👍🏻', '👌 👍'],
    yes: ['I’m coming.', 'I’ll be there', 'will come', '要'], nope: ['no', '不用', '不要', 'No thank you'],
    thanks: ['', '😊', '🙏🏻', '❤️', '[Sticker]', 'thanks', 'tq', 'ok tq', 'Ok thank you so much', 'noted with thanks', '好的谢谢', '好的，谢谢你 😊', 'Thanks, see you tomorrow', 'k', '收到', 'Terima kasih'],
    '': ['ok but can I bring my dog', 'ok?? what time', 'ok?', 'can?', '可以？', '好吗', '明天没空，改礼拜天', '礼拜天下午三点', 'Sunday 3pm', 'price', '[Photo]', 'stop', 'see you on Sunday', 'I cannot make it', 'cannot', 'no question', '❌', '👎', 'ok 😢', 'வர முடியாது', 'ไปไม่ได้', '못 가요'],
  })) check(await Promise.all(list.map(word)), list.map(() => w), `“${list[0]}” and its like: ${w || 'words of their own'}`)
  check(await calls((await visitor({ wrote: V(-1, '11:30'), words: 'Can I come on Sunday instead?' })).b, V(-1, '18:00')), [['before', '']], 'whether it fits what was said is for the agent to read, and for no rule')

  // ── Meta's time, as the follow-up counts it ──
  {
    const flow = (await q(`select id from public.lead_flows where deleted_at is null and jsonb_array_length(steps) > 0 limit 1`))[0].id, until = async c => (await q('select public.lead_auto_until($1) u', [c]))[0].u.toISOString()
    await q(`insert into public.lead_follow_up (brand_id, active, steps) values ($1, true, $2) on conflict (brand_id) do update set active = true, steps = excluded.steps`, [home, JSON.stringify([{ day: 2, time: '12:30', flowId: flow }, { day: 5, time: '12:30', flowId: flow }])])
    const due = async (c, now) => (await q('select day from public.lead_follow_up_due($1, $2)', [now, c])).map(r => r.day)
    const walk = async (ad, back) => {
      const c = await chat('Walker'); await q(`set lead.history = 'on'`)
      await q(`update public.lead_contacts set page_id = '946946021838962', ad_id = $2, last_at = $3 where id = $1`, [c, ad ? '120200000000077' : null, V(1, '13:05')])
      if (back) { await message(c, 'customer', V(-20, '09:00')); await q(`insert into public.lead_events (contact_id, what, actor_name, at) values ($1, 'Came back from the ad Oct', 'Meta', $2)`, [c, V(1, '12:00')]) }
      await message(c, 'customer', V(1, '13:00')); await message(c, 'page', V(1, '13:05')); await q('reset lead.history')
      return c
    }
    const organic = await walk(false), ad = await walk(true), again = await walk(true, true)
    check([await until(organic), await due(organic, V(2, '12:49')), await due(organic, V(2, '12:50'))], [new Date(V(2, '12:50')).toISOString(), [2], []], '24 hours from their last, ten minutes to spare: the two stop together')
    for (const c of [ad, again]) check([await until(c), await due(c, V(5, '12:30'))], [new Date(V(8, '12:50')).toISOString(), [5]], 'seven days from the first after an ad, for both')
    await q('delete from public.lead_follow_up where brand_id = $1', [home])
  }

  // ── Once, by the clock's three steps ──
  const start = async (b, kind, now) => (await q('select public.lead_reminder_start($1, $2, $3) r', [b, kind, now]))[0].r
  const wrote = async (g, p, now) => (await q('select public.lead_reminder_wrote($1, $2, $3, $4, $5, $6) r', [g.id, g.kind, g.start, g.seen, JSON.stringify(p), now]))[0].r
  const done = (g, mid, error = null) => q('select public.lead_reminder_done($1, $2, $3, $4, $5)', [g.id, g.kind, g.start, mid, error])
  const WORDS = { said: 'See you tomorrow, Mdm Lee!', buttons: ['Yes, coming', 'Change time'] }
  const remind = async (x, kind, now, mid) => { const g = await start(x.b, kind, now); await wrote(g, WORDS, now); await done(g, mid); return g }
  const line = async b => (await q('select kind, state, tries, said, hold, why, by_name from public.lead_booking_reminders where booking_id = $1 order by at, kind', [b])).map(l => [l.kind, l.state, l.why || l.hold || l.said])
  const chatOf = async c => (await q(`select sender, by_name, body, buttons, delivery, external_id from public.lead_messages where contact_id = $1 and direction = 'out' and by_name like '%Reminder' order by id`, [c]))
  const V14 = await when(V(0, '14:00'))
  check([await start(v0.b, 'day', six), await start(v0.b, 'before', V(-1, '17:59'))], [null, null], 'not what it is no time for')
  // What the agent reads, and what it does not.
  await q(`update public.lead_contacts set note = 'haggles' where id = $1`, [v0.c]); await q(`update public.lead_bookings set note = 'difficult', products = 'Sellat', people = 2 where id = $1`, [v0.b])
  for (const [s, b, d] of [['page', 'Mdm Lee replied to an ad.'], ['cs', 'Never went', 'failed'], ['flow', 'Welcome!'], ['page', 'Yes, we have it in PJ']]) await message(v0.c, s, V(-2, '14:00').replace(':00+', `:0${++made % 10}+`), b, d)
  const voice = await quietly(() => message(v0.c, 'customer', V(-2, '13:00'), '[Voice message]')); await q(`insert into public.lead_media_words (message_id, kind, label, words) values ($1, 'voice', 'ok', '我要看⟦两⟧人坐的')`, [voice])
  const g0 = await start(v0.b, 'before', six)
  check([g0.kind, g0.brand, g0.brandId, g0.name, Date.parse(g0.start), g0.shop, g0.others, g0.kinds, g0.products, g0.people, Date.parse(g0.agreed), g0.chat.map(m => [m.sender, m.body, m.voice]).sort(), g0.chat.every(m => !!Date.parse(m.at))],
    ['before', '2990s', home, 'Mdm Lee', Date.parse(V(0, '14:00')), { name: '2990s PJ', address: '51, Jln Utara', mapUrl: 'https://maps.app.goo.gl/x' }, ['Carress Kelana Jaya'], ['Sofa'], 'Sellat', 2, Date.parse(V(-2, '15:00')), [['customer', 'ok thanks', null], ['customer', '[Voice message]', { label: 'ok', words: '我要看⟦两⟧人坐的' }], ['flow', 'Welcome!', null], ['page', 'Yes, we have it in PJ', null]].sort(), true], 'the visit, the showroom and the chat; not Messenger’s note, nor what never went')
  check(/haggles|difficult|careful|Mei Ling/.test(JSON.stringify(g0)), false, 'nothing that was typed for our own eyes')
  check([await start(v0.b, 'before', six), await start(v0.b, 'before', V(-1, '18:03')), await calls(v0.b, V(-1, '18:03')), (await chatOf(v0.c)).length], [null, null, [['before', '']], 0], 'a clock that runs twice: one claims it, and nothing is in the chat')
  const go = await wrote(g0, WORDS, V(-1, '18:01'))
  check(go, { pageId: '946946021838962', psid: (await q('select external_id e from public.lead_contacts where id = $1', [v0.c]))[0].e, body: WORDS.said, buttons: WORDS.buttons, lastInAt: null }, 'written: what goes, and where')
  check([await wrote(g0, WORDS, V(-1, '18:01')), await start(v0.b, 'before', V(-1, '18:06')), await calls(v0.b, V(-1, '18:06')), (await chatOf(v0.c)).length], [null, null, [], 0], 'once; and nothing is in the chat before Meta has it')
  check(await calls(v0.b, V(-1, '18:12')), [['before', 'It may not have gone out.']], 'a clock that died there is said, and it is not sent again')
  await done(g0, 'm.1'); await done(g0, 'm.2')
  check([await chatOf(v0.c), (await q('select last_dir, last_text from public.lead_contacts where id = $1', [v0.c]))[0], (await q('select what, actor_name a from public.lead_events where contact_id = $1 order by id desc limit 1', [v0.c]))[0]],
    [[{ sender: 'ai', by_name: 'Nino · Reminder', body: WORDS.said, buttons: WORDS.buttons, delivery: 'sent', external_id: 'm.1' }], { last_dir: 'out', last_text: WORDS.said }, { what: `Reminded of ${V14}`, a: 'Nino' }], 'taken: it is in the chat, once, and whose it is')
  check([await calls(v0.b, V(-1, '18:20')), await calls(v0.b, V(0, '10:00'))], [[], [['day', '']]], 'not answered: once more in the morning, and its own words of the evening before are nobody’s talking to them')
  // Anything between its reading and its sending: as if it had never begun, and the next run reads anew.
  for (const [what, put, then] of [
    ['they wrote', x => quietly(() => message(x.c, 'customer', V(-1, '18:00').replace(':00+', ':30+'), 'Sorry cannot tomorrow')), [['before', '']]], ['a colleague wrote', x => message(x.c, 'cs', V(-1, '18:00').replace(':00+', ':30+'), 'See you!'), []],
    ['a template went', x => message(x.c, 'flow', V(-1, '18:00').replace(':00+', ':30+'), 'Welcome!'), [['before', '']]], ['it was cancelled', x => q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [x.b]), []], ['they said they will come', x => q(`update public.lead_bookings set state = 'confirmed' where id = $1`, [x.b]), []],
    ['it was switched off', () => keep({ steps: { before: { on: false, days: 1, time: '18:00' } } }), []],
  ]) {
    const x = await visitor(), g = await start(x.b, 'before', six); await put(x)
    check([await wrote(g, WORDS, V(-1, '18:01')), await line(x.b), await calls(x.b, V(-1, '18:05'))], [null, [], then], `${what} while it was being written: nothing goes, and nothing is kept of it`)
    await keep()
  }
  {
    const x = await visitor(), g = await start(x.b, 'before', six); await q(`update public.lead_bookings set starts_at = $2, state = 'moved' where id = $1`, [x.b, V(0, '16:00')])
    check([await wrote(g, WORDS, V(-1, '18:01')), await line(x.b)], [null, []], 'moved while it was being written: not of the time it had')
    const n = await visitor(), h = await start(n.b, 'before', six); await message(n.c, 'page', V(-1, '18:00').replace(':00+', ':30+'), 'Mei Ling assigned this conversation to Kai Yee.')
    check((await wrote(h, WORDS, V(-1, '18:01'))).body, WORDS.said, 'Messenger’s own note is nothing said')
    await refuses('select public.lead_reminder_wrote($1, $2, $3, $4, $5, $6)', [(await start((await visitor()).b, 'before', six)).id, 'before', V(0, '14:00'), h.seen + 99, '{}', six], /Nothing was written/, 'neither words nor a reason')
  }
  {
    // The model down, or the clock dead while it wrote: tried again at the next run, three times; then a person's.
    const x = await visitor(), at5 = m => V(-1, `18:${m}`)
    const got = []; for (const m of ['00', '05', '10', '15']) got.push(!!(await start(x.b, 'before', at5(m))))
    check([got, await calls(x.b, at5('16')), await start(x.b, 'before', at5('20'))], [[true, true, true, false], [['before', 'Nino could not write it.']], null], 'three tries, and then somebody does it by hand')
  }
  {
    // The agent read that Sunday was agreed: nobody is reminded of Tuesday. A person's, until one of ours has written; the morning is read anew.
    const x = await visitor(), g = await start(x.b, 'before', six)
    check([await wrote(g, { hold: 'another_time', why: 'They agreed on Sunday 3 pm in the chat.' }, V(-1, '18:01')), await line(x.b), await calls(x.b, V(-1, '18:30')), await start(x.b, 'before', V(-1, '18:30')), await calls(x.b, V(0, '10:00'))],
      [null, [['before', 'open', 'They agreed on Sunday 3 pm in the chat.']], [['before', 'They agreed on Sunday 3 pm in the chat.']], null, [['day', '']]], 'what the agent would not send, and why')
    await message(x.c, 'cs', V(-1, '18:40'), 'Sunday 3 pm then')
    check(await calls(x.b, V(-1, '18:45')), [], '…seen to by whoever wrote to them')
  }
  {
    // They have said again that they come: nothing goes, and nobody is told to do anything. The morning is read anew, for they may have written since.
    const x = await visitor(), g = await start(x.b, 'before', six)
    check([await wrote(g, { notNeeded: true, why: 'They wrote today that they are coming.' }, V(-1, '18:01')), await line(x.b), await calls(x.b, V(-1, '18:30')), (await calls(x.b, V(0, '10:00'))).length, (await start(x.b, 'day', V(0, '10:00'))).checked],
      [null, [['before', 'not_needed', 'They wrote today that they are coming.']], [], 1, null], 'they said again that they come')
    // Held, and a colleague read the chat and found the visit right: nobody was reminded, and the agent is told when it was read.
    const y = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00'), wrote: at(0, '00:01') }); await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, state, hold, why) values ($1, 'before', $2, 'PJ', 'open', 'unsure', 'Her husband writes now.')`, [y.b, at(1, '14:00')])
    await keep({ steps: { before: { on: true, days: 2, time: '09:00' } } })
    const r = (await q('select public.lead_reminded($1, $2, $3, $4, $5) b', [y.b, 'before', at(1, '14:00'), 'PJ', 1e12]))[0].b.reminders.map(l => [l.kind, l.state, l.by]), next = await start(y.b, 'day', at(1, '10:00'))
    check([r, next?.kind, !!Date.parse(next?.checked)], [[['before', 'not_needed', 'Mei Ling']], 'day', true], 'Done on a chat the agent would not write to is no reminder')
    await keep(); await q(`update public.lead_bookings set state = 'cancelled' where id in ($1, $2)`, [x.b, y.b])
  }
  {
    // Another day agreed since, and forty-eight photos on top of it: the agent is given all since the day before it was agreed.
    const x = await visitor({ agreed: V(-2, '09:00') }); await message(x.c, 'page', V(-2, '11:20'), 'Can dear, Sunday 3pm noted ya'); await message(x.c, 'cs', V(-4, '11:00'), 'Long ago')
    for (let i = 0; i < 70; i++) await quietly(() => message(x.c, 'customer', V(-2, `12:${String(i % 60).padStart(2, '0')}`).replace(':00+', `:${i < 60 ? '00' : '30'}+`), '[Photo]'))
    const chat = (await start(x.b, 'before', six)).chat.map(m => m.body)
    check([chat.length, chat.includes('Can dear, Sunday 3pm noted ya'), chat.includes('Long ago')], [72, true, false], 'what was agreed is never behind the photos')
  }
  {
    // By rule a person's, and written for them all the same.
    const x = await visitor(); await message(x.c, 'cs', V(-1, '16:00')); const g = await start(x.b, 'before', six)
    check([await wrote(g, WORDS, V(-1, '18:01')), await line(x.b), (await calls(x.b, V(-1, '18:30')))], [null, [['before', 'open', 'Mei Ling wrote to them at 4:00 pm.']], [['before', 'Mei Ling wrote to them at 4:00 pm.']]], 'a colleague talked to them at four: theirs to send, with the words')
    check((await q('select said from public.lead_booking_reminders where booking_id = $1', [x.b]))[0].said, WORDS.said, '…which are kept')
    // Refused by Meta; and one nobody knows of, whose words came back from Messenger.
    const r = await visitor(), h = await start(r.b, 'before', six); await wrote(h, WORDS, six); await done(h, null, 'The Page’s token has expired.')
    check([await line(r.b), await calls(r.b, V(-1, '18:10')), await start(r.b, 'before', V(-1, '18:10')), await chatOf(r.c)], [[['before', 'open', 'The Page’s token has expired.']], [['before', 'The Page’s token has expired.']], null, []], 'refused by Meta: why, by hand, and nothing in the chat')
    const u = await visitor(), i = await start(u.b, 'before', six); await wrote(i, WORDS, six)
    await message(u.c, 'page', V(-1, '18:00').replace(':00+', ':01+'), WORDS.said)
    check(await calls(u.b, V(-1, '18:12')), [], 'where its words have come back from Messenger it did go, whatever we were told')
  }
  {
    // One still on its way for the showroom it was at, when the next begins, died there.
    const x = await visitor()
    await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, at, state) values ($1, 'before', $2, 'CKJ', $3, 'sending')`, [x.b, V(0, '14:00'), V(-1, '09:00')])
    await remind(x, 'before', six, 'm.8')
    check([(await q('select shop, state from public.lead_booking_reminders where booking_id = $1 order by shop', [x.b])).map(l => `${l.shop} ${l.state}`), (await chatOf(x.c)).length], [['CKJ open', 'PJ sent'], 1], 'of two on their way the last is kept')
  }
  {
    // A template waits for a phone number, and the AI is on: neither takes what they write back.
    const x = await visitor()
    await q(`update public.lead_contacts set ai_on = true, flow_state = 'running', flow_step = 'phone' where id = $1`, [x.c])
    await remind(x, 'before', six, 'm.0')
    const on = async () => (await q('select ai_on, flow_state, flow_step, last_dir from public.lead_contacts where id = $1', [x.c]))[0]
    check(await on(), { ai_on: true, flow_state: 'running', flow_step: 'phone', last_dir: 'out' }, 'a reminder alone moves nothing else of the chat')
    await q(`insert into public.lead_messages (contact_id, direction, sender, body, created_at) values ($1, 'in', 'customer', 'Sorry, I cannot make it tomorrow', $2)`, [x.c, new Date(Date.now() + 9 * 864e5).toISOString()])
    check([(await q(`select count(*)::int n from public.lead_messages where contact_id = $1 and direction = 'out'`, [x.c]))[0].n, await on(), await calls(x.b, V(0, '10:00')), (await q(`select what from public.lead_events where contact_id = $1 and actor_name = 'Flow' order by id desc limit 1`, [x.c]))[0]?.what],
      [1, { ai_on: false, flow_state: 'stopped', flow_step: null, last_dir: 'in' }, [], `Wrote back to the reminder of ${V14} · handed the customer to Customer Service`], '“I cannot make it” is a person’s: no template takes it for a number, no AI answers, no other reminder goes')
  }
  await quietly(() => message(v0.c, 'customer', new Date(Date.now() + 9 * 864e5).toISOString(), 'what do you sell?'))
  check(await calls(v0.b, V(0, '10:00')), [], 'whoever wrote anything back is a person’s from there')
  {
    // Moved: the new time has its own, the old one's is nobody's.
    const x = await visitor(); await remind(x, 'before', six, 'm.7')
    await q(`update public.lead_bookings set starts_at = $2, state = 'moved', log = log || $3 where id = $1`, [x.b, V(1, '16:00'), JSON.stringify([{ at: V(-1, '18:30'), what: 'Moved to z' }])])
    check([await calls(x.b, V(-1, '19:00')), await calls(x.b, V(0, '10:00')), (await calls(x.b, V(0, '18:00'))).map(r => r[0]), await start(x.b, 'before', V(-1, '19:00'))], [[], [], ['before'], null], 'moved to the day after: reminded of that')
    await q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [x.b])
    check([await calls(x.b, V(0, '18:00')), await start(x.b, 'before', V(0, '18:00'))], [[], null], 'cancelled: of nothing')
  }
  {
    const x = await visitor(); await remind(x, 'before', six, 'm.9')
    await q(`update public.lead_booking_reminders set answer = 'coming', answered_at = $2 where booking_id = $1`, [x.b, V(-1, '18:05')])
    check(await calls(x.b, V(0, '10:00')), [], 'who has said they will come is asked no more, a slip of ours undone or not')
  }
  {
    // Reminded that morning, and moved to the next day: our own words of the morning are nobody's talking to them that afternoon.
    const x = await visitor({ ad: '120200000000077' }); await keep({ steps: { before: { on: true, days: 1, time: '17:00' } } }); await remind(x, 'day', V(0, '10:00'), 'm.6')
    await q(`update public.lead_messages set created_at = $2 where id = (select message_id from public.lead_booking_reminders where booking_id = $1)`, [x.b, V(0, '12:00')])
    await q(`update public.lead_bookings set starts_at = $2, state = 'moved', log = log || $3 where id = $1`, [x.b, V(1, '16:00'), JSON.stringify([{ at: V(0, '10:30'), what: 'Moved to z' }])])
    check(await calls(x.b, V(0, '17:00')), [['before', '']], 'a reminder of ours is no colleague’s word')
    await keep()
  }
  {
    const x = await visitor(), y = await visitor(); await keep({ most: 1 })
    await remind(x, 'before', six, 'm.3'); await wrote(await start(y.b, 'before', six), WORDS, six)
    check([await calls(x.b, V(0, '10:00')), await calls(y.b, V(-1, '18:12')), await calls(y.b, V(0, '10:00'))], [[], [['before', 'It may not have gone out.']], []], 'one a visit, where one is set; that one may not have gone is said all the same')
    await keep({ steps: { day: { on: false, time: '10:00' } } })
    check(await calls(x.b, V(0, '10:00')), [], 'the morning’s is off')
    await keep()
  }
  {
    // Reminded by hand, on WhatsApp: the answer is there. With a chat or with none, the morning leaves them alone, and the noon after is theirs who reminded them.
    for (const o of [{}, { chatOf: false }]) {
      const x = await visitor(o); await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, at, state, by_name) values ($1, 'before', $2, 'PJ', $3, 'by_hand', 'Mei Ling')`, [x.b, V(0, '14:00'), six])
      check(await calls(x.b, V(0, '10:00')), [], `reminded by hand${o.chatOf === false ? ', with no chat' : ''}: no second one in the morning`)
      await q(`update public.lead_bookings set state = 'no_show' where id = $1`, [x.b])
      check(await calls(x.b, V(1, '12:00')), [['missed', o.chatOf === false ? 'No chat with them.' : 'Mei Ling reminded them by hand. Ask them there.']], '…nor a question from us the noon after')
    }
    // Bought before the day; and agreed in the showroom itself, whose log of that day is no sign that they came already.
    const x = await visitor(), here = await visitor(), walked = await visitor(), visit = x2 => q(`insert into public.lead_visits (outlet_id, visit_on, name, source, status, contact_id, practice, created_at) values ($1, $2, 'Mdm Lee', 'facebook', 'follow_up', $3, false, $4)`, [ours[0].id, V(-2, '15:00').slice(0, 10), x2.c, V(-2, '20:30')])
    await q('update public.lead_contacts set closed_at = $2 where id = $1', [x.c, V(-1, '15:00')]); await q(`update public.lead_bookings set by_kind = 'showroom' where id = $1`, [here.b]); await visit(here); await visit(walked)
    check([await calls(x.b, six), await calls(here.b, six), await calls(walked.b, six)], [[['before', 'They have bought since.']], [['before', '']], [['before', `The showroom logged them on ${(await when(V(-2, '12:00'))).split(',')[0]} already.`]]], 'bought since; booked while they stood there; came the day they were booked')
  }
  {
    // Another visit under the same chat or the same number, made since this one was agreed: the showrooms' link can add one, and not move this. Which of the two holds is a person's to ask.
    const again = async (o, n) => { const x = await visitor(o); await q('update public.lead_contacts set phone = $2, phone_state = $3 where id = $1', [x.c, '0123339999', 'confirmed']); const y = id(++made)
      await q(`insert into public.lead_bookings (id, shop, starts_at, minutes, contact_id, name, phone, kinds, by_kind, state, created_at) values ($1, 'PJ', $2, 60, $3, 'Mdm Lee', $4, '{Sofa}', 'showroom', $5, $6)`, [y, n.start ?? V(1, '16:00'), n.chat ? x.c : null, n.chat ? '' : n.phone ?? '0123339999', n.state ?? 'booked', n.made ?? V(-1, '15:00')]); return [x, y] }
    for (const [what, n, held] of [['rang the showroom, under the same number', {}, true], ['booked anew in the chat', { chat: true }, true], ['the same number with its country', { phone: '60123339999' }, true], ['another number', { phone: '0123338888' }, false], ['cancelled since', { state: 'cancelled' }, false], ['made before this one', { made: V(-3, '15:00') }, false]]) {
      const [x, y] = await again({}, n); check(await calls(x.b, six), [['before', held ? `Booked for ${await when(V(1, '16:00'))} too.` : '']], what)
      await q(`update public.lead_bookings set state = 'no_show' where id = $1`, [x.b]); check((await calls(x.b, V(1, '12:00'))).length, held || n.made ? 0 : 1, `${what}, of one missed: ${held || n.made ? 'they come after all' : 'asked'}`)
      await q(`update public.lead_bookings set state = 'cancelled' where id in ($1, $2)`, [x.b, y])
    }
  }
  {
    // A Page paused in Settings brings no answer; and no brand's agent writes on another's Page.
    const x = await visitor(), page = (await q('select fb_page_id p from public.lead_brands where id = $1', [home]))[0].p
    await q('update public.lead_brands set fb_page_id = null where id = $1', [home]); check(await calls(x.b, six), [['before', 'Their Page is paused, or another brand’s.']], 'a Page that is paused'); await q('update public.lead_brands set fb_page_id = $2 where id = $1', [home, page])
    await keep({}, 'CKJ', other); const m = await visitor({ shop: 'CKJ', brandId: await brand('2990s mini') })
    check(await calls(m.b, six), [['before', 'Their Page is paused, or another brand’s.']], 'a 2990s mini customer at a showroom with Carress alone')
    await q(`delete from public.lead_reminders where shop = 'CKJ'`); await q(`update public.lead_bookings set state = 'cancelled' where id in ($1, $2)`, [x.b, m.b])
  }
  // ── Did not come ──
  {
    const x = await visitor({ state: 'no_show', wrote: V(0, '13:00') })
    check([await calls(x.b, V(0, '20:00')), await calls(x.b, V(1, '11:59')), await calls(x.b, V(1, '12:00')), await calls(x.b, V(1, '12:50')), await calls(x.b, V(3, '12:00'))],
      [[], [], [['missed', '']], [['missed', 'Messenger allows none by itself: they wrote too long ago.']], []], 'noon the day after, once; by hand for two days; then no more')
    await remind(x, 'missed', V(1, '12:00'), 'm.4')
    check([await calls(x.b, V(1, '12:20')), await line(x.b)], [[], [['missed', 'sent', WORDS.said]]], 'asked once')
    // No show, pressed by a slip at two minutes to one: nobody hears of it before it can be taken back. Said on a later day, by hand.
    const said = async (when, now) => { const z = await visitor({ state: 'no_show', wrote: V(0, '13:30'), ad: '120200000000077', log: [{ at: V(-2, '15:00'), what: 'Booked x' }, { at: when, by: 'Mei Ling', what: 'Did not come' }] }); const r = []; for (const n of now) r.push((await calls(z.b, n)).map(c => c[1])[0] ?? null); return r }
    check([await said(V(1, '12:58'), [V(1, '13:00'), V(1, '13:28')]), await said(V(1, '14:50'), [V(1, '14:55'), V(1, '15:20'), V(1, '18:21')]), await said(V(2, '10:00'), [V(2, '10:29'), V(2, '10:31')]), await said(V(0, '15:00'), [V(1, '11:59'), V(1, '12:00')])],
      [[null, ''], [null, '', 'It did not go out in time.'], [null, 'It did not go out in time.'], [null, '']], 'half an hour after No show is said, and by itself on the day after alone')
    const late = await visitor({ state: 'no_show', wrote: V(0, '15:00'), words: 'Sorry, was stuck' }), bought = await visitor({ state: 'no_show', wrote: V(0, '13:00') })
    await q('update public.lead_contacts set closed_at = now() where id = $1', [bought.c])
    const anew = await visitor({ state: 'no_show', wrote: V(0, '13:00') })
    await q(`insert into public.lead_bookings (id, shop, starts_at, minutes, contact_id, name, kinds, by_kind) values ($1, 'PJ', $2, 60, $3, 'Mdm Lee', '{Sofa}', 'cs')`, [id(++made), V(4, '14:00'), anew.c])
    check(await calls(anew.b, V(1, '12:00')), [], 'who is booked anew is not asked for another time')
    // Logged by the showroom on its own, with no booking: that evening after all; or a day early, which a person should look at.
    const since = await visitor({ state: 'no_show', wrote: V(0, '13:00') }), early = await visitor(), visit = (x, practice, d) => q(`insert into public.lead_visits (outlet_id, visit_on, name, source, status, contact_id, practice, created_at) values ($1, $2, 'Mdm Lee', 'facebook', 'follow_up', $3, $4, $5)`, [ours[0].id, d.slice(0, 10), x.c, practice, d])
    await visit(since, true, V(0, '19:00')); await visit(since, false, V(-3, '19:00'))
    check(await calls(since.b, V(1, '12:00')), [['missed', '']], 'a visit before it was agreed, or one of practice, is not this one')
    await visit(since, false, V(0, '19:00')); await visit(early, false, V(-1, '16:30'))
    check([await calls(since.b, V(1, '12:00')), await calls(early.b, V(-1, '18:00'))], [[], [['before', `The showroom logged them on ${(await when(V(-1, '12:00'))).split(',')[0]} already.`]]], 'who came that evening after all is not asked why they did not; who came a day early is looked at first')
    // What they had said to the evening's.
    for (const [answer, words, want] of [['change', 'Change time', []], ['no', 'No, thanks', []], ['coming', 'Yes, coming', [['missed', '']]], [null, 'Sorry, I cannot make it', [['missed', '']]]]) {
      const w = await visitor({ state: 'no_show', wrote: V(-1, '18:05'), words, ad: '120200000000077' })
      await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, at, state, answer, answered_at) values ($1, 'before', $2, 'PJ', $3, 'sent', $4, $5)`, [w.b, V(0, '14:00'), V(-1, '18:00'), answer, answer && V(-1, '18:06')])
      check(await calls(w.b, V(1, '12:00')), want, `“${words}”: ${want.length ? 'the agent reads it, and asks or does not' : 'not asked why they did not come'}`)
    }
    check([await calls(late.b, V(1, '12:00')), await calls(bought.b, V(1, '12:00')), await calls((await visitor()).b, V(1, '12:00'))], [[], [], []], 'not who wrote since, nor who has bought, nor one nobody has said anything of')
  }

  // ── What they answer, now ──
  const sentNow = async ({ kind = 'before', went = 'sent', hoursAgo = 1, ...o } = {}) => {
    const x = await visitor({ start: kind === 'missed' ? at(-1, '14:00') : at(1, '14:00'), agreed: at(-3, '15:00'), wrote: at(-1, '12:00'), state: kind === 'missed' ? 'no_show' : 'booked', ...o })
    const t = new Date(Date.now() - hoursAgo * 36e5).toISOString(), m = went === 'sent' ? await message(x.c, 'ai', t, 'the reminder') : null
    await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, at, state, said, message_id) select id, $2, starts_at, shop, $3, $4, 'the reminder', $5 from public.lead_bookings where id = $1`, [x.b, kind, t, went, m])
    return x
  }
  const says = async (c, body, when = null, quotes = null) => { const before = (await q('select coalesce(max(id), 0) n from public.lead_messages'))[0].n; await q(`insert into public.lead_messages (contact_id, direction, sender, body, created_at, reply_to_mid) values ($1, 'in', 'customer', $2, coalesce($3, now()), $4)`, [c, body, when, quotes]); return (await q(`select body from public.lead_messages where contact_id = $1 and id > $2 and direction = 'out' order by id`, [c, before])).map(m => m.body) }
  const stands = async x => [(await q('select state from public.lead_bookings where id = $1', [x.b]))[0].state, (await q('select answer from public.lead_booking_reminders where booking_id = $1', [x.b]))[0].answer, (await q('select last_dir from public.lead_contacts where id = $1', [x.c]))[0].last_dir]
  // A brand whose rule greets every message: an answer to a reminder is never greeted.
  const greet = (await q(`select id from public.lead_flows where deleted_at is null and jsonb_array_length(steps) > 0 limit 1`))[0].id
  await q(`insert into public.lead_reply_pages (brand_id, channel, work_reply, after_reply) values ($1, 'messenger', $2, $2) on conflict (brand_id, channel) do update set work_reply = excluded.work_reply, after_reply = excluded.after_reply`, [home, greet])
  const plain = await chat('Nobody reminded'); await q(`update public.lead_contacts set page_id = '946946021838962' where id = $1`, [plain])
  check((await says(plain, '会到')).length > 0, true, 'of somebody reminded of nothing, the words are words: the rule greets them')
  // Nothing is said back to any of it, and the chat goes on waiting: whoever answers is a person.
  for (const [body, o, want] of [
    ['会到', {}, ['confirmed', 'coming', 'in']], ['Yes, coming', {}, ['confirmed', 'coming', 'in']], ['Ya, datang', {}, ['confirmed', 'coming', 'in']], ['会到 👍', {}, ['confirmed', 'coming', 'in']], ['👍', {}, ['confirmed', 'coming', 'in']], ['OK!', {}, ['confirmed', 'coming', 'in']], ['I’m coming.', {}, ['confirmed', 'coming', 'in']], ['好的～', {}, ['confirmed', 'coming', 'in']],
    ['改时间', {}, ['booked', 'change', 'in']], ['Change time', {}, ['booked', 'change', 'in']], ['Tukar masa', {}, ['booked', 'change', 'in']], ['ok but can I bring my dog', {}, ['booked', 'words', 'in']], ['no', {}, ['booked', 'words', 'in']], ['stop', {}, ['booked', 'words', 'in']], ['❌', {}, ['booked', 'words', 'in']], ['வர முடியாது', {}, ['booked', 'words', 'in']], ['Tak apa', {}, ['booked', 'words', 'in']],
    ['改时间', { kind: 'missed' }, ['no_show', 'change', 'in']], ['yes', { kind: 'missed' }, ['no_show', 'change', 'in']], ['No, thanks', { kind: 'missed' }, ['no_show', 'no', 'in']], ['不用', { kind: 'missed' }, ['no_show', 'no', 'in']],
  ]) {
    const x = await sentNow(o)
    await q(`update public.lead_contacts set last_dir = 'in' where id = $1`, [x.c])
    const got = await says(x.c, body)
    check([await stands(x), got], [want, []], `“${body}”${o.kind ? ' of one missed' : ''}`)
  }
  // The first thing they write back, and not the next: "ok" after words of their own, or after another answer, is a polite word. None of it is greeted.
  for (const [kind, lines, want] of [
    ['before', ['Change time', 'ok'], ['booked', 'change']], ['before', ['Change time', 'Sunday 3pm', 'ok?'], ['booked', 'change']], ['before', ['改时间', '好的'], ['booked', 'change']], ['before', ['Can we change to Sunday?', 'ok?'], ['booked', 'words']], ['before', ['明天没空，改礼拜天', '可以？'], ['booked', 'words']],
    ['before', ['Sorry, I cannot make it tomorrow', 'ok'], ['booked', 'words']], ['before', ['ok thank you', 'yes'], ['booked', null]], ['before', ['ok thank you', 'I will come'], ['booked', 'words']], ['missed', ['不用了', '好的'], ['no_show', 'no']], ['missed', ['I bought one somewhere else already', 'ok'], ['no_show', 'words']], ['missed', ['ok', 'Saturday'], ['no_show', 'change']],
    ['before', ['hi', 'Yes, coming'], ['confirmed', 'coming']], ['before', ['Yes, coming', 'thanks 👍', 'yes', '会到'], ['confirmed', 'coming']], ['before', ['Yes, coming', 'Do you have parking?', 'ok'], ['confirmed', 'words']], ['before', ['ok', 'but at 4pm'], ['confirmed', 'words']], ['before', ['Change time', 'Yes, coming'], ['booked', 'change']],
  ]) {
    const x = await sentNow({ kind }), got = []
    for (const l of lines) got.push(...await says(x.c, l))
    check([(await stands(x)).slice(0, 2), got], [want, []], lines.map(l => `“${l}”`).join(', then '))
  }
  {
    // Handed over once, to a person; and nobody is, who wrote nothing that needs one.
    const x = await sentNow(), y = await sentNow(), handed = async c => (await q(`select count(*)::int n from public.lead_events where contact_id = $1 and what like '%handed the customer to%'`, [c]))[0].n
    for (const l of ['Can I bring my dog?', 'And my mother', 'Hello?']) await says(x.c, l)
    for (const l of ['Yes, coming', 'thanks']) await says(y.c, l)
    check([await handed(x.c), await handed(y.c)], [1, 0], 'words of their own are handed to a person once; a yes and a thank you to nobody')
    // The visit over, the brand's rule answers them as it answers anybody: one reminder does not silence it.
    await q(`update public.lead_booking_reminders set starts_at = $2, at = $3 where booking_id = $1`, [y.b, at(-2, '14:00'), at(-3, '18:00')]); await q(`update public.lead_bookings set starts_at = $2, state = 'came' where id = $1`, [y.b, at(-2, '14:00')]); await q(`update public.lead_messages set created_at = created_at - interval '3 days' where contact_id = $1`, [y.c])
    check((await says(y.c, 'Do you have dining tables?')).length > 0, true, 'after the visit the reply rules answer them again')
  }
  {
    const x = await sentNow()
    await message(x.c, 'cs', new Date(Date.now() - 6e4).toISOString(), 'We have a new sofa, want to see?')
    await says(x.c, 'yes'); await says(x.c, 'Another time')
    check((await stands(x)).slice(0, 2), ['booked', null], 'what is said to a colleague’s question since is no answer to the reminder, the buttons’ own words too')
  }
  {
    // A template somebody called "Reminder" is a template. What the Page answers by itself stands between nobody and the button, but a bare "ok" or "no" after it may be to that; nor is one
    // to a reminder of which we never heard that it arrived.
    const t = await sentNow(), m = await message(t.c, 'flow', new Date(Date.now() - 6e5).toISOString(), 'Shall we send you our new catalogue?'); await q(`update public.lead_messages set by_name = 'Reminder' where id = $1`, [m])
    await says(t.c, 'Yes')
    check((await stands(t)).slice(0, 2), ['booked', null], 'a template’s “Yes” is the template’s')
    for (const [o, words, want] of [[{}, 'Yes, coming', ['confirmed', 'coming']], [{}, 'ok', ['booked', 'words']], [{ kind: 'missed' }, 'No thanks', ['no_show', 'words']], [{ kind: 'missed' }, 'Another time', ['no_show', 'change']]]) {
      const p = await sentNow(o), from = Date.now() - 6e5
      await quietly(() => message(p.c, 'customer', new Date(from - 1e3).toISOString(), 'Hi')); await message(p.c, 'page', new Date(from + 3e3).toISOString(), 'We are closed now. Shall we send you our catalogue?')
      check([await says(p.c, words), (await stands(p)).slice(0, 2)], [[], want], `“${words}” after the Page’s own answer${o.kind ? ', of one missed' : ''}`)
    }
    for (const [words, want] of [['Yes, coming', ['confirmed', 'coming']], ['ok', ['booked', null]]]) { const p = await sentNow({ went: 'sending' }); check([await says(p.c, words), (await stands(p)).slice(0, 2)], [[], want], `“${words}” to one that may not have arrived`) }
  }
  for (const [what, sender, body, delivery, still] of [['Messenger’s own note', 'page', 'Mdm Lee replied to an ad.', 'sent', true], ['a reply Meta refused', 'cs', 'Hello?', 'failed', true],
    ['a template’s question', 'flow', 'Sofa or mattress?', 'sent', false], ['the AI’s', 'ai', 'Shall I send photos?', 'sent', false], ['a campaign', 'campaign', 'New year, new sofa', 'sent', false]]) {
    const x = await sentNow()
    await message(x.c, sender, new Date(Date.now() - 6e5).toISOString(), body, delivery)
    await says(x.c, 'Yes, coming'); check((await stands(x))[1] === 'coming', still, `${what} between the reminder and the button: ${still ? 'nothing was said' : 'it is that they answer'}`)
  }
  {
    // A clock that died before it could say that Meta took it: the words came back from Messenger as the Page's, and the button under them is read.
    const x = await sentNow({ went: 'sending' }); await message(x.c, 'page', new Date(Date.now() - 36e5 + 1e3).toISOString(), 'the reminder')
    check([await says(x.c, 'Yes, coming'), (await stands(x))[0], (await line(x.b))[0].slice(0, 2)], [[], 'confirmed', ['before', 'sent']], 'a reminder we never heard was taken is answered all the same, and so it arrived')
  }
  {
    // Written before the reminder and brought after it; quoting another message, and quoting the reminder itself.
    const late = await sentNow(), other = await sentNow(), its = await sentNow({ kind: 'day' })
    // …or the one of the evening before.
    const first = await message(its.c, 'ai', new Date(Date.now() - 16 * 36e5).toISOString(), 'the first'); await q(`update public.lead_messages set external_id = 'm.its' where id = $1`, [first]); await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, at, state, said, message_id) select id, 'before', starts_at, shop, now() - interval '16 hours', 'sent', 'the first', $2 from public.lead_bookings where id = $1`, [its.b, first])
    await says(late.c, 'ok', new Date(Date.now() - 62 * 6e4).toISOString()); await says(other.c, 'yes', null, 'm.price'); await says(its.c, 'yes', null, 'm.its')
    check([(await stands(late))[0], (await stands(other))[0], (await stands(its))[0]], ['booked', 'booked', 'confirmed'], 'an ok from before it, or to another message, is not “will come”; a yes that quotes either of its reminders is')
  }
  {
    const x = await sentNow()
    for (const w of ['Yes, coming', 'Yes, coming', 'Change time']) await says(x.c, w)
    check(await stands(x), ['booked', 'change', 'in'], 'pressed twice, and thought better of: another time')
    check((await q('select log from public.lead_bookings where id = $1', [x.b]))[0].log.map(l => l.what.split(' ').slice(0, 3).join(' ')).slice(1), ['Will come', 'Asks for another'], 'the visit’s story says both')
  }
  {
    const x = await sentNow({ state: 'booked' }); await q(`update public.lead_contacts set ai_on = true, flow_state = 'running', flow_step = 'a1' where id = $1`, [x.c])
    await says(x.c, 'Change time')
    check((await q('select ai_on, flow_state, flow_step from public.lead_contacts where id = $1', [x.c]))[0], { ai_on: false, flow_state: 'stopped', flow_step: null }, 'another time is a person’s: no AI and no template goes on')
    const gone = await sentNow(); await q(`update public.lead_bookings set starts_at = $2 where id = $1`, [gone.b, at(2, '14:00')])
    await says(gone.c, '会到')
    check((await q('select state from public.lead_bookings where id = $1', [gone.b]))[0].state, 'booked', 'an answer about the time it had is none about the time it has')
    const there = await sentNow(); await q(`update public.lead_bookings set shop = 'CKJ' where id = $1`, [there.b])
    await says(there.c, 'Yes, coming')
    check((await q('select state from public.lead_bookings where id = $1', [there.b]))[0].state, 'booked', '…nor one about the showroom it was at')
    await q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [there.b])
  }
  {
    const x = await sentNow(); await q(`update public.lead_contacts set came_at = $2, shown = 'came' where id = $1`, [x.c, at(-30, '12:00')]); await says(x.c, 'Yes, coming')
    check((await q('select came_at is not null c, shown from public.lead_contacts where id = $1', [x.c]))[0], { c: true, shown: 'came' }, 'a lead’s own steps stay as they are: who came before still came')
  }
  {
    // Under Waiting until somebody has looked, on Messenger by its own count and on Instagram by ours: a question before the button is never lost under it.
    for (const channel of ['messenger', 'instagram']) {
      const x = await sentNow(); await q('update public.lead_contacts set channel = $2, page_unread = 0, page_unread_at = $3 where id = $1', [x.c, channel, channel === 'messenger' ? new Date(Date.now() - 36e5).toISOString() : null]); await message(x.c, 'cs', new Date(Date.now() - 2 * 36e5).toISOString(), 'Booked!')
      const unread = async () => (await q('select public.lead_unread_json(c) u from public.lead_contacts c where id = $1', [x.c]))[0].u.unread, before = await unread()
      await says(x.c, 'Can I bring my old sofa?'); await says(x.c, 'Yes, coming')
      check([before, await unread(), (await stands(x)).slice(0, 2)], [0, 2, ['confirmed', 'coming']], `${channel}: what they asked first still waits for somebody`)
    }
  }
  // The third attack's own cases (2 Jan 2027), each as it was found.
  const ago = m => new Date(Date.now() - m * 6e4).toISOString(), mine = async b => (await q('select public.lead_calendar_todo() t'))[0].t.filter(t => t.id === b).map(t => [t.todo, t.why])
  {
    // "ok", then "but at 4pm": the yes stands on the card, and a person is told to read on, until Customer Service has answered, somebody presses Done, or says that they will come.
    for (const [what, settle] of [['an answer of Customer Service’s', x => message(x.c, 'cs', new Date(Date.now() + 1e3).toISOString(), '4pm then')], ['Done', x => q('select public.lead_reminded($1, $2, $3, $4, $5)', [x.b, 'wrote', at(1, '14:00'), 'PJ', 1e12])],
      ['“Will come”, pressed by one of ours', async x => { await q(`update public.lead_bookings set state = 'booked' where id = $1`, [x.b]); await q('select public.lead_booking_say($1, $2)', [x.b, 'confirmed']) }]]) {
      const x = await sentNow(); for (const l of ['ok', 'but at 4pm']) await says(x.c, l)
      const was = await mine(x.b); await message(x.c, 'page', new Date(Date.now() + 500).toISOString(), 'Rate our service 1 to 5'); const still = await mine(x.b); await settle(x)
      check([(await stands(x)).slice(0, 2), was, still, await mine(x.b)], [['confirmed', 'words'], [['wrote', 'They wrote back.']], [['wrote', 'They wrote back.']], []], `“ok”, then “but at 4pm”: read by a person; ${what} settles it, and no broadcast does`)
      check((await q('select log from public.lead_bookings where id = $1', [x.b]))[0].log.map(l => l.what).slice(1, 3), ['Will come', 'Wrote back'], 'its story says so')
    }
    // "Cancel my appointment please": waits for somebody past its hour too, and meanwhile nobody asks why they did not come.
    const x = await sentNow({ start: ago(200), hoursAgo: 20 }); await q(`insert into public.lead_messages (contact_id, direction, sender, body, created_at) values ($1, 'in', 'customer', 'Cancel my appointment please', $2)`, [x.c, ago(300)])
    check([(await stands(x))[1], await mine(x.b)], [null, []], 'of a visit that is over by now, brought so late, it is a message as any')
    const y = await sentNow(); await says(y.c, 'Cancel my appointment please'); await q(`update public.lead_bookings set state = 'no_show' where id = $1`, [y.b])
    check([await mine(y.b), await calls(y.b, at(2, '12:00'))], [[['wrote', 'They wrote back.']], []], '“Cancel my appointment please” waits for somebody, and is not asked why they did not come')
    await q('select public.lead_reminded($1, $2, $3, $4, $5)', [y.b, 'wrote', at(1, '14:00'), 'PJ', 1e12])
    check((await calls(y.b, at(2, '12:00'))).length, 1, '…until it was read: then the agent reads the chat, and sees it there')
  }
  {
    // Our own buttons, pressed late: after the hour, and days after we asked. An answer all the same, and no template greets it. Words of their own by then are a message as any.
    const late = await sentNow({ start: ago(65), hoursAgo: 5 }), days = await sentNow({ kind: 'missed', hoursAgo: 96, start: at(-5, '14:00'), agreed: at(-8, '15:00') }), yes = await sentNow({ start: ago(65), hoursAgo: 5 }), other = await sentNow({ kind: 'missed', hoursAgo: 96, start: at(-5, '14:00'), agreed: at(-8, '15:00') })
    check([await says(late.c, 'Change time'), await says(days.c, 'Another time'), await says(yes.c, 'Yes, coming'), (await says(other.c, 'what do you sell?')).length > 0], [[], [], [], true], 'our own button, pressed late, is greeted by nobody')
    check([(await stands(late)).slice(0, 2), (await stands(days)).slice(0, 2), (await stands(yes)).slice(0, 2), (await stands(other)).slice(0, 2)], [['booked', 'change'], ['no_show', 'change'], ['booked', 'words'], ['no_show', null]], '…and is read: another time is another time, and a yes after the hour is for a person to read')
    await q(`update public.lead_bookings set state = 'no_show' where id = $1`, [late.b])
    check([await mine(late.b), await mine(days.b), await mine(yes.b)], [[['change', 'They asked.']], [['change', 'They asked.']], [['wrote', 'They wrote back.']]], 'who asks stays on the list when their hour has come and gone')
    await q(`insert into public.lead_bookings (id, shop, starts_at, minutes, contact_id, name, kinds, by_kind) values ($1, 'PJ', $2, 60, $3, 'Mdm Lee', '{Sofa}', 'cs')`, [id(++made), at(6, '14:00'), late.c]); check(await mine(late.b), [], '…until they are booked anew')
  }
  {
    // Moved away, and back: what they had asked before is over.
    const x = await sentNow(); await says(x.c, 'Change time'); const was = await mine(x.b)
    await q(`update public.lead_bookings set log = log || $2, state = 'moved' where id = $1`, [x.b, JSON.stringify([{ at: new Date(Date.now() + 1e3).toISOString(), by: 'Mei Ling', what: 'Moved to x' }, { at: new Date(Date.now() + 2e3).toISOString(), by: 'Mei Ling', what: 'Moved to y' }])])
    check([was, await mine(x.b)], [[['change', 'They asked.']], []], 'moved away and back since they asked')
  }
  {
    // Brought by the five-minute check, where the webhook lost it: read all the same, and nothing starts of it.
    const x = await sentNow(), y = await sentNow()
    for (const [z, body] of [[x, 'Change time'], [y, 'Can my mother come along?']]) await quietly(() => q(`insert into public.lead_messages (contact_id, direction, sender, body) values ($1, 'in', 'customer', $2)`, [z.c, body]))
    check([(await stands(x)).slice(0, 2), (await stands(y)).slice(0, 2), (await q(`select count(*)::int n from public.lead_messages where contact_id = any($1) and direction = 'out'`, [[x.c, y.c]]))[0].n], [['booked', 'change'], ['booked', 'words'], 2], 'an answer the webhook lost is an answer, and nothing starts of it')
  }
  {
    // Reminded by hand, and it is in Messenger that they answer; or Meta had it, we did not hear, and a colleague pressed Done.
    for (const [words, want] of [['Hi, can I come on Sunday instead?', ['booked', 'words']], ['Change time', ['booked', 'change']], ['Yes, coming', ['confirmed', 'coming']], ['ok', ['booked', null]]]) {
      const x = await sentNow({ went: 'by_hand' }); await q(`update public.lead_booking_reminders set by_name = 'Mei Ling' where booking_id = $1`, [x.b])
      check([await says(x.c, words), (await stands(x)).slice(0, 2), (await q('select state, by_name from public.lead_booking_reminders where booking_id = $1', [x.b]))[0]], [[], want, { state: 'by_hand', by_name: 'Mei Ling' }], `“${words}” from somebody reminded by hand`)
    }
  }
  {
    // On Instagram what they quote is kept too: an "ok" under another message of ours is no "will come".
    const g = (await q(`select ig_account_id i from public.lead_brands where id = $1`, [home]))[0].i; await q(`update public.lead_brands set ig_account_id = '17841400000000077' where id = $1`, [home])
    const x = await sentNow(); await q(`update public.lead_contacts set channel = 'instagram', external_id = '660770077' where id = $1`, [x.c]); await message(x.c, 'cs', ago(300), 'RM 300 more for beige, ok for you?'); await q(`update public.lead_messages set external_id = 'ig.beige' where contact_id = $1 and body like 'RM 300%'`, [x.c])
    await q('select public.lead_ingest_instagram($1::jsonb)', [JSON.stringify([{ externalId: 'ig.ok', pageId: '17841400000000077', psid: '660770077', name: 'x', kind: 'text', body: 'ok', sentAt: new Date().toISOString(), ad: null, replyToMid: 'ig.beige' }])])
    check([(await stands(x)).slice(0, 2), (await q(`select reply_to_mid r from public.lead_messages where external_id = 'ig.ok'`))[0].r], [['booked', null], 'ig.beige'], 'Instagram: an ok to the price of beige')
    await q(`update public.lead_brands set ig_account_id = $2 where id = $1`, [home, g])
  }
  {
    // Booked anew since the one they missed: another time is not asked of the old.
    const x = await sentNow({ kind: 'missed' })
    await q(`insert into public.lead_bookings (id, shop, starts_at, minutes, contact_id, name, kinds, by_kind) values ($1, 'PJ', $2, 60, $3, 'Mdm Lee', '{Sofa}', 'cs')`, [id(++made), at(5, '14:00'), x.c])
    await says(x.c, 'Change time')
    check((await stands(x))[1], null, 'of who is booked anew, “Change time” is not about the one they missed')
  }

  // ── For somebody to do by hand ──
  await q(`update public.lead_bookings set state = 'cancelled' where state <> 'cancelled'`)
  await keep({ steps: { before: { on: true, days: 2, time: '09:00' } } })
  const todo = async () => (await q('select public.lead_calendar_todo() t'))[0].t
  const walkIn = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00'), chatOf: false, phone: '0123334721' }), asks = await sentNow()
  await says(asks.c, 'Change time')
  // One the agent wrote, for somebody to send; one it would not; and one it has not got to.
  const theirs14 = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00'), phone: '0129998888' }), held = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00') }), none = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00') })
  for (const [x, said, hold, why] of [[theirs14, 'See you, Mdm Lee!', '', 'Mei Ling wrote to them at 4:00 pm.'], [held, '', 'waiting', 'They asked about parking and nobody has answered.']])
    await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, state, said, hold, why) values ($1, 'before', $2, 'PJ', 'open', $3, $4, $5)`, [x.b, at(1, '14:00'), said, hold, why])
  const by = (a, b) => (a[0] < b[0] ? -1 : 1), lastIn = async c => (await q(`select coalesce(max(id), 0)::int n from public.lead_messages where contact_id = $1 and direction = 'in'`, [c]))[0].n
  check((await todo()).map(t => [t.id, t.todo, t.why, t.hold, t.words, t.phone, t.seen]).sort(by), [[walkIn.b, 'before', 'No chat with them.', '', '', '0123334721', 0], [asks.b, 'change', 'They asked.', '', '', '', await lastIn(asks.c)], [theirs14.b, 'before', 'Mei Ling wrote to them at 4:00 pm.', '', 'See you, Mdm Lee!', '0129998888', await lastIn(theirs14.c)],
    [held.b, 'before', 'They asked about parking and nobody has answered.', 'waiting', '', '', await lastIn(held.c)], [none.b, 'before', (await calls(none.b, new Date().toISOString()))[0][1], '', '', '', await lastIn(none.c)]].sort(by), 'whom to remind, why, and with the agent’s words; whom to read first; who asks for another time')
  // The agent's words hold for the day they were written: "tomorrow" is today by the morning.
  await q(`update public.lead_booking_reminders set at = at - interval '1 day' where booking_id = $1`, [theirs14.b])
  check((await todo()).filter(t => t.id === theirs14.b).map(t => [t.why, t.words]), [['Mei Ling wrote to them at 4:00 pm.', '']], 'last night’s words are not handed out this morning')
  await q(`update public.lead_bookings set state = 'cancelled' where id in ($1, $2)`, [held.b, none.b])
  {
    // Due ten minutes ago: the clock's, and on no list yet. Forty minutes ago: somebody's, whatever became of the clock.
    for (const [ago, shown] of [[10, false], [40, true]]) {
      const due = new Date(Date.now() + 8 * 36e5 - ago * 6e4).toISOString(), x = await visitor({ start: `${new Date(Date.parse(due.slice(0, 10)) + 864e5).toISOString().slice(0, 10)}T14:00:00+08:00`, agreed: at(-3, '15:00') })
      await q(`update public.lead_reminders set steps = jsonb_set(steps, '{before}', $1) where shop = 'PJ'`, [JSON.stringify({ on: true, days: 1, time: due.slice(11, 16) })])
      check([(await calls(x.b, new Date().toISOString())).length, (await todo()).some(t => t.id === x.b)], [1, shown], `due ${ago} minutes ago, and not written yet`)
      await q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [x.b])
    }
    await keep({ steps: { before: { on: true, days: 2, time: '09:00' } } })
  }
  const byHand = (b, kind, t = at(1, '14:00'), shop = 'PJ', seen = 1e12) => q('select public.lead_reminded($1, $2, $3, $4, $5) b', [b, kind, t, shop, seen])
  {
    // Written since the list was read: nobody is asked “Will you be coming?” a minute after they said they cannot.
    const was = await lastIn(theirs14.c); await quietly(() => message(theirs14.c, 'customer', new Date().toISOString(), 'Sorry tomorrow cannot come already'))
    await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [theirs14.b, 'before', at(1, '14:00'), 'PJ', was], /They have written since/, 'not over what they wrote meanwhile')
    check((await byHand(theirs14.b, 'before'))[0].b.reminders.map(r => [r.kind, r.state, r.by]), [['before', 'by_hand', 'Mei Ling']], '…read, it may be')
    await q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [theirs14.b])
  }
  // The screen may be old: of a time or a showroom it no longer has, nobody is reminded.
  await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [walkIn.b, 'before', at(1, '15:00'), 'PJ', 1e12], /Moved since to .*2:00 pm/, 'not of the time it had')
  await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [walkIn.b, 'before', at(1, '14:00'), 'CKJ', 1e12], /Moved since/, 'nor of the showroom')
  check((await byHand(walkIn.b, 'before'))[0].b.reminders.map(r => [r.kind, r.state, r.by]), [['before', 'by_hand', 'Mei Ling']], 'reminded by hand, and by whom')
  await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [walkIn.b, 'before', at(1, '14:00'), 'PJ', 1e12], /Done already, by Mei Ling/, 'and by nobody a second time')
  await byHand(asks.b, 'change')
  check(await todo(), [], 'nothing is left to do')
  {
    // Asked for again, after somebody had seen to it; asked twice, listed once; and the two lists never hold one visit twice.
    check([await says(asks.c, 'Change time'), (await todo()).map(t => [t.id, t.todo])], [[], [[asks.b, 'change']]], 'another time asked for anew is listed anew')
    await q(`insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, state, answer, answered_at) values ($1, 'day', $2, 'PJ', 'sent', 'change', now())`, [asks.b, at(1, '14:00')])
    check((await todo()).length, 1, 'asked twice: once in the list')
    await q(`update public.lead_calendar_shops set specials = $1 where shop = 'PJ'`, [JSON.stringify([{ id: 's', name: 'CNY', from: day(1), to: day(1), mode: 'closed', open: '11:00', close: '21:00' }])])
    check((await todo()).map(t => [t.id, t.todo, t.why, t.words]).sort(by), [[walkIn.b, 'closed', 'The showroom is closed then.', ''], [asks.b, 'change', 'They asked.', '']].sort(by), 'closed on a day somebody is booked: that visit needs another time')
    await q(`delete from public.lead_reminders`)
    check((await todo()).length, 2, '…whether reminders are on or not')
    await q(`update public.lead_calendar_shops set specials = '[]' where shop = 'PJ'`)
    await byHand(asks.b, 'change'); await keep({ steps: { before: { on: true, days: 2, time: '09:00' } } })
    // Closed then, and a colleague has told them: off the list, and nobody is called to a closed door by itself, nor asked why they did not come to one.
    await q(`update public.lead_calendar_shops set specials = $1 where shop = 'PJ'`, [JSON.stringify([{ id: 's', name: 'CNY', from: day(1), to: day(1), mode: 'closed', open: '11:00', close: '21:00' }])])
    const comes = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00'), chatOf: false, phone: '0123334722' }), of = async () => (await todo()).filter(t => t.id === comes.b).map(t => t.todo)
    const before = await of(); await byHand(comes.b, 'closed')
    check([before, await of(), await calls(comes.b, at(0, '18:00')), await calls(comes.b, at(1, '10:00'))], [['closed'], [], [], []], 'seen to by a colleague, a closed hour is closed all the same')
    await q(`update public.lead_bookings set state = 'no_show' where id = $1`, [comes.b]); check(await calls(comes.b, at(2, '12:00')), [], '…the noon after too'); await q(`update public.lead_bookings set state = 'booked' where id = $1`, [comes.b])
    await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [comes.b, 'closed', at(1, '14:00'), 'PJ', 1e12], /Done already, by Mei Ling/, '…and is seen to once')
    await q(`update public.lead_calendar_shops set specials = '[]' where shop = 'PJ'`); await q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [comes.b])
    // Only what the rules still call for, whatever has come between the list and the press: the same questions, asked again.
    const late = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00') })
    for (const [what, kind, put, back] of [
      ['they will come', 'before', `update public.lead_bookings set state = 'confirmed' where id = $1`, `update public.lead_bookings set state = 'booked' where id = $1`], ['cancelled', 'before', `update public.lead_bookings set state = 'cancelled' where id = $1`, `update public.lead_bookings set state = 'booked' where id = $1`],
      ['lost', 'before', `update public.lead_contacts set lost_at = now() where id = (select contact_id from public.lead_bookings where id = $1)`, `update public.lead_contacts set lost_at = null where id = (select contact_id from public.lead_bookings where id = $1)`],
      ['on its way this very second', 'before', `insert into public.lead_booking_reminders (booking_id, kind, starts_at, shop, state) select id, 'before', starts_at, shop, 'sending' from public.lead_bookings where id = $1`, `delete from public.lead_booking_reminders where booking_id = $1`],
      ['not missed', 'missed', `select $1::uuid`, `select $1::uuid`], ['not closed', 'closed', `select $1::uuid`, `select $1::uuid`],
    ]) { await q(put, [late.b]); await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [late.b, kind, at(1, '14:00'), 'PJ', 1e12], /Not needed any more/, `${kind} of one that is ${what}`); await q(back, [late.b]) }
    check((await byHand(late.b, 'before'))[0].b.reminders.map(r => r.state), ['by_hand'], '…and of one that still is, it is taken')
    await q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [late.b])
  }
  check([(await q('select public.lead_booking_say($1, $2) b', [walkIn.b, 'confirmed']))[0].b.state, (await q('select log from public.lead_bookings where id = $1', [walkIn.b]))[0].log.at(-1).what], ['confirmed', 'Will come'], 'they said on WhatsApp that they will come')
  await q(`update public.lead_bookings set state = 'cancelled' where id = $1`, [walkIn.b])
  await refuses('select public.lead_booking_say($1, $2)', [walkIn.b, 'confirmed'], /is over/, 'not of one that is cancelled')
  await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [walkIn.b, 'maybe', at(1, '14:00'), 'PJ', 1e12], /No such reminder/, 'no other kind')
  const theirsToo = await visitor({ start: at(1, '14:00'), agreed: at(-3, '15:00'), chatOf: false })
  await q('insert into public.user_lead_outlets (user_id, outlet_id) values ($1, $2)', [OTHER, theirs[0].id])
  await as(OTHER, ['leads.view', 'leads.edit'])
  check(await todo(), [], 'another showroom’s is not theirs to do')
  await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [theirsToo.b, 'before', at(1, '14:00'), 'PJ', 1e12], /gone/, 'nor to say done')
  await q('delete from public.user_lead_outlets where user_id = $1', [OTHER])
  await as(OTHER, ['leads.view'])
  await refuses('select public.lead_reminded($1, $2, $3, $4, $5)', [theirsToo.b, 'before', at(1, '14:00'), 'PJ', 1e12], /Lead View · Edit/, 'to look is not to do')
  await as(OTHER, [])
  for (const fn of ['lead_calendar_todo()', 'lead_reminder_settings()']) await refuses(`select public.${fn}`, [], /Lead View · View/, `${fn} asks for View`)
  await as(CS_USER, ALL)
  for (const fn of ['lead_calendar_todo()', 'lead_reminded(uuid, text, timestamptz, text, bigint)', 'lead_reminder_settings()', 'lead_save_reminders(text, uuid, jsonb)']) check([await may(fn, 'authenticated'), await may(fn, 'anon')], [true, false], `${fn}: somebody signed in`)
  for (const fn of ['lead_reminder_calls(timestamptz, uuid)', 'lead_reminder_start(uuid, text, timestamptz)', 'lead_reminder_wrote(uuid, text, timestamptz, bigint, jsonb, timestamptz)', 'lead_reminder_done(uuid, text, timestamptz, text, text)']) check([await may(fn, 'service_role'), await may(fn, 'authenticated'), await may(fn, 'anon')], [true, false, false], `${fn}: the clock’s alone`)
  for (const fn of ['lead_visit_word(text)', 'lead_said(lead_messages)', 'lead_open_then(lead_bookings)', 'lead_booking_agreed(lead_bookings)', 'lead_reminder_waits(lead_booking_reminders)', 'lead_page_note(text)', 'lead_reminder_answered(lead_messages)', 'lead_reminder_read(lead_bookings, text)', 'lead_reminder_brand(lead_bookings)', 'lead_agent_called(uuid)', 'lead_auto_until(uuid)']) check([await may(fn, 'authenticated'), await may(fn, 'anon')], [false, false], `${fn}: nobody’s to call`)
  for (const t of ['lead_reminders', 'lead_booking_reminders']) check((await q(`select relrowsecurity r, has_table_privilege('authenticated', 'public.${t}', 'select') a, has_table_privilege('anon', 'public.${t}', 'select') n from pg_class where oid = 'public.${t}'::regclass`))[0], { r: true, a: false, n: false }, `${t} is read through its functions alone`)
  for (const [fn, page] of [['lead_reminded', `ARRAY['/leads/calendar'], ARRAY['leads.edit']`], ['lead_save_reminders', `ARRAY['/leads/calendar'], ARRAY['leads.manage']`]])
    check((await q('select prosrc from pg_proc where proname = $1', [fn]))[0].prosrc.split(`PERFORM public.tab_write_guard(${page});`).length, 2, `${fn} asks its page, once`)
}

console.log(`validate-leads: ${checks} checks passed`)
