// Local PostgreSQL regression for 20261227040000 (2026-12-27 — Marketing View v2, Comments): a conversation on one part of a
// task, a sub-task, a campaign or minutes — who may read and write, whom one line goes to and whom never, what is unread and
// to whom, a reply, closed and open again, one's own words taken back and put back, the same words sent twice, a sub-task
// taken back, a page deleted. Marketing's migrations run in production's order (marketing-db.mjs): the functions are as the last of
// them left them (who may delete another's, and whose buddy comes with one: validate-marketing-tags.mjs). No live I/O.
import { randomUUID } from 'node:crypto'
import { id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

// Its last one is run again at the end: before the one that gives mkt_task_create an argument more.
const m = await marketingDb({ before: '20261231040000_marketing_in_charge_and_day_kind.sql' })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

await asSystem()
// Production's notices know whether a phone was told (web push, 2026-10-06); the stand-in does not.
await q('ALTER TABLE public.app_notifications ADD COLUMN push_taken_at timestamptz, ADD COLUMN pushed_at timestamptz')
// A person's own cells over their title's (People › Permissions), as production keeps them.
await q('CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text)')

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const NOBODY = id(777)
await q(`INSERT INTO public.users (id, name, email, is_active) VALUES ('${id(6)}', 'Nur', 'nur@x.my', false)`)
await q(`INSERT INTO public.hr_staff_costs (id, employee_name, first_name, user_id, title_id, department_id, status) VALUES ('${id(17)}', 'NUR AIN', 'Nur', '${id(6)}', '${id(303)}', '${id(201)}', 'active')`)
const NUR = id(17)

const task = async (title, stages, who = U.josiah) => {
  await as(who, MANAGER)
  return one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [CAR, title, JSON.stringify(stages)])
}
// Josiah opens it; Mei designs, Ali posts; Josiah says yes to the design.
const t = await task('CNY banner', [{ name: 'Design', who: S.mei, sla: 3, appr: [S.josiah], form: [{ label: 'Artwork', type: 'File' }, { label: 'Copy', type: 'Text' }] }, { name: 'Post', who: S.ali, sla: 1 }])
const talk = (key, user = U.siti, actions = VIEW) => as(user, actions).then(() => one('SELECT public.mkt_talk($1)', [key]))
const counts = (user, actions = VIEW) => as(user, actions).then(() => one('SELECT public.mkt_talk_counts()'))
/** What the buddies bring: what stands unread in their bell. */
const calls = (user, actions = VIEW) => as(user, actions).then(() => one('SELECT public.mkt_buddy_calls()')).then(l => l.filter(c => c.data.type === 'comment'))
/** Said by somebody: a new conversation (its part, or null for a reply to `thread`). */
const say = (user, key, thread, body, { names = [], at = null, say: own = randomUUID(), actions = VIEW } = {}) =>
  as(user, actions).then(() => one('SELECT public.mkt_talk_say($1, $2, $3, $4, $5::uuid[], $6::jsonb)', [key, thread, own, body, names, at && JSON.stringify(at)]))
const no = async (user, actions, text, params, pattern, what) => { await as(user, actions); await refuses(text, params, pattern, what) }
const sayNo = (key, thread, body, at, pattern, what, user = U.siti, actions = VIEW) =>
  no(user, actions, 'SELECT public.mkt_talk_say($1, $2, $3, $4, $5::uuid[], $6::jsonb)', [key, thread, randomUUID(), body, [], at && JSON.stringify(at)], pattern, what)
const lines = async (user, type = 'comment') => (await peek(`SELECT title, body, ref_kind AS kind, ref_id AS ref, data, read_at IS NOT NULL AS read, pushed_at IS NOT NULL AS pushed
                                                              FROM public.app_notifications WHERE user_id = $1 AND data ->> 'type' = $2 ORDER BY created_at, id`, [user, type]))
const told = async (who = U) => Object.fromEntries((await Promise.all(Object.entries(who).map(async ([k, u]) => [k, (await lines(u)).length]))).filter(([, n]) => n))
const ART = 'f:0:0:Artwork|3f0e6a54-0000-4000-8000-000000000001'

