// Local PostgreSQL regression for 20261227080000 (2026-12-27 — Marketing View v2, the Tracking Dashboard): mkt_tracking() reads
// what the stage machine writes; one person's month, counted by hand, is the figure it gives; two weeks of leave change
// nobody's; HR's days come without their kind or reason, to nobody's session; and it is the managers' alone.
// Marketing's migrations run in production's order (marketing-db.mjs). No live I/O.
import { id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb()
const { db, q, one, peek1, as, asSystem, check, refuses } = m
/** Written by the database's owner, whoever is signed in. */
const own = m.peek

// HR's side of it, as 20261015030100_attendance.sql makes it (the columns this reads).
await db.exec(`
  ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS hire_date date;
  CREATE TABLE IF NOT EXISTS public.att_day_marks (staff_id uuid NOT NULL REFERENCES public.hr_staff_costs(id), day date NOT NULL,
    code text NOT NULL CHECK (code ~ '^[A-Z]{1,2}$'), note text NOT NULL, by_name text NOT NULL DEFAULT 'HR', PRIMARY KEY (staff_id, day));
  CREATE TABLE IF NOT EXISTS public.att_day_overrides (day date PRIMARY KEY, code text NOT NULL CHECK (code IN ('H', 'CH', 'SO', 'WD')),
    name text NOT NULL DEFAULT '', by_name text NOT NULL DEFAULT 'HR');
  CREATE TABLE IF NOT EXISTS public.att_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ref text NOT NULL UNIQUE, staff_id uuid NOT NULL REFERENCES public.hr_staff_costs(id),
    kind text NOT NULL, leave_code text, date_from date, date_to date, days numeric(6,2), reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending');`)

const ask = async (from, to, { co = null, spans = [], who = U.josiah } = {}) => {
  await as(who, MANAGER)
  return one(`SELECT public.mkt_tracking($1, $2, $3, $4::jsonb)`, [from, to, co, JSON.stringify(spans.map(([f, t]) => ({ from: f, to: t })))])
}
/** Somebody's figures: planned days finished, working days, days away, stages finished, on time, that needed a yes, approved at once. */
const figures = (r, who, i = 0) => r.spans[i][who].map(Number)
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
  }
  return { project, code }
}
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
check(r.answers.map(a => [a.name, a.n, Number(a.hours)]), [['SIA', 1, 9.5]], 'an answer took the office’s hours: from 10 on Tuesday to 11:30 on Wednesday, 7 and 2.5')
const load = (who, code) => Object.fromEntries(r.load.filter(l => l.who === who && l.code === code).flatMap(l => l.days.map(([d, n]) => [d, Number(n)])))
check(load(S.mei, open.code), { '2026-12-24': 0.889, '2026-12-28': 0.889, '2026-12-30': 0.444, '2026-12-31': 0.889, '2027-01-04': 0.889 }, 'spread over the days that are hers, half a day half')
check([load(S.kai, open.code), load(S.kai, late.code)], [{ '2027-01-05': 1.5, '2027-01-06': 1.5 }, { '2026-12-28': 1 }], 'the stage after it on its own days; a late one is a day’s work, from the next working day')
check([load(S.siti, level2.code), load(S.ali, evening.code), load(S.ali, later.code)], [{}, { '2026-12-28': 1 }, { '2027-01-07': 1, '2027-01-08': 1 }],
  'what waits for a yes takes nobody’s time; given in the afternoon, it begins the next day; work to come is on its days')
check(r.away, [[S.mei, '2026-12-29', 1], [S.mei, '2026-12-30', 0.5]], 'who is away, and how much of the day')
await leave(S.ali, '2026-12-28', '2026-12-28', 1)
r = await ask(...MONTH)
check(load(S.ali, evening.code), { '2026-12-28': 1 }, 'none of its days his to work: all of it stands on its last one')

// The PIC's answers count under their name, and only in those days; one of a pair's first yes ends nobody's wait.
await own(`INSERT INTO public.mkt_events (project_id, at, actor_name, action, stage_idx, version, data) VALUES
  ($1, '2026-12-23 15:30+08', 'Kelvin Tan (PIC)', 'pic approved', 0, 'v1', '{"waiting":"Hana"}'), ($1, '2026-12-24 11:30+08', 'Hana (PIC)', 'pic changes', 0, 'v1', NULL)`, [level2.project])
r = await ask(...MONTH)
check(r.answers.map(a => [a.who, a.name, a.n, Number(a.hours)]), [[null, 'Hana (PIC)', 1, 8], [null, 'Kelvin Tan (PIC)', 1, 3], [S.josiah, 'SIA', 1, 9.5]], 'each since the approval before theirs')
check((await ask('2026-12-24', '2026-12-24')).answers.map(a => a.name), ['Hana (PIC)'], 'one day’s answers')
check((await ask(...MONTH, { co: 'OHN' })).answers, [], 'one company’s')

// Somebody who left Marketing: out of everybody's figures, their name still on the job they hold.
await own(`UPDATE public.hr_staff_costs SET status = 'inactive' WHERE id = $1`, [S.kai])
r = await ask(...MONTH)
check([r.people.map(p => p.first), Object.keys(r.spans[0]).length, r.others, job(late).who], [['Ali', 'Mei', 'SIA', 'Siti'], 4, { [S.kai]: 'Kai' }, S.kai], 'left: no figure, no days, a name')

m.done('marketing tracking')
