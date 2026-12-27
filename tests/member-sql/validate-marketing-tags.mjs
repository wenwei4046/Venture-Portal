// Local PostgreSQL regression for 20261227210500 (2026-12-27 — Marketing View v3): what a colleague's buddy comes over with — a
// comment, an answer, one's name in the team's chat, work that waits for one — whose it is, until it is read or no longer waits;
// a name in the team's chat; a comment deleted by a manager and who may put it back; what only the old My Space kept, gone, and
// what stays. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { randomUUID } from 'node:crypto'
import { id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227210500_marketing_buddies_bring_tags.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
await asSystem()
// Production's notices know whether a phone was told (web push, 2026-10-06); the stand-in does not.
await q('ALTER TABLE public.app_notifications ADD COLUMN push_taken_at timestamptz, ADD COLUMN pushed_at timestamptz')
await q('CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text)')

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27) ────────────────────────────────────
const PRODUCTION = {
  'mkt_notify(uuid,uuid,text,text,text)': '481c94a509904e8fbcb197ecb0a270ac', 'mkt_subtask_tell(uuid,text,text,text)': '3d04e791c23145e9cd3ee1c7294857ee',
  'mkt_subtask_nudge(uuid)': '6ed5faad71fb3edd2b62bd5ad015f45d', 'mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)': '3b52bdb0dcc6e462e6d0a38b1af3d250',
  'mkt_chat_send(text,text,uuid)': '1862abbbfbab4fb794ed0fed02ee7b9b', 'mkt_chat_read(text,bigint)': '54ad10ac9cb9533197a430c21736e50d',
  'mkt_talk_tell(uuid,jsonb,boolean)': 'fdb859b6565beb5401f702adef86644d', 'mkt_talk_whole(jsonb)': 'afedec71630387ae2776705cbcb06a2f',
  'mkt_talk_cut(uuid,boolean)': 'c87a3240cc4eaf453e75156d9f3f5d77', 'mkt_talk_counts()': '8ca4ff64360257db89be9862cf8dc0f2',
  'mkt_lib_unfiled(text)': 'aeece775ba298c312eab72beedc22959', 'mkt_space()': '12f556eee9c41a843b09eec4d5771373',
}
const md5 = fn => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`])
for (const [fn, want] of Object.entries(PRODUCTION)) check(await md5(fn), want, `${fn}: production's own`)