// ── Nobody but its functions, nobody but Marketing ──────────────────────────────────────────────────────────────────
for (const table of ['mkt_threads', 'mkt_thread_says', 'mkt_thread_reads']) await no(U.josiah, MANAGER, `SELECT * FROM public.${table}`, [], /permission denied/, `${table}: function-only`)
for (const [what, text, params] of [
  ['mkt_talk', 'SELECT public.mkt_talk($1)', [t.track]], ['mkt_talk_counts', 'SELECT public.mkt_talk_counts()', []],
  ['mkt_talk_say', `SELECT public.mkt_talk_say($1, $2, $3, 'x', '{}', '{"part":"top"}')`, [t.track, randomUUID(), randomUUID()]],
  ['mkt_talk_done', 'SELECT public.mkt_talk_done($1, true)', [randomUUID()]], ['mkt_talk_cut', 'SELECT public.mkt_talk_cut($1, true)', [randomUUID()]],
  ['mkt_talk_read', `SELECT public.mkt_talk_read('{}')`, []]]) {
  await no(U.lee, [], text, params, /not open to your account/, `${what}: Marketing · View`)
  await as(null, [], 'anon')
  await refuses(text, params, /permission denied/, `${what}: not the publishable key's`)
}
await as(U.josiah, MANAGER)
for (const fn of [`mkt_talk_doc('x')`, `mkt_talk_page(NULL, NULL)`, `mkt_talk_whole('{}')`, `mkt_talk_tell(NULL, '{}', false)`]) await refuses(`SELECT public.${fn}`, [], /permission denied/, `${fn}: nobody's to call`)
check(await peek(`SELECT t, mode FROM public.audit_registered WHERE t LIKE 'mkt_thread%' ORDER BY t`), [{ t: 'mkt_thread_reads', mode: 'none' }, { t: 'mkt_thread_says', mode: 'none' }, { t: 'mkt_threads', mode: 'all' }], 'each with its line in the audit registry')

// ── An empty page ───────────────────────────────────────────────────────────────────────────────────────────────────
let p = await talk(t.track.toLowerCase())
check([p.doc, p.threads, p.me, p.user], [{ kind: 'task', id: t.id, code: t.track, name: 'CNY banner' }, [], S.siti, U.siti], 'a page by its ID, however it is written')
check(p.people.map(x => [x.first, x.login]), [['Ali', true], ['Kai', false], ['Mei', true], ['Nur', false], ['SIA', true], ['Siti', true]], 'whom one may name: Marketing’s people, and who has no login to hear it with')
check((await talk(t.id)).doc.code, t.track, 'or by its database id')
check([await talk('TSK-CAR-9999-001'), await talk(''), await talk(NOBODY)], [null, null, null], 'no such page: nothing')

// ── A new conversation, on a photo ──────────────────────────────────────────────────────────────────────────────────
const c1 = randomUUID()
p = await say(U.siti, t.track, c1, '  Sofa moved left.\r\n\r\n\r\n\r\nOK?  ', { at: { part: ART, name: ' Artwork ', x: 0.62, y: 0.5 } })
check(p.threads.map(x => [x.id, x.part, x.name, x.x, x.y, x.quote, x.gone, x.doneAt, x.fresh]), [[c1, ART, 'Artwork', 0.62, 0.5, null, null, null, false]], 'it stands on its part, on the very spot; read by whoever wrote it')
check(p.threads[0].says.map(x => [x.who, x.by, x.mine, x.body, x.names]), [['Siti', S.siti, true, 'Sofa moved left.\n\nOK?', []]], 'what was said, its words tidied, its lines kept')
check(await told(), { mei: 1 }, 'Mei has the stage: one line to her, nobody else, never the writer')
check((await lines(U.mei)).map(x => [x.title, x.body, x.kind, x.ref, x.read, x.pushed]), [['Siti commented on Artwork', 'Sofa moved left. OK?', 'mkt_project', t.track, false, false]], 'who, on what, and the words; a phone may be told')
check((await lines(U.mei))[0].data, { type: 'comment', track: t.track, on: 'task', thread: c1, say: p.threads[0].says[0].id, name: 'CNY banner', by: p.threads[0].says[0].by, who: 'Siti' }, 'and the very place it is about')

