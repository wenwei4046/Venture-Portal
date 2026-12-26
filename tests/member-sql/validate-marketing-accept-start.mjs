// Local PostgreSQL regression for 20261227010000 (2026-12-26 — Marketing View v2, the Work List and the Task page): a stage
// is accepted, then started; a sub-task has an ID of its own, is accepted and started, may be for one field of its stage,
// and its answer comes back into it; minutes have an ID; everything asked for is filled in before a stage is handed on.
// Marketing's migrations run in production's order (marketing-db.mjs) and what was open before this one is there when it
// comes; then it runs, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb({ until: '20261224190000' })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-26) ────────────────────────────────────
const PRODUCTION = {
  'mkt_advance(uuid)': '9b338cd4c496adb16122aab0caee9d54', 'mkt_board_rows(date,date)': 'c3ec2d03e41811759138f5b56ddc824b',
  'mkt_deliverable_plan(uuid,jsonb)': '752c25aca61dc02cdbd0574235e4d536', 'mkt_lib_unfiled(text)': '4b072a7e2e65b963b2b4cb19063cbe35',
  'mkt_minutes_list()': '6dd3ac72ef8710ca9add5fe495826d32', 'mkt_pic_may_read(text)': 'cc37ec79b8c105b5b8d3dd043d3f764c',
  'mkt_project_rows(text)': '635315da5154fcdfd2a2edf4ef564e13', 'mkt_shell()': '1f3a6e70be2a43f5f55159e82f1781e1',
  'mkt_stage_accept(uuid)': '69cfc43029b5335515b6da42de0def3f', 'mkt_stage_missing(jsonb,jsonb)': '71d7df9f1ce6fbe25d825da51dc2d8df',
  'mkt_stage_reassign(uuid,integer,uuid,text)': '437cb947cbc60fa9a1d7ba7817fc6c12', 'mkt_stage_save(uuid,jsonb)': 'ebb7f1f99b19e7eeb7f20cc7d79c69e9',
  'mkt_stage_submit(uuid,uuid)': '888d7aeab202798e626d2c4ba0a03925', 'mkt_stages_engine_v2()': '68de302339de790b4c6a3e0072cc3616',
  'mkt_subtask_add(uuid,text,uuid,date)': '1af096ea3a7611a403558f03d7506808', 'mkt_subtask_deliver(uuid,text,jsonb,jsonb)': '4358fb113871b5a50182105a611cf663',
  'mkt_subtask_remove(uuid)': 'c6f952ce4bd3cff390963c49894d26be', 'mkt_subtask_review(uuid,boolean,text)': '7ac887f160e569429a60cb19daed57f4',
}
for (const [fn, md5] of Object.entries(PRODUCTION)) {
  check(await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`]), md5, `${fn}: production's own`)
}

// ── What was open that day ──────────────────────────────────────────────────────────────────────────────────────────
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const create = async (title, stages, who = U.josiah, actions = MANAGER, extra = []) => {
  await as(who, actions)
  return one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL${extra.length ? ', NULL, $4::jsonb' : ''})`, [CAR, title, JSON.stringify(stages), ...extra])
}
const stage = (project, idx = 0) => peek(`SELECT status, accepted_at IS NOT NULL AS accepted, started_at IS NOT NULL AS started, owner_staff AS who
                                            FROM public.mkt_stages WHERE project_id = $1 AND idx = $2`, [project, idx]).then(r => r[0])
const old = await create('Open before', [{ name: 'Edit', who: S.mei, sla: 3, form: [{ label: 'Copy', type: 'Text' }] }, { name: 'Post', who: S.ali, sla: 1 }])
check((await peek('SELECT status FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx', [old.id])).map(x => x.status), ['accepted', 'planned'], 'before: accepted by itself (13 Nov)')
await asSystem()
await q(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [old.id])
await as(U.mei, STAFF)
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const oldSub = await one(`SELECT public.mkt_subtask_add($1, 'Cut-outs', $2, $3::date)`, [old.id, S.siti, today])
await as(U.siti, STAFF)
await one(`SELECT public.mkt_subtask_deliver($1, 'All five', '[{"url":"https://x.my/five"}]'::jsonb, '[]'::jsonb)`, [oldSub.subtask])

const MIG = '20261227010000_marketing_accept_start.sql'
await asSystem()
await m.run(MIG)
const openStages = () => peek(`SELECT idx, status, started_at = accepted_at AS begun FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx`, [old.id])
check(await openStages(), [{ idx: 0, status: 'accepted', begun: true }, { idx: 1, status: 'planned', begun: null }], 'a stage open that day counts as begun; one to come does not')
check((await peek(`SELECT code, field, accepted_at = created_at AS accepted, started_at = created_at AS started, work FROM public.mkt_subtasks WHERE id = $1`, [oldSub.subtask]))[0],
  { code: `${old.track}-S1`, field: null, accepted: true, started: true, work: { notes: 'All five', links: [{ url: 'https://x.my/five', label: '' }], vals: {}, files: [] } },
  'a sub-task there already: its ID, begun, what it sent is what it holds')

// ── Accept, then Start ──────────────────────────────────────────────────────────────────────────────────────────────
const t1 = await create('CNY reels', [
  { name: 'Script', who: S.mei, sla: 2, appr: [S.josiah], form: [{ label: 'Hook', type: 'Text' }, { label: 'Shot list', type: 'Table', cols: [{ name: 'Visual', type: 'Text' }, { name: 'Seconds', type: 'Number' }] }, { label: 'Script doc', type: 'File' }] },
  { name: 'Shoot', who: S.mei, sla: 1, form: [{ label: 'Music licensed', type: 'Checkbox' }] },
  { name: 'Post', who: S.ali, sla: 1, form: [{ label: 'Post link', type: 'Text' }] },
])
check(await stage(t1.id), { status: 'todo', accepted: false, started: false, who: S.mei }, 'another person’s first stage: Assigned')
await asSystem()
await m.run(MIG)
check(await stage(t1.id), { status: 'todo', accepted: false, started: false, who: S.mei }, 'run again: nothing changes, nothing is begun by it')
const accept = (user, p = t1.id, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_stage_accept($1)`, [p]))
const start = (user, p = t1.id, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_stage_start($1)`, [p]))
const save = (user, work, p = t1.id) => as(user, STAFF).then(() => one(`SELECT public.mkt_stage_save($1, $2::jsonb)`, [p, JSON.stringify(work)]))
const send = (user, p = t1.id) => as(user, STAFF).then(() => one(`SELECT public.mkt_stage_submit($1)`, [p]))
const trail = (p = t1.id) => peek(`SELECT action, stage_idx AS i, actor_name AS who, from_to, version, reason FROM public.mkt_events WHERE project_id = $1 ORDER BY id`, [p])
const lastWords = async (p = t1.id) => (await trail(p)).at(-1)
const no = async (user, text, params, pattern, what, actions = STAFF) => { await as(user, actions); await refuses(text, params, pattern, what) }

await no(U.mei, `SELECT public.mkt_stage_save($1, '{"notes":"x"}')`, [t1.id], /Accept the stage first/, 'nothing filled in before it is accepted')
await no(U.mei, `SELECT public.mkt_stage_submit($1)`, [t1.id], /with its approver now/, 'nor sent')
await no(U.ali, `SELECT public.mkt_stage_start($1)`, [t1.id], /This stage is not yours/, 'only its person starts it')
await no(U.mei, `SELECT public.mkt_stage_start($1)`, [t1.id], /not open to your account/, 'Marketing · Edit to start', VIEW)
await accept(U.mei)
check(await stage(t1.id), { status: 'accepted', accepted: true, started: false, who: S.mei }, 'accepted: Pending')
await start(U.mei)
check(await stage(t1.id), { status: 'accepted', accepted: true, started: true, who: S.mei }, 'started: On the way')
const at0 = await peek1(`SELECT started_at::text FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [t1.id])
await start(U.mei)
check(await peek1(`SELECT started_at::text FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [t1.id]), at0, 'started again: nothing happens')
check((await trail()).map(e => e.action), ['created', 'opened', 'accepted', 'started'], 'each once on the trail')

// ── Everything asked for is filled in ───────────────────────────────────────────────────────────────────────────────
let r = await save(U.mei, { vals: { Hook: 'Old sofa out, new sofa in.' } })
check(r.missing, ['Shot list', 'Script doc'], 'a quick task’s table is asked for as the rest')
r = await save(U.mei, { vals: { 'Shot list': [['', '']] } })
check(r.missing, ['Shot list', 'Script doc'], 'a table of empty cells is no answer')
r = await save(U.mei, { vals: { 'Shot list': [['Old sofa goes out', '8'], ['', '']] } })
check(r.missing, ['Script doc'], 'a row with something in it is')
await refuses(`SELECT public.mkt_stage_missing('{}', '{}')`, [], /permission denied/, 'its reckoning is nobody’s to call')
await asSystem()
const missing = (form, vals) => one(`SELECT public.mkt_stage_missing($1::jsonb, $2::jsonb)`, [JSON.stringify({ form }), JSON.stringify({ vals })])
const T = { label: 'T', type: 'Table', cols: [{ name: 'A' }, { name: 'B' }], rows: [['Opening', ''], ['Ending', '']] }
check([await missing([T], { T: { rows: [['Opening', 'door'], ['Ending', '']] } }), await missing([T], { T: { rows: [['Opening', 'door'], ['Ending', 'logo'], ['', '']] } })],
  [['T'], []], 'the rows it came with are filled in whole; the person’s own may stand empty')
check([await missing([{ label: 'OK?', type: 'Checkbox' }], {}), await missing([{ label: 'OK?', type: 'Checkbox' }], { 'OK?': false }), await missing([{ label: 'OK?', type: 'Checkbox' }], { 'OK?': true })],
  [['OK?'], [], []], 'No is an answer')

// Typed on a stage that is over by then: refused, never written on the next (26 Dec 2026 — found by the review, 27 Dec).
await no(U.mei, `SELECT public.mkt_stage_save($1, '{"notes":"late words","stage":1}')`, [t1.id], /That stage was handed on/, 'a save says which stage it was typed on')
await save(U.mei, { notes: 'x', stage: 0 })
await save(U.mei, { notes: '', stage: 0 })
check(Object.keys(await peek1(`SELECT work FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [t1.id])).sort(), ['files', 'links', 'notes', 'vals'], '…and nothing else of it is kept')

