// Local PostgreSQL regression for 20261227200200 (2026-12-27 — Marketing View v2, second round: who has left). Whoever's last day is over
// is not on Marketing's team from the day after, by the office's clock: offered to nobody, handed nothing, told nothing — and what was theirs
// keeps their name, stands where a manager looks and is passed on. Tracking of the days they were here has them still, up to their last day;
// a last day to come changes nothing before it. And it says since when somebody has finished anything. What happens is done by the
// functions that do it, on a clock that is set. Marketing's migrations run in production's order (marketing-db.mjs). No live I/O.
import { clockOf, id, MANAGER, marketingDb, S, sql, STAFF, U } from './marketing-db.mjs'

const MIG = '20261227200200_marketing_who_has_left.sql'
const text = await sql(MIG)
const m = await marketingDb()
const { db, one, peek, peek1, as, check, refuses } = m

// ── From the bodies before it, and nothing else moves ───────────────────────────────────────────────────────────────
{
  const was = await marketingDb({ until: '20261227200199' })
  const is = await marketingDb({ until: '20261227200200' })
  const BODIES = `SELECT p.proname AS fn, md5(replace(p.prosrc, chr(13), '')) AS md5 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY p.oid::regprocedure::text`
  const [before, after] = [await was.peek(BODIES), await is.peek(BODIES)]
  const named = [...text.matchAll(/(mkt_\w+) +([0-9a-f]{32})/g)].map(([, fn, md5]) => [fn, md5])
  check(named.map(([fn]) => [fn, before.find(b => b.fn === fn)?.md5]), named, 'sixteen functions as the migrations before it left them')
  const old = new Set(before.map(b => b.fn + b.md5))
  check(after.filter(a => !old.has(a.fn + a.md5)).map(a => a.fn).sort(), [...named.map(([fn]) => fn), 'mkt_gone', 'mkt_has_left', 'mkt_left_since', 'mkt_left_tell', 'mkt_level_left', 'mkt_with_gone'].sort(), 'those, six of its own, and nothing else')
  const flat = s => s.replace(/\s+/g, ' ')
  const swaps = [...text.matchAll(/SELECT pg_temp\.swap_check\('public\.(\w+)\([^']*\)',\s*\$q\$([\s\S]*?)\$q\$,\s*\$q\$([\s\S]*?)\$q\$\);/g)]
  const left = []
  for (const [, fn, a, b] of swaps) {
    const body = flat(await is.peek1('SELECT prosrc FROM pg_proc WHERE proname = $1', [fn]))
    if (!body.includes(flat(b)) || (!flat(b).includes(flat(a)) && body.includes(flat(a)))) left.push(`${fn}: ${flat(a).slice(0, 80)}`)
  }
  check([swaps.length === text.match(/SELECT pg_temp\.swap_check\(/g).length, left], [true, []], 'every one of its statements is there, and what it replaced is not')
  await is.run(MIG)
  check(await is.peek(BODIES), after, 'run again, nothing')
  for (const role of ['anon', 'authenticated']) {
    check(await is.peek(`SELECT p.proname AS fn FROM pg_proc p WHERE p.proname IN ('mkt_has_left', 'mkt_left_since', 'mkt_gone', 'mkt_with_gone', 'mkt_level_left', 'mkt_left_tell') AND has_function_privilege($1, p.oid, 'EXECUTE')`, [role]), [], `${role}: may ask none of them`)
  }
  await was.db.close()
  await is.db.close()
}

await db.exec(`
  ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS hire_date date;
  CREATE TABLE IF NOT EXISTS public.att_day_marks (staff_id uuid NOT NULL, day date NOT NULL, code text NOT NULL, note text, PRIMARY KEY (staff_id, day));
  CREATE TABLE IF NOT EXISTS public.att_day_overrides (day date PRIMARY KEY, code text NOT NULL, name text NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS public.att_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ref text, staff_id uuid NOT NULL, kind text NOT NULL, leave_code text, date_from date, date_to date,
    days numeric(6,2), reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending');
  CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid, function_key text, action text, scope text);
  ALTER TABLE public.app_notifications ADD COLUMN IF NOT EXISTS pushed_at timestamptz;
  -- A manager is whoever holds Marketing · Manage by their title's template: Josiah.
  INSERT INTO public.permission_templates (id, name) VALUES ('${id(401)}', 'Marketing · Manager'), ('${id(402)}', 'Marketing · Staff');
  INSERT INTO public.permission_template_grants (template_id, function_key, action) VALUES ('${id(401)}', 'marketing', 'manage'), ('${id(402)}', 'marketing', 'edit');
  UPDATE public.titles SET template_id = CASE WHEN name = 'MARKETING MANAGER' THEN '${id(401)}'::uuid ELSE '${id(402)}'::uuid END;`)
const at = await clockOf(m)
const act = async (user, text, params = [], actions = MANAGER) => { await as(user, actions); return one(text, params) }
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const LOGIN = { [S.mei]: U.mei, [S.ali]: U.ali, [S.siti]: U.siti, [S.josiah]: U.josiah }
const stagesOf = list => JSON.stringify(list.map(([name, who, sla, appr = [], more]) => ({ name, who, sla, appr, form: [{ label: 'Copy', type: 'Text' }], ...more })))
const quick = (title, list) => act(U.josiah, `SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [CAR, title, stagesOf(list)])
const nowAt = async t => (await peek(`SELECT s.idx, s.owner_staff AS who, s.status FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id AND p.cur = s.idx WHERE p.id = $1`, [t.id]))[0]
const hand = async t => {
  const { who, status } = await nowAt(t)
  if (status === 'todo') await act(LOGIN[who], `SELECT public.mkt_stage_accept($1)`, [t.id])
  await act(LOGIN[who], `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"x"}}')`, [t.id])
  await act(LOGIN[who], `SELECT public.mkt_stage_submit($1)`, [t.id])
}
const say = (t, yes, user = U.josiah) => act(user, `SELECT public.mkt_stage_decide($1, $2, 'Bigger')`, [t.id, yes])
const pass = (t, to, idx = 0) => act(U.josiah, `SELECT public.mkt_stage_reassign($1, $2, $3, 'Busy')`, [t.id, idx, to])
const board = () => act(U.mei, `SELECT public.mkt_board()`, [], STAFF)
const page = t => act(U.mei, `SELECT public.mkt_project($1)`, [t.id], STAFF)
const track = (from, to) => act(U.josiah, `SELECT public.mkt_tracking($1, $2)`, [from, to])
/** What reached somebody since it was last asked. */
const told = async user => {
  const rows = await peek(`SELECT title FROM public.app_notifications WHERE user_id = $1 ORDER BY created_at, title`, [user])
  await peek(`DELETE FROM public.app_notifications`)
  return rows.map(r => r.title)
}
const team = async () => (await board()).team.map(p => p.first)
const leaves = (who, day) => peek(`UPDATE public.hr_staff_costs SET resignation_date = $2 WHERE id = $1`, [who, day])