p = await talk(t.track, U.mei)
check([p.threads[0].fresh, p.threads[0].says[0].mine], [true, false], 'unread to whom it told')
check((await talk(t.track, U.ali)).threads[0].fresh, false, 'nobody else has it unread')
check([await counts(U.mei), (await calls(U.mei)).map(c => [c.first, c.ref, c.data.thread])], [{ rows: [{ doc: t.id, n: 1, fresh: true, one: c1 }] }, [['Siti', t.track, c1]]], 'the lists’ small bubble, and what the buddies bring')
check([await counts(U.ali), await calls(U.ali)], [{ rows: [{ doc: t.id, n: 1, fresh: false, one: c1 }] }, []], 'to Ali it is open, not unread')
// Whoever wrote it is called by the name they go by now; the line in the bell keeps the one it was sent under.
await asSystem()
const [was] = await peek('SELECT first_name AS name FROM public.hr_staff_costs WHERE id = $1', [S.siti])
await asSystem()
await q('UPDATE public.hr_staff_costs SET first_name = $2 WHERE id = $1', [S.siti, 'Nor'])
check([(await talk(t.track, U.mei)).threads[0].says[0].who, (await calls(U.mei))[0].first, (await lines(U.mei))[0].title], ['Nor', 'Nor', 'Siti commented on Artwork'], 'called by the name they go by now')
await asSystem()
await q('UPDATE public.hr_staff_costs SET first_name = $2 WHERE id = $1', [S.siti, was.name])

// Sent again after its answer was lost on the way: there once.
const own = randomUUID()
const c2 = randomUUID()
await say(U.siti, t.track, c2, 'Whose are the words?', { at: { part: 'f:0:1:Copy', name: 'Copy', quote: 'Old sofa  out,\n new sofa in.' }, say: own })
p = await say(U.siti, t.track, c2, 'Whose are the words?', { at: { part: 'f:0:1:Copy', name: 'Copy', quote: 'Old sofa  out,\n new sofa in.' }, say: own })
check([p.threads.length, p.threads[0].id, p.threads[0].says.length, p.threads[0].quote, p.threads[0].x], [2, c2, 1, 'Old sofa out, new sofa in.', null], 'pressed twice it is said once; the newest first; the words that were selected are kept')
check(await told(), { mei: 2 }, 'and told once')
check([p.first, (await say(U.siti, t.track, c2, 'Whose words are these?', { at: { part: 'f:0:1:Copy', name: 'Copy' }, say: own })).first], [false, true], 'other words by now: the first ones stand, and it says so')
check((await talk(t.track)).threads.find(x => x.id === c2).says.map(x => x.body), ['Whose are the words?'], 'nothing is written over')

// ── What is refused ─────────────────────────────────────────────────────────────────────────────────────────────────
await sayNo(t.track, randomUUID(), '   ', { part: 'top' }, /1 to 600 characters/, 'words')
await sayNo(t.track, randomUUID(), 'x'.repeat(601), { part: 'top' }, /1 to 600 characters/, 'that fit')
await sayNo(t.track, null, 'x', { part: 'top' }, /Nothing to send/, 'an id of its own')
await sayNo(t.track, randomUUID(), 'x', null, /conversation is not there/, 'a reply to nothing')
await sayNo('TSK-CAR-9999-001', randomUUID(), 'x', { part: 'top' }, /page is not there/, 'a page that is there')
for (const at of [{ x: 1.2, y: 0.5 }, { x: -0.1, y: 0.5 }, { x: 0.5 }, { x: 'a', y: 0.5 }]) await sayNo(t.track, randomUUID(), 'x', { part: 'top', ...at }, /between 0 and 1/, `a spot on the photo: ${JSON.stringify(at)}`)
p = await say(U.siti, t.track, randomUUID(), 'At the very corner', { at: { part: ART, name: 'Artwork', x: 0, y: 1 } })
check([p.threads[0].x, p.threads[0].y], [0, 1], 'its corners count')
const corner = p.threads[0].id
check(await peek1('SELECT count(*)::int FROM public.mkt_threads'), 3, 'a refusal keeps nothing')

// ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const read = (user, says) => as(user, VIEW).then(() => q('SELECT public.mkt_talk_read($1::uuid[])', [says]))
/** The last one shown of each conversation, as a page or the bell has it. */
const shown = async (user, threads) => (await talk(t.track, user)).threads.filter(x => !threads || threads.includes(x.id)).map(x => x.says.at(-1).id)
await read(U.mei, await shown(U.mei, [c1]))
check((await talk(t.track, U.mei)).threads.map(x => [x.id, x.fresh]), [[corner, true], [c2, true], [c1, false]], 'read one by one')
check((await lines(U.mei)).map(x => x.read), [true, false, false], 'with its line in the bell')
check((await calls(U.mei)).map(c => c.data.thread), [corner, c2], 'the newest one unread first')
await read(U.mei, await shown(U.mei))
check([(await calls(U.mei)).length, (await lines(U.mei)).filter(x => !x.read).length], [0, 0], 'or all at once')
// What came in between is still to be read: only as far as what was shown.
const saw = await shown(U.mei, [c1])
await say(U.siti, null, c1, 'Wait, not yet.')
await read(U.mei, saw)
check([(await talk(t.track, U.mei)).threads.find(x => x.id === c1).fresh, (await lines(U.mei)).at(-1).read, (await calls(U.mei))[0].body], [true, false, 'Wait, not yet.'], 'nobody has read what they were not shown')
await read(U.mei, await shown(U.mei, [c1]))
check([(await calls(U.mei)).length, (await lines(U.mei)).at(-1).read], [0, true], 'until they were')
await read(U.mei, saw)
check((await counts(U.mei)).rows[0].fresh, false, 'and never back')
await read(U.ali, [])
check(await peek1('SELECT count(*)::int FROM public.mkt_thread_reads WHERE user_id = $1', [U.ali]), 0, 'which marks nothing that was never theirs')

// ── A reply ─────────────────────────────────────────────────────────────────────────────────────────────────────────
p = await say(U.mei, null, c1, '@Siti yes. @Kai too, @Nur too.', { names: [S.siti, S.kai, NUR, S.lee, NOBODY] })
check(p.threads[0].id === c1 && p.threads[0].says.map(x => [x.who, x.mine]), [['Siti', false], ['Siti', false], ['Mei', true]], 'under what was said; the conversation last spoken in comes first')
check(p.threads[0].says[2].names.sort(), [S.siti, S.kai, NUR].sort(), 'named: Marketing’s people alone')
check((await lines(U.siti)).map(x => [x.title, x.data.thread]), [['Mei replied on Artwork', c1]], 'whoever is in the conversation is told, once — named and in it is one line')
check(await told({ ...U, nur: id(6) }), { mei: 4, siti: 1 }, 'nobody without a login, or with one that is closed, nor Finance’s Lee')
check((await counts(U.siti)).rows, [{ doc: t.id, n: 3, fresh: true, one: null }], 'several open: no one of them to open')
// Answering is reading.
await say(U.siti, null, c1, 'Good.')
check((await lines(U.siti)).map(x => x.read), [true], 'whoever answers has read it')
await say(U.ali, null, c1, 'Mine too?')
check([(await lines(U.siti)).length, (await lines(U.mei)).length], [2, 6], 'both hear of it')
// Kai was named before; a login for him now, and he is in it.
await asSystem()
await q(`INSERT INTO public.users (id, name, email) VALUES ('${id(7)}', 'Kai', 'kai@x.my')`)
await q(`UPDATE public.hr_staff_costs SET user_id = '${id(7)}' WHERE id = '${S.kai}'`)
await say(U.siti, null, c1, 'Yes.')
check((await lines(id(7))).length, 1, 'somebody named once is in the conversation')
// Whoever left Marketing hears no more of it, though they wrote there or were named; a director whose title opens it does; a cell
// of one's own wins over the title.
await asSystem()
await q(`INSERT INTO public.departments (id, name, segment_key) VALUES ('${id(299)}', 'Showroom', 'other') ON CONFLICT DO NOTHING`)
const heard = async (what, moved) => {
  await asSystem()
  await q('DELETE FROM public.app_notifications')
  await say(U.siti, null, c1, what)
  return (await told({ ali: U.ali, kai: id(7), mei: U.mei })) ?? moved
}
check(await heard('Everybody?'), { ali: 1, kai: 1, mei: 1 }, 'while they are Marketing’s')
await asSystem()
const [home] = await peek('SELECT department_id AS dep, title_id AS title FROM public.hr_staff_costs WHERE id = $1', [S.ali])
await q('UPDATE public.hr_staff_costs SET department_id = $1 WHERE id = ANY ($2::uuid[])', [id(299), [S.ali, S.kai]])
check(await heard('Still?'), { mei: 1 }, 'gone from Marketing, neither who wrote nor who was named')
await asSystem()
await q(`INSERT INTO public.titles (id, name, template_id) VALUES ('${id(398)}', 'DIRECTOR', '${id(399)}')`)
await q(`INSERT INTO public.permission_template_grants (template_id, function_key, action) VALUES ('${id(399)}', 'marketing', 'view')`)
await q('UPDATE public.hr_staff_costs SET title_id = $1 WHERE id = $2', [id(398), S.ali])
check(await heard('And a director?'), { ali: 1, mei: 1 }, 'a title that opens Marketing does')
await asSystem()
await q(`INSERT INTO public.user_permission_cells (user_id, function_key, action, scope) VALUES ('${U.ali}', 'marketing', 'view', NULL)`)
check(await heard('Held back?'), { mei: 1 }, 'but for a cell of one’s own that takes it away')
await asSystem()
await q('DELETE FROM public.user_permission_cells')
await q('UPDATE public.hr_staff_costs SET department_id = $1, title_id = $2 WHERE id = $3', [home.dep, home.title, S.ali])
await q('UPDATE public.hr_staff_costs SET department_id = $1 WHERE id = $2', [home.dep, S.kai])