// ── A sub-task for one field ────────────────────────────────────────────────────────────────────────────────────────
const put = (name, size = 2048, type = 'application/pdf') => q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, $2)`, [name, JSON.stringify({ size, mimetype: type })])
const there = name => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])
const DRAFT = `stage/${id(5001)}/Script draft.pdf`, V1 = `subtask/${id(5002)}/Script v1.pdf`, V2 = `subtask/${id(5003)}/Script v2.pdf`
await as(U.mei, STAFF)
await put(DRAFT)
await save(U.mei, { files: [{ path: DRAFT, name: 'Script draft.pdf', field: 'Script doc' }] })
const due = await peek1(`SELECT due_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [t1.id])
const add = (user, title, who, day, field = null, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_subtask_add($1, $2, $3, $4::date, $5)`, [t1.id, title, who, day, field]))
const addNo = (title, who, day, field, pattern, what, user = U.mei) => no(user, `SELECT public.mkt_subtask_add($1, $2, $3, $4::date, $5)`, [t1.id, title, who, day, field], pattern, what)
await addNo('Script', S.siti, due, 'Nothing', /"Nothing" is not on this stage/, 'a field that is there')
await addNo('', S.siti, due, null, /Name the deliverable/, 'a part of its own has a name')
await addNo('x', S.mei, due, null, /somebody else/, 'never oneself')
await addNo('x', S.kai, due, null, /somebody else/, 'nor somebody without a login')
const sub = await add(U.mei, '', S.siti, due, 'Script doc')
check([sub.track, sub.code], [t1.track, `${t1.track}-S1`], 'its own ID')
const subRow = (s = sub.subtask) => peek(`SELECT code, title, field, ask, status, returns, work, delivery, accepted_at IS NOT NULL AS accepted, started_at IS NOT NULL AS started, assignee, due_on::text AS due
                                            FROM public.mkt_subtasks WHERE id = $1`, [s]).then(x => x[0])
let row = await subRow()
check([row.title, row.field, row.ask, row.status, row.accepted, row.started], ['Script doc', 'Script doc', { type: 'File', label: 'Script doc' }, 'todo', false, false],
  'named by the field, asking for the same thing, Assigned')
check([row.work.files.map(f => f.path), await peek1(`SELECT work -> 'files' FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [t1.id])], [[DRAFT], []], 'what was filled in goes along')
await addNo('', S.ali, due, 'Script doc', /"Script doc" is with somebody already/, 'one at a time')
const bell = async user => (await peek(`SELECT title, body, ref_kind, ref_id FROM public.app_notifications WHERE user_id = $1 ORDER BY created_at, id`, [user])).at(-1)
const dayWords = d => { const x = new Date(`${d}T00:00:00Z`); return `${x.getUTCDate()} ${x.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}` }
check(await bell(U.siti), { title: 'Mei gave you a sub-task: Script doc', body: `${t1.track}-S1 · CNY reels · due ${dayWords(due)}`, ref_kind: 'mkt_project', ref_id: `${t1.track}-S1` },
  'Siti is told, and it opens the sub-task')
