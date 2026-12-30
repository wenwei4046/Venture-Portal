// Local PostgreSQL regression for 20261227060000 (2026-12-27 — Marketing View v2, Minutes and Builder › Minutes): minutes that stand
// on their own, linked to no task, to one or to many — kept as typed by two people at once, done with what has to be filled in,
// signed by whoever wrote them, approved by the PIC on a link of their own; an action item made a task; the templates' sections,
// signs and people; a project's own minutes as they were. Marketing's migrations run in production's order (marketing-db.mjs), then
// this one, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227060000_marketing_minutes_v3.sql'
// Built on this one: it runs after it.
const AFTER = '20261227200200_marketing_who_has_left.sql'
// …and the one that takes the PIC off the minutes again: what this one brought is held here as it was then.
const m = await marketingDb({ skip: [MIG, AFTER, '20261227220000_marketing_minutes_signed_by_all.sql', '20261228030000_marketing_one_due_day.sql', '20261228041000_marketing_one_name.sql',
  // …which this one is written over (the board names who left).
  '20261231040000_marketing_in_charge_and_day_kind.sql'] })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// Each function it changes and how many of its lines that takes: whatever else stands in it before — others change other statements
// of some of them — stands in it afterwards.
const SWAPPED = {
  'mkt_minutes_check(jsonb, jsonb, boolean)': 3, 'mkt_minutes_value(jsonb, jsonb)': 2, 'mkt_minutes_publish(uuid, integer)': 2, 'mkt_minutes_discard(uuid, integer)': 1, 'mkt_minutes_duplicate(uuid)': 2,
  'mkt_minutes_delete(uuid, integer)': 0, 'mkt_minutes_templates()': 3, 'mkt_minutes_picker()': 1, 'mkt_minutes_fill(uuid, integer, jsonb)': 1, 'mkt_minutes_sign(uuid)': 1, 'mkt_minutes_send(uuid, integer)': 1, 'mkt_campaign_link(uuid, text, uuid, boolean)': 1,
  'mkt_campaign_whole(uuid)': 1, 'mkt_lib_unfiled(text)': 1, 'mkt_lib_uses(uuid[])': 1, 'mkt_new_task(jsonb)': 1, 'mkt_pic_stage_file(text, text)': 1, 'mkt_pic_may_read(text)': 0, 'mkt_talk_doc(text)': 2, 'mkt_talk_counts()': 1, 'mkt_calendar(date, date)': 6,
}
const linesOf = async sig => (await peek1(`SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${sig}`])).split(/\r?\n/).map(l => l.trim()).filter(Boolean)
const before = new Map()
for (const sig in SWAPPED) before.set(sig, await linesOf(sig))

const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const ym = await peek1(`SELECT to_char((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYMM')`)
const day = n => peek1(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + $1::integer)::text`, [n])
const [D7, Y3] = [await day(7), await day(-3)]
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const no = async (user, actions, text, params, pattern, what) => { await as(user, actions); await refuses(text, params, pattern, what) }

// ── Before it: production's one template, and a task written with minutes ───────────────────────────────────────────
// The template production holds (its six fields, its rules), published.
const OLD_FIELDS = [
  { id: 'a1', name: 'Monthly Report X Dream Crafter', type: 'Title', req: false, pic: true, lock: false }, { id: 'a2', name: 'Project (from Projects)', type: 'Project link', req: true, pic: true, lock: true },
  { id: 'a3', name: 'Meeting date', type: 'Date', req: true, pic: true, lock: false }, { id: 'a4', name: 'Attendees', type: 'People', req: true, pic: true, lock: true },
  { id: 'a5', name: 'Ideation', type: 'Long text', req: false, pic: true, lock: false, help: 'What we could do' }, { id: 'a6', name: 'Signatures', type: 'Signature', req: true, pic: true, lock: false }]
const OLD_RULES = { sign: false, pic: false, picAll: false, project: true, file: true, lock: true }
await as(U.josiah, MANAGER)
const old = await one(`SELECT public.mkt_minutes_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ name: 'New minutes', fields: OLD_FIELDS, rules: OLD_RULES })])
await q(`SELECT public.mkt_minutes_publish($1, $2)`, [old.id, old.rev])
const oldTask = (await one(`SELECT public.mkt_task_create($1, 'quick', 'Kickoff first', 'other', '', $2::jsonb, NULL, NULL, $3::jsonb)`,
  [CAR, JSON.stringify([{ name: 'Do', who: S.mei, sla: 2, appr: [], form: [] }]), JSON.stringify({ template: old.id, sign: false, vals: { 'Meeting date': today, Attendees: [S.mei, S.ali], Ideation: 'A brighter wall' } })])).id
const oldMin = (await peek(`SELECT id, code FROM public.mkt_minutes`))[0]

await asSystem()
await m.run(MIG)
const ranOnce = new Map()
for (const sig in SWAPPED) ranOnce.set(sig, await linesOf(sig))
await m.run(MIG)
for (const [sig, lines] of Object.entries(SWAPPED)) {
  const [now, left] = [await linesOf(sig), await linesOf(sig)]
  const gone = before.get(sig).filter(l => (left.includes(l) ? left.splice(left.indexOf(l), 1) && false : true))
  check([gone.length, left.length > 0], [lines, true], `${sig}: its own statement, and nothing else of it`)
  check(now, ranOnce.get(sig), `${sig}: run twice, changed once`)
}
await m.run(AFTER)
check(await q(`SELECT minutes_id AS m, project_id AS p FROM public.mkt_minutes_links`), [{ m: oldMin.id, p: oldTask }], 'what was linked is carried over, once')
check((await peek(`SELECT mode, reads, omit FROM public.audit_registered WHERE t IN ('mkt_minutes', 'mkt_minutes_links') ORDER BY t`)).map(x => [x.mode, x.reads]), [['all', ['marketing']], ['all', ['marketing']]], 'both on the audit trail')
check((await q(`SELECT tab_id FROM public.permission_page_tabs WHERE page = '/marketing/meeting-minutes/[id]'`))[0].tab_id, 'mkt.projects', 'its page stands on the Projects tab')
for (const t of ['mkt_minutes', 'mkt_minutes_links']) await no(U.josiah, MANAGER, `SELECT * FROM public.${t}`, [], /permission denied/, `${t} is nobody’s to read`)
await no(U.josiah, MANAGER, `SELECT public.mkt_minutes_tell($1, 'x', 'y', 'z')`, [oldMin.id], /permission denied/, 'the helpers are nobody’s to call')

