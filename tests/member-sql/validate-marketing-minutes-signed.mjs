// Local PostgreSQL regression for 20261227220000 (2026-12-27 — Marketing View v3, Minutes): everybody who was there signs for themselves
// once the minutes are done, and hears of it once; no PIC on them any more, and nothing left that a stranger could call for it; what is
// changed after they are done is written down — who, when, which part, what it was and what it is since — and undoes no signature. The
// migrations before it run in production's order (marketing-db.mjs); minutes and templates are made with them, as production has them;
// then this one, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227220000_marketing_minutes_signed_by_all.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// A person's own cells over their title's (People › Permissions), as production keeps them.
await asSystem()
await q('CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text)')
// Each function it swaps in and how many of its lines that takes: whatever else stands in it stays.
const SWAPPED = { 'mkt_minutes_write(uuid, integer, jsonb)': 13, 'mkt_minutes_whole(text)': 19, 'mkt_minutes_list()': 1, 'mkt_pic_stage_file(text, text)': 1, 'mkt_pic_may_read(text)': 3 }
const linesOf = async sig => (await peek1(`SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${sig}`])).split(/\r?\n/).map(l => l.trim()).filter(Boolean)
const before = new Map()
for (const sig in SWAPPED) before.set(sig, await linesOf(sig))

const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const day = n => peek1(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + $1::integer)::text`, [n])
const D7 = await day(7)
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const no = async (user, actions, text, params, pattern, what) => { await as(user, actions); await refuses(text, params, pattern, what) }
const N = n => id(7000 + n)
const L = (rows, ids) => ({ rows, ids })
const templates = () => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_minutes_templates()`)).then(r => r.templates)
const form = (tid, rev, patch, publish = false) => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_minutes_form_save($1, $2, $3::jsonb, $4, NULL)`, [tid, rev, JSON.stringify(patch), publish]))
const write = (mid, rev, patch, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_write($1, $2, $3::jsonb)`, [mid, rev, JSON.stringify(patch)]))
const writeNo = (mid, rev, patch, pattern, what, user = U.mei, actions = MAKER) => no(user, actions, `SELECT public.mkt_minutes_write($1, $2, $3::jsonb)`, [mid, rev, JSON.stringify(patch)], pattern, what)
const read = (key, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_whole($1)`, [key]))
const finish = (mid, rev, pic = null, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_finish($1, $2, $3::jsonb)`, [mid, rev, pic && JSON.stringify(pic)]))
const list = () => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_minutes_list()`)).then(r => r.rows)
const task = title => as(U.mei, MAKER).then(() => one(`SELECT public.mkt_task_make($1, 'quick', $2, 'other', '', $3::jsonb)`, [CAR, title, JSON.stringify([{ name: 'Do', who: S.mei, sla: 2, appr: [], form: [] }])])).then(r => r.id)

// ── Before it: minutes at every place they can stand, and templates that ask the PIC ────────────────────────────────
const kick = (await templates()).find(t => t.name === 'Kickoff')
const weekly = (await templates()).find(t => t.name === 'Weekly meeting')
await form(kick.id, kick.rev, {}, true)
await form(weekly.id, weekly.rev, {}, true)
// …and the one production had before those five, as it is there.
const OLD = await as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_minutes_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ name: 'New minutes', rules: { sign: false, pic: false, picAll: false, project: true, file: true, lock: true }, fields: [
  { id: 'a1', name: 'Monthly Report X Dream Crafter', type: 'Title', req: false, pic: true, lock: false }, { id: 'a2', name: 'Project (from Projects)', type: 'Project link', req: true, pic: true, lock: true },
  { id: 'a3', name: 'Meeting date', type: 'Date', req: true, pic: true, lock: false }, { id: 'a4', name: 'Attendees', type: 'People', req: true, pic: true, lock: true },
  { id: 'a5', name: 'Ideation', type: 'Long text', req: false, pic: true, lock: false, help: 'What we could do' }, { id: 'a6', name: 'Signatures', type: 'Signature', req: true, pic: true, lock: false }] })]))
await q(`SELECT public.mkt_minutes_publish($1, $2)`, [OLD.id, OLD.rev])
const T1 = await task('Reel')
const FULL = { Objective: 'Sell 120', Deliverables: L([['Reel', '2', D7]], ['q1']), Decisions: L([['Reel on 29 Dec']], ['d1']), 'Action items': L([['Write the script', S.ali, D7]], ['t1']) }
const start = { template: kick.id, version: 1, people: [S.mei, S.ali], vals: FULL }
const PIC = { name: 'Kelvin Tan', wa: '012-345 6789' }
const asPic = () => as(null, [], 'anon')
const answer = (code, d, name, why = null) => asPic().then(() => one(`SELECT public.mkt_pic_minutes_answer($1, $2, $3, $4)`, [code, d, name, why]))
const linkOf = async mid => (await read(mid, U.mei, MAKER)).pic.linkCode
await write(N(1), null, { ...start, title: 'Being written', pic: PIC, tasks: [T1] })
await finish(N(2), (await write(N(2), null, { ...start, title: 'With the PIC', tasks: [T1] })).rev, PIC)
await finish(N(3), (await write(N(3), null, { ...start, title: 'Approved' })).rev, PIC)
await answer(await linkOf(N(3)), 'approve', 'Kelvin Tan')
await finish(N(4), (await write(N(4), null, { ...start, title: 'Sent back' })).rev, PIC)
await answer(await linkOf(N(4)), 'changes', 'Kelvin Tan', 'The 28th suits us better.')
const WEEK = { Discussion: L([['Late tasks', 'Two']], ['w1']), Decisions: L([['Meet on Mondays']], ['w2']), 'Action items': L([['Book the room', S.siti, D7]], ['w3']) }
await finish(N(5), (await write(N(5), null, { template: weekly.id, version: 1, title: 'Without one', people: [S.ali, S.siti], vals: WEEK })).rev)
const oldLink = await linkOf(N(2))
// A project's own, written on its page.
const own = (await as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_task_create($1, 'quick', 'Kickoff first', 'other', '', $2::jsonb, NULL, NULL, $3::jsonb)`,
  [CAR, JSON.stringify([{ name: 'Do', who: S.mei, sla: 2, appr: [], form: [] }]), JSON.stringify({ template: kick.id, sign: false, vals: { Attendees: [S.mei, S.ali], ...FULL } })]))).id
