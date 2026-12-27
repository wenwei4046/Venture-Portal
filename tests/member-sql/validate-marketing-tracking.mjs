// Local PostgreSQL regression for the Tracking Dashboard (2026-12-27 — Marketing View v2). mkt_tracking() reads what the stage machine
// writes: 20261227080000 made it, 20261227150000 told whoever had a stage when its day passed from whoever took it after, 20261227200100
// holds everybody to a day of their own. One person's month, counted by hand, is the figure it gives; two weeks of leave change nobody's;
// a stage passed on is late for whoever let their own day pass, and whoever it came to is held to theirs; HR's days come without their
// kind or reason, to nobody's session; and it is the managers' alone. What happens is done by the functions that do it, on a clock that
// is set; the rows written by hand say so. Marketing's migrations run in production's order (marketing-db.mjs). No live I/O.
import { clockOf, id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

/** HR's side of it, as 20261015030100_attendance.sql makes it (the columns this reads). */
const HR = `
  ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS hire_date date;
  CREATE TABLE IF NOT EXISTS public.att_day_marks (staff_id uuid NOT NULL REFERENCES public.hr_staff_costs(id), day date NOT NULL,
    code text NOT NULL CHECK (code ~ '^[A-Z]{1,2}$'), note text NOT NULL, by_name text NOT NULL DEFAULT 'HR', PRIMARY KEY (staff_id, day));
  CREATE TABLE IF NOT EXISTS public.att_day_overrides (day date PRIMARY KEY, code text NOT NULL CHECK (code IN ('H', 'CH', 'SO', 'WD')),
    name text NOT NULL DEFAULT '', by_name text NOT NULL DEFAULT 'HR');
  CREATE TABLE IF NOT EXISTS public.att_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ref text NOT NULL UNIQUE, staff_id uuid NOT NULL REFERENCES public.hr_staff_costs(id),
    kind text NOT NULL, leave_code text, date_from date, date_to date, days numeric(6,2), reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending');`

const m = await marketingDb()
const { db, q, one, peek: own, peek1, as, asSystem, check, refuses } = m

// ── A stage passed on (20261227150000) starts from production's bodies (md5(prosrc) without \r, read 2026-12-27), and may run twice ──
{
  const was = await marketingDb({ until: '20261227149999' })
  const body = fn => was.peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`])
  const PRODUCTION = {
    'mkt_tracking(date,date,text,jsonb)': 'bf0920286476737a93c43dc434c38698', 'mkt_stage_reassign(uuid,integer,uuid,text)': 'c536008f769abacafa3d6b72888ec92c',
    'mkt_deliverable_plan(uuid,jsonb)': '0abd93c60fbefcb90a7bc032ef34fe3d', 'mkt_approver_reassign(uuid,integer,integer,text,uuid,text)': '3c82514c0e3562073883634227735273',
    'mkt_subtask_change(uuid,uuid,date,date)': '59ab4a2604be4c2eb16cf29858e6fcb5',
  }
  for (const [fn, md5] of Object.entries(PRODUCTION)) check(await body(fn), md5, `${fn}: production's own`)
  const others = () => was.peek(`SELECT p.oid::regprocedure::text AS fn, md5(p.prosrc) AS md5 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY 1`)
  const before = await others()
  await was.asSystem()
  await was.run('20261227150000_marketing_tracking_passed.sql')
  const once = await others()
  await was.run('20261227150000_marketing_tracking_passed.sql')
  check([once.filter((f, i) => f.md5 !== before[i].md5).map(f => f.fn.split('(')[0]).sort(), await others()], [['mkt_approver_reassign', 'mkt_deliverable_plan', 'mkt_stage_reassign', 'mkt_subtask_change', 'mkt_tracking'], once],
    'five functions, and nothing else; run again, nothing')
  await was.db.close()
}

await db.exec(HR)
const at = await clockOf(m)
let clock = 0
/** The office's clock: set; and a minute on with everything anybody does. */
const set = async when => { clock = Date.parse(`${when.replace(' ', 'T')}:00+08:00`); await at(when) }
const act = async (user, text, params = [], actions = MANAGER) => {
  clock += 6e4
  await at(new Date(clock + 288e5).toISOString().slice(0, 16).replace('T', ' '))
  await as(user, actions)
  return one(text, params)
}

const [CAR, OHN, HK] = [await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`), id(702), id(703)]
await own(`INSERT INTO public.mkt_subsidiaries (id, code, name) VALUES ($1, 'OHN', 'Ohana'), ($2, 'HK', 'Houzs KL')`, [OHN, HK])
const LOGIN = { [S.mei]: U.mei, [S.ali]: U.ali, [S.siti]: U.siti, [S.josiah]: U.josiah }
const NAME = { [S.mei]: 'Mei', [S.ali]: 'Ali', [S.siti]: 'Siti', [S.josiah]: 'Josiah', [S.kai]: 'Kai' }

const ask = async (from, to, { co = null, spans = [], who = U.josiah } = {}) => {
  await as(who, MANAGER)
  return one(`SELECT public.mkt_tracking($1, $2, $3, $4::jsonb)`, [from, to, co, JSON.stringify(spans.map(([f, t]) => ({ from: f, to: t })))])
}
/** Somebody's figures: planned days finished, working days, days away, stages finished, on time, that needed a yes, approved at once. */
const figures = (r, who, i = 0) => r.spans[i][who].slice(0, 7).map(Number)
/** …and of those stages, and of those taken from them, the ones held against their day. */
const timed = (r, who, i = 0) => r.spans[i][who].slice(7).map(Number)
/** The stages of a task behind the figures, each turn of somebody with one, day by day: "Ali 18: 3 late, passed on, v2". */
const turns = (r, t) => r.done.filter(d => d.code === t.track).sort((a, b) => a.day.localeCompare(b.day) || Number(!!b.passed) - Number(!!a.passed) || NAME[a.who].localeCompare(NAME[b.who])).map(d => `${NAME[d.who]} ${Number(d.day.slice(8))}: ${!d.timed ? (d.idle ? 'handed in before' : 'no day') : Number(d.over) ? `${Number(d.over)} late` : 'in time'}${
  d.passed ? ', passed on' : ''}${d.ver > 1 ? `, v${d.ver}` : ''}`)
const jobOf = (r, code) => r.jobs.find(j => j.code === code)
/** One in hand: whose, the day they are held to, the plan's. */
const byWhen = (r, code) => { const j = jobOf(r, code); return j && [NAME[j.who], j.due.slice(5), j.planned.slice(5)] }

const quick = (title, stages, co = CAR) => act(U.josiah, `SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [co, title,
  JSON.stringify(stages.map(([name, who, sla, appr = [], more]) => ({ name, who, sla, appr, form: [{ label: 'Copy', type: 'Text' }], ...more })))])
const nowAt = async t => (await own(`SELECT s.idx, s.owner_staff AS who, s.status, coalesce(s.day_on, s.due_on)::text AS day FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id AND p.cur = s.idx WHERE p.id = $1`, [t.id]))[0]
/** Whoever has it does it and hands it in. */
const hand = async t => {
  const { who, status } = await nowAt(t)
  if (status === 'todo') await act(LOGIN[who], `SELECT public.mkt_stage_accept($1)`, [t.id])
  await act(LOGIN[who], `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"x"}}')`, [t.id])
  await act(LOGIN[who], `SELECT public.mkt_stage_submit($1)`, [t.id])
}
const say = (t, yes, user = U.josiah) => act(user, `SELECT public.mkt_stage_decide($1, $2, $3)`, [t.id, yes, yes ? '' : 'Bigger'])
const pass = (t, to, idx = 0) => act(U.josiah, `SELECT public.mkt_stage_reassign($1, $2, $3, 'Busy')`, [t.id, idx, to])
const move = (t, day, was, idx = 0) => act(U.josiah, `SELECT public.mkt_stage_move($1, $2, $3::date, $4::date)`, [t.id, idx, day, was])
const swap = (from, to, ...keys) => act(U.josiah, `SELECT public.mkt_replace_person($1, $2, $3, 'Left us')`, [from, to, keys])
const lastOf = async (t, action) => (await own(`SELECT stage_idx AS idx, data FROM public.mkt_events WHERE project_id = $1 AND action = $2 ORDER BY id DESC LIMIT 1`, [t.id, action]))[0]
const dueOf = (t, idx = 0) => peek1(`SELECT due_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = $2`, [t.id, idx])
const wipe = async () => { await asSystem(); for (const x of ['mkt_events', 'mkt_pet_log', 'mkt_projects']) await q(`DELETE FROM public.${x}`) }

// ── What the stage machine writes is what it reads ──────────────────────────────────────────────────────────────────
await set('2026-12-07 09:00')
const live = await quick('Price tags', [['Design', S.mei, 2, [S.josiah]], ['Print', S.ali, 1]])
const around = () => ask('2026-12-06', '2026-12-08')
let r = await around()
check([r.first, r.today, r.me], ['2026-12-07', '2026-12-07', S.josiah], 'it counts from the day of the first task')
const now1 = code => { const { who, lane, stage, plan, waits, since } = jobOf(r, code); return [NAME[who], lane, stage, plan, waits, since !== null] }
check([now1(live.track), byWhen(r, live.track)], [['Mei', 'new', 'Design', 2, [], false], ['Mei', '12-09', '12-09']], 'given: with Mei, not accepted, by the plan’s day')
await act(U.mei, `SELECT public.mkt_stage_accept($1)`, [live.id], STAFF)
check(jobOf(await around(), live.track).lane, 'todo', 'accepted: to start')
await act(U.mei, `SELECT public.mkt_stage_start($1)`, [live.id], STAFF)
check(jobOf(await around(), live.track).lane, 'way', 'started: on the way')
await hand(live)
r = await around()
check([jobOf(r, live.track).lane, jobOf(r, live.track).waits, jobOf(r, live.track).since !== null, jobOf(r, live.track).nudged], ['ok', [S.josiah], true, null], 'sent: with Josiah, since then')
await say(live, false)
check(jobOf(await around(), live.track).lane, 'back', 'changes asked for: back with Mei')
await act(U.josiah, `SELECT public.mkt_nudge($1)`, [live.id])
check(jobOf(await around(), live.track).nudged !== null, true, 'nudged since it came')
await hand(live)
await say(live, true)
r = await around()
check(figures(r, S.mei).filter((_, i) => i !== 1), [2, 0, 1, 1, 1, 0], 'finished: 2 planned days, on time, approved at the second try')
check(r.done.map(d => [d.who, d.code, d.stage, d.plan, Number(d.over), d.ver]), [[S.mei, live.track, 'Design', 2, 0, 2]], '…and the stage behind it')
check(r.answers.map(a => [a.who, a.name, a.n]), [[S.josiah, 'SIA', 2]], 'Josiah answered twice')
check([byWhen(r, live.track), jobOf(r, live.track).stage, jobOf(r, live.track).nudged], [['Ali', '12-10', '12-10'], 'Print', null], 'the next one is Ali’s; the nudge was the last one’s')
await act(U.ali, `SELECT public.mkt_stage_accept($1)`, [live.id], STAFF)
await own(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [live.id])
const part = await act(U.ali, `SELECT public.mkt_subtask_add($1, 'Pick the paper', $2, '2026-12-08')`, [live.id, S.siti], STAFF)
r = await around()
check([jobOf(r, part.code).lane, jobOf(r, part.code).plan, byWhen(r, part.code)], ['new', 0, ['Siti', '12-08', '12-08']], 'a sub-task is a job of its own, without days')
await act(U.josiah, `SELECT public.mkt_subtask_nudge($1)`, [part.subtask])
r = await around()
check([jobOf(r, part.code).nudged !== null, jobOf(r, live.track).nudged], [true, null], 'nudged by itself (My Space, 20261227020000): its own bell rests, not its task’s')
await act(U.siti, `SELECT public.mkt_subtask_take($1, true)`, [part.subtask], STAFF)
await act(U.siti, `SELECT public.mkt_subtask_save($1, '{"notes":"Matt"}')`, [part.subtask], STAFF)
await act(U.siti, `SELECT public.mkt_subtask_deliver($1)`, [part.subtask], STAFF)
r = await around()
check([jobOf(r, part.code).lane, jobOf(r, part.code).waits, jobOf(r, part.code).part === part.subtask, jobOf(r, part.code).since !== null], ['ok', [S.ali], true, true], 'delivered: it waits for whoever gave it, since then')
await act(U.ali, `SELECT public.mkt_subtask_review($1, true, NULL)`, [part.subtask], STAFF)
r = await around()
check([jobOf(r, part.code), r.answers.map(a => [a.name, a.n])], [undefined, [['Ali', 1], ['SIA', 2]]], 'approved: out of everybody’s hands, an answer of Ali’s')
await hand(live)
r = await around()
check([r.jobs, figures(r, S.ali).filter((_, i) => i !== 1)], [[], [1, 0, 1, 1, 0, 0]], 'a stage nobody has to approve is finished when it is done, and asks for no yes')

// ── Sent back: whoever was asked, nobody else ───────────────────────────────────────────────────────────────────────
await wipe()
await set('2026-12-07 09:00')
/** The stages of a task behind the figures: whose, which, how many versions, days over. */
const behind = (r, t) => r.done.filter(d => d.code === t.track).map(d => [NAME[d.who], d.stage, d.ver, Number(d.over), ...(d.passed ? ['passed'] : [])]).sort((a, b) => a[1].localeCompare(b[1]) || a[2] - b[2] || a[0].localeCompare(b[0]))
const wide = () => ask('2026-11-11', '2026-12-21')
// Final's approver sends the first stage back: Design has to change, Layout between them is only done again.
const road = await quick('Price tags', [['Design', S.mei, 2, [S.josiah]], ['Layout', S.ali, 2, [S.josiah]], ['Final', S.siti, 1, [S.josiah], { back: 0 }]])
for (let i = 0; i < 2; i++) { await hand(road); await say(road, true) }
await hand(road)
// What stands for two weeks, until somebody looks at it.
const DESIGN = [['Design', S.mei, 2, [S.josiah]]]
const old = {}
for (const name of ['Posters', 'New day, move', 'New day, pass', 'Banners', 'Stickers', 'Labels']) old[name] = await quick(name, DESIGN)
await hand(old.Labels)
for (const name of ['Boards', 'Covers']) {
  old[name] = await quick(name, [['Design', S.mei, 2]])
  await own(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [old[name].id])
  await act(U.mei, `SELECT public.mkt_stage_accept($1)`, [old[name].id])
}
const partFor = (t, title) => act(U.mei, `SELECT public.mkt_subtask_add($1, $2, $3, '2026-12-07')`, [t.id, title, S.siti])
const cut = await partFor(old.Boards, 'Cut-outs')
const cover = []
for (let i = 0; i < 3; i++) cover.push(await partFor(old.Covers, 'Cover'))
await own(`INSERT INTO public.mkt_projects (id, track_id, subsidiary_id, kind, title, status) VALUES ($1, 'MKT-CAR-2612-900', $2, 'product', 'Posts', 'active')`, [id(801), CAR])
const deliv = { id: id(802), track: 'MKT-CAR-2612-900-D01' }
await own(`INSERT INTO public.mkt_projects (id, track_id, subsidiary_id, kind, title, status, parent_id, deliv) VALUES ($1, $2, $3, 'deliverable', 'Image post', 'planning', $4, '{"n":1,"of":1}')`, [deliv.id, deliv.track, CAR, id(801)])
await own(`INSERT INTO public.mkt_stages (project_id, idx, name) VALUES ($1, 0, 'Design'), ($1, 1, 'Caption')`, [deliv.id])
const plan = (a, b, x) => act(U.josiah, `SELECT public.mkt_deliverable_plan($1, $2::jsonb)`, [deliv.id, JSON.stringify({ ...x, stages: [a, b].map(owner => ({ owner, appr: [], sla: 1, split: false })) })])
await plan(S.mei, S.ali, { start: '2026-12-07' })

await set('2026-12-21 09:00')
await say(road, false)
check(byWhen(await wide(), road.track), ['Mei', '12-23', '12-09'], 'sent back two weeks after its day: two working days again')
for (let i = 0; i < 3; i++) { await hand(road); await say(road, true) }
r = await wide()
check(behind(r, road), [['Mei', 'Design', 2, 0], ['Siti', 'Final', 1, 0], ['Ali', 'Layout', 1, 0]], 'one "change this" is the stage’s that has to change — and nobody is late: each had handed in in time')
check([S.mei, S.ali, S.siti].map(p => figures(r, p).slice(3)), [[1, 1, 1, 0], [1, 1, 1, 1], [1, 1, 1, 1]], '…approved at once: neither whoever stands between, nor whose approver said so, is asked')

// Sent back, then given to somebody else: he begins afresh, and she keeps having been asked.
const moved = await quick('Shelf cards', DESIGN)
await hand(moved)
await say(moved, false)
await pass(moved, S.ali)
r = await wide()
check([behind(r, moved), figures(r, S.mei).slice(3)], [[['Mei', 'Design', 2, 0, 'passed']], [1, 2, 2, 0]], 'the day it leaves her hands: no stage of hers, no days; one more handed in in time, and one more that was not approved at once')
await hand(moved)
await say(moved, true)
r = await wide()
check(behind(r, moved), [['Ali', 'Design', 1, 0], ['Mei', 'Design', 2, 0, 'passed']], 'Ali handed in once and it was approved at once')
check([figures(r, S.ali).filter((_, i) => i !== 1), figures(r, S.mei).filter((_, i) => i !== 1)], [[4, 0, 2, 2, 2, 2], [2, 0, 1, 2, 2, 0]], '…its planned days are his')
// Replace Person passes it on as well; an approver replaced does not.
const swapped = await quick('Flyer', [['Design', S.mei, 1, [S.josiah]]])
await hand(swapped)
await say(swapped, false)
await swap(S.mei, S.siti, `st:${swapped.id}:0:owner`)
await hand(swapped)
await swap(S.josiah, S.ali, `st:${swapped.id}:0:appr`)
await say(swapped, false, U.ali)
await hand(swapped)
await say(swapped, true, U.ali)
check(behind(await wide(), swapped), [['Mei', 'Design', 2, 0, 'passed'], ['Siti', 'Design', 2, 0]], 'replaced: each is asked once, by whoever said it to them')
// Two have to say yes, one after the other: the second one's "change this" counts once, and so does the yes of both.
const [two, both] = [await quick('Two yeses', [['Design', S.siti, 1, [S.josiah, S.ali]]]), await quick('Two more', [['Design', S.siti, 1, [S.josiah, S.ali]]])]
await hand(two)
await say(two, true)
await say(two, false, U.ali)
for (const t of [two, both]) { await hand(t); await say(t, true); await say(t, true, U.ali) }
r = await wide()
check([behind(r, two), behind(r, both)], [[['Siti', 'Design', 2, 0]], [['Siti', 'Design', 1, 0]]], 'two approvals: sent back by the second, or approved by both at once')

// ── Passed on, by the functions that do it: the log keeps from whom and to whom, how it stood and when it was due ──
// Two weeks old: due on Wednesday the 9th, eight working days ago.
const { Posters, Banners, Stickers, Labels, Boards, Covers } = old
check([byWhen(await wide(), Posters.track), turns(await wide(), Posters)], [['Mei', '12-09', '12-09'], []], 'two weeks old: late, by her')
await pass(Posters, S.ali)
check(await lastOf(Posters, 'reassigned'), { idx: 0, data: { from: S.mei, to: S.ali, status: 'todo', due: '2026-12-09' } }, 'a stage passed on')
r = await wide()
check([turns(r, Posters), byWhen(r, Posters.track), timed(r, S.mei)[0] - figures(r, S.mei)[4]], [['Mei 21: 8 late, passed on'], ['Ali', '12-23', '12-09'], 1], 'late by her from that moment; his by days of his own')
await hand(Posters)
await say(Posters, true)
check(turns(await wide(), Posters), ['Mei 21: 8 late, passed on', 'Ali 21: in time'], '…and in time when he has done it')
// A new day with it: the same whichever is pressed first.
for (const first of ['move', 'pass']) {
  const t = old[`New day, ${first}`]
  if (first === 'move') { await move(t, '2026-12-28', '2026-12-09'); await pass(t, S.ali) } else { await pass(t, S.ali); await move(t, '2026-12-28', '2026-12-23') }
  r = await wide()
  check([byWhen(r, t.track), turns(r, t)], [['Ali', '12-28', '12-28'], ['Mei 21: 8 late, passed on']], `a new day set with it, ${first} pressed first: his; she was late`)
  await hand(t)
  await say(t, true)
  check(turns(await wide(), t), ['Mei 21: 8 late, passed on', 'Ali 21: in time'], '…and he is on time')
}
// Replace Person, and the Assignment Plan mid-way.
await swap(S.mei, S.siti, `st:${Banners.id}:0:owner`)
r = await wide()
check([turns(r, Banners), byWhen(r, Banners.track)], [['Mei 21: 8 late, passed on'], ['Siti', '12-23', '12-09']], 'replaced: the same')
const plannedDue = await dueOf(deliv)
await plan(S.siti, S.ali, { reasons: { 0: 'Mei is away' } })
r = await wide()
check([await lastOf(deliv, 'reassigned'), turns(r, deliv), byWhen(r, deliv.track)], [{ idx: 0, data: { from: S.mei, to: S.siti, status: 'todo', due: plannedDue } }, ['Mei 21: 9 late, passed on'], ['Siti', '12-22', plannedDue.slice(5)]],
  'changed hands on its plan: the same, though nothing in its log says that it opened')
// A stage still to come gets new days from the plan: the log keeps the one it had, and the one it was given with.
const captionDue = await dueOf(deliv, 1)
await move(deliv, '2026-12-28', captionDue, 1)
await plan(S.siti, S.mei, { reasons: { 1: 'Ali is away' } })
check([(await lastOf(deliv, 'reassigned')), await dueOf(deliv, 1)], [{ idx: 1, data: { from: S.ali, to: S.mei, status: 'planned', due: '2026-12-28', with: captionDue } }, captionDue], 'a plan that gives it another day')
// An approval, and a sub-task.
const sinceThen = jobOf(await wide(), Labels.track).since
await act(U.josiah, `SELECT public.mkt_approver_reassign($1, 0, 0, $2, $3, 'On leave')`, [Labels.id, S.josiah, S.siti])
r = await wide()
const { since, took: tookOver } = jobOf(r, Labels.track)
check([(await lastOf(Labels, 'replaced')).data, jobOf(r, Labels.track).waits, since, Object.keys(tookOver), Date.parse(tookOver[S.siti]) - Date.parse(since) > 13 * 864e5],
  [{ role: 'appr', level: 1, swap: 'SIA → Siti', from: S.josiah, to: S.siti }, [S.siti], sinceThen, [S.siti], true], 'an approval passed on: sent two weeks ago, hers since now')
const before2 = jobOf(await wide(), cut.code)
await act(U.mei, `SELECT public.mkt_subtask_change($1, $2)`, [cut.subtask, S.ali])
r = await wide()
check([byWhen(r, cut.code), Date.parse(jobOf(r, cut.code).came) - Date.parse(before2.came) > 13 * 864e5], [['Ali', '12-22', '12-07'], true], 'a sub-task passed on: new to him, with a working day of his own')
check((await lastOf(Boards, 'subtask reassigned')).data, { subtask: cut.subtask, code: cut.code, title: 'Cut-outs', from: S.siti, to: S.ali, status: 'todo', due: '2026-12-07' }, '…from whom, to whom')
await act(U.mei, `SELECT public.mkt_subtask_change($1, $2)`, [cut.subtask, S.siti])
check(byWhen(await wide(), cut.code), ['Siti', '12-07', '12-07'], '…it was the wrong pick: back with whoever had it when its day passed, late by her as it was')
// The wrong person picked, and put right a minute later.
await pass(Stickers, S.ali)
await pass(Stickers, S.mei)
r = await wide()
check([turns(r, Stickers), byWhen(r, Stickers.track)], [[], ['Mei', '12-09', '12-09']], 'a stage the same: hers and late, nothing finished')
await hand(Stickers)
await say(Stickers, true)
check(turns(await wide(), Stickers), ['Mei 21: 8 late'], '…and once it is done one stage of hers, late by all those days')
// Two sub-tasks of one name on one stage: it is the one that was replaced that is new to somebody.
const covers = async () => { r = await wide(); return cover.map(x => byWhen(r, x.code).slice(0, 2).join(' ')) }
await swap(S.siti, S.ali, `sub:${cover[0].subtask}`)
check(await covers(), ['Ali 12-22', 'Siti 12-07', 'Siti 12-07'], 'three of one name, one of them replaced')
await swap(S.siti, S.ali, `sub:${cover[1].subtask}`, `sub:${cover[2].subtask}`)
check([await covers(), new Set(cover.map(x => jobOf(r, x.code).came)).size], [Array(3).fill('Ali 12-22'), 2], '…and the other two at once')
await swap(S.ali, S.siti, `sub:${cover[2].subtask}`)
check(await covers(), ['Ali 12-22', 'Ali 12-22', 'Siti 12-07'], '…one of them back with her')

// ── Who may ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const tracking = `SELECT public.mkt_tracking('2026-12-01', '2026-12-24')`
for (const [user, actions, what] of [[U.mei, STAFF, 'staff do not see it'], [U.mei, VIEW, 'nor whoever only looks'], [U.lee, [], 'nor Finance']]) {
  await as(user, actions)
  await refuses(tracking, [], /for Marketing's managers/, what)
}
await as(null, MANAGER, 'anon')
await refuses(tracking, [], /permission denied/, 'nor the publishable key')
await as(U.josiah, MANAGER)
await refuses(`SELECT * FROM public.mkt_days_off('2026-12-01', '2026-12-24')`, [], /permission denied/, 'HR’s days are nobody’s to call, a manager’s neither')
await refuses(`SELECT public.mkt_office_hours(now(), now())`, [], /permission denied/, 'nor the hours')
await refuses(`SELECT public.mkt_tracking('2026-12-24', '2026-12-01')`, [], /in their order/, 'the last day before the first')
await refuses(`SELECT public.mkt_tracking('2020-01-01', '2026-12-24')`, [], /at most 1,900/, 'seven years')
await refuses(`SELECT public.mkt_tracking('2026-12-01', '2026-12-24', NULL, $1::jsonb)`, [JSON.stringify(Array(101).fill({ from: '2026-12-01', to: '2026-12-02' }))], /At most 100/, 'and only so many runs')
await refuses(`SELECT public.mkt_tracking('2026-12-01', '2026-12-24', NULL, '[{"from":"2026-12-01"}]')`, [], /in their order/, 'a run without its end')

// ── Late is one's own: whoever let their day pass, and whoever it came to by days of their own ──────────────────────
// December 2026: the 11th is a holiday, which the workflow's days do not look at; the 12th and 13th, the 19th and 20th weekends. Mei is away the
// afternoon of the 9th and the 10th.
await wipe()
await own(`INSERT INTO public.att_holidays (day, name, kind, states) VALUES ('2026-12-11', 'Sultan of Selangor''s birthday', 'chosen', 'Selangor'), ('2026-12-08', 'Penang''s', 'chosen', 'Penang'), ('2026-12-12', 'On a Saturday', 'chosen', 'All')`)
await own(`INSERT INTO public.att_holidays (day, name, kind, states, deleted_at) VALUES ('2026-12-15', 'Taken off', 'chosen', 'All', now())`)
let no = 0
const leave = (who, from, to, days, x = {}) => own(`INSERT INTO public.att_requests (ref, staff_id, kind, leave_code, date_from, date_to, days, reason, status) VALUES ($1, $2, $3, 'HL', $4, $5, $6, 'Operation at the hospital', $7)`,
  [`LV-${++no}`, who, x.kind ?? 'leave', from, to, days, x.status ?? 'approved'])
await leave(S.mei, '2026-12-10', '2026-12-10', 1)
await leave(S.mei, '2026-12-09', '2026-12-09', 0.5)
const MONTH = ['2026-12-01', '2026-12-24']
const [ALI, SITI, MEI, JOSIAH] = [S.ali, S.siti, S.mei, S.josiah]
/** A stage of two planned days, from the 1st, due that day: what happens to it, when — `on` accepted, `to` passed on, `swap` by Replace Person, `day` moved
 * to, `in` handed in by whoever has it, `no` sent back, `yes`. */
const relay = async ([what, first, due, steps], yes = steps.some(s => s[1] === 'no' || s[1] === 'yes')) => {
  await set('2026-12-01 09:00')
  const t = await quick(what.slice(0, 80), [['Design', first, 2, yes ? [S.josiah] : []]], HK)
  // Dated as it is made, as a plan counted back from a deadline is.
  await own(`UPDATE public.mkt_stages SET due_on = $2 WHERE project_id = $1`, [t.id, due])
  for (const [when, verb, x] of steps) {
    await set(when.length > 10 ? when : `${when} 15:00`)
    const { who, day } = await nowAt(t)
    if (verb === 'on') await act(LOGIN[who], `SELECT public.mkt_stage_accept($1)`, [t.id])
    else if (verb === 'to') await pass(t, x)
    else if (verb === 'swap') await swap(who, x, `st:${t.id}:0:owner`)
    else if (verb === 'day') await move(t, x, day)
    else if (verb === 'in') await hand(t)
    else await say(t, verb === 'yes')
  }
  return t
}
const [AT18, EVENING] = ['2026-12-18 10:00', '2026-12-18 18:30']
const cases = [
  ['three days over when it is passed on: his — she has two working days from then', ALI, '2026-12-15', [['2026-12-14', 'on'], [AT18, 'to', SITI], ['2026-12-21', 'in']], ['Ali 18: 3 late, passed on', 'Siti 21: in time']],
  ['…and is late past those', ALI, '2026-12-15', [[AT18, 'to', SITI], ['2026-12-23', 'in']], ['Ali 18: 3 late, passed on', 'Siti 23: 1 late']],
  ['replaced: the same', ALI, '2026-12-15', [[AT18, 'swap', SITI], ['2026-12-21', 'in']], ['Ali 18: 3 late, passed on', 'Siti 21: in time']],
  ['a new day set with it is hers to keep, and late when she does not', ALI, '2026-12-15', [[AT18, 'to', SITI], ['2026-12-18 10:05', 'day', '2026-12-21'], ['2026-12-22', 'in']], ['Ali 18: 3 late, passed on', 'Siti 22: 1 late']],
  ['…set just before it was passed on, the same: it was moved for her', ALI, '2026-12-15', [['2026-12-18 09:50', 'day', '2026-12-21'], [AT18, 'to', SITI], ['2026-12-22', 'in']], ['Ali 18: 3 late, passed on', 'Siti 22: 1 late']],
  ['…moved twice that morning: he answers for the day it began with', ALI, '2026-12-15', [['2026-12-18 09:00', 'day', '2026-12-21'], ['2026-12-18 09:50', 'day', '2026-12-22'], [AT18, 'to', SITI], ['2026-12-22', 'in']], ['Ali 18: 3 late, passed on', 'Siti 22: in time']],
  ['…with the wrong pick between: the same', ALI, '2026-12-15', [['2026-12-18 09:00', 'day', '2026-12-22'], ['2026-12-18 09:50', 'to', JOSIAH], ['2026-12-18 09:55', 'to', ALI], [AT18, 'to', SITI], ['2026-12-22', 'in']],
    ['Ali 18: 3 late, passed on', 'Siti 22: in time']],
  ['…moved to that very day, and that was over as well: his, by a day', ALI, '2026-12-16', [['2026-12-18 09:00', 'day', '2026-12-18'], [EVENING, 'to', SITI], ['2026-12-21', 'in']], ['Ali 18: 1 late, passed on', 'Siti 21: in time']],
  ['…moved before he had it, that same morning: his day is the new one', SITI, '2026-12-18', [['2026-12-18 09:00', 'to', JOSIAH], ['2026-12-18 09:05', 'day', '2026-12-23'], ['2026-12-18 14:00', 'to', ALI], [EVENING, 'to', SITI], ['2026-12-23', 'in']],
    ['Siti 23: in time']],
  ['a day moved for him, the day before: he was not late', ALI, '2026-12-15', [['2026-12-17 17:00', 'day', '2026-12-22'], [AT18, 'to', SITI], ['2026-12-22', 'in']], ['Siti 22: in time']],
  ['passed on in good time: he has nothing to answer for, it is hers', ALI, '2026-12-22', [[AT18, 'to', SITI], ['2026-12-23', 'in']], ['Siti 23: 1 late']],
  ['on the day itself: nobody was late, and she has her days', ALI, '2026-12-18', [[AT18, 'to', SITI], ['2026-12-22', 'in']], ['Siti 22: in time']],
  ['…but after six, when it is over: a day late by whoever had it until then', ALI, '2026-12-18', [[EVENING, 'to', SITI], ['2026-12-21', 'in']], ['Ali 18: 1 late, passed on', 'Siti 21: in time']],
  ['…two days over is two, whatever the hour', ALI, '2026-12-16', [[EVENING, 'to', SITI], ['2026-12-21', 'in']], ['Ali 18: 2 late, passed on', 'Siti 21: in time']],
  ['due on the holiday, it is over with that Monday: taken on Monday evening, late by him', ALI, '2026-12-11', [['2026-12-14 18:30', 'to', SITI], ['2026-12-15', 'in']], ['Ali 14: 1 late, passed on', 'Siti 15: in time']],
  ['…and that Monday morning, by nobody; hers from then', ALI, '2026-12-11', [['2026-12-14 09:30', 'to', SITI], ['2026-12-17', 'in']], ['Siti 17: 1 late']],
  ['due on her leave and taken that evening: she was not there', MEI, '2026-12-10', [['2026-12-10 18:30', 'to', SITI], ['2026-12-14', 'in']], ['Siti 14: in time']],
  ['due on a Friday, passed on that Saturday: not handed in by its day, a day over', ALI, '2026-12-18', [['2026-12-19 11:00', 'to', SITI], ['2026-12-22', 'in']], ['Ali 19: 1 late, passed on', 'Siti 22: in time']],
  ['the day after was her leave: the same', MEI, '2026-12-09', [['2026-12-10 09:00', 'to', SITI], ['2026-12-14', 'in']], ['Mei 10: 1 late, passed on', 'Siti 14: in time']],
  ['due on her leave, passed on the day she is back: not late', MEI, '2026-12-10', [['2026-12-14 10:00', 'to', SITI], ['2026-12-16', 'in']], ['Siti 16: in time']],
  ['due on the holiday, passed on over the weekend: it is due on Monday, and nobody was late', ALI, '2026-12-11', [['2026-12-13 12:00', 'to', SITI], ['2026-12-15', 'in']], ['Siti 15: in time']],
  // Passed on twice.
  ['through three hands: only the first let its day go by', ALI, '2026-12-15', [[AT18, 'to', SITI], ['2026-12-21 10:00', 'to', JOSIAH], ['2026-12-22', 'in']], ['Ali 18: 3 late, passed on', 'Josiah 22: in time']],
  ['…and the second hers', ALI, '2026-12-15', [['2026-12-16 10:00', 'to', SITI], ['2026-12-21 10:00', 'to', JOSIAH], ['2026-12-23', 'in']], ['Ali 16: 1 late, passed on', 'Siti 21: 1 late, passed on', 'Josiah 23: in time']],
  ['…the second a new day of her own', ALI, '2026-12-15', [[AT18, 'to', SITI], ['2026-12-18 10:05', 'day', '2026-12-21'], ['2026-12-23 10:00', 'to', JOSIAH], ['2026-12-23', 'in']],
    ['Ali 18: 3 late, passed on', 'Siti 23: 2 late, passed on', 'Josiah 23: in time']],
  // Come back to whoever had it.
  ['the wrong pick, put right a minute later: late by all of its days, once', ALI, '2026-12-15', [['2026-12-16 09:00', 'to', SITI], ['2026-12-16 09:01', 'to', ALI], ['2026-12-22', 'in']], ['Ali 22: 5 late']],
  ['…that very evening, after six', ALI, '2026-12-16', [['2026-12-16 18:30', 'to', SITI], ['2026-12-16 18:31', 'to', ALI], ['2026-12-21', 'in']], ['Ali 21: 3 late']],
  ['…in good time: no day is given with it', ALI, '2026-12-18', [['2026-12-18 09:00', 'to', SITI], ['2026-12-18 09:01', 'to', ALI], ['2026-12-21', 'in']], ['Ali 21: 1 late']],
  ['back days later: he had let its day pass, and goes on where he left it', ALI, '2026-12-15', [[AT18, 'to', SITI], ['2026-12-21 10:00', 'to', ALI], ['2026-12-22', 'in']], ['Ali 22: 5 late']],
  ['…he had not: he has his working days again', ALI, '2026-12-18', [['2026-12-17 10:00', 'to', SITI], ['2026-12-21 10:00', 'to', ALI], ['2026-12-23', 'in']], ['Ali 23: in time']],
  ['…twice', ALI, '2026-12-15', [['2026-12-16 09:00', 'to', SITI], ['2026-12-16 09:01', 'to', ALI], ['2026-12-17 09:00', 'to', JOSIAH], ['2026-12-17 09:01', 'to', ALI], ['2026-12-22', 'in']], ['Ali 22: 5 late']],
  ['…and passed on again: late on the day it left for good', ALI, '2026-12-15', [['2026-12-16 09:00', 'to', SITI], ['2026-12-16 09:01', 'to', ALI], [AT18, 'to', JOSIAH], ['2026-12-22', 'in']], ['Ali 18: 3 late, passed on', 'Josiah 22: in time']],
  ['…moved once it was back: by its new day, as if it had never left', ALI, '2026-12-15', [['2026-12-16 09:00', 'to', SITI], ['2026-12-16 09:01', 'to', ALI], ['2026-12-16 09:30', 'day', '2026-12-22'], ['2026-12-22', 'in']], ['Ali 22: in time']],
  ['back with a new day set meanwhile: that is a new one', ALI, '2026-12-15', [['2026-12-16 09:00', 'to', SITI], ['2026-12-17 09:00', 'day', '2026-12-21'], [AT18, 'to', ALI], ['2026-12-23', 'in']], ['Ali 16: 1 late, passed on', 'Ali 23: 1 late']],
  ['her days passed while she had it: late by her, not by whoever had it before and has it again', ALI, '2026-12-16', [['2026-12-15 10:00', 'to', SITI], [AT18, 'to', ALI], ['2026-12-21', 'in']], ['Siti 18: 1 late, passed on', 'Ali 21: in time']],
  ['…nor once it has been elsewhere again', ALI, '2026-12-16', [['2026-12-15 10:00', 'to', SITI], [AT18, 'to', ALI], ['2026-12-18 11:00', 'to', JOSIAH], ['2026-12-18 11:01', 'to', ALI], ['2026-12-22', 'in']], ['Siti 18: 1 late, passed on', 'Ali 22: in time']],
  // Handed in before it was passed on: that is held against the day of whoever handed it in.
  ['handed in in time, sent back, passed on after its day: in time for both', MEI, '2026-12-16', [['2026-12-16', 'in'], ['2026-12-17', 'no'], [AT18, 'to', SITI], ['2026-12-21', 'in'], ['2026-12-21', 'yes']], ['Mei 18: in time, passed on, v2', 'Siti 21: in time']],
  ['given to somebody that evening after six, who was asked to change it and passed it on: asked, and not late', ALI, '2026-12-16', [['2026-12-16 18:30', 'to', MEI], ['2026-12-17', 'in'], ['2026-12-18 09:00', 'no'], [AT18, 'to', SITI], ['2026-12-21', 'in'], ['2026-12-21', 'yes']],
    ['Ali 16: 1 late, passed on', 'Mei 18: in time, passed on, v2', 'Siti 21: in time']],
  ['a day late when she handed it in: a day, not three', MEI, '2026-12-16', [['2026-12-17', 'in'], ['2026-12-18', 'no'], ['2026-12-21 10:00', 'to', SITI], ['2026-12-22', 'in'], ['2026-12-22', 'yes']], ['Mei 21: 1 late, passed on, v2', 'Siti 22: in time']],
  ['given to her in good time and handed in by its day; sent back after it, and days later again: in time', MEI, '2026-12-16', [['2026-12-14 10:00', 'to', SITI], ['2026-12-16', 'in'], ['2026-12-18', 'no'], ['2026-12-23', 'in'], ['2026-12-23', 'yes']], ['Siti 23: in time, v2']],
  ['passed on while it waited, its day still to come: nor is he in time', MEI, '2026-12-18', [['2026-12-16', 'in'], ['2026-12-17 10:00', 'to', SITI], ['2026-12-18', 'yes']], ['Mei 17: in time, passed on', 'Siti 18: handed in before']],
  ['passed on while it waited for a yes: whoever has it now had nothing to hand in', MEI, '2026-12-15', [['2026-12-16', 'in'], ['2026-12-17 10:00', 'to', SITI], ['2026-12-18', 'yes']], ['Mei 17: 1 late, passed on', 'Siti 18: handed in before']],
  ['passed on while it waited, the wrong pick: hers, and in time, as she handed it in', SITI, '2026-12-16', [['2026-12-16', 'in'], ['2026-12-17 10:00', 'to', MEI], ['2026-12-17 10:01', 'to', SITI], ['2026-12-18', 'yes']], ['Siti 18: in time']],
  ['…and sent back while he had it: he was asked, and she has it anew', SITI, '2026-12-16', [['2026-12-17', 'in'], [AT18, 'to', ALI], ['2026-12-18 12:00', 'no'], ['2026-12-18 14:00', 'to', SITI], ['2026-12-21', 'in'], ['2026-12-21', 'yes']],
    ['Ali 18: no day, passed on, v2', 'Siti 18: 1 late, passed on', 'Siti 21: in time']],
  ['passed on while it waited, back once somebody else had handed it in: late until it left her hands, and nothing of hers to hand in since', SITI, '2026-12-15', [['2026-12-16 09:00', 'to', MEI], ['2026-12-17', 'in'], ['2026-12-18 09:00', 'to', SITI], ['2026-12-18', 'yes']],
    ['Siti 16: 1 late, passed on', 'Mei 18: in time, passed on', 'Siti 18: handed in before']],
  ['back, sent back to be changed: from its day until she handed it in', SITI, '2026-12-15', [['2026-12-16 09:00', 'to', MEI], ['2026-12-17', 'in'], ['2026-12-18', 'no'], ['2026-12-21 10:00', 'to', SITI], ['2026-12-22', 'in'], ['2026-12-22', 'yes']],
    ['Mei 21: in time, passed on, v2', 'Siti 22: 5 late']],
  ['given while it waited, sent back after its day: she has it from then — and is the one who was asked', MEI, '2026-12-17', [['2026-12-16', 'in'], ['2026-12-16 17:00', 'to', SITI], ['2026-12-18', 'no'], ['2026-12-22', 'in'], ['2026-12-22', 'yes']],
    ['Mei 16: in time, passed on', 'Siti 22: in time, v2']],
  ['the wrong pick between two requests: one stage, a day late, asked twice', SITI, '2026-12-16', [['2026-12-17', 'in'], ['2026-12-18 09:00', 'no'], [AT18, 'to', MEI], ['2026-12-18 10:01', 'to', SITI], ['2026-12-21', 'in'], ['2026-12-21 16:00', 'no'], ['2026-12-22', 'in'], ['2026-12-22', 'yes']],
    ['Siti 22: 1 late, v3']],
  ['hers at first, then twice again while it waited: nothing of hers to hand in', MEI, '2026-12-17', [['2026-12-15', 'to', ALI], ['2026-12-15', 'in'], ['2026-12-15 17:00', 'to', MEI], ['2026-12-16', 'to', SITI], ['2026-12-17', 'no'], ['2026-12-17 16:00', 'in'], [AT18, 'to', MEI], ['2026-12-18', 'yes']],
    ['Ali 15: in time, passed on', 'Siti 18: in time, passed on, v2', 'Mei 18: handed in before']],
]
const lived = []
for (const c of cases) lived.push(await relay(c))
// Somebody has these now.
const hold = [
  ['hers all along, two days over', SITI, '2026-12-22', [], ['Siti', '12-22', '12-22']],
  ['passed on the day after its day', ALI, '2026-12-22', [['2026-12-23 10:00', 'to', SITI]], ['Siti', '12-25', '12-22']],
  ['…with a day', ALI, '2026-12-22', [['2026-12-23 10:00', 'to', SITI], ['2026-12-23 10:05', 'day', '2026-12-24']], ['Siti', '12-24', '12-24']],
  ['…the wrong pick, put right', SITI, '2026-12-22', [['2026-12-23 10:00', 'to', ALI], ['2026-12-23 10:01', 'to', SITI]], ['Siti', '12-22', '12-22']],
  ['handed in on its day and sent back after it', SITI, '2026-12-22', [['2026-12-22', 'in'], ['2026-12-23', 'no']], ['Siti', '12-25', '12-22']],
  ['handed in on its day: whoever says yes has the day after', SITI, '2026-12-22', [['2026-12-22', 'in']], ['Siti', '12-23', '12-22']],
]
const held = []
for (const c of hold) held.push(await relay(c, true))
await set('2026-12-24 17:05')
r = await ask(...MONTH, { co: 'HK' })
for (const [i, [what, , , , want]] of cases.entries()) check(turns(r, lived[i]), want, what)
for (const [i, [what, , , , want]] of hold.entries()) check(byWhen(r, held[i].track), want, `in hand: ${what}`)
{
  // The figures of one of them: her work, its planned days hers; his is one stage held against its day, and not in time.
  const t = lived[0]
  await own(`UPDATE public.mkt_projects SET subsidiary_id = $2 WHERE id = $1`, [t.id, OHN])
  const x = await ask(...MONTH, { co: 'OHN' })
  check([figures(x, S.ali), timed(x, S.ali), figures(x, S.siti), timed(x, S.siti)], [[0, 17, 0, 0, 0, 0, 0], [1], [2, 17, 0, 1, 1, 0, 0], [1]], 'what each has in their figures')
  // What somebody else had handed in is finished by her, and in neither.
  const mine = r.done.filter(d => d.who === S.siti && !d.passed)
  const taken = r.done.filter(d => d.who === S.siti && d.passed)
  check([figures(r, S.siti)[3], timed(r, S.siti)[0], mine.some(d => d.idle)], [mine.length, mine.filter(d => d.timed).length + taken.filter(d => d.timed).length, true], 'handed in before it was hers: finished, and held against no day')
}

// The stage before was late: each by days of their own, and only who lets those pass is late.
await set('2026-12-10 09:00')
const chain = await quick('Chain', [['Design', S.ali, 2], ['Print', S.siti, 1], ['Post', S.josiah, 1]], HK)
check([await dueOf(chain), await dueOf(chain, 1), await dueOf(chain, 2)], ['2026-12-14', '2026-12-15', '2026-12-16'], 'planned one after the other')
for (const day of ['2026-12-17', '2026-12-18', '2026-12-22']) { await set(`${day} 15:00`); await hand(chain) }
// Back on the plan: what she handed in stays hers by the day she had, whoever does it after.
await set('2026-12-14 09:00')
const planned = await quick('Back on the plan', [['Design', S.ali, 1], ['Layout', S.mei, 1, [S.josiah]], ['Final', S.siti, 1, [S.josiah], { back: 0 }]], HK)
await hand(planned)
await hand(planned)
await say(planned, true)
await hand(planned)
await set('2026-12-16 10:00')
await say(planned, false)
await pass(planned, S.siti, 1)
await set('2026-12-17 15:00')
await hand(planned)
await set('2026-12-18 15:00')
await hand(planned)
await say(planned, true)
// Hers on the plan, then twice while it waited for a yes: she never had it to do.
await set('2026-12-14 09:00')
const waited = await quick('Hers while it waits', [['Design', S.ali, 1], ['Layout', S.mei, 2, [S.josiah]]], HK)
await pass(waited, S.ali, 1)
await hand(waited)
await hand(waited)
await set('2026-12-15 10:00')
await pass(waited, S.mei, 1)
await set('2026-12-16 10:00')
await pass(waited, S.siti, 1)
await say(waited, false)
await set('2026-12-17 10:00')
await hand(waited)
await set('2026-12-18 10:00')
await pass(waited, S.mei, 1)
await say(waited, true)
// Given on the plan, in good time and after its day: from the day it comes to her, either way.
const ahead = []
for (const [when, ...days] of [['2026-12-11 10:00', '2026-12-14 15:00', '2026-12-16 15:00'], ['2026-12-17 10:00', '2026-12-18 15:00', '2026-12-21 15:00']]) {
  await set('2026-12-10 09:00')
  const t = await quick('Given ahead', [['Design', S.ali, 2], ['Print', S.mei, 1]], HK)
  await set(when)
  await pass(t, S.siti, 1)
  for (const d of days) { await set(d); await hand(t) }
  ahead.push(t)
}
// Due so soon that its first stage's day was past when the task was made: late from the start. A run passed on before its day is hers from its day.
await set('2026-12-17 09:00')
const soon = await quick('Due yesterday', [['Design', S.siti, 2]], HK)
await own(`UPDATE public.mkt_stages SET due_on = '2026-12-16' WHERE project_id = $1`, [soon.id])
await set('2026-12-18 15:00')
await hand(soon)
await set('2026-12-10 09:00')
await act(U.josiah, `SELECT public.mkt_task_create($1, 'recurring', 'Weekly post', 'social', 'A brief', $2::jsonb, $3::jsonb)`, [HK, JSON.stringify([{ name: 'Post', who: S.ali, sla: 1, appr: [], form: [{ label: 'Copy', type: 'Text' }] }]),
  JSON.stringify({ freq: 'weekly', start: '2026-12-16', days: [3], every: 1, endMode: 'count', count: 1 })])
const [early] = await own(`SELECT id, track_id AS track FROM public.mkt_projects WHERE series_id IS NOT NULL`)
await pass(early, S.siti)
await set('2026-12-18 15:00')
await hand(early)
await set('2026-12-24 17:05')
r = await ask(...MONTH, { co: 'HK' })
check(r.done.filter(d => d.code === chain.track).map(d => [d.stage, Number(d.over), d.timed]), [['Design', 3, true], ['Print', 0, true], ['Post', 1, true]], 'the first was three days late; the next had a day of its own and kept it; the last had one, and did not')
check(r.done.filter(d => d.code === planned.track && d.stage === 'Layout').map(d => [NAME[d.who], Number(d.over), d.timed, d.passed === true]), [['Mei', 0, true, true], ['Siti', 0, true, false]], 'given to somebody else on the plan, after it had been handed in')
check(turns({ done: r.done.filter(d => d.stage === 'Layout') }, waited), ['Ali 15: in time, passed on', 'Siti 18: in time, passed on, v2', 'Mei 18: handed in before'], 'on the plan and while it waited, nothing was hers')
check(ahead.map(t => r.done.filter(d => d.code === t.track && d.stage === 'Print').map(d => [NAME[d.who], Number(d.over), d.timed])), [[['Siti', 1, true]], [['Siti', 0, true]]], 'given on the plan in good time, and it opened in time: its day; given after its day, and it opened late: her own')
check([soon, early].map(t => turns(r, t)), [['Siti 18: 2 late'], ['Siti 18: 1 late']], 'due before it was made; a run given to her a week before it began')
await wipe()

// ── One month by hand. Now is Thursday 24 December 2026, 5:05 pm; what follows is written as it stands ──────────────
await db.exec(`ALTER TABLE public.mkt_stages DISABLE TRIGGER mkt_stages_engine_v2`)
const t = v => (v ? `${v.length > 10 ? v : `${v} 15:00`}+08` : null)
/** A task as it stands: its stages [name, who, planned days, due, { came, taken, begun, sent, done, ver, ok, status }]. */
const task = async (made, stages, { cur = 0, status = 'active', sub = CAR, kind = 'quick', starts = null, series = null } = {}) => {
  await asSystem()
  const code = `${kind === 'recurring' ? 'RCR' : 'TSK'}-CAR-2612-${String(++no).padStart(3, '0')}`
  const project = await one(`INSERT INTO public.mkt_projects (track_id, kind, subsidiary_id, title, status, cur, created_at, starts_on, q_type, series_id, run_no) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'social', $9, $10) RETURNING id`,
    [code, kind, sub, `Task ${no}`, status, cur, t(made), starts, series, series ? 1 : null])
  for (const [idx, [name, who, plan, due, x = {}]] of stages.entries()) {
    await q(`INSERT INTO public.mkt_stages (project_id, idx, name, owner_staff, sla, due_on, starts_on, status, entered_at, accepted_at, started_at, submitted_at, done_at, ver, appr, appr_ok, appr_idx)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16::jsonb, $17)`,
    [project, idx, name, who, plan, due, x.starts ?? null, x.status ?? (x.done ? 'done' : idx === cur ? 'accepted' : 'planned'), t(x.came ?? (x.done ? made : null)), t(x.taken), t(x.begun), t(x.sent), t(x.done), x.ver ?? 0,
      JSON.stringify((x.ok ?? []).map(ids => ({ ids, rule: 'any' }))), JSON.stringify(x.yes ? { [x.yes]: t(x.done) } : {}), x.at ?? 0])
    // Finished: handed in, and sent back as often as it took versions.
    for (let v = 1; x.done && v <= (x.ver ?? 0); v++) {
      if (v > 1) await event(project, idx, 'changes', x.sent, U.josiah)
      await event(project, idx, 'submitted', x.sent)
    }
  }
  return { project, code, track: code }
}
const event = (project, idx, action, at, by = null, data = null) => own(`INSERT INTO public.mkt_events (project_id, at, actor_user, actor_name, action, stage_idx, data) VALUES ($1, $2, $3, 'X', $4, $5, $6::jsonb)`,
  [project, t(at), by, action, idx, data && JSON.stringify(data)])
const finished = (who, plan, due, done, x = {}) => task(x.made ?? '2026-12-01 09:00', [['Design', who, plan, due, { done, ...(x.ver ? { ver: x.ver, sent: x.sent ?? done, ok: [[S.josiah]], yes: S.josiah } : {}) }]], { status: 'done', ...x })
/** A stage's log: what happened to it, day by day. */
const lines = async (project, list, idx = 0) => { for (const [action, at, by = null, data = null] of list) await event(project, idx, action, at, by, data) }
/** Passed on as mkt_stage_reassign writes it. */
const given = (at, from, to, due, status = 'accepted') => ['reassigned', at, U.josiah, { from, to, status, due }]
const sent = (at, by) => ['submitted', at, by]
const back = (at, data = null) => ['changes', at, U.josiah, data]

// Mei, 1 to 24 December: eighteen weekdays. The 11th is Selangor's holiday, she was on leave on the 10th and away the morning
// of the 9th: 18 - 1 - 1 - 0.5 = 15.5 working days. What was asked for, taken back or on a weekend is no leave.
await leave(S.mei, '2026-12-16', '2026-12-17', 2, { status: 'pending' })
await leave(S.mei, '2026-12-18', '2026-12-18', 1, { status: 'cancelled' })
await leave(S.mei, '2026-12-21', '2026-12-21', 1, { kind: 'ot' })
await leave(S.mei, '2026-12-19', '2026-12-20', 2)
// What she finished: 2 + 3 + 1 + 4 + 2 = 12 planned days. Five stages: due the 2nd and handed in the 2nd; due the 7th, the 7th;
// due the 9th and handed in the 14th — half a day late: the 10th was her leave, the 11th a holiday, the 12th and 13th a weekend,
// the 14th a day: over by 1; due the 18th, sent the 18th and approved the 21st: on time; due the 22nd, the 23rd: over by 1.
await finished(S.mei, 2, '2026-12-02', '2026-12-02')
await finished(S.mei, 3, '2026-12-07', '2026-12-07', { ver: 1 })
await finished(S.mei, 1, '2026-12-09', '2026-12-14', { ver: 2 })
await finished(S.mei, 4, '2026-12-18', '2026-12-21', { ver: 1, sent: '2026-12-18 17:00' })
await finished(S.mei, 2, '2026-12-22', '2026-12-23', { sub: OHN })
// Not hers to count: finished before those days, and a task that was deleted.
await finished(S.mei, 5, '2026-11-30', '2026-11-30', { made: '2026-11-02 09:00' })
const gone = await finished(S.mei, 9, '2026-12-03', '2026-12-03')
await own(`UPDATE public.mkt_projects SET deleted_at = now(), status = 'cancelled' WHERE id = $1`, [gone.project])
r = await ask(...MONTH, { spans: [['2026-11-01', '2026-11-30'], ['2026-12-09', '2026-12-14']] })
// (…the 14th's was handed in, sent back and handed in again that day.)
check(figures(r, S.mei), [12, 15.5, 1.5, 5, 3, 3, 2], 'Mei’s December: 12 planned days in 15.5 working days, 1.5 away; 3 of 5 on time; 2 of 3 approved at once')
check(Math.round(figures(r, S.mei)[0] / figures(r, S.mei)[1] * 100), 77, '…which is 77%')
check(r.done.filter(d => d.who === S.mei).map(d => [d.day, Number(d.over), d.ver]), [['2026-12-02', 0, 0], ['2026-12-07', 0, 1], ['2026-12-14', 1, 2], ['2026-12-21', 0, 1], ['2026-12-23', 1, 0]],
  'the stages behind it: her leave, the holiday and the weekend are not days over')
check([figures(r, S.mei, 1), figures(r, S.mei, 2)], [[5, 21, 0, 1, 1, 0, 0], [1, 1 + 1 + 0.5 - 1, 1.5, 1, 0, 1, 0]], 'other days, asked with it: November from its first task, and one week')
check(r.first, '2026-11-02', 'nothing counts before the first task')
check(figures(await ask(...MONTH, { co: 'OHN' }), S.mei), [2, 15.5, 1.5, 1, 0, 0, 0], 'one company: its work, out of all her days')
check((await ask(...MONTH, { co: 'OHN' })).done.length, 5, '…with everybody’s stages still there, each with its company')
check(figures(await ask(...MONTH, { co: 'NOPE' }), S.mei), figures(r, S.mei), 'a code nobody has: every company')

// ── Two weeks of leave change nobody's figure ───────────────────────────────────────────────────────────────────────
// Ali: seven working days to the 9th, seven planned days finished, all on time. One more, due on the 14th, he handed in on the
// 24th: the day he came back.
for (const [plan, due] of [[3, '2026-12-03'], [2, '2026-12-07'], [2, '2026-12-09']]) await finished(S.ali, plan, due, due, { ver: 1 })
const before = await ask('2026-12-01', '2026-12-09')
check(figures(before, S.ali), [7, 7, 0, 3, 3, 3, 3], 'Ali to the 9th: 7 planned days in 7 working days, 100%')
const others = x => [S.mei, S.siti, S.josiah, S.kai].map(p => figures(x, p))
await finished(S.ali, 1, '2026-12-14', '2026-12-24', { ver: 1, sent: '2026-12-24 10:00' })
const whole = await ask(...MONTH)
check(figures(whole, S.ali), [8, 17, 0, 4, 3, 4, 4], 'without the leave, December would look half empty and one job late')
await leave(S.ali, '2026-12-10', '2026-12-23', 10)
r = await ask(...MONTH)
check(figures(r, S.ali), [8, 8, 9, 4, 4, 4, 4], 'on leave from the 10th to the 23rd: still 100%, still on time')
check(others(r), others(whole), '…and nobody else’s figure moves')
await finished(S.ali, 1, '2026-12-15', '2026-12-28')
check((await ask('2026-12-28', '2026-12-28')).done.map(d => Number(d.over)), [2], 'back on the 24th, handed in on the 28th: the 25th is no holiday yet, so two days over')
await own(`DELETE FROM public.mkt_projects WHERE track_id = (SELECT max(track_id) FROM public.mkt_projects)`)
// Due on a holiday — a day set by hand may be one — it is due on the next day that is worked; and on a weekend.
for (const [due, sent] of [['2026-12-11', '2026-12-14'], ['2026-12-11', '2026-12-15'], ['2026-12-13', '2026-12-14']]) await finished(S.kai, 1, due, sent)
await finished(S.ali, 1, '2026-12-11', '2026-12-24')
r = await ask(...MONTH)
check(r.done.filter(d => d.who === S.kai).map(d => Number(d.over)), [0, 0, 1], 'due on the holiday of Friday the 11th or that Sunday: Monday is in time, Tuesday a day late')
check([r.done.filter(d => d.who === S.ali).map(d => Number(d.over)), figures(r, S.ali)[4]], [[0, 0, 0, 0, 0], 5], 'a holiday inside his leave: the day he is back')
await own(`DELETE FROM public.mkt_projects WHERE track_id = (SELECT max(track_id) FROM public.mkt_projects)`)
// The client asks for changes on the link: of the last stage, and from there of the first.
const link = await task('2026-12-01 09:00', [['Design', S.kai, 2, '2026-12-03', { done: '2026-12-16', ver: 1, sent: '2026-12-02', ok: [['pic']], yes: 'pic' }],
  ['Final', S.josiah, 1, '2026-12-17', { done: '2026-12-17', ver: 1, sent: '2026-12-17', ok: [['pic']], yes: 'pic' }]], { status: 'done' })
await event(link.project, 1, 'pic changes', '2026-12-09', null, { pic: 1 })
await event(link.project, 1, 'pic changes', '2026-12-10', null, { back: 0, to: 'Design', pic: 1 })
r = await ask(...MONTH)
check(r.done.filter(d => d.code === link.code).map(d => [d.stage, d.ver, Number(d.over)]), [['Design', 2, 0], ['Final', 2, 0]], 'the client’s requests, each of the stage it was for')
// Nobody has to say yes to the first stage by itself: it is only counted once somebody sent it back.
const plain = await task('2026-12-01 09:00', [['Design', S.kai, 1, '2026-12-03', { done: '2026-12-16' }], ['Copy', S.kai, 1, '2026-12-04', { done: '2026-12-16' }],
  ['Final', S.josiah, 1, '2026-12-17', { done: '2026-12-17', ver: 1, sent: '2026-12-17', ok: [['pic']], yes: 'pic' }]], { status: 'done' })
for (const [idx, at] of [[0, '2026-12-02'], [1, '2026-12-04']]) await event(plain.project, idx, 'completed', at)
await event(plain.project, 2, 'changes', '2026-12-10', U.josiah, { back: 0, to: 'Design' })
for (const idx of [0, 1]) await event(plain.project, idx, 'completed', '2026-12-16')
r = await ask(...MONTH)
check(r.done.filter(d => d.code === plain.code).map(d => [d.stage, d.ver, Number(d.over)]).sort((a, b) => a[0].localeCompare(b[0])), [['Copy', 0, 0], ['Design', 2, 0], ['Final', 1, 0]], 'a stage without a yes of its own, sent back by a later one; handed in in time the first time')
await own(`DELETE FROM public.mkt_projects WHERE id = ANY ($1)`, [[link.project, plain.project]])

// ── Passed on before 20261227200100: the stage kept nobody, and the log says what it says ───────────────────────────
/** Ali's until Friday the 18th, then Siti's, who has had her own days since that migration came. */
const passed = async list => {
  const x = await task('2026-12-01 09:00', [['Design', S.siti, 2, '2026-12-15', { done: '2026-12-21' }]], { status: 'done', sub: HK })
  await own(`UPDATE public.mkt_stages SET held = $2::jsonb WHERE project_id = $1`, [x.project, JSON.stringify({ own: '2026-12-22', day: '2026-12-22', who: S.siti })])
  await lines(x.project, [...list, ['completed', '2026-12-21', U.siti]])
  return x
}
const handedIn = [sent('2026-12-17', U.mei), back('2026-12-17 16:00')]
const [logged, known, unknown, replaced] = [await passed([given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15')]), await passed([...handedIn, ['reassigned', '2026-12-18 10:00', U.josiah]]), await passed([['reassigned', '2026-12-18 10:00', U.josiah]]), await passed([])]
const [{ id: rec }] = await own(`INSERT INTO public.mkt_replacements (from_staff, to_staff, reason, by_name, done) VALUES ($1, $2, 'Left us', 'SIA', $3::jsonb) RETURNING id`,
  [S.kai, S.siti, JSON.stringify([{ key: `st:${id(990)}:0:owner`, status: 'todo', due: '2026-12-18' }, { key: `st:${replaced.project}:0:owner`, status: 'accepted', due: '2026-12-15' }])])
await own(`DELETE FROM public.mkt_events WHERE project_id = $1`, [replaced.project])
await lines(replaced.project, [['replaced', '2026-12-18 10:00', U.josiah, { role: 'owner', rec: Number(rec), dupe: false }], ['completed', '2026-12-21', U.siti]])
r = await ask(...MONTH, { co: 'HK' })
check([logged, replaced, known, unknown].map(x => turns(r, x)), [['Kai 18: 3 late, passed on', 'Siti 21: in time'], ['Kai 18: 3 late, passed on', 'Siti 21: in time'], ['Mei 18: 2 late, passed on, v2', 'Siti 21: in time'], ['Siti 21: in time']],
  'by the log’s day, or Replace Person’s record; from before the log kept from whom, by who had handed it in — and when nobody had, nobody is charged')
await own(`DELETE FROM public.mkt_projects WHERE subsidiary_id = $1`, [HK])

// HR's own mark on a day stands over the request, and a day HR set for everybody over the list of holidays.
await own(`INSERT INTO public.att_day_marks (staff_id, day, code, note) VALUES ('${S.ali}', '2026-12-10', 'P', 'Came in'), ('${S.siti}', '2026-12-02', 'SL', 'Private'), ('${S.siti}', '2026-12-03', 'L', 'Late'),
         ('${S.siti}', '2026-12-04', 'A', 'Missing'), ('${S.siti}', '2026-12-05', 'W', 'Weekend')`)
r = await ask(...MONTH)
check([figures(r, S.ali)[1], figures(r, S.siti).slice(1, 3)], [9, [16, 1]], 'marked at work: a working day; late or missing is no leave; a weekend is no day')
await own(`INSERT INTO public.att_day_overrides (day, code, name) VALUES ('2026-12-11', 'WD', 'Worked'), ('2026-12-24', 'SO', 'Christmas Eve off'), ('2026-12-28', 'CH', '')`)
r = await ask(...MONTH)
check([figures(r, S.kai)[1], r.holidays], [17, [['2026-12-24', 'Christmas Eve off'], ['2026-12-28', 'Day off']]], 'a working day made of a holiday, and days off made by HR, for everybody')
await own(`DELETE FROM public.att_day_overrides`)
await own(`DELETE FROM public.att_day_marks`)

// The days only: neither the kind of leave nor why leaves the database.
check(/HL|hospital|Operation|leave_code|reason/i.test(JSON.stringify(r)), false, 'no kind and no reason in the answer')
check(await peek1(`SELECT pg_get_function_result('public.mkt_days_off(date,date)'::regprocedure)`), 'TABLE(day date, staff uuid, part numeric, name text)', 'HR’s days: the day, who, how much of it — and a holiday’s name')

// Somebody who joined on the 14th counts from then.
await own(`UPDATE public.hr_staff_costs SET hire_date = '2026-12-14' WHERE id = $1`, [S.siti])
await finished(S.siti, 3, '2026-12-18', '2026-12-18')
r = await ask(...MONTH)
check(figures(r, S.siti).slice(0, 2), [3, 9], 'joined on the 14th: nine working days, not seventeen')
check(r.people.map(p => [p.first, p.login]), [['Ali', true], ['Kai', false], ['Mei', true], ['SIA', true], ['Siti', true]], 'Marketing’s people, whether they can be nudged — never Finance’s')

// ── What is in hand, and what the next four weeks hold ──────────────────────────────────────────────────────────────
await own(`INSERT INTO public.att_holidays (day, name, kind, states) VALUES ('2026-12-25', 'Christmas', 'compulsory', 'All'), ('2027-01-01', 'New Year', 'compulsory', 'All except Sarawak')`)
await leave(S.mei, '2026-12-29', '2026-12-29', 1)
await leave(S.mei, '2026-12-30', '2026-12-30', 0.5)
// 4 planned days, hers since Thursday the 24th at 10:00, due on Monday 4 January: the 24th, the 28th, half the 30th, the 31st and
// the 4th are hers, 4.5 days for 4 of work. The stage after it has the 5th and the 6th for 3.
const open = await task('2026-12-24 09:00', [['Design', S.mei, 4, '2027-01-04', { came: '2026-12-24 10:00', taken: '2026-12-24 10:30', begun: '2026-12-24 11:00', ok: [[S.josiah], ['pic']] }],
  ['Print', S.kai, 3, '2027-01-06', { starts: '2027-01-05' }]])
const late = await task('2026-12-14 09:00', [['Edit', S.kai, 3, '2026-12-22', { came: '2026-12-14 09:00', begun: '2026-12-14 09:30', status: 'changes' }]])
const level2 = await task('2026-12-18 09:00', [['Copy', S.siti, 2, '2026-12-28', { came: '2026-12-18 09:00', begun: '2026-12-18 09:00', sent: '2026-12-22 10:00', status: 'review', ver: 1, ok: [[S.josiah], ['pic']], at: 1 }]])
await own(`INSERT INTO public.mkt_events (project_id, at, actor_user, actor_name, action, stage_idx, version, data) VALUES
  ($1, '2026-12-22 10:00+08', '${U.siti}', 'Siti', 'submitted', 0, 'v1', NULL), ($1, '2026-12-23 11:30+08', '${U.josiah}', 'Sia Josiah', 'approved', 0, 'v1', NULL)`, [level2.project])
const evening = await task('2026-12-24 09:00', [['Post', S.ali, 1, '2026-12-28', { came: '2026-12-24 16:00', status: 'todo' }]])
const later = await task('2026-12-24 09:00', [['Shoot', S.ali, 2, '2027-01-08', { came: '2027-01-07 00:00', starts: '2027-01-07', status: 'todo' }]], { starts: '2027-01-07' })
// Nobody's plate: paused, and the pattern of a recurring task.
await task('2026-12-20 09:00', [['Design', S.siti, 1, '2026-12-28', { came: '2026-12-20 09:00' }]], { status: 'paused' })
await task('2026-12-20 09:00', [['Post', S.siti, 1, null, { status: 'planned' }]], { kind: 'recurring' })
r = await ask(...MONTH)
const job = x => jobOf(r, x.code)
check(r.jobs.map(j => j.code).sort(), [open, late, level2, evening].map(x => x.code).sort(), 'in hand: neither paused, nor a pattern, nor before its day')
check([job(open).lane, Number(job(open).left), job(late).lane, Number(job(late).left), job(evening).lane, Number(job(evening).left)], ['way', 3.5, 'back', 0, 'new', 1],
  'the working days its person has left after today: the 28th, half the 30th, the 31st and the 4th')
check([job(level2).lane, job(level2).waits, new Date(job(level2).since).toISOString()], ['ok', ['pic'], '2026-12-23T03:30:00.000Z'], 'the second to say yes has it since the first did')
check(r.answers.map(a => [a.name, a.n, Number(a.hours)]), [['SIA', 2, 9.5]], 'an answer took the office’s hours: one none, one from 10 on Tuesday to 11:30 on Wednesday, 7 and 2.5')
const load = (who, code) => Object.fromEntries(r.load.filter(l => l.who === who && l.code === code).flatMap(l => l.days.map(([d, n]) => [d, Number(n)])))
check(load(S.mei, open.code), { '2026-12-24': 0.889, '2026-12-28': 0.889, '2026-12-30': 0.444, '2026-12-31': 0.889, '2027-01-04': 0.889 }, 'spread over the days that are hers, half a day half')
check([load(S.kai, open.code), load(S.kai, late.code)], [{ '2027-01-05': 1.5, '2027-01-06': 1.5 }, { '2026-12-28': 1 }], 'the stage after it on its own days; a late one is a day’s work, from the next working day')
check([load(S.siti, level2.code), load(S.ali, evening.code), load(S.ali, later.code)], [{}, { '2026-12-28': 1 }, { '2027-01-07': 1, '2027-01-08': 1 }],
  'what waits for a yes takes nobody’s time; given in the afternoon, it begins the next day; work to come is on its days')
check(r.away, [[S.mei, '2026-12-29', 1], [S.mei, '2026-12-30', 0.5]], 'who is away, and how much of the day')
// Late: those after it come late too, and have their own days from then, one after the other. Siti's day is the 28th. Mei's three begin
// on the 29th, her leave; half the 30th, the 31st, the 4th and the 5th are hers. Ali has two after that.
const behindLate = await task('2026-12-07 09:00', [['Script', S.siti, 2, '2026-12-09', { came: '2026-12-07 09:00', begun: '2026-12-07 10:00' }], ['Shoot', S.mei, 3, '2026-12-14', { starts: '2026-12-10' }], ['Cut', S.ali, 2, '2026-12-16', { starts: '2026-12-15' }]])
// Behind it one whose planned days are still to come: it was to begin on the 29th, and comes on the 31st.
const stillAhead = await task('2026-12-07 09:00', [['Script', S.siti, 2, '2026-12-09', { came: '2026-12-07 09:00', begun: '2026-12-07 10:00' }], ['Shoot', S.josiah, 3, '2026-12-14', { starts: '2026-12-10' }], ['Cut', S.kai, 2, '2027-01-04', { starts: '2026-12-29' }]])
// Somebody held to a later day than the plan's has it until then.
const heldTo = await task('2026-12-07 09:00', [['Edit', S.kai, 3, '2026-12-22', { came: '2026-12-24 09:00', begun: '2026-12-24 09:00' }], ['Post', S.josiah, 1, '2026-12-23', { starts: '2026-12-23' }]])
await own(`UPDATE public.mkt_stages SET held = $2::jsonb WHERE project_id = $1 AND idx = 0`, [heldTo.project, JSON.stringify({ own: '2026-12-30', day: '2026-12-30', who: S.kai })])
r = await ask(...MONTH)
check([load(S.siti, behindLate.code), load(S.mei, behindLate.code), load(S.ali, behindLate.code)],
  [{ '2026-12-28': 1 }, { '2026-12-30': 0.429, '2026-12-31': 0.857, '2027-01-04': 0.857, '2027-01-05': 0.857 }, { '2027-01-06': 1, '2027-01-07': 1 }], 'nobody’s whole stage stands on tomorrow because the one before it is late')
check([load(S.josiah, stillAhead.code), load(S.kai, stillAhead.code)], [{ '2026-12-29': 1, '2026-12-30': 1, '2026-12-31': 1 }, { '2027-01-04': 1, '2027-01-05': 1 }], '…and one that was to begin before it could has its own days as well')
check([byWhen(r, heldTo.code), load(S.kai, heldTo.code), load(S.josiah, heldTo.code)], [['Kai', '12-30', '12-22'], { '2026-12-24': 0.75, '2026-12-28': 0.75, '2026-12-29': 0.75, '2026-12-30': 0.75 }, { '2026-12-31': 1 }], 'who has it late: up to their own day, and the one after it from then')
await own(`DELETE FROM public.mkt_projects WHERE id = ANY ($1)`, [[behindLate.project, stillAhead.project, heldTo.project]])
await leave(S.ali, '2026-12-28', '2026-12-28', 1)
r = await ask(...MONTH)
check(load(S.ali, evening.code), { '2026-12-28': 1 }, 'none of its days his to work: all of it stands on its last one')

// ── In hand, passed on: whose it is since when — by the log ─────────────────────────────────────────────────────────
const now = () => ask(...MONTH, { co: 'HK' })
const inHand = async (stages, list = [], { idx = 0, cur = 0 } = {}) => {
  const x = await task('2026-12-07 09:00', stages, { sub: HK, cur })
  await lines(x.project, list, idx)
  return x
}
const at7 = '2026-12-07 09:00'
const [whole2, half] = [
  await inHand([['Edit', S.siti, 2, '2026-12-22', { came: '2026-12-23 10:00', status: 'todo' }]], [given('2026-12-23 10:00', S.kai, S.siti, '2026-12-22')]),
  await inHand([['Edit', S.siti, 2, '2026-12-22', { came: at7, status: 'review', ver: 1, ok: [[S.josiah]], sent: '2026-12-21' }]], [sent('2026-12-21', U.mei), given('2026-12-23 10:00', S.mei, S.siti, '2026-12-22', 'review')]),
]
r = await now()
check([whole2, half].map(x => new Date(job(x).came).toISOString()), Array(2).fill('2026-12-23T02:00:00.000Z'), 'hers since it was passed on, while it waited for a yes too')
// A run passed on before its day has been hers since its day, not since that afternoon the week before.
const run2 = await task('2026-12-15 09:00', [['Post', S.siti, 1, '2026-12-28', { came: '2026-12-17 15:00', status: 'todo' }]], { sub: HK, starts: '2026-12-24' })
await lines(run2.project, [given('2026-12-17 15:00', S.kai, S.siti, '2026-12-28', 'todo')])
r = await now()
check(new Date(job(run2).came).toISOString(), '2026-12-23T16:00:00.000Z', 'a run: hers since the 24th')
// A bell rung before it was passed on was somebody else's — Replace Person leaves one sent back as it stood.
const rung = await inHand([['Edit', S.siti, 2, '2026-12-28', { came: '2026-12-22 09:00', status: 'changes' }]],
  [sent('2026-12-21', U.mei), back('2026-12-22 09:00'), ['nudged', '2026-12-23 09:00', U.josiah], given('2026-12-23 10:00', S.mei, S.siti, '2026-12-28', 'changes')])
const bellOf = async () => { r = await now(); return job(rung).nudged }
check(await bellOf(), null, 'nobody rang for her yet')
await lines(rung.project, [['nudged', '2026-12-23 11:00', U.josiah]])
check(new Date(await bellOf()).toISOString(), '2026-12-23T03:00:00.000Z', '…now somebody did')

// ── A yes passed on is waited for since then ────────────────────────────────────────────────────────────────────────
const from21 = { came: at7, status: 'review', ver: 1, sent: '2026-12-21 10:00' }
const took = (at, data) => ['replaced', at, U.boss, { role: 'appr', ...data }]
const [yes, pair, byRecord, nextYes] = [
  await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [[S.mei]] }]], [sent('2026-12-21 10:00', U.siti), took('2026-12-24 10:00', { level: 1, from: S.josiah, to: S.mei })]),
  await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [[S.mei, S.josiah]] }]], [sent('2026-12-21 10:00', U.siti), took('2026-12-24 10:00', { level: 1, from: S.kai, to: S.mei })]),
  await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [[S.mei]] }]], [sent('2026-12-21 10:00', U.siti)]),
  await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [['next']] }], ['Print', S.mei, 1, '2026-12-29']], [sent('2026-12-21 10:00', U.siti)]),
]
const [{ id: rec2 }] = await own(`INSERT INTO public.mkt_replacements (from_staff, to_staff, reason, by_name) VALUES ($1, $2, 'On leave', 'SIA') RETURNING id`, [S.josiah, S.mei])
await lines(byRecord.project, [took('2026-12-24 10:00', { rec: Number(rec2), dupe: false })])
await own(`UPDATE public.mkt_stages SET appr = jsonb_set(appr, '{0,nextWho}', to_jsonb($2::text)) WHERE project_id = $1 AND idx = 0`, [nextYes.project, S.mei])
await lines(nextYes.project, [given('2026-12-24 10:00', S.kai, S.mei, '2026-12-29', 'planned')], 1)
r = await now()
const hour = at => new Date(at).toISOString().slice(5, 16)
/** Whom it waits for, since when it was sent, and who took it over since, when. */
const wait = t => [job(t).waits, hour(job(t).since), Object.entries(job(t).took ?? {}).map(([who, at]) => [who, hour(at)])]
check([yes, byRecord, nextYes].map(wait), Array(3).fill([[S.mei], '12-21T02:00', [[S.mei, '12-24T02:00']]]), 'an approval given to Mei on Thursday at ten, by a manager, by Replace Person, or with the next stage: hers since then')
check(wait(pair), [[S.mei, S.josiah], '12-21T02:00', [[S.mei, '12-24T02:00']]], 'one of two: the other has had it since Monday')
const sooner = await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [[S.mei]] }]], [took('2026-12-18 10:00', { level: 1, from: S.josiah, to: S.mei }), sent('2026-12-21 10:00', U.siti)])
r = await now()
check(wait(sooner), [[S.mei], '12-21T02:00', []], 'hers before it was sent: since it was sent')
// Named himself, Josiah is given the next stage as well: he has had it since Monday all the same — also where a second yes is the next one's.
const named = []
for (const ok of [[[S.josiah]], [['next', S.josiah]], [[S.josiah], ['next']]]) {
  const x = await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok }], ['Print', S.josiah, 1, '2026-12-29']], [sent('2026-12-21 10:00', U.siti)])
  await own(`UPDATE public.mkt_stages SET appr = public.mkt_levels_next(appr, $2) WHERE project_id = $1 AND idx = 0`, [x.project, S.josiah])
  await lines(x.project, [given('2026-12-24 10:00', S.kai, S.josiah, '2026-12-29', 'planned')], 1)
  named.push(x)
}
r = await now()
check(named.map(wait), Array(3).fill([[S.josiah], '12-21T02:00', []]), 'an approver by name, who is given the next stage: no new wait')
await lines(named[0].project, [['approved', '2026-12-24 12:00', U.josiah]])
// The wrong approver picked, and put right a minute later: he has had it since Monday. Who got it on Tuesday and had it back on Thursday, since Tuesday; and
// what is sent again meanwhile begins anew.
const swapAt = (at, from, to) => took(at, { level: 1, from, to })
const [undone, tuesday, anew] = [
  await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [[S.josiah]] }]], [sent('2026-12-21 10:00', U.siti), swapAt('2026-12-24 10:00', S.josiah, S.mei), swapAt('2026-12-24 10:01', S.mei, S.josiah)]),
  await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [[S.mei]] }]], [sent('2026-12-21 10:00', U.siti), swapAt('2026-12-22 10:00', S.josiah, S.mei), swapAt('2026-12-23 10:00', S.mei, S.ali), swapAt('2026-12-24 10:00', S.ali, S.mei)]),
  await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok: [[S.josiah]], sent: '2026-12-23 10:00', ver: 2 }]],
    [sent('2026-12-21 10:00', U.siti), swapAt('2026-12-22 10:00', S.josiah, S.mei), back('2026-12-22 12:00'), sent('2026-12-23 10:00', U.siti), swapAt('2026-12-24 10:00', S.mei, S.josiah)]),
]
r = await now()
check([undone, tuesday, anew].map(wait), [[[S.josiah], '12-21T02:00', []], [[S.mei], '12-21T02:00', [[S.mei, '12-22T02:00']]], [[S.josiah], '12-23T02:00', [[S.josiah, '12-24T02:00']]]],
  'an approval that came back to whoever had it while it waited: no new wait')
