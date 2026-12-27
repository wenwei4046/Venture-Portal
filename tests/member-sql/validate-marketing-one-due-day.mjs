// Local PostgreSQL regression for 20261228030000 (2026-12-28 — Loo's live test, his A1): one task, one due day. Moved on its page or on the Calendar, and taken back, a task is due the
// same day on every page that says it: its own, the Work List, its campaign, Billing › Link a task, the PIC's page, Replace, the minutes it was made in, the AI connector (which reads
// what the pages read). What he saw is shown first, as production has it. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261228030000_marketing_one_due_day.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-28) ────────────────────────────────────
const PRODUCTION = { 'mkt_minutes_whole(text)': '27cc478fd78e13287f6613974b38abea', 'mkt_minutes_list()': '96d8196367cc4ed6d00f23d6ed41f143', 'mkt_minutes_task(uuid,text,uuid)': '225e1478f2b689d830e7f0bf39a466de' }
const body = fn => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`])
for (const [fn, md5] of Object.entries(PRODUCTION)) check(await body(fn), md5, `${fn}: production's own`)

const TODAY = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
/** The nth working day from today. */
const work = n => peek1(`SELECT public.mkt_shift_work_days((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, $1)::text`, [n])
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const stage = (name, who, sla) => ({ name, who, sla, appr: [], form: [] })
const make = async (title, due, stages = [stage('Script', S.mei, 2), stage('Edit', S.ali, 2), stage('Post', S.mei, 1)]) => {
  await as(U.josiah, MANAGER)
  return (await one(`SELECT public.mkt_task_make($1, 'quick', $2, 'other', '', $3::jsonb, p_due => $4)`, [CAR, title, JSON.stringify(stages), due])).id
}
const move = async (task, idx, day) => {
  const was = await peek1(`SELECT coalesce(day_on, due_on)::text FROM public.mkt_stages WHERE project_id = $1 AND idx = $2`, [task, idx])
  await as(U.josiah, MANAGER)
  return (await one(`SELECT public.mkt_stage_move($1, $2, $3, $4)`, [task, idx, day, was])).event
}
const undo = async (task, event) => { await as(U.josiah, MANAGER); await one(`SELECT public.mkt_stage_move_undo($1, $2)`, [task, event]) }
const last = task => peek1(`SELECT max(due_on)::text FROM public.mkt_stages WHERE project_id = $1`, [task])

// A line of the billing, and a campaign: what else says when a task is due.
await as(U.josiah, MANAGER)
const flow = (await one(`SELECT public.mkt_flow_save(NULL, NULL, $1::jsonb, true)`, [JSON.stringify({ name: 'Shop reel', stages: [{ sid: 'visitstage', name: 'Visit', dept: '', who: { mode: 'assign', cands: [S.mei] }, sla: 1, appr: [], split: false, back: null, picText: '' }] })])).id
const pack = (await one(`SELECT public.mkt_pack_save(NULL, NULL, $1::jsonb, true)`, [JSON.stringify({ name: 'Shop ads', kind: 'recurring', price: 1900, groups: [{ name: '', items: [{ name: '', qty: 1, workflow: flow }] }] })])).id
const LINE = id(501), CAMP = id(601)
await one(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [LINE, CAR, pack, `${TODAY.slice(0, 7)}-01`])
await asSystem()
await q(`INSERT INTO public.mkt_campaigns (id, code, subsidiary_id, kind, name, theme, products, offers, starts_on, ends_on, by_name) VALUES ($1, 'CMP-CAR-2612-001', $2, 'promotion', 'Year end', '', '[]', '[]', $3, $3, 'Josiah')`, [CAMP, CAR, TODAY])