const asked = (fn, user, params = [], actions = STAFF) => as(user, actions)
  .then(() => one(`SELECT public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params.map(p => (p && typeof p === 'object' && !Array.isArray(p) ? JSON.stringify(p) : p))))
const no = async (user, text, params, pattern, what, actions = STAFF) => { await as(user, actions); await refuses(text, params, pattern, what) }

// ── What stood there that day ───────────────────────────────────────────────────────────────────────────────────────
// Mei dressed the old board; Ali put a picture of himself there, and never came back.
const file = async (user, name) => {
  await as(user, STAFF)
  await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":2048,"mimetype":"image/webp"}')`, [name])
  return name
}
const there = name => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])
const [cover, photo, animal, face, art] = [701, 702, 703, 704, 705].map(n => `space/${id(n)}/picture.webp`)
for (const f of [cover, photo, animal]) await file(U.mei, f)
await asked('mkt_space_save', U.mei, [{ status: 'Shooting', notes: 'Buy tape', coverPath: cover, photoPath: photo, petPath: animal, theme: { bg: 'mint', accent: 'blue', corners: 'soft' } }])
await file(U.ali, face)
await asked('mkt_space_save', U.ali, [{ avatarPath: face }])
const SET = { on: true, who: ['snake', 'dog'], talk: 'all', care: 'hour', skip: [], names: { snake: 'Olive' }, lang: 'en' }
await asked('mkt_buddy_save', U.mei, [{ set: SET }])
await asked('mkt_buddy_save', U.mei, [{ eat: `${id(900)}:0` }])
await file(U.mei, art)
const BASE = { wall: 'cream', floor: 'oak', art: 'hills', has: { sofa: [0.4, 0.08], frame: [0.5, 6.9] } }
const room = await asked('mkt_home_save', U.mei, [{ base: BASE, art }])

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const create = async (title, stages, who = U.josiah, extra = '') => {
  await as(who, MANAGER)
  return one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL${extra})`, [CAR, title, JSON.stringify(stages)])
}
/** Said by somebody: a new conversation on the page, or — no page — a reply to one. */
const say = (user, key, thread, body, names = [], at = { part: 'top' }, actions = VIEW) => {
  const own = randomUUID()
  return as(user, actions).then(() => one('SELECT public.mkt_talk_say($1, $2, $3, $4, $5::uuid[], $6::jsonb)', [key, thread, own, body, names, key ? JSON.stringify(at) : null])).then(page => ({ page, own }))
}
const cut = (user, own, on, actions = VIEW) => as(user, actions).then(() => one('SELECT public.mkt_talk_cut($1, $2)', [own, on]))
// A comment its writer took back before anybody wrote down who.
const early = await create('Before it', [{ name: 'Design', who: S.mei, sla: 2 }])
const old = randomUUID()
const { own: oldSay } = await say(U.ali, early.track, old, 'Never mind')
await cut(U.ali, oldSay, true)
await asSystem()
await q('DELETE FROM public.app_notifications')

// ── It lands: what the app that still runs asks answers as before ───────────────────────────────────────────────────
await m.run(MIG)
await m.run(MIG)
check((await peek(`SELECT column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'mkt_spaces' ORDER BY ordinal_position`)).map(x => x.c),
  ['user_id', 'avatar_path', 'created_at', 'updated_at', 'room', 'buddy', 'fed'], 'what only the old board used is gone')
check([await there(cover), await there(photo), await there(animal), await there(face), await there(art)], [0, 0, 0, 1, 1], 'its pictures with it; the colleague’s picture and the drawing in the frame stay')
check(await peek1(`SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ('mkt_space_save', 'mkt_space_of', 'mkt_pet_care')`), 0, 'and what wrote and showed them')
check(await peek1(`SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prosrc ~ '(sp|s|v_s|v_row|v_old|v_new)\\.(cover_path|photo_path|pet_path|tiles_known|theme|layout)'`), 0, 'no function names one of them')
// In the same session: a row read whole still is one.
const kept = await asked('mkt_buddy_save', U.mei, [{ eat: `${id(901)}:0` }])
check([kept.set.names, kept.fed.length], [{ snake: 'Olive' }, 2], 'the buddies are saved as before')
check([(await asked('mkt_homes', U.ali, [], VIEW)).people.find(p => p.staff === S.mei).room, (await asked('mkt_buddy', U.mei, [], VIEW)).set.who], [room, ['snake', 'dog']], 'the home and the buddies are there')
check([(await asked('mkt_space', U.ali, [], VIEW)).avatarPath, await asked('mkt_space', U.siti, [], VIEW)], [face, null], 'the AI connector of a minute ago is answered')
check((await asked('mkt_chat_list', U.mei, [], VIEW)).dms.find(d => d.staff === S.ali).avatarPath, face, 'his picture stands in the chats')
check(await peek1('SELECT public.mkt_lib_unfiled($1)', [face]), false, 'and is nobody’s to delete')
await as(U.mei, STAFF)
await q('DELETE FROM public.file_objects WHERE name = $1', [art])
check(await there(art), 1, 'nor what hangs in a frame')
// What a picture or a model of one's own asks stands as it did (their policies are the old board's).
{
  const model = `mine/${id(706)}/rocket.glb`, spare = `space/${id(707)}/spare.webp`, take = name => q(`DELETE FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1 RETURNING name`, [name]).then(r => r.length)
  await no(U.mei, `INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":2048,"mimetype":"image/webp"}')`, [spare], /row-level security/, 'a picture is sent by whoever may edit', VIEW)
  await no(U.mei, `INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":2048,"mimetype":"image/webp"}')`, [`elsewhere/${id(708)}/x.webp`], /row-level security/, 'nowhere else')
  for (const f of [model, spare]) await file(U.mei, f)
  const sees = (user, actions) => as(user, actions).then(() => one(`SELECT count(*)::int FROM public.file_objects WHERE name = $1`, [model]))
  check([await sees(U.ali, STAFF), await sees(U.josiah, MANAGER), await sees(U.mei, VIEW)], [0, 0, 1], 'what is under mine/ is one’s own to read — not a manager’s')
  await as(U.josiah, MANAGER)
  check(await take(model), 0, 'nor a manager’s to delete')
  await as(U.mei, STAFF)
  check([await take(model), await take(spare)], [1, 1], 'what nothing shows is its sender’s to take back')
}

// ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
const may = async (role, fn) => peek1(`SELECT has_function_privilege('${role}', 'public.${fn}', 'EXECUTE')`)
for (const fn of ['mkt_buddy_calls()', 'mkt_chat_send(text,text,uuid,jsonb)', 'mkt_chat_read(text,bigint)', 'mkt_talk_cut(uuid,boolean)', 'mkt_space()']) check([await may('anon', fn), await may('authenticated', fn)], [false, true], `${fn}: signed in only`)
for (const fn of ['mkt_chat_ping()', 'mkt_waits_for(uuid,text)', 'mkt_notify(uuid,uuid,text,text,text)', 'mkt_talk_tell(uuid,jsonb,boolean)', 'mkt_talk_whole(jsonb)', 'mkt_subtask_tell(uuid,text,text,text)']) check([await may('anon', fn), await may('authenticated', fn)], [false, false], `${fn}: the functions' own`)
check(await peek1(`SELECT count(*)::int FROM pg_proc WHERE proname IN ('mkt_buddy_calls', 'mkt_waits_for', 'mkt_chat_send', 'mkt_space') AND prosecdef AND proconfig @> ARRAY['search_path=public']`), 4, 'as their owner, on their own path')
await no(U.lee, 'SELECT public.mkt_buddy_calls()', [], /not open to your account/, 'the calls: Marketing · View', [])

// ── Named in a comment ──────────────────────────────────────────────────────────────────────────────────────────────
const calls = (user, actions = VIEW) => asked('mkt_buddy_calls', user, [], actions)
const brief = async user => (await calls(user)).map(c => [c.first, c.data.type, c.title, c.body])
const t = await create('CNY banner', [{ name: 'Design', who: S.siti, sla: 3, appr: [S.josiah], form: [{ label: 'Copy', type: 'Text' }] }, { name: 'Post', who: S.ali, sla: 1 }])
await asSystem()
await q('DELETE FROM public.app_notifications')
const c1 = randomUUID()
const { own: first } = await say(U.mei, t.track, c1, '@Ali 这张图的字太小，可以放大吗？', [S.ali], { part: 'f:0:0:Copy', name: 'Copy' })
const [called] = await calls(U.ali)
check([called.first, called.buddy, called.title, called.body, called.ref, called.refKind, called.read],
  ['Mei', { on: true, who: ['snake', 'dog'], names: { snake: 'Olive' } }, 'Mei commented on Copy', '@Ali 这张图的字太小，可以放大吗？', t.track, 'mkt_project', false], 'Mei’s own buddies, by the names she gave them, with her very words')
check([called.data.by, called.data.who, called.data.thread, called.data.say, called.ids], [S.mei, 'Mei', c1, first, [called.id]], 'whose it is, and the very place')
check([await calls(U.mei), (await calls(U.siti)).length], [[], 1], 'nothing comes to whoever wrote; whose stage it is hears too, as before')
const { own: answer } = await say(U.ali, null, c1, 'Yes, tonight.')
check(await brief(U.mei), [['Ali', 'comment', 'Ali replied on Copy', 'Yes, tonight.']], 'answered: Ali’s comes back to Mei')
check((await calls(U.mei))[0].buddy, { on: true, who: ['tiger'], names: {} }, 'never chosen: the tiger, as everywhere')
check(await calls(U.ali), [], 'whoever answers has read it')
// Read on one of his computers it is read on all of them.
await as(U.mei, VIEW)
await q('SELECT public.mkt_talk_read($1::uuid[])', [[answer]])
check(await calls(U.mei), [], 'read: nobody comes for it any more')
await say(U.mei, null, c1, 'Thank you')
const bell = (await asked('mkt_notices', U.ali, [30], VIEW)).filter(n => !n.read).map(n => n.id)
check((await calls(U.ali)).map(c => c.id), bell, 'they bring what stands unread in the bell')

// Closed, it is dealt with: the bell has it, nobody comes; open again, they do.
const done = on => as(U.siti, VIEW).then(() => one('SELECT public.mkt_talk_done($1, $2)', [c1, on]))
await done(true)
check([(await calls(U.ali)).length, (await asked('mkt_notices', U.ali, [30], VIEW)).filter(n => !n.read).length], [0, 1], 'resolved meanwhile: the bell alone')
await done(false)
check((await calls(U.ali)).length, 1, 'opened again: they come')

