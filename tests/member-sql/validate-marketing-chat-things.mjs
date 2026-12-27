// Local PostgreSQL regression for 20261228014500 (2026-12-28 — Marketing View v2, round 2): what is attached to a word of the chat or of a
// comment. The words hold which one is meant and nothing else of it; its name is read as it is shown, and the bell says it. What may be
// attached is found as one types. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { randomUUID } from 'node:crypto'
import { id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261228014500_marketing_chat_things.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
await asSystem()
await q('ALTER TABLE public.app_notifications ADD COLUMN IF NOT EXISTS push_taken_at timestamptz, ADD COLUMN IF NOT EXISTS pushed_at timestamptz')
await q('CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text)')
await q(`INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990''s', 20) ON CONFLICT DO NOTHING`)
await q(`CREATE TABLE IF NOT EXISTS public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text, branding text,
  active boolean NOT NULL DEFAULT true, removed_at timestamptz)`)
await m.run(MIG)
const bodies = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(p.prosrc) AS md5 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'mkt%' ORDER BY 1`)
const once = await bodies()
await m.run(MIG)
check(await bodies(), once, 'run again: nothing')

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const B29 = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = '2990'`)
const [car, b29] = [await peek1(`SELECT name FROM public.mkt_subsidiaries WHERE code = 'CAR'`), await peek1(`SELECT name FROM public.mkt_subsidiaries WHERE code = '2990'`)]
const task = async title => { await as(U.josiah, MANAGER); return one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [CAR, title, JSON.stringify([{ name: 'Design', who: S.mei, sla: 2 }])]) }
const t1 = await task('CNY banner')
const t2 = await task('新年海报')
const t3 = await task('Old CNY banner')
await asSystem()
await q(`UPDATE public.mkt_projects SET status = 'done', done_at = now() WHERE id = $1`, [t3.id])
const [camp, mins, folder, inner, photo, film, sofa] = [101, 102, 103, 104, 105, 106, 107].map(id)
await q(`INSERT INTO public.mkt_campaigns (id, code, subsidiary_id, kind, name, theme, products, offers, starts_on, ends_on, by_name) VALUES ($1, 'CMP-CAR-2701-001', $2, 'promotion', 'CNY Fair', '', '[]', '[]', '2027-01-10', '2027-01-20', 'Josiah')`, [camp, CAR])
const tpl = await peek1('SELECT id FROM public.mkt_minutes_templates LIMIT 1')
await q(`INSERT INTO public.mkt_minutes_versions (template_id, version, name, icon, fields, rules) SELECT id, 1, name, icon, '[]', '{}' FROM public.mkt_minutes_templates WHERE id = $1 ON CONFLICT DO NOTHING`, [tpl])
await q(`INSERT INTO public.mkt_minutes (id, code, template_id, template_version, title, status, intake, held_on) VALUES ($1, 'MIN-2701-001', $2, 1, 'CNY kickoff', 'draft', false, '2026-12-28')`, [mins, tpl])
await q(`INSERT INTO public.mkt_lib_folders (id, subsidiary_id, name, color) VALUES ($1, $2, 'CNY 2027', 'oklch(0.6 0.1 40)')`, [folder, CAR])
await q(`INSERT INTO public.mkt_lib_folders (id, subsidiary_id, name, parent_id, color) VALUES ($1, $2, 'Photos', $3, 'oklch(0.6 0.1 40)')`, [inner, CAR, folder])
await q(`INSERT INTO public.mkt_lib_files (id, folder_id, name, path, size, mime, preview) VALUES ($1, $3, 'cny-hero.jpg', $4 || 'cny-hero.jpg', 10, 'image/jpeg', $4 || 'small.webp'), ($2, $3, 'cny-film.mp4', $5 || 'cny-film.mp4', 10, 'video/mp4', NULL)`, [photo, film, inner, `library/${id(201)}/`, `library/${id(202)}/`])
await q(`INSERT INTO public.erp_product_models (erp_id, erp_company_id, model_code, name, category, branding, active) VALUES ($1, 2, '9001', 'CNY Sofa', 'SOFA', '2990', true)`, [sofa])
const tok = (k, x) => `#[${k}:${x}]`
const ALL = [tok('task', t1.id), tok('campaign', camp), tok('minutes', mins), tok('product', `${B29}/${sofa}`), tok('file', photo), tok('folder', inner), tok('company', CAR)]

