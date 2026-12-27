// Local PostgreSQL regression for 20261227080000 (2026-12-27 — Marketing View v2, the Tracking Dashboard): mkt_tracking() reads
// what the stage machine writes; one person's month, counted by hand, is the figure it gives; two weeks of leave change
// nobody's; HR's days come without their kind or reason, to nobody's session; and it is the managers' alone. And for
// 20261227150000 (the same day): a stage passed on is late for whoever had it when its day passed, never for whoever took it
// after; a yes passed on is waited for since then; and where nobody passes anything on, every figure is the one it was.
// Marketing's migrations run in production's order (marketing-db.mjs). No live I/O.
import { id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb()
const { db, q, one, peek1, as, asSystem, check, refuses } = m
/** HR's side of it, as 20261015030100_attendance.sql makes it (the columns this reads). */
const HR = `
  ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS hire_date date;
  CREATE TABLE IF NOT EXISTS public.att_day_marks (staff_id uuid NOT NULL REFERENCES public.hr_staff_costs(id), day date NOT NULL,
    code text NOT NULL CHECK (code ~ '^[A-Z]{1,2}$'), note text NOT NULL, by_name text NOT NULL DEFAULT 'HR', PRIMARY KEY (staff_id, day));
  CREATE TABLE IF NOT EXISTS public.att_day_overrides (day date PRIMARY KEY, code text NOT NULL CHECK (code IN ('H', 'CH', 'SO', 'WD')),
    name text NOT NULL DEFAULT '', by_name text NOT NULL DEFAULT 'HR');
  CREATE TABLE IF NOT EXISTS public.att_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ref text NOT NULL UNIQUE, staff_id uuid NOT NULL REFERENCES public.hr_staff_costs(id),
    kind text NOT NULL, leave_code text, date_from date, date_to date, days numeric(6,2), reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending');`

// ── A stage passed on starts from production's bodies (md5(prosrc) without \r, read 2026-12-27), and may run twice ───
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
  const [{ def: old }] = await was.peek(`SELECT pg_get_functiondef('public.mkt_tracking(date,date,text,jsonb)'::regprocedure) AS def`)
  await was.asSystem()
  await was.run('20261227150000_marketing_tracking_passed.sql')
  const once = await others()
  await was.run('20261227150000_marketing_tracking_passed.sql')
  check([once.filter((f, i) => f.md5 !== before[i].md5).map(f => f.fn.split('(')[0]).sort(), await others()], [['mkt_approver_reassign', 'mkt_deliverable_plan', 'mkt_stage_reassign', 'mkt_subtask_change', 'mkt_tracking'], once],
    'five functions, and nothing else; run again, nothing')

  // ── Nobody passes anything on: the figures are production's, whatever opened after its day ────────────────────────
  // Three weeks lived through by the real functions, on a clock that is set; then its body of before beside the new one.
  await was.db.exec(HR)
  await was.db.exec(old.replace('FUNCTION public.mkt_tracking(', 'FUNCTION public.mkt_tracking_old('))
  await was.db.exec(`CREATE FUNCTION public.test_now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT current_setting('test.now')::timestamptz $$`)
  const at = async (day, h, min = 0) => {
    await was.q(`SELECT set_config('test.now', $1, false)`, [new Date(Date.parse('2026-08-03T00:00:00+08:00') + ((day * 24 + h) * 60 + min) * 6e4).toISOString()])
  }
  await at(0, 9)
  for (const { def } of await was.peek(`SELECT pg_get_functiondef(p.oid) AS def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname LIKE 'mkt%' AND p.prosrc LIKE '%now()%'`)) await was.db.exec(def.replace(/\bnow\(\)/g, 'public.test_now()'))
  for (const { t, c } of await was.peek(`SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'mkt%' AND column_default LIKE '%now()%'`))
    await was.db.exec(`ALTER TABLE public.${t} ALTER COLUMN ${c} SET DEFAULT public.test_now()`)
  await was.q(`INSERT INTO public.att_holidays (day, name, kind, states) VALUES ('2026-08-12', 'A holiday', 'chosen', 'All')`)
  await was.q(`INSERT INTO public.att_requests (ref, staff_id, kind, leave_code, date_from, date_to, days, status) VALUES ('A', $1, 'leave', 'AL', '2026-08-10', '2026-08-11', 2, 'approved'), ('B', $2, 'leave', 'AL', '2026-08-06', '2026-08-06', 0.5, 'approved')`, [S.ali, S.mei])
  let seed = 7
  const any = n => { seed = (seed * 48271) % 2147483647; return seed % n }
  const crew = [S.mei, S.ali, S.siti, S.josiah], login = { [S.mei]: U.mei, [S.ali]: U.ali, [S.siti]: U.siti, [S.josiah]: U.josiah }
  const all = [...MANAGER, 'marketing.approve']
  const go = async (user, text, params) => { await was.as(user, all); return was.one(text, params) }
  const car = await was.peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
  for (let d = 0; d < 21; d++) {
    if (d % 7 > 4) continue
    for (const [h, min] of [[9, any(50)], [14, any(50)], [d % 3 ? 17 : 18, 10 + any(45)]]) {
      await at(d, h, min)
      for (let n = h === 9 && d < 14 ? 3 : 0; n; n--) {
        const stages = Array.from({ length: 1 + any(4) }, (_, i) => ({ name: `Stage ${i}`, who: crew[any(4)], sla: any(3) ? 1 : 3, appr: any(2) ? [S.josiah] : [], form: [{ label: 'Copy', type: 'Text' }], ...(i && !any(3) ? { back: any(i) } : {}) }))
        await go(U.josiah, `SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [car, `Task ${d} ${n}`, JSON.stringify(stages)])
      }
      await was.peek(`UPDATE public.mkt_stages SET split = true WHERE NOT split`)
      for (const t of await was.peek(`SELECT p.id, s.idx, s.status, s.owner_staff AS who, s.due_on::text AS due, x.id AS part, x.status AS part_is, x.assignee AS part_who FROM public.mkt_projects p JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur
          LEFT JOIN public.mkt_subtasks x ON x.project_id = p.id AND x.stage_idx = s.idx AND x.status <> 'approved' WHERE p.status = 'active' ORDER BY p.track_id`)) {
        // Slower than it was planned, so that many a stage opens late.
        const x = any(100)
        if (x > 27) continue
        if (x < 1) await go(U.josiah, `SELECT public.mkt_stage_move($1, $2, $3::date, $4::date)`, [t.id, t.idx, new Date(Date.parse('2026-08-09T00:00:00Z') + d * 864e5).toISOString().slice(0, 10), t.due]).catch(() => null)
        else if (t.part_is === 'ready') await go(login[t.who], `SELECT public.mkt_subtask_review($1, $2, 'Bigger')`, [t.part, x > 9])
        else if (t.part_is === 'todo') await go(login[t.part_who], `SELECT public.mkt_subtask_take($1, true)`, [t.part])
        else if (t.part) { await go(login[t.part_who], `SELECT public.mkt_subtask_save($1, '{"notes":"Matt"}')`, [t.part]); await go(login[t.part_who], `SELECT public.mkt_subtask_deliver($1)`, [t.part]) }
        else if (t.status === 'todo') await go(login[t.who], `SELECT public.mkt_stage_accept($1)`, [t.id])
        else if (t.status === 'accepted' && x < 5) await go(login[t.who], `SELECT public.mkt_subtask_add($1, 'Cover', $2, (public.test_now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)`, [t.id, crew[(crew.indexOf(t.who) + 1) % 4]])
        else if (t.status === 'review') await go(U.josiah, `SELECT public.mkt_stage_decide($1, $2, 'Bigger')`, [t.id, x > 5])
        else { await go(login[t.who], `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"x"}}')`, [t.id]); if (x > 4) await go(login[t.who], `SELECT public.mkt_stage_submit($1)`, [t.id]) }
      }
    }
  }
  await at(21, 10)
  await was.as(U.josiah, MANAGER)
  const spans = JSON.stringify([['2026-08-03', '2026-08-09'], ['2026-08-12', '2026-08-12'], ['2026-08-10', '2026-08-24']].map(([from, to]) => ({ from, to })))
  const [a, b] = [await was.one(`SELECT public.mkt_tracking_old('2026-08-03', '2026-08-24', NULL, $1::jsonb)`, [spans]), await was.one(`SELECT public.mkt_tracking('2026-08-03', '2026-08-24', NULL, $1::jsonb)`, [spans])]
  // What only the new one says: that nothing is spared.
  const more = [b.done.every(d => d.timed && !d.idle), b.jobs.some(j => j.given || j.idle || j.took), b.spans.flatMap(x => Object.values(x)).every(v => v[7] === v[3] && v[8] === 0)]
  for (const x of b.spans) for (const who of Object.keys(x)) x[who] = x[who].slice(0, 7)
  for (const d of b.done) { delete d.timed; delete d.idle }
  for (const j of b.jobs) { delete j.given; delete j.idle; delete j.took }
  const lateOnes = await was.peek1(`SELECT count(*)::int FROM public.mkt_events e JOIN public.mkt_stages s ON s.project_id = e.project_id AND s.idx = e.stage_idx WHERE e.action = 'opened' AND (e.at AT TIME ZONE 'Asia/Kuala_Lumpur')::date > s.due_on`)
  check([b, more, lateOnes > 5, a.done.length > 30, a.jobs.length > 10, a.jobs.filter(j => j.part && j.lane === 'back').length], [a, [true, false, true], true, true, true, 1],
    'tasks nobody passed on: every figure, every stage and every job as production has them, the stages that opened after their day and a sub-task sent back with them')
  await was.db.close()
}
/** Written by the database's owner, whoever is signed in. */
const own = m.peek