const ownMin = (await peek(`SELECT id, code FROM public.mkt_minutes WHERE project_id = $1`, [own]))[0]
const KEPT = ({ signed: _s, pic: _p, picFor: _f, me: _m, noLogin: _n, edited: _e, status: _t, updatedAt: _u, template, ...rest }) => ({ ...rest, template: { ...template, rules: null } })
const was = {}
for (const x of [N(1), N(2), N(3), N(4), N(5), ownMin.id]) was[x] = await read(x, U.mei, MAKER)
const drafts = await templates()
const events = await peek1(`SELECT count(*)::int FROM public.mkt_events`)

await asSystem()
await m.run(MIG)
const ranOnce = new Map()
for (const sig of [...Object.keys(SWAPPED), 'mkt_minutes_finish(uuid, integer, jsonb)']) ranOnce.set(sig, await linesOf(sig))
await m.run(MIG)
for (const [sig, lines] of ranOnce) check(await linesOf(sig), lines, `${sig}: run twice, changed once`)
for (const [sig, lines] of Object.entries(SWAPPED)) {
  const left = await linesOf(sig)
  const gone = before.get(sig).filter(l => (left.includes(l) ? left.splice(left.indexOf(l), 1) && false : true))
  check(gone.length, lines, `${sig}: its own statements, and nothing else of it`)
}
check(await peek(`SELECT proname AS f, left(md5(prosrc), 8) AS md5 FROM pg_proc WHERE proname IN ('mkt_pic_may_read', 'mkt_pic_stage_file') ORDER BY 1`),
  [{ f: 'mkt_pic_may_read', md5: '630dbe1a' }, { f: 'mkt_pic_stage_file', md5: 'be92e957' }], 'the link of a task asks what it asked before minutes had one')

// ── No PIC on minutes ───────────────────────────────────────────────────────────────────────────────────────────────
check(await peek(`SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('mkt_pic_minutes', 'mkt_pic_minutes_answer', 'mkt_pic_minutes_file', 'mkt_minutes_unsend', 'mkt_minutes_tell', 'mkt_minutes_pic', 'mkt_minutes_other_pic')`), [], 'nothing of it is left to call')
check(await peek(`SELECT column_name FROM information_schema.columns WHERE table_name = 'mkt_minutes' AND column_name IN ('link_code', 'sent_at', 'pic_name', 'pic_wa', 'pic_reply')`), [], 'nor to read')
check((await peek(`SELECT p.oid::regprocedure::text AS f FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'mkt\\_minutes%' AND has_function_privilege('anon', p.oid, 'EXECUTE')`)), [], 'a stranger calls no function of minutes')
const HELPERS = ['mkt_minutes_part(public.mkt_minutes, text)', 'mkt_minutes_plain(jsonb)', 'mkt_minutes_note(public.mkt_minutes, public.mkt_minutes, text[])', 'mkt_minutes_has_signed(jsonb, text)', 'mkt_minutes_invite(uuid, text, jsonb)', 'mkt_minutes_gaps(public.mkt_minutes)', 'mkt_minutes_bare(jsonb)']
check(await peek(`SELECT f FROM unnest($1::text[]) f WHERE has_function_privilege('authenticated', ('public.' || f)::regprocedure, 'EXECUTE') OR has_function_privilege('anon', ('public.' || f)::regprocedure, 'EXECUTE')`, [HELPERS]), [], 'the helpers are nobody’s to call')
await no(U.josiah, MANAGER, `SELECT * FROM public.mkt_minutes_edits`, [], /permission denied/, 'what was changed is read through its function')
check(await peek(`SELECT t, mode, omit FROM public.audit_registered WHERE t IN ('mkt_minutes', 'mkt_minutes_edits') ORDER BY t`), [{ t: 'mkt_minutes', mode: 'all', omit: ['vals', 'touched', 'notes'] }, { t: 'mkt_minutes_edits', mode: 'none', omit: [] }], 'both on the audit trail’s list')
await asPic()
check(await one(`SELECT public.mkt_pic_page($1)`, [oldLink]), null, 'a link that was sent opens nothing')
check(await one(`SELECT public.mkt_pic_file($1, $2)`, [oldLink, id(611)]), null, '…and no file')