// ── Here until their last day is over, by the office's clock ────────────────────────────────────────────────────────
await at('2026-12-14 09:00')
const ALL = ['Ali', 'Kai', 'Mei', 'SIA', 'Siti']
check(await team(), ALL, 'five of them')
await leaves(S.siti, '2026-12-21')
const tag = await quick('Price tags', [['Design', S.siti, 3, [S.josiah]], ['Print', S.ali, 1]])
check([await team(), await told(U.siti)], [ALL, ['You\'re on quick task "Price tags"']], 'a last day to come: there, and given work, as before')
await at('2026-12-21 23:59')
const last = await quick('On her last day', [['Design', S.siti, 1]])
check([await team(), (await told(U.siti)).length], [ALL, 1], 'on her last day as well, to its last minute')
await act(U.josiah, `SELECT public.mkt_nudge($1)`, [last.id])
check(await told(U.siti), ['SIA nudged you: Design'], '…and told')
await at('2026-12-22 00:00')
check(await team(), ALL.filter(n => n !== 'Siti'), 'from midnight she is not on the team')
await as(U.josiah, MANAGER)
const REFUSED = /team|roster/i
const mine = await quick('Banner', [['Design', S.ali, 2], ['Print', S.mei, 1]])
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_task_create($1, 'quick', 'Another', 'social', 'A brief', $2::jsonb, NULL)`, [CAR, stagesOf([['Design', S.siti, 1]])], REFUSED, 'no task for her')
await refuses(`SELECT public.mkt_stage_reassign($1, 0, $2, 'Busy')`, [mine.id, S.siti], REFUSED, 'none passed on to her')
await refuses(`SELECT public.mkt_approver_reassign($1, 0, 0, $2, $3, 'Busy')`, [tag.id, S.josiah, S.siti], REFUSED, 'no yes to give')
await peek(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [mine.id])
await act(U.ali, `SELECT public.mkt_stage_accept($1)`, [mine.id], STAFF)
await as(U.ali, STAFF)
await refuses(`SELECT public.mkt_subtask_add($1, 'Crop', $2, '2026-12-23')`, [mine.id, S.siti], REFUSED, 'no sub-task')
check((await act(U.mei, `SELECT public.mkt_search('Siti')`, [], STAFF)).people, [], 'nor found')
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_replace_person($1, $2, ARRAY[$3], 'On leave')`, [S.ali, S.siti, `st:${mine.id}:0:owner`], REFUSED, 'nor put in somebody’s place')
// Another department's person was on no team; and a record HR closed without a last day is out as it was.
await leaves(S.siti, null)
check(await team(), ALL, 'no last day: there')
await peek(`UPDATE public.hr_staff_costs SET status = 'inactive' WHERE id = $1`, [S.siti])
check([await team(), (await board()).gone.map(g => [g.first, g.left])], [ALL.filter(n => n !== 'Siti'), [['Siti', '']]], 'a record closed: gone, nobody wrote down since when')
await peek(`UPDATE public.hr_staff_costs SET status = 'active' WHERE id = $1`, [S.siti])
await leaves(S.siti, '2026-12-21')