await db.exec(HR)

const ask = async (from, to, { co = null, spans = [], who = U.josiah } = {}) => {
  await as(who, MANAGER)
  return one(`SELECT public.mkt_tracking($1, $2, $3, $4::jsonb)`, [from, to, co, JSON.stringify(spans.map(([f, t]) => ({ from: f, to: t })))])
}
/** Somebody's figures: planned days finished, working days, days away, stages finished, on time, that needed a yes, approved at once. */
const figures = (r, who, i = 0) => r.spans[i][who].slice(0, 7).map(Number)
/** …and of those stages: held against their day, finished but not held against it. */
const held = (r, who, i = 0) => r.spans[i][who].slice(7).map(Number)
const [CAR, OHN] = [await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`), id(702)]
await q(`INSERT INTO public.mkt_subsidiaries (id, code, name) VALUES ($1, 'OHN', 'Ohana')`, [OHN])

// ── What the stage machine writes is what it reads ──────────────────────────────────────────────────────────────────
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
await as(U.josiah, MANAGER)
const live = await one(`SELECT public.mkt_task_create($1, 'quick', 'Price tags', 'social', 'A brief', $2::jsonb, NULL)`, [CAR, JSON.stringify([
  { name: 'Design', who: S.mei, sla: 2, appr: [S.josiah], form: [{ label: 'Copy', type: 'Text' }] }, { name: 'Print', who: S.ali, sla: 1, form: [{ label: 'Proof', type: 'Text' }] }])])
const jobOf = (r, code = live.track) => r.jobs.find(j => j.code === code)
const around = () => ask(plus(today, -1), plus(today, 1))
let r = await around()
check([r.first, r.today, r.me], [today, today, S.josiah], 'it counts from the day of the first task')
check([jobOf(r).who, jobOf(r).lane, jobOf(r).stage, jobOf(r).plan, jobOf(r).waits, jobOf(r).since], [S.mei, 'new', 'Design', 2, [], null], 'given: with Mei, not accepted')
const act = (user, text, params, actions = STAFF) => as(user, actions).then(() => one(text, params))
await act(U.mei, `SELECT public.mkt_stage_accept($1)`, [live.id])
check(jobOf(await around()).lane, 'todo', 'accepted: to start')
await act(U.mei, `SELECT public.mkt_stage_start($1)`, [live.id])
check(jobOf(await around()).lane, 'way', 'started: on the way')
await act(U.mei, `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"New year"}}')`, [live.id])
await act(U.mei, `SELECT public.mkt_stage_submit($1)`, [live.id])
r = await around()
check([jobOf(r).lane, jobOf(r).waits, jobOf(r).since !== null, jobOf(r).nudged], ['ok', [S.josiah], true, null], 'sent: with Josiah, since then')
await act(U.josiah, `SELECT public.mkt_stage_decide($1, false, 'Bigger')`, [live.id], MANAGER)
check(jobOf(await around()).lane, 'back', 'changes asked for: back with Mei')
await act(U.josiah, `SELECT public.mkt_nudge($1)`, [live.id], MANAGER)
check(jobOf(await around()).nudged !== null, true, 'nudged since it came')
await act(U.mei, `SELECT public.mkt_stage_submit($1)`, [live.id])
await act(U.josiah, `SELECT public.mkt_stage_decide($1, true, '')`, [live.id], MANAGER)
r = await around()
check(figures(r, S.mei).filter((_, i) => i !== 1), [2, 0, 1, 1, 1, 0], 'finished: 2 planned days, on time, approved at the second try')
check(r.done.map(d => [d.who, d.code, d.stage, d.plan, Number(d.over), d.ver]), [[S.mei, live.track, 'Design', 2, 0, 2]], '…and the stage behind it')
check(r.answers.map(a => [a.who, a.name, a.n]), [[S.josiah, 'SIA', 2]], 'Josiah answered twice')
check([jobOf(r).who, jobOf(r).stage, jobOf(r).nudged], [S.ali, 'Print', null], 'the next one is Ali’s; the nudge was the last one’s')
await act(U.ali, `SELECT public.mkt_stage_accept($1)`, [live.id])
await asSystem()
await q(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [live.id])
const part = await act(U.ali, `SELECT public.mkt_subtask_add($1, 'Pick the paper', $2, $3::date)`, [live.id, S.siti, today])
check([jobOf(await around(), part.code).who, jobOf(await around(), part.code).lane, jobOf(await around(), part.code).plan], [S.siti, 'new', 0], 'a sub-task is a job of its own, without days')
await act(U.josiah, `SELECT public.mkt_subtask_nudge($1)`, [part.subtask], MANAGER)
r = await around()
check([jobOf(r, part.code).nudged !== null, jobOf(r).nudged], [true, null], 'nudged by itself (My Space, 20261227020000): its own bell rests, not its task’s')
await act(U.siti, `SELECT public.mkt_subtask_take($1, true)`, [part.subtask])
await act(U.siti, `SELECT public.mkt_subtask_save($1, '{"notes":"Matt"}')`, [part.subtask])
await act(U.siti, `SELECT public.mkt_subtask_deliver($1)`, [part.subtask])
r = await around()
check([jobOf(r, part.code).lane, jobOf(r, part.code).waits, jobOf(r, part.code).part === part.subtask, jobOf(r, part.code).since !== null], ['ok', [S.ali], true, true], 'delivered: it waits for whoever gave it, since then')
await act(U.ali, `SELECT public.mkt_subtask_review($1, true, NULL)`, [part.subtask])
r = await around()
check([jobOf(r, part.code), r.answers.map(a => [a.name, a.n])], [undefined, [['Ali', 1], ['SIA', 2]]], 'approved: out of everybody’s hands, an answer of Ali’s')
await act(U.ali, `SELECT public.mkt_stage_save($1, '{"vals":{"Proof":"OK"}}')`, [live.id])
await act(U.ali, `SELECT public.mkt_stage_submit($1)`, [live.id])
r = await around()
check([r.jobs, figures(r, S.ali).filter((_, i) => i !== 1)], [[], [1, 0, 1, 1, 0, 0]], 'a stage nobody has to approve is finished when it is done, and asks for no yes')

// ── Sent back: whoever was asked, nobody else ───────────────────────────────────────────────────────────────────────
const quick = async (title, stages) => {
  await as(U.josiah, MANAGER)
  return one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [CAR, title,
    JSON.stringify(stages.map(([name, who, sla, appr, more]) => ({ name, who, sla, appr, form: [{ label: 'Copy', type: 'Text' }], ...more })))])
}
/** Whoever has it does it and hands it in. */
const hand = async (t, user) => {
  if (await peek1(`SELECT s.status = 'todo' FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id AND p.cur = s.idx WHERE p.id = $1`, [t.id])) await act(user, `SELECT public.mkt_stage_accept($1)`, [t.id])
  await act(user, `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"x"}}')`, [t.id])
  await act(user, `SELECT public.mkt_stage_submit($1)`, [t.id])
}
const say = (t, yes, user = U.josiah) => act(user, `SELECT public.mkt_stage_decide($1, $2, $3)`, [t.id, yes, yes ? '' : 'Bigger'], [...MANAGER, 'marketing.approve'])
/** The stages of a task behind the figures: whose, which, how many versions, days over. */
const behind = (r, t) => r.done.filter(d => d.code === t.track).map(d => [d.who, d.stage, d.ver, Number(d.over), ...(d.passed ? ['passed'] : [])]).sort((a, b) => a[1].localeCompare(b[1]) || a[2] - b[2] || a[0].localeCompare(b[0]))
const wide = () => ask(plus(today, -40), today)
await asSystem()
await q(`DELETE FROM public.mkt_events`)
await q(`DELETE FROM public.mkt_projects`)