// What was written before it reads as it was.
for (const [mid, x] of Object.entries(was)) check(KEPT(await read(mid, U.mei, MAKER)), KEPT(x), `${x.title}: as it was`)
const after = async mid => { const x = await read(mid); return [x.status, x.signed.by?.name ?? null, Object.keys(x.signed), 'pic' in x || 'picFor' in x] }
check(await after(N(1)), ['draft', null, [], false], 'one being written is written on')
check(await after(N(2)), ['completed', 'Mei', ['by'], false], 'one the PIC had not answered is done: its writer had signed')
check(await after(N(3)), ['completed', 'Mei', ['by'], false], 'one the PIC approved stays done')
check(await after(N(4)), ['draft', null, [], false], 'one sent back is written on')
check(await after(N(5)), ['completed', 'Mei', ['by'], false], 'one without a PIC is as it was')
check((await peek(`SELECT completed_at IS NOT NULL AS at, completed_by AS by FROM public.mkt_minutes WHERE id = $1`, [N(2)]))[0], { at: true, by: 'Mei' }, 'done when it was signed, by whoever signed it')
check([(await read(ownMin.id)).status, was[ownMin.id].status], ['completed', 'completed'], 'a project’s own stay its page’s')
check((await list()).map(x => [x.title, x.status, 'reply' in x]).sort(), [['Approved', 'completed', false], ['Being written', 'draft', false], ['Kickoff', 'completed', false], ['Sent back', 'draft', false], ['With the PIC', 'completed', false], ['Without one', 'completed', false]], 'the list says no more than that')
check([await peek1(`SELECT count(*)::int FROM public.mkt_events`), await peek1(`SELECT count(*)::int FROM public.app_notifications WHERE data ->> 'type' = 'minutes_sign'`)], [events, 0], 'and nobody was told a thing')

// The templates: none asks for a PIC any more; whatever else is in them stands, and each is saved and started from.
const nowT = await templates()
check(nowT.map(t => t.name).sort(), ['Fair briefing', 'Kickoff', 'Monthly review', 'New minutes', 'Photo shoot', 'Weekly meeting'], 'the six production has')
check(nowT.map(t => [t.name, t.rules.pic, t.rules.picAll]), drafts.map(t => [t.name, false, false]), 'no template asks one')
check(nowT.map(({ rules: { pic: _p, picAll: _a, ...r_ } }) => r_), drafts.map(({ rules: { pic: _p, picAll: _a, ...r_ } }) => r_), 'whatever else it asks stands')
check(nowT.map(t => [t.id, t.fields, t.icon, t.people, t.rev, t.version, t.changed]), drafts.map(t => [t.id, t.fields, t.icon, t.people, t.rev, t.version, t.changed]), 'their sections are what they were')
check(nowT.find(t => t.id === kick.id).published.rules.pic, true, 'what minutes were started from stands as it was')
for (const t of nowT) check((await form(t.id, t.rev, { icon: 'flag', fields: t.fields }, true)).version, t.version + 1, `${t.name}: opened and saved`)
check((await as(U.mei, MAKER).then(() => one(`SELECT public.mkt_minutes_picker()`))).map(p => [p.name, p.rules.pic]).every(([, pic]) => pic === false), true, 'what new minutes start from asks nobody')
const bare = await form(id(9001), null, { name: 'Standup', fields: [{ id: 'title', name: 'Standup', type: 'Title' }, { id: 'project', name: 'Project (from Projects)', type: 'Project link', lock: true }, { id: 'people', name: 'Attendees', type: 'People', lock: true }, { id: 'x1', name: 'Notes', type: 'Long text' }] }, true)
check((await templates()).find(t => t.id === bare.id).rules, { sign: false, pic: false, picAll: false, project: false, file: false, lock: false }, 'a new one is saved with no rule at all')

// ── Done: whoever presses it signs, whoever else was there hears that they can ──────────────────────────────────────
const told = () => peek(`SELECT u.name AS who, a.title, a.body, a.ref_kind AS kind, a.ref_id AS ref, a.data, a.read_at IS NOT NULL AS read FROM public.app_notifications a JOIN public.users u ON u.id = a.user_id WHERE a.data ->> 'type' = 'minutes_sign' ORDER BY a.created_at, u.name`)
let r = (await write(N(10), null, { ...start, title: 'CNY kickoff', people: [S.mei, S.ali, S.kai, S.siti], tasks: [T1] })).rev
const CODE = (await read(N(10))).code
check([(await read(N(10), U.ali)).me, (await read(N(10), U.boss)).me, (await read(N(10))).edited], [S.ali, null, null], 'whoever reads them is known by their People record')
r = (await write(N(10), r, { vals: { Objective: 'Sell 130' } })).rev
r = (await write(N(10), r, { vals: { Objective: 'Sell 140' } }, U.ali, STAFF)).rev
check(await peek1(`SELECT count(*)::int FROM public.mkt_minutes_edits`), 0, 'before they are done nothing is written down')
const sign = (mid, rev, user = U.ali, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_sign_own($1, $2)`, [mid, rev]))
const signNo = (mid, rev, pattern, what, user = U.ali, actions = VIEW) => no(user, actions, `SELECT public.mkt_minutes_sign_own($1, $2)`, [mid, rev], pattern, what)
await signNo(N(10), r, /once they are done/, 'nobody signs what is still being written')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, $2)`, [N(10), r - 1], /Ali changed these minutes/, 'done as they were read')
check(await q(`SELECT public.mkt_minutes_finish($1, $2)`, [N(10), r - 1]).then(() => null, e => e.code), 'PT409', 'a refusal the client knows: never 40001')
await no(U.siti, VIEW, `SELECT public.mkt_minutes_finish($1, $2)`, [N(10), r], /not open to your account/, 'reading is not finishing')
const done = await finish(N(10), r, PIC)
check([done.status, done.rev, done.signed.by.name, done.signed.by.staff, Object.keys(done.signed)], ['completed', r + 1, 'Mei', S.mei, ['by']], 'done there and then, whatever the template asked: whoever pressed it signed')
r = done.rev
const NOTE = { title: 'Mei finished the minutes', body: 'CNY kickoff · you can sign them', kind: 'mkt_project', ref: CODE, data: { on: 'minutes', type: 'minutes_sign', track: CODE }, read: false }
check(await told(), [{ who: 'Ali', ...NOTE }, { who: 'Siti', ...NOTE }], 'whoever else was there hears it, once; somebody without a login does not')
check((await finish(N(10), r - 1)).rev, r, 'Done pressed twice is Done once')
const second = await finish(N(10), r, null, U.ali)
check([second.rev, second.signed.by.name, (await told()).length], [r, 'Mei', 2], 'pressed by somebody else after: signed by whoever was first, and nobody hears it again')
check((await peek(`SELECT action, actor_name AS by, data ->> 'code' AS code FROM public.mkt_events WHERE project_id = $1 AND action = 'minutes done'`, [T1])), [{ action: 'minutes done', by: 'Mei', code: CODE }], 'the task they are linked to says so, once')
check(JSON.stringify(await read(N(10))).includes('"told"'), false, 'who heard of it is nobody’s to read')

