// Local PostgreSQL regression for 20261231040000 (2026-12-31 — the user, of a task: "i need to have a setting for me to set task pic, then the pic can be more than one"; "PIC 不需要负责其中一个
// subtask … like person in charge"). Who is in charge of a task: who may say so, who hears of it, what the pages are told, that they may nudge, a recurring task's for every run, Replace Person,
// and a task made with them. What was there before stands as it was. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. What its days are:
// validate-marketing-day-kind.mjs. No live I/O.
import { MAKER, MANAGER, marketingDb, S, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261231040000_marketing_in_charge_and_day_kind.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
const js = v => JSON.stringify(v)
const no = async (user, text, params, pattern, what, actions = MANAGER) => { await as(user, actions); await refuses(text, params, pattern, what) }

// ── From production's bodies, and nothing else moves ────────────────────────────────────────────────────────────────
const text = await sql(MIG)
const named = [...text.slice(0, text.indexOf('\nBEGIN;')).matchAll(/(mkt_\w+)[^\n]*?([0-9a-f]{32})/g)].flatMap(([line]) => [...line.matchAll(/(mkt_\w+)(?:\([^)]*\))?\s+([0-9a-f]{32})/g)].map(([, fn, md5]) => [fn, md5]))
const bodies = () => peek(`SELECT p.oid::regprocedure::text AS f, p.proname AS fn, md5(replace(p.prosrc, chr(13), '')) AS md5, p.proacl::text AS acl FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY 1`)
const before = await bodies()
check(named.length, 17, 'seventeen of production’s functions are named')
check(named.map(([fn]) => [fn, before.filter(b => b.fn === fn).map(b => b.md5)]), named.map(([fn, md5]) => [fn, [md5]]), '…each as production has it')
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
await as(U.josiah, MANAGER)
const older = await one(`SELECT public.mkt_task_make($1, 'quick', 'There before', 'social', '', $2::jsonb)`, [CAR, js([{ name: 'Post', who: S.mei, sla: 2 }])])
await asSystem()
await m.run(MIG)
const after = await bodies()
await m.run(MIG)
check(await bodies(), after, 'run again: nothing')
const was = new Map(before.map(b => [b.f, b]))
check(after.filter(a => was.get(a.f)?.md5 !== a.md5).map(a => a.fn).sort(), [...named.map(([fn]) => fn), 'mkt_held_next', 'mkt_in_charge_set', 'mkt_own_day', 'mkt_shift_days', 'mkt_stage_dates', 'mkt_task_in_charge'].sort(), 'those, six of its own, and nothing else')
check(before.filter(b => !after.some(a => a.f === b.f)).map(b => b.fn).sort(), ['mkt_task_create', 'mkt_task_from_template', 'mkt_task_make'], '…three of them with one argument more: no second one beside it')
check(after.filter(a => was.has(a.f) && was.get(a.f).acl !== a.acl).map(a => a.f), [], 'who may call them is as it was')
const may = role => peek(`SELECT p.proname AS fn FROM pg_proc p WHERE p.proname IN ('mkt_task_in_charge', 'mkt_in_charge_set', 'mkt_task_make', 'mkt_task_create', 'mkt_task_from_template', 'mkt_shift_days') AND has_function_privilege($1, p.oid, 'EXECUTE') ORDER BY 1`, [role]).then(r => r.map(x => x.fn))
check(await may('anon'), [], 'nobody without a sign-in')
check(await may('authenticated'), ['mkt_task_create', 'mkt_task_from_template', 'mkt_task_in_charge', 'mkt_task_make'], 'a sign-in: the ones that ask who it is')
check((await peek(`SELECT in_charge, every_day FROM public.mkt_projects WHERE id = $1`, [older.id]))[0], { in_charge: [], every_day: false }, 'a task there before: nobody in charge, working days')

