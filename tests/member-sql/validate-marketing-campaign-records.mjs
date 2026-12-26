// Local PostgreSQL regression for 20261227050000 (2026-12-27 — Marketing View v2, Campaign): a promotion, a launch or a fair
// is a record with an ID of its own — who may make, change, link and delete one; what it holds; two people at once; its
// photos; the tasks and minutes it is linked to. Marketing's migrations run in production's order (marketing-db.mjs), then
// this one, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb({ until: '20261227010000' })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// It starts from production's body (md5(prosrc) without \r, read 2026-12-27).
check(await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.mkt_lib_unfiled(text)'::regprocedure`), '3b6d3f9a7d70a357cfc380109f16f8c0', 'mkt_lib_unfiled: production’s own')

// What the products are picked from stands in: the ERP's models and the POS's stories.
await q(`CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 1, model_code text NOT NULL, name text, category text,
           branding text, active boolean NOT NULL DEFAULT true, removed_at timestamptz)`)
await q(`CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_erp_id text NOT NULL, content jsonb NOT NULL DEFAULT '{}', media_base text)`)

const MIG = '20261227050000_marketing_campaign_records.sql'
await asSystem()
await m.run(MIG)
await m.run(MIG)
check((await peek(`SELECT prosrc FROM pg_proc WHERE oid = 'public.mkt_lib_unfiled(text)'::regprocedure`))[0].prosrc.split('mkt_campaign_files').length, 2, 'swapped once, however often it runs')
check((await q(`SELECT page FROM public.permission_page_tabs WHERE page LIKE '/marketing/campaigns/%' ORDER BY page`)).map(x => x.page), ['/marketing/campaigns/[id]', '/marketing/campaigns/new'], 'its pages stand on the Projects tab')

const co = async code => peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = $1`, [code])
await q(`INSERT INTO public.mkt_subsidiaries (code, name, sort_order) SELECT x.code, x.name, 90 FROM (VALUES ('2990', '2990'), ('HC', 'HOUZS Century')) x(code, name)
          WHERE NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.code = x.code)`)
const [CAR, POS] = [await co('CAR'), await co('2990')]
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const ym = await peek1(`SELECT to_char((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYMM')`)
const day = n => peek1(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + $1::integer)::text`, [n])
const [D2, D9, D20, D30, Y1, Y9] = [await day(2), await day(9), await day(20), await day(30), await day(-1), await day(-9)]

const save = (c, rev, patch, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_campaign_save($1, $2, $3::jsonb)`, [c, rev, JSON.stringify(patch)]))
const make = (patch, user, actions) => save(null, null, { sub: CAR, name: 'New arrivals', from: D2, until: D9, ...patch }, user, actions)
const no = async (user, actions, text, params, pattern, what) => { await as(user, actions); await refuses(text, params, pattern, what) }
const saveNo = (c, rev, patch, pattern, what, user = U.mei, actions = MAKER) => no(user, actions, `SELECT public.mkt_campaign_save($1, $2, $3::jsonb)`, [c, rev, JSON.stringify(patch)], pattern, what)
const makeNo = (patch, pattern, what, user, actions) => saveNo(null, null, { sub: CAR, name: 'New arrivals', from: D2, until: D9, ...patch }, pattern, what, user, actions)
const read = (key, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_campaign($1)`, [key]))
const list = (from = null, to = null, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_campaign_list($1::date, $2::date)`, [from, to]))

// ── A new one ───────────────────────────────────────────────────────────────────────────────────────────────────────
const cny = await make({ name: '  CNY   Warm Home ', theme: 'New sofa before\tthe reunion', kind: 'festive', products: [{ id: 'all:SOFA', name: 'All sofas' }, { id: 'all:SOFA', name: 'All sofas' }, { name: 'Corner  shelf' }, { name: 'corner shelf' }],
  offers: [{ id: 'o1', kind: 'discount', text: 'RM 500 off' }, { id: 'o2', kind: 'voucher', text: 'CNY voucher', value: '300', stock: '50', min: '2' }] })
check([cny.code, cny.name, cny.theme, cny.kind, cny.co, cny.from, cny.until, cny.rev, cny.by, cny.mine, cny.today],
  [`CMP-CAR-${ym}-001`, 'CNY Warm Home', 'New sofa before the reunion', 'festive', { code: 'CAR', name: 'Carres' }, D2, D9, 1, 'Mei', true, today], 'a new one: its ID, its words tidied, its days')
