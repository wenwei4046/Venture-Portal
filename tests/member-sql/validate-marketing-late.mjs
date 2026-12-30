// Local PostgreSQL regression for 20261227200100 (2026-12-27 — Marketing View v2, second round: late is one's own). Whoever has a
// stage is held to a day of their own: the plan's when it came in time, else their own working days from the day it came. The table
// of cases (own-days.json, the app's rule is held to it as well: lib/marketing/stand.test.ts) is asked of mkt_held_next(), and every
// line of it lived through by the functions that open, pass on, send back, move and approve, on a clock that is set. Then what reads
// it: the notices, whom Overdue rings and when, the menu, the buddies, the cups, Replace Person, the client's calendar; a move taken
// back; and what was in somebody's hands the day the migration came. Marketing's migrations run in production's order. No live I/O.
import { readFile } from 'node:fs/promises'
import { clockOf, MANAGER, marketingDb, S, sql, STAFF, U } from './marketing-db.mjs'

const MIG = '20261227200100_marketing_late_by_own_days.sql'
const cases = JSON.parse(await readFile(new URL('./own-days.json', import.meta.url), 'utf8'))
const WHO = { Mei: S.mei, Ali: S.ali, Siti: S.siti, Josiah: S.josiah }
const LOGIN = { [S.mei]: U.mei, [S.ali]: U.ali, [S.siti]: U.siti, [S.josiah]: U.josiah }
const text = await sql(MIG)