await lines(undone.project, [['approved', '2026-12-24 12:00', U.josiah]])
await lines(yes.project, [['approved', '2026-12-24 12:00', U.mei]])
await lines(pair.project, [['approved', '2026-12-24 12:00', U.josiah]])
const thursday = async () => (await ask('2026-12-24', '2026-12-24', { co: 'HK' })).answers.map(a => [a.name, a.n, Number(a.hours)])
check(await thursday(), [['Mei', 1, 2], ['SIA', 3, 78]], 'two hours of hers; who had it from the beginning took them all, 7, 8, 8 and 3: the other of two, one who got the next stage meanwhile, and one it came back to')

// A sub-task the same: whose it is since when, and the yes of whoever has its stage.
const split = await inHand([['Edit', S.siti, 2, '2026-12-28', { came: '2026-12-24 10:00', begun: '2026-12-24 10:00' }]])
const part2 = async (n, title, who, status, due, delivery = {}) => (await own(`INSERT INTO public.mkt_subtasks (project_id, stage_idx, code, title, assignee, status, due_on, created_at, delivery) VALUES ($1, 0, $2, $3, $4, $5, $6, '2026-12-14 09:00+08', $7::jsonb) RETURNING id`,
  [split.project, `${split.code}-S${n}`, title, who, status, due, JSON.stringify(delivery)]))[0].id
