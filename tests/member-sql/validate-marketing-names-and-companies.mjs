// Local PostgreSQL regression for 20261227234500 (2026-12-27 — Marketing View v2, round 2, the user's point 9: "选公司：CMI 已停还在；The Cont 改
// The Conts"; Ohana: "no need"): one place says which companies something new may be for, and every list one picks from asks it; what exists of the
// others keeps its name, its page and its bills. Marketing's migrations run in production's order (marketing-db.mjs), Finance's invoices beside
// them. No live I/O.
import { id, MANAGER, marketingDb, STAFF, U } from './marketing-db.mjs'

const MIG = '20261227234500_marketing_names_and_companies.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek1, as, asSystem, check, refuses } = m
// What a campaign's products are picked from stands in, empty: the ERP's catalogue and the POS's stories.
await asSystem()
await q(`CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text, branding text,
           active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_retail_prices (company_id integer NOT NULL DEFAULT 2, item_code text NOT NULL, model_erp_id text, on_sale boolean NOT NULL, price numeric)`)
await q(`CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_erp_id text NOT NULL, model_name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT '', series smallint,
           price numeric, content jsonb NOT NULL DEFAULT '{}', media_base text, story_updated_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now())`)
// …and what Tracking reads of Attendance.
await m.db.exec(`ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS hire_date date;
  CREATE TABLE IF NOT EXISTS public.att_day_marks (staff_id uuid NOT NULL, day date NOT NULL, code text NOT NULL, note text, PRIMARY KEY (staff_id, day));
  CREATE TABLE IF NOT EXISTS public.att_day_overrides (day date PRIMARY KEY, code text NOT NULL, name text NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS public.att_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ref text, staff_id uuid NOT NULL, kind text NOT NULL, leave_code text, date_from date, date_to date,
    days numeric(6,2), reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending');`)

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-28) ────────────────────────────────────
const PRODUCTION = {
  'mkt_new_task(jsonb)': '2746ebcbc013d3f416d33f8fb14aa708', 'mkt_campaign_kit(uuid)': '93446f4a6c0bb15dfddfdde388f3b4c3', 'mkt_bill_book()': '27f95b208f6aaecf5e2adfb00a29fd0f',
  'mkt_board_rows(date,date)': '805fd5ada98b93f1d5d61bdbf34056d1', 'mkt_tracking(date,date,text,jsonb)': 'a09d17f1f9833cac6efc9ad2043614e1', 'mkt_lib_companies(uuid)': '863c0639486655c08142ab340bfecad2', 'mkt_quote_book()': 'c0a40e0ae0f095076d5f7454e2574428',
  'mkt_contents_list()': 'dff1dbb55cade456242fc9a13529a802', 'mkt_ideas_list()': '48bb1634b74f856e2dfa08a10092619e',
}
// Production's copy of it carries none of its migration's comments; nothing else differs.
const BARE = ['mkt_quote_book()']
const body = fn => peek1(`SELECT md5(CASE WHEN $2 THEN regexp_replace(s, '^[ \t]*--[^\n]*\n', '', 'gn') ELSE s END)
                            FROM (SELECT replace(prosrc, chr(13), '') AS s FROM pg_proc WHERE oid = $1::regprocedure) x`, [`public.${fn}`, BARE.includes(fn)])
for (const [fn, md5] of Object.entries(PRODUCTION)) check(await body(fn), md5, `${fn}: production's own`)

// ── The companies as production has them: CMI's own record still says it is active ─────────────────────────────────
await asSystem()
const CO = { HC: 702, OHN: 703, CMI: 704, CONTS: 705, OLD: 706 }
for (const [code, name, at] of [['HC', 'HOUZS Century', 30], ['OHN', 'Ohana', 40], ['CMI', 'CMI', 50], ['CONTS', 'The Cont', 60], ['OLD', 'Old Furniture', 70]]) {
  await q(`INSERT INTO public.companies (id, name, short_code) VALUES ($1, $2, $3)`, [id(CO[code] + 1000), name, code])
  await q(`INSERT INTO public.mkt_subsidiaries (id, company_id, code, name, dot, sort_order) VALUES ($1, $2, $3, $4, 'oklch(.6 .1 20)', $5)`, [id(CO[code]), id(CO[code] + 1000), code, name, at])
}
// A client of Marketing's own, and one it dropped.
await q(`INSERT INTO public.mkt_subsidiaries (id, code, name, dot, sort_order, active) VALUES ($1, 'GYM', 'Iron Gym', 'oklch(.6 .1 20)', 900, true), ($2, 'BAR', 'Old Bar', 'oklch(.6 .1 20)', 910, false)`, [id(710), id(711)])
const co = Object.fromEntries((await q(`SELECT code, id FROM public.mkt_subsidiaries`)).map(x => [x.code, x.id]))