// ── The page's person: whoever it waits for ─────────────────────────────────────────────────────────────────────────
await as(U.mei, STAFF)
await q(`SELECT public.mkt_stage_accept($1)`, [t.id])
await q(`SELECT public.mkt_stage_save($1, '{"vals":{"Copy":"Old sofa out, new sofa in.","Artwork":"https://x.my/a.png"}}')`, [t.id])
await q(`SELECT public.mkt_stage_submit($1)`, [t.id])
await asSystem()
await q('DELETE FROM public.app_notifications')
await say(U.siti, t.track, randomUUID(), 'On the whole of it', { at: { part: 'top' } })
check((await lines(U.josiah)).map(x => [x.title, x.ref]), [['Siti commented on CNY banner', t.track]], 'sent for a yes, it waits for Josiah; about the whole page, the page’s name says so')
check(await told(), { josiah: 1 }, 'he alone')
await say(U.siti, t.track, randomUUID(), 'On the design', { at: { part: 's:0', name: 'Design' } })
check(await told(), { josiah: 2, mei: 1 }, 'on somebody’s stage: that person too')
await say(U.siti, t.track, randomUUID(), 'On what comes', { at: { part: 's:1', name: 'Post' } })
check(await told(), { josiah: 3, mei: 1, ali: 1 }, 'on a stage to come: whose it will be')
await say(U.josiah, t.track, randomUUID(), 'My own turn', { at: { part: 'top' } })
check(await told(), { josiah: 3, mei: 1, ali: 1 }, 'the page’s person writes: nobody to tell')
// Waiting for the PIC alone — nobody's login —, it is still somebody's: whoever has the stage.
await asSystem()
const [level] = await peek('SELECT appr FROM public.mkt_stages WHERE project_id = $1 AND idx = 0', [t.id])
await q(`UPDATE public.mkt_stages SET appr = '["pic"]' WHERE project_id = $1 AND idx = 0`, [t.id])
await q('DELETE FROM public.app_notifications')
await say(U.siti, t.track, randomUUID(), 'Has Kelvin seen it?', { at: { part: 'top' } })
check(await told(), { mei: 1 }, 'while a PIC has it, whose stage it is')
await asSystem()
await q('UPDATE public.mkt_stages SET appr = $2::jsonb WHERE project_id = $1 AND idx = 0', [t.id, JSON.stringify(level.appr)])
// The shared login is nobody's record.
const boss = randomUUID()
p = await say(U.boss, t.track, boss, 'Bigger', { at: { part: 's:0', name: 'Design' }, actions: MANAGER })
check(p.threads[0].says.map(x => [x.who, x.by, x.mine]), [['Principal', null, true]], 'the shared login writes under its own name')
await say(U.mei, null, boss, 'Done.')
check((await lines(U.boss)).map(x => x.title), ['Mei replied on Design'], 'and hears the answer')