const parts = [await part2(1, 'Script', S.mei, 'working', '2026-12-22'), await part2(2, 'Voice', S.mei, 'todo', '2026-12-22'), await part2(3, 'Music', S.mei, 'todo', '2026-12-22'),
  await part2(4, 'Cover', S.mei, 'ready', '2026-12-22', { at: '2026-12-21T10:00:00+08:00', v: 1 }), await part2(5, 'Titles', S.mei, 'revising', '2026-12-22')]
const of = (i, x = {}) => ({ subtask: parts[i], code: `${split.code}-S${i + 1}`, ...x })
// Its record: a stage of hers, another task's sub-task and this one.
await own(`UPDATE public.mkt_replacements SET done = $2::jsonb WHERE id = $1`, [rec2, JSON.stringify([{ key: `st:${split.project}:0:appr` }, { key: `sub:${id(991)}`, subtask: 'Music', status: 'todo' }, { key: `sub:${parts[2]}`, subtask: 'Music', status: 'todo', due: '2026-12-22' }])])
await lines(byRecord.project, [['replaced', '2026-12-23 09:59', U.josiah, { role: 'subtask', rec: Number(rec2), subtask: 'Music' }]])
await lines(split.project, [['subtask reassigned', '2026-12-23 10:00', U.josiah, of(1)], ['replaced', '2026-12-23 10:00', U.josiah, { role: 'subtask', rec: Number(rec2), subtask: 'Music' }], ['delivered', '2026-12-21 10:00', U.mei, of(3)],
  ['delivered', '2026-12-23 10:00', U.mei, of(4)], ['delivery returned', '2026-12-23 12:00', U.josiah, of(4)], given('2026-12-24 10:00', S.josiah, S.siti, '2026-12-28')])