await no(U.mei, `SELECT public.mkt_stage_submit($1)`, [t1.id], /Fill in Script doc/, 'the stage waits for it')

const take = (user, begin, s = sub.subtask, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_subtask_take($1, $2)`, [s, begin]))
const keep = (user, work, s = sub.subtask) => as(user, STAFF).then(() => one(`SELECT public.mkt_subtask_save($1, $2::jsonb)`, [s, JSON.stringify(work)]))
const deliver = (user, s = sub.subtask) => as(user, STAFF).then(() => one(`SELECT public.mkt_subtask_deliver($1)`, [s]))
const review = (user, yes, why = null, s = sub.subtask) => as(user, STAFF).then(() => one(`SELECT public.mkt_subtask_review($1, $2, $3)`, [s, yes, why]))
await no(U.ali, `SELECT public.mkt_subtask_take($1)`, [sub.subtask], /not yours/, 'only its person accepts it')
await no(U.siti, `SELECT public.mkt_subtask_take($1)`, [sub.subtask], /not open to your account/, 'Marketing · Edit', VIEW)
await no(U.siti, `SELECT public.mkt_subtask_save($1, '{"notes":"x"}')`, [sub.subtask], /Accept it first/, 'nothing filled in before')
await no(U.siti, `SELECT public.mkt_subtask_deliver($1)`, [sub.subtask], /Accept it first/, 'nor sent')
await take(U.siti, false)
row = await subRow()
check([row.status, row.accepted, row.started], ['working', true, false], 'accepted: Pending')
await take(U.siti, true)
check((await subRow()).started, true, 'started')
await as(U.siti, STAFF)
await put(V1)
await no(U.siti, `SELECT public.mkt_subtask_save($1, $2::jsonb)`, [sub.subtask, JSON.stringify({ files: [{ path: `stage/${id(5009)}/x.pdf`, field: 'Script doc' }] })], /has not arrived/, 'its files come under subtask/')
await keep(U.siti, { files: [{ path: V1, name: 'Script v1.pdf', field: 'Script doc' }] })
check([await there(DRAFT), await there(V1)], [0, 1], 'the draft taken off goes; its own stays')
await as(U.siti, STAFF)
check((await q(`DELETE FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1 RETURNING name`, [V1])).length, 0, 'a file it holds is filed before it is sent')
await no(U.mei, `SELECT public.mkt_subtask_review($1, true)`, [sub.subtask], /Nothing delivered/, 'nothing to review yet')
await deliver(U.siti)
row = await subRow()
check([row.status, row.delivery.v, row.delivery.files.map(f => f.name)], ['ready', 1, ['Script v1.pdf']], 'sent: version 1, whole')
await no(U.siti, `SELECT public.mkt_subtask_save($1, '{"notes":"x"}')`, [sub.subtask], /Sent already/, 'left alone while it is reviewed')
await no(U.siti, `SELECT public.mkt_subtask_review($1, true)`, [sub.subtask], /Only Script's owner/, 'whoever gave it says yes')
await no(U.mei, `SELECT public.mkt_subtask_review($1, false, ' ')`, [sub.subtask], /Say what needs to change/, 'a reason to send it back')
await review(U.mei, false, 'Shorter, please')
row = await subRow()
check([row.status, row.returns, (await bell(U.siti)).title, (await bell(U.siti)).body], ['revising', 1, 'Mei asked for changes: Script doc', '"Shorter, please"'], 'back, with the reason')
await as(U.siti, STAFF)
await put(V2)
await keep(U.siti, { files: [{ path: V2, name: 'Script v2.pdf', field: 'Script doc' }] })
check([await there(V1), await there(V2)], [1, 1], 'version 1 stays readable until version 2 is sent')
await deliver(U.siti)
check([await there(V1), await there(V2)], [0, 1], '…and goes with it')
await review(U.mei, true)
const work = () => peek1(`SELECT work FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [t1.id])
check([(await subRow()).status, (await work()).files.map(f => [f.path, f.field]), (await work()).vals.Hook], ['approved', [[V2, 'Script doc']], 'Old sofa out, new sofa in.'],
  'approved: its answer stands in the field, the rest untouched')