// What exists of CMI: a campaign, a bill, a task.
await as(U.josiah, MANAGER)
const TODAY = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const camp = await one(`SELECT public.mkt_campaign_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ sub: co.CMI, name: 'Closing sale', kind: 'promotion', from: TODAY, until: TODAY })])
const reels = await peek1(`SELECT id FROM public.mkt_workflows WHERE public.mkt_flow_called(action, tname) = 'Reels video'`)
const pack = await one(`SELECT public.mkt_pack_save(NULL, NULL, $1::jsonb, true)`, [JSON.stringify({ name: 'Two reels', kind: 'one', price: 500, groups: [{ name: '', items: [{ name: '', qty: 2, workflow: reels }] }] })])
const LINE = id(801)
await one(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [LINE, co.CMI, pack.id, TODAY])

/** Every list a company stands in, by its code: those one only picks from, and those that hold what exists as well — with a `·` on each it calls closed. */
const lists = async () => {
  await as(U.josiah, MANAGER)
  const codes = subs => subs.map(s => `${Object.keys(co).find(k => co[k] === s.id)}${s.closed === true ? '·' : ''}`).join(' ')
  const board = await one(`SELECT public.mkt_board($1, $1)`, [TODAY])
  return {
    task: codes((await one(`SELECT public.mkt_new_task('{}')`)).subs), campaign: codes((await one(`SELECT public.mkt_campaign_kit(NULL)`)).subs),
    bill: codes((await one(`SELECT public.mkt_bill_book()`)).cos.filter(c => c.group)), board: codes(board.subs), library: codes((await one(`SELECT public.mkt_lib_tree()`)).subs),
    quotes: codes((await one(`SELECT public.mkt_quote_book()`)).clients), contents: codes((await one(`SELECT public.mkt_contents_list()`)).subs), ideas: codes((await one(`SELECT public.mkt_ideas_list()`)).subs),
    tracking: codes((await one(`SELECT public.mkt_tracking($1, $1)`, [TODAY])).subs.filter(s => s.active)),
  }
}
const same = (all, over = {}) => ({ task: all, campaign: all, board: all, library: all, quotes: all, contents: all, ideas: all, tracking: all, ...over })
const EVERY = 'CAR HC OHN CMI CONTS OLD'
check(await lists(), same(`${EVERY} GYM`, { bill: EVERY }), 'before: every company, stopped or not')

await asSystem()
// A new function's grants as production makes them: none to PUBLIC or anon; signed in and the service role may call it.
await m.db.exec(`ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;`)
await m.run(MIG)

// ── What is offered ─────────────────────────────────────────────────────────────────────────────────────────────────
const PICK = 'CAR HC CONTS OLD', SEEN = 'CAR HC OHN· CMI· CONTS OLD GYM'
const now = { task: `${PICK} GYM`, campaign: `${PICK} GYM`, bill: PICK, board: SEEN, library: SEEN, quotes: SEEN, contents: SEEN, ideas: SEEN, tracking: SEEN }
check(await lists(), now, 'CMI and Ohana are in no list one picks from; where what exists stands beside, they are there and say so')
check((await one(`SELECT public.mkt_board($1, $1)`, [TODAY])).subs.find(s => s.code === 'CONTS').name, 'The Conts', 'The Conts, by its name')
check([(await q(`SELECT public.mkt_ideas_list() AS x`))[0].x.subs.map(s => s.name).includes('The Conts'), (await peek1(`SELECT name FROM public.companies WHERE short_code = 'CONTS'`))],
  [true, 'The Cont'], '…on every page of Marketing’s; Finance’s own list is Finance’s to change')

// ── What exists of it ───────────────────────────────────────────────────────────────────────────────────────────────
const book = await one(`SELECT public.mkt_bill_book()`)
check(book.cos.map(c => [c.code, c.group]), [['CAR', true], ['HC', true], ['CMI', false], ['CONTS', true], ['OLD', true]], 'its bill keeps it in the book — Ohana, with none, is not there —, and no new one is made for it')
check(book.lines.map(l => [l.id, l.co]), [[LINE, co.CMI]], 'the bill itself stands')
const taskFor = async links => (await one(`SELECT public.mkt_new_task($1::jsonb)`, [JSON.stringify(links)])).subs.map(s => s.code).join(' ')
check([await taskFor({ campaign: camp.id }), await taskFor({ sold: LINE.toUpperCase() }), await taskFor({ sub: 'CMI' }), await taskFor({ campaign: id(999), sold: 'x' })],
  ['CAR HC CMI CONTS OLD GYM', 'CAR HC CMI CONTS OLD GYM', `${PICK} GYM`, `${PICK} GYM`], 'New Task opened for its campaign, or for its bill, offers it: that task can be nobody else’s')
const made = await one(`SELECT public.mkt_task_create($1, 'quick', 'Take the signs down', 'other', '', $2::jsonb, NULL)`, [co.CMI,
  JSON.stringify([{ name: 'Do it', who: await peek1(`SELECT id FROM public.hr_staff_costs WHERE user_id = $1`, [U.mei]), sla: 1, appr: [], form: [] }])])
check((await one(`SELECT public.mkt_board($1, $1)`, [TODAY])).projects.filter(p => p.sub === co.CMI).map(p => p.id), [made.id], 'nothing is refused: a task made for it is there, under its name')
check((await one(`SELECT public.mkt_campaign($1)`, [camp.id])).co, { code: 'CMI', name: 'CMI' }, 'its campaign too')
// The review of #1385, 3: what was made for a company stays that company's — a task opened from its task, or from the minutes of it.
const track = await peek1(`SELECT track_id FROM public.mkt_projects WHERE id = $1`, [made.id])
const [byTask, byCamp] = [id(951), id(952)]
await as(U.josiah, MANAGER)
const form = (await one(`SELECT public.mkt_minutes_form_save($1, NULL, $2::jsonb, true, $3)`, [id(953), JSON.stringify({ name: 'Talk', fields: [{ id: 't', name: 'Talk', type: 'Title' },
  { id: 'p', name: 'Project (from Projects)', type: 'Project link', lock: true }, { id: 'a', name: 'Attendees', type: 'People', lock: true }] }), id(954)])).id
for (const [x, of] of [[byTask, { tasks: [made.id] }], [byCamp, { campaign: camp.id }]]) await one(`SELECT public.mkt_minutes_write($1, NULL, $2::jsonb)`, [x, JSON.stringify({ template: form, version: 1, title: 'About it', ...of })])
const WITH = 'CAR HC CMI CONTS OLD GYM'
check([await taskFor({ from: track }), await taskFor({ from: made.id }), await taskFor({ minutes: byTask }), await taskFor({ minutes: byCamp }), await taskFor({ from: 'TSK-NO-0000-000' }), await taskFor({ minutes: id(999) })],
  [WITH, WITH, WITH, WITH, `${PICK} GYM`, `${PICK} GYM`], 'New Task opened from its task, or from minutes about it, offers it too')

// ── One place, one line ─────────────────────────────────────────────────────────────────────────────────────────────
const offer = (sub, on) => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_sub_offer($1, $2)`, [sub, on]))
await offer(co.CAR, false)
const less = 'HC CONTS OLD'
check(await lists(), { task: `${less} GYM`, campaign: `${less} GYM`, bill: less, ...Object.fromEntries(['board', 'library', 'quotes', 'contents', 'ideas', 'tracking'].map(k => [k, SEEN.replace('CAR', 'CAR·')])) },
  'a manager stops offering one: every list follows at once')