r = await now()
const partOf = i => r.jobs.find(j => j.part === parts[i])
check([0, 1, 2, 4].map(i => hour(partOf(i).came)), ['12-14T01:00', '12-23T02:00', '12-23T02:00', '12-14T01:00'], 'new to her since it was passed on — which one, Replace Person’s record says —; one that came back to be changed is not')
check([partOf(3).waits, hour(partOf(3).since)], [[S.siti], '12-24T02:00'], 'sent on Monday: whoever has its stage since Thursday has had it since then')
await lines(split.project, [['delivery approved', '2026-12-24 11:00', U.siti, of(3)]])
check((await thursday()).at(-1), ['Siti', 1, 1], '…and answered in an hour')
// Its stage given to the wrong person, and back to her: she has had it since Monday.
const split2 = await inHand([['Edit', S.siti, 2, '2026-12-28', { came: '2026-12-24 10:01', status: 'todo' }]], [given('2026-12-24 10:00', S.siti, S.ali, '2026-12-28'), given('2026-12-24 10:01', S.ali, S.siti, '2026-12-28', 'todo')])
const [{ id: poster }] = await own(`INSERT INTO public.mkt_subtasks (project_id, stage_idx, code, title, assignee, status, due_on, created_at, delivery) VALUES ($1, 0, $2, 'Poster', $3, 'ready', '2026-12-22', '2026-12-14 09:00+08', '{"at":"2026-12-21T10:00:00+08:00","v":1}') RETURNING id`,
  [split2.project, `${split2.code}-S1`, S.mei])
