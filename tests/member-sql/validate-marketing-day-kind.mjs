// Local PostgreSQL regression for 20261231040000 (2026-12-31 — the user, of New Task: "在 due 那边加多一个 toggle，写 working day 跟 normal day … 如果选择 normal day，就是正常的 day"): what the days of a task's
// stages are — Monday to Friday, or every day there is. How they are dated on and back, a recurring task's runs, a stage moved, one that comes late, a task that waited for its PIC; and that a task
// of working days is what it was, day for day. Whose day it is, step by step: own-days.json (validate-marketing-late.mjs). Who is in charge: validate-marketing-in-charge.mjs. No live I/O.
import { clockOf, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb()
const { one, peek, peek1, as, asSystem, check, refuses } = m
const js = v => JSON.stringify(v)
const at = await clockOf(m)
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
const isWork = day => new Date(`${day}T00:00:00Z`).getUTCDay() % 6 !== 0
const work = (day, n) => { let d = day; for (let left = Math.abs(n); left;) { d = plus(d, Math.sign(n)); if (isWork(d)) left-- } return d }

// ── So many days on, of either kind ─────────────────────────────────────────────────────────────────────────────────
const shift = (day, n, every) => peek1('SELECT public.mkt_shift_days($1::date, $2, $3)::text', [day, n, every])
check([await shift('2026-12-31', 5, false), await shift('2026-12-31', 5, true)], ['2027-01-07', '2027-01-05'], 'five days from Thursday 31 December: Thursday 7 January, or Tuesday 5')
check([await shift('2027-01-04', -1, false), await shift('2027-01-04', -1, true), await shift('2027-01-04', 0, true)], ['2027-01-01', '2027-01-03', '2027-01-04'], 'back over a weekend')
const dated = (base, slas, every) => peek('SELECT starts_on::text AS s, due_on::text AS d FROM public.mkt_stage_dates($1::date, $2::integer[], $3)', [base, slas, every]).then(r => r.map(x => [x.s, x.d]))
check(await dated('2026-12-31', [2, 1, 1, 1], true), [['2026-12-31', '2027-01-02'], ['2027-01-03', '2027-01-03'], ['2027-01-04', '2027-01-04'], ['2027-01-05', '2027-01-05']], 'the user’s own: two days, one, one, one — every day')
check(await dated('2026-12-31', [2, 1, 1, 1], false), await peek('SELECT starts_on::text AS s, due_on::text AS d FROM public.mkt_stage_dates($1::date, $2::integer[])', ['2026-12-31', [2, 1, 1, 1]]).then(r => r.map(x => [x.s, x.d])), 'working days: as they always were')
check((await dated('2026-12-31', [2, 1, 1, 1], false)).at(-1), ['2027-01-07', '2027-01-07'], '…due on Thursday 7 January')
check(await dated('2026-12-31', [0, null], true), [['2026-12-31', '2027-01-01'], ['2027-01-02', '2027-01-02']], 'a stage takes a day at least')

// ── A task made ─────────────────────────────────────────────────────────────────────────────────────────────────────
await at('2026-12-31 09:00')
const four = [{ name: 'Script', who: S.mei, sla: 2 }, { name: 'Shoot', who: S.ali, sla: 1 }, { name: 'Edit', who: S.siti, sla: 1 }, { name: 'Post', who: S.mei, sla: 1 }]
const make = async (title, { kind = 'quick', stages = four, recur = null, due = null, more = null } = {}) => {
  await as(U.josiah, MANAGER)
  return one(`SELECT public.mkt_task_make($1, $2, $3, 'social', '', $4::jsonb, $5::jsonb, p_due => $6::date, p_more => $7::jsonb)`, [CAR, kind, title, js(stages), recur && js(recur), due, more && js(more)])
}
const EVERY = { everyDay: true }
const days = p => peek('SELECT starts_on::text AS s, due_on::text AS d FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx', [p]).then(r => r.map(x => [x.s, x.d]))
const dueOf = p => peek1('SELECT due_on::text FROM public.mkt_projects WHERE id = $1', [p])
const kindOf = p => peek1('SELECT every_day FROM public.mkt_projects WHERE id = $1', [p])
const calendar = await make('Every day', { more: EVERY })
check([await kindOf(calendar.id), await days(calendar.id), await dueOf(calendar.id)], [true, await dated('2026-12-31', [2, 1, 1, 1], true), '2027-01-05'], 'from today on, every day: due on Tuesday 5 January')
for (const more of [null, {}, { everyDay: false }, { everyDay: 'true' }]) {
  const t = await make('Working days', { more })
  check([await kindOf(t.id), await dueOf(t.id)], [false, '2027-01-07'], `working days, as until now: ${js(more)}`)
}
const back = await make('Counted back', { due: '2027-01-10', more: EVERY })
check([await days(back.id), await dueOf(back.id)], [[['2026-12-31', '2027-01-07'], ['2027-01-08', '2027-01-08'], ['2027-01-09', '2027-01-09'], ['2027-01-10', '2027-01-10']], '2027-01-10'], 'counted back from a Sunday: the Saturday, the Friday before it')
const backWork = await make('Counted back in working days', { due: '2027-01-08' })
check(await days(backWork.id), [['2026-12-31', '2027-01-05'], ['2027-01-06', '2027-01-06'], ['2027-01-07', '2027-01-07'], ['2027-01-08', '2027-01-08']], 'in working days, as it was')
await as(U.mei, VIEW)
check([(await one('SELECT public.mkt_board()')).projects.find(p => p.id === calendar.id).everyDay, (await one('SELECT public.mkt_project($1)', [calendar.id])).project.everyDay], [true, true], 'the board and its page say so')
const three = await peek(`SELECT public.mkt_task_create($1, 'quick', 'As others make it', 'social', '', $2::jsonb) AS r`, [CAR, js(four)]).catch(e => e.message)
check(/not open to your account/.test(three), true, 'made without a word of it by whoever may not: refused as before')

// A saved workflow the same.
await as(U.josiah, MANAGER)
const flow = await one(`SELECT public.mkt_workflow_save(NULL, NULL, $1::jsonb)`, [js({ action: 'Reels', tname: 'Standard', stages: four.map((s, i) => ({ sid: `stagereel${i}`, name: s.name, dept: '', who: { mode: 'assign', cands: [s.who] }, sla: s.sla, appr: [], split: false, back: null, picText: '' })) })])
const published = await one(`SELECT public.mkt_workflow_publish($1, $2)`, [flow.id, flow.rev])
const fromFlow = await one(`SELECT public.mkt_task_make($1, 'quick', 'From a workflow', 'social', '', $2::jsonb, p_workflow => $3, p_version => $4, p_more => $5::jsonb)`, [CAR, js(four), flow.id, published.version ?? 1, js(EVERY)])
check([await kindOf(fromFlow.id), await dueOf(fromFlow.id)], [true, '2027-01-05'], 'started from a saved workflow')

// ── A recurring one: it opens as many days before it is due, of its kind ────────────────────────────────────────────
const rule = { freq: 'weekly', every: 1, days: [1], start: '2026-12-31', first: '2027-01-11', endMode: 'count', count: 3 }
const runsOf = p => peek('SELECT id, starts_on::text AS opens, due_on::text AS due, every_day AS every FROM public.mkt_projects WHERE series_id = $1 ORDER BY run_no', [p])
const everySeries = await make('Every Monday, every day', { kind: 'recurring', recur: rule, more: EVERY })
const workSeries = await make('Every Monday', { kind: 'recurring', recur: rule })
check((await runsOf(everySeries.id)).map(r => [r.opens, r.due, r.every]), [['2027-01-06', '2027-01-11', true], ['2027-01-13', '2027-01-18', true], ['2027-01-20', '2027-01-25', true]], 'five days before the Monday: the Wednesday')
check((await runsOf(workSeries.id)).map(r => [r.opens, r.due, r.every]), [['2027-01-04', '2027-01-11', false], ['2027-01-11', '2027-01-18', false], ['2027-01-18', '2027-01-25', false]], 'five working days before: the Monday before')
check(await days((await runsOf(everySeries.id))[0].id), [['2027-01-06', '2027-01-08'], ['2027-01-09', '2027-01-09'], ['2027-01-10', '2027-01-10'], ['2027-01-11', '2027-01-11']], 'its stages over the weekend')
const ruleOf = p => peek1(`SELECT recur -> 'rule' FROM public.mkt_projects WHERE id = $1`, [p])
check([(await ruleOf(everySeries.id)).anyDay, 'anyDay' in (await ruleOf(workSeries.id)), (await ruleOf(everySeries.id)).lead], [true, false, 5], 'its rule says so, and only then')
const old = await make('Every day, of the older kind', { kind: 'recurring', recur: { freq: 'weekly', every: 1, days: [5], start: '2026-12-31', endMode: 'count', count: 1 }, more: EVERY })
check((await runsOf(old.id)).map(r => [r.opens, r.due]), [['2027-01-01', '2027-01-06']], 'one that repeats on the day it opens: its five days on from there')

// ── A stage moved takes the later ones along by as many days ────────────────────────────────────────────────────────
const move = async (p, idx, to, from) => { await as(U.josiah, MANAGER); return one('SELECT public.mkt_stage_move($1, $2, $3::date, $4::date)', [p, idx, to, from]) }
await move(calendar.id, 0, '2027-01-04', '2027-01-02')
check(await days(calendar.id), [['2026-12-31', '2027-01-04'], ['2027-01-05', '2027-01-05'], ['2027-01-06', '2027-01-06'], ['2027-01-07', '2027-01-07']], 'two days later, over the weekend: two days for all of them')
await move(calendar.id, 0, '2027-01-02', '2027-01-04')
check(await days(calendar.id), await dated('2026-12-31', [2, 1, 1, 1], true), '…and back')
const moved = await make('Moved in working days')
await move(moved.id, 0, '2027-01-06', '2027-01-04')
check((await days(moved.id)).map(x => x[1]), ['2027-01-06', '2027-01-07', '2027-01-08', '2027-01-11'], 'in working days, as it was: over the weekend by two')

// ── One that comes late: its own days, of its task's kind; the same for whoever it is passed to, and a sub-task ─────
const hand = async (p, idx, user) => {
  await as(user, STAFF)
  if ((await peek1('SELECT status FROM public.mkt_stages WHERE project_id = $1 AND idx = $2', [p, idx])) === 'todo') await one('SELECT public.mkt_stage_accept($1)', [p])
  await one(`SELECT public.mkt_stage_save($1, '{"notes":"done"}')`, [p]).catch(() => null)
  await one('SELECT public.mkt_stage_submit($1)', [p])
}
const held = (p, idx) => peek1('SELECT day_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = $2', [p, idx])
await at('2027-01-08 10:00')
await hand(calendar.id, 0, U.mei)
await hand(moved.id, 0, U.mei)
check([await held(calendar.id, 1), await held(moved.id, 1)], ['2027-01-09', '2027-01-11'], 'come on a Friday, a day of one’s own: the Saturday, or the Monday')
await at('2027-01-09 10:00')
await as(U.josiah, MANAGER)
await one('SELECT public.mkt_stage_reassign($1, 1, $2)', [calendar.id, S.siti])
check(await held(calendar.id, 1), '2027-01-10', 'passed on on the Saturday: the Sunday')
await as(U.siti, STAFF)
await one('SELECT public.mkt_stage_accept($1)', [calendar.id])
const sub = (await one(`SELECT public.mkt_subtask_add($1, 'Cover', $2, '2027-01-10'::date)`, [calendar.id, S.ali])).subtask
await at('2027-01-10 11:00')
await one('SELECT public.mkt_subtask_change($1, $2)', [sub, S.mei])
check(await peek1('SELECT day_on::text FROM public.mkt_subtasks WHERE id = $1', [sub]), '2027-01-11', 'a sub-task passed on on its day: the next one')

// ── One that waited for its PIC is dated the day its work starts ────────────────────────────────────────────────────
await at('2027-01-14 09:00')
const waited = await make('Waited', { more: EVERY })
await peek(`UPDATE public.mkt_projects SET status = 'waiting_pic' WHERE id = $1`, [waited.id])
await at('2027-01-21 09:00')
await peek(`SELECT public.mkt_task_begin($1, 'Ms Wong')`, [waited.id])
check([await days(waited.id), await dueOf(waited.id)], [await dated('2027-01-21', [2, 1, 1, 1], true), '2027-01-26'], 'every day from then on')

// ── The older ways to make one ──────────────────────────────────────────────────────────────────────────────────────
await as(U.josiah, MAKER)
const plain = await one(`SELECT public.mkt_task_create($1, 'quick', 'Without a word', 'social', '', $2::jsonb)`, [CAR, js(four)])
check([await kindOf(plain.id), await dueOf(plain.id)], [false, work('2027-01-21', 5)], 'whoever says nothing of it: working days')
await as(U.mei, VIEW)
await refuses(`SELECT public.mkt_shift_days(now()::date, 1, true)`, [], /permission denied/, 'the arithmetic is nobody’s to call')

await at.stop()
await asSystem()
m.done('the days of a task')
process.exit(0)