// The shared login has a name and no buddy; one who sent theirs home says so.
await asSystem()
await q('DELETE FROM public.app_notifications')
await say(U.boss, t.track, randomUUID(), '@Ali bigger', [S.ali], { part: 'top' }, MANAGER)
check((await calls(U.ali)).map(c => [c.first, c.buddy, c.data.by]), [['Principal', null, null]], 'the shared login: a name, no buddy')
await asked('mkt_buddy_save', U.siti, [{ set: { on: false, who: ['pig'], talk: 'all', care: 'off', skip: [], names: {}, lang: 'zh' } }])
await say(U.siti, t.track, randomUUID(), '@Ali and mine', [S.ali])
check((await calls(U.ali))[0].buddy, { on: false, who: ['pig'], names: {} }, 'sent home for good: it says so, and one’s own brings it')
// What is old stays in the bell alone; a crowd is cut at thirty.
await asSystem()
await q(`UPDATE public.app_notifications SET created_at = now() - interval '15 days' WHERE user_id = $1`, [U.ali])
check(await calls(U.ali), [], 'after two weeks it stays in the bell')
await asSystem()
await q('DELETE FROM public.app_notifications')
await q(`INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data, created_at)
         SELECT $1, 'marketing', 'Mei commented on ' || n, 'n' || n, 'mkt_project', $2, jsonb_build_object('type', 'comment', 'thread', $3::text, 'say', $4::text, 'by', $5::text, 'who', 'Mei'), now() - n * interval '1 minute'
           FROM generate_series(1, 40) n`, [U.ali, t.track, c1, first, S.mei])
const many = await calls(U.ali)
check([many.length, many[0].body, many[29].body], [30, 'n1', 'n30'], 'the newest thirty, the newest first')

// ── Work that waits for one ─────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q('DELETE FROM public.app_notifications')
const job = await create('CNY reels', [{ name: 'Script', who: S.mei, sla: 2, appr: [S.josiah], form: [{ label: 'Hook', type: 'Text' }] }, { name: 'Post', who: S.ali, sla: 1 }])
check(await brief(U.mei), [['SIA', 'open', 'You\'re on quick task "CNY reels"', 'Stage 1 · Script']], 'a new task: whoever begins it hears from whoever made it')
check([await calls(U.ali), (await peek(`SELECT data ->> 'type' AS type, data ->> 'who' AS who FROM public.app_notifications WHERE user_id = $1`, [U.ali]))[0]], [[], { type: 'task', who: null }], 'whose turn comes later: the bell alone')
// A recurring one: the run that opens today is her turn; one that begins later waits for nobody, whatever its series says.
{
  const now = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
  const repeats = async (title, start) => {
    await as(U.josiah, MANAGER)
    return one(`SELECT public.mkt_task_create($1, 'recurring', $2, 'social', 'A brief', $3::jsonb, $4::jsonb)`,
      [CAR, title, JSON.stringify([{ name: 'Story', who: S.siti, sla: 1 }, { name: 'Post', who: S.ali, sla: 1 }]), JSON.stringify({ freq: 'daily', start, endMode: 'count', count: 3 })])
  }
  const bellOf = async (user, id_) => (await peek(`SELECT data ->> 'type' AS type, ref_id AS ref FROM public.app_notifications WHERE user_id = $1 AND title LIKE '%recurring%' ORDER BY created_at DESC, id LIMIT 1`, [user])).map(x => [x.type, x.ref === id_])[0]
  const daily = await repeats('Daily story', now)
  check([daily.open !== daily.id, await brief(U.siti)], [true, [['SIA', 'open', 'You\'re on recurring task "Daily story"', 'Stage 1 · Story']]], 'a recurring task that begins today: whoever begins it hears from whoever made it')
  check([await bellOf(U.siti, daily.open), await bellOf(U.ali, daily.id)], [['open', true], ['task', true]], 'on the run that is open; the others of its series')
  await asSystem()
  await q(`DELETE FROM public.app_notifications WHERE title LIKE '%recurring%'`)
  const later = await repeats('Story next week', await peek1('SELECT ($1::date + 7)::text', [now]))
  check([await calls(U.siti), await bellOf(U.siti, later.id)], [[], ['task', true]], 'one that begins next week: the bell alone')
  await asSystem()
  await q(`DELETE FROM public.app_notifications WHERE title LIKE '%recurring%'`)
}
const step = (user, text, params, actions = STAFF) => as(user, actions).then(() => one(text, params))
await step(U.mei, 'SELECT public.mkt_stage_accept($1)', [job.id])
check([await calls(U.mei), (await peek('SELECT read_at IS NULL AS unread FROM public.app_notifications WHERE user_id = $1', [U.mei]))[0].unread], [[], true], 'accepted: nobody comes for it, though its line was never opened')
await step(U.mei, `SELECT public.mkt_stage_save($1, '{"vals":{"Hook":"Old sofa out"}}')`, [job.id])
await step(U.mei, 'SELECT public.mkt_stage_submit($1)', [job.id])
check(await brief(U.josiah), [['Mei', 'review', 'Mei submitted Script v1 for your approval', `${job.track} · CNY reels`]], 'sent for a yes: Mei’s comes to Josiah')
await step(U.josiah, 'SELECT public.mkt_stage_decide($1, $2, $3)', [job.id, false, 'Shorter hook'], MANAGER)
check([await calls(U.josiah), await brief(U.mei)], [[], [['SIA', 'changes', 'Changes requested on Script', '"Shorter hook"']]], 'sent back: his comes to Mei, and hers no longer to him')
await step(U.mei, `SELECT public.mkt_stage_save($1, '{"vals":{"Hook":"Old out, new in"}}')`, [job.id])
await step(U.mei, 'SELECT public.mkt_stage_submit($1)', [job.id])
check(await calls(U.mei), [], 'handed in again: it waits for her no more')
await step(U.josiah, 'SELECT public.mkt_stage_decide($1, $2, $3)', [job.id, true, null], MANAGER)
check((await brief(U.ali)).map(x => x.slice(0, 2)), [['SIA', 'open']], 'approved: the next one’s turn, from whoever said yes')
await step(U.josiah, 'SELECT public.mkt_nudge($1)', [job.id], MANAGER)
const nudged = await calls(U.ali)
check(nudged.map(c => [c.data.type, c.title, c.ids.length, c.ids[0] === c.id]), [['nudge', 'SIA nudged you: Post', 2, true]], 'a nudge, while it waits: of one piece of work the newest, standing for both')