await asSystem()
const row = () => peek1(`SELECT xmin::text FROM public.mkt_subsidiaries WHERE id = $1`, [co.CAR])
const stood = await row()
await offer(co.CAR, false)
await asSystem()
check(await row(), stood, 'said twice, its row is not written again: its history has one line')
await offer(co.CAR, true)
await offer(co.GYM, false)
check((await lists()).task, PICK, 'offered again; a client of Marketing’s own too is not')
await offer(co.GYM, true)
await offer(co.OHN, true)
check((await lists()).task, 'CAR HC OHN CONTS OLD GYM', 'Ohana, offered again')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_sub_offer($1, false)`, [co.CAR], /a manager's to say/, 'who is no manager may not')
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_sub_offer($1, NULL)`, [co.CAR], /Offer it, or not/, 'one or the other')
await refuses(`SELECT public.mkt_sub_offer($1, true)`, [co.BAR], /not there any more/, 'one Marketing dropped is not there')
await asSystem()
const swapped = await Promise.all(Object.keys(PRODUCTION).map(body))
await m.run(MIG)
check([await Promise.all(Object.keys(PRODUCTION).map(body)), swapped.some(x => Object.values(PRODUCTION).includes(x))], [swapped, false], 'run twice, it changes nothing more')
check((await lists()).task, 'CAR HC OHN CONTS OLD GYM', '…and takes nothing back that was offered since')
await asSystem()
await q(`UPDATE public.companies SET is_active = false WHERE short_code = 'OLD'`)
const stopped = await lists()
check([stopped.task, stopped.campaign, stopped.bill, stopped.board], ['CAR HC OHN CONTS GYM', 'CAR HC OHN CONTS GYM', 'CAR HC OHN CONTS', 'CAR HC OHN CMI· CONTS OLD· GYM'], 'one stopped by its own record falls out by itself')
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_sub_offer($1, true)`, [co.OLD], /Old Furniture has stopped by its own record/, '…and is not offered over it: that is said')

// ── Whose it is to ask ──────────────────────────────────────────────────────────────────────────────────────────────
const may = role => peek1(`SELECT has_function_privilege($1, 'public.mkt_offered()', 'EXECUTE')`, [role])
check([await may('anon'), await may('authenticated'), await may('service_role')], [false, false, true], 'mkt_offered: the functions’ own')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_offered()`, [], /permission denied/, '…nobody asks it straight')
const mayOffer = role => peek1(`SELECT has_function_privilege($1, 'public.mkt_sub_offer(uuid, boolean)', 'EXECUTE')`, [role])
await asSystem()
check([await mayOffer('anon'), await mayOffer('authenticated')], [false, true], 'mkt_sub_offer: signed in only')
m.done('Marketing: the companies one picks from')