// ── What was hers keeps her name, and what is hers still is passed on ───────────────────────────────────────────────
await at('2026-12-22 09:00')
const gone = g => g.map(x => [x.id, x.first, x.full, x.title, x.user, x.left])
const SITI = [S.siti, 'Siti', 'SITI AMINAH', 'GRAPHIC DESIGNER', U.siti, '2026-12-21']
check([gone((await board()).gone), (await board()).stages.filter(s => s.owner === S.siti).length], [[SITI], 2], 'the board: her stages, and who she was')
check([gone((await page(tag)).gone), (await page(mine)).gone], [[SITI], []], 'a task’s page: whoever is named on it, and nobody else')
// Moved to another department: on no team, and at work.
await peek(`UPDATE public.hr_staff_costs SET department_id = $2 WHERE id = $1`, [S.mei, id(202)])
check(gone((await page(mine)).gone), [[S.mei, 'Mei', 'MEI LING TAN', 'VIDEOGRAPHER', U.mei, undefined]], 'somebody in another department by now: named, and they have not left')
await peek(`UPDATE public.hr_staff_costs SET department_id = $2 WHERE id = $1`, [S.mei, id(201)])
let r = await track('2026-12-22', '2026-12-31')
const job = t => r.jobs.find(j => j.code === t.track)
check([job(tag).who, r.others, r.left, r.people.map(p => p.first)], [S.siti, { [S.siti]: 'Siti' }, { [S.siti]: '2026-12-21' }, ALL.filter(n => n !== 'Siti')], 'Tracking: her job is there, and that she has left — she is not')
check((await act(U.josiah, `SELECT public.mkt_replace_people()`)).filter(p => p.id === S.siti).map(p => p.places), [2], 'Replace Person still finds her places')
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_nudge($1)`, [tag.id], /Siti has left\. Pass it on instead\./, 'nobody to nudge')
await told(U.josiah)
await pass(tag, S.ali)
await pass(last, S.mei)
r = await track('2026-12-22', '2026-12-31')
check([job(tag).who, r.others, gone((await page(tag)).gone), (await told(U.siti))], [S.ali, {}, [SITI], []], 'passed on: Ali’s; she hears nothing, and its trail keeps who had it')

// ── Told nothing ────────────────────────────────────────────────────────────────────────────────────────────────────
await at('2026-12-14 09:00')
const road = await quick('Raya reel', [['Script', S.ali, 1], ['Edit', S.siti, 1, [S.josiah]], ['Post', S.mei, 1]])
const yes = await quick('Lazada banner', [['Design', S.mei, 1, [S.siti]]])
const either = await quick('Shopee banner', [['Design', S.mei, 1, [{ ids: [S.siti, S.josiah], rule: 'any' }]]])
const small = await quick('Boards', [['Design', S.ali, 6]])
await peek(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [small.id])
await act(U.ali, `SELECT public.mkt_stage_accept($1)`, [small.id], STAFF)
const cut = await act(U.ali, `SELECT public.mkt_subtask_add($1, 'Cut-outs', $2, '2026-12-16')`, [small.id, S.siti], STAFF)
await at('2026-12-22 09:30')
await told(U.siti)
for (const t of [road, yes, either]) await hand(t)
const rang = async () => {
  const rows = await peek(`SELECT u.name AS who, n.title, n.ref_id AS at, n.data ->> 'type' AS type FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id ORDER BY n.created_at, n.title, u.name`)
  await peek('DELETE FROM public.app_notifications')
  return rows.map(n => `${n.who}: ${n.title}`)
}
check(await rang(), ['Sia Josiah: Siti has left. Pass on Edit', 'Sia Josiah: Siti has left. Pick who approves Design', 'Sia Josiah: Mei submitted Design v1 for your approval'],
  'a stage that opens for her, a yes only she can give: she hears nothing, a manager does at once; where somebody else may say yes, only they are asked')
await act(U.mei, `SELECT public.mkt_nudge($1)`, [either.id], STAFF)
check([await told(U.josiah), (await track('2026-12-22', '2026-12-31')).jobs.find(j => j.code === either.track).waits], [['Mei nudged you: Design'], [S.siti, S.josiah]], 'of several who may say yes, whoever is still here is nudged')
await act(U.ali, `SELECT public.mkt_talk_say($1, $2, $3, 'Whose is it now?', $4)`.replace('$4)', `$4, '{"part":"top"}')`), [road.track, id(9001), id(9002), [S.siti]], STAFF)
check([await told(U.siti), await peek1(`SELECT mentions FROM public.mkt_thread_says WHERE id = $1`, [id(9002)])], [[], []], 'named in a comment on what is hers: nothing, and nobody is named')
await as(U.ali, MANAGER)
await refuses(`SELECT public.mkt_subtask_nudge($1)`, [cut.subtask], /Siti has left\. Pass it on instead\./, 'nor nudged for a sub-task')
check(gone((await page(small)).gone), [SITI], '…which stands with her name')
await act(U.ali, `SELECT public.mkt_subtask_change($1, $2)`, [cut.subtask, S.mei], STAFF)
check([await told(U.siti), (await page(small)).subtasks.map(x => x.assignee)], [[], [S.mei]], '…until it is passed on')
// Overdue: whoever has it hears nothing, the managers what it wants.
const sweep = async when => {
  await at(when)
  await peek(`DELETE FROM public.app_notifications`)
  await peek(`SELECT public.mkt_overdue_sweep($1::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`, [when])
  return (await peek(`SELECT u.name AS who, n.title, n.body FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id ORDER BY n.body, u.name`)).map(n => `${n.who}: ${n.title} · ${n.body.split(' · ').at(-1)}`)
}
await peek(`UPDATE public.mkt_projects SET overdue = '{"days": 1, "notify": ["doer"], "action": "remind", "repeat": true}' WHERE id = ANY ($1)`, [[road.id, yes.id, either.id]])
await peek(`UPDATE public.mkt_projects SET status = 'paused' WHERE NOT (id = ANY ($1))`, [[road.id, yes.id, either.id]])
check(await sweep('2026-12-24 09:30'), ['Sia Josiah: ⏰ Edit is 1d overdue · Siti has left · Raya reel', 'Sia Josiah: ⏰ Design is 1d overdue · Siti has left · Lazada banner', 'Sia Josiah: ⏰ Design is 1d overdue · Shopee banner'],
  'hers to do, or to say yes to: a manager hears it, though its workflow tells only whoever has it; where somebody else may say yes, they do')
check(await peek1(`SELECT from_to FROM public.mkt_events WHERE project_id = $1 AND action = 'overdue'`, [road.id]), 'SIA', 'the trail says who was told')

// ── The managers hear it at once (review of #1384, 2 to 4) ──────────────────────────────────────────────────────────
await peek('DELETE FROM public.mkt_events')
await peek('DELETE FROM public.mkt_projects')
await at('2026-12-14 09:00')
{
  const both = await quick('Both say yes', [['Design', S.mei, 1, [{ ids: [S.siti, S.josiah], rule: 'all' }]]])
  const back = await quick('Sent back', [['Design', S.siti, 1, [S.josiah]]])
  const his = await quick('His own press', [['Copy', S.josiah, 1], ['Design', S.siti, 1]])
  const cell = await quick('A cell of her own', [['Copy', S.ali, 1], ['Design', S.siti, 1]])
  await hand(back)
  await at('2026-12-22 09:00')
  await rang()
  await hand(both)
  check(await rang(), ['Sia Josiah: Mei submitted Design v1 for your approval', 'Sia Josiah: Siti has left. Pick who approves Design'], 'both have to say yes, and one has left')
  await say(back, false)
  check(await rang(), ['Sia Josiah: Siti has left. Pass on Design'], 'sent back to her: whoever sent it back hears that nobody has it')
  await hand(his)
  check(await rang(), ['Sia Josiah: Siti has left. Pass on Design'], 'handed on by the manager himself: he is told as well, for he cannot know')
  // By cells, not by a title: Mei holds Manage by one of her own, Josiah's is taken off.
  await peek(`INSERT INTO public.user_permission_cells VALUES ($1, 'marketing', 'manage', 'all'), ($2, 'marketing', 'manage', NULL)`, [U.mei, U.josiah])
  await hand(cell)
  check(await rang(), ['Mei: Siti has left. Pass on Design'], 'a manager is whoever holds Marketing · Manage')
  await peek('DELETE FROM public.user_permission_cells')
}

// Picked by whoever has the stage before: of those still here; with nobody left, the work goes on and a manager picks.
{
  const list = async (title, cands) => {
    const t = await quick(title, [['Copy', S.mei, 1], ['Design', S.ali, 2]])
    await peek(`UPDATE public.mkt_stages SET mode = 'prev', owner_staff = NULL, cands = $2 WHERE project_id = $1 AND idx = 1`, [t.id, cands])
    await act(U.mei, `SELECT public.mkt_stage_accept($1)`, [t.id], STAFF)
    await act(U.mei, `SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"x"}}')`, [t.id], STAFF)
    return t
  }
  const submit = `SELECT public.mkt_stage_submit($1, $2)`
  const [some, none] = [await list('Siti or Ali', [S.siti, S.ali]), await list('Siti alone', [S.siti])]
  await rang()
  await as(U.mei, STAFF)
  await refuses(submit, [some.id, S.siti], /Siti is not on Marketing's team now\. Pick somebody else for Design\./, 'picked from a page left open since: refused')
  await refuses(submit, [some.id, null], /Pick who takes Design next\./, 'nobody picked, and somebody is there')
  await refuses(submit, [some.id, S.josiah], /Pick who takes Design next\./, 'nor somebody who is not on the list')
  await act(U.mei, submit, [some.id, S.ali], STAFF)
  check([(await nowAt(some)).who, await rang()], [S.ali, ['Ali: Your turn: Design, due 25 Dec']], 'whoever is still here')
  await act(U.mei, submit, [none.id, null], STAFF)
  check([await nowAt(none), await rang()], [{ idx: 1, who: null, status: 'todo' }, ['Sia Josiah: Nobody to pass Design to. Pick who takes it']], 'nobody left of the list: handed in all the same, and the managers are asked for somebody')
  check([(await board()).stages.find(s => s.project === none.id && s.idx === 1).owner, (await page(none)).stages[1].owner, (await track('2026-12-22', '2026-12-31')).jobs.find(j => j.code === none.track).who], [null, null, null], 'the pages show nobody')
  await pass(none, S.ali, 1)
  check([await nowAt(none), await peek1(`SELECT day_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = 1`, [none.id]), (await rang())], [{ idx: 1, who: S.ali, status: 'todo' }, '2026-12-25', ['Ali: Your turn: Design, due 25 Dec']], 'given to Ali: his, by the plan’s day')

  // The second look at #1384, 5: whoever takes the next stage says yes to this one, and there is nobody: it was done at once, approved by nobody.
  const both = await list('Siti says yes too', [S.siti])
  await peek(`UPDATE public.mkt_stages SET appr = '[{"ids":["next"],"rule":"any"}]' WHERE project_id = $1 AND idx = 0`, [both.id])
  await rang()
  await as(U.mei, STAFF)
  await refuses(submit, [both.id, null], /A manager picks who takes Design first: they approve Copy too\./, 'nobody left to take it, who also says yes: it waits for a manager')
  check([await nowAt(both), await rang()], [{ idx: 0, who: S.mei, status: 'accepted' }, []], '…and stands where it stood')
  await pass(both, S.ali, 1)
  await rang()
  await act(U.mei, submit, [both.id, null], STAFF)
  check([await nowAt(both), await rang()], [{ idx: 0, who: S.mei, status: 'review' }, ['Ali: Mei submitted Copy v1 for your approval']], 'picked: handed in, to whoever takes it')

  // …4: nobody has it, and its workflow reminds only whoever does: the managers hear that it is late.
  const alone = await list('Nobody has it', [S.siti])
  await peek(`UPDATE public.mkt_projects SET overdue = '{"days": 1, "notify": ["doer"], "action": "remind", "repeat": true}' WHERE id = $1`, [alone.id])
  await act(U.mei, submit, [alone.id, null], STAFF)
  await peek(`UPDATE public.mkt_projects SET status = 'paused' WHERE id <> $1`, [alone.id])
  check([await sweep('2026-12-24 09:30'), (await sweep('2026-12-29 09:30')).map(n => n.replace(/\d+d/, 'days'))], [[], ['Sia Josiah: ⏰ Design is days overdue · nobody has it · Nobody has it']], 'late, and nobody’s: the managers')
  await at('2026-12-22 09:00')
  await rang()
}