check(cny.products, [{ id: 'all:SOFA', name: 'All sofas' }, { name: 'Corner shelf' }], 'each product once')
check(cny.offers, [{ id: 'o1', kind: 'discount', text: 'RM 500 off' }, { id: 'o2', kind: 'voucher', text: 'CNY voucher', value: 300, stock: 50, min: 2 }], 'each offer with its own id, the voucher with its figures')
check([cny.files, cny.tasks, cny.minutes], [[], [], []], 'nothing on it yet')
const plain = await make({ name: 'Weekend', from: D20, until: D20 }, U.ali)
check([plain.code, plain.kind, plain.theme, plain.products, plain.offers, plain.by], [`CMP-CAR-${ym}-002`, 'promotion', '', [], [], 'Ali'], 'a name, whose it is and its days are enough; one day is a period')
const pos = await make({ sub: POS, name: '8th cycle', kind: 'launch' })
check([pos.code, pos.co.code], [`CMP-2990-${ym}-001`, '2990'], 'each company numbers its own')

await makeNo({}, /not open to your account/, 'making one asks Create', U.siti, STAFF)
await makeNo({ sub: null }, /Pick whose campaign/, 'whose it is')
await makeNo({ sub: id(999) }, /Pick whose campaign/, 'a company that is there')
await makeNo({ name: '   ' }, /name of at most 80/, 'a name')
await makeNo({ name: 'x'.repeat(81) }, /name of at most 80/, 'a name that fits')
await makeNo({ theme: 'x'.repeat(121) }, /at most 120/, 'a theme of one line')
await makeNo({ kind: 'sale' }, /a promotion, a launch/, 'one of the five kinds')
await makeNo({ from: null }, /first and its last day/, 'its days')
await makeNo({ from: D9, until: D2 }, /on or after its first/, 'in order')
await makeNo({ from: '2026-01-01', until: '2028-06-01' }, /within two years/, 'and no longer than two years')
await makeNo({ products: [{ id: 'SKU-1', name: 'x' }] }, /Pick the products/, 'a product of the list')
await makeNo({ products: [{ name: '' }] }, /1 to 120/, 'or one with a name')
await makeNo({ offers: [{ id: 'o1', kind: 'discount', text: 'a' }, { id: 'o1', kind: 'gift', text: 'b' }] }, /an id of its own/, 'no two offers with one id')
await makeNo({ offers: [{ kind: 'gift', text: 'b' }] }, /an id of its own/, 'nor one without')
await makeNo({ offers: [{ id: 'o1', kind: 'cashback', text: 'b' }] }, /a discount, a gift/, 'one of the four kinds')
await makeNo({ offers: [{ id: 'o1', kind: 'voucher', text: 'b', value: '-5' }] }, /its value in whole RM/, 'a value that is a figure')
await makeNo({ offers: [{ id: 'o1', kind: 'voucher', text: 'b', value: 250.5 }] }, /its value in whole RM/, 'in whole ringgit, as the page writes it')
await makeNo({ offers: [{ id: 'o1', kind: 'voucher', text: 'b', stock: '2.5' }] }, /its value in whole RM/, 'a whole number of them')
check(await peek1(`SELECT count(*)::int FROM public.mkt_campaigns`), 3, 'a refusal keeps nothing')

// ── Changed: only what is sent, on the version it was read ──────────────────────────────────────────────────────────
let c = await save(cny.id, 1, { theme: 'Warm home' }, U.siti, STAFF)
check([c.rev, c.theme, c.name, c.kind, c.offers.length, c.by, c.mine], [2, 'Warm home', 'CNY Warm Home', 'festive', 2, 'Mei', false], 'one thing changed by anybody who may edit; who made it stays')
await saveNo(cny.id, 1, { name: 'Too late' }, /changed this campaign meanwhile/, 'on a version somebody has moved on from: refused')
try {
  await one(`SELECT public.mkt_campaign_save($1, 1, '{"name":"Too late"}')`, [cny.id])
} catch (e) {
  check(e.code, 'PT409', 'said as HTTP 409 — never a code PostgREST runs again')
}
await saveNo(cny.id, 2, { name: 'x' }, /Changing a campaign is not open/, 'changing asks Edit', U.siti, VIEW)
c = await save(cny.id, 2, { offers: [{ id: 'o2', kind: 'voucher', text: 'CNY voucher', value: 250, stock: '', min: null }, { id: 'o3', kind: 'gift', text: '' }], from: D2, until: D20 })
check([c.rev, c.offers, c.until], [3, [{ id: 'o2', kind: 'voucher', text: 'CNY voucher', value: 250 }, { id: 'o3', kind: 'gift', text: '' }], D20], 'an offer keeps its id whatever is changed on it; a line begun may wait for its words')
await saveNo(cny.id, 3, { from: D2 }, /first and its last day/, 'its days are changed together')
check((await save(cny.id, 3, {})).rev, 3, 'nothing sent, nothing changed')
c = await save(cny.id, 3, { sub: POS, code: 'CMP-X', name: 'CNY Warm Home' })
check([c.co.code, c.code, c.rev], ['CAR', `CMP-CAR-${ym}-001`, 4], 'whose it is and its ID never change')
await saveNo(id(9999), 1, { name: 'x' }, /not there any more/, 'one that is not there')