/** Every page that says when a task is due, each asked as it is asked there. */
async function says(task) {
  const track = await peek1(`SELECT track_id FROM public.mkt_projects WHERE id = $1`, [task])
  await as(U.josiah, MANAGER)
  const page = await one(`SELECT public.mkt_project($1)`, [track])
  const board = await one(`SELECT public.mkt_board()`)
  const camp = await one(`SELECT public.mkt_campaign('CMP-CAR-2612-001')`)
  const inCamp = camp.tasks.find(t => t.id === task)
  return {
    page: page.project.dueOn, stages: page.stages.at(-1).dueOn, board: board.projects.find(p => p.id === task).dueOn, bill: (await one(`SELECT public.mkt_sold_tasks($1)`, [LINE])).find(t => t.id === task).due,
    ...(inCamp ? { campaign: inCamp.dueOn } : {}),
  }
}
const all = (day, n = 4) => Object.fromEntries(['page', 'stages', 'board', 'bill', 'campaign'].slice(0, n).map(k => [k, day]))

// ── What he saw, as production has it ────────────────────────────────────────────────────────────
const [D3, D5, D6, D8, D9] = [await work(3), await work(5), await work(6), await work(8), await work(9)]
const OLD = await make('Moved before', D5)
check(await says(OLD), all(D5), 'made: one day everywhere')
await move(OLD, 2, D6)
check(await says(OLD), { ...all(D5), stages: D6 }, 'its last stage moved: Billing, the board and the AI connector go on saying the day before — what he saw')

// ── The change ─────────────────────────────────────────────────────────────────────────────
await asSystem()
await m.run(MIG)
const bodies = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(p.prosrc) AS md5 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'mkt%' ORDER BY 1`)
const once = await bodies()
await m.run(MIG)
check(await bodies(), once, 'run again: nothing')
check(await peek1(`SELECT count(*)::int FROM pg_trigger WHERE tgname = 'mkt_stages_task_due'`), 1, 'one trigger')
check(await says(OLD), { ...all(D5), stages: D6 }, 'a task moved before is left as it is: he sees which first')
check(await peek1(`SELECT has_function_privilege('authenticated', 'public.mkt_task_due()', 'EXECUTE') OR has_function_privilege('anon', 'public.mkt_task_due()', 'EXECUTE')`), false, 'nobody’s to call')

// ── Moved, and taken back ──────────────────────────────────────────────────────────────────────
const T = await make('Sofa swap', D5)
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_campaign_link($1, 'task', $2, true)`, [CAMP, T])
check(await says(T), all(D5, 5), 'made: one day everywhere')
const first = await move(T, 2, D6)
check(await says(T), all(D6, 5), 'its last stage moved: that day everywhere')
await undo(T, first)
check(await says(T), all(D5, 5), 'Undo: the day it was, everywhere')
const early = await move(T, 0, await work(4))
const later = await last(T)
check([later > D5, await says(T)], [true, all(later, 5)], 'an earlier stage moved, the later ones with it: the task is due with its last')
await undo(T, early)
check(await says(T), all(D5, 5), '…and back')
// It came late to whoever has it, so their own day is later than the plan's; moved nearer again, only theirs moves: the plan stands, and the task's day with it.
await asSystem()
await q(`UPDATE public.mkt_stages SET held = held || jsonb_build_object('own', $2::text, 'day', $2::text) WHERE project_id = $1 AND idx = 0`, [T, D5])
check(await peek1(`SELECT day_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [T]), D5, 'one’s own day, later than the plan’s')
await move(T, 0, await work(4))
check([await peek1(`SELECT day_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [T]), await says(T)], [await work(4), all(D5, 5)], 'only one’s own day moved: the task is due as planned')
// Whatever else changes a stage's day, whoever writes it: nothing has to remember the task.
await asSystem()
await q(`UPDATE public.mkt_stages SET due_on = $2 WHERE project_id = $1 AND idx = 2`, [T, D9])
check(await says(T), all(D9, 5), 'a stage’s day written by anything at all')
await asSystem()
await q(`UPDATE public.mkt_stages SET due_on = $2 WHERE project_id = $1 AND idx = 2`, [OLD, D8])
check(await says(OLD), all(D8), 'one that was wrong is right again from its next change')
// A run of a task that repeats.
await as(U.josiah, MANAGER)
const series = (await one(`SELECT public.mkt_task_make($1, 'recurring', 'Weekly post', 'other', '', $2::jsonb, p_recur => $3::jsonb)`, [CAR, JSON.stringify([stage('Design', S.mei, 1), stage('Post', S.ali, 1)]),
  JSON.stringify({ freq: 'weekly', every: 1, days: [1], start: TODAY, endMode: 'never' })])).id