// …2: a sub-task sent back to somebody who has left, or handed to them to look at, rang nobody, ever.
{
  await leaves(S.siti, null)
  await at('2026-12-14 09:00')
  const sub = async (title, owner, who) => {
    const t = await quick(title, [['Design', owner, 6]])
    await peek(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [t.id])
    await act(LOGIN[owner], `SELECT public.mkt_stage_accept($1)`, [t.id], STAFF)
    return (await act(LOGIN[owner], `SELECT public.mkt_subtask_add($1, $2, $3, '2026-12-22')`, [t.id, `Crop for ${title}`, who], STAFF)).subtask
  }
  const deliver = async (who, of) => {
    await act(LOGIN[who], `SELECT public.mkt_subtask_take($1)`, [of], STAFF)
    await peek(`UPDATE public.mkt_subtasks SET work = '{"notes":"done"}' WHERE id = $1`, [of])
    await act(LOGIN[who], `SELECT public.mkt_subtask_deliver($1)`, [of], STAFF)
  }
  const [back, fine, look] = [await sub('Back', S.ali, S.siti), await sub('Fine', S.ali, S.siti), await sub('Look', S.siti, S.ali)]
  await deliver(S.siti, back)
  await deliver(S.siti, fine)
  await leaves(S.siti, '2026-12-21')
  await at('2026-12-22 09:00')
  await rang()
  await act(U.ali, `SELECT public.mkt_subtask_review($1, false, 'Bigger')`, [back], STAFF)
  check(await rang(), ['Sia Josiah: Siti has left. Pass on Crop for Back'], 'sent back to her: the managers, at once')
  await act(U.ali, `SELECT public.mkt_subtask_review($1, true)`, [fine], STAFF)
  check(await rang(), [], 'said yes to: it is done, and nobody has to take it')
  await deliver(S.ali, look)
  check(await rang(), ['Sia Josiah: Siti has left. Pass on Design'], 'handed to her to look at: the stage is hers, and wants somebody else')
}