r = await now()
check([r.jobs.find(j => j.part === poster).waits, hour(r.jobs.find(j => j.part === poster).since)], [[S.siti], '12-21T02:00'], 'the yes to a sub-task, back with whoever had it while it waited')
await own(`DELETE FROM public.mkt_projects WHERE subsidiary_id = $1`, [HK])

// The PIC's answers count under their name, and only in those days; one of a pair's first yes ends nobody's wait.
await own(`INSERT INTO public.mkt_events (project_id, at, actor_name, action, stage_idx, version, data) VALUES
  ($1, '2026-12-23 15:30+08', 'Kelvin Tan (PIC)', 'pic approved', 0, 'v1', '{"waiting":"Hana"}'), ($1, '2026-12-24 11:30+08', 'Hana (PIC)', 'pic changes', 0, 'v1', NULL)`, [level2.project])
r = await ask(...MONTH)
check(r.answers.map(a => [a.who, a.name, a.n, Number(a.hours)]), [[null, 'Hana (PIC)', 1, 8], [null, 'Kelvin Tan (PIC)', 1, 3], [S.josiah, 'SIA', 2, 9.5]], 'each since the approval before theirs')
check((await ask('2026-12-24', '2026-12-24')).answers.map(a => a.name), ['Hana (PIC)'], 'one day’s answers')
check((await ask(...MONTH, { co: 'OHN' })).answers, [], 'one company’s')