// Final's approver sends the first stage back: Design has to change, Layout between them is only done again.
const road = await quick('Price tags', [['Design', S.mei, 2, [S.josiah]], ['Layout', S.ali, 2, [S.josiah]], ['Final', S.siti, 1, [S.josiah], { back: 0 }]])
for (const u of [U.mei, U.ali]) { await hand(road, u); await say(road, true) }
await hand(road, U.siti)
/** All that happened to a task so far, two weeks ago: its days are long over. */
const fortnight = async t => {
  await own(`UPDATE public.mkt_events SET at = at - interval '14 days' WHERE project_id = $1`, [t.id])
  await own(`UPDATE public.mkt_projects SET created_at = created_at - interval '14 days', starts_on = starts_on - 14 WHERE id = $1`, [t.id])
  await own(`UPDATE public.mkt_stages SET entered_at = entered_at - interval '14 days', accepted_at = accepted_at - interval '14 days', started_at = started_at - interval '14 days',
    submitted_at = submitted_at - interval '14 days', done_at = done_at - interval '14 days', due_on = due_on - 14, starts_on = starts_on - 14 WHERE project_id = $1`, [t.id])
}
// …all of that two weeks ago, each in good time.
await fortnight(road)
await say(road, false)
for (const u of [U.mei, U.ali, U.siti]) { await hand(road, u); await say(road, true) }
r = await wide()
check(behind(r, road), [[S.mei, 'Design', 2, 0], [S.siti, 'Final', 1, 0], [S.ali, 'Layout', 1, 0]], 'one "change this" is the stage’s that has to change — and nobody is late: each had handed in in time')
check([S.mei, S.ali, S.siti].map(p => figures(r, p).slice(3)), [[1, 1, 1, 0], [1, 1, 1, 1], [1, 1, 1, 1]], '…approved at once: neither whoever stands between, nor whose approver said so, is asked')

// Sent back, then given to somebody else: he begins afresh, and she keeps having been asked.
const moved = await quick('Shelf cards', [['Design', S.mei, 2, [S.josiah]]])
await hand(moved, U.mei)
await say(moved, false)
await act(U.josiah, `SELECT public.mkt_stage_reassign($1, 0, $2, 'Mei is busy')`, [moved.id, S.ali], MANAGER)
r = await wide()
check([behind(r, moved), figures(r, S.mei).slice(3)], [[[S.mei, 'Design', 2, 0, 'passed']], [1, 2, 2, 0]], 'the day it leaves her hands: no stage of hers, no days; one more handed in in time, and one more that was not approved at once')
await hand(moved, U.ali)
await say(moved, true)
r = await wide()
check(behind(r, moved), [[S.ali, 'Design', 1, 0], [S.mei, 'Design', 2, 0, 'passed']], 'Ali handed in once and it was approved at once')
check([figures(r, S.ali).filter((_, i) => i !== 1), figures(r, S.mei).filter((_, i) => i !== 1)], [[4, 0, 2, 2, 2, 2], [2, 0, 1, 2, 2, 0]], '…its planned days are his')
// Replace Person passes it on as well; an approver replaced does not.
const swapped = await quick('Flyer', [['Design', S.mei, 1, [S.josiah]]])
await hand(swapped, U.mei)
await say(swapped, false)
await act(U.josiah, `SELECT public.mkt_replace_person($1, $2, ARRAY[$3], 'Left us')`, [S.mei, S.siti, `st:${swapped.id}:0:owner`], MANAGER)
await hand(swapped, U.siti)
await act(U.josiah, `SELECT public.mkt_replace_person($1, $2, ARRAY[$3], 'On leave')`, [S.josiah, S.ali, `st:${swapped.id}:0:appr`], MANAGER)
await say(swapped, false, U.ali)
await hand(swapped, U.siti)
await say(swapped, true, U.ali)
check(behind(await wide(), swapped), [[S.mei, 'Design', 2, 0, 'passed'], [S.siti, 'Design', 2, 0]], 'replaced: each is asked once, by whoever said it to them')
// Two have to say yes, one after the other: the second one's "change this" counts once, and so does the yes of both.
const [two, both] = [await quick('Two yeses', [['Design', S.siti, 1, [S.josiah, S.ali]]]), await quick('Two more', [['Design', S.siti, 1, [S.josiah, S.ali]]])]
await hand(two, U.siti)
await say(two, true)
await say(two, false, U.ali)
for (const t of [two, both]) { await hand(t, U.siti); await say(t, true); await say(t, true, U.ali) }
r = await wide()
check([behind(r, two), behind(r, both)], [[[S.siti, 'Design', 2, 0]], [[S.siti, 'Design', 1, 0]]], 'two approvals: sent back by the second, or approved by both at once')

// ── Passed on, by the functions that do it: the log keeps from whom and to whom, how it stood and when it was due ──
const lastOf = async (t, action) => (await own(`SELECT stage_idx AS idx, data FROM public.mkt_events WHERE project_id = $1 AND action = $2 ORDER BY id DESC LIMIT 1`, [t.id, action]))[0]
const dueOf = (t, idx = 0) => peek1(`SELECT due_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = $2`, [t.id, idx])
const pass = (t, to, idx = 0) => act(U.josiah, `SELECT public.mkt_stage_reassign($1, $2, $3, 'Mei is busy')`, [t.id, idx, to], MANAGER)
const move = async (t, day) => act(U.josiah, `SELECT public.mkt_stage_move($1, 0, $2::date, $3::date)`, [t.id, day, await dueOf(t)], MANAGER)
/** Whose, whether it was passed on by them, in time or not — null: not held against its day. */
const kept2 = (r, t) => r.done.filter(d => d.code === t.track).map(d => [d.who, d.passed === true, d.timed ? Number(d.over) === 0 : null]).sort((a, b) => a[0].localeCompare(b[0]) || Number(b[1]) - Number(a[1]))
const DESIGN = [['Design', S.mei, 2, [S.josiah]]]
const late2 = await quick('Posters', DESIGN)
await fortnight(late2)
check(jobOf(await wide(), late2.track).given, null, 'two weeks old: late, by her')
const wasDue = await dueOf(late2)
await pass(late2, S.ali)
check(await lastOf(late2, 'reassigned'), { idx: 0, data: { from: S.mei, to: S.ali, status: 'todo', due: wasDue } }, 'a stage passed on')
r = await wide()
check([kept2(r, late2), jobOf(r, late2.track).given, held(r, S.mei)[0] - figures(r, S.mei)[4]], [[[S.mei, true, false]], today, 1], 'late by her from that moment; late in his hands, and not by him')
await hand(late2, U.ali)
await say(late2, true)
check(kept2(await wide(), late2), [[S.mei, true, false], [S.ali, false, null]], '…nor when he has done it')
// A new day with it: the same whichever is pressed first.
for (const first of ['move', 'pass']) {
  const t = await quick(`New day, ${first} first`, DESIGN)
  await fortnight(t)
  const day = plus(today, 7)
  if (first === 'move') { await move(t, day); await pass(t, S.ali) } else { await pass(t, S.ali); await move(t, day) }
  await hand(t, U.ali)
  await say(t, true)
  check(kept2(await wide(), t), [[S.mei, true, false], [S.ali, false, true]], `a new day set with it, ${first} pressed first: she was late, he is on time`)
}
// Replace Person, and the Assignment Plan mid-way.
const swapped2 = await quick('Banners', DESIGN)
await fortnight(swapped2)
await act(U.josiah, `SELECT public.mkt_replace_person($1, $2, ARRAY[$3], 'Left us')`, [S.mei, S.siti, `st:${swapped2.id}:0:owner`], MANAGER)
r = await wide()
check([kept2(r, swapped2), jobOf(r, swapped2.track).given], [[[S.mei, true, false]], today], 'replaced: the same')
await asSystem()
await q(`INSERT INTO public.mkt_projects (id, track_id, subsidiary_id, kind, title, status) VALUES ($1, 'MKT-CAR-2612-900', $2, 'product', 'Posts', 'active')`, [id(801), CAR])
const deliv = { id: id(802), track: 'MKT-CAR-2612-900-D01' }
await q(`INSERT INTO public.mkt_projects (id, track_id, subsidiary_id, kind, title, status, parent_id, deliv) VALUES ($1, $2, $3, 'deliverable', 'Image post', 'planning', $4, '{"n":1,"of":1}')`, [deliv.id, deliv.track, CAR, id(801)])
await q(`INSERT INTO public.mkt_stages (project_id, idx, name) VALUES ($1, 0, 'Design'), ($1, 1, 'Caption')`, [deliv.id])
const plan = (a, b, x) => act(U.josiah, `SELECT public.mkt_deliverable_plan($1, $2::jsonb)`, [deliv.id, JSON.stringify({ ...x, stages: [a, b].map(owner => ({ owner, appr: [], sla: 1, split: false })) })], MANAGER)
await plan(S.mei, S.ali, { start: today })
await fortnight(deliv)
const plannedDue = await dueOf(deliv)
await plan(S.siti, S.ali, { reasons: { 0: 'Mei is away' } })
r = await wide()
check([await lastOf(deliv, 'reassigned'), kept2(r, deliv), jobOf(r, deliv.track).given], [{ idx: 0, data: { from: S.mei, to: S.siti, status: 'todo', due: plannedDue } }, [[S.mei, true, false]], today],
  'changed hands on its plan: the same, though nothing in its log says that it opened')