// A recurring task that goes on making runs for somebody who has left: once, on the series.
{
  await peek('DELETE FROM public.mkt_events')
  await peek('DELETE FROM public.mkt_projects')
  await at('2026-12-14 08:30')
  const weekly = (title, stages) => act(U.josiah, `SELECT public.mkt_task_create($1, 'recurring', $2, 'social', 'A brief', $3::jsonb, $4::jsonb)`, [CAR, title, stagesOf(stages), JSON.stringify({ freq: 'weekly', days: [1], start: '2026-12-14', endMode: 'never' })])
  const reel = await weekly('Weekly reel', [['Edit', S.siti, 2]])
  await weekly('Ali’s own', [['Edit', S.ali, 2]])
  await rang()
  const runs = () => peek1(`SELECT count(*)::int FROM public.mkt_projects WHERE series_id = $1`, [reel.id])
  const made = await runs()
  const sweeps = async when => { await at(when); await peek(`SELECT public.mkt_overdue_sweep($1::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`, [when]); return (await rang()).filter(n => n.includes('Replace')) }
  await at('2026-12-21 09:30')
  check((await sweeps('2026-12-21 09:30')), [], 'on her last day, a run of hers opens: nothing to say')
  const SAYS = ['Sia Josiah: Siti has left. Replace them in Weekly reel']
  // Read, not emptied: what was said once is known by its notice.
  await at('2026-12-28 09:30')
  await peek(`SELECT public.mkt_overdue_sweep('2026-12-28 09:30'::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`)
  const said = () => peek(`SELECT u.name || ': ' || n.title AS says, n.ref_id AS at FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id WHERE n.title LIKE '%Replace%'`)
  check(await said(), [{ says: SAYS[0], at: reel.id }], 'the first run of hers that opens after it: the managers, on the series')
  await peek(`SELECT public.mkt_overdue_sweep('2027-01-04 09:30'::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`)
  await at('2027-01-18 09:30')
  await act(U.ali, `SELECT public.mkt_board()`, [], STAFF)
  await peek('SELECT public.mkt_top_up_due()')
  check([await runs() > made, (await said()).length], [true, 1], 'more runs opened, and more were made: said once')
  await rang()
  await at('2027-02-15 09:30')
  await peek('SELECT public.mkt_top_up_due()')
  check((await said()).map(n => n.says), SAYS, 'made for her, where nobody had heard of it: said when they are made, once for all of them')
}