await asSystem()
check(await one(`SELECT public.mkt_lib_unfiled($1)`, [V2]), false, 'the file is the stage’s and the sub-task’s')

// ── A part of its own, passed on, moved, taken back ─────────────────────────────────────────────────────────────────
const free = await add(U.mei, ' Measure   the wall ', S.siti, today)
check([free.code, (await subRow(free.subtask)).title, (await subRow(free.subtask)).ask], [`${t1.track}-S2`, 'Measure the wall', null], 'the next number, one line, no field')
await take(U.siti, true, free.subtask)
check((await subRow(free.subtask)).status, 'working', 'Start accepts it too')
const change = (user, staff, day, was = null, s = free.subtask, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_subtask_change($1, $2, $3::date, $4::date)`, [s, staff, day, was]))
await no(U.siti, `SELECT public.mkt_subtask_change($1, $2)`, [free.subtask, S.ali], /Only Script's owner/, 'its person does not pass it on')
await change(U.mei, S.ali, null)
row = await subRow(free.subtask)
check([row.assignee, row.status, row.accepted, row.started], [S.ali, 'todo', false, false], 'passed on: the new person accepts it')
check([(await lastWords()).action, (await lastWords()).from_to], ['subtask reassigned', 'Siti → Ali'], 'on the trail')
await change(U.josiah, null, due, today, free.subtask, MANAGER)
check([(await subRow(free.subtask)).due, (await lastWords()).from_to], [due, `${dayWords(today)} → ${dayWords(due)}`], 'a manager moves its day')
await no(U.mei, `SELECT public.mkt_subtask_change($1, NULL, $2::date, $2::date)`, [free.subtask, today], /moved to .* meanwhile/, 'another day by now is refused')
await no(U.ali, `SELECT public.mkt_subtask_deliver($1)`, [free.subtask], /Accept it first/, 'Ali accepts first')
await take(U.ali, true, free.subtask)
await no(U.ali, `SELECT public.mkt_subtask_deliver($1)`, [free.subtask], /Fill in a note, a file or a link/, 'something to send')
await keep(U.ali, { notes: '6.0 m wide' }, free.subtask)
await no(U.ali, `SELECT public.mkt_subtask_remove($1)`, [free.subtask], /takes a subtask back/, 'its person does not take it back')
await as(U.mei, STAFF)
await one(`SELECT public.mkt_subtask_remove($1)`, [free.subtask])
check([await peek1(`SELECT count(*)::int FROM public.mkt_subtasks WHERE id = $1`, [free.subtask]), (await bell(U.ali)).title], [0, 'Mei took back a sub-task: Measure the wall'], 'taken back')
const text = await add(U.mei, 'Hook', S.siti, due, 'Hook')
check([text.code, (await work()).vals.Hook ?? null, (await subRow(text.subtask)).work.vals.Hook], [`${t1.track}-S3`, null, 'Old sofa out, new sofa in.'], 'a number is never given twice; what was typed goes along')
await take(U.siti, true, text.subtask)
await keep(U.siti, { vals: { Hook: 'Sofa out. Sofa in.', Other: 'x' } }, text.subtask)
await as(U.mei, STAFF)
await one(`SELECT public.mkt_subtask_remove($1)`, [text.subtask])
check([(await work()).vals.Hook, (await work()).vals.Other ?? null], ['Sofa out. Sofa in.', null], 'taken back: what stood in it stays in the field, and only that')

// ── From one state to the next ──────────────────────────────────────────────────────────────────────────────────────
await send(U.mei)
check([(await stage(t1.id)).status, (await stage(t1.id)).started], ['review', true], 'sent: waits for a yes')
await no(U.mei, `SELECT public.mkt_stage_start($1)`, [t1.id], /with its approver now/, 'nothing to start')
const decide = (user, yes, why = null, p = t1.id) => as(user, STAFF).then(() => one(`SELECT public.mkt_stage_decide($1, $2, $3)`, [p, yes, why]))
await decide(U.josiah, false, 'A stronger first line')
check([(await stage(t1.id)).status, (await stage(t1.id)).started], ['changes', true], 'sent back: still begun')
await start(U.mei)
check((await stage(t1.id)).status, 'changes', 'Start on one sent back changes nothing')
await send(U.mei)
await decide(U.josiah, true)
check(await stage(t1.id, 1), { status: 'accepted', accepted: true, started: true, who: S.mei }, 'the next stage is the same person’s: it begins at once')
await as(U.josiah, MANAGER)
const shoot = await peek1(`SELECT due_on::text FROM public.mkt_stages WHERE project_id = $1 AND idx = 1`, [t1.id])
const later = await peek1(`SELECT public.mkt_shift_work_days($1::date, 2)::text`, [shoot])
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_stage_move($1, 1, $2::date, $3::date)`, [t1.id, later, shoot])
await save(U.mei, { vals: { 'Music licensed': false } })
await send(U.mei)
check(await stage(t1.id, 2), { status: 'todo', accepted: false, started: false, who: S.ali }, 'another person’s is Assigned')
check((await bell(U.ali)).title.startsWith('Your turn: Post'), true, 'and Ali is told')
await start(U.ali)
check(await stage(t1.id, 2), { status: 'accepted', accepted: true, started: true, who: S.ali }, 'Start accepts it too')
await save(U.ali, { vals: { 'Post link': 'https://instagram.com/p/1' } })
await send(U.ali)
check(await peek1(`SELECT status FROM public.mkt_projects WHERE id = $1`, [t1.id]), 'done', 'the last one finished: Done')
check((await trail()).map(e => e.action), ['created', 'opened', 'accepted', 'started', 'subtask', 'subtask accepted', 'delivered', 'delivery returned', 'delivered', 'delivery approved',
  'subtask', 'subtask accepted', 'subtask reassigned', 'subtask moved', 'subtask accepted', 'subtask removed', 'subtask', 'subtask accepted', 'subtask removed',
  'submitted', 'changes', 'submitted', 'approved', 'opened', 'moved', 'completed', 'opened', 'accepted', 'started', 'completed', 'closed'], 'the records tell the story')

