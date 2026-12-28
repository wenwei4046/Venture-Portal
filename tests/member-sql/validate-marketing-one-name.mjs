// Local PostgreSQL regression for 20261228041000 (2026-12-28 — Loo's live test, his B10: "我的名字有三种写法：Loo、Wen Wei、Loo Wen Wei。请统一"): what somebody wants to be called
// stands in People, and every function of Marketing that writes a name asks the one rule — the preferred name, else the first name, else the first word of the full one. What he saw is
// shown first, as production has it; then the change, twice; then every page again, his own lines, and that nobody else's moved. Marketing's migrations run in production's order
// (marketing-db.mjs). No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261228041000_marketing_one_name.sql'
const text = await sql(MIG)
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-28) ────────────────────────────────────
const NAMED = [...text.slice(0, text.indexOf('BEGIN;')).matchAll(/^-- {3}(mkt_\w+\([^)]*\)) +([0-9a-f]{32})$/gm)].map(([, fn, md5]) => ({ fn, md5 }))
const LISTED = [...text.matchAll(/^ {2}\('public\.(mkt_\w+\([^)]*\))', \d, \d\)/gm)].map(x => x[1])
check([NAMED.length, LISTED], [43, NAMED.map(x => x.fn)], 'the 43 of its head are the ones it changes')
// Three that production keeps without some of their comments: the same but for those lines (compared by hand, 2026-12-28).
const LESS = { 'mkt_product_delete(uuid,integer)': '3cafb494b93c1f7e9b897046fec7b707', 'mkt_product_save(uuid,integer,jsonb)': '4833fd7f97d197959f862adb6a903b9d', 'mkt_products()': 'c5ae9b7acc5b8d11318d35528e9ad7a6' }
const bodies = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(replace(p.prosrc, chr(13), '')) AS md5 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'mkt%' ORDER BY 1`)
const was = await bodies()
check(NAMED.map(x => was.find(b => b.fn === x.fn)), NAMED.map(x => ({ fn: x.fn, md5: LESS[x.fn] ?? x.md5 })), 'as production has them')
/** Functions of Marketing that put a name together by themselves: from People, or from the login. */
const OWN = `SELECT p.oid::regprocedure::text AS fn FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'mkt%' AND p.proname <> 'mkt_called'
  AND (p.prosrc ~ 'split_part\\(btrim\\(\\w+\\.employee_name' OR p.prosrc ~ 'SELECT\\s+u\\.name\\s+FROM\\s+public\\.users') ORDER BY 1`
check((await peek(OWN)).map(x => x.fn).sort(), [...LISTED].sort(), 'and they are all there are')

// ── Loo, as People has him: a director, on nobody's roster; and another login of the same name, nobody's record ──────────────
const LOO = id(21), SAME = id(22)
await asSystem()
await db.exec(`
  ALTER TABLE public.app_notifications ADD COLUMN pushed_at timestamptz;
  CREATE TABLE public.user_permission_cells (user_id uuid, function_key text, action text, scope text);
  INSERT INTO public.users (id, name, email) VALUES ('${LOO}', 'LOO WEN WEI', 'loo@x.my'), ('${SAME}', 'LOO WEN WEI', 'another@x.my');
  INSERT INTO public.departments (id, name, segment_key) VALUES ('${id(203)}', 'Director', 'director');
  INSERT INTO public.hr_staff_costs (id, employee_name, first_name, user_id, department_id) VALUES ('${id(31)}', 'LOO WEN WEI', 'WEN WEI', '${LOO}', '${id(203)}');`)
const boss = (what, params = []) => as(LOO, MANAGER).then(() => one(what, params))
const mei = (what, params = []) => as(U.mei, MANAGER).then(() => one(what, params))
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const N = n => id(7000 + n)

// What he does: a task, for Ali too; minutes, with himself there; a comment; a template published. (The team's chat is the roster's: Mei's.)
const task = await boss(`SELECT public.mkt_task_make($1, 'quick', 'Reel', 'other', '', $2::jsonb)`, [CAR, JSON.stringify([{ name: 'Edit', who: S.ali, sla: 1, appr: [], form: [] }, { name: 'Post', who: S.mei, sla: 1, appr: [], form: [] }])])
const { ver } = (await peek(`SELECT ver FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [task.id]))[0]
await boss(`SELECT public.mkt_press_for($1, 'accept', $2::jsonb)`, [S.ali, JSON.stringify({ project: task.id, stage: 0, ver, level: 0 })])
await mei(`SELECT public.mkt_chat_send('lobby', 'Morning', NULL, NULL)`)
const kick = (await boss(`SELECT public.mkt_minutes_templates()`)).templates.find(t => t.name === 'Kickoff')
await boss(`SELECT public.mkt_minutes_form_save($1, $2, '{}'::jsonb, true, NULL)`, [kick.id, kick.rev])
const first = await boss(`SELECT public.mkt_minutes_write($1, NULL, $2::jsonb)`, [N(1), JSON.stringify({ template: kick.id, version: 1, title: 'Year end', people: [S.mei, id(31)], vals: { Objective: 'Sell 120' } })])
await boss(`SELECT public.mkt_minutes_write($1, $2, $3::jsonb)`, [N(1), first.rev, JSON.stringify({ title: 'Year end sale' })])
await boss(`SELECT public.mkt_talk_say($1, $2, $3, 'Bigger logo', '{}'::uuid[], '{"part":"top","name":"Reel"}')`, [task.track, id(8001), id(8002)])