// ── Tracking of the days she was here ───────────────────────────────────────────────────────────────────────────────
await peek(`DELETE FROM public.mkt_events`)
await peek(`DELETE FROM public.mkt_projects`)
await peek(`INSERT INTO public.att_requests (staff_id, kind, date_from, date_to, days, status) VALUES ($1, 'leave', '2026-12-17', '2026-12-18', 2, 'approved')`, [S.siti])
await at('2026-12-07 09:00')
const [one1, two, after] = [await quick('One', [['Design', S.siti, 2]]), await quick('Two', [['Design', S.siti, 3]]), await quick('After', [['Design', S.siti, 1, [S.josiah]]])]
await quick('Ali’s', [['Design', S.ali, 1]])
await at('2026-12-09 15:00')
await hand(one1)
await at('2026-12-21 15:00')
await hand(two)
await hand(after)
await at('2026-12-28 10:00')
await say(after, true)
const figures = (x, who = S.siti) => x.spans[0][who]?.map(Number)
const row = (x, who = 'Siti') => x.people.filter(p => p.first === who).map(p => [p.login, x.began[p.id], p.left])
r = await track('2026-12-07', '2026-12-28')
// The 7th to the 21st: eleven weekdays, two of them on leave.
check([row(r), figures(r)], [[[false, '2026-12-09', '2026-12-21']], [5, 9, 2, 2, 1, 0, 0, 2]], 'there with her figures, up to her last day; what was said yes to after it is nobody’s')
check([row(await track('2026-12-07', '2026-12-11')), figures(await track('2026-12-07', '2026-12-11'))], [[[false, '2026-12-09', '2026-12-21']], [2, 5, 0, 1, 1, 0, 0, 1]], 'a week when she was here, as it was')
check([row(await track('2026-12-22', '2026-12-28')), row(await track('2026-12-16', '2026-12-18')), row(await track('2026-12-07', '2026-12-28'), 'Ali')], [[], [], [[true, undefined, undefined]]],
  'days after it: not there; nor where she had nothing in them; and who has finished nothing yet, says so')