// ── From production's bodies, and nothing else moves ────────────────────────────────────────────────────────────────
const was = await marketingDb({ until: '20261227199999' })
const { check } = was
{
  const named = [...text.matchAll(/(\w+) +([0-9a-f]{32})/g)].map(([, fn, md5]) => [fn, md5]).filter(([fn]) => fn !== 'payment_requests_json')
  const bodies = () => was.peek(`SELECT p.proname AS fn, md5(replace(p.prosrc, chr(13), '')) AS md5 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY p.oid::regprocedure::text`)
  const before = await bodies()
  check(named.map(([fn]) => [fn, before.filter(b => b.fn === fn).map(b => b.md5)]), named.map(([fn, md5]) => [fn, [md5]]), 'nineteen functions as production has them')
  const m = await marketingDb({ until: '20261227200100' })
  const after = await m.peek(`SELECT p.proname AS fn, md5(replace(p.prosrc, chr(13), '')) AS md5 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY p.oid::regprocedure::text`)
  const old = new Map(before.map(b => [b.fn + b.md5, b]))
  const NEW = ['mkt_held_next', 'mkt_own_day', 'mkt_stages_held', 'mkt_subtasks_held']
  check(after.filter(a => !old.has(a.fn + a.md5)).map(a => a.fn).sort(), [...named.map(([fn]) => fn), ...NEW].sort(), 'those, four of its own, and nothing else')
  // Every statement it swaps is swapped: also one that is only cut.
  const swaps = [...text.matchAll(/SELECT pg_temp\.swap_check\('public\.(\w+)\([^']*\)',\s*\$q\$([\s\S]*?)\$q\$,\s*\$q\$([\s\S]*?)\$q\$\);/g)].filter(([, fn]) => fn !== 'payment_requests_json')
  const flat = s => s.replace(/\s+/g, ' ')
  const left = []
  for (const [, fn, was, now] of swaps) {
    const body = flat(await m.peek1('SELECT prosrc FROM pg_proc WHERE proname = $1', [fn]))
    if (!body.includes(flat(now)) || (!flat(now).includes(flat(was)) && body.includes(flat(was)))) left.push(`${fn}: ${flat(was).slice(0, 80)}`)
  }
  check([swaps.length === text.match(/SELECT pg_temp\.swap_check\(/g).length - 1, left], [true, []], 'every one of its statements is there, and what it replaced is not')
  await m.run(MIG)
  check(await m.peek(`SELECT p.proname AS fn, md5(replace(p.prosrc, chr(13), '')) AS md5 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY p.oid::regprocedure::text`), after, 'run again, nothing')
  for (const [role, sees] of [['anon', false], ['authenticated', false], ['service_role', true]]) {
    check(await m.peek(`SELECT p.proname AS fn, has_function_privilege($1, p.oid, 'EXECUTE') AS may FROM pg_proc p WHERE p.proname IN ('mkt_held_next', 'mkt_own_day') ORDER BY 1`, [role]),
      ['mkt_held_next', 'mkt_own_day'].map(fn => ({ fn, may: sees })), `${role}: ${sees ? 'may' : 'may not'} ask the rule`)
  }
  await m.db.close()
}

// ── The table, asked of the rule itself ─────────────────────────────────────────────────────────────────────────────
const m = await marketingDb()
const { q, one, peek, peek1, as, asSystem } = m
const refuses = async (text, params, pattern, what) => check(await q(text, params).then(() => 'went through', e => (pattern.test(e.message) ? 'refused' : e.message)), 'refused', what)
{
  const next = (held, s, when) => peek1(`SELECT public.mkt_held_next($1::jsonb, $2, $3, $4, $5, $6::date, $7::date, $8, $9, $10, ($11::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')${s.every ? ', true' : ''})`,
    [JSON.stringify(held), s.was, s.is, s.from, s.to, s.due, s.starts, s.days, !!s.hand, !!s.asked, when])
  for (const [c, plan, part] of [...cases.stages.map(c => [c, c.plan ?? cases.stage, false]), ...cases.parts.map(c => [c, cases.part, true])]) {
    let [held, is, who, due] = [{}, 'plan', '', plan.due]
    const days = []
    for (const [when, what, to] of c.steps) {
      const base = { was: is, from: who, to: who, due, starts: plan.starts, days: plan.days, every: c.every }
      if (what === 'set' && !(held.day > due && to < held.day)) due = to
      const s = { comes: { is: 'do', to, was: part || c.first ? 'new' : 'plan' }, to: { is, to }, back: { is: 'do', to }, sent: { is: 'yes', asked: true }, asked: { is: 'yes', asked: true }, done: { is: 'done' },
        set: { is, due: to, hand: true } }[what]
      held = await next(held, { ...base, ...s }, when)
      is = s.is
      if (to && what !== 'set') who = to
      days.push(held.day ?? null)
    }
    check(days, c.steps.map(s => s[3]), `${part ? 'a sub-task ' : ''}${c.name}`)
  }
}

// ── The table, lived through by the real functions ──────────────────────────────────────────────────────────────────
const at = await clockOf(m)
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const ALL = [...MANAGER, 'marketing.approve']
const go = async (user, sqlText, params = []) => { await as(user, ALL); return one(sqlText, params) }
const make = async (title, stages, every = false) => (await go(U.josiah, `SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL, p_every => $4)`,
  [CAR, title, JSON.stringify(stages.map(s => ({ appr: [], form: [{ label: 'Copy', type: 'Text' }], ...s }))), every])).id
const stage = async (p, idx) => (await peek(`SELECT owner_staff AS who, status, due_on::text AS due, starts_on::text AS starts, day_on::text AS day, late_told_at IS NOT NULL AS told, held FROM public.mkt_stages WHERE project_id = $1 AND idx = $2`, [p, idx]))[0]
/** Accepted, filled in and handed on by whoever has it. */
const hand = async (p, idx) => {
  const { who, status } = await stage(p, idx)
  if (status === 'todo') await go(LOGIN[who], `SELECT public.mkt_stage_accept($1)`, [p])
  await go(LOGIN[who], `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"x"}}')`, [p])
  await go(LOGIN[who], `SELECT public.mkt_stage_submit($1)`, [p])
}
const says = (p, ok, who = U.josiah) => go(who, `SELECT public.mkt_stage_decide($1, $2, 'Bigger')`, [p, ok])
/** Two working days before (or two days, where every day counts), eight in the morning: the stage before, of one day, is due the evening before this one begins. */
const base = (starts, every) => { let [d, n] = [new Date(`${starts}T00:00:00Z`), 2]; while (n) { d = new Date(+d - 864e5); if (every || d.getUTCDay() % 6) n-- } return `${d.toISOString().slice(0, 10)} 08:00` }
/** How late Overdue says it is, at a moment. */
const lateAt = async (p, when) => {
  await asSystem()
  await m.db.exec('BEGIN')
  await q(`SELECT public.mkt_overdue_sweep($1::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`, [when])
  const n = await peek1(`SELECT coalesce((SELECT (e.data ->> 'late')::int FROM public.mkt_events e WHERE e.project_id = $1 AND e.action = 'overdue' ORDER BY e.id DESC LIMIT 1), 0)`, [p])
  await m.db.exec('ROLLBACK')
  return n
}

for (const c of cases.stages) {
  const plan = c.plan ?? cases.stage
  let p, idx = 1
  const days = []
  if (!c.first) {
    await at(base(plan.starts, c.every))
    p = await make(c.name, [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Edit', who: S.mei, sla: plan.days, appr: c.levels === 2 ? [S.josiah, S.siti] : [S.josiah] }, { name: 'Post', who: S.siti, sla: 2, appr: [S.josiah], back: 1 }], c.every)
    const s = await stage(p, 1)
    check([s.starts, s.due, s.day], [plan.starts, plan.due, null], `${c.name}: planned so`)
  }
  for (const [when, what, to] of c.steps) {
    await at(when)
    if (what === 'comes' && c.first) {
      idx = 0
      p = await make(c.name, [{ name: 'Edit', who: S.mei, sla: plan.days }])
      await peek(`SELECT public.mkt_date_back($1, $2::date, $3::date)`, [p, plan.due, plan.starts])
    } else if (what === 'comes') await hand(p, 0)
    else if (what === 'to') await go(U.josiah, `SELECT public.mkt_stage_reassign($1, $2, $3)`, [p, idx, WHO[to]])
    else if (what === 'set') await go(U.josiah, `SELECT public.mkt_stage_move($1, $2, $3::date, $4::date)`, [p, idx, to, (await stage(p, idx)).day ?? (await stage(p, idx)).due])
    else if (what === 'sent') await hand(p, idx)
    else if (what === 'asked' || what === 'done') await says(p, true)
    else if (what === 'back') {
      if ((await stage(p, idx)).status === 'done') await hand(p, 2)
      await says(p, false)
    }
    const s = await stage(p, idx)
    days.push(s.day)
    if (to && what !== 'set') check([s.who, what === 'back' ? s.status : ''], [WHO[to], what === 'back' ? 'changes' : ''], `${c.name}: with ${to}`)
  }
  check(days, c.steps.map(s => s[3]), `lived through: ${c.name}`)
  await as(U.mei, STAFF)
  const page = await one(`SELECT public.mkt_project($1)`, [p])
  check([page.stages[idx].dayOn, (await one(`SELECT public.mkt_board()`)).stages.find(s => s.project === p && s.idx === idx).dayOn], [days.at(-1), days.at(-1)], `${c.name}: handed to the pages`)
  for (const [when, n] of c.late ?? []) check([when, await lateAt(p, when)], [when, n], `${c.name}: ${n} days late at ${when}`)
}
const parts = {}
for (const c of cases.parts) {
  await at('2026-12-21 08:00')
  const p = await make(c.name, [{ name: 'Edit', who: S.mei, sla: 8 }], c.every)
  let t
  const days = []
  for (const [when, what, to] of c.steps) {
    await at(when)
    const [r] = t ? await peek(`SELECT assignee AS who, status, day_on::text AS day FROM public.mkt_subtasks WHERE id = $1`, [t]) : [{}]
    if (what === 'comes') {
      await go(U.mei, `SELECT public.mkt_stage_accept($1)`, [p]).catch(() => null)
      t = (await go(U.mei, `SELECT public.mkt_subtask_add($1, 'Cover', $2, $3::date)`, [p, WHO[to], cases.part.due])).subtask
    } else if (what === 'to') await go(U.mei, `SELECT public.mkt_subtask_change($1, $2)`, [t, WHO[to]])
    else if (what === 'set') await go(U.mei, `SELECT public.mkt_subtask_change($1, NULL, $2::date, $3::date)`, [t, to, r.day])
    else if (what === 'sent') {
      if (r.status === 'todo') await go(LOGIN[r.who], `SELECT public.mkt_subtask_take($1, true)`, [t])
      await go(LOGIN[r.who], `SELECT public.mkt_subtask_save($1, '{"notes":"Matt"}')`, [t])
      await go(LOGIN[r.who], `SELECT public.mkt_subtask_deliver($1)`, [t])
    } else await go(U.mei, `SELECT public.mkt_subtask_review($1, $2, 'Bigger')`, [t, what === 'done'])
    days.push(await peek1(`SELECT day_on::text FROM public.mkt_subtasks WHERE id = $1`, [t]))
  }
  check(days, c.steps.map(s => s[3]), `lived through: a sub-task ${c.name}`)
  await as(U.mei, STAFF)
  check([(await one(`SELECT public.mkt_project($1)`, [p])).subtasks[0].dayOn, (await one(`SELECT public.mkt_board()`)).subtasks.find(x => x.id === t).dayOn], [days.at(-1), days.at(-1)], `a sub-task ${c.name}: handed to the pages`)
  parts[c.name] = { p, t }
}

// ── By when it is theirs, whom Overdue rings and when, and what counts it ───────────────────────────────────────────
const told = async who => (await peek('SELECT n.title, n.body FROM public.app_notifications n WHERE n.user_id = $1 ORDER BY n.created_at DESC, n.id LIMIT 1', [who]))[0]
const rings = async when => {
  await at(when)
  await asSystem()
  await q('DELETE FROM public.app_notifications')
  await one(`SELECT public.mkt_overdue_sweep($1::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`, [when])
  return peek(`SELECT u.name AS who, n.title FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id ORDER BY u.name`)
}
const counts = async (user, acts = STAFF) => { await as(user, acts); return (await one('SELECT public.mkt_shell()')).counts }
const mine = async user => { await as(user, STAFF); return (await one('SELECT public.mkt_buddy()')).tasks.filter(t => t.mine) }
const place = async (who, p) => {
  await as(U.josiah, MANAGER)
  const { places } = await one('SELECT public.mkt_replace_places($1)', [who])
  const { due, late } = places.find(x => x.ref === p && x.role !== 'project')
  return [due, late]
}
const cups = async who => (await peek('SELECT ontime, early FROM public.mkt_home_cups() WHERE staff = $1', [who]))[0] ?? { ontime: 0, early: 0 }
await asSystem()
await q('DELETE FROM public.mkt_projects')
{
  await at('2026-12-17 08:00')
  const p = await make('Raya reel', [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Edit', who: S.mei, sla: 3, appr: [S.josiah] }, { name: 'Post', who: S.siti, sla: 2 }])
  await at('2026-12-21 09:00')
  await hand(p, 0)
  check((await told(U.mei)).title, 'Your turn: Edit, due 24 Dec', 'it came a day late: told their own day')
  check([await rings('2026-12-23 19:00'), await rings('2026-12-24 09:00')], [[], []], 'the plan’s day is over, and theirs is not: nobody is rung')
  check([(await counts(U.josiah, MANAGER)).tracking, await place(S.mei, p), (await mine(U.mei)).map(t => t.due)], [0, ['2026-12-24', false], ['2026-12-24']], 'nor late in the menu, for whoever may replace them, or to their buddies')
  check((await counts(U.mei)).calendar, 1, 'due today is their own day')
  check(await rings('2026-12-25 09:00'), [{ who: 'Mei', title: '⏰ Edit is 1d overdue' }, { who: 'Sia Josiah', title: '⏰ Edit is 1d overdue' }], 'a day past theirs: she is rung, and the managers')
  check([(await counts(U.josiah, MANAGER)).tracking, await place(S.mei, p)], [1, ['2026-12-24', true]], '…and late everywhere')
  check(await rings('2026-12-25 15:00'), [], 'once a day')

  // Handed in late: whoever has to say yes has a working day for it, and is not the late one until that is over.
  await at('2026-12-25 16:00')
  await hand(p, 1)
  check([await rings('2026-12-26 10:00'), await rings('2026-12-28 09:00')], [[], []], 'sent on Friday: nobody is rung for the yes before Monday is over')
  check([(await counts(U.josiah, MANAGER)).tracking, await place(S.josiah, p)], [0, ['2026-12-28', false]], '…nor is it late')
  check(await rings('2026-12-29 09:00'), [{ who: 'Sia Josiah', title: '⏰ Edit is 1d overdue' }], 'then the one who has to say yes, not her')
  await at('2026-12-29 10:00')
  await says(p, true)
  check((await told(U.siti)).title, 'Your turn: Post, due 31 Dec', 'and what comes after it has its own days too')
  check([await cups(S.mei), (await stage(p, 1)).day], [{ ontime: 0, early: 0 }, '2026-12-24'], 'handed in a day past her day: not on time')
  await at('2026-12-30 10:00')
  await hand(p, 2)
  check(await cups(S.siti), { ontime: 1, early: 1 }, 'five days after the plan’s, a day before her own: on time, and a day early')
}
{
  await at('2026-12-17 08:00')
  const p = await make('Price tag', [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Edit', who: S.ali, sla: 3, appr: [S.josiah] }])
  await at('2026-12-18 10:00')
  await hand(p, 0)
  check((await told(U.ali)).title, 'Your turn: Edit, due 23 Dec', 'in time: the plan’s day')
  await at('2026-12-23 17:00')
  await hand(p, 1)
  await at('2026-12-24 11:00')
  await says(p, true)
  check(await cups(S.ali), { ontime: 1, early: 0 }, 'handed in on their day, and the yes a day later: on time')
}

// ── Passed on, and sub-tasks ────────────────────────────────────────────────────────────────────────────────────────
{
  await at('2026-12-17 08:00')
  const p = await make('Lazada banner', [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Edit', who: S.mei, sla: 3 }])
  await at('2026-12-21 09:00')
  await hand(p, 0)
  await go(U.mei, 'SELECT public.mkt_stage_accept($1)', [p])
  await refuses("SELECT public.mkt_subtask_add($1, 'Crop', $2, '2026-12-25')", [p, S.ali], /Must be on or before 24 Dec — the Edit stage deadline/, 'a sub-task by the day its stage’s person is held to, no later')
  const { subtask } = await go(U.mei, "SELECT public.mkt_subtask_add($1, 'Crop', $2, '2026-12-24')", [p, S.ali])
  const other = (await go(U.mei, "SELECT public.mkt_subtask_add($1, 'Words', $2, '2026-12-22')", [p, S.ali])).subtask
  await refuses("SELECT public.mkt_subtask_change($1, NULL, '2026-12-25', '2026-12-22')", [other], /Must be on or before 24 Dec/, 'nor moved past it')
  await go(U.mei, "SELECT public.mkt_subtask_change($1, NULL, '2026-12-24', '2026-12-22')", [other])
  await go(U.mei, "SELECT public.mkt_subtask_change($1, NULL, '2026-12-22', '2026-12-24')", [other])
  await at('2026-12-23 10:00')
  await go(U.mei, 'SELECT public.mkt_subtask_change($1, $2)', [other, S.siti])
  check([(await told(U.siti)).title, (await told(U.siti)).body.endsWith(' · due 24 Dec')], ['Mei gave you a sub-task: Words', true], 'a sub-task passed on after its day: told the working day it has')
  await refuses("SELECT public.mkt_subtask_change($1, NULL, '2026-12-28', '2026-12-21')", [other], /It was moved to 24 Dec meanwhile/, 'a page that shows neither the plan’s day nor theirs looks again')
  check([(await counts(U.siti)).calendar, await place(S.siti, p)], [0, ['2026-12-24', false]], 'not late with it, for the plan’s day is over')
  await at('2026-12-24 08:00')
  check((await counts(U.siti)).calendar, 1, 'on her plate for its own day')
  // What was delivered to the one who had the stage waits for the new one from the day it is theirs.
  await go(U.ali, 'SELECT public.mkt_subtask_take($1, true)', [subtask])
  await go(U.ali, `SELECT public.mkt_subtask_save($1, '{"notes":"Matt"}')`, [subtask])
  await go(U.ali, 'SELECT public.mkt_subtask_deliver($1)', [subtask])
  const waits = () => peek1('SELECT day_on::text FROM public.mkt_subtasks WHERE id = $1', [subtask])
  check(await waits(), '2026-12-25', 'delivered on its day: a working day to look at it')
  await at('2026-12-29 09:00')
  await go(U.josiah, 'SELECT public.mkt_stage_reassign($1, 1, $2)', [p, S.siti])
  check([(await told(U.siti)).title, (await stage(p, 1)).day, await waits()], ['Your turn: Edit, due 1 Jan', '2027-01-01', '2026-12-30'], 'the stage passed on: three days for it, one for what waits in it')
}

// ── A day set by hand, and taken back ───────────────────────────────────────────────────────────────────────────────
{
  await at('2026-12-17 08:00')
  const p = await make('Truck wrap', [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Edit', who: S.mei, sla: 3 }, { name: 'Post', who: S.siti, sla: 2 }])
  await at('2026-12-21 09:00')
  await hand(p, 0)
  const before = await stage(p, 1)
  const move = (idx, to, from) => go(U.josiah, 'SELECT public.mkt_stage_move($1, $2, $3::date, $4::date)', [p, idx, to, from])
  await as(U.josiah, ALL)
  await refuses("SELECT public.mkt_stage_move($1, 1, '2026-12-28', '2026-12-22')", [p], /Edit was moved to 24 Dec meanwhile/, 'a page that shows neither day looks again')
  await refuses("SELECT public.mkt_stage_move($1, 1, '2026-12-24', '2026-12-24')", [p], /Edit is due that day already/, 'to the day it stands on')
  await as(U.josiah, ALL)
  check(await q("SELECT 1 AS ok FROM (SELECT public.mkt_stage_move($1, 1, '2026-12-28', '2026-12-22')) x", [p]).catch(e => e.code), 'PT409', 'a conflict, never run again by itself')
  const moved = await move(1, '2026-12-28', '2026-12-24')
  check([(await stage(p, 1)).due, (await stage(p, 1)).day, (await stage(p, 2)).due, (await stage(p, 2)).day], ['2026-12-28', '2026-12-28', '2026-12-30', null], 'from the day the page shows: the plan and theirs, and those after it by as many days of the plan')
  check(await peek1("SELECT from_to FROM public.mkt_events WHERE id = $1", [moved.event]), '24 Dec → 28 Dec', 'the trail: from her day')
  await go(U.josiah, 'SELECT public.mkt_stage_move_undo($1, $2)', [p, moved.event])
  check(await stage(p, 1), before, 'taken back: her day as it was, and what the rule remembers')
  const again = await move(1, '2026-12-23', '2026-12-23')
  check([(await stage(p, 1)).due, (await stage(p, 1)).day, again.later], ['2026-12-23', '2026-12-23', 0], 'held to the plan’s day by hand, from an old page that still shows it')
  await go(U.josiah, 'SELECT public.mkt_stage_reassign($1, 1, $2)', [p, S.ali])
  await as(U.josiah, ALL)
  await refuses('SELECT public.mkt_stage_move_undo($1, $2)', [p, again.event], /The task changed since/, 'with somebody else since: the days are left')
  // Told of its being late, then moved: told anew once that is over.
  await at('2026-12-24 09:00')
  await rings('2026-12-24 09:00')
  check((await stage(p, 1)).told, true, 'rung')
  await move(1, '2026-12-28', '2026-12-23')
  check((await stage(p, 1)).told, false, 'and to be rung anew, for the day it is on now')
}

// ── What came late, brought nearer (review of #1384, 6 and 8): theirs alone ─────────────────────────────────────────
{
  await at('2026-12-17 08:00')
  const p = await make('Brochure', [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Design', who: S.mei, sla: 3, appr: [S.josiah] }, { name: 'Print', who: S.ali, sla: 2 }, { name: 'Post', who: S.siti, sla: 1 }])
  const plan = async () => (await peek('SELECT due_on::text AS d FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx', [p])).map(x => x.d.slice(5))
  const PLAN = ['12-18', '12-23', '12-25', '12-28']
  await at('2026-12-24 09:00')
  await hand(p, 0)
  check([(await stage(p, 1)).day, await plan()], ['2026-12-29', PLAN], 'planned for the 23rd, it came on the 24th: hers on the 29th')
  const move = (idx, to, from) => go(U.josiah, 'SELECT public.mkt_stage_move($1, $2, $3::date, $4::date)', [p, idx, to, from])
  await as(U.josiah, ALL)
  await refuses("SELECT public.mkt_stage_move($1, 2, '2026-12-28', '2026-12-25')", [p], /Design comes first, and is due 29 Dec/, 'the stage after it, not before the day hers is due')
  const before = await stage(p, 1)
  await asSystem()
  await q('DELETE FROM public.app_notifications')
  const near = await move(1, '2026-12-28', '2026-12-29')
  check([(await stage(p, 1)).day, await plan(), near.later], ['2026-12-28', PLAN, 0], 'a day nearer: hers alone; the plan, and every stage after it, stay')
  check(await peek('SELECT u.name AS who, n.title FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id ORDER BY 1'), [{ who: 'Mei', title: 'Design is now due 28 Dec' }], '…and she alone is told, her own day')
  check(await peek1('SELECT from_to FROM public.mkt_events WHERE id = $1', [near.event]), '29 Dec → 28 Dec', 'the trail')
  await go(U.josiah, 'SELECT public.mkt_stage_move_undo($1, $2)', [p, near.event])
  check([await stage(p, 1), await plan()], [before, PLAN], 'taken back: as it was')
  await as(U.josiah, ALL)
  await refuses('SELECT public.mkt_stage_move_undo($1, $2)', [p, near.event], /The task changed since/, 'not twice')
  const twice = [await move(1, '2026-12-28', '2026-12-29'), await move(1, '2026-12-25', '2026-12-28')]
  await as(U.josiah, ALL)
  await refuses('SELECT public.mkt_stage_move_undo($1, $2)', [p, twice[0].event], /The task changed since/, 'the first of two moves: hers stands on another day since')
  await go(U.josiah, 'SELECT public.mkt_stage_move_undo($1, $2)', [p, twice[1].event])
  check((await stage(p, 1)).day, '2026-12-28', 'the last one: back')
  const far = await move(1, '2026-12-30', '2026-12-28')
  check([await plan(), far.later], [['12-18', '12-30', '01-01', '01-04'], 2], 'further away: the plan goes with it, and those after it')
  // Its yes waits for a day of its own: that is brought nearer, too.
  await at('2026-12-31 09:00')
  await hand(p, 1)
  check([(await stage(p, 1)).day, (await move(1, '2026-12-31', '2027-01-01')).later, (await stage(p, 1)).day, (await plan())[1]], ['2027-01-01', 0, '2026-12-31', '12-30'], 'a yes asked for late, brought nearer: that alone')
}
{
  await at('2026-12-17 08:00')
  const p = await make('Leaflet', [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Design', who: S.mei, sla: 3 }, { name: 'Print', who: S.ali, sla: 2 }])
  await at('2026-12-18 10:00')
  await hand(p, 0)
  await go(U.josiah, "SELECT public.mkt_stage_move($1, 1, '2026-12-22', '2026-12-23')", [p])
  check([(await stage(p, 1)).due, (await stage(p, 1)).day, (await stage(p, 2)).due], ['2026-12-22', '2026-12-22', '2026-12-24'], 'came in time, a day nearer: the plan is brought nearer, and those after it (24 December, answer 68)')
}

// ── Handing in puts nothing off, for a buddy (7); and a cup is whose work it was (9) ─────────────────────────────────
{
  await at('2026-12-17 08:00')
  const p = await make('Van sticker', [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Design', who: S.mei, sla: 3, appr: [S.josiah] }])
  await at('2026-12-18 10:00')
  await hand(p, 0)
  const seen = async () => (await mine(U.mei)).filter(t => t.p === p).map(t => t.due)
  await at('2026-12-23 15:00')
  const before = await seen()
  await hand(p, 1)
  check([before, await seen(), (await stage(p, 1)).day], [['2026-12-23'], ['2026-12-23'], '2026-12-24'], 'handed in on her day: hers stays the day it was, whatever day its yes has')
  const had = [await cups(S.mei), await cups(S.siti)]
  await go(U.josiah, 'SELECT public.mkt_stage_reassign($1, 1, $2)', [p, S.siti])
  await says(p, true)
  check([await cups(S.mei), await cups(S.siti)], had, 'passed on while it waited for its yes: on time for neither, as Tracking has it')
}

// ── The client's calendar: the day their yes is asked for ───────────────────────────────────────────────────────────
{
  await at('2026-12-17 08:00')
  await go(U.josiah, 'SELECT public.mkt_sub_edit($1, $2::jsonb)', [CAR, JSON.stringify({ pic: 'Kelvin Tan', whatsapp: '0123456789' })])
  const code = await go(U.josiah, 'SELECT public.mkt_sub_cal_link($1, 1)', [CAR])
  const p = (await go(U.josiah, "SELECT public.mkt_task_create($1, 'quick', 'Billboard', 'social', 'A brief', $2::jsonb, NULL, NULL, NULL, $3::jsonb)", [CAR,
    JSON.stringify([{ name: 'Brief', who: S.josiah, sla: 1, appr: [], form: [{ label: 'Copy', type: 'Text' }] }, { name: 'Design', who: S.mei, sla: 3, appr: ['pic'], form: [{ label: 'Copy', type: 'Text' }] }]),
    JSON.stringify({ name: 'Kelvin Tan', whatsapp: '0123456789' })])).id
  const asked = async () => { await as(null, [], 'anon'); return (await one('SELECT public.mkt_pic_calendar($1)', [code])).approvals.filter(a => a.title === 'Billboard').map(a => a.day) }
  check(await asked(), ['2026-12-23'], 'planned: the plan’s day')
  await at('2026-12-21 09:00')
  await hand(p, 0)
  check(await asked(), ['2026-12-24'], 'the team has it late: the day it will come to them')
  await at('2026-12-28 09:00')
  await hand(p, 1)
  check(await asked(), ['2026-12-29'], 'sent: a working day to answer')
}
await m.db.close()

// ── What was in somebody's hands the day it came ────────────────────────────────────────────────────────────────────
{
  const then = await clockOf(was)
  const did = async (user, text, params = []) => { await was.as(user, ALL); return was.one(text, params) }
  const car = await was.peek1("SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'")
  const task = async (title, stages) => (await did(U.josiah, `SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`,
    [car, title, JSON.stringify(stages.map(s => ({ appr: [], form: [{ label: 'Copy', type: 'Text' }], ...s })))])).id
  const pass = async (p, who, accept = true) => {
    if (accept) await did(who, 'SELECT public.mkt_stage_accept($1)', [p])
    await did(who, `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"x"}}')`, [p])
    await did(who, 'SELECT public.mkt_stage_submit($1)', [p])
  }
  await then('2026-12-17 08:00')
  const road = [{ name: 'Brief', who: S.josiah, sla: 1 }, { name: 'Edit', who: S.mei, sla: 3, appr: [S.josiah] }, { name: 'Post', who: S.siti, sla: 2 }]
  const P = {}
  for (const k of ['in time', 'late', 'passed on late', 'waits for a yes', 'done late', 'moved since', 'sent back']) P[k] = await task(k, road)
  P.first = await task('first', [{ name: 'Edit', who: S.mei, sla: 3 }])
  const round = await task('there and back', [{ name: 'Edit', who: S.ali, sla: 1 }])
  await then('2026-12-18 10:00')
  await pass(P['in time'], U.josiah, false)
  await pass(P['passed on late'], U.josiah, false)
  await pass(P['sent back'], U.josiah, false)
  await then('2026-12-21 09:00')
  for (const k of ['late', 'waits for a yes', 'done late', 'moved since']) await pass(P[k], U.josiah, false)
  await pass(P['sent back'], U.mei)
  await did(U.josiah, "SELECT public.mkt_stage_decide($1, false, 'Bigger')", [P['sent back']])
  await did(U.josiah, "SELECT public.mkt_stage_move($1, 1, '2026-12-22'::date, '2026-12-23'::date)", [P['moved since']])
  await did(U.mei, 'SELECT public.mkt_stage_accept($1)', [P['in time']])
  const given = (await did(U.mei, "SELECT public.mkt_subtask_add($1, 'Crop', $2, '2026-12-22')", [P['in time'], S.ali])).subtask
  const kept = (await did(U.mei, "SELECT public.mkt_subtask_add($1, 'Words', $2, '2026-12-22')", [P['in time'], S.ali])).subtask
  await then('2026-12-24 10:00')
  await did(U.josiah, 'SELECT public.mkt_stage_reassign($1, 1, $2)', [P['passed on late'], S.ali])
  await did(U.mei, 'SELECT public.mkt_subtask_change($1, $2)', [given, S.siti])
  await pass(P['waits for a yes'], U.mei)
  await did(U.josiah, 'SELECT public.mkt_stage_reassign($1, 0, $2)', [round, S.siti])
  await then('2026-12-28 10:00')
  await did(U.josiah, 'SELECT public.mkt_stage_reassign($1, 0, $2)', [round, S.ali])
  await then('2026-12-24 10:00')
  await pass(P['done late'], U.mei)
  await did(U.josiah, 'SELECT public.mkt_stage_decide($1, true)', [P['done late']])
  await then.stop()
  await was.run(MIG)
  const days = async () => Object.fromEntries((await was.peek(`SELECT p.title, jsonb_agg(s.day_on ORDER BY s.idx) AS days FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id GROUP BY p.title`)).map(x => [x.title, x.days]))
  const EXPECTED = {
    'in time': ['2026-12-18', '2026-12-23', null], late: ['2026-12-18', '2026-12-24', null], 'passed on late': ['2026-12-18', '2026-12-29', null],
    'waits for a yes': ['2026-12-18', '2026-12-25', null], 'done late': ['2026-12-18', '2026-12-24', '2026-12-28'], 'moved since': ['2026-12-18', '2026-12-22', null],
    'sent back': ['2026-12-18', '2026-12-23', null], first: ['2026-12-22'], 'there and back': ['2026-12-29'],
  }
  check(await days(), EXPECTED, 'everything in somebody’s hands: their own day, by when it came to them')
  check(await was.peek('SELECT title, day_on::text AS day FROM public.mkt_subtasks ORDER BY title'), [{ title: 'Crop', day: '2026-12-25' }, { title: 'Words', day: '2026-12-22' }], '…a sub-task passed on, and one not')
  check((await was.peek1('SELECT held FROM public.mkt_subtasks WHERE id = $1', [kept])), { own: '2026-12-22', day: '2026-12-22', who: S.ali }, 'kept as the rule keeps it')
  await was.peek("UPDATE public.mkt_stages SET held = held || '{\"own\": \"2027-01-05\", \"day\": \"2027-01-05\"}' WHERE project_id = $1 AND idx = 1", [P.late])
  await was.run(MIG)
  check((await days()).late[1], '2027-01-05', 'run again: what the tables keep since is left')

  // Ali → Siti → Ali before it, his first turn a day late: two turns of his. Passed on once more after it, they are two still.
  await was.peek(`ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS hire_date date`)
  await was.peek(`CREATE TABLE IF NOT EXISTS public.att_day_marks (staff_id uuid NOT NULL, day date NOT NULL, code text NOT NULL, note text)`)
  await was.peek(`CREATE TABLE IF NOT EXISTS public.att_day_overrides (day date PRIMARY KEY, code text NOT NULL, name text NOT NULL DEFAULT '')`)
  await was.peek(`CREATE TABLE IF NOT EXISTS public.att_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ref text, staff_id uuid NOT NULL, kind text NOT NULL, leave_code text, date_from date, date_to date, days numeric(6,2), reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending')`)
  const now = await clockOf(was)
  const his = async () => (await did(U.josiah, "SELECT public.mkt_tracking('2026-12-14', '2026-12-31')")).done.filter(d => d.name === 'there and back' && d.who === S.ali).map(d => [d.day, Number(d.over), d.passed === true])
  await now('2026-12-28 11:00')
  const first = await his()
  await now('2026-12-31 10:00')
  await did(U.josiah, 'SELECT public.mkt_stage_reassign($1, 0, $2)', [round, S.siti])
  const both = await his()
  check([first, both.slice(0, first.length), both.length], [[['2026-12-24', 4, true]], first, 2], 'an old turn stays what it was, and the new one is counted beside it')
}
was.done('validate-marketing-late')