// ── The five drafts, and the one that was there ─────────────────────────────────────────────────────────────────────
const templates = () => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_minutes_templates()`)).then(r => r.templates)
const seeded = await templates()
check(seeded.map(t => [t.name, t.icon, t.version, t.changed, t.rules.pic, t.fields.length - 3]), [['New minutes', null, 1, false, false, 3], ['Weekly meeting', 'repeat', 0, true, false, 5], ['Kickoff', 'flag', 0, true, true, 8],
  ['Fair briefing', 'store', 0, true, true, 6], ['Monthly review', 'pie', 0, true, true, 7], ['Photo shoot', 'camera', 0, true, true, 6]], 'the five of the handoff are drafts beside the one there')
check(seeded.every(t => t.people.length === 0) && !JSON.stringify(seeded).includes('Hafiz'), true, 'and name nobody')
const kick = seeded.find(t => t.name === 'Kickoff')
check(kick.fields.slice(3).map(f => [f.name, f.type, f.ask ?? null, f.req, f.pic]), [['Objective', 'Long text', null, true, true], ['Deliverables', 'Table', null, true, true], ['Discussion', 'Table', 'points', false, true],
  ['Decisions', 'Table', 'decide', true, true], ['Budget', 'Long text', null, false, false], ['Action items', 'Table', 'action', true, true], ['Next meeting', 'Date', null, false, true], ['Signatures', 'Signature', null, true, true]], 'each section a kind the data has, and which of the page’s it is')

// ── The Builder ─────────────────────────────────────────────────────────────────────────────────────────────────────
const form = (tid, rev, patch, publish = false, user = U.josiah, actions = MANAGER, key = null) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_form_save($1, $2, $3::jsonb, $4, $5)`, [tid, rev, JSON.stringify(patch), publish, key]))
const formNo = (tid, rev, patch, pattern, what, publish = false, user = U.josiah, actions = MANAGER) => no(user, actions, `SELECT public.mkt_minutes_form_save($1, $2, $3::jsonb, $4)`, [tid, rev, JSON.stringify(patch), publish], pattern, what)
await formNo(id(9001), null, { name: 'Mine' }, /the manager's/, 'a template is the manager’s', false, U.mei, MAKER)
const sk = await form(kick.id, kick.rev, {}, true)
check([sk.version, sk.rev, sk.name], [1, kick.rev, 'Kickoff'], 'a draft saved as it is: what new minutes start from')
const TOP = [{ id: 'title', name: 'Kickoff', type: 'Title', pic: true }, { id: 'project', name: 'Project (from Projects)', type: 'Project link', pic: true, lock: true }, { id: 'people', name: 'Attendees', type: 'People', pic: true, lock: true }]
const two = await form(id(9002), null, { name: ' kickoff ', icon: 'note', people: [S.mei, S.ali], fields: [...TOP.map(f => ({ ...f, name: f.type === 'Title' ? 'kickoff' : f.name })), { id: 'x1', name: 'Discussion', type: 'Table', req: true, pic: true, ask: 'points', cols: [{ name: 'Topic', type: 'Text' }, { name: 'Notes', type: 'Text' }] }], rules: { pic: true } }, true)
check([two.name, two.version], ['kickoff 2', 1], 'two never share a name: the second gets a number')
const twoNow = (await templates()).find(t => t.id === two.id)
check([twoNow.fields[0].name, twoNow.icon, twoNow.people, twoNow.published.people, twoNow.published.icon], ['kickoff 2', 'note', [S.mei, S.ali], [S.mei, S.ali], 'note'], 'headed by the name it got; its sign and its people saved with it')
await formNo(two.id, two.rev - 1, { icon: 'flag' }, /reload to see it/, 'on the count it was read at')
await formNo(two.id, two.rev, { people: [id(999)] }, /on Marketing's team/, 'somebody of the team')
await formNo(two.id, two.rev, { icon: 'Not One' }, /Not an icon/, 'an icon by name')
const three = await form(two.id, two.rev, { icon: 'flag', people: [S.siti] })
check((await templates()).find(t => t.id === two.id).published.icon, 'note', 'a draft until Save')
await as(U.josiah, MANAGER)
await q(`SELECT public.mkt_minutes_discard($1, $2)`, [two.id, three.rev])
check((({ icon, people, changed }) => [icon, people, changed])((await templates()).find(t => t.id === two.id)), ['note', [S.mei, S.ali], false], 'Undo changes: as it was saved, sign and people too')
await as(U.josiah, MANAGER)
check(two.id, id(9002), 'a new one is known by the id its browser gave it')
const copyOf = (from, to) => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_minutes_form_copy($1, $2)`, [from, to]))
const copy = await copyOf(two.id, id(9004))
check((({ name, icon, people, version }) => [name, icon, people, version])((await templates()).find(t => t.id === copy.id)), ['kickoff 2 copy', 'note', [S.mei, S.ali], 0], 'a copy has its sign and its people')
check([copy.id, (await templates()).find(t => t.id === copy.id).fields[0].name], [id(9004), 'kickoff 2 copy'], '…under the id its browser gave it, and new minutes of it are called by its own name')
const [source, twin] = [two.id, copy.id].map((t => x => t.find(y => y.id === x))(await templates()))
check([twin.fields.map(f => f.id), twin.fields.slice(1), twin.rules], [source.fields.map(f => f.id), source.fields.slice(1), source.rules], 'section by section, each under the key it has')
// What was typed on the copy before it was made: the fields as its browser has them, by the keys of the one it is made of.
const typed = await form(copy.id, copy.rev, { fields: twin.fields.map(f => (f.id === 'x1' ? { ...f, name: 'Talk' } : f)) })
check([(await templates()).find(t => t.id === copy.id).fields.at(-1).name, (await templates()).find(t => t.id === two.id).fields.at(-1).name], ['Talk', 'Discussion'], 'and what is changed on it is taken, on the copy alone')
check(typed.rev, copy.rev + 1, '…on its own count')
check([(await copyOf(two.id, id(9004))).name, (await templates()).filter(t => /copy/.test(t.name)).length], ['kickoff 2 copy', 1], 'asked twice, one copy')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_form_copy($1, $2)`, [two.id, id(9005)], /the manager's/, 'a copy is the manager’s too')
await no(U.josiah, MANAGER, `SELECT public.mkt_minutes_form_copy($1, $2)`, [id(999), id(9005)], /not there any more/, 'of one that is there')
// An answer lost on the way: the same save asked again is done once — made once, published once —, somebody else's since is not written over.
const asked = [id(9006), null, { name: 'Lost', fields: TOP }, true, U.josiah, MANAGER, id(8001)]
const once = await form(...asked)
check([once.version, await form(...asked)], [1, once], 'a new one asked for again is there once, saved once')
const twice = await form(id(9006), once.rev, { icon: 'flag' }, false, U.josiah, MANAGER, id(8002))
check(await form(id(9006), once.rev, { icon: 'flag' }, false, U.josiah, MANAGER, id(8002)), twice, 'the same change asked for again: answered as it was')
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_minutes_form_save($1, $2, $3::jsonb, false, $4)`, [id(9006), once.rev, JSON.stringify({ icon: 'note' }), id(8001)], /reload to see it/, 'an older save, after another: never written over')
await formNo(id(9007), 3, { icon: 'flag' }, /not there any more/, 'one that is gone')
await formNo(null, null, { name: 'x' }, /not there any more/, 'under some id')
await as(U.josiah, MANAGER)
await q(`SELECT public.mkt_minutes_delete($1, $2)`, [id(9006), twice.rev])
// A section keeps which it is only with the columns that section has; what is already written is kept.
const odd = await form(id(9003), null, { name: 'Odd', fields: [...TOP, { id: 'x1', name: 'Act', type: 'Table', ask: 'action', cols: [{ name: 'What', type: 'Text' }] }, { id: 'x2', name: 'Text', type: 'Long text', pre: 'Dear all' }, { id: 'x3', name: 'Pics', type: 'File', ask: 'photo' }, { id: 'x4', name: 'Where', type: 'Short text', ask: 'place' }] })
check((await templates()).find(t => t.id === odd.id).fields.slice(3).map(f => [f.ask ?? null, f.pre ?? null]), [[null, null], [null, 'Dear all'], ['photo', null], ['place', null]], 'a table without the columns is a plain table')
await formNo(odd.id, odd.rev, { fields: [...TOP, { id: 'x2', name: 'Text', type: 'Short text', pre: 'x'.repeat(201) }] }, /too long/, 'what is already written fits')
// Production's one template opened and saved: nothing of it is lost.
const keep = (await templates()).find(t => t.id === old.id)
const again = await form(keep.id, keep.rev, { icon: 'note' }, true)
const now = (await templates()).find(t => t.id === old.id)
check([again.version, now.fields, now.rules], [2, keep.fields, keep.rules], 'the template that was there survives being saved: its fields, its rules')
const picks = await as(U.mei, MAKER).then(() => one(`SELECT public.mkt_minutes_picker()`))
check(picks.map(p => [p.name, p.icon, p.version]), [['Kickoff', 'flag', 1], ['kickoff 2', 'note', 1], ['New minutes', 'note', 2]], 'what new minutes start from: the saved ones')

// ── New minutes: kept at the first change ───────────────────────────────────────────────────────────────────────────
const K = kick.fields.reduce((o, f) => ({ ...o, [f.name]: f }), {})
const N = n => id(7000 + n)
const write = (mid, rev, patch, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_write($1, $2, $3::jsonb)`, [mid, rev, JSON.stringify(patch)]))
const writeNo = (mid, rev, patch, pattern, what, user = U.mei, actions = MAKER) => no(user, actions, `SELECT public.mkt_minutes_write($1, $2, $3::jsonb)`, [mid, rev, JSON.stringify(patch)], pattern, what)
const read = (key, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_whole($1)`, [key]))
const start = { template: kick.id, version: 1 }
const task = async (title, who = S.mei, user = U.mei) => as(user, MAKER).then(() => one(`SELECT public.mkt_task_make($1, 'quick', $2, 'other', '', $3::jsonb)`, [CAR, title, JSON.stringify([{ name: 'Do', who, sla: 2, appr: [], form: [] }])])).then(r => r.id)
const [T1, T2] = [await task('Reel'), await task('Poster', S.ali)]
await as(U.mei, MAKER)
const camp = await one(`SELECT public.mkt_campaign_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ sub: CAR, name: 'CNY', from: today, until: D7 })])
await writeNo(N(1), null, start, /not open to your account/, 'new ones ask Create', U.siti, STAFF)
await writeNo(N(1), null, { ...start, version: 9 }, /template is not there/, 'a version that was saved')
await writeNo(N(1), 3, { title: 'x' }, /not there any more/, 'nothing to change')
const a = await write(N(1), null, { ...start, title: ' CNY   kickoff', people: [S.mei, S.ali], vals: { Objective: 'Sell 120' }, tasks: [T1, T2], campaign: camp.id })
check([a.code, a.rev, a.status], [`MIN-${ym}-002`, 1, 'draft'], 'an ID of the month they are made in')
const first = await read(a.code)
check([first.title, first.on, first.writer, first.people, first.vals, first.intake, first.project], [' CNY kickoff', today, S.mei, [S.mei, S.ali], { Objective: 'Sell 120' }, false, null], 'today, by whoever makes them, until somebody says otherwise')
check([first.links.map(l => l.id), first.campaigns.map(c => c.code), first.template.name, first.template.icon], [[T1, T2], [camp.code], 'Kickoff', 'flag'], 'linked to the tasks and the campaign they are for')
check([first.names[S.ali], first.mine, first.updatedBy], ['Ali', false, 'Mei'], 'everybody in them by name')
const lost = await write(N(1), null, { ...start, title: 'CNY kickoff', tasks: [T1], campaign: camp.id })
check([lost.code, lost.rev, await peek1(`SELECT count(*)::int FROM public.mkt_minutes_links WHERE minutes_id = $1`, [N(1)])], [a.code, 2, 2], 'sent again after its answer was lost: there once')
await writeNo(N(1), null, { ...start, title: 'Mine' }, /changed these minutes/, 'an id that is somebody else’s', U.ali)
const plain = await write(N(2), null, { template: old.id, version: 2, title: '' }, U.boss)
check([(await read(plain.code)).writer, (await read(plain.id)).title], [null, ''], 'the shared login is nobody of the team; a name can wait')