// ── Everybody signs for themselves ──────────────────────────────────────────────────────────────────────────────────
await signNo(N(10), r - 1, /changed these minutes/, 'one signs what one read')
check(await q(`SELECT public.mkt_minutes_sign_own($1, $2)`, [N(10), r - 1]).then(() => null, e => e.code), 'PT409', 'which the client knows too')
const alis = await sign(N(10), r)
check([alis.rev, alis.signed.by.name, alis.signed.also.map(x => [x.name, x.staff, !!x.at])], [r, 'Mei', [['Ali', S.ali, true]]], 'one press, for oneself; what they say did not change')
check((await sign(N(10), r)).signed, alis.signed, 'pressed twice, signed once — at the time it was')
check((await sign(N(10), 1)).signed, alis.signed, '…whatever was changed since')
check((await told()).map(x => [x.who, x.read]), [['Ali', true], ['Siti', false]], 'what told them is read by it')
check((await sign(N(10), r, U.mei, MAKER)).signed, alis.signed, 'whoever was done with them has signed')
await signNo(N(10), r, /Only whoever was there/, 'nobody who was not there', U.josiah, MANAGER)
await signNo(N(10), r, /Only whoever was there/, 'a login that is nobody’s own signs nothing', U.boss, MANAGER)
await signNo(N(10), r, /not open to your account/, 'nor one Marketing is not open to', U.siti, [])
await signNo(ownMin.id, 1, /page of their task/, 'a project’s own are signed on its page')
await signNo(id(1), 1, /not there any more/, 'nor any that is not there')
await asPic()
await refuses(`SELECT public.mkt_minutes_sign_own($1, $2)`, [N(10), r], /permission denied/, 'nor a stranger')
check((await sign(N(10), r, U.siti)).signed.also.map(x => x.name), ['Ali', 'Siti'], 'reading Marketing is enough to sign for oneself')
// Minutes done before everybody could sign: whoever was there still may.
check((await sign(N(5), (await read(N(5))).rev, U.siti)).signed.also.map(x => x.staff), [S.siti], 'minutes from before it are signed too')