// A stage still to come gets new days from the plan: the log keeps the one it had, and the one it was given with.
const captionDue = await dueOf(deliv, 1)
await act(U.josiah, `SELECT public.mkt_stage_move($1, 1, $2::date, $3::date)`, [deliv.id, plus(today, 5), captionDue], MANAGER)
await plan(S.siti, S.mei, { reasons: { 1: 'Ali is away' } })
check([(await lastOf(deliv, 'reassigned')), await dueOf(deliv, 1)], [{ idx: 1, data: { from: S.ali, to: S.mei, status: 'planned', due: plus(today, 5), with: captionDue } }, captionDue], 'a plan that gives it another day')
// An approval, and a sub-task.
const yesTo = await quick('Labels', [['Design', S.mei, 2, [S.josiah]]])
await hand(yesTo, U.mei)
await fortnight(yesTo)
const sinceThen = jobOf(await wide(), yesTo.track).since
await act(U.josiah, `SELECT public.mkt_approver_reassign($1, 0, 0, $2, $3, 'On leave')`, [yesTo.id, S.josiah, S.siti], MANAGER)
r = await wide()
const { since, took: tookOver } = jobOf(r, yesTo.track)
check([(await lastOf(yesTo, 'replaced')).data, jobOf(r, yesTo.track).waits, since, Object.keys(tookOver), Date.parse(tookOver[S.siti]) - Date.parse(since) > 13 * 864e5],
  [{ role: 'appr', level: 1, swap: 'SIA → Siti', from: S.josiah, to: S.siti }, [S.siti], sinceThen, [S.siti], true], 'an approval passed on: sent two weeks ago, hers since now')
const parted = await quick('Boards', [['Design', S.mei, 2, [], {}]])
await asSystem()
await q(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [parted.id])
await act(U.mei, `SELECT public.mkt_stage_accept($1)`, [parted.id])
const cut = await act(U.mei, `SELECT public.mkt_subtask_add($1, 'Cut-outs', $2, $3::date)`, [parted.id, S.siti, today])
await fortnight(parted)
await own(`UPDATE public.mkt_subtasks SET created_at = created_at - interval '14 days', due_on = due_on - 14 WHERE id = $1`, [cut.subtask])
const before2 = jobOf(await wide(), cut.code)
await act(U.mei, `SELECT public.mkt_subtask_change($1, $2)`, [cut.subtask, S.ali])
const after2 = jobOf(await wide(), cut.code)
check([before2.given, after2.given, after2.who, Date.parse(after2.came) - Date.parse(before2.came) > 13 * 864e5], [null, today, S.ali, true], 'a sub-task passed on: new to him, and not late by him')
check((await lastOf(parted, 'subtask reassigned')).data, { subtask: cut.subtask, code: cut.code, title: 'Cut-outs', from: S.siti, to: S.ali, status: 'todo', due: plus(today, -14) }, '…from whom, to whom')
await act(U.mei, `SELECT public.mkt_subtask_change($1, $2)`, [cut.subtask, S.siti])
check([jobOf(await wide(), cut.code).who, jobOf(await wide(), cut.code).given], [S.siti, null], '…it was the wrong pick: back with whoever had it when its day passed, late by her as it was')
// The wrong person picked, and put right a minute later.
const wrong = await quick('Stickers', DESIGN)
await fortnight(wrong)
await pass(wrong, S.ali)
await pass(wrong, S.mei)
r = await wide()
check([kept2(r, wrong), jobOf(r, wrong.track).given, jobOf(r, wrong.track).who], [[], null, S.mei], 'a stage the same: hers and late, nothing finished')
await hand(wrong, U.mei)
await say(wrong, true)
r = await wide()
check([kept2(r, wrong), Number(r.done.find(d => d.code === wrong.track).over) > 7], [[[S.mei, false, false]], true], '…and once it is done one stage of hers, late by all those days')
// Two sub-tasks of one name on one stage: it is the one that was replaced that is new to somebody.
const covers = await quick('Covers', [['Design', S.mei, 2, [], {}]])
await asSystem()
await q(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [covers.id])
await act(U.mei, `SELECT public.mkt_stage_accept($1)`, [covers.id])
const cover = []
for (let i = 0; i < 3; i++) cover.push(await act(U.mei, `SELECT public.mkt_subtask_add($1, 'Cover', $2, $3::date)`, [covers.id, S.siti, today]))
await fortnight(covers)
await own(`UPDATE public.mkt_subtasks SET created_at = created_at - interval '14 days', due_on = due_on - 14 WHERE project_id = $1`, [covers.id])
const replace = (from, to, ...parts) => act(U.josiah, `SELECT public.mkt_replace_person($1, $2, $3, 'On leave')`, [from, to, parts.map(x => `sub:${x.subtask}`)], MANAGER)
await replace(S.siti, S.ali, cover[0])
r = await wide()
check(cover.map(x => [jobOf(r, x.code).who, jobOf(r, x.code).given]), [[S.ali, today], [S.siti, null], [S.siti, null]], 'three of one name, one of them replaced')
await replace(S.siti, S.ali, cover[1], cover[2])
r = await wide()
check(cover.map(x => [jobOf(r, x.code).who, jobOf(r, x.code).given]), Array(3).fill([S.ali, today]), '…and the other two at once')
await replace(S.ali, S.siti, cover[2])
r = await wide()
check(cover.map(x => [jobOf(r, x.code).who, jobOf(r, x.code).given]), [[S.ali, today], [S.ali, today], [S.siti, null]], '…one of them back with her')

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

// ── One month by hand. Now is Thursday 24 December 2026, 5:05 pm ────────────────────────────────────────────────────
await asSystem()
await q(`DELETE FROM public.mkt_events`)
await q(`DELETE FROM public.mkt_pet_log`)
await q(`DELETE FROM public.mkt_projects`)
const def = await one(`SELECT pg_get_functiondef('public.mkt_tracking(date,date,text,jsonb)'::regprocedure)`)
check(def.split('now()').length - 1, 2, 'it reads the clock in one place')
await db.exec(def.replaceAll('now()', `timestamptz '2026-12-24 17:05+08'`))
await db.exec(`ALTER TABLE public.mkt_stages DISABLE TRIGGER mkt_stages_engine_v2`)
let no = 0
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
  return { project, code }
}
const event = (project, idx, action, at, by = null, data = null) => own(`INSERT INTO public.mkt_events (project_id, at, actor_user, actor_name, action, stage_idx, data) VALUES ($1, $2, $3, 'X', $4, $5, $6::jsonb)`,
  [project, t(at), by, action, idx, data && JSON.stringify(data)])
const finished = (who, plan, due, done, x = {}) => task(x.made ?? '2026-12-01 09:00', [['Design', who, plan, due, { done, ...(x.ver ? { ver: x.ver, sent: x.sent ?? done, ok: [[S.josiah]], yes: S.josiah } : {}) }]], { status: 'done', ...x })

// Mei, 1 to 24 December: eighteen weekdays. The 11th is Selangor's holiday, she was on leave on the 10th and away the morning
// of the 9th: 18 - 1 - 1 - 0.5 = 15.5 working days.
await q(`INSERT INTO public.att_holidays (day, name, kind, states) VALUES ('2026-12-11', 'Sultan of Selangor''s birthday', 'chosen', 'Selangor'), ('2026-12-08', 'Penang''s', 'chosen', 'Penang'), ('2026-12-12', 'On a Saturday', 'chosen', 'All')`)
await q(`INSERT INTO public.att_holidays (day, name, kind, states, deleted_at) VALUES ('2026-12-15', 'Taken off', 'chosen', 'All', now())`)
const leave = (who, from, to, days, x = {}) => own(`INSERT INTO public.att_requests (ref, staff_id, kind, leave_code, date_from, date_to, days, reason, status) VALUES ($1, $2, $3, 'HL', $4, $5, $6, 'Operation at the hospital', $7)`,
  [`LV-${++no}`, who, x.kind ?? 'leave', from, to, days, x.status ?? 'approved'])