// ── Two people at once lose nothing ─────────────────────────────────────────────────────────────────────────────────
const L = (rows, ids) => ({ rows, ids })
let r = (await write(N(1), 2, { vals: { Discussion: L([['Look', 'Warm'], ['Place', '']], ['k1', 'k2']) } })).rev
const ali = await write(N(1), 2, { vals: { Decisions: L([['Reel on 29 Dec']], ['d1']) }, on: Y3 }, U.ali, STAFF)
check(ali.rev, r + 1, 'two on two sections: both kept, though neither read the other')
check((v => [v.Discussion.rows, v.Decisions.rows, v.Objective])((await read(N(1))).vals), [[['Look', 'Warm'], ['Place', '']], [['Reel on 29 Dec']], 'Sell 120'], '…and what neither touched stands')
await writeNo(N(1), 2, { vals: { Discussion: L([['Other', '']], ['k9']) } }, /Mei|Ali/, 'the same section, read before it changed, is refused', U.ali, STAFF)
await refuses(`SELECT public.mkt_minutes_write($1, 2, '{"on": "2026-12-01"}')`, [N(1)], /changed these minutes/, 'the same day too')
const conflict = await q(`SELECT public.mkt_minutes_write($1, 2, '{"on": "2026-12-01"}')`, [N(1)]).then(() => null, e => e.code)
check(conflict, 'PT409', 'a refusal the client knows: never 40001')
r = ali.rev
await writeNo(N(1), r, { vals: { Nope: 'x' } }, /not a section/, 'only its own sections')
await writeNo(N(1), r, { vals: { Attendees: [S.mei] } }, /not a section/, 'who was there stands on top')
await writeNo(N(1), r, { vals: { Signatures: 'x' } }, /not a section/, 'nobody writes a signature')
await writeNo(N(1), r, { vals: { Discussion: L([['a', 'b']], ['k1', 'k2']) } }, /a key of its own/, 'a key a line')
await writeNo(N(1), r, { vals: { Discussion: L([['a', 'b'], ['c', '']], ['k1', 'k1']) } }, /a key of its own/, 'no two alike')
await writeNo(N(1), r, { vals: { Objective: 'x'.repeat(4001) } }, /at most 4000/, 'a text that fits')
await writeNo(N(1), r, { vals: { 'Next meeting': '2026-02-31' } }, /a date/, 'a day that is one')
await writeNo(N(1), r, { title: 'x'.repeat(101) }, /at most 100/, 'a title that fits')
await writeNo(N(1), r, { on: 'soon' }, /day of the meeting/, 'the day of the meeting')
await writeNo(N(1), r, { on: '1999-01-01' }, /day of the meeting/, '…of these years')
await writeNo(N(1), r, { people: [S.lee] }, /on Marketing's team/, 'people of the team')
await writeNo(N(1), r, { writer: S.lee }, /on Marketing's team/, 'whoever writes them too')
await writeNo(N(1), r, { title: 'x' }, /not open to your account/, 'reading is not writing', U.siti, VIEW)
r = (await write(N(1), r, { vals: { Discussion: L([['Long', 'n'.repeat(3000)]], ['k1']) } })).rev
await writeNo(N(1), r, { vals: { 'Action items': L([['w'.repeat(501), '', '']], ['t1']) } }, /short line per column/, 'a cell is a line, notes may be long')

// ── Files ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const F = n => `minutes/${id(n)}/`
const put = (user, name, actions = MAKER) => as(user, actions).then(() => q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":2048,"mimetype":"image/jpeg"}')`, [name]))
const there = name => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])
const shoot = (await templates()).find(t => t.name === 'Photo shoot')
await form(shoot.id, shoot.rev, {}, true)
await write(N(3), null, { template: shoot.id, version: 1, title: 'Shoot' })
const [P1, P2] = [`${F(601)}a.jpg`, `${F(602)}b.jpg`]
await no(U.siti, VIEW, `INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":1,"mimetype":"image/jpeg"}')`, [`${F(604)}no.jpg`], /row-level security/, 'sending a file asks Create or Edit')
await put(U.mei, P1)
await put(U.ali, P2)
await writeNo(N(3), 1, { vals: { Reference: [{ path: P2, name: 'b.jpg' }] } }, /has not arrived/, 'a file somebody else sent is not one’s own')
await writeNo(N(3), 1, { vals: { Reference: [{ path: 'stage/x/y.jpg', name: 'b' }] } }, /at most 30 files/, 'nor one of another place')
let f = await write(N(3), 1, { vals: { Reference: [{ path: P1, name: 'a.jpg', size: 2048, mime: 'image/jpeg' }] } })
check((await read(N(3))).vals.Reference, [{ path: P1, name: 'a.jpg', size: 2048, mime: 'image/jpeg' }], 'a photo of their own')
await as(U.mei, MAKER)
check((await q(`DELETE FROM public.file_objects WHERE name = $1 RETURNING name`, [P1])).length, 0, 'filed: its sender cannot take it back')
await writeNo(N(1), r, { vals: { Objective: [{ path: P1 }] } }, /not something it takes/, 'a text is no place for a file')
f = await write(N(3), f.rev, { vals: { Reference: [{ path: P1, name: 'a.jpg' }] } }, U.ali, STAFF)
check((await read(N(3))).vals.Reference.length, 1, 'somebody else keeps what is there')
f = await write(N(3), f.rev, { vals: { Reference: null } }, U.ali, STAFF)
const off = name => peek1(`SELECT metadata ? 'off' FROM public.file_objects WHERE name = $1`, [name])
check([(await read(N(3))).vals.Reference ?? null, await there(P1), await off(P1), await off(P2)], [null, 1, true, false], 'taken off; it waits an hour for the way back')
f = await write(N(3), f.rev, { vals: { Reference: [{ path: P1, name: 'a.jpg', size: 2048, mime: 'image/jpeg' }] } }, U.ali, STAFF)
check((await read(N(3))).vals.Reference.length, 1, '…put back by whoever took it off, though somebody else sent it')
f = await write(N(3), f.rev, { vals: { Reference: null } }, U.ali, STAFF)
/** An hour goes by. */
const hour = async () => { await asSystem(); await q(`UPDATE public.file_objects SET metadata = metadata || jsonb_build_object('off', now() - interval '61 minutes') WHERE metadata ? 'off'`) }
await hour()
await write(N(4), null, { template: shoot.id, version: 1, title: 'The next' })
check([await there(P1), await there(P2)], [0, 1], 'after that its bytes go; nobody else’s do')

// …with the small picture sent beside one a browser does not draw.
const [P3, L3] = [`${F(605)}c.heic`, `${F(605)}small.jpg`]
const seen = async () => (await read(N(3))).vals.Reference ?? null
await put(U.mei, P3)
const heic = { path: P3, name: 'c.heic', size: 9, mime: 'image/heic' }
f = await write(N(3), f.rev, { vals: { Reference: [{ ...heic, look: L3 }] } })
check(await seen(), [heic], 'a small picture that never arrived is not named')
f = await write(N(3), f.rev, { vals: { Reference: null } })
await put(U.mei, L3)
f = await write(N(3), f.rev, { vals: { Reference: [{ ...heic, look: L3 }, { ...heic, look: L3 }] } })
check(await seen(), [{ ...heic, look: L3 }], 'its small picture beside it, and each file once')
await as(U.mei, MAKER)
check((await q(`DELETE FROM public.file_objects WHERE name = $1 RETURNING name`, [L3])).length, 0, 'which its sender cannot take back either')
f = await write(N(3), f.rev, { vals: { Reference: [{ path: P3, name: 'Else', look: `${F(606)}x.jpg` }] } }, U.ali, STAFF)
check(await seen(), [{ ...heic, look: L3 }], 'one that is in them stays as it was kept')
f = await write(N(3), f.rev, { vals: { Reference: null } }, U.ali, STAFF)
await hour()
await write(N(5), null, { template: shoot.id, version: 1, title: 'And the next' })
check([await there(P3), await there(L3)], [0, 0], 'taken off: both leave')

// …and one of the Library's: the one copy stays there, and is called what it is called there.
const LOGO = `library/${id(652)}/logo.png`
await asSystem()
await q(`INSERT INTO public.mkt_lib_folders (id, subsidiary_id, name, color) VALUES ($1, $2, 'Logos', 'oklch(0.8 0.1 200)')`, [id(650), CAR])
await q(`INSERT INTO public.mkt_lib_files (id, folder_id, name, path, size, mime, by_name) VALUES ($1, $2, 'Logo.png', $3, 99, 'image/png', 'Mei')`, [id(651), id(650), LOGO])
await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":99,"mimetype":"image/png"}')`, [LOGO])
f = await write(N(3), f.rev, { vals: { Reference: [{ path: LOGO, name: 'Something else' }] } })
check(await seen(), [{ path: LOGO, name: 'Logo.png', size: 99, mime: 'image/png' }], 'one of the Library’s')
// The Library says where it is used: needed while they are being written, not any more once they are done, nowhere once they are gone.
const inUse = await read(N(3))
const uses = async change => {
  await asSystem()
  if (change) await q(`UPDATE public.mkt_minutes SET ${change} WHERE id = $1`, [N(3)])
  return (await peek(`SELECT file, used_by AS m, track, title, open FROM public.mkt_lib_uses(ARRAY[$1, $2]::uuid[])`, [id(651), id(650)])).map(x => [x.file === id(651), x.m === N(3), x.track, x.title, x.open])
}
const needed = open => [[true, true, inUse.code, inUse.title || 'Minutes', open]]
check([await uses(), await uses(`status = 'completed', completed_at = now()`), await uses(`deleted_at = now()`), await uses(`status = 'draft', completed_at = NULL, deleted_at = NULL`)], [needed(true), needed(false), [], needed(true)], 'where the Library says it is used')
f = await write(N(3), f.rev, { vals: { Reference: null } })
check(await uses(), [], '…and no more once it is taken off')
check(await there(LOGO), 1, 'taken off, the Library keeps it')
await asSystem()
await q(`UPDATE public.mkt_lib_files SET trashed_at = now() WHERE id = $1`, [id(651)])
await writeNo(N(3), f.rev, { vals: { Reference: [{ path: LOGO }] } }, /not in the Library/, 'one in its Dustbin is not put in')
await asSystem()
await q(`UPDATE public.mkt_lib_files SET trashed_at = NULL WHERE id = $1`, [id(651)])
await q(`UPDATE public.mkt_lib_folders SET trashed_at = now() WHERE id = $1`, [id(650)])
await writeNo(N(3), f.rev, { vals: { Reference: [{ path: LOGO }] } }, /not in the Library/, '…nor one whose folder is')
await asSystem()
await q(`UPDATE public.mkt_lib_folders SET trashed_at = NULL WHERE id = $1`, [id(650)])

// ── Linked to two tasks, let go on one ──────────────────────────────────────────────────────────────────────────────
const link = (mid, pid, on, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_link($1, $2, $3)`, [mid, pid, on]))
const list = (user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_list()`))
const rowOf = async mid => (await list()).rows.find(x => x.id === mid)
check((await rowOf(N(1))).links.map(l => l.id), [T1, T2], 'one minutes on two tasks')
await link(N(1), T1, false, U.ali, STAFF)
await link(N(1), T1, false)
check((await rowOf(N(1))).links.map(l => l.id), [T2], 'let go of one, the other keeps them')
check((await peek(`SELECT action FROM public.mkt_events WHERE project_id = $1 AND action LIKE 'minutes%' ORDER BY id`, [T1])).map(x => x.action), ['minutes linked', 'minutes unlinked'], 'on its trail, once each')
await link(N(1), T1, true)
await no(U.siti, VIEW, `SELECT public.mkt_minutes_link($1, $2, true)`, [N(1), T1], /not open to your account/, 'linking asks Create or Edit')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_link($1, $2, true)`, [N(1), id(999)], /task is not there/, 'a task that is there')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_link($1, $2, false)`, [oldMin.id, oldTask], /they stay with it/, 'a task keeps the minutes it starts from')