// ── What it takes ───────────────────────────────────────────────────────────────────────────────────────────────────
const SET = `SELECT public.mkt_task_in_charge($1, $2::uuid[])`
const set = async (p, people, user = U.josiah, actions = MANAGER) => { await as(user, actions); await one(SET, [p, people]) }
const inCharge = p => peek1(`SELECT in_charge FROM public.mkt_projects WHERE id = $1`, [p])
const told = user => peek(`SELECT title, body, ref_id, data ->> 'type' AS type FROM public.app_notifications WHERE user_id = $1 AND title LIKE 'You''re in charge%' ORDER BY created_at, id`, [user])
const lines = (p, action = 'in charge') => peek(`SELECT actor_name AS who, from_to, data FROM public.mkt_events WHERE project_id = $1 AND action = $2 ORDER BY id`, [p, action])
const make = async (title, stages, { kind = 'quick', recur = null, more = null, draft = null, user = U.josiah, actions = MANAGER } = {}) => {
  await as(user, actions)
  return one(`SELECT public.mkt_task_make($1, $2, $3, 'social', '', $4::jsonb, $5::jsonb, p_draft => $6, p_more => $7::jsonb)`, [CAR, kind, title, js(stages), recur && js(recur), draft, more && js(more)])
}
const three = [{ name: 'Copy', who: S.mei, sla: 1 }, { name: 'Design', who: S.ali, sla: 2, appr: [S.josiah] }, { name: 'Post', who: S.mei, sla: 1 }]
const t = await make('Year-end reel', three)
const trackOf = p => peek1(`SELECT track_id FROM public.mkt_projects WHERE id = $1`, [p])

await set(t.id, [S.siti, S.kai])
check(await inCharge(t.id), [S.siti, S.kai], 'two people, neither with a stage of it, in the order they were picked — one without a login')
check(await told(U.siti), [{ title: 'You\'re in charge of "Year-end reel"', body: await trackOf(t.id), ref_id: t.id, type: 'task' }], 'whoever is new hears of it, once')
check((await lines(t.id)).map(e => [e.who, e.from_to, e.data]), [['SIA', 'Siti, Kai', { was: [], people: [S.siti, S.kai] }]], 'a line on the trail')
await set(t.id, [S.siti, S.kai])
check([(await lines(t.id)).length, (await told(U.siti)).length], [1, 1], 'the same again: nothing')
await set(t.id, [S.kai, S.siti, S.ali, S.siti])
check(await inCharge(t.id), [S.kai, S.siti, S.ali], 'each once')
check([(await told(U.siti)).length, (await told(U.ali)).length], [1, 1], '…only the new one is told')
await set(t.id, [S.siti, S.josiah])
check([await inCharge(t.id), (await told(U.josiah)).length, (await lines(t.id)).at(-1).data.was], [[S.siti, S.josiah], 0, [S.kai, S.siti, S.ali]], 'oneself is never told; who it was is kept')
await set(t.id, [])
check([await inCharge(t.id), (await lines(t.id)).at(-1).from_to], [[], null], 'nobody again')
await set(t.id, null)
check(await inCharge(t.id), [], '…however that is said')