// ── Said in the team's chat ─────────────────────────────────────────────────────────────────────────────────────────
const send = async (user, to, body, more = null) => { await as(user, STAFF); return one('SELECT public.mkt_chat_send($1, $2, NULL, $3::jsonb)', [to, body, more && JSON.stringify(more)]) }
const thread = async (user, to = 'lobby', actions = VIEW) => { await as(user, actions); return one('SELECT public.mkt_chat_thread($1)', [to]) }
const by = l => Object.fromEntries(l.map(x => [x.k, x]))
const said = await send(U.mei, 'lobby', `Look at ${ALL.join(' ')} please`, { names: [S.ali] })
check(said.things.length, 7, 'what was sent answers with what it names')
let seen = by((await thread(U.ali)).things)
check(seen.task, { k: 'task', id: t1.id, name: 'CNY banner', code: t1.track, co: car, is: 'active' }, 'a task: its name, its ID, whose, how it stands')
check(seen.campaign, { k: 'campaign', id: camp, name: 'CNY Fair', code: 'CMP-CAR-2701-001', co: car, from: '2027-01-10', until: '2027-01-20' }, 'a campaign, with its days')
check(seen.minutes, { k: 'minutes', id: mins, name: 'CNY kickoff', code: 'MIN-2701-001', from: '2026-12-28' }, 'minutes, with their day')
check(seen.product, { k: 'product', id: `${B29}/${sofa}`, name: 'CNY Sofa', co: b29, code: '2990' }, 'a product of the ERP’s')
check(seen.file, { k: 'file', id: photo, name: 'cny-hero.jpg', co: car, mime: 'image/jpeg', pic: `library/${id(201)}/small.webp` }, 'a file, with its small picture')
check([seen.folder, seen.company], [{ k: 'folder', id: inner, name: 'Photos', co: car }, { k: 'company', id: CAR, name: car, code: 'CAR' }], 'a folder in a folder; a company')
check((await thread(U.ali)).messages.at(-1).body.includes('CNY'), false, 'and none of their names is kept in the message')
const bell = user => peek(`SELECT title, body FROM public.app_notifications WHERE user_id = $1 ORDER BY created_at, id`, [user])
check((await bell(U.ali)).at(-1).body.startsWith('Look at #') && !(await bell(U.ali)).at(-1).body.includes('#['), true, 'the bell of whom it names says their names')

// Renamed, it goes by its new name; deleted, it says so — in what was said long before.
await asSystem()
await q(`UPDATE public.mkt_projects SET title = 'CNY banner, large' WHERE id = $1`, [t1.id])
await q(`UPDATE public.mkt_campaigns SET deleted_at = now() WHERE id = $1`, [camp])
await q(`UPDATE public.mkt_lib_folders SET trashed_at = now() WHERE id = $1`, [folder])
await q(`UPDATE public.erp_product_models SET name = NULL WHERE erp_id = $1`, [sofa])
seen = by((await thread(U.ali)).things)
check([seen.task.name, seen.product.name, seen.campaign, seen.file, seen.folder], ['CNY banner, large', '9001', ...['campaign', 'file', 'folder'].map((k, i) => ({ k, id: [camp, photo, inner][i], gone: true }))], 'a new name; deleted, or in a folder that was: gone, without its name')
await asSystem()
await q(`UPDATE public.mkt_lib_folders SET trashed_at = NULL WHERE id = $1`, [folder])
await q(`UPDATE public.mkt_campaigns SET deleted_at = NULL WHERE id = $1`, [camp])

// Between two people, and to whoever opens it on a complaint: theirs alone, the same way.
await send(U.mei, S.ali, tok('task', t2.id))
check((await thread(U.ali, S.mei)).things.map(x => x.name), ['新年海报'], 'attached alone, without a word, between two')
await asSystem()
check((await peek1(`SELECT public.mkt_chat_review_page('dm:' || least($1::text, $2::text) || ':' || greatest($1::text, $2::text), NULL)`, [S.mei, S.ali])).things.map(x => x.name), ['新年海报'], '…as whoever reviews it reads it')
// What only looks like one is a word.
await send(U.mei, 'lobby', `#1 #[task:nothing] #[task:${id(9999)}] #[order:${t1.id}] #[product:${B29}] 'quoted'; --`)
const odd = await thread(U.ali)
check([odd.messages.at(-1).body.startsWith('#1 #[task:nothing]'), odd.things.filter(x => x.gone).map(x => x.k).sort()], [true, ['product', 'task']], 'nothing that is no thing is one; one that never was is gone')