// ── Its photos and files ────────────────────────────────────────────────────────────────────────────────────────────
const put = (user, name, type = 'image/jpeg', actions = MAKER, size = 2048) => as(user, actions).then(() => q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, $2)`, [name, JSON.stringify({ size, mimetype: type })]))
const there = name => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])
const F = n => `campaign/${id(n)}/`
const [P1, V1, P2, P3] = [`${F(601)}sofa.jpg`, `${F(601)}sofa.preview.webp`, `${F(602)}film.mp4`, `${F(603)}living room.jpg`]
await put(U.mei, P1)
await put(U.mei, V1, 'image/webp')
await put(U.mei, P2, 'video/mp4')
await put(U.ali, P3)
await as(U.siti, VIEW)
await refuses(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":1,"mimetype":"image/jpeg"}')`, [`${F(604)}no.jpg`], /row-level security/, 'sending a file asks Create or Edit')
c = await save(cny.id, 4, { files: { add: [{ path: P1, preview: V1, name: ' Sofa  in red.jpg ' }, { path: P2, preview: `${F(602)}film.preview.webp`, name: 'Film.mp4' }] } })
check([c.rev, c.files.map(f => [f.name, f.path, f.preview, f.mime, f.size, f.by, f.lib])], [5, [['Sofa in red.jpg', P1, V1, 'image/jpeg', 2048, 'Mei', null], ['Film.mp4', P2, null, 'video/mp4', 2048, 'Mei', null]]], 'two on it, one with its small picture; one that did not arrive is done without')
await saveNo(cny.id, 5, { files: { add: [{ path: P3, name: 'Ali’s' }] } }, /has not arrived/, 'never somebody else’s upload')
await saveNo(cny.id, 5, { files: { add: [{ path: `${F(605)}none.jpg`, name: 'x' }] } }, /has not arrived/, 'nor one that is not there')
await saveNo(plain.id, 1, { files: { add: [{ path: P1, name: 'x' }] } }, /has not arrived/, 'nor one another campaign holds')
check((await save(cny.id, 5, { files: { add: [{ path: P1, name: 'x' }] } })).files.length, 2, 'the same one again: there once')
await as(U.mei, MAKER)
check([await one(`SELECT public.mkt_lib_unfiled($1)`, [P1]), await one(`SELECT public.mkt_lib_unfiled($1)`, [V1]), await one(`SELECT public.mkt_lib_unfiled($1)`, [`${F(609)}x.jpg`])], [false, false, true], 'its sender cannot take it back from under the campaign')
check((await q(`DELETE FROM public.file_objects WHERE name = $1 RETURNING name`, [P1])).length, 0, '…the bucket refuses it')
c = await save(cny.id, 6, { files: { drop: [c.files[0].id] } })
check([c.files.map(f => f.name), await there(P1), await there(V1), await there(P2)], [['Film.mp4'], 0, 0, 1], 'taken off: its picture and its small one leave with it')