await no(U.josiah, SET, [t.id, [S.siti, S.lee]], /not on Marketing's team/, 'somebody of Finance is not to choose')
await no(U.josiah, SET, [t.id, Array.from({ length: 21 }, (_, i) => `00000000-0000-4000-8000-${String(700 + i).padStart(12, '0')}`)], /At most 20/, 'twenty at the most')
check(await inCharge(t.id), [], '…refused, nothing is kept')

// Who may: whoever opened it, or a manager.
await no(U.ali, SET, [t.id, [S.siti]], /Only whoever opened the task/, 'somebody else with a stage of it', STAFF)
await no(U.mei, SET, [t.id, [S.siti]], /cannot change tasks/, 'whoever only looks', VIEW)
await no(null, SET, [t.id, [S.siti]], /cannot change tasks/, 'nobody signed in', [])
const hers = await make('Mei’s own', [{ name: 'Post', who: S.ali, sla: 1 }], { user: U.mei, actions: MAKER })
await set(hers.id, [S.ali], U.mei, STAFF)
check(await inCharge(hers.id), [S.ali], 'whoever opened it')
await no(U.josiah, SET, ['00000000-0000-4000-8000-000000009999', [S.siti]], /not there/, 'no such task')
await peek(`UPDATE public.mkt_projects SET status = 'done', done_at = now() WHERE id = $1`, [hers.id])
await no(U.josiah, SET, [hers.id, [S.siti]], /closed/, 'a finished one stays as it was')
await peek(`UPDATE public.mkt_projects SET deleted_at = now() WHERE id = $1`, [older.id])
await no(U.josiah, SET, [older.id, [S.siti]], /not there/, 'nor one that is deleted')

// Somebody who leaves stays named; somebody who has left is not to pick.
await set(t.id, [S.siti, S.kai])
await peek(`UPDATE public.hr_staff_costs SET resignation_date = $2::date - 1 WHERE id = $1`, [S.kai, today])
await set(t.id, [S.siti, S.kai, S.ali])
check(await inCharge(t.id), [S.siti, S.kai, S.ali], 'whoever has left since stays in it as others are put beside them')
await as(U.mei, STAFF)
check((await one(`SELECT public.mkt_project($1)`, [t.id])).gone.map(p => [p.id, p.left !== undefined]), [[S.kai, true]], '…named on its page, as one who left')
check((await one(`SELECT public.mkt_board()`)).gone.map(p => p.id), [S.kai], '…and on the board')
await set(t.id, [S.siti, S.ali])
await no(U.josiah, SET, [t.id, [S.siti, S.kai]], /not on Marketing's team/, '…taken off, they are not put back')
await peek(`UPDATE public.hr_staff_costs SET resignation_date = NULL WHERE id = $1`, [S.kai])

// ── What the pages are told ─────────────────────────────────────────────────────────────────────────────────────────
const board = async () => { await as(U.mei, VIEW); return one(`SELECT public.mkt_board()`) }
const page = async p => { await as(U.mei, VIEW); return one(`SELECT public.mkt_project($1)`, [p]) }
check((await board()).projects.map(p => [p.title, p.inCharge, p.everyDay]).sort(), [['Mei’s own', [S.ali], null], ['Year-end reel', [S.siti, S.ali], null]], 'the board says who, and nothing of the days while they are working days')
check([(await page(t.id)).project.inCharge, (await page(t.id)).project.everyDay], [[S.siti, S.ali], null], 'so does the task’s page')
const plain = await make('Nobody in charge', three)
check([(await board()).projects.find(p => p.id === plain.id).inCharge, (await page(plain.id)).project.inCharge], [null, []], 'nobody: nothing')

// ── They may nudge whoever has it ───────────────────────────────────────────────────────────────────────────────────
const nudge = async (user, p) => { await as(user, STAFF); return one(`SELECT public.mkt_nudge($1)`, [p]) }
await no(U.siti, `SELECT public.mkt_nudge($1)`, [plain.id], /Only whoever waits for it/, 'with no part in it, nobody nudges', STAFF)
check(await nudge(U.siti, t.id), { id: t.id, who: 'Mei', already: false }, 'in charge of it: they do')
await as(U.mei, STAFF)
await one(`SELECT public.mkt_stage_accept($1)`, [t.id])
const sub = (await one(`SELECT public.mkt_subtask_add($1, 'Cover', $2, $3::date)`, [t.id, S.josiah, today])).subtask
await no(U.lee, `SELECT public.mkt_subtask_nudge($1)`, [sub], /Only whoever waits for it/, 'a sub-task too: nobody else', STAFF)
await as(U.siti, STAFF)
check(await one(`SELECT public.mkt_subtask_nudge($1)`, [sub]), { id: t.id, who: 'SIA', already: false }, '…whoever is in charge of its task does')

// ── A recurring task: of every run ──────────────────────────────────────────────────────────────────────────────────
const weekly = await make('Weekly reel', [{ name: 'Post', who: S.mei, sla: 1 }], { kind: 'recurring', recur: { freq: 'daily', start: today, endMode: 'count', count: 4 } })
const runs = await peek(`SELECT id, run_no AS n FROM public.mkt_projects WHERE series_id = $1 ORDER BY run_no`, [weekly.id])
await set(runs[0].id, [S.siti])
check([await inCharge(weekly.id), await inCharge(runs[0].id)], [[S.siti], []], 'said on a run, it is its series’: kept there alone')
check([(await page(runs[0].id)).project.inCharge, (await page(runs[1].id)).project.inCharge, (await page(weekly.id)).project.inCharge], [[S.siti], [S.siti], [S.siti]], 'every run says so')
check((await board()).projects.filter(p => p.series === weekly.id || p.id === weekly.id).map(p => p.inCharge), (await board()).projects.filter(p => p.series === weekly.id || p.id === weekly.id).map(() => [S.siti]), '…on the board as well')
check((await told(U.siti)).at(-1).ref_id, weekly.id, 'told once, of the recurring task')
check(await nudge(U.siti, runs[0].id), { id: runs[0].id, who: 'Mei', already: false }, 'they may nudge on a run of it')
await peek(`UPDATE public.mkt_projects SET status = 'done', done_at = now() WHERE id = $1`, [runs[0].id])
await set(runs[0].id, [S.siti, S.ali])
check((await page(runs[1].id)).project.inCharge, [S.siti, S.ali], 'a run that is over does not close it')

// ── Replace Person: a place of theirs like any other ────────────────────────────────────────────────────────────────
await set(t.id, [S.siti, S.ali])
await set(plain.id, [S.siti])
await as(U.josiah, MANAGER)
const places = async who => (await one(`SELECT public.mkt_replace_places($1)`, [who])).places
check((await places(S.siti)).map(p => [p.role, p.grp, p.title, p.series]).sort(), [['charge', 'own', 'Nobody in charge', false], ['charge', 'own', 'Weekly reel', true], ['charge', 'own', 'Year-end reel', false]], 'three places, the finished run and the deleted task none')
const keys = (await places(S.siti)).map(p => p.key)
const done = await one(`SELECT public.mkt_replace_person($1, $2, $3::text[], 'On leave')`, [S.siti, S.ali, keys])
check([await inCharge(t.id), await inCharge(plain.id), await inCharge(weekly.id)], [[S.ali], [S.ali], [S.ali]], 'the other takes the place — once, where they were in it already')
check([done.done.length, done.done.filter(d => d.dupe).map(d => d.title).sort()], [3, ['Weekly reel', 'Year-end reel']], '…which is said')
check((await lines(t.id, 'replaced')).map(e => [e.from_to, e.data.role]), [['Siti → Ali', 'charge']], 'on the trail, as in charge')
check(await places(S.siti), [], 'none is left')

// ── Made with them ──────────────────────────────────────────────────────────────────────────────────────────────────
const draft = '00000000-0000-4000-8000-000000004410'
const both = await make('Made with two', three, { more: { inCharge: [S.siti, S.josiah] }, draft })
check([await inCharge(both.id), (await told(U.siti)).at(-1).ref_id, (await told(U.josiah)).length], [[S.siti, S.josiah], both.id, 0], 'New Task: two of them, whoever made it not told')
check(await make('Made with two', three, { more: { inCharge: [S.ali] }, draft }), { ...both, again: true }, 'asked again, it is the one that is made')
check(await inCharge(both.id), [S.siti, S.josiah], '…as it was made')
const series = await make('Made weekly', [{ name: 'Post', who: S.mei, sla: 1 }], { kind: 'recurring', recur: { freq: 'daily', start: today, endMode: 'count', count: 2 }, more: { inCharge: [S.siti] } })
check([await inCharge(series.id), (await page(series.open)).project.inCharge], [[S.siti], [S.siti]], 'a recurring one: its series, and so its runs')
const count = () => peek1(`SELECT count(*)::integer FROM public.mkt_projects`)
const n = await count()
await no(U.josiah, `SELECT public.mkt_task_make($1, 'quick', 'Refused', 'social', '', $2::jsonb, p_more => $3::jsonb)`, [CAR, js(three), js({ inCharge: [S.lee] })], /not on Marketing's team/, 'one who is not on the team')
check(await count(), n, '…makes no task')
check([await inCharge((await make('None', three, { more: {} })).id), await inCharge((await make('None', three, { more: { inCharge: [] } })).id)], [[], []], 'nobody named: nobody')

await asSystem()
m.done('in charge of a task')
process.exit(0)