await leave(S.mei, '2026-12-10', '2026-12-10', 1)
await leave(S.mei, '2026-12-09', '2026-12-09', 0.5)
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
const MONTH = ['2026-12-01', '2026-12-24']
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
// Due on a holiday — the workflow's days do not look at them — it is due on the next day that is worked; and on a weekend.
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

// ── Passed on: late belongs to whoever had it when its day passed ───────────────────────────────────────────────────
// December: the 11th a holiday; the 12th and 13th, the 19th and 20th weekends. Mei is away the afternoon of the 9th and the 10th.
const HK = id(703)
await own(`INSERT INTO public.mkt_subsidiaries (id, code, name) VALUES ($1, 'HK', 'Houzs KL')`, [HK])
/** A stage's log: what happened to it, day by day. */
const lines = async (project, list, idx = 0) => { for (const [action, at, by = null, data = null] of list) await event(project, idx, action, at, by, data) }
/** Passed on as mkt_stage_reassign writes it; a day moved as mkt_stage_move does. */
const given = (at, from, to, due, status = 'accepted') => ['reassigned', at, U.josiah, { from, to, status, due }]
const moved2 = (at, due0, due, idx = 0) => ['moved', at, U.josiah, { stages: [{ idx, due0, due }] }]
/** A stage of two planned days that went from one to the other: who finished it, when it was due in the end, when it was done. */
const relay = async (who, due, done, list, x = {}) => {
  const t = await task('2026-12-01 09:00', [['Design', who, 2, due, { done, ...x }]], { status: 'done', sub: HK })
  await lines(t.project, [...list, ['completed', done, null]])
  return t
}
const turns = (r, t) => r.done.filter(d => d.code === t.code).map(d => [d.who, d.day.slice(8), Number(d.over), d.idle ? 'idle' : d.timed, ...(d.passed ? ['passed'] : [])])
const now = () => ask(...MONTH, { co: 'HK' })