// …and the Library's: the one copy stays there.
await asSystem()
const [type] = await q(`SELECT id FROM public.mkt_lib_types WHERE NOT link ORDER BY sort_order LIMIT 1`)
await q(`INSERT INTO public.mkt_lib_folders (id, subsidiary_id, type_id) VALUES ($1, $2, $3)`, [id(650), CAR, type.id])
await q(`INSERT INTO public.mkt_lib_files (id, folder_id, name, path, size, mime, by_name) VALUES ($1, $2, 'Logo.png', $3, 99, 'image/png', 'Mei')`, [id(651), id(650), `library/${id(652)}/logo.png`])
await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":99,"mimetype":"image/png"}')`, [`library/${id(652)}/logo.png`])
c = await save(cny.id, 7, { files: { add: [{ lib: id(651) }, { lib: id(651) }] } })
check(c.files.map(f => [f.name, f.lib, f.path, f.size]), [['Film.mp4', null, P2, 2048], ['Logo.png', id(651), `library/${id(652)}/logo.png`, 99]], 'one of the Library’s, once')
await saveNo(cny.id, 8, { files: { add: [{ lib: id(699) }] } }, /not in the Library/, 'one that is there')
await asSystem()
await q(`UPDATE public.mkt_lib_files SET trashed_at = now() WHERE id = $1`, [id(651)])
check((await read(cny.code)).files.map(f => f.name), ['Film.mp4'], 'in the Library’s Dustbin: it waits off the campaign')
await asSystem()
await q(`UPDATE public.mkt_lib_files SET trashed_at = NULL WHERE id = $1`, [id(651)])
const picsOf = async () => (await list()).rows.find(x => x.id === cny.id).pics
check(await picsOf(), [`library/${id(652)}/logo.png`], 'back, and among its pictures')
// 2026-12-27, the review: its folder in the Dustbin, the file itself still says it is there.
await asSystem()
await q(`UPDATE public.mkt_lib_folders SET trashed_at = now() WHERE id = $1`, [id(650)])
check([(await read(cny.code)).files.map(f => f.name), await picsOf()], [['Film.mp4'], []], 'its folder in the Dustbin: neither on its page nor in a list')
await saveNo(plain.id, 1, { files: { add: [{ lib: id(651) }] } }, /not in the Library/, 'nor put on another')
await asSystem()
await q(`UPDATE public.mkt_lib_folders SET trashed_at = NULL WHERE id = $1`, [id(650)])
const logo = (await read(cny.code)).files.find(f => f.lib)
c = await save(cny.id, 8, { files: { drop: [logo.id] } })
check([c.files.length, await there(`library/${id(652)}/logo.png`)], [1, 1], 'taken off the campaign: the Library keeps it')