// ── A task for oneself; passing a stage on ──────────────────────────────────────────────────────────────────────────
const own = await create('Mine', [{ name: 'Draft', who: S.mei, sla: 1 }, { name: 'Check', who: S.ali, sla: 1 }], U.mei, MAKER)
check(await stage(own.id), { status: 'accepted', accepted: true, started: false, who: S.mei }, 'who makes a task for herself has accepted it')
await save(U.mei, { notes: 'x' }, own.id)
check((await stage(own.id)).started, true, 'filling it in is beginning')
const pass = (staff, idx = 0, user = U.josiah, p = own.id) => as(user, MANAGER).then(() => one(`SELECT public.mkt_stage_reassign($1, $2, $3, NULL)`, [p, idx, staff]))
await pass(S.ali)
check(await stage(own.id), { status: 'todo', accepted: false, started: false, who: S.ali }, 'passed on: the new person accepts it')
await pass(S.josiah)
check(await stage(own.id), { status: 'accepted', accepted: true, started: false, who: S.josiah }, 'taken for oneself: accepted')
await pass(S.siti, 1)
check(await stage(own.id, 1), { status: 'planned', accepted: false, started: false, who: S.siti }, 'one to come changes hands and stays to come')
await no(U.mei, `SELECT public.mkt_stage_reassign($1, 0, $2, NULL)`, [own.id, S.siti], /the manager's/, 'the manager’s, as before')

// Replace Person passes a sub-task on: accepted again unless it is sent; its day and what was filled in stay.
await as(U.josiah, MANAGER)
const handed = await one(`SELECT public.mkt_subtask_add($1, 'Cut-outs', $2, $3::date)`, [own.id, S.siti, today])
await take(U.siti, true, handed.subtask)
await keep(U.siti, { notes: 'Three of five' }, handed.subtask)
const swapPeople = (from, to) => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_replace_person($1, $2, $3::text[], 'On leave')`, [from, to, [`sub:${handed.subtask}`]]))
await swapPeople(S.siti, S.ali)
row = await subRow(handed.subtask)
check([row.assignee, row.status, row.accepted, row.started, row.due, row.work.notes], [S.ali, 'todo', false, false, today, 'Three of five'], 'replaced: the new person accepts it, and goes on from there')
await take(U.ali, true, handed.subtask)
await deliver(U.ali, handed.subtask)
await swapPeople(S.ali, S.siti)
row = await subRow(handed.subtask)
check([row.assignee, row.status, row.accepted, row.started], [S.siti, 'ready', true, true], 'sent already: it waits for its review as it was')
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_subtask_review($1, true)`, [handed.subtask])