// A sub-task given, sent, sent back; a task whose day has not come; what the clock says.
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
await step(U.ali, 'SELECT public.mkt_stage_accept($1)', [job.id])
check((await calls(U.ali)).map(c => c.data.type), ['nudge'], 'accepted: his turn calls no more; the nudge does, while it is with him')
const sub = await step(U.ali, `SELECT public.mkt_subtask_add($1, 'Caption', $2, $3::date)`, [job.id, S.siti, today])
check((await calls(U.siti)).map(c => [c.first, c.data.type, c.ref]), [['Ali', 'subtask', `${job.track}-S1`]], 'a sub-task given: Ali’s comes to Siti')
await step(U.siti, 'SELECT public.mkt_subtask_take($1, true)', [sub.subtask])
check(await calls(U.siti), [], 'taken')
await step(U.siti, `SELECT public.mkt_subtask_save($1, '{"notes":"Done"}')`, [sub.subtask])
await step(U.siti, 'SELECT public.mkt_subtask_deliver($1)', [sub.subtask])
check((await calls(U.ali)).filter(c => c.data.type === 'subtask').map(c => c.first), ['Siti'], 'sent: hers comes to him')
await step(U.ali, 'SELECT public.mkt_subtask_review($1, false, $2)', [sub.subtask, 'Shorter'])
check([(await calls(U.siti)).map(c => c.first), (await calls(U.ali)).filter(c => c.data.type === 'subtask')], [['Ali'], []], 'sent back: his to her')
await step(U.josiah, 'SELECT public.mkt_subtask_nudge($1)', [sub.subtask], MANAGER)
check((await calls(U.siti)).map(c => [c.first, c.data.type, c.ids.length]), [['SIA', 'nudge', 3]], 'nudged: given, sent back and nudged is one thing that waits')
await asSystem()
await q(`UPDATE public.mkt_projects SET starts_on = $2::date + 3 WHERE id = $1`, [job.id, today])
check(await calls(U.siti), [], 'a task whose day has not come waits for nobody yet')
await asSystem()
await q(`UPDATE public.mkt_projects SET starts_on = $2::date WHERE id = $1`, [job.id, today])
await q(`SELECT public.mkt_notify($1, $2, 'Post is 2d overdue', '', 'overdue')`, [S.siti, job.id])
check((await calls(U.siti)).map(c => c.data.type), ['nudge'], 'what the clock says nobody brings')
// Deleted, or closed: nothing of it waits.
await asSystem()
await q('UPDATE public.mkt_projects SET deleted_at = now() WHERE id = $1', [job.id])
check([await calls(U.siti), await calls(U.ali)], [[], []], 'a task that was deleted calls nobody')