// ── In a comment ────────────────────────────────────────────────────────────────────────────────────────────────────
const say = (user, body, names = []) => as(user, VIEW).then(() => one('SELECT public.mkt_talk_say($1, $2, $3, $4, $5::uuid[], $6::jsonb)', [t2.track, randomUUID(), randomUUID(), body, names, JSON.stringify({ part: 'top' })]))
const talk = await say(U.ali, `As in ${tok('task', t1.id)}, with ${tok('file', photo)}`, [S.mei])
check(by(talk.things).task.name + ' · ' + by(talk.things).file.name, 'CNY banner, large · cny-hero.jpg', 'a comment’s come along with the page’s conversations')
check((await bell(U.mei)).at(-1).body, 'As in #CNY banner, large, with #cny-hero.jpg', 'and the bell says them')
await say(U.ali, 'Nothing here')
await as(U.mei, VIEW)
check((await one('SELECT public.mkt_talk($1)', [t2.track])).things.length, 2, 'each once')

// ── Found as one types ──────────────────────────────────────────────────────────────────────────────────────────────
const find = async (text, kind = null, user = U.mei, actions = VIEW) => { await as(user, actions); return (await one('SELECT public.mkt_find($1, $2)', [text, kind])).map(x => `${x.k} ${x.name}`) }
await asSystem()
await q(`UPDATE public.erp_product_models SET name = 'CNY Sofa' WHERE erp_id = $1`, [sofa])
const all = await find('cny')
check([all[0], all.at(-1), all.length], ['task CNY banner, large', 'task Old CNY banner', 8], 'what begins with it first, of each kind; what only holds it, and is over, last')
check(await find('海报'), ['task 新年海报'], 'in Chinese')
check(await find(`banner ${car.toLowerCase().split(' ')[0]}`, 'task'), ['task CNY banner, large', 'task Old CNY banner'], 'every word of it: by its company too; what is under way before what is over')
check([await find(t2.track), await find('CMP-CAR-2701')], [['task 新年海报'], ['campaign CNY Fair']], 'by its ID')
check([await find('9001'), await find('nothing like it'), await find('%'), await find("'; DROP")], [['product CNY Sofa'], [], [], []], 'by a product’s code; nothing, a sign and a quote find nothing')
const few = await find('')
check([few.filter(x => x.startsWith('task')), few.filter(x => x.startsWith('file')).length, few[0]], [['task 新年海报', 'task CNY banner, large'], 2, 'task 新年海报'], 'nothing typed: a few of each kind, the newest under way first')
await asSystem()
await q(`INSERT INTO public.mkt_projects (track_id, kind, subsidiary_id, title, status, created_at) SELECT 'TSK-CAR-26' || lpad((i / 999 + 1)::text, 2, '0') || '-' || lpad((i % 999 + 1)::text, 3, '0'), 'quick', $1, 'Reels video ' || i, CASE WHEN i % 5 = 0 THEN 'active' ELSE 'done' END, now() - i * interval '1 hour' FROM generate_series(1, 5000) i`, [CAR])
const began = performance.now()
const many = await find('reels video')
const took = performance.now() - began
check([many.length, many[0]], [4, 'task Reels video 5'], 'of five thousand the newest under way')
check((await find('reels', 'task')).length, 30, 'one kind asked for: thirty')
check(took < 1500, true, `five thousand tasks are looked through in ${Math.round(took)} ms here`)

// ── Whose it is to ask ──────────────────────────────────────────────────────────────────────────────────────────────
await as(U.lee, [])
await refuses(`SELECT public.mkt_find('cny', NULL)`, [], /Marketing is not open/, 'nobody without Marketing')
for (const fn of [`mkt_thing('task', '${t1.id}')`, `mkt_things_in('x')`, `mkt_said('x')`]) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT public.${fn}`, [], /permission denied/, `${fn.split('(')[0]}: nobody's to call`)
}
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_find('cny', NULL)`, [], /permission denied/, 'nor a stranger')

m.done('Marketing: what is attached to a word')