// ── A deliverable planned ───────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
const [PROD, DELIV] = [id(801), id(802)]
await q(`INSERT INTO public.mkt_projects (id, track_id, subsidiary_id, kind, title, status) VALUES ($1, 'MKT-CAR-2612-900', $2, 'product', 'Posts', 'active')`, [PROD, CAR])
await q(`INSERT INTO public.mkt_projects (id, track_id, subsidiary_id, kind, title, status, parent_id, deliv) VALUES ($1, 'MKT-CAR-2612-900-D01', $2, 'deliverable', 'Image post', 'planning', $3, '{"n":1,"of":1}')`, [DELIV, CAR, PROD])
await q(`INSERT INTO public.mkt_stages (project_id, idx, name) VALUES ($1, 0, 'Design'), ($1, 1, 'Caption')`, [DELIV])
const plan = (a, b, reasons = {}) => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_deliverable_plan($1, $2::jsonb)`,
  [DELIV, JSON.stringify({ start: today, reasons, stages: [{ owner: a, appr: [], sla: 1, split: false }, { owner: b, appr: [], sla: 1, split: false }] })]))
await plan(S.mei, S.ali)
check(await stage(DELIV), { status: 'todo', accepted: false, started: false, who: S.mei }, 'planned: its first person accepts it')
await no(U.mei, `SELECT public.mkt_stage_save($1, '{"notes":"x"}')`, [DELIV], /Accept the stage first/, 'first')
await start(U.mei, DELIV)
await no(U.mei, `SELECT public.mkt_subtask_add($1, 'Part', $2, $3::date)`, [DELIV, S.siti, today], /does not split into subtasks/, 'a deliverable’s parts are its plan’s to allow')
await plan(S.josiah, S.ali, { 0: 'Mei is away' })
check(await stage(DELIV), { status: 'accepted', accepted: true, started: false, who: S.josiah }, 'the planner’s own is accepted')
await plan(S.siti, S.ali, { 0: 'Siti is back' })
check(await stage(DELIV), { status: 'todo', accepted: false, started: false, who: S.siti }, 'changed hands: accepted again')

// ── Minutes have an ID ──────────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
const ym = await peek1(`SELECT to_char((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYMM')`)
await q(`INSERT INTO public.mkt_minutes_templates (id, name) VALUES ($1, 'Kickoff')`, [id(701)])
await q(`INSERT INTO public.mkt_minutes_versions (template_id, version, fields, rules) VALUES ($1, 1, '[]', '{}')`, [id(701)])
for (const [i, project] of [own.id, t1.id].entries()) {
  await q(`INSERT INTO public.mkt_minutes (id, project_id, template_id, template_version, title, created_by) VALUES ($1, $2, $3, 1, 'Kickoff', $4)`, [id(710 + i), project, id(701), i ? U.boss : U.mei])
}
check((await q(`SELECT code FROM public.mkt_minutes ORDER BY id`)).map(x => x.code), [`MIN-${ym}-001`, `MIN-${ym}-002`], 'numbered as they are made')
await as(U.mei, VIEW)
const list = await one(`SELECT public.mkt_minutes_list()`)
check(list.rows.map(x => [x.code, x.by]).sort(), [[`MIN-${ym}-001`, 'Mei'], [`MIN-${ym}-002`, 'Principal']], 'the list: the ID and who wrote them')

// ── What the pages read ─────────────────────────────────────────────────────────────────────────────────────────────
const back = await create('Board', [{ name: 'Edit', who: S.mei, sla: 2, form: [{ label: 'Copy', type: 'Text' }] }], U.boss, MAKER)
await start(U.mei, back.id)
await as(U.mei, STAFF)
const part = await one(`SELECT public.mkt_subtask_add($1, 'Photos', $2, $3::date, 'Copy')`, [back.id, S.siti, today])
await as(U.siti, VIEW)
const board = await one(`SELECT public.mkt_board()`)
const p = board.projects.find(x => x.id === back.id), st = board.stages.find(x => x.project === back.id), bt = board.subtasks.find(x => x.project === back.id)
check([p.by, board.projects.find(x => x.id === own.id).by], ['Principal', 'Mei'], 'the board: who made it')
check([typeof st.startedAt, bt.code, bt.field, bt.status, bt.acceptedAt, bt.startedAt, bt.sentAt, bt.v], ['string', part.code, 'Copy', 'todo', null, null, null, 0], 'begun, and a sub-task’s ID, field and state')
const page = await one(`SELECT public.mkt_project($1)`, [back.track])
check([typeof page.stages[0].startedAt, page.subtasks[0].code, page.subtasks[0].ask, page.subtasks[0].work.vals], ['string', part.code, { type: 'Text', label: 'Copy' }, {}], 'the page: what it asks for and what stands in it')
await as(U.siti, STAFF)
check((await one(`SELECT public.mkt_shell()`)).counts.myspace, 2, 'to accept, on Siti’s plate: the deliverable’s stage and the sub-task')
await as(U.josiah, MANAGER)
const weekly = await one(`SELECT public.mkt_task_create($1, 'recurring', 'Weekly post', 'social', 'A brief', $2::jsonb, $3::jsonb)`,
  [CAR, JSON.stringify([{ name: 'Edit', who: S.mei, sla: 1 }]), JSON.stringify({ freq: 'daily', start: today, endMode: 'count', count: 3 })])
const runsOf = async () => (await one(`SELECT public.mkt_project($1)`, [weekly.id])).series.runs
const first = (await runsOf())[0]
check([first.run, first.stage, first.now.status, first.now.startedAt, typeof first.now.enteredAt, typeof first.now.dueOn], [1, 'todo', 'todo', null, 'string', 'string'], 'a pattern’s runs, each where it stands: its stage now')
await start(U.mei, first.id)
check(typeof (await runsOf())[0].now.startedAt, 'string', 'begun')

// ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
for (const fn of ['mkt_stage_start(uuid)', 'mkt_stage_save(uuid,jsonb)', 'mkt_subtask_add(uuid,text,uuid,date,text)', 'mkt_subtask_take(uuid,boolean)', 'mkt_subtask_save(uuid,jsonb)',
  'mkt_subtask_deliver(uuid)', 'mkt_subtask_review(uuid,boolean,text)', 'mkt_subtask_remove(uuid)', 'mkt_subtask_change(uuid,uuid,date,date)']) {
  check([await peek1(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE')`), await peek1(`SELECT has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE')`)], [false, true], `${fn}: signed in only`)
}
for (const fn of ['mkt_work_keep(jsonb,jsonb,jsonb,jsonb,text,uuid,integer,uuid)', 'mkt_subtask_spec(jsonb)', 'mkt_subtask_tell(uuid,text,text,text)', 'mkt_subtask_into_field(uuid)', 'mkt_subtask_mine(uuid)', 'mkt_minutes_code()']) {
  check([await peek1(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE')`), await peek1(`SELECT has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE')`)], [false, false], `${fn}: only the functions call it`)
}
check(await peek1(`SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ('mkt_subtask_add', 'mkt_subtask_deliver')`), 2, 'one of each: the old ones are gone')

m.done('marketing accept and start')
