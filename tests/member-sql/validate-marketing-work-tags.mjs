// Local PostgreSQL regression for 20261231050000 (2026-12-31 — the user, of a task's Note: "put @ can tag people or can select file from library"; "select the single task
// or the whole sub task to assign other people to do"): an @ in the words of a task names a person, who hears of it once, or a file of the Library; and the note or the files
// of a stage that asks for nothing by name go to somebody else and come back. Marketing's migrations run in production's order, then this one, twice. No live I/O.
import { id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261231050000_marketing_work_tags.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
await asSystem()
await q('ALTER TABLE public.app_notifications ADD COLUMN IF NOT EXISTS push_taken_at timestamptz, ADD COLUMN IF NOT EXISTS pushed_at timestamptz')
const md5 = fn => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE proname = $1`, [fn])
check([await md5('mkt_buddy_calls'), await md5('mkt_subtask_add'), await md5('mkt_subtask_into_field')],
  ['696ee237d19930f69fe54983a5a69288', 'ff9889f3b7db0f3e51d290c6d648cdf9', 'cc532723b604ec4bcb98fd29c36a9e5a'], 'the bodies it changes are production’s')
await m.run(MIG)
const bodies = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(p.prosrc) AS md5 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'mkt%' ORDER BY 1`)
const once = await bodies()
await m.run(MIG)
check(await bodies(), once, 'run again: nothing')

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const [folder, poster, other] = [101, 102, 103].map(id)
await asSystem()
await q(`INSERT INTO public.mkt_lib_folders (id, subsidiary_id, name, color) VALUES ($1, $2, 'Raya', 'oklch(0.6 0.1 40)')`, [folder, CAR])
await q(`INSERT INTO public.mkt_lib_files (id, folder_id, name, path, size, mime) VALUES ($1, $3, 'Raya poster.jpg', 'library/${id(201)}/a.jpg', 1, 'image/jpeg'), ($2, $3, 'Old.jpg', 'library/${id(202)}/b.jpg', 1, 'image/jpeg')`, [poster, other, folder])
/** A task of one stage of Mei's that asks for nothing by name; Mei has begun. */
const task = async (title, form = undefined) => {
  await as(U.josiah, MANAGER)
  const t = await one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', '', $3::jsonb, NULL)`, [CAR, title, JSON.stringify([{ name: 'To do', who: S.mei, sla: 2, ...(form ? { form } : {}) }])])
  await as(U.mei, STAFF)
  await q('SELECT public.mkt_stage_accept($1)', [t.id])
  await q('SELECT public.mkt_stage_start($1)', [t.id])
  return t
}
const save = (t, work) => as(U.mei, STAFF).then(() => q('SELECT public.mkt_stage_save($1, $2::jsonb)', [t.id, JSON.stringify(work)]))
const work = t => peek1('SELECT work FROM public.mkt_stages WHERE project_id = $1 AND idx = 0', [t.id])
const mark = (t, field, marks, sub = null) => one('SELECT public.mkt_work_mark($1, $2, 0, $3, $4::jsonb)', [t.id, sub, field, JSON.stringify(marks)])
const bell = user => peek(`SELECT title, body, ref_id, data ->> 'type' AS type, data ->> 'by' AS by FROM public.app_notifications WHERE user_id = $1 AND data ->> 'type' = 'tag' ORDER BY created_at, id`, [user])
const ALI = { k: 'person', id: S.ali, as: 'Ali' }
const FILE = { k: 'file', id: poster, as: 'Raya poster.jpg' }

// ── @ ──
const t = await task('Thumbnail')
await save(t, { notes: 'Ask @Ali to use\n@Raya poster.jpg' })
await as(U.mei, STAFF)
check(await mark(t, '', [ALI, FILE, { k: 'person', id: S.siti, as: 'Siti' }, { k: 'order', id: poster, as: 'Ali' }]), [{ k: 'person', id: S.ali, as: 'Ali' }, { k: 'file', id: poster, as: 'Raya poster.jpg' }],
  'a person and a file; whoever is not in the words, and what is neither, is left out')