/** Every page that says who, as somebody of the team reads it. */
const pages = async () => {
  const refused = async (what, params) => { await as(U.mei, MANAGER); return q(what, params).then(() => 'nothing', e => e.message) }
  return {
    board: await mei(`SELECT public.mkt_board()`), task: await mei(`SELECT public.mkt_project($1)`, [task.track]), history: await mei(`SELECT public.mkt_project_log($1)`, [task.id]),
    chats: await mei(`SELECT public.mkt_chat_list()`), chat: await mei(`SELECT public.mkt_chat_thread('lobby')`), comments: await mei(`SELECT public.mkt_talk($1)`, [task.track]),
    list: await mei(`SELECT public.mkt_minutes_list()`), minutes: await mei(`SELECT public.mkt_minutes_whole($1)`, [N(1)]), forms: await mei(`SELECT public.mkt_minutes_templates()`),
    workflows: await mei(`SELECT public.mkt_workflows()`), products: await mei(`SELECT public.mkt_products()`), search: await mei(`SELECT public.mkt_search('Reel')`),
    replace: await mei(`SELECT public.mkt_replace_people()`), home: await mei(`SELECT public.mkt_homes()`),
    twice: await refused(`SELECT public.mkt_minutes_write($1, $2, '{"title":"Mine"}')`, [N(1), first.rev]),
  }
}
/** But for `full`, the whole name kept beside what one is called: a search finds somebody by it, no page says it. */
const said = p => JSON.stringify(p, (k, v) => (k === 'full' ? undefined : v))
/** Where his name is said in any of its three ways, and which. */
const ways = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, [...new Set(said(v).match(/LOO WEN WEI|WEN WEI|\bLoo\b/g) ?? [])].sort()]).filter(([, l]) => l.length))
const before = await pages()
check(ways(before), {
  board: ['WEN WEI'], task: ['LOO WEN WEI', 'WEN WEI'], history: ['WEN WEI'], comments: ['WEN WEI'], list: ['WEN WEI'], minutes: ['WEN WEI'], forms: ['LOO WEN WEI'], replace: ['WEN WEI'],
  twice: ['LOO WEN WEI'],
}, 'what he saw: one person, called by his first name here and by the whole of it there')
check(before.twice, 'LOO WEN WEI changed these minutes since you opened them.', 'and in capitals to a colleague')