// ── A name in the team's chat ───────────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q('DELETE FROM public.app_notifications')
const chat = (user, body, more = null, to = 'lobby', actions = STAFF) => as(user, actions).then(() => one('SELECT public.mkt_chat_send($1, $2, NULL, $3::jsonb)', [to, body, more && JSON.stringify(more)]))
const said = await chat(U.mei, '@Ali @Siti  看一下 the mood board', { names: [S.ali, S.siti, S.kai, S.mei, S.lee, 'nobody'] })
check([said.body, said.data, said.from, said.first], ['@Ali @Siti 看一下 the mood board', { names: [S.ali, S.kai, S.siti] }, S.mei, 'Mei'], 'kept with the message: Marketing’s people, never oneself')
const lines = user => peek(`SELECT title, body, ref_kind AS kind, ref_id AS ref, data, read_at IS NOT NULL AS read FROM public.app_notifications WHERE user_id = $1 ORDER BY created_at, id`, [user])
check(await lines(U.ali), [{ title: 'Mei named you in the team chat', body: '@Ali @Siti 看一下 the mood board', kind: 'mkt_project', ref: 'chat', data: { type: 'chat', say: said.id, by: S.mei, who: 'Mei' }, read: false }], 'one line in the bell of each')
check([(await lines(U.siti)).length, (await lines(U.mei)).length, (await lines(U.josiah)).length, (await lines(U.lee)).length], [1, 0, 0, 0], 'nobody else’s')
check((await calls(U.ali)).map(c => [c.first, c.data.type, c.buddy.who]), [['Mei', 'chat', ['snake', 'dog']]], 'and her buddies come with it')
check((await asked('mkt_chat_thread', U.ali, ['lobby', null], VIEW)).messages.at(-1).data, { names: [S.ali, S.kai, S.siti] }, 'everybody who reads it sees who was meant')
const next = await chat(U.mei, '@Ali and the colours', { names: [S.ali] })
await as(U.ali, STAFF)
await q('SELECT public.mkt_chat_read($1, $2)', ['lobby', said.id])
check((await lines(U.ali)).map(x => x.read), [true, false], 'read as far as he saw')
await as(U.ali, STAFF)
await q('SELECT public.mkt_chat_read($1, $2)', ['lobby', next.id])
check([(await lines(U.ali)).map(x => x.read), (await lines(U.siti)).map(x => x.read)], [[true, true], [false]], 'then all of it; hers stays')
await chat(U.siti, 'Looking')
check((await lines(U.siti)).map(x => x.read), [true], 'whoever writes there has read it')
await chat(U.mei, '@Ali just us', { names: [S.ali] }, S.ali)
check([(await lines(U.ali)).length, (await asked('mkt_chat_thread', U.ali, [S.mei, null], VIEW)).messages.at(-1).data], [2, null], 'in a chat of two a name tells nobody')
await chat(U.mei, 'plain')
await as(U.mei, STAFF)
check((await one(`SELECT public.mkt_chat_send(p_with => 'lobby', p_body => 'As the page of a minute ago asks', p_project => NULL)`)).data, null, 'a page from before it still sends')
for (const bad of ['x', { names: 'x' }, { names: [1, null] }, { names: {} }, []]) check((await chat(U.mei, 'rubbish', bad)).data, null, `what is no list of people names nobody: ${JSON.stringify(bad)}`)
check((await lines(U.ali)).length, 2, 'and tells nobody')
await no(U.mei, `SELECT public.mkt_chat_send('lobby', 'x', NULL, NULL)`, [], /not open to your account/, 'chatting: Marketing · Edit', VIEW)
// Its answer lost on the way, it is sent again: the one that is there comes back, and nobody hears of it twice.
{
  const many = () => peek1('SELECT count(*)::int FROM public.mkt_chat')
  const [was, told0] = [await many(), (await lines(U.ali)).length]
  const once = randomUUID()
  const sent = await chat(U.mei, '@Ali the poster', { names: [S.ali], once })
  const again = await chat(U.mei, '@Ali the poster', { names: [S.ali], once })
  check([again, await many() - was, (await lines(U.ali)).length - told0], [sent, 1, 1], 'sent twice under one id: one message, one line in the bell')
  check([sent.data, (await asked('mkt_chat_thread', U.mei, ['lobby', null], VIEW)).messages.at(-1).data], [{ names: [S.ali], once }, { names: [S.ali], once }], 'its page knows it by that id')
  check((await chat(U.mei, 'and other words by now', { once })).id, sent.id, 'whatever it says by now')
  const his = await chat(U.siti, 'Mine', { once })
  check([his.id !== sent.id, his.body, await many() - was], [true, 'Mine', 2], 'somebody else’s id is no concern of it')
  check([(await chat(U.mei, 'plain again')).data, (await chat(U.mei, 'plain again', { once: 'x' })).data, await many() - was], [null, null, 4], 'without one, each is its own')
  await asSystem()
  await refuses(`INSERT INTO public.mkt_chat (thread, sender, body, data) VALUES ('lobby', $1, 'x', jsonb_build_object('once', $2::text))`, [S.mei, once], /mkt_chat_once/, 'the table itself holds it to one')
}

