// Local PostgreSQL regression for 20261227030000 (2026-12-27 — Marketing View v2, New Task and Builder › Workflow): a due day
// counts the stages back; a recurring task repeats on the day it is first due; a workflow is one name with an icon, a draft
// until Save, which New Task offers as it was saved; a stage may name its person; nine kinds; New Task's one read; the nine
// workflows of the handoff as drafts. What was there before it stands as it was. Marketing's migrations run in production's
// order (marketing-db.mjs), then this one, twice. No live I/O.
import { readFile } from 'node:fs/promises'
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227030000_marketing_new_task.sql'
const m = await marketingDb({ until: '20261227010000' })
// The campaigns came to production before it, their number notwithstanding: New Task names the one a task is made for.
await m.asSystem()
await m.run('20261227050000_marketing_campaign_records.sql')
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
const no = async (user, text, params, pattern, what, actions = MANAGER) => { await as(user, actions); await refuses(text, params, pattern, what) }
const js = v => JSON.stringify(v)
// The Product Builder v2 (20261116200000) is not in the chain: the one column mkt_workflows() asks of it.
await m.db.exec('ALTER TABLE public.mkt_products ADD COLUMN IF NOT EXISTS deleted_at timestamptz')

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27) ────────────────────────────────────
const PRODUCTION = {
  'mkt_field_extras(jsonb,text,text,boolean,text,boolean)': 'ff418705', 'mkt_workflow_check(jsonb,boolean,boolean)': '995806a7',
  'mkt_workflow_publish(uuid,integer)': '1b180a5f', 'mkt_workflow_picker()': '241940d4', 'mkt_workflows()': '243969d4',
  'mkt_task_from_template(uuid,integer,uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)': 'c2b13a40',
  'mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)': '959ff356', 'mkt_recur_days(jsonb,date,integer)': '34f4a5af',
  'mkt_run_make(uuid,integer,date)': 'e4aff100', 'mkt_replace_person(uuid,uuid,text[],text)': '1084ebe0',
}
for (const [fn, md5] of Object.entries(PRODUCTION)) {
  check((await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`])).slice(0, 8), md5, `${fn}: production's own`)
}

// ── What was there: production's three workflows, in their shapes ───────────────────────────────────────────────────
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const shift = (day, n) => peek1('SELECT public.mkt_shift_work_days($1::date, $2)::text', [day, n])
const plus = (day, n) => peek1('SELECT ($1::date + $2::integer)::text', [day, n])
const stage = (sid, name, more = {}) => ({ sid, name, dept: '', who: { mode: 'assign', cands: [] }, sla: 1, appr: [], split: false, back: null, picText: '', ...more })
const field = (fid, type, sid, more = {}) => ({ id: fid, label: 'New field', type, stage: sid, req: false, pic: false, ...more })
await as(U.josiah, MANAGER)
const video = await one(`SELECT public.mkt_workflow_save(NULL, NULL, $1::jsonb)`, [js({
  action: 'video', emoji: '📦', tname: 'Standard', promise: 9, locked: true,
  stages: [stage('stagesone1', 'Script', { dept: 'content' }), stage('stagestwo2', 'Shoot', { dept: 'content', sla: 2 }), stage('stagesthr3', 'Post')],
  overdue: { days: 3, notify: ['mm'], action: 'reassign', repeat: false }, finish: { notify: ['mm'], after: 'feedback', picText: 'Your film', celebration: 'confetti' },
  canvas: { req: { pic: false }, sections: [
    { id: 'xone', emoji: '🎯', title: 'Script', stage: 'stagesone1', locked: false, req: true, pic: true, fields: [] },
    { id: 'cmine', emoji: '📝', title: 'New section', stage: null, locked: false, req: false, pic: false, fields: [
      field('f1', 'Text', 'stagesone1'), field('f2', 'Number', 'stagesone1'), field('f3', 'Person', 'stagesone1'), field('f4', 'Checkbox', 'stagestwo2'),
      field('f5', 'Table', 'stagestwo2', { cols: [{ id: 'k1', name: 'A', type: 'Text', stage: 'stagestwo2', req: false, pic: false }], rows: [] }), field('f6', 'File', 'stagesthr3')] },
    { id: 'corph', emoji: '📝', title: 'Lost', stage: null, locked: true, req: false, pic: false, fields: [field('f7', 'Text', null)] },
  ] },
})])
await one(`SELECT public.mkt_workflow_publish($1, $2)`, [video.id, video.rev])
const drafty = await one(`SELECT public.mkt_workflow_save($1, $2, '{"note": "typed since"}')`, [video.id, video.rev])
const edits = await one(`SELECT public.mkt_workflow_save(NULL, NULL, $1::jsonb)`, [js({ action: 'Reels', tname: 'Quick edit', stages: [stage('quickedit1', 'Edit')] })])
await one(`SELECT public.mkt_workflow_save(NULL, NULL, $1::jsonb)`, [js({ action: 'Banner', tname: 'Outlet', stages: [stage('bannerone1', 'Copy')] })])
const kept = () => peek('SELECT id, action, tname, emoji, note, promise, locked, draft, canvas, overdue, finish, draft_rev, version, published_rev FROM public.mkt_workflows ORDER BY created_at, id')
const before = await kept()
const versions = () => peek('SELECT workflow_id, version, stages, canvas, locked, promise, overdue, finish FROM public.mkt_workflow_versions ORDER BY workflow_id, version')
const published = await versions()
// A recurring task of the old kind: its days are those a run opens on.
await as(U.josiah, MANAGER)
const rule0 = { freq: 'weekly', every: 1, days: [1, 2, 3, 4, 5, 6, 7], start: today, endMode: 'count', count: 3 }
const oldSeries = await one(`SELECT public.mkt_task_create($1, 'recurring', 'Old kind', 'social', '', $2::jsonb, $3::jsonb)`, [CAR, js([{ name: 'Post', who: S.josiah, sla: 1 }]), js(rule0)])
const oldRuns = () => peek('SELECT track_id, starts_on::text AS opens, due_on::text AS due FROM public.mkt_projects WHERE series_id = $1 ORDER BY run_no', [oldSeries.id])
const runsBefore = await oldRuns()

await asSystem()
await m.run(MIG)
await m.run(MIG)
check((await kept()).filter(w => before.some(b => b.id === w.id)), before, 'the workflows that were there stand as they were')
check(await versions(), published, '…and every version published')
check(await oldRuns(), runsBefore, 'a recurring task of the old kind too')

// ── The nine workflows of the handoff, as drafts ────────────────────────────────────────────────────────────────────
const SAMPLE = JSON.parse(await readFile(new URL('../../docs/design_handoff_marketing_view_v2/sample-data/workflows.json', import.meta.url), 'utf8')).rows
const seeded = await peek(`SELECT action, tname, icon, version, draft, canvas FROM public.mkt_workflows WHERE created_by IS NULL ORDER BY created_at, action`)
check(seeded.map(w => w.action).sort(), SAMPLE.map(s => s.name).filter(n => n !== 'Banner').sort(), 'each where nobody has its name: Banner was there')
check(seeded.every(w => w.version === 0 && w.tname === 'Standard'), true, 'drafts: nothing published')
const KIND = { Text: 'text', File: 'file', Checkbox: 'tick', Date: 'date', Table: 'table' }
for (const w of seeded) {
  const s = SAMPLE.find(x => x.name === w.action)
  check(w.icon, s.icon, `${w.action}: its icon`)
  check(w.draft.map(g => [g.name, g.sla, g.who.mode, g.who.cands, g.appr.map(a => a.ids[0])]),
    s.stages.map(g => [g.name, g.days, 'assign', [], g.ok.map(n => (n === 'PIC' ? 'pic' : 'assign'))]), `${w.action}: its stages, nobody named`)
  const asks = w.draft.map(g => w.canvas.sections.flatMap(c => c.fields).filter(f => f.stage === g.sid).map(f => [f.ask ?? KIND[f.type], f.label]))
  check(asks, s.stages.map(g => g.todo.map(([kind, label]) => [kind, label])), `${w.action}: what each hands in, of its kind`)
}
const shots = seeded.find(w => w.action === 'Reels video').canvas.sections[0].fields[1]
check([shots.cols.map(c => [c.name, c.req]), shots.rows], [[['Part', false], ['Visual', true], ['Voice', true], ['Seconds', true]], [['Opening', '', '', ''], ['Middle', '', '', ''], ['Ending', '', '', '']]],
  'a table: its rows named in its first column, every cell beside them asked for')

// ── A due day counts the stages back ────────────────────────────────────────────────────────────────────────────────
const MAKE = `SELECT public.mkt_task_make($1, $2, $3, 'social', '', $4::jsonb, $5::jsonb, p_due => $6::date)`
const three = [{ name: 'Copy', who: S.mei, sla: 1 }, { name: 'Design', who: S.ali, sla: 3, appr: [S.josiah] }, { name: 'Post', who: S.josiah, sla: 2 }]
const dates = p => peek('SELECT due_on::text AS due, starts_on::text AS starts FROM public.mkt_stages WHERE project_id = $1 ORDER BY idx', [p]).then(r => r.map(x => [x.starts, x.due]))
const make = async (title, due, { kind = 'quick', stages = three, recur = null, user = U.josiah, actions = MAKER } = {}) => {
  await as(user, actions)
  return one(MAKE, [CAR, kind, title, js(stages), recur && js(recur), due])
}
const far = await shift(today, 30)
const t1 = await make('Due in six weeks', far)
const [d1, d2] = [await shift(far, -5), await shift(far, -2)]
check(await dates(t1.id), [[today, d1], [await shift(d1, 1), d2], [await shift(d2, 1), far]], 'the last stage on the day, each before it as many working days back as the next one takes; the first begins today')
check(await peek1('SELECT due_on::text FROM public.mkt_projects WHERE id = $1', [t1.id]), far, '…and the task is due that day')
const soon = await shift(today, 6)
const [fwd, back] = [await make('Forward', null), await make('As early as it can be', soon)]
check(await dates(back.id), await dates(fwd.id), 'due as early as the work allows: the dates it always had')
const early = await make('Too early', today)
check((await dates(early.id)).map(([a, b]) => a <= b), [true, true, true], 'a day too early is let through')
check((await dates(early.id)).map(x => x[1]), [await shift(today, -5), await shift(today, -2), today], '…its stages’ days before today')
check(await peek1(`SELECT status FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [early.id]), 'todo', '…its first still to be accepted')
await no(U.josiah, MAKE, [CAR, 'quick', 'x', js(three), null, await plus(today, -1)], /today or later/, 'never a day that has gone', MAKER)
await no(U.josiah, MAKE, [CAR, 'recurring', 'x', js(three), js(rule0), far], /as its repeat says/, 'a recurring task’s due day is its repeat’s', MAKER)
await no(U.mei, MAKE, [CAR, 'quick', 'x', js(three), null, far], /not open to your account/, 'Marketing · Create to start a task', STAFF)
const saturday = await peek1(`SELECT d::date::text FROM generate_series($1::date, $1::date + 13, interval '1 day') d WHERE extract(isodow FROM d) = 6 ORDER BY d DESC LIMIT 1`, [far])
check((await dates((await make('Due on a Saturday', saturday)).id)).map(x => x[1]), [await shift(saturday, -5), await shift(saturday, -2), saturday], 'a day picked at the weekend stands')

// ── A recurring task repeats on the day it is first due ─────────────────────────────────────────────────────────────
const runs = p => peek('SELECT run_no AS n, starts_on::text AS opens, due_on::text AS due FROM public.mkt_projects WHERE series_id = $1 ORDER BY run_no', [p])
const isodow = day => peek1('SELECT extract(isodow FROM $1::date)::integer', [day])
const first = await shift(today, 10)
const weekly = await make('Weekly', null, { kind: 'recurring', recur: { freq: 'weekly', every: 1, days: [await isodow(first)], start: today, endMode: 'never', first } })
const w = await runs(weekly.id)
check(w.slice(0, 3).map(r => r.due), [first, await plus(first, 7), await plus(first, 14)], 'every week on the day it is first due')
check(w.slice(0, 3).map(r => r.opens), await Promise.all(w.slice(0, 3).map(r => shift(r.due, -6))), '…each opening its stages’ working days before')
check(await dates(await peek1('SELECT id FROM public.mkt_projects WHERE series_id = $1 AND run_no = 2', [weekly.id])),
  [[await shift(w[1].due, -6), await shift(w[1].due, -5)], [await shift(w[1].due, -4), await shift(w[1].due, -2)], [await shift(w[1].due, -1), w[1].due]], '…its stages counted back from it')
check(await peek1(`SELECT recur -> 'rule' FROM public.mkt_projects WHERE id = $1`, [weekly.id]),
  { freq: 'weekly', every: 1, days: [await isodow(first)], start: today, endMode: 'never', first, lead: 6 }, 'its rule: its first due day, and how long its work takes')
const two = await make('Every two weeks', null, { kind: 'recurring', recur: { freq: 'weekly', every: 2, days: [await isodow(first)], start: today, endMode: 'never', first } })
check((await runs(two.id)).slice(0, 3).map(r => r.due), [first, await plus(first, 14), await plus(first, 28)], 'every two weeks')
const daily = await make('Daily', null, { kind: 'recurring', recur: { freq: 'weekly', every: 1, days: [1, 2, 3, 4, 5], start: today, endMode: 'never', first } })
const d = await runs(daily.id)
check(d.slice(0, 6).map(r => r.due), await Promise.all([0, 1, 2, 3, 4, 5].map(n => shift(first, n))), 'every working day')
const tight = await make('Too early, weekly', null, { kind: 'recurring', recur: { freq: 'weekly', every: 1, days: [await isodow(today)], start: today, endMode: 'never', first: today } })
const g = await runs(tight.id)
check([g[0], g[1].due], [{ n: 1, opens: today, due: today }, await plus(today, 7)], 'first due too early: its first run is late as it opens, the next ones keep their day')
const opens = (rule, until) => peek1('SELECT public.mkt_recur_days($1::jsonb, $2::date, 999)::text[]', [js(rule), until])
check(await opens({ freq: 'monthly', mday: '31', start: '2027-01-01', endMode: 'never', first: '2027-01-31', lead: 2 }, '2027-05-31'), ['2027-01-28', '2027-02-25', '2027-03-29', '2027-04-28', '2027-05-27'],
  'every month on the 31st: the last day where a month is shorter, two working days before each')
check(await opens({ freq: 'monthly', mday: '15', start: '2027-01-01', endMode: 'never' }, '2027-03-31'), ['2027-01-15', '2027-02-15', '2027-03-15'], 'a rule without a first due day is what it was')
check(await opens({ freq: 'weekly', every: 1, days: [4], start: '2026-12-24', endMode: 'count', count: 2, first: '2026-12-31', lead: 5 }, '2027-12-31'), ['2026-12-24', '2026-12-31'], 'so many runs, each counted once')
await no(U.josiah, `SELECT public.mkt_task_make($1, 'recurring', 'x', 'social', '', $2::jsonb, $3::jsonb)`, [CAR, js(three), js({ freq: 'monthly', mday: '32', start: today, endMode: 'never' })], /day of the month/, 'a month has no 32nd', MAKER)
await no(U.josiah, `SELECT public.mkt_task_make($1, 'recurring', 'x', 'social', '', $2::jsonb, $3::jsonb)`, [CAR, js(three), js({ freq: 'weekly', days: [1], start: today, endMode: 'never', first: await plus(today, -1) })], /first due/, 'nor a first day that has gone', MAKER)

// ── A workflow: one name, an icon, a draft until Save ───────────────────────────────────────────────────────────────
const SAVE = 'SELECT public.mkt_flow_save($1, $2, $3::jsonb, $4)'
const save = async (fid, rev, patch, publish = false, user = U.josiah) => { await as(user, MANAGER); return one(SAVE, [fid, rev, js(patch), publish]) }
const row = fid => peek(`SELECT w.action, w.tname, w.icon, w.draft_rev AS rev, w.published_rev AS pub, w.version, c.name AS cat FROM public.mkt_workflows w JOIN public.mkt_workflow_categories c ON c.id = w.category_id WHERE w.id = $1`, [fid]).then(r => r[0])
const offered = async () => { await as(U.mei, MAKER); return one('SELECT public.mkt_workflow_picker()') }
const offer = async fid => (await offered()).find(x => x.id === fid)
const named = { mode: 'assign', cands: [S.mei] }
const f1 = await save(null, null, { stages: [stage('posterone1', 'Copy')] })
check(f1, { id: f1.id, rev: 1, version: 0, name: 'New workflow' }, 'one just made: a draft, not named yet')
const f2 = await save(null, null, { stages: [stage('postertwo1', 'Copy')], icon: 'flag' })
check([f2.name, (await row(f2.id)).icon], ['New workflow 2', 'flag'], 'a second one gets a number')
check(await offer(f1.id), undefined, 'a draft is not offered in New Task')
const p1 = await save(f1.id, f1.rev, { name: '  Sale   poster ', icon: 'share', stages: [stage('posterone1', 'Copy', { who: named }), stage('posterone2', 'Design', { sla: 2, appr: [{ ids: [S.josiah], rule: 'any' }] })] }, true)
check([p1.name, p1.version], ['Sale poster', 1], 'Save: saved and published in one step, its name tidied')
check(await row(f1.id), { action: 'Sale poster', tname: 'Standard', icon: 'share', rev: 2, pub: 2, version: 1, cat: 'Sale poster' }, '…its category renamed with it')
let o = await offer(f1.id)
check([o.called, o.icon, o.version, o.stages.map(s => s.who)], ['Sale poster', 'share', 1, [named, { mode: 'assign', cands: [] }]], 'offered in New Task: its name, its icon, who does what')
check(await save(f1.id, p1.rev, {}, true), { ...p1 }, 'nothing changed: Save does nothing')
const p2 = await save(f1.id, p1.rev, { name: 'Poster', icon: 'photo' })
o = await offer(f1.id)
check([p2.name, o.called, o.icon], ['Poster', 'Sale poster', 'share'], 'a name changed is a draft until Save: New Task still offers what was saved')
await no(U.josiah, SAVE, [f1.id, p1.rev, js({ name: 'Late' }), false], /changed this workflow since you opened it/, 'somebody was faster')
check((await q('SELECT 1').then(() => peek1(`SELECT count(*)::integer FROM public.mkt_workflow_categories WHERE name = 'Late'`))), 0, '…and nothing of it stays')
const undone = await (async () => { await as(U.josiah, MANAGER); return one('SELECT public.mkt_flow_undo($1, $2)', [f1.id, p2.rev]) })()
check([undone.name, await row(f1.id)], ['Sale poster', { action: 'Sale poster', tname: 'Standard', icon: 'share', rev: 4, pub: 4, version: 1, cat: 'Sale poster' }], 'Undo changes: what was saved, its name and icon too — nothing left to save')
await no(U.josiah, 'SELECT public.mkt_flow_undo($1, $2)', [f2.id, f2.rev], /never saved/, 'one never saved has nothing to go back to')
const twin = await save(f2.id, f2.rev, { name: 'sale poster' }, true)
check([twin.name, (await offer(f2.id)).called], ['sale poster 2', 'sale poster 2'], 'two never share a name: the second gets a number, whatever the case')
const same = await save(null, null, { name: 'Sale poster', stages: [stage('posterthr1', 'Copy')] })
check(same.name, 'Sale poster 3', '…and the third')
check((await peek1(`SELECT count(*)::integer FROM public.mkt_workflow_categories c WHERE NOT EXISTS (SELECT 1 FROM public.mkt_workflows w WHERE w.category_id = c.id)`)), 0, 'no category is left with nothing in it')
await no(U.mei, SAVE, [null, null, js({ name: 'Mine' }), false], /the manager's/, 'the builder is the manager’s', MAKER)
await no(U.mei, 'SELECT public.mkt_flow_undo($1, $2)', [f1.id, 4], /the manager's/, '…taking back too', MAKER)
await no(U.josiah, SAVE, [f2.id, twin.rev, js({ icon: 'not an icon' }), false], /Not an icon/, 'an icon by its name')

// Two templates of one category: the one called by the category's own name stays in it.
await as(U.josiah, MANAGER)
const full = await one(`SELECT public.mkt_workflow_save(NULL, NULL, $1::jsonb)`, [js({ action: 'Reels', tname: 'Full production', stages: [stage('fullprodn1', 'Edit')] })])
const bare = await save(full.id, full.rev, { name: 'reels' })
const reels = await row(full.id)
check([bare.name, reels.action, reels.tname, reels.cat], ['Reels', 'Reels', 'Standard', 'Reels'], '"Reels · Full production" called "reels": the category, its template Standard')
check((await row(edits.id)).cat, 'Reels', '…the other template where it was')
// A category with other templates keeps its name; a template that had one of its own gets a category of its new name.
const renamed = await save(edits.id, edits.rev, { name: 'Cut-downs' })
check([renamed.name, (await row(edits.id)).cat], ['Cut-downs', 'Cut-downs'], 'an older template renamed is called by one name')
const shown = async () => { await as(U.josiah, MANAGER); return (await one('SELECT public.mkt_workflows()')).workflows }
check((await shown()).find(x => x.id === video.id).pubName, null, 'an older version kept no name: it is called as now')
check((await offer(video.id)).called, 'video', '…"video", never "video · Standard"')

// ── What the editor does not show is kept through a save ────────────────────────────────────────────────────────────
const was = (await shown()).find(x => x.id === video.id)
const touched = was.draft.map((s, i) => (i === 1 ? { ...s, name: 'Film it', who: { mode: 'assign', cands: [S.ali] } } : s))
const v2 = await save(video.id, drafty.rev, { stages: touched }, true)
const now = (await shown()).find(x => x.id === video.id)
for (const part of ['locked', 'promise', 'overdue', 'finish', 'canvas', 'note', 'emoji', 'categoryId', 'tname']) check(now[part], was[part], `${part}: kept`)
const pub = (await peek('SELECT stages, canvas, locked, promise, overdue, finish, name FROM public.mkt_workflow_versions WHERE workflow_id = $1 AND version = $2', [video.id, v2.version]))[0]
check([pub.locked, pub.promise, pub.overdue, pub.finish, pub.name], [true, 9, was.overdue, was.finish, 'video'], '…and in the version saved')
check(pub.stages.map(s => [s.name, s.dept, s.who.cands]), [['Script', 'content', []], ['Film it', 'content', [S.ali]], ['Post', '', []]], '…its groups, and the person named')
check(pub.canvas.sections.flatMap(s => s.fields.map(f => [f.label, f.type, f.stage])).filter(f => f[2] === 'stagesone1'),
  [['New field', 'Text', 'stagesone1'], ['New field (2)', 'Number', 'stagesone1'], ['New field (3)', 'Person', 'stagesone1']], '…every field on its stage')

// ── Nine kinds, on a workflow and on a task ─────────────────────────────────────────────────────────────────────────
const kinds = [['Text', 'text'], ['Text', 'link'], ['Text', 'place'], ['File', 'file'], ['File', 'photo'], ['File', 'video'], ['Checkbox', 'photo'], ['Date', 'link'], ['Text', 'photo']]
const spec = kinds.map(([type, ask], i) => ({ id: `kind${i}`, label: `${type} ${i}`, type, ask, stage: 'kindstage1', req: true, pic: true }))
const kf = await save(null, null, { name: 'Kinds', stages: [stage('kindstage1', 'All', { who: named })], canvas: { req: { pic: true }, sections: [{ id: 'xkind', emoji: '🎯', title: 'All', stage: 'kindstage1', req: true, pic: true, fields: spec }] } }, true)
const told = ['text', 'link', 'place', 'file', 'photo', 'video', null, null, null]
check((await offer(kf.id)).canvas.sections[0].fields.map(f => f.ask ?? null), told, 'a text and a file say which they are; nothing else does')
await as(U.josiah, MAKER)
const fromFlow = await one(`SELECT public.mkt_task_make($1, 'quick', 'From it', 'social', '', $2::jsonb, p_workflow => $3, p_version => 1, p_due => $4::date)`, [CAR, js([{ name: 'All', who: S.mei, sla: 2, sid: 'kindstage1', form: spec }]), kf.id, far])
const made = (await peek('SELECT workflow_name, workflow_version, due_on::text AS due, canvas_def IS NOT NULL AS canvas FROM public.mkt_projects WHERE id = $1', [fromFlow.id]))[0]
check(made, { workflow_name: 'Kinds', workflow_version: 1, due: far, canvas: true }, 'a task from a saved workflow: its name, its version, its due day')
check(await peek1(`SELECT jsonb_agg(f -> 'ask') FROM public.mkt_stages s, jsonb_array_elements(s.spec -> 'form') f WHERE s.project_id = $1`, [fromFlow.id]), told, '…its fields of their kinds')
await save(kf.id, kf.rev, { name: 'Kinds, new', stages: [stage('kindstage1', 'Changed', { who: named })] }, true)
check([(await peek1('SELECT workflow_name FROM public.mkt_projects WHERE id = $1', [fromFlow.id])), await peek1('SELECT name FROM public.mkt_stages WHERE project_id = $1', [fromFlow.id])], ['Kinds', 'All'], 'a workflow changed later leaves the tasks it made as they are')

// ── Replace Person carries the whole of a version ───────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_replace_person($1, $2, $3::text[], 'Left')`, [S.ali, S.siti, [`wf:${video.id}`]])
const swapped = (await peek('SELECT stages, promise, overdue, finish, name FROM public.mkt_workflow_versions WHERE workflow_id = $1 ORDER BY version DESC LIMIT 1', [video.id]))[0]
check([swapped.stages[1].who.cands, swapped.promise, swapped.overdue, swapped.finish, swapped.name], [[S.siti], 9, was.overdue, was.finish, 'video'], 'whoever takes over is named; its rules, its finish and its name stay')

// ── New Task's one read ─────────────────────────────────────────────────────────────────────────────────────────────
await as(U.mei, MAKER)
const opened = links => one('SELECT public.mkt_new_task($1::jsonb)', [js(links)])
const sheet = await opened({ from: t1.track.toLowerCase() })
check([sheet.today, sheet.me, sheet.subs.map(s => s.code).includes('CAR')], [today, S.mei, true], 'the day, who one is, the companies')
check(sheet.from, { id: t1.id, track: t1.track, title: 'Due in six weeks', sub: CAR }, 'the task it is opened from, by its ID')
check(sheet.workflows, await one('SELECT public.mkt_workflow_picker()'), 'the workflows saved')
check((await opened({ from: weekly.track })).from, null, 'never from a recurring task’s pattern')
check([(await one('SELECT public.mkt_new_task()')), await opened({ from: ' ' })].map(x => [x.from, x.about]), [[null, []], [null, []]], '…nor from nothing')
const camp = await one('SELECT public.mkt_campaign_save(NULL, NULL, $1::jsonb)', [js({ sub: CAR, name: 'Raya sale', from: far, until: far })])
check((await opened({ campaign: camp.id })).about, [{ kind: 'campaign', name: 'Raya sale', sub: CAR }], 'the campaign it is made for, by its name')
check((await opened({ campaign: camp.id, from: t1.id })).from.id, t1.id, '…beside the task it is opened from')
await one('SELECT public.mkt_campaign_delete($1)', [camp.id])
check([(await opened({ campaign: camp.id })).about, (await opened({ campaign: 'none of ours' })).about], [[], []], 'one that is deleted, or never was, is nothing to be made for')
const hand = async who => (await peek1(`SELECT count(*)::integer FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id AND p.cur = s.idx
   WHERE p.status = 'active' AND NOT (p.kind = 'recurring' AND (p.series_id IS NULL OR p.starts_on > $2::date)) AND s.status IN ('todo', 'accepted', 'changes') AND s.owner_staff = $1`, [who, today]))
check(sheet.team.map(p => p.load), await Promise.all(sheet.team.map(p => hand(p.id))), 'how much each has in hand')
check([sheet.team.find(p => p.id === S.kai).login, sheet.team.find(p => p.id === S.mei).load > 0, sheet.team.some(p => p.id === S.lee)], [false, true, false], '…who has no login; nobody of another department')
await one(`SELECT public.mkt_new_draft_save(NULL, NULL, '{"title": "Half typed", "mode": "task"}')`)
check((await one('SELECT public.mkt_new_task()')).drafts.map(x => x.title), ['Half typed'], 'one’s own drafts')
await as(U.josiah, MANAGER)
check((await one('SELECT public.mkt_new_task()')).drafts, [], '…nobody else’s')
await no(U.lee, 'SELECT public.mkt_new_task()', [], /not open to your account/, 'Marketing · Create to read it', VIEW)

// ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
const may = (role, sig) => peek1('SELECT has_function_privilege($1, $2, $3)', [role, `public.${sig}`, 'EXECUTE'])
const CALLED = ['mkt_task_make(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb,uuid,integer,date)', 'mkt_new_task(jsonb)', 'mkt_flow_save(uuid,integer,jsonb,boolean)', 'mkt_flow_undo(uuid,integer)']
const HELPERS = ['mkt_date_back(uuid,date,date)', 'mkt_run_due(jsonb,integer)', 'mkt_flow_called(text,text)', 'mkt_flow_free(text,uuid)']
for (const fn of CALLED) check([await may('authenticated', fn), await may('anon', fn)], [true, false], `${fn}: a signed-in person's`)
for (const fn of HELPERS) check([await may('authenticated', fn), await may('anon', fn)], [false, false], `${fn}: nobody's but the functions'`)
await as(id(77), MAKER)
await refuses('SELECT public.mkt_task_make($1, $2, $3, $4, $5, $6::jsonb)', [CAR, 'quick', 'x', 'social', '', '[]'], /1 to 20 stages/, 'the refusals of mkt_task_create stand')

m.done('validate-marketing-new-task')