// Somebody who left Marketing: out of everybody's figures, their name still on the job they hold.
await own(`UPDATE public.hr_staff_costs SET status = 'inactive' WHERE id = $1`, [S.kai])
r = await ask(...MONTH)
check([r.people.map(p => p.first), Object.keys(r.spans[0]).length, r.others, job(late).who], [['Ali', 'Mei', 'SIA', 'Siti'], 4, { [S.kai]: 'Kai' }, S.kai], 'left: no figure, no days, a name')

// ── Three weeks lived through, slower than they were planned: against a book kept here, from the rows themselves ────
await wipe()
await own(`DELETE FROM public.att_holidays`)
await own(`DELETE FROM public.att_requests`)
await own(`UPDATE public.hr_staff_costs SET hire_date = NULL`)
await db.exec(`ALTER TABLE public.mkt_stages ENABLE TRIGGER mkt_stages_engine_v2`)
{
  let seed = 7
  const any = n => { seed = (seed * 48271) % 2147483647; return seed % n }
  const crew = [S.mei, S.ali, S.siti, S.josiah]
  const day = n => new Date(Date.parse('2027-02-01T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
  /** Of every stage handed in: whose, the day they were held to when they first handed it in, that day; and how often it was sent back. */
  const book = new Map()
  let came = 0
  for (let d = 0; d < 21; d++) {
    if (d % 7 > 4) continue
    for (const h of ['09', '14', '17']) {
      await set(`${day(d)} ${h}:${10 + any(40)}`)
      for (let n = h === '09' && d < 14 ? 3 : 0; n; n--)
        await quick(`Task ${d} ${n}`, Array.from({ length: 1 + any(4) }, (_, i) => [`Stage ${i}`, crew[any(4)], any(3) ? 1 : 3, any(2) ? [S.josiah] : [], i && !any(3) ? { back: any(i) } : {}]))
      for (const x of await own(`SELECT p.id, p.track_id AS track, s.idx, s.status, s.owner_staff AS who, (s.spec ->> 'back')::int AS back, s.day_on::text AS held, s.due_on::text AS due FROM public.mkt_projects p JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur
          WHERE p.status = 'active' ORDER BY p.track_id`)) {
        const dice = any(100)
        if (dice > 32) continue
        const key = n => `${x.track} ${n}`
        if (x.status === 'review') {
          await say(x, dice > 7)
          if (dice <= 7) book.get(key(x.back ?? x.idx)).asked++
        } else if (x.status === 'todo' && dice > 9) await act(LOGIN[x.who], `SELECT public.mkt_stage_accept($1)`, [x.id])
        else {
          if (!book.has(key(x.idx))) { book.set(key(x.idx), { who: x.who, held: x.held, sent: day(d), asked: 0 }); came += Number(x.held > x.due) }
          await hand(x)
        }
      }
    }
  }
  await set(`${day(21)} 10:00`)
  r = await ask(day(0), day(21), { spans: [[day(0), day(6)], [day(9), day(9)], [day(7), day(21)]] })
  /** The weekdays after the one, up to and with the other. */
  const over = (a, b) => { let n = 0; for (let x = Date.parse(a) + 864e5; x <= Date.parse(b); x += 864e5) n += Number(new Date(x).getUTCDay() % 6 !== 0); return n }
  const stages = await own(`SELECT p.track_id AS track, p.status AS task, s.idx, s.name, s.owner_staff AS who, s.sla, s.status, s.due_on::text AS due, s.day_on::text AS held, s.appr_ok <> '{}' AS yes, (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text AS day, p.cur
                              FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id`)
  const line = x => `${x.code} ${x.stage} ${NAME[x.who]} ${x.day} ${x.plan}d v${x.ver} ${Number(x.over)} over ${x.timed} ${x.idle}`
  const want = stages.filter(s => s.status === 'done').map(s => {
    const { who, held, sent, asked } = book.get(`${s.track} ${s.idx}`)
    return { code: s.track, stage: s.name, who, day: s.day, plan: s.sla, ver: asked || s.yes ? 1 + asked : 0, over: over(held, sent), timed: true, idle: false }
  })
  check(r.done.map(line).sort(), want.map(line).sort(), 'every stage finished: held against the day whoever did it was held to when they first handed it in')
  check(r.jobs.map(j => [j.code, j.stage, j.who, j.due, j.planned].join(' ')).sort(), stages.filter(s => s.task === 'active' && s.idx === s.cur).map(s => [s.track, s.name, s.who, s.held, s.due].join(' ')).sort(), 'every one in hand: by its own day, the plan’s beside it')
  for (const [i, [f, to]] of [[day(0), day(21)], [day(0), day(6)], [day(9), day(9)], [day(7), day(21)]].entries())
    for (const who of crew) {
      const mine = want.filter(x => x.who === who && x.day >= f && x.day <= to)
      check([...figures(r, who, i), ...timed(r, who, i)].filter((_, n) => n !== 1), [mine.reduce((n, x) => n + x.plan, 0), 0, mine.length, mine.filter(x => !x.over).length, mine.filter(x => x.ver).length, mine.filter(x => x.ver === 1).length, mine.length], `${NAME[who]}, ${f} to ${to}: the figures add up`)
    }
  const late = want.filter(x => x.over).length
  check([want.length > 40, came > 8, late > 5, want.length - late > 20, r.jobs.length > 5], Array(5).fill(true), 'enough of it: stages that came late, in time by their own days or not')
}

m.done('marketing tracking')