// ── Whoever has the chat open is told that somebody wrote ───────────────────────────────────────────────────────────
// Realtime is a stand-in: what production's realtime.send() was asked, kept.
await asSystem()
await m.db.exec(`CREATE SCHEMA IF NOT EXISTS realtime; CREATE TABLE realtime.told (id serial, topic text, event text, payload jsonb, private boolean);
  CREATE OR REPLACE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true) RETURNS void LANGUAGE sql AS $$ INSERT INTO realtime.told (topic, event, payload, private) VALUES (topic, event, payload, private) $$;`)
const told = async () => {
  const rows = await peek(`SELECT topic, event, payload ->> 'with' AS whose, private, payload - 'at' - 'with' AS more FROM realtime.told ORDER BY topic`)
  await asSystem()
  await q('DELETE FROM realtime.told')
  return rows
}
{
  await chat(U.mei, 'Lunch at one?')
  const rows = await told()
  const logins = (await peek('SELECT user_id FROM public.mkt_roster() WHERE user_id IS NOT NULL')).map(r => `bell:${r.user_id}`).sort()
  check([rows.map(r => r.topic).sort(), logins.includes(`bell:${U.mei}`)], [logins, true], 'everybody of the team who has a login, on their own channel — whoever wrote too: they may have it open in another window')
  check([...new Set(rows.map(r => [r.event, r.whose, r.private, JSON.stringify(r.more)].join('|')))], ['chat|lobby|true|{}'], 'that somebody wrote in the team’s chat, and not a word of it')
  await chat(U.mei, 'Between us', null, S.ali)
  check((await told()).map(r => [r.topic, r.event, r.whose]).sort(), [[`bell:${U.ali}`, 'chat', S.mei], [`bell:${U.mei}`, 'chat', S.ali]].sort(), 'a direct message: its two alone, each by the other one’s name')
  await chat(U.ali, 'And back', null, S.mei)
  check((await told()).map(r => [r.topic, r.event, r.whose]).sort(), [[`bell:${U.ali}`, 'chat', S.mei], [`bell:${U.mei}`, 'chat', S.ali]].sort(), 'whichever of them wrote')
  await chat(U.mei, 'Sent once more', { once: id(77) })
  await told()
  await chat(U.mei, 'Sent once more', { once: id(77) })
  check(await told(), [], 'one that was there already: nobody is told again')
  await as(U.ali, STAFF)
  await one('SELECT public.mkt_home_say($1::jsonb)', [JSON.stringify({ stick: 'wave', pet: 'dog' })])
  check((await told()).length, logins.length, 'a sticker is a message too')
  await asSystem()
  await m.db.exec(`CREATE OR REPLACE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true) RETURNS void LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'down'; END $$;`)
  check((await chat(U.mei, 'Still there?')).body, 'Still there?', 'Realtime out of order: the message is sent all the same')
  await asSystem()
  await m.db.exec('DROP SCHEMA realtime CASCADE')
}
await no(U.lee, `SELECT public.mkt_chat_send('lobby', 'x', NULL, NULL)`, [], /team chats here/, 'and Marketing’s team’s')