// ── An action item becomes a task ───────────────────────────────────────────────────────────────────────────────────
r = (await write(N(1), r, { vals: { 'Action items': L([['Write the script', S.ali, D7], ['Shoot it', '', ''], ['', S.mei, '']], ['t1', 't2', 't3']) } })).rev
const makeTask = (item, user = U.mei, actions = MAKER, sub = CAR) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_task($1, $2, $3)`, [N(1), item, sub]))
const made = await makeTask('t1')
const madeRow = (await peek(`SELECT p.title, p.kind, p.due_on::text AS due, s.name, s.owner_staff AS who, s.due_on::text AS sdue FROM public.mkt_projects p JOIN public.mkt_stages s ON s.project_id = p.id WHERE p.id = $1`, [made.id]))[0]
check(madeRow, { title: 'Write the script', kind: 'quick', due: D7, name: 'To do', who: S.ali, sdue: D7 }, 'its words, its person, its day')
check((await read(N(1))).links.find(l => l.id === made.id).item, 't1', 'linked, and the line knows it')
check((await makeTask('t1', U.ali)).id, made.id, 'pressed again, by anybody: the task that is there')
check(await peek1(`SELECT count(*)::int FROM public.mkt_campaign_links WHERE project_id = $1 AND campaign_id = $2`, [made.id, camp.id]), 1, 'their campaign has it too')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_task($1, 't2', $2)`, [N(1), CAR], /Pick who does it/, 'somebody does it')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_task($1, 't3', $2)`, [N(1), CAR], /what is to be done/, 'and there is something to do')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_task($1, 't9', $2)`, [N(1), CAR], /what is to be done/, 'a line that is there')
await no(U.siti, STAFF, `SELECT public.mkt_minutes_task($1, 't1', $2)`, [N(1), CAR], /Starting a task is not open/, 'a task asks Create')
r = (await write(N(1), r, { vals: { 'Action items': L([['Write the script', S.ali, D7], ['Shoot it', S.mei, Y3]], ['t1', 't2']) } })).rev
check((await peek(`SELECT due_on::text AS d FROM public.mkt_projects WHERE id = $1`, [(await makeTask('t2')).id]))[0].d, today, 'a day that has passed: today')