// The team's figures of those days are what they were: hers are in them, whoever the page has a row of.
const { spans: [, was], began, people } = await act(U.josiah, `SELECT public.mkt_tracking('2026-12-22', '2026-12-28', NULL, '[{"from":"2026-12-07","to":"2026-12-11"}]')`)
check([was[S.siti].map(Number), began, people.some(p => p.id === S.siti)], [[2, 5, 0, 1, 1, 0, 0, 1], { [S.siti]: '2026-12-09' }, false], 'the days before, beside those after it: her figures, and since when she had finished something')

// ── A last day to come: as before until then, and no working day after it ───────────────────────────────────────────
await leaves(S.siti, null)
await leaves(S.ali, '2026-12-31')
await at('2026-12-28 10:00')
await quick('To the end', [['Design', S.ali, 2], ['Print', S.ali, 4]])
r = await track('2026-12-07', '2026-12-28')
const load = Object.fromEntries(r.load.filter(l => l.who === S.ali && l.name === 'To the end').map(l => [l.stage, l.days.map(([d]) => d.slice(5))]))
check([row(r, 'Ali'), r.away.filter(a => a[0] === S.ali).length > 10, r.away.filter(a => a[0] === S.ali)[0][1], load.Design], [[[true, undefined, undefined]], true, '2027-01-01', ['12-28', '12-29', '12-30']], 'there, with a login; from the 1st on away')
check(load.Print.every(d => d <= '12-31'), true, 'nothing is spread over days when he is gone')

m.done('validate-marketing-left')