// ── What is changed after they are done ─────────────────────────────────────────────────────────────────────────────
const changed = (mid, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_changed($1)`, [mid]))
const rowsOf = async mid => (await changed(mid)).rows.map(x => [x.by, x.part, x.was, x.now])
/** So many minutes go by. */
const wait = async (n, mid = N(10)) => {
  await asSystem()
  await q(`UPDATE public.mkt_minutes_edits SET began_at = began_at - make_interval(mins => $1), last_at = last_at - make_interval(mins => $1) WHERE minutes_id = $2`, [n, mid])
  await q(`UPDATE public.mkt_minutes SET signed = signed || jsonb_strip_nulls(jsonb_build_object(
      'by', (SELECT signed -> 'by' || jsonb_build_object('at', (signed #>> '{by,at}')::timestamptz - make_interval(mins => $1))),
      'also', (SELECT jsonb_agg(s || jsonb_build_object('at', (s ->> 'at')::timestamptz - make_interval(mins => $1)) ORDER BY i) FROM jsonb_array_elements(signed -> 'also') WITH ORDINALITY a(s, i)))) WHERE id = $2`, [n, mid])
}
/** Two presses are never at one moment. */
const tick = () => new Promise(next => setTimeout(next, 4))
const doneAt = await peek1(`SELECT completed_at FROM public.mkt_minutes WHERE id = $1`, [N(10)])
const s1 = (await read(N(10))).signed
await writeNo(N(10), r, { title: 'x' }, /not open to your account/, 'who may change them is as it was', U.siti, VIEW)
r = (await write(N(10), r, { vals: { Objective: 'Sell 150' } }, U.ali, STAFF)).rev
let x = await read(N(10))
check([x.status, x.signed, x.edited.by, x.edited.staff, !!x.edited.at], ['completed', s1, 'Ali', S.ali, true], 'changed, they stay done and signed; who changed them last is said')
check(await peek1(`SELECT completed_at FROM public.mkt_minutes WHERE id = $1`, [N(10)]), doneAt, '…on the day they were done')
check(await rowsOf(N(10)), [['Ali', 'v:Objective', 'Sell 140', 'Sell 150']], 'who, which part, what it was and what it is')
r = (await write(N(10), r, { vals: { Objective: 'Sell 160' }, title: 'CNY kick-off' }, U.ali, STAFF)).rev
r = (await write(N(10), r, { vals: { Objective: 'Sell 170' } }, U.ali, STAFF)).rev
check(await rowsOf(N(10)), [['Ali', 'v:Objective', 'Sell 140', 'Sell 170'], ['Ali', 'title', 'CNY kickoff', 'CNY kick-off']], 'typing on is one change a part, from what stood there first')
check(new Set((await changed(N(10))).rows.map(e => e.sitting)).size, 1, 'of one sitting')
r = (await write(N(10), r, { title: 'CNY  kickoff' }, U.ali, STAFF)).rev
check(await rowsOf(N(10)), [['Ali', 'v:Objective', 'Sell 140', 'Sell 170']], 'put back as it was: there was none')
// Somebody else on the same part, and the first of them again: each change is whose it is, and leads to the next.
r = (await write(N(10), r, { vals: { Objective: 'Sell 180' } })).rev
r = (await write(N(10), r, { vals: { Objective: 'Sell 190' } }, U.ali, STAFF)).rev
check(await rowsOf(N(10)), [['Ali', 'v:Objective', 'Sell 140', 'Sell 170'], ['Mei', 'v:Objective', 'Sell 170', 'Sell 180'], ['Ali', 'v:Objective', 'Sell 180', 'Sell 190']], 'two people on one part')
check((e => [e[0].sitting === e[2].sitting, e[0].sitting === e[1].sitting])((await changed(N(10))).rows), [true, false], 'Ali’s are still one sitting')
r = (await write(N(10), r, { vals: { Objective: 'Sell 180' } }, U.ali, STAFF)).rev
check((await rowsOf(N(10))).length, 2, 'undone, what Mei wrote is the last')
check((await read(N(10))).edited.by, 'Mei', '…as the page says')
await wait(9)
r = (await write(N(10), r, { vals: { Objective: 'Sell 185' } })).rev
check((await rowsOf(N(10))).at(-1), ['Mei', 'v:Objective', 'Sell 170', 'Sell 185'], 'nine minutes later it is the same change')
await wait(9)
r = (await write(N(10), r, { on: D7 })).rev
r = (await write(N(10), r, { vals: { Objective: 'Sell 200' } })).rev
check((await changed(N(10))).rows.filter(e => e.by === 'Mei').map(e => e.part), ['v:Objective', 'on'], 'for as long as they go on')
await wait(11)
r = (await write(N(10), r, { vals: { Objective: 'Sell 210' } })).rev
x = await changed(N(10))
check([x.rows.at(-1).was, x.rows.at(-1).now, new Set(x.rows.filter(e => e.by === 'Mei').map(e => e.sitting)).size], ['Sell 200', 'Sell 210', 2], 'ten minutes quiet, and it is another')
check(x.rows.every(e => e.at && e.id), true, 'each with when')
await writeNo(N(10), 1, { vals: { Objective: 'Old' } }, /changed these minutes/, 'the part somebody changed since it was read is still refused')
// What reads the same is no change.
const count = async (mid = N(10)) => (await changed(mid)).rows.length
let n = await count()
r = (await write(N(10), r, { vals: { Deliverables: L([['Reel', '2', D7], ['', '', '']], ['zz', 'z2']), Decisions: L([[' Reel  on 29 Dec ']], ['d9']) }, people: [S.siti, S.kai, S.ali, S.mei] }, U.ali, STAFF)).rev
check(await count(), n, 'another key, a blank line, a blank more, another order: nothing was changed')
// A list keeps its lines, each by its key; people by who they are; files by their names.
r = (await write(N(10), r, { vals: { Decisions: L([['Reel on 28 Dec'], ['Poster too']], ['d1', 'd2']) }, people: [S.siti, S.ali, S.mei, S.josiah] }, U.ali, STAFF)).rev
x = await changed(N(10))
check(x.rows.slice(n).map(e => [e.part, e.now]), [['people', [S.siti, S.ali, S.mei, S.josiah]], ['v:Decisions', L([['Reel on 28 Dec'], ['Poster too']], ['d1', 'd2'])]], 'a list as it is kept, line by line')
check([x.names[S.josiah], x.names[S.kai], x.full[S.josiah], x.full[S.kai]], ['SIA', 'Kai', 'SIA JOSIAH', 'KAI MING'], 'everybody named in it by name, and by their whole one: there may be two of a name')
// Put under People after they were done: told once, and signs; taken off after signing, the signature stays.
check((await told()).map(e => [e.who, e.title]).slice(2), [['Sia Josiah', 'Ali added you to the minutes']], 'whoever is said to have been there only now hears that they can sign')
r = (await write(N(10), r, { people: [S.siti, S.ali, S.mei] }, U.ali, STAFF)).rev
r = (await write(N(10), r, { people: [S.siti, S.ali, S.mei, S.josiah] }, U.ali, STAFF)).rev
check((await told()).length, 3, 'taken off and put back: told once')
await sign(N(10), r, U.josiah)
r = (await write(N(10), r, { people: [S.mei, S.josiah] })).rev
x = await read(N(10))
check([x.people, x.signed.also.map(e => e.staff)], [[S.mei, S.josiah], [S.ali, S.siti, S.josiah]], 'taken off after they signed: the signature is there')
check((await sign(N(10), r, U.siti)).signed.also.length, 3, '…and is not asked again')
// Of minutes that were done before anybody was told: whoever was there all along was added by nobody.
await write(N(5), (await read(N(5))).rev, { people: [S.ali, S.siti, S.josiah] })
check((await told()).map(e => [e.who, e.title]).slice(3), [['Sia Josiah', 'Mei added you to the minutes']], 'only whoever was put there now hears it')
// Only whoever may open Marketing now hears of it: not one who left it since; a director whose title opens it does, but for a cell of their own.
const asDirector = async (mid, title, cell) => {
  await asSystem()
  await q('DELETE FROM public.user_permission_cells')
  if (cell) await q(`INSERT INTO public.user_permission_cells (user_id, function_key, action, scope) VALUES ($1, 'marketing', 'view', NULL)`, [U.lee])
  const at = (await write(mid, null, { ...start, title, people: [S.lee, S.mei, S.ali, S.siti] }, U.lee)).rev
  await asSystem()
  await q('UPDATE public.hr_staff_costs SET department_id = $1 WHERE id = $2', [id(202), S.ali])
  await finish(mid, at)
  await asSystem()
  await q('UPDATE public.hr_staff_costs SET department_id = $1 WHERE id = $2', [id(201), S.ali])
  return (await told()).filter(e => e.body.startsWith(`${title} ·`)).map(e => e.who)
}
await asSystem()
await q(`INSERT INTO public.permission_template_grants (template_id, function_key, action) VALUES ($1, 'marketing', 'view')`, [id(399)])
check(await asDirector(N(20), 'No title for it'), ['Siti'], 'one who left Marketing, and one it never opened for, hear nothing')
await asSystem()
await q('UPDATE public.titles SET template_id = $1 WHERE id = $2', [id(399), id(304)])
check(await asDirector(N(21), 'With a director'), ['Lee', 'Siti'], 'whoever’s title opens it does')
check(await asDirector(N(22), 'Held back', true), ['Siti'], 'unless it was taken from them')
// Their last day over, they are told nothing more, though their record is open and their title still opens it (mkt_has_left).
await q(`UPDATE public.hr_staff_costs SET resignation_date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 1 WHERE id = $1`, [S.lee])
check(await asDirector(N(23), 'After the last day'), ['Siti'], 'nor somebody whose last day is over')
await asSystem()
await q('UPDATE public.hr_staff_costs SET resignation_date = NULL WHERE id = $1', [S.lee])
// Done with, and deleted: nobody reads it there; put back, it is all there.
n = await count()
await as(U.mei, MAKER)
await q(`SELECT public.mkt_minutes_remove($1)`, [N(10)])
check(await count(), 0, 'deleted, what was changed on them is not there')
await signNo(N(10), r, /not there any more/, 'and they are signed no more')
await as(U.mei, MAKER)
await q(`SELECT public.mkt_minutes_restore($1)`, [N(10)])
check(await count(), n, 'put back with it')
await no(U.siti, [], `SELECT public.mkt_minutes_changed($1)`, [N(10)], /not open to your account/, 'it is Marketing’s to read')
check(await changed(id(1)), { rows: [], names: {}, full: {} }, 'of none there is nothing')

// The app before this one, for the minutes until the new one is up: its Edit, its Done, its PIC.
let o = (await finish(N(11), (await write(N(11), null, { ...start, title: 'From the older page', pic: PIC })).rev, PIC)).rev
const older = await write(N(11), o, { title: 'From the older page still', open: true, pic: { name: 'Hana', wa: '012-999 8888' } }, U.ali, STAFF)
check([older.status, older.rev, (await rowsOf(N(11))).map(e => e[1])], ['completed', o + 1, ['title']], 'what it sends is taken, and what is gone is not asked')
check((await write(N(11), older.rev, { pic: PIC }, U.ali, STAFF)).rev, older.rev, 'nor is anything of it written')

// Files, by name.
const F = n => `minutes/${id(n)}/`
const put = name => as(U.mei, MAKER).then(() => q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":2048,"mimetype":"image/jpeg"}')`, [name]))
const shoot = (await templates()).find(t => t.name === 'Photo shoot')
let f = (await write(N(12), null, { template: shoot.id, version: shoot.version, title: 'Shoot', people: [S.mei], vals: { 'Shoot date': D7, Location: 'Showroom', 'Shot list': L([['Bed', '', '']], ['b1']), 'Action items': L([['Go', '', '']], ['g1']) } })).rev
await put(`${F(601)}a.jpg`)
f = (await finish(N(12), f)).rev
const A = { path: `${F(601)}a.jpg`, name: 'a.jpg', size: 2048, mime: 'image/jpeg' }
f = (await write(N(12), f, { vals: { Reference: [A] } })).rev
check(await rowsOf(N(12)), [['Mei', 'v:Reference', null, [A]]], 'a photo that came later')
f = (await write(N(12), f, { vals: { Reference: null } })).rev
check([await count(N(12)), (await read(N(12))).edited], [0, null], 'taken off again: nothing was changed, and the page says nothing')

// The newest two hundred.
await asSystem()
await q(`INSERT INTO public.mkt_minutes_edits (minutes_id, sitting, part, was, became, name) SELECT $1, gen_random_uuid(), 'title', to_jsonb('t' || n), to_jsonb('t' || (n + 1)), 'Mei' FROM generate_series(1, 230) n`, [N(12)])
x = (await changed(N(12))).rows
check([x.length, x[0].was, x.at(-1).now], [200, 't31', 't231'], 'the newest of them, the oldest first')

// ── What somebody signed stays on record: a signature ends a sitting, and so does an hour ───────────────────────────
const RM = n => ({ vals: { Budget: `RM ${n}` } })
const money = async mid => (await changed(mid)).rows.map(e => [e.by, e.was, e.now])
const sittings = async mid => new Set((await changed(mid)).rows.map(e => e.sitting)).size
/** Done at 3,000, changed to 5,000 by Mei; then `how`. */
const at5000 = async (mid, title, how) => {
  let at = (await finish(mid, (await write(mid, null, { ...start, title, vals: { ...FULL, ...RM('3,000').vals } })).rev)).rev
  await tick()
  at = (await write(mid, at, RM('5,000'))).rev
  await tick()
  await how(at)
  await tick()
  return at
}
const signedBefore = async mid => { const d = await read(mid); return d.signed.also.map(e => !!d.edited && Date.parse(e.at) < Date.parse(d.edited.at)) }
let b = await at5000(N(30), 'Put back', at => sign(N(30), at))
check(await signedBefore(N(30)), [false], 'signed as it was changed')
b = (await write(N(30), b, RM('3,000'))).rev
check(await money(N(30)), [['Mei', 'RM 3,000', 'RM 5,000'], ['Mei', 'RM 5,000', 'RM 3,000']], 'put back once somebody signed it: what they signed is on record, and that it is that no more')
check(await signedBefore(N(30)), [true], '…changed since they did')
await tick()
b = (await write(N(30), b, RM('5,000'))).rev
check([await money(N(30)), await signedBefore(N(30))], [[['Mei', 'RM 3,000', 'RM 5,000']], [false]], 'as they signed it again: since then nothing was')
b = await at5000(N(31), 'On to a third', at => sign(N(31), at))
b = (await write(N(31), b, RM('9,000'))).rev
check([await money(N(31)), await sittings(N(31))], [[['Mei', 'RM 3,000', 'RM 5,000'], ['Mei', 'RM 5,000', 'RM 9,000']], 2], 'changed on: the one they signed stands between the two')
b = (await write(N(31), b, RM('9,500'))).rev
check((await money(N(31))).at(-1), ['Mei', 'RM 5,000', 'RM 9,500'], 'typing on after it is one change again')
b = await at5000(N(32), 'Done, last', async () => { await asSystem(); await q(`UPDATE public.mkt_minutes SET signed = jsonb_set(signed, '{by,at}', to_jsonb(clock_timestamp())) WHERE id = $1`, [N(32)]) })
await write(N(32), b, RM('3,000'))
check(await money(N(32)), [['Mei', 'RM 3,000', 'RM 5,000'], ['Mei', 'RM 5,000', 'RM 3,000']], 'the signature of whoever was done with them ends one too')
b = (await finish(N(33), (await write(N(33), null, { ...start, title: 'All afternoon', vals: { ...FULL, ...RM('0').vals } })).rev)).rev
b = (await write(N(33), b, { title: 'All afternoon long' })).rev
await wait(9, N(33))
for (let i = 1; i <= 9; i++) { b = (await write(N(33), b, RM(i))).rev; await wait(9, N(33)) }
check([(await money(N(33))).slice(1), await sittings(N(33))], [[['Mei', 'RM 0', 'RM 6'], ['Mei', 'RM 6', 'RM 9']], 2], 'a change every nine minutes, whatever part it is of, is one sitting; after an hour another begins')

// ── Done, what has to be filled in stays filled in ──────────────────────────────────────────────────────────────────
b = (await finish(N(40), (await write(N(40), null, { ...start, title: 'Kept full', vals: { ...FULL, ...RM('3,000').vals } })).rev)).rev
const full40 = await read(N(40))
const EMPTY = [['Objective', { vals: { Objective: null } }], ['Objective', { vals: { Objective: '   ' } }], ['Deliverables', { vals: { Deliverables: L([], []) } }], ['Decisions', { vals: { Decisions: L([[' ']], ['z1']) } }],
  ['Action items', { vals: { 'Action items': null } }], ['Title', { title: ' ' }],
  // White space of any kind, as the page's own trim() has it.
  ['Objective', { vals: { Objective: '\n\t\r\v\f' } }], ['Objective', { vals: { Objective: '\u00a0\u3000\u2028\ufeff' } }], ['Decisions', { vals: { Decisions: L([['\u3000'], ['\n']], ['z1', 'z2']) } }], ['Title', { title: '\u00a0\u3000' }],
  ['Title, Objective', { title: '', on: D7, vals: { Objective: null, Budget: 'RM 9' } }]]
for (const [says, patch] of EMPTY) await writeNo(N(40), b, patch, new RegExp(`^The minutes are done: ${says} cannot be left empty\\.$`), `${says}: ${JSON.stringify(patch).slice(0, 60)} is refused`)
await as(U.mei, MAKER)
check(await q(`SELECT public.mkt_minutes_write($1, $2, '{"title":""}'::jsonb)`, [N(40), b]).then(() => null, e => e.code), '22023', 'as something the page can say')
check([await read(N(40)), await count(N(40))], [full40, 0], 'and nothing of it is written')
// …and of what is written, not a letter is taken for a blank, or changed.
b = (await write(N(40), b, { vals: { Objective: '\u3000床垫\n0 vt', Decisions: L([['\u00a0x']], ['z1']) } })).rev
check([(await read(N(40))).vals.Objective.trim(), (await read(N(40))).vals.Decisions.rows[0][0].trim()], ['床垫\n0 vt', 'x'], 'words with white space round them are words')
b = (await write(N(40), b, { vals: { Budget: null, Objective: 'Sell 150' }, title: 'Kept full still', people: [], writer: null })).rev
check((await read(N(40))).status, 'completed', 'what may be empty may be emptied, and what has to be filled in changed')
await asSystem()
await q(`UPDATE public.mkt_minutes SET vals = vals - 'Decisions' WHERE id = $1`, [N(40)])
b = (await write(N(40), b, RM('4,000'))).rev
check((await write(N(40), b, { vals: { Decisions: L([['Reel']], ['d1']) } })).rev, b + 1, 'one that was empty before holds nobody back')
const making = await write(N(41), null, { ...start, title: 'Being made' })
check((await write(N(41), making.rev, { title: '', vals: { Objective: null, Decisions: L([], []) } })).status, 'draft', 'before they are done anything may be')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, $2)`, [N(41), making.rev + 1], /^Still to fill in: Objective, Decisions\.$/, 'and Done asks for it')
// A template that asks who was there, as the older ones do.
const crew = nowT.find(t => t.id === OLD.id)
b = (await finish(N(43), (await write(N(43), null, { template: crew.id, version: crew.version + 1, people: [S.mei, S.ali] })).rev)).rev
await writeNo(N(43), b, { people: [] }, /^The minutes are done: Attendees cannot be left empty\.$/, 'nor who was there, where it is asked')
check((await write(N(43), b, { people: [S.ali], vals: { Ideation: 'More' } })).rev, b + 1, '…which may be somebody else')
await writeNo(N(43), b + 1, { title: '' }, /Title cannot be left empty/, 'what their template called them is a title too')

// ── Whoever has no login cannot sign: it is said ────────────────────────────────────────────────────────────────────
b = (await write(N(42), null, { ...start, title: 'Who can sign', people: [S.kai, S.mei, S.ali] })).rev
check((await read(N(42))).noLogin, [S.kai], 'one who has none')
await asSystem()
await q('UPDATE public.users SET is_active = false WHERE id = $1', [U.ali])
check((await read(N(42))).noLogin, [S.kai, S.ali], '…or whose was closed')
await asSystem()
await q('UPDATE public.users SET is_active = true WHERE id = $1', [U.ali])
check([(await read(N(42))).noLogin, (await read(N(30))).noLogin], [[S.kai], []], 'and nobody else')

// ── Whatever two people do, what is written down leads from how they stood when they were done to how they stand, by way of what
// each of those who signed had read ─────────────────────────────────────────────────────────────────────────────────
let seed = 7
const roll = k => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % k }
const plain = v => peek1(`SELECT public.mkt_minutes_plain($1::jsonb)::text`, [v === null || v === undefined ? null : JSON.stringify(v)])
const WORDS = ['Sell', ' Sell ', 'Sell more', 'Sell  more', '', 'Hold', 'Hold it']
const LINES = [L([['a']], ['l1']), L([['a'], ['b']], ['l1', 'l2']), L([['b']], ['l2']), L([], []), L([['a '], ['']], ['l3', 'l4'])]
const blankIn = p => p.title?.trim() === '' || p.vals?.Objective?.trim() === '' || p.vals?.Decisions?.rows.length === 0
let [signedOnes, refusedOnes] = [0, 0]
for (let run = 0; run < 12; run++) {
  const mid = N(100 + run)
  let at = (await finish(mid, (await write(mid, null, { ...start, title: 'Two at once' })).rev)).rev
  const first = await read(mid)
  const seen = { [U.mei]: at, [U.ali]: at }
  const stoodAs = {}
  for (let step = 0; step < 40; step++) {
    if (!roll(8)) {
      const [login, staff] = [[U.ali, S.ali], [U.siti, S.siti], [U.josiah, S.josiah]][roll(3)]
      const now = await read(mid)
      if (!stoodAs[staff] && now.people.includes(staff)) {
        await tick()
        await sign(mid, now.rev, login)
        await tick()
        stoodAs[staff] = now
        signedOnes++
      }
    }
    const user = roll(2) ? U.mei : U.ali
    if (!roll(4)) await wait([1, 4, 9, 11, 30][roll(5)], mid)
    const patch = [{ vals: { Objective: WORDS[roll(7)] } }, { vals: { Decisions: LINES[roll(5)] } }, { title: WORDS[roll(7)] }, { on: roll(2) ? D7 : today }, { people: [[S.mei, S.siti], [S.ali, S.mei, S.josiah], [S.mei, S.ali], []][roll(4)] }, { writer: roll(2) ? S.mei : null }][roll(6)]
    try {
      at = (await write(mid, roll(5) ? at : seen[user], patch, user)).rev
      seen[user] = at
      if (blankIn(patch)) throw new Error(`${run}: ${JSON.stringify(patch)} was taken`)
    } catch (e) {
      if (e.code === '22023' && blankIn(patch)) { refusedOnes++; continue }
      if (e.code !== 'PT409') throw e
      seen[user] = at
    }
  }
  const last = await read(mid)
  const e = (await changed(mid)).rows
  const of = (d, part) => (part.startsWith('v:') ? d.vals[part.slice(2)] ?? null : d[part])
  for (const part of ['title', 'on', 'writer', 'people', 'v:Objective', 'v:Decisions']) {
    let stood = await plain(of(first, part))
    const its = [{ at: '', now: stood }]
    for (const c of e.filter(c => c.part === part)) {
      const [a, b] = [await plain(c.was), await plain(c.now)]
      if (a !== stood || a === b) throw new Error(`${run} ${part}: ${stood} → ${a} → ${b}`)
      stood = b
      its.push({ at: c.at, now: b })
    }
    check(stood, await plain(of(last, part)), `${run}: ${part} leads to what stands there`)
    for (const [staff, d] of Object.entries(stoodAs)) {
      const when = Date.parse(last.signed.also.find(s => s.staff === staff).at)
      const then = its.filter(c => !c.at || Date.parse(c.at) <= when).at(-1).now
      if (then !== await plain(of(d, part))) throw new Error(`${run} ${part}: ${staff} signed ${await plain(of(d, part))}, and it says ${then}`)
    }
  }
  check([last.status, last.signed.by.name, e.every((c, i) => !i || c.id > e[i - 1].id)], ['completed', 'Mei', true], `${run}: done and signed all the while`)
}

check([signedOnes > 12, refusedOnes > 12], [true, true], 'signed, and refused, often enough to tell')

m.done('marketing minutes signed')