// ── Done, and who signs ─────────────────────────────────────────────────────────────────────────────────────────────
const finish = (mid, rev, pic = null, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_finish($1, $2, $3::jsonb)`, [mid, rev, pic && JSON.stringify(pic)]))
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, $2)`, [N(1), r], /Still to fill in: Deliverables\./, 'what has to be filled in is said')
r = (await write(N(1), r, { vals: { Deliverables: L([['Reel', '2', D7]], ['q1']) } })).rev
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, $2)`, [N(1), r - 1], /changed these minutes/, 'signed as they were read')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, $2)`, [N(1), r], /Name the PIC/, 'the PIC approves them: somebody has to be')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, $2, '{"name":"Kelvin Tan","wa":"123"}')`, [N(1), r], /WhatsApp/, 'the link goes to their WhatsApp')
await no(U.siti, VIEW, `SELECT public.mkt_minutes_finish($1, $2)`, [N(1), r], /not open to your account/, 'reading is not signing')
const sent = await finish(N(1), r, { name: 'Kelvin Tan', wa: '012-345 6789' })
check([sent.status, sent.rev], ['sent', r + 1], 'done: they wait for the PIC')
check((await finish(N(1), r, { name: 'Kelvin Tan', wa: '012-345 6789' })).rev, sent.rev, 'Done pressed twice is Done once')
let w = await read(N(1), U.mei, MAKER)
check([w.signed.by.name, w.signed.by.staff, w.signed.pic ?? null, w.pic.name, /^[0-9a-f]{32}$/.test(w.pic.linkCode)], ['Mei', S.mei, null, 'Kelvin Tan', true], 'signed by whoever pressed it; the PIC has a link')
check((await read(N(1))).pic.linkCode, null, 'the link is for those who write')
const CODE = w.pic.linkCode

// ── The PIC, on their link ──────────────────────────────────────────────────────────────────────────────────────────
const asPic = () => as(null, [], 'anon')
const page = code => asPic().then(() => one(`SELECT public.mkt_pic_minutes($1)`, [code]))
const answer = (d, name = null, why = null) => asPic().then(() => one(`SELECT public.mkt_pic_minutes_answer($1, $2, $3, $4)`, [CODE, d, name, why]))
const p = await page(CODE.toUpperCase())
check([p.title, p.state, p.pic, p.people, p.signed.by.name, p.signed.by.staff ?? null], ['CNY kickoff', 'waiting', 'Kelvin Tan', ['Mei', 'Ali'], 'Mei', null], 'the PIC reads them')
check(p.sections.map(s => s.name), ['Objective', 'Deliverables', 'Discussion', 'Decisions', 'Action items'], 'what they may see and holds something: never the Budget')
check(p.sections.find(s => s.name === 'Action items').value.rows, [['Write the script', 'Ali', D7], ['Shoot it', 'Mei', Y3]], 'people by name, never by number')
check(JSON.stringify(p).includes('6789') || JSON.stringify(p).includes(S.mei), false, 'no number, nobody’s id')
check([await page('0'.repeat(32)), await page('nope')], [null, null], 'a wrong code: nothing')
await no(null, [], `SELECT public.mkt_minutes_whole('x')`, [], /not open|permission denied/, 'the rest is not theirs')
await asPic()
await refuses(`SELECT public.mkt_minutes_list()`, [], /permission denied/, 'nor the list')
await refuses(`SELECT public.mkt_pic_minutes_answer($1, 'approve', 'KT')`, [CODE], /full name/, 'approved with a name')
await refuses(`SELECT public.mkt_pic_minutes_answer($1, 'changes', NULL, 'no')`, [CODE], /5 to 500/, 'changes say what')
await refuses(`SELECT public.mkt_pic_minutes_answer($1, 'delete')`, [CODE], /Approve, or say/, 'one of the two')
const back = await answer('changes', null, 'The 28th suits us better.')
check([back.state, back.sections, back.reply.reason], ['changing', [], 'The 28th suits us better.'], 'sent back: what is being typed is not theirs to read')
await asPic()
await refuses(`SELECT public.mkt_pic_minutes_answer($1, 'approve', 'Kelvin Tan')`, [CODE], /Nothing is waiting/, 'one answer each time they are sent')
check(await peek(`SELECT user_id AS u, title, ref_id AS ref, data ->> 'on' AS on FROM public.app_notifications WHERE data ->> 'type' = 'pic_changes'`), [{ u: U.mei, title: 'Kelvin Tan asked for changes to the minutes', ref: a.code, on: 'minutes' }], 'whoever wrote them is told, once')
w = await read(N(1), U.mei, MAKER)
check([w.status, w.signed, w.pic.reply.decision, w.pic.linkCode], ['draft', {}, 'changes', null], 'open again, unsigned')
const resent = await finish(N(1), w.rev)
check(resent.status, 'sent', 'sent again: the PIC is known by now')
const resentPage = await page(CODE)
check([resentPage.state, resentPage.reply.reason], ['waiting', 'The 28th suits us better.'], 'their page says what they had asked for')
await asPic()
await refuses(`SELECT public.mkt_pic_minutes_answer($1, 'approve', 'Kelvin Tan', NULL, $2)`, [CODE, p.sentAt], /changed them since/, 'only what they read is approved')
const yes = await asPic().then(() => one(`SELECT public.mkt_pic_minutes_answer($1, 'approve', '  Kelvin   Tan ', NULL, $2)`, [CODE, resentPage.sentAt]))
check([yes.state, yes.signed.pic.name], ['approved', 'Kelvin Tan'], 'approved')
w = await read(N(1))
check([w.status, w.pic.reply.decision], ['completed', 'approved'], 'they are done')
check((await peek(`SELECT action, actor_name AS by, data ->> 'code' AS code FROM public.mkt_events WHERE project_id = $1 AND action LIKE 'minutes%' ORDER BY id`, [T2])).map(x => [x.action, x.by, x.code]), [['minutes linked', 'Mei', a.code], ['minutes approved', 'Kelvin Tan (PIC)', a.code]], 'told on the trail of each task they are linked to')
// Opened again: what was signed and approved is asked again.
await writeNo(N(1), w.rev, { title: 'CNY kick-off' }, /changed these minutes/, 'finished ones are read, until somebody opens them')
const open = await write(N(1), w.rev, { title: 'CNY kick-off', open: true }, U.ali, STAFF)
w = await read(N(1), U.mei, MAKER)
check([open.status, w.signed, w.pic.reply, w.pic.name], ['draft', {}, null, 'Kelvin Tan'], 'changed: signed and approved again')
check((await page(CODE)).state, 'changing', 'their link says so')

// A photo the PIC sees opens on their link alone.
await put(U.mei, `${F(611)}ref.jpg`)
let sh = await write(N(3), (await read(N(3))).rev, { vals: { Reference: [{ path: `${F(611)}ref.jpg`, name: 'ref.jpg' }, { path: LOGO }], 'Shoot date': D7, Location: 'Showroom', 'Shot list': L([['Bed', '', '']], ['b1']), 'Action items': L([['Go', '', '']], ['g1']) } })
sh = await finish(N(3), sh.rev, { name: 'Hana', wa: '0123456789' })
const CODE3 = (await read(N(3), U.mei, MAKER)).pic.linkCode
const file = (code, key) => asPic().then(() => one(`SELECT public.mkt_pic_file($1, $2)`, [code, key]))
check([(await file(CODE3, id(611)))?.name, await file(CODE, id(611))], ['ref.jpg', null], 'by the key of that link')
const may = (code, name = `${F(611)}ref.jpg`) => asPic().then(() => q(`SELECT set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-link-code': code })])).then(() => one(`SELECT public.mkt_pic_may_read($1)`, [name]))
check([await may(CODE3), await may(CODE), await may('')], [true, false, false], 'the bucket asks the code again')
check([await may(CODE3, LOGO), await may(CODE, LOGO), await may(CODE3, `library/${id(653)}/other.png`)], [true, false, false], 'one of the Library’s opens there too, and no other')