const runs = await peek(`SELECT p.id, p.due_on::text AS due FROM public.mkt_projects p WHERE p.series_id = $1 ORDER BY p.run_no`, [series])
check(runs.length > 0, true, 'a task that repeats has runs')
check(runs.map(r => r.due), await Promise.all(runs.map(r => last(r.id))), 'each is due with its last stage')
await move(runs[0].id, 1, D9)
check([await peek1(`SELECT due_on::text FROM public.mkt_projects WHERE id = $1`, [runs[0].id]), await peek1(`SELECT due_on::text FROM public.mkt_projects WHERE id = $1`, [series])], [D9, null], '…moved too; the pattern has no day')

// ── An action item that is a task ────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
const kick = (await one(`SELECT public.mkt_minutes_templates()`)).templates.find(t => t.name === 'Kickoff')
await one(`SELECT public.mkt_minutes_form_save($1, $2, '{}'::jsonb, true, NULL)`, [kick.id, kick.rev])
const MIN = id(801)
const typed = { rows: [['Design thumbnail', S.mei, D5], ['Call the printer', S.ali, D6], ['Some day', S.ali, '']], ids: ['a1', 'a2', 'a3'] }
await as(U.mei, MAKER)
await one(`SELECT public.mkt_minutes_write($1, NULL, $2::jsonb)`, [MIN, JSON.stringify({ template: kick.id, version: 1, title: 'Shoot meeting', people: [S.mei], vals: { 'Action items': typed } })])
const makeOf = async item => { await as(U.mei, MAKER); return one(`SELECT public.mkt_minutes_task($1, $2, $3)`, [MIN, item, CAR]) }
const made = await makeOf('a1')
check([made.due, made.title], [D5, 'Design thumbnail'], 'made a task: it says when it is due')
check((await makeOf('a1')).due, D5, '…and asked again, the same')
const open = await makeOf('a3')
check(open.due, await work(1), 'with no day in the minutes it is due the next working day, and says so')
const read = async () => { await as(U.siti, VIEW); return one(`SELECT public.mkt_minutes_whole($1)`, [MIN]) }
const card = async () => { await as(U.siti, VIEW); return (await one(`SELECT public.mkt_minutes_list()`)).rows.find(r => r.id === MIN).acts.map(a => a[2]) }
const links = async () => Object.fromEntries((await read()).links.map(l => [l.item, l.due]))
check([await links(), await card()], [{ a1: D5, a3: await work(1) }, [D5, D6, await work(1)]], 'the minutes say the tasks’ days; an item that is no task, the day typed')
const ev = await move(made.id, 0, D8)
check([await links(), await card(), (await says(made.id)).bill], [{ a1: D8, a3: await work(1) }, [D8, D6, await work(1)], D8], 'the task moved: its action item with it')
check((await read()).vals['Action items'], typed, 'what was typed at the meeting is as it was typed')
await undo(made.id, ev)
check([(await links()).a1, (await card())[0]], [D5, D5], 'taken back: there too')
// Linked, and made of no line: it changes no line's day.
await as(U.mei, MAKER)
await one(`SELECT public.mkt_minutes_link($1, $2, true)`, [MIN, T])
check(await card(), [D5, D6, await work(1)], 'a task that is only linked is no action item’s')
// The task deleted: the item says the day it was typed with.
await move(made.id, 0, D8)
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_project_delete($1)`, [made.id])
check([(await links()).a1, (await card())[0]], [undefined, D5], 'its task deleted: the day typed')

// ── Who may, as before ─────────────────────────────────────────────────────────────────────────
await as(U.lee, [])
await refuses(`SELECT public.mkt_minutes_whole($1)`, [MIN], /not open to your account/, 'the minutes ask View')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_minutes_task($1, 'a2', $2)`, [MIN, CAR], /not open to your account/, 'a task asks Create')

m.done('Marketing: one task, one due day')