// Due Tuesday the 15th with Kai; on Friday the 18th it went to Siti, who handed it in on the 21st: his 16th, 17th and 18th.
const old = await relay(S.siti, '2026-12-15', '2026-12-21', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15')])
r = await now()
check(turns(r, old), [[S.kai, '18', 3, true, 'passed'], [S.siti, '21', 0, false]], 'three days late, by whoever had it — she was given it late: neither on time nor late')
check([figures(r, S.kai), held(r, S.kai), figures(r, S.siti), held(r, S.siti)], [[0, 17, 0, 0, 0, 0, 0], [1, 0], [2, 17, 0, 1, 0, 0, 0], [0, 1]], '…her work all the same, its planned days hers; his is one stage held against its day, and not in time')
const cases = [
  ['a new day set with it is hers to keep, and late when she does not', '2026-12-22', '2026-12-23', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15'), moved2('2026-12-18 10:05', '2026-12-15', '2026-12-22')],
    [[S.kai, '18', 3, true, 'passed'], [S.siti, '23', 1, true]]],
  ['…set just before it was passed on, the same: it was moved for her', '2026-12-22', '2026-12-22', [moved2('2026-12-18 09:50', '2026-12-15', '2026-12-22'), given('2026-12-18 10:00', S.kai, S.siti, '2026-12-22')],
    [[S.kai, '18', 3, true, 'passed'], [S.siti, '22', 0, true]]],
  ['…moved twice that morning: the day it began with', '2026-12-22', '2026-12-22', [moved2('2026-12-18 09:00', '2026-12-15', '2026-12-21'), moved2('2026-12-18 09:50', '2026-12-21', '2026-12-22'), given('2026-12-18 10:00', S.kai, S.siti, '2026-12-22')],
    [[S.kai, '18', 3, true, 'passed'], [S.siti, '22', 0, true]]],
  ['…moved to that very day, and that was over as well: his, by a day', '2026-12-18', '2026-12-21', [moved2('2026-12-18 09:00', '2026-12-16', '2026-12-18'), given('2026-12-18 18:30', S.kai, S.siti, '2026-12-18')],
    [[S.kai, '18', 1, true, 'passed'], [S.siti, '21', 0, false]]],
  ['…moved before he had it, that same morning: his day is the new one', '2026-12-22', '2026-12-22', [given('2026-12-18 09:00', S.siti, S.josiah, '2026-12-18'), moved2('2026-12-18 09:05', '2026-12-18', '2026-12-22'), given('2026-12-18 14:00', S.josiah, S.kai, '2026-12-22'),
    given('2026-12-18 18:30', S.kai, S.siti, '2026-12-22')], [[S.siti, '22', 0, true]]],
  ['a day moved for him, the day before: he was not late', '2026-12-22', '2026-12-22', [moved2('2026-12-17 17:00', '2026-12-15', '2026-12-22'), given('2026-12-18 10:00', S.kai, S.siti, '2026-12-22')], [[S.siti, '22', 0, true]]],
  ['another stage’s day moved is no new day', '2026-12-15', '2026-12-21', [moved2('2026-12-18 09:50', '2026-12-10', '2026-12-22', 1), given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15')], [[S.kai, '18', 3, true, 'passed'], [S.siti, '21', 0, false]]],
  ['passed on in good time: he has nothing to answer for, it is hers', '2026-12-22', '2026-12-23', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-22')], [[S.siti, '23', 1, true]]],
  ['on the day itself: the day is hers', '2026-12-18', '2026-12-21', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-18')], [[S.siti, '21', 1, true]]],
  ['…but after six, when it is over: a day late by whoever had it until then', '2026-12-18', '2026-12-21', [given('2026-12-18 18:30', S.kai, S.siti, '2026-12-18')], [[S.kai, '18', 1, true, 'passed'], [S.siti, '21', 0, false]]],
  ['…two days over is two, whatever the hour', '2026-12-16', '2026-12-21', [given('2026-12-18 18:30', S.kai, S.siti, '2026-12-16')], [[S.kai, '18', 2, true, 'passed'], [S.siti, '21', 0, false]]],
  ['due on the holiday, it is over with that Monday: taken on Monday evening, late by him', '2026-12-11', '2026-12-15', [given('2026-12-14 18:30', S.kai, S.siti, '2026-12-11')], [[S.kai, '14', 1, true, 'passed'], [S.siti, '15', 0, false]]],
  ['…and that Monday morning, by nobody: the day is hers, and she is late', '2026-12-11', '2026-12-15', [given('2026-12-14 09:30', S.kai, S.siti, '2026-12-11')], [[S.siti, '15', 1, true]]],
  ['due on her leave and taken that evening: she was not there', '2026-12-10', '2026-12-14', [given('2026-12-10 18:30', S.mei, S.siti, '2026-12-10')], [[S.siti, '14', 0, false]]],
  ['through three hands: only the first let its day go by', '2026-12-15', '2026-12-22', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15'), given('2026-12-21 10:00', S.siti, S.josiah, '2026-12-15')],
    [[S.kai, '18', 3, true, 'passed'], [S.josiah, '22', 0, false]], S.josiah],
  // Come back to whoever had it when its day passed, with that same day: one turn of theirs.
  ['the wrong pick, put right a minute later: late by all of its days, once', '2026-12-15', '2026-12-22', [given('2026-12-16 09:00', S.kai, S.siti, '2026-12-15'), given('2026-12-16 09:01', S.siti, S.kai, '2026-12-15', 'todo')], [[S.kai, '22', 5, true]], S.kai],
  ['…that very evening, after six', '2026-12-16', '2026-12-21', [given('2026-12-16 18:30', S.kai, S.siti, '2026-12-16'), given('2026-12-16 18:31', S.siti, S.kai, '2026-12-16', 'todo')], [[S.kai, '21', 3, true]], S.kai],
  ['…or days later', '2026-12-15', '2026-12-22', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15'), given('2026-12-21 10:00', S.siti, S.kai, '2026-12-15')], [[S.kai, '22', 5, true]], S.kai],
  ['…twice', '2026-12-15', '2026-12-22', [given('2026-12-16 09:00', S.kai, S.siti, '2026-12-15'), given('2026-12-16 09:01', S.siti, S.kai, '2026-12-15', 'todo'), given('2026-12-17 09:00', S.kai, S.josiah, '2026-12-15'),
    given('2026-12-17 09:01', S.josiah, S.kai, '2026-12-15', 'todo')], [[S.kai, '22', 5, true]], S.kai],
  ['…and passed on again: late on the day it left for good', '2026-12-15', '2026-12-22', [given('2026-12-16 09:00', S.kai, S.siti, '2026-12-15'), given('2026-12-16 09:01', S.siti, S.kai, '2026-12-15', 'todo'), given('2026-12-18 10:00', S.kai, S.josiah, '2026-12-15', 'todo')],
    [[S.kai, '18', 3, true, 'passed'], [S.josiah, '22', 0, false]], S.josiah],
  ['…moved once it was back: by its new day, as if it had never left', '2026-12-22', '2026-12-22', [given('2026-12-16 09:00', S.kai, S.siti, '2026-12-15'), given('2026-12-16 09:01', S.siti, S.kai, '2026-12-15', 'todo'), moved2('2026-12-16 09:30', '2026-12-15', '2026-12-22')],
    [[S.kai, '22', 0, true]], S.kai],
  ['back with a new day set meanwhile: that is a new one', '2026-12-21', '2026-12-22', [given('2026-12-16 09:00', S.kai, S.siti, '2026-12-15'), moved2('2026-12-17 09:00', '2026-12-15', '2026-12-21'), given('2026-12-18 10:00', S.siti, S.kai, '2026-12-21')],
    [[S.kai, '16', 1, true, 'passed'], [S.kai, '22', 1, true]], S.kai],
  ['its day passed while somebody else had it: late by them, not by whoever had it before and has it again', '2026-12-16', '2026-12-21', [given('2026-12-15 10:00', S.kai, S.siti, '2026-12-16'), given('2026-12-17 10:00', S.siti, S.kai, '2026-12-16')],
    [[S.siti, '17', 1, true, 'passed'], [S.kai, '21', 0, false]], S.kai],
  ['…nor once it has been elsewhere again', '2026-12-16', '2026-12-22', [given('2026-12-15 10:00', S.kai, S.siti, '2026-12-16'), given('2026-12-17 10:00', S.siti, S.kai, '2026-12-16'), given('2026-12-18 10:00', S.kai, S.josiah, '2026-12-16'), given('2026-12-18 10:01', S.josiah, S.kai, '2026-12-16')],
    [[S.siti, '17', 1, true, 'passed'], [S.kai, '22', 0, false]], S.kai],
  ['…the second a new day of her own', '2026-12-21', '2026-12-23', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15'), moved2('2026-12-18 10:05', '2026-12-15', '2026-12-21'), given('2026-12-23 10:00', S.siti, S.josiah, '2026-12-21')],
    [[S.kai, '18', 3, true, 'passed'], [S.josiah, '23', 0, false], [S.siti, '23', 2, true, 'passed']], S.josiah],
  ['due on a Friday, passed on that Saturday: not handed in by its day, a day over', '2026-12-18', '2026-12-21', [given('2026-12-19 11:00', S.kai, S.siti, '2026-12-18')], [[S.kai, '19', 1, true, 'passed'], [S.siti, '21', 0, false]]],
  ['the day after was her leave: the same', '2026-12-09', '2026-12-14', [given('2026-12-10 09:00', S.mei, S.siti, '2026-12-09')], [[S.mei, '10', 1, true, 'passed'], [S.siti, '14', 0, false]]],
  ['due on her leave, passed on the day she is back: not late — nor whoever has it now, for the office worked that day', '2026-12-10', '2026-12-14', [given('2026-12-14 10:00', S.mei, S.siti, '2026-12-10')], [[S.siti, '14', 0, false]]],
  ['due on the holiday, passed on over the weekend: it is due on Monday, and that day is hers', '2026-12-11', '2026-12-14', [given('2026-12-13 12:00', S.kai, S.siti, '2026-12-11')], [[S.siti, '14', 0, true]]],
  ['not accepted by the one before either: it was in his hands', '2026-12-15', '2026-12-21', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15', 'todo')], [[S.kai, '18', 3, true, 'passed'], [S.siti, '21', 0, false]]],
  ['on the plan still, in nobody’s hands', '2026-12-15', '2026-12-21', [given('2026-12-18 10:00', S.kai, S.siti, '2026-12-15', 'planned')], [[S.siti, '21', 0, false]]],
]
for (const [what, due, done, list, want, who = S.siti] of cases) {
  const t = await relay(who, due, done, list)
  check(turns(await now(), t), want, what)
}
// Handed in before it was passed on: that is held against its day, and it is whose who handed it in.
const sent = (at, by) => ['submitted', at, by]
const back = (at, data = null) => ['changes', at, U.josiah, data]
for (const [what, due, done, list, want] of [
  ['handed in in time, sent back, passed on after its day: in time for her, neither for him', '2026-12-16', '2026-12-21', [sent('2026-12-16', U.mei), back('2026-12-17'), given('2026-12-18 10:00', S.mei, S.siti, '2026-12-16', 'changes')],
    [[S.mei, '18', 0, true, 'passed'], [S.siti, '21', 0, false]]],
  ['given to somebody that evening after six, who was asked to change it and passed it on: asked, and not late', '2026-12-16', '2026-12-21', [given('2026-12-16 18:30', S.kai, S.mei, '2026-12-16'), sent('2026-12-17', U.mei), back('2026-12-18 09:00'),
    given('2026-12-18 10:00', S.mei, S.siti, '2026-12-16', 'changes')], [[S.kai, '16', 1, true, 'passed'], [S.mei, '18', 0, false, 'passed'], [S.siti, '21', 0, false]]],
  ['a day late when she handed it in: a day, not three', '2026-12-16', '2026-12-22', [sent('2026-12-17', U.mei), back('2026-12-18'), given('2026-12-21 10:00', S.mei, S.siti, '2026-12-16', 'changes')],
    [[S.mei, '21', 1, true, 'passed'], [S.siti, '22', 0, false]]],
  ['given to her in good time and handed in by its day; sent back after it: in time', '2026-12-16', '2026-12-21', [given('2026-12-14 10:00', S.mei, S.siti, '2026-12-16'), sent('2026-12-16', U.siti), back('2026-12-18')], [[S.siti, '21', 0, true]]],
  ['back on the plan, and the plan gives it to somebody else with an earlier day: hers is the one she had', '2026-12-14', '2026-12-21',
    [sent('2026-12-16', U.mei), ['reassigned', '2026-12-17 10:00', U.josiah, { from: S.mei, to: S.siti, status: 'planned', due: '2026-12-16', with: '2026-12-14' }]], [[S.mei, '17', 0, true, 'passed'], [S.siti, '21', 0, false]]],
  ['passed on while it waited, its day still to come: nor is he in time', '2026-12-18', '2026-12-18', [sent('2026-12-16', U.mei), given('2026-12-17 10:00', S.mei, S.siti, '2026-12-18', 'review')], [[S.mei, '17', 0, true, 'passed'], [S.siti, '18', 0, 'idle']]],
  ['passed on while it waited for a yes: whoever has it now had nothing to hand in', '2026-12-16', '2026-12-18', [sent('2026-12-16', U.mei), given('2026-12-17 10:00', S.mei, S.siti, '2026-12-16', 'review')], [[S.mei, '17', 0, true, 'passed'], [S.siti, '18', 0, 'idle']]],
  ['passed on while it waited, the wrong pick: hers, and in time, as she handed it in', '2026-12-16', '2026-12-18', [sent('2026-12-16', U.siti), given('2026-12-17 10:00', S.siti, S.mei, '2026-12-16', 'review'), given('2026-12-17 10:01', S.mei, S.siti, '2026-12-16', 'review')], [[S.siti, '18', 0, true]]],
  ['passed on while it waited, back once somebody else had handed it in: late until it left her hands, and nothing of hers to hand in since', '2026-12-15', '2026-12-18',
    [given('2026-12-16 09:00', S.siti, S.mei, '2026-12-15'), sent('2026-12-17', U.mei), given('2026-12-18 09:00', S.mei, S.siti, '2026-12-15', 'review')], [[S.siti, '16', 1, true, 'passed'], [S.siti, '18', 0, 'idle']]],
  ['back, sent back to be changed: from its day until she handed it in', '2026-12-15', '2026-12-22', [given('2026-12-16 09:00', S.siti, S.mei, '2026-12-15'), sent('2026-12-17', U.mei), back('2026-12-18'), given('2026-12-21 10:00', S.mei, S.siti, '2026-12-15', 'changes')],
    [[S.mei, '21', 0, false, 'passed'], [S.siti, '22', 5, true]]],
]) {
  const t = await task('2026-12-01 09:00', [['Design', S.siti, 2, due, { done, sent: done, ver: 1, ok: [[S.josiah]], yes: S.josiah }]], { status: 'done', sub: HK })
  await own(`DELETE FROM public.mkt_events WHERE project_id = $1`, [t.project])
  await lines(t.project, what.startsWith('passed on while') ? list : [...list, sent(done, U.siti)])
  check(turns(await now(), t), want, what)
}
// What somebody else had handed in came neither in time nor too late: her figures count it as finished, and in neither.
r = await now()
const hers = r.done.filter(d => d.who === S.siti && !d.passed)
check([figures(r, S.siti)[3], held(r, S.siti)[1], hers.filter(d => d.idle).length], [hers.length, hers.filter(d => !d.timed && !d.idle).length, 3], 'handed in before it was hers: finished, and not among what came too late')
// …asked for changes after its day, by then somebody else's: that day was over before it was hers to do.
const asked = await task('2026-12-01 09:00', [['Design', S.siti, 2, '2026-12-17', { done: '2026-12-21', sent: '2026-12-21', ver: 2, ok: [[S.josiah]], yes: S.josiah }]], { status: 'done', sub: HK })
await own(`DELETE FROM public.mkt_events WHERE project_id = $1`, [asked.project])
await lines(asked.project, [sent('2026-12-16', U.mei), given('2026-12-16 17:00', S.mei, S.siti, '2026-12-17', 'review'), back('2026-12-18'), sent('2026-12-21', U.siti)])
check([turns(await now(), asked), (await now()).done.filter(d => d.code === asked.code).map(d => d.ver)], [[[S.mei, '16', 0, true, 'passed'], [S.siti, '21', 0, false]], [0, 2]], 'given while it waited, sent back after its day: she had it from then — and is the one who was asked')
// Asked twice, with the wrong pick between: twice, of one stage; and it is the first hand-in that counts.
const twice = await task('2026-12-01 09:00', [['Design', S.siti, 2, '2026-12-16', { done: '2026-12-22', sent: '2026-12-22', ver: 3, ok: [[S.josiah]], yes: S.josiah }]], { status: 'done', sub: HK })
await own(`DELETE FROM public.mkt_events WHERE project_id = $1`, [twice.project])
await lines(twice.project, [sent('2026-12-17', U.siti), back('2026-12-18 09:00'), given('2026-12-18 10:00', S.siti, S.mei, '2026-12-16', 'changes'), given('2026-12-18 10:01', S.mei, S.siti, '2026-12-16', 'changes'), sent('2026-12-21', U.siti), back('2026-12-21 16:00'), sent('2026-12-22', U.siti)])
check([turns(await now(), twice), (await now()).done.filter(d => d.code === twice.code).map(d => d.ver)], [[[S.siti, '22', 1, true]], [3]], 'the wrong pick between two requests: one stage, a day late, asked twice')
// Replace Person keeps in its record what the log does not say.
const gone2 = await relay(S.siti, '2026-12-15', '2026-12-21', [])
await own(`DELETE FROM public.mkt_events WHERE project_id = $1`, [gone2.project])
const [{ id: rec }] = await own(`INSERT INTO public.mkt_replacements (from_staff, to_staff, reason, by_name, done) VALUES ($1, $2, 'Left us', 'SIA', $3::jsonb) RETURNING id`,
  [S.kai, S.siti, JSON.stringify([{ key: `st:${id(990)}:0:owner`, status: 'todo', due: '2026-12-18' }, { key: `st:${gone2.project}:0:owner`, status: 'accepted', due: '2026-12-15' }])])
await lines(gone2.project, [['replaced', '2026-12-18 10:00', U.josiah, { role: 'owner', rec: Number(rec), dupe: false }], ['completed', '2026-12-21', U.siti]])
check(turns(await now(), gone2), [[S.kai, '18', 3, true, 'passed'], [S.siti, '21', 0, false]], 'replaced: the same')
// Passed on before the log kept from whom: whoever had handed it in, and when nobody had, nobody.
const [known, unknown] = [await relay(S.siti, '2026-12-15', '2026-12-21', [sent('2026-12-17', U.mei), back('2026-12-17 16:00'), ['reassigned', '2026-12-18 10:00', U.josiah]]),
  await relay(S.siti, '2026-12-15', '2026-12-21', [['reassigned', '2026-12-18 10:00', U.josiah]])]
r = await now()
check([turns(r, known), turns(r, unknown)], [[[S.mei, '18', 2, true, 'passed'], [S.siti, '21', 0, false]], [[S.siti, '21', 0, false]]], 'from before 27 Dec: by who had handed it in; when nobody had, nobody is charged')

// Its day over before it opened, for the stage before it was late: the day counts for whoever has it all the same, as before.
const chain = await task('2026-12-01 09:00', [['Design', S.kai, 2, '2026-12-14', { done: '2026-12-17' }], ['Print', S.siti, 1, '2026-12-15', { done: '2026-12-18' }], ['Post', S.josiah, 1, '2026-12-18', { done: '2026-12-21' }]], { status: 'done', sub: HK })
for (const [idx, at] of [[0, '2026-12-17'], [1, '2026-12-18'], [2, '2026-12-21']]) await lines(chain.project, [...(idx ? [['opened', [, '2026-12-17', '2026-12-18'][idx]]] : []), ['completed', at]], idx)
check((await now()).done.filter(d => d.code === chain.code).map(d => [d.stage, Number(d.over), d.timed]), [['Design', 3, true], ['Print', 3, true], ['Post', 1, true]], 'one that opened after its day, late by all its days; the next one opened on its day, and was a day late')
// Passed on before it opened: in good time, its day is hers as it was his; after its day it is not. The wrong pick changes nothing there either.
const ahead = async list => {
  const t = await task('2026-12-01 09:00', [['Design', S.kai, 2, '2026-12-14', { done: '2026-12-17' }], ['Print', S.siti, 1, '2026-12-15', { done: '2026-12-18' }]], { status: 'done', sub: HK })
  await lines(t.project, [['completed', '2026-12-17']])
  await lines(t.project, [...list, ['opened', '2026-12-17'], ['completed', '2026-12-18']], 1)
  return (await now()).done.filter(d => d.code === t.code && d.stage === 'Print').map(d => [d.who, Number(d.over), d.timed])
}
check([await ahead([given('2026-12-10 10:00', S.kai, S.siti, '2026-12-15', 'planned')]), await ahead([given('2026-12-16 10:00', S.kai, S.siti, '2026-12-15', 'planned')]),
  await ahead([given('2026-12-16 10:00', S.siti, S.kai, '2026-12-15', 'planned'), given('2026-12-16 10:01', S.kai, S.siti, '2026-12-15', 'planned')]),
  await ahead([given('2026-12-16 10:00', S.siti, S.kai, '2026-12-15', 'planned'), moved2('2026-12-16 11:00', '2026-12-15', '2026-12-21', 1),
    ['reassigned', '2026-12-17 09:00', U.josiah, { from: S.kai, to: S.siti, status: 'planned', due: '2026-12-21', with: '2026-12-15' }]])], [[[S.siti, 3, true]], [[S.siti, 0, false]], [[S.siti, 3, true]], [[S.siti, 3, true]]],
  'given on the plan in good time, and it opened late; given on the plan after its day; the wrong pick on the plan; back with her by a plan that gives it its old day again')
// Due so soon that its first stage's day was past when the task was made: late from the start, as before. A run passed on before its day is hers from its day.
const soon = await task('2026-12-17 09:00', [['Design', S.siti, 2, '2026-12-16', { done: '2026-12-18' }]], { status: 'done', sub: HK })
const pattern = await task('2026-12-01 09:00', [['Post', S.siti, 1, null, { status: 'planned' }]], { kind: 'recurring', sub: HK })
const early = await task('2026-12-01 09:00', [['Post', S.siti, 1, '2026-12-17', { done: '2026-12-18' }]], { status: 'done', sub: HK, kind: 'recurring', series: pattern.project, starts: '2026-12-17' })
await lines(early.project, [given('2026-12-10 10:00', S.kai, S.siti, '2026-12-17', 'todo'), ['completed', '2026-12-18', U.siti]])
r = await now()
check([soon, early].map(t => turns(r, t)), [[[S.siti, '18', 2, true]], [[S.siti, '18', 1, true]]], 'due before it was made; a run given to her a week before it began')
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
const job = x => r.jobs.find(j => j.code === x.code)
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
// Late, and the days of the stages after it are gone: they have their planned days all the same, one after the other. Siti's
// day is the 28th. Mei's three begin on the 29th, her leave; half the 30th, the 31st, the 4th and the 5th are hers. Ali has two after that.
const behindLate = await task('2026-12-07 09:00', [['Script', S.siti, 2, '2026-12-09', { came: '2026-12-07 09:00', begun: '2026-12-07 10:00' }], ['Shoot', S.mei, 3, '2026-12-14', { starts: '2026-12-10' }], ['Cut', S.ali, 2, '2026-12-16', { starts: '2026-12-15' }]])
// Behind it one whose own day is still to come: what is left of its days, after the one before it.
const stillAhead = await task('2026-12-07 09:00', [['Script', S.siti, 2, '2026-12-09', { came: '2026-12-07 09:00', begun: '2026-12-07 10:00' }], ['Shoot', S.josiah, 3, '2026-12-14', { starts: '2026-12-10' }], ['Cut', S.kai, 2, '2027-01-04', { starts: '2026-12-29' }]])
r = await ask(...MONTH)
check([load(S.siti, behindLate.code), load(S.mei, behindLate.code), load(S.ali, behindLate.code)],
  [{ '2026-12-28': 1 }, { '2026-12-30': 0.429, '2026-12-31': 0.857, '2027-01-04': 0.857, '2027-01-05': 0.857 }, { '2027-01-06': 1, '2027-01-07': 1 }], 'nobody’s whole stage stands on tomorrow because the one before it is late')
check([load(S.josiah, stillAhead.code), load(S.kai, stillAhead.code)], [{ '2026-12-29': 1, '2026-12-30': 1, '2026-12-31': 1 }, { '2027-01-04': 2 }], '…and one with a day left has that day')
await own(`DELETE FROM public.mkt_projects WHERE id = ANY ($1)`, [[behindLate.project, stillAhead.project]])
await leave(S.ali, '2026-12-28', '2026-12-28', 1)
r = await ask(...MONTH)
check(load(S.ali, evening.code), { '2026-12-28': 1 }, 'none of its days his to work: all of it stands on its last one')

// ── In hand past its day: late by whoever has it — or not ───────────────────────────────────────────────────────────
const inHand = async (stages, list = [], { idx = 0, cur = 0 } = {}) => {
  const t = await task('2026-12-07 09:00', stages, { sub: HK, cur })
  await lines(t.project, list, idx)
  return t
}
await own(`INSERT INTO public.mkt_subsidiaries (id, code, name) VALUES ($1, 'HK', 'Houzs KL') ON CONFLICT DO NOTHING`, [HK])
const at7 = '2026-12-07 09:00'
const waits = { came: at7, status: 'review', ver: 1, ok: [[S.josiah]] }
const [kept, onDay, fresh, inTime, redo, wrong2, next2, whole2, half, early2] = [
  await inHand([['Edit', S.siti, 2, '2026-12-22', { came: at7 }]]),
  await inHand([['Edit', S.siti, 2, '2026-12-23', { came: '2026-12-23 10:00' }]], [given('2026-12-23 10:00', S.kai, S.siti, '2026-12-23')]),
  await inHand([['Edit', S.siti, 2, '2026-12-23', { came: '2026-12-22 10:00' }]], [given('2026-12-22 10:00', S.kai, S.siti, '2026-12-21'), moved2('2026-12-22 10:05', '2026-12-21', '2026-12-23')]),
  await inHand([['Edit', S.siti, 2, '2026-12-22', { ...waits, sent: '2026-12-22' }]], [sent('2026-12-22', U.siti)]),
  await inHand([['Edit', S.siti, 2, '2026-12-22', { came: '2026-12-23 11:00', status: 'changes', sent: '2026-12-22', ver: 1 }]], [sent('2026-12-22', U.siti), back('2026-12-23 11:00')]),
  await inHand([['Edit', S.siti, 2, '2026-12-22', { came: '2026-12-23 10:01', status: 'todo' }]], [given('2026-12-23 10:00', S.siti, S.kai, '2026-12-22'), given('2026-12-23 10:01', S.kai, S.siti, '2026-12-22', 'todo')]),
  await inHand([['Shoot', S.kai, 2, '2026-12-21', { done: '2026-12-23' }], ['Edit', S.siti, 1, '2026-12-22', { came: '2026-12-23 15:00', status: 'todo' }]], [['opened', '2026-12-23 15:00']], { idx: 1, cur: 1 }),
  await inHand([['Edit', S.siti, 2, '2026-12-22', { came: '2026-12-23 10:00', status: 'todo' }]], [given('2026-12-23 10:00', S.kai, S.siti, '2026-12-22')]),
  await inHand([['Edit', S.siti, 2, '2026-12-22', { ...waits, sent: '2026-12-21' }]], [sent('2026-12-21', U.mei), given('2026-12-23 10:00', S.mei, S.siti, '2026-12-22', 'review')]),
  await inHand([['Edit', S.siti, 2, '2026-12-22', { ...waits, sent: '2026-12-21' }]], [sent('2026-12-21', U.mei), given('2026-12-22 10:00', S.mei, S.siti, '2026-12-22', 'review')]),
]
r = await now()
const came2 = l => l.map(t => job(t).given)
check([came2([kept, onDay, fresh, inTime, redo, wrong2, next2]), r.jobs.some(j => [kept, onDay, fresh, inTime, redo, wrong2, next2].some(t => t.code === j.code) && j.idle)], [Array(7).fill(null), false],
  'hers all along; passed on on its day; with a new day, which went by as well; handed in by her, whether it waits for a yes or came back; back with her after a minute; opened after its day, for the one before it was late')
check([whole2, half, early2].map(t => [job(t).given, job(t).idle === true]), [['2026-12-23', false], ['2026-12-23', true], [null, true]],
  'given to her after its day, and when; handed in before it was hers: after its day, or before it')
const night = await inHand([['Edit', S.siti, 2, '2026-12-22', { came: '2026-12-22 18:30', status: 'todo' }]], [given('2026-12-22 18:30', S.kai, S.siti, '2026-12-22')])
r = await now()
check(came2([night]), ['2026-12-22'], '…on its own day, after six')
check([whole2, half].map(t => new Date(job(t).came).toISOString()), Array(2).fill('2026-12-23T02:00:00.000Z'), 'hers since it was passed on, while it waited for a yes too')
// A run passed on before its day has been hers since its day, not since that afternoon the week before.
const run2 = await task('2026-12-15 09:00', [['Post', S.siti, 1, '2026-12-28', { came: '2026-12-17 15:00', status: 'todo' }]], { sub: HK, starts: '2026-12-24' })
await lines(run2.project, [given('2026-12-17 15:00', S.kai, S.siti, '2026-12-28', 'todo')])
r = await now()
check(new Date(job(run2).came).toISOString(), '2026-12-23T16:00:00.000Z', 'a run: hers since the 24th')
// A bell rung before it was passed on was somebody else's — Replace Person leaves one sent back as it stood.
const rung = await inHand([['Edit', S.siti, 2, '2026-12-28', { came: '2026-12-22 09:00', status: 'changes' }]],
  [sent('2026-12-21', U.mei), back('2026-12-22 09:00'), ['nudged', '2026-12-23 09:00', U.josiah], given('2026-12-23 10:00', S.mei, S.siti, '2026-12-28', 'changes')])
const bellOf = async () => job.call(null, rung, r = await now()).nudged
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
  const t = await inHand([['Copy', S.siti, 2, '2026-12-28', { ...from21, ok }], ['Print', S.josiah, 1, '2026-12-29']], [sent('2026-12-21 10:00', U.siti)])
  await own(`UPDATE public.mkt_stages SET appr = public.mkt_levels_next(appr, $2) WHERE project_id = $1 AND idx = 0`, [t.project, S.josiah])
  await lines(t.project, [given('2026-12-24 10:00', S.kai, S.josiah, '2026-12-29', 'planned')], 1)
  named.push(t)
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

// A sub-task the same: its person's lateness, and the yes of whoever has its stage.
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
check(parts.map((_, i) => partOf(i).given), [null, '2026-12-23', '2026-12-23', null, null], 'late by her; passed on after its day, by a manager or by Replace Person; sent by her, whether it waits or came back')
check([1, 2, 4].map(i => new Date(partOf(i).came).toISOString().slice(5, 16)), ['12-23T02:00', '12-23T02:00', '12-14T01:00'], 'new to her since it was passed on — which one, Replace Person’s record says —; one that came back to be changed is not')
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

m.done('marketing tracking')