// ── One without the PIC, and one with nothing to fill in but who was there ──────────────────────────────────────────
const pl = await read(plain.id, U.mei, MAKER)
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, $2)`, [plain.id, pl.rev], /Still to fill in: Attendees\./, 'the older template asks who was there; its day is on top')
const pl2 = await write(plain.id, pl.rev, { people: [S.ali] })
const done = await finish(plain.id, pl2.rev, null, U.boss)
w = await read(plain.id)
check([done.status, w.title, w.signed.by.name, w.signed.by.staff ?? null], ['completed', 'New minutes', 'Principal', null], 'nobody else signs; called by their template when nothing was typed')

// ── The Calendar (20261227055000): whose days they are ─────────────────────────────────────────────────────────────
const cal = (await as(U.siti, VIEW).then(() => one(`SELECT public.mkt_calendar($1::date, $2::date)`, [Y3, D7]))).minutes
check((await peek1(`SELECT prosrc FROM pg_proc WHERE oid = 'public.mkt_calendar(date, date)'::regprocedure`)).split('m.written_by::text').length, 2, 'swapped once, however often it runs')
check([cal.find(x => x.id === N(3)).dates.map(d => [d.name, d.day]), [...new Set(cal.find(x => x.id === N(3)).people)]], [[['Meeting', today], ['Shoot date', D7]], [S.mei]], 'the day they were held, then the day they set, to whoever writes them')
await write(N(45), null, { ...start, title: 'On that day', on: D7, vals: { 'Next meeting': D7 } })
const dayOf = async mid => (await as(U.siti, VIEW).then(() => one(`SELECT public.mkt_calendar($1::date, $1::date)`, [D7]))).minutes.find(x => x.id === mid)?.dates ?? null
check(await dayOf(N(45)), [{ name: 'Meeting', day: D7 }], 'a meeting made on a day of the Calendar shows on that day — once, though a section names it too')
await as(U.mei, MAKER)
await q(`SELECT public.mkt_minutes_remove($1)`, [N(45)])
check(await dayOf(N(45)), null, '…and not any more once it is deleted')

// ── Whoever is open to Marketing and on nobody's team there ────────────────────────────────────────────────────────
// Lee is Finance's. They write minutes, were there, and may be taken off again.
const lee = await write(N(40), null, { ...start, title: 'By Lee', writer: S.lee, people: [S.lee] }, U.lee)
w = await read(lee.code)
check([w.writer, w.people, w.names[S.lee]], [S.lee, [S.lee], 'Lee'], 'whoever starts them wrote them and was there, on the team or not')
await writeNo(N(46), null, { ...start, people: [S.lee] }, /on Marketing's team/, 'nobody else puts them there')
let l = (await write(N(40), lee.rev, { people: [S.lee, S.mei] })).rev
check((await read(N(40))).people, [S.lee, S.mei], 'whoever is in them already stays, whoever writes')
l = (await write(N(40), l, { people: [S.mei], writer: S.mei })).rev
await writeNo(N(40), l, { people: [S.mei, S.lee] }, /on Marketing's team/, 'taken off, only they themselves come back')
check((await write(N(40), l, { people: [S.mei, S.lee] }, U.lee)).rev, l + 1, '…as they may')
// Somebody who is always there leaves the company: everybody's new minutes start without them, and the Builder takes them off.
const NOTES = [...TOP, { id: 'x1', name: 'Notes', type: 'Long text', pic: true }]
let monday = await form(id(9030), null, { name: 'Every Monday', people: [S.mei, S.siti], fields: NOTES, rules: {} }, true)
await asSystem()
await q(`UPDATE public.hr_staff_costs SET status = 'resigned' WHERE id = $1`, [S.siti])
await write(N(47), null, { template: id(9030), version: 1, title: 'Monday', people: [S.mei, S.siti] })
check((await read(N(47), U.mei, MAKER)).people, [S.mei], 'new minutes leave out whoever has left since')
const left = (await templates()).find(t => t.id === id(9030))
check([left.people, left.names], [[S.mei, S.siti], { [S.mei]: 'Mei', [S.siti]: 'Siti' }], 'the Builder still says who they are')
monday = await form(id(9030), monday.rev, { people: [S.mei, S.siti, S.ali] })
monday = await form(id(9030), monday.rev, { people: [S.mei, S.ali] }, true)
check((await templates()).find(t => t.id === id(9030)).people, [S.mei, S.ali], '…and takes them off')
await asSystem()
await q(`UPDATE public.hr_staff_costs SET status = 'active' WHERE id = $1`, [S.siti])

// ── The PIC named wrongly, and somebody else instead ───────────────────────────────────────────────────────────────
const P = { template: id(9002), version: 1, vals: { Discussion: L([['Booth', '6 m']], ['b1']) } }
const linkOf = async mid => (await read(mid, U.mei, MAKER)).pic.linkCode
const pw = await write(N(41), null, { ...P, title: 'Penang' })
const wrong = await finish(N(41), pw.rev, { name: 'Kelvin Tan', wa: '012-345 6780' })
const wrongLink = await linkOf(N(41))
const same = await finish(N(41), wrong.rev, { name: 'kelvin tan', wa: '+60 12-345 6780' }, U.ali)
check([same.rev, same.status, await linkOf(N(41)), (await read(N(41))).signed.by.name], [wrong.rev, 'sent', wrongLink, 'Mei'], 'opened and Done with nothing changed: signed by whoever signed, on the link that is out')
const right = await finish(N(41), wrong.rev, { name: 'Kelvin Tan', wa: '012-345 6789' })
const rightLink = await linkOf(N(41))
check([right.status, right.rev, (await read(N(41), U.mei, MAKER)).pic.wa, rightLink !== wrongLink, await page(wrongLink), (await page(rightLink)).state], ['sent', wrong.rev + 1, '012-345 6789', true, null, 'waiting'],
  'the number put right after Done: kept, on a new link, and the one that went astray opens nothing')
const named = await write(N(41), right.rev, { pic: { name: ' Hana  Lee ', wa: '012-999 8888' }, open: true })
w = await read(N(41), U.mei, MAKER)
check([named.status, w.pic.name, w.signed, w.pic.sentAt, await page(rightLink)], ['draft', 'Hana Lee', {}, null, null], 'somebody else named while they are written: kept there and then, and the one before is out')
await writeNo(N(41), named.rev, { pic: { name: '', wa: '012-999 8888' } }, /Name the PIC/, 'a PIC has a name')
await writeNo(N(41), named.rev, { pic: { name: 'Hana', wa: 'ask her' } }, /WhatsApp/, '…and a number')
const toHana = await finish(N(41), named.rev)
const hanaLink = await linkOf(N(41))
check([toHana.status, [wrongLink, rightLink].includes(hanaLink), (await page(hanaLink)).pic], ['sent', false, 'Hana Lee'], 'and they go to that one, on a link of their own')
await asPic()
await refuses(`SELECT public.mkt_pic_minutes_answer($1, 'approve', 'Kelvin Tan')`, [rightLink], /link is closed/, 'whoever it was before approves nothing')
await asPic().then(() => one(`SELECT public.mkt_pic_minutes_answer($1, 'approve', 'Hana Lee')`, [hanaLink]))
const okd = (await read(N(41))).rev
check([(await finish(N(41), okd, { name: 'Hana Lee', wa: '0129998888' }, U.ali)).status, (await read(N(41))).signed.pic.name], ['completed', 'Hana Lee'], 'approved, opened and Done with nothing changed: approved still')
check((await write(N(41), okd, {}, U.ali, STAFF)).status, 'completed', 'nothing written in finished ones changes nothing')

// A link stopped: whoever has it opens nothing.
const stop = (mid, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_minutes_unsend($1)`, [mid]))
await no(U.siti, VIEW, `SELECT public.mkt_minutes_unsend($1)`, [N(41)], /not open to your account/, 'stopping it asks Create or Edit')
check([(await stop(N(41))).status, await page(hanaLink), await linkOf(N(41)), (await read(N(41))).signed.pic.name], ['completed', null, null, 'Hana Lee'], 'approved ones stay so without it')
const sw = await write(N(42), null, { ...P, title: 'Klang' })
await finish(N(42), sw.rev, { name: 'Hana Lee', wa: '012-999 8888' })
const klang = await linkOf(N(42))
const halted = await stop(N(42))
w = await read(N(42), U.mei, MAKER)
check([halted.status, w.signed, w.pic.linkCode, w.pic.name, await page(klang)], ['draft', {}, null, 'Hana Lee', null], 'those that wait are written again: nobody could approve them')
check([(await finish(N(42), halted.rev)).status, (await linkOf(N(42))) === klang], ['sent', false], 'Done sends a new one')
check((await stop(N(3))).status, 'draft', 'any that wait')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_unsend($1)`, [oldMin.id], /not there any more/, 'a project’s own has the project’s link')

// ── What a template is started with is as long as what is written in minutes ──────────────────────────────────────
const LONG = 'x'.repeat(4000)
const long = (ask, cols, row) => [...TOP, { id: 'x1', name: 'Long', type: 'Table', pic: true, ask, cols: cols.map(name => ({ name, type: 'Text' })), rows: [row] }]
monday = await form(id(9030), monday.rev, { fields: long('points', ['Topic', 'Notes'], ['Look', LONG]) }, true)
check((await templates()).find(t => t.id === id(9030)).fields.at(-1).rows[0][1].length, 4000, 'a topic’s notes, as long as they may be')
check((await write(N(48), null, { template: id(9030), version: monday.version, vals: { Long: L([['Look', LONG]], ['s0']) } })).rev, 1, 'and minutes started from it are kept')
await formNo(id(9030), monday.rev, { fields: long(null, ['A', 'B'], ['a', 'x'.repeat(501)]) }, /one cell per column/, 'a table’s cell is a cell')

// ── The list ────────────────────────────────────────────────────────────────────────────────────────────────────────
const all = await list(U.ali, STAFF)
const one1 = all.rows.find(x => x.id === N(1))
check([one1.code, one1.title, one1.by, one1.day, one1.attendees, one1.status, one1.intake, one1.project], [a.code, 'CNY kick-off', 'Mei', Y3, [S.mei, S.ali], 'draft', false, null], 'one that stands on its own')
check([one1.decided, one1.acts, all.people[S.ali]], [['Reel on 29 Dec'], [['Write the script', S.ali, D7], ['Shoot it', S.mei, Y3]], 'Ali'], 'what was decided and who does what')
const own = all.rows.find(x => x.id === oldMin.id)
check([own.project, own.trackId.slice(0, 8), own.projectTitle, own.projectStatus, own.day, own.attendees, own.by, own.status, own.intake], [oldTask, 'TSK-CAR-', 'Kickoff first', 'active', today, [S.mei, S.ali], 'SIA', 'completed', true], 'a project’s own as they were')
check([all.rows.find(x => x.id === N(1)).mine, (await list(U.mei, STAFF)).rows.find(x => x.id === N(1)).mine, (await list(U.josiah, MANAGER)).rows.find(x => x.id === N(1)).mine], [false, true, true], 'who may delete: whoever made them, or a manager')

// ── A project's own minutes stay its page's ─────────────────────────────────────────────────────────────────────────
await writeNo(oldMin.id, 1, { title: 'x' }, /page of their task/, 'written there')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_finish($1, 1)`, [oldMin.id], /page of their task/, 'finished there')
await no(U.josiah, MANAGER, `SELECT public.mkt_minutes_fill($1, 1, '{"vals":{}}')`, [N(1)], /not there any more/, 'and theirs know no others')
await no(U.mei, MAKER, `SELECT public.mkt_minutes_sign($1)`, [N(1)], /not there any more/, 'nobody signs these the older way')
const whole = await read(oldMin.code)
check([whole.intake, whole.project, whole.vals.Ideation], [true, oldTask, 'A brighter wall'], 'read by the same ID')
const later = (await as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_task_create($1, 'quick', 'Kickoff second', 'other', '', $2::jsonb, NULL, NULL, $3::jsonb)`,
  [CAR, JSON.stringify([{ name: 'Do', who: S.mei, sla: 2, appr: [], form: [] }]), JSON.stringify({ template: old.id, sign: false, vals: { 'Meeting date': today, Attendees: [S.mei] } })]))).id
check(await peek1(`SELECT count(*)::int FROM public.mkt_minutes_links WHERE project_id = $1`, [later]), 1, 'a task made with minutes is linked to them from the start')

// ── New Task says what it is made for ───────────────────────────────────────────────────────────────────────────────
const sheet = await as(U.mei, MAKER).then(() => one(`SELECT public.mkt_new_task($1::jsonb)`, [JSON.stringify({ minutes: N(1), campaign: camp.id })]))
check(sheet.about.map(x => [x.kind, x.name, x.sub]), [['campaign', 'CNY', CAR], ['minutes', 'CNY kick-off', CAR]], 'the minutes by name, for the company of their tasks')

// ── A comment stands on them ────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
// As production has them; the stand-in does not.
await q('ALTER TABLE public.app_notifications ADD COLUMN push_taken_at timestamptz, ADD COLUMN pushed_at timestamptz')
await q('CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text)')
const quiet = await write(N(20), null, { ...start, title: ' ', writer: S.siti })
const sayOn = (key, words, n) => as(U.ali, VIEW).then(() => one(`SELECT public.mkt_talk_say($1, $2, $3, $4, '{}', $5::jsonb)`, [key, id(7900 + n), id(7950 + n), words, JSON.stringify({ part: 'p:x|t1', name: 'Write the script' })]))
const told = () => peek(`SELECT u.name AS who, a.ref_id AS ref FROM public.app_notifications a JOIN public.users u ON u.id = a.user_id WHERE a.data ->> 'type' = 'comment' ORDER BY a.created_at, u.name`)
check([(await sayOn(quiet.code, 'By Friday?', 1)).doc, await told()], [{ kind: 'minutes', id: N(20), code: quiet.code, name: 'Minutes' }, [{ who: 'Siti', ref: quiet.code }]], 'whoever writes them hears of it, not whoever made them')
/** What their colleagues' buddies bring (mig 20261227210500), and how many pages have a conversation open. */
const news = () => as(U.siti, STAFF).then(async () => [(await one(`SELECT public.mkt_buddy_calls()`)).map(c => c.ref), (await one(`SELECT public.mkt_talk_counts()`)).rows.length])
check(await news(), [[quiet.code], 1], 'one they have not read')
await as(U.mei, STAFF)
await q(`SELECT public.mkt_minutes_remove($1)`, [N(20)])
check(await one(`SELECT public.mkt_talk($1)`, [quiet.code]), null, 'deleted, nothing is said on them')
check(await news(), [[], 0], '…and nobody is told of what is said there')
await as(U.mei, STAFF)
await q(`SELECT public.mkt_minutes_restore($1)`, [N(20)])
check(await news(), [[quiet.code], 1], 'put back, with it')
await as(U.mei, STAFF)
await q(`SELECT public.mkt_minutes_remove($1)`, [N(20)])

// ── Deleted, and put back ───────────────────────────────────────────────────────────────────────────────────────────
await no(U.ali, STAFF, `SELECT public.mkt_minutes_remove($1)`, [N(1)], /Only whoever made them/, 'not anybody’s to delete')
await no(U.josiah, MANAGER, `SELECT public.mkt_minutes_remove($1)`, [oldMin.id], /they stay with it/, 'a task’s own stay')
await as(U.mei, STAFF)
await q(`SELECT public.mkt_minutes_remove($1)`, [N(1)])
check([await read(N(1)), await rowOf(N(1)) ?? null, await page(CODE)], [null, null, null], 'gone from the page, the list and the link')
check((await as(U.mei, MAKER).then(() => one(`SELECT public.mkt_campaign($1)`, [camp.id]))).minutes, [], '…and the campaign')
await no(U.mei, MAKER, `SELECT public.mkt_campaign_link($1, 'minutes', $2, true)`, [camp.id, N(1)], /not there any more/, 'nothing links to them')
await writeNo(N(1), 1, { title: 'x' }, /not there any more/, 'nothing is written in them')
await no(U.ali, STAFF, `SELECT public.mkt_minutes_restore($1)`, [N(1)], /Only whoever deleted them/, 'not anybody’s to put back')
await as(U.mei, STAFF)
await q(`SELECT public.mkt_minutes_restore($1)`, [N(1)])
check((await rowOf(N(1))).links.map(l => l.id).sort(), [T1, T2, made.id, (await read(N(1))).links.find(l => l.item === 't2').id].sort(), 'put back with all their links')
await as(U.mei, STAFF)
await q(`SELECT public.mkt_minutes_remove($1)`, [N(1)])
await peek(`UPDATE public.mkt_minutes SET deleted_at = now() - interval '2 hours' WHERE id = $1`, [N(1)])
await no(U.mei, STAFF, `SELECT public.mkt_minutes_restore($1)`, [N(1)], /no longer be put back/, 'for an hour')

// A template nobody has minutes of any more can go: those that were deleted hold it for the hour they can come back.
const PICS = [...TOP, { id: 'x1', name: 'Pictures', type: 'File', pic: true, ask: 'photo' }]
const album = await form(id(9031), null, { name: 'Album', fields: PICS, rules: {} }, true)
await put(U.mei, `${F(612)}one.jpg`)
await put(U.mei, `${F(613)}two.jpg`)
await write(N(43), null, { template: id(9031), version: 1, title: 'Shelf', vals: { Pictures: [{ path: `${F(612)}one.jpg`, name: 'one.jpg' }, { path: `${F(613)}two.jpg`, name: 'two.jpg' }] } })
const inUseNow = async () => (await templates()).find(t => t.id === id(9031))?.inUse
await no(U.josiah, MANAGER, `SELECT public.mkt_minutes_delete($1, $2)`, [id(9031), album.rev], /written on this template/, 'minutes hold their template')
await as(U.mei, STAFF)
await q(`SELECT public.mkt_minutes_remove($1)`, [N(43)])
check(await inUseNow(), true, 'so do those just deleted')
await no(U.josiah, MANAGER, `SELECT public.mkt_minutes_delete($1, $2)`, [id(9031), album.rev], /just deleted, and can still be put back/, '…and it says why')
await peek(`UPDATE public.mkt_minutes SET deleted_at = now() - interval '61 minutes' WHERE id = $1`, [N(43)])
check(await inUseNow(), false, 'after that hour they do not')
await as(U.josiah, MANAGER)
await q(`SELECT public.mkt_minutes_delete($1, $2)`, [id(9031), album.rev])
check([await inUseNow() ?? null, await peek1(`SELECT count(*)::int FROM public.mkt_minutes WHERE id = $1`, [N(43)]), await there(`${F(612)}one.jpg`), await there(`${F(613)}two.jpg`)], [null, 0, 0, 0], 'the template goes, the minutes for good, and what only they held')

m.done('marketing minutes v3')