// ── The tasks and the minutes it is linked to ───────────────────────────────────────────────────────────────────────
const task = async (title, who = U.josiah) => { await as(who, MANAGER); return one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [CAR, title, JSON.stringify([{ name: 'Edit', who: S.mei, sla: 2, form: [{ label: 'Copy', type: 'Text' }] }, { name: 'Post', who: S.ali, sla: 1 }])]) }
const [t1, t2] = [await task('CNY reels'), await task('Photo set')]
const link = (c1, kind, x, on = true, user = U.siti, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_campaign_link($1, $2, $3, $4)`, [c1, kind, x, on]))
const linkNo = (c1, kind, x, pattern, what, actions = STAFF) => no(U.siti, actions, `SELECT public.mkt_campaign_link($1, $2, $3, true)`, [c1, kind, x], pattern, what)
check(await link(cny.id, 'task', t1.id), { id: cny.id, code: cny.code, name: 'CNY Warm Home', on: true }, 'linked to a task')
await link(cny.id, 'task', t1.id)
await link(cny.id, 'task', t2.id)
await linkNo(cny.id, 'task', id(9999), /That task is not there/, 'a task that is there')
await linkNo(cny.id, 'minutes', id(9999), /Those minutes are not there/, 'minutes that are there')
await linkNo(cny.id, 'person', S.mei, /to a task or to minutes/, 'nothing else')
await linkNo(id(9999), 'task', t1.id, /campaign is not there/, 'a campaign that is there')
await linkNo(cny.id, 'task', t1.id, /not open to your account/, 'Create or Edit', VIEW)
c = await read(cny.code.toLowerCase())
check([c.rev, c.tasks.map(t => [t.id, t.trackId, t.title, t.status, t.cur])], [9, [[t1.id, t1.track, 'CNY reels', 'active', 0], [t2.id, t2.track, 'Photo set', 'active', 0]]], 'each there once, in the order they were linked; a link is no change to what it says')
check(c.tasks[0].stages.map(s => [s.idx, s.name, s.who, s.owner, s.status]), [[0, 'Edit', 'Mei', S.mei, 'todo'], [1, 'Post', 'Ali', S.ali, 'planned']], 'a task with its stages, as the board says them')
check(await peek(`SELECT action, actor_name AS who, data FROM public.mkt_events WHERE project_id = $1 AND action LIKE 'campaign%' ORDER BY id`, [t1.id]), [{ action: 'campaign linked', who: 'Siti', data: { campaign: cny.id, code: cny.code, title: 'CNY Warm Home' } }], 'said once on the task’s trail')
await link(cny.id, 'task', t2.id, false)
await link(cny.id, 'task', t2.id, false)
check((await peek(`SELECT action FROM public.mkt_events WHERE project_id = $1 AND action LIKE 'campaign%' ORDER BY id`, [t2.id])).map(e => e.action), ['campaign linked', 'campaign unlinked'], 'taken off, and that said once')
check((await read(cny.id)).tasks.map(t => t.trackId), [t1.track], 'read by its database id: one left')

await asSystem()
await q(`INSERT INTO public.mkt_minutes_templates (id, name) VALUES ($1, 'Kickoff')`, [id(701)])
await q(`INSERT INTO public.mkt_minutes_versions (template_id, version, fields, rules) VALUES ($1, 1, '[]', '{}')`, [id(701)])
await q(`INSERT INTO public.mkt_minutes (id, project_id, template_id, template_version, title, created_by) VALUES ($1, $2, $3, 1, 'Kickoff', $4)`, [id(710), t2.id, id(701), U.mei])
await link(cny.id, 'minutes', id(710))
await link(cny.id, 'minutes', id(710))
check((await read(cny.id)).minutes, [{ id: id(710), code: `MIN-${ym}-001`, title: 'Kickoff', status: 'draft', project: t2.id, trackId: t2.track }], 'its minutes, once')
const born = await make({ name: 'Born linked', task: t2.id, minutes: id(710) })
check([born.tasks.map(t => t.trackId), born.minutes.map(x => x.code)], [[t2.track], [`MIN-${ym}-001`]], 'a new one made for a task and for minutes: linked as it is made')
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_project_delete($1)`, [t2.id])
c = await read(born.id)
check([c.tasks, c.minutes], [[], []], 'a task deleted takes no place on it, nor its minutes')
const batch = await peek1(`SELECT deleted_batch FROM public.mkt_projects WHERE id = $1`, [t2.id])
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_project_restore($1)`, [batch])
check((await read(born.id)).tasks.map(t => t.trackId), [t2.track], 'put back, it stands there again')

// ── Lists ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const over = await make({ name: 'Year-end', from: Y9, until: Y1 }, U.ali)
const all = await list()
check([all.today, all.rows.map(x => [x.name, x.ended])], [today, [['Year-end', true], ['8th cycle', false], ['Born linked', false], ['CNY Warm Home', false], ['Weekend', false]].sort((a, b) => all.rows.findIndex(r => r.name === a[0]) - all.rows.findIndex(r => r.name === b[0]))], 'every one there is, the first to run first')
check(all.rows.map(x => x.from), [...all.rows.map(x => x.from)].sort(), 'by its first day')
check((await list(D9, D9)).rows.map(x => x.name).sort(), ['8th cycle', 'Born linked', 'CNY Warm Home'], 'those that run on that day — its first and its last count')
check((await list(D30, null)).rows, [], 'none from then on')
check((await list(null, Y1)).rows.map(x => x.name), ['Year-end'], 'up to a day')
const row = all.rows.find(x => x.id === cny.id)
check([row.code, row.co, row.sub, row.theme, row.tasks, row.minutes, row.by, row.mine, row.products, row.pics], [cny.code, { code: 'CAR', name: 'Carres' }, CAR, 'Warm home', [t1.id], [id(710)], 'Mei', false, cny.products, []], 'a line: what a list, a picker and a calendar need; a film without a picture shows none')
for (const n of [661, 662, 663, 664, 665]) await put(U.mei, `${F(n)}p.jpg`)
await save(plain.id, 1, { files: { add: [661, 662, 663, 664, 665].map(n => ({ path: `${F(n)}p.jpg`, name: `p${n}.jpg` })) } })
check((await list(D20, D20)).rows.find(x => x.id === plain.id).pics, [661, 662, 663, 664].map(n => `${F(n)}p.jpg`), 'its first four pictures')
await no(U.lee, [], `SELECT public.mkt_campaign_list()`, [], /not open to your account/, 'Marketing’s alone')
await no(U.lee, [], `SELECT public.mkt_campaign($1)`, [cny.code], /not open to your account/, '…the whole of one too')
check([await read('CMP-CAR-0101-999'), await read(''), await read(id(9999))], [null, null, null], 'none of that name')

// ── What its products are picked from ───────────────────────────────────────────────────────────────────────────────
await asSystem()
const MODELS = [[801, 2, 'CLOUD', 'Cloud Sofa', 'SOFA', null, true, null], [802, 2, 'AIR', '', 'MATTRESS', '2990', true, null], [803, 2, 'DEL', 'Delivery', 'SERVICE', null, true, null],
  [804, 2, 'OLD', 'Old Sofa', 'SOFA', null, false, null], [805, 2, 'GONE', 'Gone', 'SOFA', null, true, '2026-01-01'], [806, 1, 'KING', 'King Koil', 'MATTRESS', 'King Koil', true, null]]
for (const [n, comp, code, name, cat, brand, active, gone] of MODELS) await q(`INSERT INTO public.erp_product_models VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [id(n), comp, code, name, cat, brand, active, gone])
await q(`INSERT INTO public.pos_product_stories VALUES ('s1', $1, $2, 'https://files.x.my/marketing')`, [id(801), JSON.stringify({ hero: { key: 'a/b/hero.mp4', kind: 'video' }, items: [{ m: { key: 'a/b/one.jpg', kind: 'image' } }, { m: { key: 'a/b/two.jpg', kind: 'image' } }] })])
await q(`INSERT INTO public.att_holidays (day, name, states, deleted_at) VALUES ($1, 'Chinese New Year', NULL, NULL), ($2, 'Taken off', NULL, now())`, [D20, D30])
const kit = async sub => { await as(U.siti, VIEW); return one(`SELECT public.mkt_campaign_kit($1)`, [sub]) }
check((await kit(POS)).models, [{ sub: POS, id: `model:${id(802)}`, name: 'AIR', kind: 'MATTRESS', brand: '2990' }, { sub: POS, id: `model:${id(801)}`, name: 'Cloud Sofa', kind: 'SOFA', pic: 'https://files.x.my/marketing/one.jpg' }],
  '2990’s on sale, by name, the first picture of its story; no service, none off sale or gone')