check(await bell(U.ali), [{ title: 'Mei named you in the note', body: `${t.track} · Thumbnail: Ask @Ali to use @Raya poster.jpg`, ref_id: t.track, type: 'tag', by: S.mei }], 'who is named hears of it, with the words')
check(await bell(U.siti), [], 'nobody else does')
await as(U.mei, STAFF)
await mark(t, '', [ALI])
check((await bell(U.ali)).length, 1, 'said again within ten minutes: told once')
await asSystem()
await q(`UPDATE public.mkt_work_marks SET told_at = now() - interval '1 hour'`)
await as(U.mei, STAFF)
await mark(t, '', [ALI])
check((await bell(U.ali)).length, 2, 'an hour later it is another one')
await as(U.ali, STAFF)
check((await one('SELECT public.mkt_buddy_calls()')).map(c => [c.data.type, c.first]), [['tag', 'Mei'], ['tag', 'Mei']], 'and the writer’s buddy brings it')
await refuses('SELECT public.mkt_work_mark($1, NULL, 0, $2, $3::jsonb)', [t.id, '', JSON.stringify([ALI])], /not yours to write in/, 'somebody else’s words')
await as(U.mei, VIEW)
await refuses('SELECT public.mkt_work_mark($1, NULL, 0, $2, $3::jsonb)', [t.id, '', '[]'], /not open to your account/, 'only to look')
check((await one('SELECT public.mkt_work_marks_of($1)', [t.id])).length, 2, 'whoever may look reads which they are')
await as(U.ali, [])
await refuses('SELECT public.mkt_work_marks_of($1)', [t.id], /not open to your account/, 'nobody outside Marketing')
await as(U.josiah, MANAGER)
await mark(t, '', [{ k: 'person', id: S.kai, as: 'Kai' }, { k: 'person', id: S.lee, as: 'Ali' }])
check((await one('SELECT public.mkt_work_marks_of($1)', [t.id])).length, 2, 'nobody who is not in the words, nor off the team')
await asSystem()
await q('UPDATE public.mkt_lib_files SET trashed_at = now() WHERE id = $1', [poster])
await as(U.mei, STAFF)
check(await one('SELECT public.mkt_work_marks_of($1)', [t.id]), [{ k: 'person', id: S.ali, as: 'Ali' }], 'a file that was deleted is words again')

// ── The note given to somebody else ──
const DUE = await peek1(`SELECT due_on::text FROM public.mkt_stages WHERE project_id = $1`, [t.id])
const give = async (x, field) => { await as(U.mei, STAFF); return one('SELECT public.mkt_subtask_add($1, $2, $3, $4, $2)', [x.id, field, S.ali, DUE]) }
const sub = s => peek1('SELECT to_jsonb(t) FROM public.mkt_subtasks t WHERE id = $1', [s.subtask])
const through = async (s, w) => {
  await as(U.ali, STAFF)
  await q('SELECT public.mkt_subtask_take($1, true)', [s.subtask])
  await q('SELECT public.mkt_subtask_save($1, $2::jsonb)', [s.subtask, JSON.stringify(w)])
  await q('SELECT public.mkt_subtask_deliver($1)', [s.subtask])
  await as(U.mei, STAFF)
  await q('SELECT public.mkt_subtask_review($1, true)', [s.subtask])
}
const n = await give(t, 'Note')
check([(await sub(n)).work.vals, (await work(t)).notes, (await sub(n)).ask.type], [{ Note: 'Ask @Ali to use\n@Raya poster.jpg' }, '', 'Text'], 'what was typed goes along, and asks for words')
await refuses('SELECT public.mkt_subtask_add($1, $2, $3, $4, $2)', [t.id, 'Note', S.siti, DUE], /with somebody already/, 'it is with one person at a time')
await through(n, { vals: { Note: 'Done, blue one' } })
check([(await work(t)).notes, (await work(t)).vals], ['Done, blue one', {}], 'approved, it is the stage’s note')

// ── Its files ──
await asSystem()
await q(`UPDATE public.mkt_stages SET work = work || '{"files": [{"path": "stage/a/a.jpg", "name": "a.jpg", "size": 1, "mime": "image/jpeg", "field": null}]}' WHERE project_id = $1`, [t.id])
const g = await give(t, 'File')
check([(await sub(g)).work.files.map(x => [x.name, x.field]), (await work(t)).files, (await work(t)).notes], [[['a.jpg', 'File']], [], 'Done, blue one'], 'its files go along; its note stays')
await as(U.mei, STAFF)
await q('SELECT public.mkt_subtask_remove($1)', [g.subtask])
check((await work(t)).files.map(x => [x.name, x.field]), [['a.jpg', null]], 'taken back, they stand where they stood')
await asSystem()
await q(`UPDATE public.mkt_stages SET work = work || '{"files": []}' WHERE project_id = $1`, [t.id])
await through(await give(t, 'File'), { vals: { File: 'https://drive.google.com/x' } })
check([(await work(t)).links, (await work(t)).vals], [[{ url: 'https://drive.google.com/x', label: '' }], {}], 'a link answers for a file: it is the stage’s link')

// A stage that asks for something by name has no note to give away.
const named = await task('Named', [{ label: 'Copy', type: 'Text' }])
await as(U.mei, STAFF)
await refuses('SELECT public.mkt_subtask_add($1, $2, $3, $4, $2)', [named.id, 'Note', S.ali, DUE], /not on this stage/, 'only what is there')
await through(await give(named, 'Copy'), { vals: { Copy: 'Buy now' } })
check((await work(named)).vals, { Copy: 'Buy now' }, 'a field goes and comes as before')
m.done('marketing work tags')