// Written down beside what he did: his, and lines that only look like his. What somebody typed is on a task of its own.
await as(U.josiah, MANAGER)
const typed = await one(`SELECT public.mkt_task_make($1, 'quick', 'Banner', 'other', '', $2::jsonb)`, [CAR, JSON.stringify([{ name: 'Draw', who: S.ali, sla: 1, appr: [], form: [] }])])
await asSystem()
await db.exec(`
  INSERT INTO public.mkt_lib_folders (id, subsidiary_id, name, color) VALUES ('${id(501)}', '${CAR}', 'Shoot', 'oklch(0.6 0.1 40)');
  INSERT INTO public.mkt_lib_files (id, folder_id, name, path, size, mime, created_by, by_name) VALUES
    ('${id(511)}', '${id(501)}', 'a.jpg', 'library/${id(501)}/a.jpg', 1, 'image/jpeg', '${LOO}', 'WEN WEI for JOEY'), ('${id(512)}', '${id(501)}', 'b.jpg', 'library/${id(501)}/b.jpg', 1, 'image/jpeg', '${U.mei}', 'Mei'),
    ('${id(513)}', '${id(501)}', 'c.jpg', 'library/${id(501)}/c.jpg', 1, 'image/jpeg', '${SAME}', 'WEN WEI'), ('${id(514)}', '${id(501)}', 'd.jpg', 'library/${id(501)}/d.jpg', 1, 'image/jpeg', '${LOO}', 'WEN WEIJIE');
  UPDATE public.mkt_stages SET work = '{"notes":"WEN WEI said so","files":[{"by":"WEN WEI for ALI","name":"WEN WEI.mp4","path":"x"},{"by":"Mei","name":"y","path":"y"},{"name":"old","path":"z"}]}' WHERE project_id = '${typed.id}';`)
const logged = () => peek(`SELECT id, actor_name AS who, (to_jsonb(e) - 'actor_name')::text AS rest FROM public.mkt_events e ORDER BY id`)
const trail = await logged()
check([...new Set(trail.map(e => e.who))].sort(), ['SIA', 'WEN WEI', 'WEN WEI for Ali'], 'the history as it was written')

const then = await pages()
await asSystem()

// ── The change ───────────────────────────────────────────────────────────────────────────────────────
await m.run(MIG)
const once = await bodies()
await m.run(MIG)
check(await bodies(), once, 'run again: nothing')
const moved = once.filter(b => was.find(w => w.fn === b.fn)?.md5 !== b.md5).map(b => b.fn)
check(moved.sort(), [...LISTED, 'mkt_called(text,text,text)', 'mkt_me_called()'].sort(), 'those 43, and its own two')
check(await peek(OWN), [], 'no function of Marketing puts a name together by itself any more')

const after = await pages()
check(ways(after), { board: ['Loo'], task: ['Loo'], history: ['Loo'], comments: ['Loo'], list: ['Loo'], minutes: ['Loo'], forms: ['Loo'], replace: ['Loo'], twice: ['Loo'] }, 'Loo, on every one of them')
check(after.twice, 'Loo changed these minutes since you opened them.', 'also to a colleague')
/** All of a page but how he is called, and the seconds that passed. */
const rest = p => said({ ...p, forms: null, twice: null }).replaceAll('LOO WEN WEI', 'Loo').replaceAll('WEN WEI', 'Loo').replace(/"(now|at|today)":"[^"]*"/g, '')
check(rest(after), rest(then), 'and nothing else of them moved: everybody without a preferred name is called as before')

// ── His own lines, and nobody else's ───────────────────────────────────────────────────────────────────
const now = await logged()
check(now.map(e => e.rest), trail.map(e => e.rest), 'the history: who, when and what as it was')
check(now.map(e => e.who), trail.map(e => e.who.replace('WEN WEI', 'Loo')), '…with his name as he is called')
check((await peek(`SELECT by_name AS v FROM public.mkt_lib_files ORDER BY id`)).map(x => x.v), ['Loo for JOEY', 'Mei', 'WEN WEI', 'WEN WEIJIE'], 'a file he added for Joey; not one of another login, nor another name')
check(await peek1(`SELECT work::text FROM public.mkt_stages WHERE project_id = $1`, [typed.id]),
  await peek1(`SELECT '{"notes":"WEN WEI said so","files":[{"by":"Loo for ALI","name":"WEN WEI.mp4","path":"x"},{"by":"Mei","name":"y","path":"y"},{"name":"old","path":"z"}]}'::jsonb::text`), 'a file handed in with a stage; what was typed stays typed')