// ── Done, and open again ────────────────────────────────────────────────────────────────────────────────────────────
const done = (user, thread, on) => as(user, VIEW).then(() => one('SELECT public.mkt_talk_done($1, $2)', [thread, on]))
const of = (page, thread) => page.threads.find(x => x.id === thread)
const before = (await counts(U.ali)).rows[0].n
p = await done(U.ali, c1, true)
check([of(p, c1).doneAt !== null, of(p, c1).doneBy], [true, 'Ali'], 'anybody of the page closes it; who did is kept')
const when = of(p, c1).doneAt
check(of(await done(U.mei, c1, true), c1), { ...of(p, c1), says: of(await talk(t.track, U.mei), c1).says, doneAt: when, doneBy: 'Ali' }, 'closed twice: as it was')
check((await counts(U.ali)).rows[0].n, before - 1, 'it is not among the open ones')
p = await done(U.mei, c1, false)
check([of(p, c1).doneAt, of(p, c1).doneBy], [null, null], 'open again')
await done(U.ali, c1, true)
p = await say(U.siti, null, c1, 'One more thing')
check(of(p, c1).doneAt, null, 'a reply opens it again')
await no(U.ali, VIEW, 'SELECT public.mkt_talk_done($1, true)', [randomUUID()], /conversation is not there/, 'one that is there')

// ── One's own words taken back ──────────────────────────────────────────────────────────────────────────────────────
const cut = (user, words, on) => as(user, VIEW).then(() => one('SELECT public.mkt_talk_cut($1, $2)', [words, on]))
await asSystem()
await q('DELETE FROM public.app_notifications')
const c3 = randomUUID()
const w1 = randomUUID()
await say(U.siti, t.track, c3, 'Oops', { at: { part: 's:1', name: 'Post' }, say: w1 })
check(await told(), { josiah: 1, ali: 1 }, 'said')
await no(U.ali, STAFF, 'SELECT public.mkt_talk_cut($1, true)', [w1], /Only whoever wrote/, 'a colleague takes back nobody else’s')
p = await cut(U.siti, w1, true)
check([of(p, c3), await told()], [undefined, {}], 'nothing left in it: it stands nowhere, and nobody’s bell has it')
check((await counts(U.ali)).rows[0].n, (await talk(t.track, U.ali)).threads.filter(x => !x.doneAt).length, 'nor does a list count it')
p = await cut(U.siti, w1, false)
check([of(p, c3).says.map(x => x.body), await told()], [['Oops'], { josiah: 1, ali: 1 }], 'Undo puts it back, and the lines with it')
check((await lines(U.ali)).map(x => [x.title, x.read, x.pushed]), [['Siti commented on Post', false, true]], 'without a second ring')
await cut(U.siti, w1, false)
check((await lines(U.ali)).length, 1, 'put back twice: once')
await say(U.ali, null, c3, 'What was it?')
p = await cut(U.siti, w1, true)
check(of(p, c3).says.map(x => x.who), ['Ali'], 'what others said stays')
await asSystem()
await q(`UPDATE public.mkt_thread_says SET deleted_at = now() - interval '2 hours' WHERE id = $1`, [w1])
await no(U.siti, VIEW, 'SELECT public.mkt_talk_cut($1, false)', [w1], /no longer be put back/, 'within the hour')
check(await peek1('SELECT body FROM public.mkt_thread_says WHERE id = $1', [w1]), 'Oops', 'its row stays')

// ── A sub-task's own page ───────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q(`UPDATE public.mkt_stages SET status = 'accepted', split = true WHERE project_id = $1 AND idx = 0`, [t.id])
await q('DELETE FROM public.app_notifications')
await as(U.mei, STAFF)
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const sub = await one(`SELECT public.mkt_subtask_add($1, 'Cut-outs', $2, $3::date)`, [t.id, S.siti, today])
const code = `${t.track}-S1`
const c4 = randomUUID()
p = await say(U.ali, code, c4, 'White background?', { at: { part: 'brief', name: 'Brief' } })
check([p.doc, p.threads.map(x => x.id)], [{ kind: 'task', id: sub.subtask, code, name: 'Cut-outs' }, [c4]], 'it stands on the sub-task’s page')
check((await lines(U.siti)).map(x => [x.title, x.ref]), [['Ali commented on Brief', code]], 'its person is told, and led to its page')
check(of(await talk(t.track), c4), undefined, 'not on its task’s')
check((await counts(U.ali)).rows.find(x => x.doc === sub.subtask), { doc: sub.subtask, n: 1, fresh: false, one: c4 }, 'its own row in the lists')
await as(U.siti, STAFF)
await q('SELECT public.mkt_subtask_take($1, true)', [sub.subtask])
await q(`SELECT public.mkt_subtask_save($1, '{"notes":"All five"}')`, [sub.subtask])
await q('SELECT public.mkt_subtask_deliver($1)', [sub.subtask])
await say(U.ali, code, randomUUID(), 'All of them?', { at: { part: 'top' } })
check((await lines(U.mei)).map(x => x.title), ['Ali commented on Cut-outs'], 'delivered, it waits for whoever gave it')
await as(U.mei, STAFF)
await q('SELECT public.mkt_subtask_remove($1)', [sub.subtask])
p = await talk(t.track)
check([of(p, c4).gone, of(p, c4).says[0].body, p.threads.filter(x => x.gone).length], ['Cut-outs', 'White background?', 2], 'taken back: what was said there stands on its task’s page')
check([(await talk(code)).doc.code, of(await talk(code), c4).gone], [t.track, 'Cut-outs'], 'its own page is gone: what leads there leads to its task’s')
check(await talk('TSK-CAR-9999-001-S1'), null, 'of a task that is there')
p = await say(U.siti, null, c4, 'It was.')
check([p.doc.code, (await lines(U.ali)).at(-1).ref], [t.track, t.track], 'an answer to it leads there')