check([(await kit(CAR)).models, (await kit(CAR)).typed], [[], [{ sub: CAR, name: 'Corner shelf' }]], 'a company with no list: the names typed before')
const whole = await kit(null)
check([whole.today, whole.models.length, whole.subs.find(s => s.code === 'CAR')], [today, 3, { id: CAR, code: 'CAR', name: 'Carres' }], 'everybody’s at once, and the companies')
check(whole.holidays, [{ day: D20, name: 'Chinese New Year' }], 'the holidays that stand')
await no(U.lee, [], `SELECT public.mkt_campaign_kit()`, [], /not open to your account/, 'Marketing’s alone')

// ── Deleted, and put back ───────────────────────────────────────────────────────────────────────────────────────────
const del = (x, user, actions) => as(user, actions).then(() => one(`SELECT public.mkt_campaign_delete($1)`, [x]))
const back = (x, user, actions) => as(user, actions).then(() => one(`SELECT public.mkt_campaign_restore($1)`, [x]))
await no(U.siti, STAFF, `SELECT public.mkt_campaign_delete($1)`, [cny.id], /Only whoever made a campaign/, 'not somebody else’s')
await no(U.mei, VIEW, `SELECT public.mkt_campaign_delete($1)`, [cny.id], /not open to your account/, 'nor one’s own with View alone')
check(await del(cny.id, U.mei, STAFF), { id: cny.id, code: cny.code, name: 'CNY Warm Home' }, 'whoever made it, theirs')
check([await read(cny.code), (await list()).rows.some(x => x.id === cny.id)], [null, false], 'gone from its page and every list')
await saveNo(cny.id, 9, { name: 'x' }, /not there any more/, 'nothing more is kept on it')
await linkNo(cny.id, 'task', t1.id, /not there any more/, 'nor linked')
await no(U.ali, STAFF, `SELECT public.mkt_campaign_restore($1)`, [cny.id], /Only whoever deleted it/, 'put back by whoever deleted it')
await back(cny.id, U.mei, STAFF)
c = await read(cny.code)
check([c.files.length, c.tasks.length, c.minutes.length], [1, 1, 1], 'with its files, its tasks and its minutes')
await no(U.mei, MANAGER, `SELECT public.mkt_campaign_restore($1)`, [cny.id], /no longer be put back/, 'one that is there is not put back')
await del(over.id, U.josiah, MANAGER)
await asSystem()
await q(`UPDATE public.mkt_campaigns SET deleted_at = now() - interval '61 minutes' WHERE id = $1`, [over.id])
await no(U.josiah, MANAGER, `SELECT public.mkt_campaign_restore($1)`, [over.id], /no longer be put back/, 'within the hour')
check((await make({ name: 'After' })).code, `CMP-CAR-${ym}-005`, 'a deleted one keeps its number')