// ── The rule ─────────────────────────────────────────────────────────────────────────────────────────
const called = (...a) => peek1(`SELECT public.mkt_called($1, $2, $3)`, a)
check([await called('Loo', 'WEN WEI', 'LOO WEN WEI'), await called(null, 'WEN WEI', 'LOO WEN WEI'), await called('  ', ' ', ' SIA  JOSIAH'), await called(null, null, null)], ['Loo', 'WEN WEI', 'SIA', null],
  'the preferred name, else the first name, else the first word of the full one')
const me = (user, role = 'authenticated') => as(user, VIEW, role).then(() => one(`SELECT public.mkt_me_called()`))
check([await me(LOO), await me(U.mei), await me(U.boss), await me(null)], [{ called: 'Loo', preferred: 'Loo' }, { called: 'Mei', preferred: null }, { called: 'Principal', preferred: null }, null],
  'one’s own: as everybody reads it, and whether one said so; a shared login goes by its own')
check(await peek(`SELECT r AS role, has_function_privilege(r, 'public.mkt_me_called()', 'EXECUTE') AS own, has_function_privilege(r, 'public.mkt_called(text,text,text)', 'EXECUTE') AS rule,
    has_column_privilege(r, 'public.hr_staff_costs', 'preferred_name', 'SELECT') AS col FROM unnest(ARRAY['anon', 'authenticated']) r`),
  [{ role: 'anon', own: false, rule: false, col: false }, { role: 'authenticated', own: true, rule: false, col: true }], 'asked by whoever is signed in; People’s rows decide who reads the column')

// ── HR gives a colleague one, and takes it back ─────────────────────────────────────────────────────────
await asSystem()
await q(`UPDATE public.hr_staff_costs SET preferred_name = 'Lingling' WHERE id = $1`, [S.mei])
const team = async () => (await as(U.ali, STAFF).then(() => one(`SELECT public.mkt_board()`))).team.find(p => p.id === S.mei).first
check([await team(), (await as(U.ali, VIEW).then(() => one(`SELECT public.mkt_chat_thread('lobby')`))).messages.find(x => x.body === 'Morning').first], ['Lingling', 'Lingling'], 'on the team and in the chat at once')
await as(U.mei, MAKER)
await one(`SELECT public.mkt_task_make($1, 'quick', 'Poster', 'other', '', $2::jsonb)`, [CAR, JSON.stringify([{ name: 'Draw', who: S.mei, sla: 1, appr: [], form: [] }])])
check(await peek1(`SELECT actor_name FROM public.mkt_events ORDER BY id DESC LIMIT 1`), 'Lingling', 'and on what she does from now on')
await asSystem()
await q(`UPDATE public.hr_staff_costs SET preferred_name = NULL WHERE id = $1`, [S.mei])
check(await team(), 'Mei', 'none: her first name again')
await asSystem()
for (const [bad, why] of [['', 'nothing at all'], ['   ', 'spaces'], ['x'.repeat(41), 'longer than a name'],]) await refuses(`UPDATE public.hr_staff_costs SET preferred_name = $1 WHERE id = $2`, [bad, S.mei], /hr_staff_costs_preferred_name_check/, `not ${why}`)
await m.run(MIG)
check(await peek1(`SELECT string_agg(coalesce(preferred_name, '-'), ',' ORDER BY id) FROM public.hr_staff_costs WHERE id IN ($1, $2)`, [S.mei, id(31)]), '-,Loo', 'run once more: nobody else gets one')

m.done('Marketing: one name for a person')