// ── A campaign, and minutes ─────────────────────────────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
const camp = await one(`SELECT public.mkt_campaign_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ sub: CAR, name: 'Warm Home', from: today, until: today, offers: [{ id: 'o7', kind: 'discount', text: 'RM 500 off' }] })])
const c5 = randomUUID()
p = await say(U.siti, camp.code, c5, 'First month only?', { at: { part: 'offer:o7', name: 'Offer' } })
check([p.doc, p.threads[0].part], [{ kind: 'campaign', id: camp.id, code: camp.code, name: 'Warm Home' }, 'offer:o7'], 'on an offer, by its own id')
check((await lines(U.josiah)).map(x => [x.title, x.ref, x.data.on]).at(-1), ['Siti commented on Offer', camp.code, 'campaign'], 'whoever made the campaign is told')
await asSystem()
await q(`INSERT INTO public.mkt_minutes_templates (id, name, created_by) VALUES ('${id(501)}', 'Talked over', '${U.josiah}') ON CONFLICT DO NOTHING`)
await q(`INSERT INTO public.mkt_minutes_versions (template_id, version, fields, rules) VALUES ('${id(501)}', 1, '[]', '{}')`)
const [min] = await q(`INSERT INTO public.mkt_minutes (project_id, template_id, template_version, title, created_by) VALUES ($1, '${id(501)}', 1, 'Kickoff', '${U.mei}') RETURNING id, code`, [t.id])
const c6 = randomUUID()
p = await say(U.siti, min.code, c6, 'Who writes it?', { at: { part: 'p:who', name: 'Who' } })
check([p.doc, (await lines(U.mei)).at(-1).ref], [{ kind: 'minutes', id: min.id, code: min.code, name: 'Kickoff' }, min.code], 'on minutes: whoever wrote them')
check((await counts(U.siti)).rows.map(x => x.doc).sort(), [t.id, camp.id, min.id].sort(), 'each page counted by itself')

// ── A page that is deleted, and comes back ──────────────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
await q('SELECT public.mkt_campaign_delete($1)', [camp.id])
check([await talk(camp.code), (await counts(U.josiah)).rows.some(x => x.doc === camp.id), (await calls(U.josiah)).some(c => c.data.thread === c5)], [null, false, false], 'deleted: its comments are counted nowhere, and the buddies are quiet about it')
await sayNo(null, c5, 'x', null, /page is not there/, 'nor written')
await as(U.josiah, MANAGER)
await q('SELECT public.mkt_campaign_restore($1)', [camp.id])
check([of(await talk(camp.code), c5).says.length, (await calls(U.josiah)).some(c => c.data.thread === c5)], [1, true], 'put back, they are there')
await as(U.josiah, MANAGER)
await q('SELECT public.mkt_project_delete($1)', [t.id])
check([await talk(t.track), await talk(min.code), (await counts(U.mei)).rows.map(x => x.doc)], [null, null, [camp.id]], 'a task deleted takes its minutes’ along')

// ── Run again ───────────────────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
const n = await peek1('SELECT count(*)::int FROM public.mkt_thread_says')
await m.run('20261227210500_marketing_buddies_bring_tags.sql')
check(await peek1('SELECT count(*)::int FROM public.mkt_thread_says'), n, 'the last one run again, everything is there')

m.done('marketing comments')