// ── A comment deleted by a manager ──────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q('DELETE FROM public.app_notifications')
const talk = (user, actions = VIEW) => as(user, actions).then(() => one('SELECT public.mkt_talk($1)', [t.track]))
check([(await talk(U.josiah, MANAGER)).manage, (await talk(U.mei, STAFF)).manage], [true, false], 'who may is said with the page')
const c2 = randomUUID()
const { own: one1 } = await say(U.mei, t.track, c2, '@Ali wrong company', [S.ali], { part: 'f:0:0:Copy', name: 'Copy' })
const { own: two2 } = await say(U.ali, null, c2, 'Is it?')
await no(U.siti, 'SELECT public.mkt_talk_cut($1, true)', [one1], /or a manager/, 'a colleague deletes nobody else’s')
await as(U.mei, VIEW)
await q('SELECT public.mkt_talk_read($1::uuid[])', [[two2]])
let p = await cut(U.josiah, two2, true, MANAGER)
check([p.threads.find(x => x.id === c2).says.map(x => x.id), p.cut[c2]], [[one1], undefined], 'Josiah deletes Ali’s: the rest stands, and nothing says that something was there')
check((await lines(U.mei)).filter(x => x.data.say === two2), [], 'its line leaves everybody’s bell')
await no(U.ali, 'SELECT public.mkt_talk_cut($1, false)', [two2], /whoever deleted it may put it back/, 'its writer does not put back what a manager took')
p = await cut(U.josiah, two2, false, MANAGER)
check([p.threads.find(x => x.id === c2).says.length, (await lines(U.mei)).filter(x => x.data.say === two2).map(x => x.read)], [2, [true]], 'he does; to whoever had read it, it is not new again')
await cut(U.josiah, two2, true, MANAGER)
p = await cut(U.josiah, one1, true, MANAGER)
check([p.threads.some(x => x.id === c2), p.cut], [false, { [c2]: 'SIA' }], 'all of it deleted: it says by whom')
check((await talk(U.mei)).cut, { [c2]: 'SIA' }, 'to whoever comes for it')
check(await calls(U.ali), [], 'and nobody comes with it')
await cut(U.josiah, one1, true, MANAGER)
check((await talk(U.mei)).cut, { [c2]: 'SIA' }, 'deleted twice is deleted once')
// One's own, as before; and what was taken back before anybody wrote down who.
const c3 = randomUUID()
const { own: mine } = await say(U.mei, t.track, c3, 'Never mind')
check((await cut(U.mei, mine, true)).cut[c3], 'Mei', 'one’s own: by oneself')
check((await cut(U.mei, mine, false)).threads.some(x => x.id === c3), true, 'and put back')
await as(U.ali, VIEW)
check((await one('SELECT public.mkt_talk($1)', [early.track])).cut, {}, 'from before it: nothing to say')
await no(U.josiah, 'SELECT public.mkt_talk_cut($1, false)', [oldSay], /whoever deleted it may put it back/, 'not a manager’s to put back', MANAGER)
check((await cut(U.ali, oldSay, false)).threads.map(x => x.id), [old], 'its writer’s, as it was')
await asSystem()
await q(`UPDATE public.mkt_thread_says SET deleted_at = now() - interval '2 hours', deleted_by = $2 WHERE id = $1`, [mine, U.mei])
await no(U.mei, 'SELECT public.mkt_talk_cut($1, false)', [mine], /no longer be put back/, 'within the hour', VIEW)
// The lists count as before; the unread ones were the buddies'.
check(Object.keys(await asked('mkt_talk_counts', U.ali, [], VIEW)), ['rows'], 'how many are open on each page, and which has one unread')

// ── Pressed for a colleague (mig 20261228001000): what comes to that very colleague came from the hands that pressed ─────
const seen = async p => { await asSystem(); return (await peek(`SELECT s.idx AS stage, s.ver, s.appr_idx AS level FROM public.mkt_projects p JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur WHERE p.id = $1`, [p]))[0] }
const press = (whom, step, args) => as(U.josiah, MANAGER).then(() => one('SELECT public.mkt_press_for($1::uuid, $2, $3::jsonb)', [whom, step, JSON.stringify(args)]))
const form = [{ label: 'Copy', type: 'Text' }]
const own = await create('Hers twice', [{ name: 'Design', who: S.mei, sla: 2, appr: [S.siti], form }, { name: 'Print', who: S.siti, sla: 1, form }])
await press(S.mei, 'start', { project: own.id, ...await seen(own.id) })
await press(S.mei, 'save', { project: own.id, stage: 0, work: { vals: { Copy: 'x' } } })
await press(S.mei, 'submit', { project: own.id, ...await seen(own.id) })
const from = async type => (await calls(U.siti)).filter(c => c.ref === own.id && c.data.type === type).map(c => [c.data.by, c.first])
check(await from('review'), [[S.mei, 'Mei']], 'handed in for Mei: Mei’s work, and her buddy brings it')
await press(S.siti, 'approve', { project: own.id, ...await seen(own.id) })
check(await from('open'), [[S.josiah, 'SIA']], 'approved for Siti, and the next is hers: not her own buddy tells her, his does')
// A sub-task of hers on a stage that became hers.
const both = await create('Both ways', [{ name: 'Design', who: S.ali, sla: 1, form }])
await press(S.ali, 'start', { project: both.id, ...await seen(both.id) })
const bit = (await press(S.ali, 'sub_add', { project: both.id, stage: 0, title: 'Crop', staff: S.siti, due: await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`) })).gave.subtask
await as(U.josiah, MANAGER)
await one('SELECT public.mkt_stage_reassign($1, 0, $2)', [both.id, S.siti])
await press(S.siti, 'sub_start', { subtask: bit })
await press(S.siti, 'sub_save', { subtask: bit, work: { notes: 'v1' } })
await asSystem()
await q('DELETE FROM public.app_notifications')
await press(S.siti, 'sub_send', { subtask: bit })
check((await calls(U.siti)).map(c => [c.data.type, c.data.by]), [['subtask', S.josiah]], 'a sub-task sent for her, hers to look at: his too')

m.done('Marketing: tags')