// ── Create pressed again, its answer lost on the way (2026-12-27, the review) ───────────────────────────────────────
const KEY = id(901)
const many = () => peek1(`SELECT count(*)::int FROM public.mkt_campaigns`)
const before = await many()
const once = await make({ id: KEY, name: 'Once', offers: [{ id: 'o1', kind: 'gift', text: 'A pillow' }], task: t1.id })
check([once.id, once.name, once.rev, once.tasks.map(t => t.trackId)], [KEY, 'Once', 1, [t1.track]], 'a new one takes the id its window gave it')
const again = await make({ id: KEY.toUpperCase(), name: 'Once more', theme: 'Typed since', task: t1.id })
check([again.id, again.code, again.name, again.theme, again.offers.length, again.rev, again.tasks.length], [KEY, once.code, 'Once more', 'Typed since', 1, 2, 1], 'pressed again: the one made already, with what the window has by then')
const third = await make({ id: KEY, name: 'A third time', task: t1.id })
check([third.code, third.name, third.rev, third.tasks.length], [once.code, 'Once more', 2, 1], 'changed since it was made: it stands as it is')
await makeNo({ id: KEY, sub: POS }, new RegExp(`made already, as ${once.code}`), 'its company stays: said, not made twice')
check(await many(), before + 1, 'one campaign, however often it was pressed')
const theirs = await make({ id: KEY, name: 'Ali’s' }, U.ali)
check([theirs.id === KEY, theirs.by, await many()], [false, 'Ali', before + 2], 'nobody else’s is touched by it')
await del(KEY, U.mei, STAFF)
const anew = await make({ id: KEY, name: 'Made anew' })
check([anew.id === KEY, anew.name, (await read(once.code))], [false, 'Made anew', null], 'deleted since: another one')
check((await make({ id: 'x', name: 'No id' })).name, 'No id', 'what is no id is none')

// ── Who may call what, and touch the tables ─────────────────────────────────────────────────────────────────────────
for (const t of ['mkt_campaigns', 'mkt_campaign_files', 'mkt_campaign_links']) {
  check(await peek(`SELECT relrowsecurity AS rls, (SELECT count(*)::int FROM pg_policies WHERE tablename = $1) AS policies, has_table_privilege('authenticated', 'public.' || $1, 'SELECT') AS read,
                           has_table_privilege('anon', 'public.' || $1, 'SELECT') AS anon FROM pg_class WHERE oid = ('public.' || $1)::regclass`, [t]), [{ rls: true, policies: 0, read: false, anon: false }], `${t}: through its functions alone`)
  check(await peek1(`SELECT mode FROM public.audit_registered WHERE t = $1`, [t]), 'all', `${t}: on the audit trail`)
}
for (const fn of ['mkt_campaign_list(date,date)', 'mkt_campaign(text)', 'mkt_campaign_kit(uuid)', 'mkt_campaign_save(uuid,integer,jsonb)', 'mkt_campaign_link(uuid,text,uuid,boolean)', 'mkt_campaign_delete(uuid)', 'mkt_campaign_restore(uuid)']) {
  check([await peek1(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE')`), await peek1(`SELECT has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE')`)], [false, true], `${fn}: signed in only`)
}
for (const fn of ['mkt_campaign_code(text)', 'mkt_campaign_products(jsonb)', 'mkt_campaign_offers(jsonb)', 'mkt_campaign_mine(uuid)', 'mkt_campaign_whole(uuid)']) {
  check([await peek1(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE')`), await peek1(`SELECT has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE')`)], [false, false], `${fn}: only the functions call it`)
}

m.done('marketing campaign records')
