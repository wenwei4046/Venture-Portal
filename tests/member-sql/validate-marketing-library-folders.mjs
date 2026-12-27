// Local PostgreSQL regression for 20261227090000 (2026-12-27 — Marketing View v2, PR 10, the Library): folders of any name in
// one another, files that say what is in them, a company's page, the files of a task filed in the Library. Marketing's
// migrations run in production's order (marketing-db.mjs), what the page before made is there when this one comes; then it
// runs, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

// Production has the Library before these.
const m = await marketingDb({ until: '20261227080000', skip: ['20261227060000_marketing_minutes_v3.sql'] })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27) ────────────────────────────────────
const PRODUCTION = {
  'mkt_work_keep(jsonb,jsonb,jsonb,jsonb,text,uuid,integer,uuid)': '6a73fa5d19f608b0d9b83098bc066614', 'mkt_subtask_deliver(uuid)': '4a693c5a7c7f15d72d1f81d26c3c3d0b',
  'mkt_subtask_remove(uuid)': 'ece45baebd8666e7ff7b7526768172cf', 'mkt_lib_unfiled(text)': '4c9b31cb3a4fc570bb968e21fe9b029c', 'mkt_pic_may_read(text)': '180cc4d11f519d7591215ce6e477add3',
  'mkt_shell()': '87a92eae798c01ba6ca77940f76e2c0f', 'mkt_sub_add(text,text,jsonb)': '19aec49575667a608506dfcc3533b452', 'mkt_task_attach(uuid,uuid[])': '6b2af7bd3742353e521652ff3ca0db4b',
  'mkt_lib_folder_add(uuid,uuid,text)': '017d9a6c4b256e74e5d7295d7f0c2dca', 'mkt_lib_profile_save(uuid,jsonb)': '719e33415a57d1bfd6b4840554a27da9',
  'mkt_lib_shared_file(text,uuid)': '9c246859305c67f2240b3f9c13a5feac', 'mkt_lib_purge()': 'ca6a5da895eb8407a3ecfa83731d72b0', 'mkt_lib_move(text,uuid,uuid)': '2b3199169e8429080c76aa9a743b6895',
  'mkt_lib_bin(text,uuid)': '86b4857aecdcf21d6042e7ec31cd8b76', 'mkt_lib_restore(text,uuid)': '07ad9725999a0a99092d38b9e1d9b0a2', 'mkt_lib_delete(text,uuid)': '2e7aa424c264642c2f9ffd55e3de2337',
  'mkt_lib_shared(text)': '8f68954c2eb97702f73faab17bf4701f', 'mkt_lib_share_may_read(text)': 'f12ddf6f02a3daeeda84a9f023d026d5', 'mkt_task_library(uuid)': 'aa090658ca5dd4f7049f19c2e1e86e91',
  'mkt_subtask_into_field(uuid)': 'a7a92a8e5cc1190c07150ac4c1f6da3c', 'mkt_lib_share(text,uuid,text,boolean)': '59f3f809855fccf78459f0eb556032b1',
  'mkt_campaign_whole(uuid)': 'e3c836c87fad462f396195ff5b98ccd0', 'mkt_campaign_list(date,date)': 'f017525ffe69e189eef416f9026f46eb', 'mkt_campaign_save(uuid,integer,jsonb)': '6be75e4ebe5b5e8eccfa1c7729dcf728',
}
for (const [fn, md5] of Object.entries(PRODUCTION)) {
  check(await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`]), md5, `${fn}: production's own`)
}

// ── What the page before had made ───────────────────────────────────────────────────────────────────────────────────
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
await asSystem()
await q(`INSERT INTO public.companies (id, name, short_code) VALUES ($1, 'Hookka', 'HK')`, [id(102)])
await q(`INSERT INTO public.mkt_subsidiaries (company_id, code, name, dot, sort_order) VALUES ($1, 'HK', 'Hookka', 'oklch(0.70 0.13 345)', 4)`, [id(102)])
const HK = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'HK'`)
const put = (path, size = 2048, type = 'image/webp') => q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, $2)`, [path, JSON.stringify({ size, mimetype: type })])
const there = path => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [path])
const typeId = name => peek1(`SELECT id FROM public.mkt_lib_types WHERE name = $1`, [name])
await as(U.mei, STAFF)
const oldDir = (await one(`SELECT public.mkt_lib_folder_add($1, $2)`, [CAR, await typeId('Legal & contracts')])).id
const OLD = `library/${id(4001)}/lease.pdf`
await put(OLD, 4096, 'application/pdf')
const oldFile = (await one(`SELECT public.mkt_lib_file_add($1, 'Lease', $2)`, [oldDir, OLD])).id
await one(`SELECT public.mkt_lib_profile_save($1, '{"caption":"Beds for everybody"}')`, [CAR])

const MIG = '20261227090000_marketing_library_folders.sql'
await asSystem()
await m.run(MIG)
await m.run(MIG)
check((await peek(`SELECT name, color, parent_id, from_tasks FROM public.mkt_lib_folders WHERE id = $1`, [oldDir]))[0], { name: 'Legal & contracts', color: 'oklch(0.45 0.02 60)', parent_id: null, from_tasks: false },
  'a folder of a type is called by it')
check((await peek(`SELECT name, kind, known, url, reads FROM public.mkt_lib_files WHERE id = $1`, [oldFile]))[0], { name: 'Lease', kind: 'paper', known: false, url: null, reads: {} }, 'its file is what it was, and nobody has read it')
check((await peek(`SELECT name, color FROM public.mkt_lib_types ORDER BY sort_order`)).map(t => t.name),
  ['Character', 'Brand', 'Product photos', 'Ads & posters', 'Video', 'Storyboard', 'Campaign', 'Legal & contracts'], 'the design’s seven — and a type somebody has a folder of')
check((await peek(`SELECT code, dot FROM public.mkt_subsidiaries ORDER BY code`)), [{ code: 'CAR', dot: 'rgb(206 38 84)' }, { code: 'HK', dot: 'rgb(44 142 88)' }], 'the companies wear note 01’s colours')

// ── Folders ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const mei = async (text, params = [], actions = STAFF) => { await as(U.mei, actions); return one(text, params) }
const no = async (user, text, params, pattern, what, actions = STAFF) => { await as(user, actions); await refuses(text, params, pattern, what) }
const folder = (name, parent = null, sub = CAR) => mei(`SELECT public.mkt_lib_folder_new($1, $2, $3)`, [sub, parent, name])
const tree = () => as(U.ali, VIEW).then(() => one(`SELECT public.mkt_lib_tree()`))
const list = ask => as(U.ali, VIEW).then(() => one(`SELECT public.mkt_lib_list($1::jsonb)`, [JSON.stringify(ask)]))
const names = r => r.files.map(f => f.name)

const PHOTOS = await folder('  Product   photos ')
check([PHOTOS.name, PHOTOS.color, PHOTOS.sub, PHOTOS.parent], ['Product photos', 'oklch(0.62 0.13 55)', CAR, null], 'its name tidied; a usual name has its own colour')
const MIA = await folder('Mia')
check(MIA.color, 'oklch(0.62 0.13 320)', 'any other goes round')
const FACES = await folder('Faces', MIA.id)
await no(U.mei, `SELECT public.mkt_lib_folder_new($1, NULL, ' ')`, [CAR], /at most 60 characters/, 'a folder has a name')
await no(U.mei, `SELECT public.mkt_lib_folder_new($1, NULL, 'x')`, [id(99)], /company is not there/, 'and a company')
await no(U.mei, `SELECT public.mkt_lib_folder_new($1, $2, 'x')`, [CAR, id(99)], /folder is not there/, 'or a folder it stands in')
await no(U.ali, `SELECT public.mkt_lib_folder_new($1, NULL, 'x')`, [CAR], /not open to your account/, 'Marketing · Edit makes folders', VIEW)
let deep = MIA.id
for (let i = 2; i <= 8; i++) deep = (await folder(`Level ${i}`, deep)).id
await no(U.mei, `SELECT public.mkt_lib_folder_new($1, $2, 'Level 9')`, [CAR, deep], /8 deep at most/, 'no deeper than eight')
const inHk = await folder('Mia', null, HK)
check((await tree()).usual.map(u => u.name).slice(-2), ['Legal & contracts', 'Mia'], 'what two companies have by one name is usual too')
const usual = await mei(`SELECT public.mkt_lib_usual($1)`, [HK])
check(usual.ids.length, 8, '*Usual folders*: those Hookka had not — the seven, and the old type')
check((await tree()).folders.filter(d => d.sub === HK).map(d => d.name), ['Mia', 'Character', 'Brand', 'Product photos', 'Ads & posters', 'Video', 'Storyboard', 'Campaign', 'Legal & contracts'], 'in their order, after its own')
await no(U.ali, `SELECT public.mkt_lib_unmake($1::uuid[])`, [usual.ids], /not open to your account/, 'View takes nothing back', VIEW)
await mei(`SELECT public.mkt_lib_unmake($1::uuid[])`, [[...usual.ids.slice(1), PHOTOS.id, MIA.id]])
check((await tree()).folders.filter(d => d.sub === HK).map(d => d.name), ['Mia', 'Character'], 'Undo: those with nothing in them, no other')
check((await tree()).folders.some(d => d.id === MIA.id), true, 'a folder with folders in it stays')
const PHOTOS2 = await folder('Product photos')

// ── Files ───────────────────────────────────────────────────────────────────────────────────────────────────────────
let n = 5000
/** Sent, as the browser does: the file, and its small pictures beside it. */
const sent = async (name, { type = 'image/webp', small = true, user = U.mei, ...more } = {}) => {
  const at = `library/${id(++n)}`
  await as(user, STAFF)
  await put(`${at}/${name}`, 5_000_000, type)
  if (small) for (const [n, size] of [['preview~', 20_000], ['look~', 200_000], ['read~', 60_000]]) await put(`${at}/${n}.webp`, size)
  return { name: name.replace(/\.\w+$/, ''), path: `${at}/${name}`, ...(small ? { preview: `${at}/preview~.webp`, look: `${at}/look~.webp`, shape: 1.5 } : {}), ...more }
}
const file = async (dir, files, user = U.mei) => { await as(user, STAFF); return one(`SELECT public.mkt_lib_files_new($1, $2::jsonb)`, [dir, JSON.stringify(files)]) }
const a = await sent('Momo.webp'), b = await sent('Poster.png', { type: 'image/png' }), c = await sent('Brief.docx', { type: 'application/msword', small: false, text: ' A new sofa for the family ' })
const [momo, poster, brief] = await file(FACES.id, [a, b, c])
check([momo.name, momo.kind, momo.preview, momo.look, momo.shape, momo.size, momo.by, momo.known, momo.asked, momo.uses, 'reads' in momo],
  ['Momo', 'photo', a.preview, a.look, 1.5, 5_000_000, 'Mei', false, false, [], false], 'filed: what it is, its small pictures, whose it is')
check([brief.kind, brief.preview, brief.known], ['paper', null, true], 'a text file’s own words are read as it comes in')
check(names(await list({ in: 'folder', folder: FACES.id })), ['Momo', 'Poster', 'Brief'], 'put in together, they stand as they were picked')
check([(await file(FACES.id, [a, b, c])).map(f => f.id), names(await list({ in: 'folder', folder: FACES.id }))], [[momo.id, poster.id, brief.id], ['Momo', 'Poster', 'Brief']], 'asked for once more, its answer lost: those that are there, never a second one')
await no(U.mei, `SELECT public.mkt_lib_files_new($1, $2::jsonb)`, [PHOTOS2.id, JSON.stringify([a])], /in the Library already/, 'nor in another folder too')
await no(U.mei, `SELECT public.mkt_lib_files_new($1, $2::jsonb)`, [FACES.id, JSON.stringify([{ name: 'x', path: a.preview }])], /in the Library already/, 'nor a small picture as a file')
await no(U.mei, `SELECT public.mkt_lib_files_new($1, $2::jsonb)`, [FACES.id, JSON.stringify([{ name: 'Ghost', path: `library/${id(4999)}/x.png` }])], /Ghost has not arrived/, 'only what is there')
const alis = await sent('Ali.png', { user: U.ali })
await no(U.mei, `SELECT public.mkt_lib_files_new($1, $2::jsonb)`, [FACES.id, JSON.stringify([alis])], /has not arrived/, 'and only one’s own')
await as(U.mei, STAFF)
await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', 'stage/${id(4998)}/x.png', '{"size":1,"mimetype":"image/png"}')`)
await no(U.mei, `SELECT public.mkt_lib_files_new($1, $2::jsonb)`, [FACES.id, JSON.stringify([{ name: 'x', path: `stage/${id(4998)}/x.png` }])], /has not arrived/, 'sent for the Library')
const [plain] = await file(FACES.id, [await sent('Plain.jpg', { type: 'image/jpeg', preview: alis.preview, look: `library/${id(1)}/none.webp`, small: false })])
check([plain.preview, plain.look], [null, null], 'a small picture of another file, or one that did not come, is only not there')
await as(U.mei, STAFF)
check((await q(`DELETE FROM public.file_objects WHERE bucket_id = 'marketing' AND name = ANY ($1) RETURNING name`, [[a.path, a.preview, a.look]])).length, 0, 'a filed file and its pictures are not their sender’s to take back')
const takeOut = async (names, user, actions) => { await as(user, actions); return (await q(`DELETE FROM public.file_objects WHERE bucket_id = 'marketing' AND name = ANY ($1) RETURNING name`, [names])).map(x => x.name).sort() }
check(await takeOut([a.path, a.preview, a.look], U.josiah, MANAGER), [], '…nor a manager’s: a page that missed an answer takes nothing back')
const loose = await sent('Loose.webp')
check([await takeOut([loose.path], U.ali, STAFF), await takeOut([loose.path], U.mei, STAFF), await takeOut([loose.preview, loose.look], U.josiah, MANAGER)], [[], [loose.path], [loose.look, loose.preview]], 'one nobody filed is its sender’s, or a manager’s, to take back')
const [link] = await file(PHOTOS2.id, [{ name: 'Raw footage', url: 'https://drive.google.com/x' }])
check([link.kind, link.url, link.path, link.known], ['link', 'https://drive.google.com/x', null, false], 'a link is a file too')
await no(U.mei, `SELECT public.mkt_lib_files_new($1, '[{"name":"x","url":"javascript:alert(1)"}]')`, [PHOTOS2.id], /starts with https/, 'of the web alone')
await no(U.ali, `SELECT public.mkt_lib_files_new($1, '[{"name":"x","url":"https://x.my"}]')`, [PHOTOS2.id], /not open to your account/, 'Edit adds files', VIEW)
await no(U.mei, `SELECT public.mkt_lib_files_new($1, '[]')`, [PHOTOS2.id], /Up to 50/, 'something, and not all at once')
for (const [name, type, kind] of [['Reel.mov', 'video/quicktime', 'video'], ['Shot.HEIC', 'application/octet-stream', 'photo'], ['Clip.MP4', 'application/octet-stream', 'video'], ['Fonts.zip', 'application/x-zip-compressed', 'zip'], ['Plan.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'paper']]) {
  const [f] = await file(PHOTOS2.id, [await sent(name, { type, small: false })])
  check(f.kind, kind, `${name}: ${kind}`)
}

// ── What the pages read ─────────────────────────────────────────────────────────────────────────────────────────────
let t = await tree()
const dir = (d, x = t) => x.folders.find(y => y.id === d.id)
check([t.subs.map(s => s.code), t.subs[0].client, t.subs[0].empty], [['CAR', 'HK'], false, false], 'the companies, in their order')
check([dir(FACES).parent, dir(FACES).n, dir(FACES).faces.map(f => f.id)], [MIA.id, 4, [momo.id, poster.id, plain.id]], 'a folder: where it stands, how many are in it, three to draw it by — with a picture first')
check([dir(MIA).n, dir(MIA).last, dir(MIA).faces], [0, null, []], 'its own alone: the page adds up')
check(dir(FACES).faces.map(f => [f.shape ?? null, f.kind, 'reads' in f]), [[momo.shape, 'photo', false], [poster.shape, 'photo', false], [null, 'photo', false]], '…each with its shape, for how it is drawn')
await no(U.mei, `SELECT public.mkt_lib_tree()`, [], /not open to your account/, 'Marketing · View reads', [])
await no(U.mei, `SELECT public.mkt_lib_list('{}')`, [], /not open to your account/, 'the files too', [])
check(names(await list({ in: 'recent', take: 3 })), ['Plan', 'Fonts', 'Clip'], 'Recent: the newest anywhere')
check(names(await list({ in: 'recent', folder: MIA.id })), ['Plain', 'Momo', 'Poster', 'Brief'], '…in a folder and what stands in it')
check(names(await list({ in: 'recent', sub: HK })), [], '…in a company')
check(names(await list({ in: 'recent', kinds: ['video'] })), ['Clip', 'Reel'], '…of a kind')
check(names(await list({ in: 'folder', folder: MIA.id })), [], 'a folder’s own')
const sorted = (sort, down) => list({ in: 'folder', folder: PHOTOS2.id, sort, down }).then(names)
check([await sorted('name', false), await sorted('name', true)], [['Clip', 'Fonts', 'Plan', 'Raw footage', 'Reel', 'Shot'], ['Shot', 'Reel', 'Raw footage', 'Plan', 'Fonts', 'Clip']], 'by name, both ways')
check(await sorted('kind', false), ['Raw footage', 'Shot', 'Clip', 'Reel', 'Plan', 'Fonts'], 'by kind: link, photo, video, xlsx, zip')
check(await sorted('day', false), ['Raw footage', 'Reel', 'Shot', 'Clip', 'Fonts', 'Plan'], 'by day, the oldest first')

// A thousand in a folder: two hundred at a time, none twice.
await asSystem()
const BIG = (await folder('Big')).id
await asSystem()
await q(`INSERT INTO public.mkt_lib_files (folder_id, name, path, size, mime, created_at) SELECT $1, 'Photo ' || i, 'library/' || gen_random_uuid() || '/p.jpg', 1, 'image/jpeg', now() - i * interval '1 minute' FROM generate_series(1, 1000) i`, [BIG])
const pages = []
for (let from = 0; from < 1000; from += 200) pages.push(await list({ in: 'folder', folder: BIG, from, take: 999 }))
check([pages.map(p => p.files.length), pages[0].total, new Set(pages.flatMap(p => p.files.map(f => f.id))).size, names(pages[0])[0], names(pages[4])[199]], [[200, 200, 200, 200, 200], 1000, 1000, 'Photo 1', 'Photo 1000'], 'paged')
await asSystem()
await q(`DELETE FROM public.mkt_lib_files WHERE folder_id = $1`, [BIG])

// ── What an AI reads ────────────────────────────────────────────────────────────────────────────────────────────────
const edit = (what, patch, was = null, user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_lib_edit($1, $2::jsonb, $3::jsonb)`, [what, JSON.stringify(patch), was && JSON.stringify(was)]))
await mei(`SELECT public.mkt_lib_ai_read($1, $2::jsonb)`, [poster.id, JSON.stringify({ shows: 'A red sofa in a bright room', words: 'RM2,990 all in', other: 'x' })])
let full = (await list({ in: 'ids', ids: [poster.id] })).files[0]
check([full.reads, full.known, full.asked], [{ shows: 'A red sofa in a bright room', words: 'RM2,990 all in' }, true, true], 'read as it came in')
check([names(await list({ in: 'find', q: '2,990 SOFA' })), names(await list({ in: 'find', q: 'carres mia poster' })), names(await list({ in: 'find', q: 'zebra' }))], [['Poster'], ['Poster'], []],
  'found by a word that stands on the picture, by where it stands, never by what is not there')
check([names(await list({ in: 'find', q: 'video' })), names(await list({ in: 'find', q: 'xlsx' })), names(await list({ in: 'find', q: 'drive.google' })), names(await list({ in: 'find', q: 'family' }))],
  [['Clip', 'Reel'], ['Plan'], ['Raw footage'], ['Brief']], '…by its kind, its ending, its link, its text')
const elsewhere = await list({ in: 'find', q: 'mia', sub: HK })
check([names(elsewhere), elsewhere.total, elsewhere.others], [[], 0, 4], 'in one company: how many the others have')
await edit(poster.id, { shows: 'A red two-seater', words: '' }, { shows: 'A red sofa in a bright room' })
await mei(`SELECT public.mkt_lib_ai_read($1, $2::jsonb)`, [poster.id, JSON.stringify({ shows: 'A sofa', words: 'RM2,990' })])
full = (await list({ in: 'ids', ids: [poster.id] })).files[0]
check(full.reads, { shows: 'A red two-seater', words: 'RM2,990' }, 'corrected by hand; an AI writes only what nobody has')
await no(U.ali, `SELECT public.mkt_lib_edit($1, '{"shows":"mine"}', '{"shows":"A red sofa in a bright room"}')`, [poster.id], /Somebody changed it meanwhile/, 'two at once: the second is told')
let code = null
await as(U.ali, STAFF)
await q(`SELECT public.mkt_lib_edit($1, '{"shows":"mine"}', '{"shows":"old"}')`, [poster.id]).catch(e => { code = e.code })
check(code, 'PT409', '…with a code nothing runs again')
// While a person writes, the AI does: nobody is refused for words no person wrote, and the rest of them stays.
const [race] = await file(FACES.id, [await sent('Race.webp')])
await mei(`SELECT public.mkt_lib_ai_read($1, $2::jsonb)`, [race.id, JSON.stringify({ shows: 'A bed', words: 'RM990' })])
check((await edit(race.id, { shows: 'Our Raya bed' }, { shows: '' })).reads, { shows: 'Our Raya bed', words: 'RM990' }, 'written while the AI wrote: the person’s words, and what else the AI read')
await no(U.ali, `SELECT public.mkt_lib_edit($1, '{"shows":"Ali’s"}', '{"shows":""}')`, [race.id], /Somebody changed it meanwhile/, 'over a person’s, it is said')
check((await edit(race.id, { shows: 'Our Raya bed' }, { shows: '' })).reads.shows, 'Our Raya bed', 'sent once more after an answer that was lost: no refusal')
await edit(race.id, { words: '' }, { words: 'RM990' })
await mei(`SELECT public.mkt_lib_ai_read($1, '{"words":"RM990"}')`, [race.id])
check((await edit(race.id, { words: 'RM 990' }, { words: '' })).reads.words, 'RM 990', 'taken out, and read by the AI again: its own once more')
check((await edit(MIA.id, { name: 'Mia' }, { name: 'nothing it was called' })).name, 'Mia', 'a name that is there already')
await no(U.mei, `SELECT public.mkt_lib_edit($1, '{"name":"Mine"}', '{"name":"Not Mia"}')`, [MIA.id], /Somebody changed it meanwhile/, 'a folder’s, called something else meanwhile')
await asSystem()
await q(`DELETE FROM public.mkt_lib_files WHERE id = $1`, [race.id])
await no(U.mei, `SELECT public.mkt_lib_edit($1, '{"path":"x"}')`, [poster.id], /not there to change/, 'nothing else is changed')
await no(U.mei, `SELECT public.mkt_lib_edit($1, $2::jsonb)`, [poster.id, JSON.stringify({ text: 'x'.repeat(4001) })], /4,000/, 'at most 4,000 characters')
await no(U.mei, `SELECT public.mkt_lib_edit($1, '{"name":" "}')`, [poster.id], /1 to 200/, 'a file has a name')
await no(U.mei, `SELECT public.mkt_lib_edit($1, $2::jsonb)`, [MIA.id, JSON.stringify({ name: 'x'.repeat(61) })], /1 to 60/, 'a folder a shorter one')
await no(U.ali, `SELECT public.mkt_lib_edit($1, '{"name":"x"}')`, [poster.id], /not open to your account/, 'Edit writes', VIEW)
check([(await edit(poster.id, { name: '  Raya   poster ' })).name, (await edit(MIA.id, { name: 'Mia Tan', color: 'oklch(0.62 0.13 20)' })).name], ['Raya poster', 'Mia Tan'], 'renamed')
const whole = await list({ in: 'recent', folder: MIA.id, full: true })
check([whole.files.find(f => f.id === poster.id).reads.words, whole.files.every(f => typeof f.reads === 'object'), 'reads' in (await list({ in: 'recent', folder: MIA.id })).files[0]], ['RM2,990', true, false], 'asked for whole: what is in each comes with the list, else it does not')
const gap = await list({ in: 'missing', folder: MIA.id })
check([names(gap), gap.total], [['Plain', 'Momo'], 2], 'those an AI knows by name alone')
await edit(link.id, { inside: 'Uncut takes of the CNY reel' })
check((await list({ in: 'ids', ids: [link.id] })).files[0].known, true, 'a link: what is behind it')

// ── Somewhere else ──────────────────────────────────────────────────────────────────────────────────────────────────
const move = (moves, user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_lib_put_in($1::jsonb)`, [JSON.stringify(moves)]))
const noMove = (moves, pattern, what, actions = STAFF) => no(U.mei, `SELECT public.mkt_lib_put_in($1::jsonb)`, [JSON.stringify(moves)], pattern, what, actions)
let moved = await move([{ id: momo.id, folder: PHOTOS2.id }, { id: FACES.id, folder: null, sub: HK }])
t = await tree()
check([(await list({ in: 'ids', ids: [momo.id] })).files[0].folder, dir(FACES).sub, dir(FACES).parent], [PHOTOS2.id, HK, null], 'a file into another folder, a folder to another company')
check(moved.was, [{ id: momo.id, folder: FACES.id }, { id: FACES.id, folder: MIA.id, sub: CAR }], 'where each was')
await move(moved.was)
t = await tree()
check([(await list({ in: 'ids', ids: [momo.id] })).files[0].folder, dir(FACES).sub, dir(FACES).parent], [FACES.id, CAR, MIA.id], 'Undo: as it was')
moved = await move([{ id: MIA.id, folder: null, sub: HK }])
t = await tree()
check(t.folders.filter(d => d.sub === HK).length, 11, 'a folder takes all that stands in it')
await move(moved.was)
await noMove([{ id: MIA.id, folder: FACES.id }], /into itself/, 'never into itself')
await noMove([{ id: MIA.id, folder: MIA.id }], /into itself/, 'nor onto itself')
await noMove([{ id: MIA.id, folder: PHOTOS2.id }], /8 deep/, 'nor deeper than eight')
await noMove([{ id: momo.id, folder: null, sub: HK }], /goes into a folder/, 'a file stands in a folder')
await noMove([{ id: momo.id, folder: id(99) }], /not there any more/, 'one that is there')
await noMove([{ id: id(98), folder: FACES.id }], /not there any more/, 'and is there itself')
await noMove([{ id: momo.id, folder: PHOTOS2.id }], /not open to your account/, 'Edit moves', VIEW)

// ── A task's files are the Library's ────────────────────────────────────────────────────────────────────────────────
const create = async (title, stages, pic = null) => {
  await as(U.josiah, MANAGER)
  return one(`SELECT public.mkt_task_create(p_subsidiary => $1, p_kind => 'quick', p_title => $2, p_q_type => 'social', p_brief => 'A brief', p_stages => $3::jsonb, p_recur => NULL${pic ? ', p_pic => $4::jsonb' : ''})`,
    [CAR, title, JSON.stringify(stages), ...(pic ? [JSON.stringify(pic)] : [])])
}
const task = await create('Raya reel', [{ name: 'Edit', who: S.mei, sla: 3, form: [{ label: 'Cover', type: 'File' }] }])
const other = await create('Raya post', [{ name: 'Edit', who: S.mei, sla: 3, form: [{ label: 'Cover', type: 'File' }] }])
await as(U.mei, STAFF)
await one(`SELECT public.mkt_stage_start($1)`, [task.id])
await one(`SELECT public.mkt_stage_start($1)`, [other.id])
const save = (p, files, user = U.mei) => as(user, STAFF).then(() => one(`SELECT public.mkt_stage_save($1, $2::jsonb)`, [p, JSON.stringify({ files })]))
const held = p => peek1(`SELECT work -> 'files' FROM public.mkt_stages WHERE project_id = $1 AND idx = 0`, [p])
const direct = await sent('Final cut.mp4', { type: 'video/mp4' })
let r = await save(task.id, [{ ...direct, name: 'Final cut.mp4', field: 'Cover' }, { path: momo.path, name: 'Momo', field: 'Cover' }])
check(r.missing, [], 'the field is filled in')
let [cut, pick] = await held(task.id)
t = await tree()
const TASKS = t.folders.find(d => d.tasks)
check([TASKS.name, TASKS.sub, TASKS.n, TASKS.faces[0].preview], ['Tasks', CAR, 1, direct.preview], 'sent straight from the task: filed in its company’s Tasks folder')
check([cut.path, cut.name, cut.size, cut.mime, cut.field, cut.by, pick.lib, pick.name, pick.mime], [direct.path, 'Final cut.mp4', 5_000_000, 'video/mp4', 'Cover', 'Mei', momo.id, 'Momo', 'image/webp'], 'the field points at both')
const filed = (await list({ in: 'folder', folder: TASKS.id })).files[0]
check([filed.id, filed.name, filed.uses], [cut.lib, 'Final cut', [{ id: task.id, track: task.track, title: 'Raya reel', open: true }]], 'and the Library says where it is used')
await save(task.id, [{ path: cut.path, name: 'Final cut.mp4', field: 'Cover' }, { path: pick.path, name: pick.name, field: 'Cover' }])
check([(await held(task.id)).map(f => f.lib), (await tree()).folders.find(d => d.tasks).n], [[cut.lib, momo.id], 1], 'saved again: each keeps its record, nothing is filed twice')
await save(other.id, [{ path: cut.path, name: 'Final cut', field: 'Cover' }])
check((await list({ in: 'ids', ids: [cut.lib] })).files[0].uses.map(u => u.title).sort(), ['Raya post', 'Raya reel'], 'one file on two tasks')
await save(other.id, [])
await save(task.id, [{ path: pick.path, name: 'Momo', field: 'Cover' }])
check([await there(direct.path), await there(direct.preview), (await held(task.id)).length], [1, 1, 1], 'taken off the task, it stays the Library’s')
await no(U.mei, `SELECT public.mkt_stage_save($1, $2::jsonb)`, [task.id, JSON.stringify({ files: [{ path: `library/${id(4990)}/x.png`, field: 'Cover' }] })], /has not arrived/, 'a path nobody sent is refused')
// One Library file answers two things a stage asks for.
const twice = await create('Two of one', [{ name: 'Edit', who: S.mei, sla: 3, form: [{ label: 'Photo', type: 'File' }, { label: 'Banner', type: 'File' }] }])
await as(U.mei, STAFF)
await one(`SELECT public.mkt_stage_start($1)`, [twice.id])
const says = async () => (await held(twice.id)).map(f => [f.field, f.name, f.lib])
await save(twice.id, [{ path: momo.path, name: 'Momo', field: 'Photo' }])
r = await save(twice.id, [{ path: momo.path, name: 'Momo', field: 'Photo' }, { path: momo.path, name: 'Momo', field: 'Banner' }, { path: momo.path, name: 'Momo', field: 'Banner' }])
check([r.missing, await says()], [[], [['Photo', 'Momo', momo.id], ['Banner', 'Momo', momo.id]]], 'the same file in two fields, in each of them once')
check((await list({ in: 'ids', ids: [momo.id] })).files[0].uses.filter(u => u.id === twice.id).length, 1, 'one task uses it, not two')
await asSystem()
await q(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [twice.id])
// One of the two given away, answered with the same file, comes back into its own field alone.
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const banner = await mei(`SELECT public.mkt_subtask_add($1, NULL, $2, $3::date, 'Banner')`, [twice.id, S.siti, today])
check(await says(), [['Photo', 'Momo', momo.id]], 'given away: that field’s goes along')
await mei(`SELECT public.mkt_subtask_remove($1)`, [banner.subtask])
check(await says(), [['Photo', 'Momo', momo.id], ['Banner', 'Momo', momo.id]], 'back in its field, and the other one as it was')
await save(twice.id, [{ path: momo.path, name: 'Momo', field: 'Banner' }])
check(await says(), [['Banner', 'Momo', momo.id]], 'taken off one, it stays the other’s')
await save(twice.id, [])
const viaStage = `stage/${id(4991)}/old way.png`
await as(U.mei, STAFF)
await put(viaStage)
await save(other.id, [{ path: viaStage, name: 'old way.png', field: 'Cover' }])
await save(other.id, [])
check(await there(viaStage), 0, 'one sent the way before is still the task’s own')

// Its Tasks folder, moved: a folder as any other. Taken back, it is it again — unless another one is by now.
const isTasks = async d => (await tree()).folders.find(x => x.id === d).tasks
moved = await move([{ id: TASKS.id, folder: MIA.id }])
check([moved.was, await isTasks(TASKS.id)], [[{ id: TASKS.id, folder: null, sub: CAR, tasks: true }], false], 'moved, it is a folder as any other')
await move(moved.was)
check([await isTasks(TASKS.id), dir(TASKS, await tree()).parent], [true, null], 'Undo: where it was, and what it was')
moved = await move([{ id: TASKS.id, folder: MIA.id }])
await save(other.id, [{ ...await sent('Meanwhile.webp'), name: 'Meanwhile.webp', field: 'Cover' }])
await move(moved.was)
const both = (await tree()).folders.filter(d => d.sub === CAR && d.name === 'Tasks')
check([both.length, both.find(d => d.id === TASKS.id).tasks, both.find(d => d.id !== TASKS.id).tasks], [2, false, true], 'another made meanwhile: that one stays it')
await save(other.id, [])
await asSystem()
await q(`DELETE FROM public.mkt_lib_files WHERE folder_id = $1`, [both.find(d => d.id !== TASKS.id).id])
await q(`DELETE FROM public.mkt_lib_folders WHERE id = $1`, [both.find(d => d.id !== TASKS.id).id])
await q(`UPDATE public.mkt_lib_folders SET from_tasks = true WHERE id = $1`, [TASKS.id])
await move([{ id: PHOTOS2.id, folder: null, sub: CAR, tasks: true }])
check([await isTasks(PHOTOS2.id), await isTasks(TASKS.id)], [false, true], 'and no other is made it by asking')

// A sub-task's, too: its delivery and its taking back leave the Library alone.
await asSystem()
await q(`UPDATE public.mkt_stages SET split = true WHERE project_id = $1`, [other.id])
const sub = await mei(`SELECT public.mkt_subtask_add($1, 'Cut-outs', $2, $3::date)`, [other.id, S.siti, today])
await as(U.siti, STAFF)
await one(`SELECT public.mkt_subtask_take($1, true)`, [sub.subtask])
const part = files => as(U.siti, STAFF).then(() => one(`SELECT public.mkt_subtask_save($1, $2::jsonb)`, [sub.subtask, JSON.stringify({ files })]))
await part([{ path: cut.path, name: 'Final cut' }, { path: pick.path, name: 'Momo' }])
await one(`SELECT public.mkt_subtask_deliver($1)`, [sub.subtask])
await mei(`SELECT public.mkt_subtask_review($1, false, 'One is enough')`, [sub.subtask])
await part([{ path: pick.path, name: 'Momo' }])
await one(`SELECT public.mkt_subtask_deliver($1)`, [sub.subtask])
check([await there(cut.path), await there(pick.path)], [1, 1], 'not sent again: still in the Library')
check((await list({ in: 'ids', ids: [momo.id] })).files[0].uses.map(u => u.title).sort(), ['Raya post', 'Raya reel'], 'a sub-task uses a file for its task')
await mei(`SELECT public.mkt_subtask_review($1, false, 'Again')`, [sub.subtask])
await mei(`SELECT public.mkt_subtask_remove($1)`, [sub.subtask])
check([await there(pick.path), (await list({ in: 'ids', ids: [momo.id] })).files[0].uses.map(u => u.title)], [1, ['Raya reel']], 'taken back: neither')

// ── Put on a task ───────────────────────────────────────────────────────────────────────────────────────────────────
const [sofa] = await file(inHk.id, [await sent('Sofa.webp')])
const on = await mei(`SELECT public.mkt_task_attach($1, $2::uuid[])`, [task.id, [sofa.id, link.id]])
check([on.attached, on.files.map(f => [f.name, f.folder, f.url]).sort()], [2, [['Raw footage', 'Product photos', 'https://drive.google.com/x'], ['Sofa', 'Mia', null]]], 'any company’s, a link too, by its own folder’s name')
const open = async () => (await tree()).tasks.map(x => [x.title, x.track, x.sub])
check(await open(), [['Two of one', twice.track, CAR], ['Raya post', other.track, CAR], ['Raya reel', task.track, CAR]], 'the tasks a file may go on, the newest first')
await asSystem()
await q(`UPDATE public.mkt_projects SET status = 'cancelled' WHERE id = $1`, [twice.id])
await asSystem()
await q(`UPDATE public.mkt_projects SET starts_on = $2::date + 1 WHERE id = $1`, [other.id, today])
check(await open(), [['Raya reel', task.track, CAR]], 'one whose day has not come is nobody’s yet')
await asSystem()
await q(`UPDATE public.mkt_projects SET starts_on = $2::date WHERE id = $1`, [other.id, today])

// ── Deleted, and back ───────────────────────────────────────────────────────────────────────────────────────────────
const gone = (ids, user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_lib_gone($1::uuid[])`, [ids]))
const back = (ids, user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_lib_back($1::uuid[])`, [ids]))
const noGone = (ids, pattern, what, actions = STAFF) => no(U.mei, `SELECT public.mkt_lib_gone($1::uuid[])`, [ids], pattern, what, actions)
await noGone([momo.id], /^Still used in Raya reel$/, 'what an open task needs is not deleted: it says which')
await noGone([sofa.id], /^Still used in Raya reel$/, 'put on it, or named by a field')
await noGone([momo.id, plain.id, sofa.id], /^2 of these are still used$/, 'several: how many')
await noGone([MIA.id], /^1 of these is still used$/, 'nor a folder it stands in')
await noGone([id(97)], /not there any more/, 'what is not there')
await noGone([plain.id], /not open to your account/, 'Edit deletes', VIEW)
await gone([plain.id])
check([names(await list({ in: 'folder', folder: FACES.id })), names(await list({ in: 'find', q: 'plain' })), (await tree()).bin], [['Momo', 'Raya poster', 'Brief'], [], { [CAR]: 1 }], 'gone from its folder and from the search')
let bin = await list({ in: 'bin', sub: CAR })
check([names(bin), bin.folders, bin.total, typeof bin.files[0].gone], [['Plain'], [], 1, 'string'], 'in *Recently deleted*')
await back([plain.id])
check([(await list({ in: 'folder', folder: FACES.id })).total, (await tree()).bin], [4, {}], 'put back where it was')
await save(task.id, [])
await as(U.mei, STAFF)
await one(`SELECT public.mkt_task_detach($1, $2)`, [task.id, sofa.id])
await gone([plain.id])
await gone([MIA.id])
t = await tree()
bin = await list({ in: 'bin' })
check([t.folders.some(d => d.id === FACES.id), names(bin), bin.folders.map(d => d.name), t.bin], [false, [], ['Mia Tan'], { [CAR]: 1 }], 'a folder deleted takes all that is in it, and stands for it')
check([(await list({ in: 'recent' })).files.some(f => f.id === momo.id), (await list({ in: 'folder', folder: FACES.id })).total], [false, 0], 'nothing of it is read')
await no(U.mei, `SELECT public.mkt_lib_back($1::uuid[])`, [[plain.id]], /Its folder is deleted too/, 'a file waits for its folder')
await no(U.mei, `SELECT public.mkt_lib_files_new($1, '[{"name":"x","url":"https://x.my"}]')`, [FACES.id], /not there any more/, 'nothing goes into one')
await no(U.mei, `SELECT public.mkt_task_attach($1, $2::uuid[])`, [task.id, [momo.id]], /not in the Library/, 'nothing of it goes on a task: the folder above its own is deleted')
await no(U.mei, `SELECT public.mkt_lib_share('file', $1, '7d', true)`, [momo.id], /That file is not there/, 'nor out on a link')
await no(U.mei, `SELECT public.mkt_lib_share('folder', $1, '7d', true)`, [FACES.id], /That folder is not there/, 'nor the folder itself')
await back([MIA.id])
check(names(await list({ in: 'bin' })), ['Plain'], 'back: what was deleted before it stays so')
await back([plain.id])
// A finished task lets go; its page still opens what it was handed.
await save(task.id, [{ path: momo.path, name: 'Momo', field: 'Cover' }])
await as(U.mei, STAFF)
await one(`SELECT public.mkt_stage_submit($1)`, [task.id])
check((await list({ in: 'ids', ids: [momo.id] })).files[0].uses, [{ id: task.id, track: task.track, title: 'Raya reel', open: false }], 'finished: used, needed no more')
check((await open()).map(x => x[0]), ['Raya post'], 'and nothing more goes on it')
await gone([momo.id])
await no(U.mei, `SELECT public.mkt_lib_delete('file', $1)`, [momo.id], /the manager's/, 'for good: a manager’s')
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_lib_delete('file', $1)`, [momo.id])
await refuses(`SELECT public.mkt_lib_delete('file', $1)`, [poster.id], /deleted already/, 'and only what is deleted')
const read = f => f.look.replace('look~', 'read~')
check([await there(momo.path), await there(momo.preview), await there(momo.look), await there(read(momo))], [1, 0, 0, 0], 'its bytes stay for the task that names them; its small pictures go, what an AI was shown of it too')
// Sixty days.
await gone([FACES.id])
await gone([PHOTOS2.id])
await asSystem()
await q(`UPDATE public.mkt_lib_folders SET trashed_at = now() - interval '61 days' WHERE id = $1`, [FACES.id])
await q(`UPDATE public.mkt_lib_folders SET trashed_at = now() - interval '59 days' WHERE id = $1`, [PHOTOS2.id])
await as(null, [], 'service_role')
await one(`SELECT public.mkt_lib_purge()`)
check([await there(poster.path), await there(poster.preview), await there(read(poster)), await peek1(`SELECT count(*)::int FROM public.mkt_lib_files WHERE id = $1`, [poster.id]), await peek1(`SELECT count(*)::int FROM public.mkt_lib_folders WHERE id = ANY ($1)`, [[FACES.id, PHOTOS2.id]])],
  [0, 0, 0, 0, 1], 'the cron: what waited sixty days goes, its bytes’ rows with it; the rest waits')
await back([PHOTOS2.id])

// ── On a campaign (20261227050000) ──────────────────────────────────────────────────────────────────────────────────
const FEST = await folder('Festive')
const RAYA = await folder('Raya 2027', FEST.id)
const [kv] = await file(RAYA.id, [await sent('Key visual.webp')])
const campaign = (patch, c = null, rev = null) => mei(`SELECT public.mkt_campaign_save($1, $2, $3::jsonb)`, [c, rev, JSON.stringify(patch)], MAKER)
const cmp = await campaign({ sub: CAR, name: 'Raya sofas', from: today, until: today, files: { add: [{ lib: kv.id }] } })
const camp = async () => { await as(U.ali, VIEW); return [(await one(`SELECT public.mkt_campaign($1)`, [cmp.code])).files.map(f => f.lib), (await one(`SELECT public.mkt_campaign_list()`)).rows.find(r => r.id === cmp.id).pics] }
check(cmp.files.map(f => [f.name, f.lib, f.path, f.preview]), [['Key visual', kv.id, kv.path, kv.preview]], 'a Library file on a campaign, drawn by its small picture')
check(await camp(), [[kv.id], [kv.preview]], 'and so on the list')
await no(U.mei, `SELECT public.mkt_campaign_save($1, 1, $2::jsonb)`, [cmp.id, JSON.stringify({ files: { add: [{ lib: link.id }] } })], /not in the Library/, 'a link has nothing to show', MAKER)
check((await list({ in: 'ids', ids: [kv.id] })).files[0].uses, [{ id: cmp.id, track: cmp.code, title: 'Raya sofas', open: true }], 'its window says which campaign uses it')
await noGone([kv.id], /^Still used in Raya sofas$/, 'a campaign that is not over needs it')
await noGone([FEST.id], /^Still used in Raya sofas$/, 'nor goes a folder above it')
await asSystem()
await q(`UPDATE public.mkt_campaigns SET starts_on = $2::date - 3, ends_on = $2::date - 1 WHERE id = $1`, [cmp.id, today])
await gone([FEST.id])
check(await camp(), [[], []], 'over: it goes with the folder above its own')
await no(U.mei, `SELECT public.mkt_campaign_save($1, 1, $2::jsonb)`, [cmp.id, JSON.stringify({ files: { add: [{ lib: kv.id }] } })], /not in the Library/, 'and goes on no other', MAKER)
await back([FEST.id])
check(await camp(), [[kv.id], [kv.preview]], 'back with it')
check([await one(`SELECT public.mkt_lib_unfiled($1)`, [kv.path]), await one(`SELECT public.mkt_lib_unfiled($1)`, [kv.preview])], [false, false], 'filed, itself and its small picture')

// ── A company's page ────────────────────────────────────────────────────────────────────────────────────────────────
const brand = (patch, was = null, user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_sub_brand($1, $2::jsonb, $3::jsonb)`, [CAR, JSON.stringify(patch), was && JSON.stringify(was)]))
const noBrand = (patch, pattern, what, actions = STAFF, was = null) => no(U.mei, `SELECT public.mkt_sub_brand($1, $2::jsonb, $3::jsonb)`, [CAR, JSON.stringify(patch), was && JSON.stringify(was)], pattern, what, actions)
let co = await brand({ dot: 'rgb(20 142 152)', vision: ' Beds for\nevery home ' })
check([co.dot, co.vision, co.mission, co.logo, co.cover, co.book], ['rgb(20 142 152)', 'Beds for\nevery home', '', null, null, null], 'its colour and its words')
check((await as(U.ali, VIEW).then(() => one(`SELECT public.mkt_shell()`))).subs.find(s => s.code === 'CAR').dot, 'rgb(20 142 152)', 'the whole view reads it')
await noBrand({ dot: 'rgb(1 2 3)' }, /one of the ten/, 'one of the ten colours')
await noBrand({ vision: 'x'.repeat(401) }, /400/, 'at most 400 characters')
await noBrand({ vision: 'Mine' }, /Somebody changed it meanwhile/, 'two at once: the second is told', STAFF, { vision: '' })
await noBrand({ name: 'x' }, /not a company's to change here/, 'nothing else')
await noBrand({ vision: 'x' }, /not open to your account/, 'Edit writes it', VIEW)
const logos = [1, 2, 3].map(i => `brand/${id(4500 + i)}/logo.png`)
await as(U.mei, STAFF)
for (const l of logos) await put(l, 9000, 'image/png')
co = await brand({ logo: { path: logos[0], wide: 9 } })
check([co.logo, co.wide], [logos[0], 3.8], 'its logo, no wider than 3.8 times its height')
check((await as(U.ali, VIEW).then(() => one(`SELECT public.mkt_shell()`))).subs.find(s => s.code === 'CAR').logo, logos[0], 'drawn everywhere')
await brand({ logo: { path: logos[1], wide: 1 } })
check([await there(logos[0]), (await brand({ logo: { path: logos[0], wide: 3.8 } })).logo], [1, logos[0]], 'Undo: the one before it is kept one step')
await brand({ logo: { path: logos[2], wide: 1 } })
check([await there(logos[0]), await there(logos[1])], [1, 0], '…and no longer')
await noBrand({ logo: { path: 'brand/x.png' } }, /has not arrived/, 'a picture one has just sent')
const [cover] = await file(PHOTOS2.id, [await sent('Bedroom.webp')])
co = await brand({ cover: { file: cover.id, at: 62 } })
check(co.cover, { file: cover.id, path: cover.look, at: 62 }, 'its background: a picture of the Library')
await noBrand({ cover: { file: link.id } }, /picture is not in the Library/, 'a picture, that is')
const wide = `brand/${id(4510)}/wall.webp`
await as(U.mei, STAFF)
await put(wide)
check((await brand({ cover: { path: wide } })).cover, { file: null, path: wide, at: 50 }, '…or one sent for it')
await brand({ cover: { file: cover.id, at: 62 } })
const [guide] = await file(PHOTOS2.id, [await sent('Guide.pdf', { type: 'application/pdf' })])
co = await brand({ book: guide.id })
check([co.book.id, co.book.name], [guide.id, 'Guide'], 'its brand book: a file of the Library')
await gone([cover.id, guide.id])
t = await tree()
check([t.subs[0].cover, t.subs[0].book], [null, null], 'deleted, it is not drawn')
// A guest on a link sees no more than that.
const door = await mei(`SELECT public.mkt_lib_share('folder', $1, '7d', true)`, [MIA.id])
const guest = code => as(null, [], 'anon').then(async () => { await q(`SELECT set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-link-code': code })]) })
const mayRead = async name => (await q(`SELECT name FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])).length === 1
const wears = async () => { await guest(door.code); return [(await one(`SELECT public.mkt_lib_shared($1)`, [door.code])).sub.profile.banner_path ?? null, await mayRead(cover.look)] }
check(await wears(), [null, false], 'deleted, no guest sees it behind the company’s name either')
await back([cover.id, guide.id])
check(await wears(), [cover.look, true], 'back, it is there')
await mei(`SELECT public.mkt_lib_profile_save($1, $2::jsonb)`, [CAR, JSON.stringify({ caption: 'Old way', banner_path: cover.look })])
t = await tree()
check([t.subs[0].vision, t.subs[0].book?.name, t.subs[0].cover?.file], ['Beds for\nevery home', 'Guide', cover.id], 'a profile saved the way before leaves the page as it is')
await mei(`SELECT public.mkt_lib_profile_save($1, '{"caption":"Old way"}')`, [CAR])
t = await tree()
check([t.subs[0].cover, await there(cover.look)], [null, 1], '…its background taken off that way: the picture is still the Library’s, bytes and all')
await brand({ cover: { file: cover.id, at: 62 }, book: guide.id })
await gone([cover.id, guide.id])
await as(U.josiah, MANAGER)
check((await one(`SELECT public.mkt_lib_delete('file', $1)`, [cover.id])).files, 1, 'one gone for good')
await one(`SELECT public.mkt_lib_delete('file', $1)`, [guide.id])
check([await peek1(`SELECT profile ?| ARRAY['cover', 'banner_path', 'at', 'book'] FROM public.mkt_subsidiaries WHERE id = $1`, [CAR]), await there(cover.path), await there(cover.look)], [false, 0, 0],
  'for good: the company wears it no more, nor calls it its book, and nothing of it is left')
check(await wears(), [null, false], 'nor is it a guest’s')
await as(null, [], null)
await q(`SELECT set_config('request.headers', '', false)`)
co = await brand({ vision: '', book: null, cover: null, logo: null })
check([co.vision, co.book, co.cover, co.logo], ['', null, null, null], 'taken off')

// ── A client comes and goes ─────────────────────────────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
const lumen = await one(`SELECT public.mkt_sub_add('Lumen Café')`)
check(lumen.dot, 'rgb(238 108 53)', 'a new client wears the first colour nobody has')
t = await tree()
check([t.subs.at(-1).name, t.subs.at(-1).client, t.subs.at(-1).empty], ['Lumen Café', true, true], 'after the group’s own; it may go')
await no(U.mei, `SELECT public.mkt_sub_drop($1)`, [lumen.id], /by a manager/, 'a manager’s')
await no(U.josiah, `SELECT public.mkt_sub_drop($1)`, [CAR], /group's own/, 'the group’s own stay', MANAGER)
const LUMEN = (await folder('Menu', null, lumen.id)).id
const [menu] = await file(LUMEN, [{ name: 'Menu', url: 'https://x.my/menu' }])
await no(U.josiah, `SELECT public.mkt_sub_drop($1)`, [lumen.id], /still has files or tasks/, 'with a file in it, it stays', MANAGER)
check((await tree()).subs.at(-1).empty, false, 'and the page knows')
await gone([LUMEN])
check((await tree()).subs.at(-1).empty, true, 'its folder deleted with all that is in it: empty, as the page shows it')
await back([LUMEN])
await gone([menu.id])
const drop = (bringBack = false) => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_sub_drop($1, $2)`, [lumen.id, bringBack]))
await drop()
check([(await tree()).subs.map(s => s.code), (await tree()).folders.some(d => d.sub === lumen.id)], [['CAR', 'HK'], false], 'empty, it goes with its folders')
await no(U.josiah, `SELECT public.mkt_sub_drop($1)`, [lumen.id], /not there any more/, 'once', MANAGER)
await drop(true)
check((await tree()).folders.some(d => d.id === LUMEN), true, 'Undo: back, with its folders')
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_task_create($1, 'quick', 'Menu shoot', 'social', '', $2::jsonb, NULL)`, [lumen.id, JSON.stringify([{ name: 'Shoot', who: S.mei, sla: 1 }])])
await no(U.josiah, `SELECT public.mkt_sub_drop($1)`, [lumen.id], /still has files or tasks/, 'with a task made for it, it stays', MANAGER)

// ── A guest's link ──────────────────────────────────────────────────────────────────────────────────────────────────
const top = (await folder('Campaign')).id, inside = (await folder('Booth', top)).id, deeper = (await folder('Night', inside)).id
const [one1] = await file(top, [await sent('Key visual.png', { type: 'image/png' })])
const [two2] = await file(deeper, [await sent('Lights.jpg', { type: 'image/jpeg' })])
await file(inside, [{ name: 'Floor plan', url: 'https://drive.google.com/plan' }])
await brand({ vision: 'For us alone' })
const shared = await mei(`SELECT public.mkt_lib_share('folder', $1, '7d', true)`, [top])
await guest(shared.code)
const page = await one(`SELECT public.mkt_lib_shared($1)`, [shared.code])
check([page.name, page.files.map(f => [f.in, f.name, f.url, f.pic])], ['Campaign', [['', 'Key visual', null, true], ['Booth', 'Floor plan', 'https://drive.google.com/plan', false], ['Booth / Night', 'Lights', null, true]]], 'a folder’s link opens the folders in it')
check([page.sub.profile.vision ?? null, JSON.stringify(page).includes('library/')], [null, false], 'never what Marketing wrote for itself, nor a path')
check([await mayRead(two2.path), await mayRead(two2.preview), await mayRead(cover.path)], [true, true, false], 'its files and their small pictures, no other')
check([(await one(`SELECT public.mkt_lib_shared_file($1, $2)`, [shared.code, two2.id])).preview, await one(`SELECT public.mkt_lib_shared_file($1, $2)`, [shared.code, cover.id])], [two2.preview, null], 'by its id, the same')
await guest('0'.repeat(32))
check([await mayRead(two2.path), await one(`SELECT public.mkt_lib_shared($1)`, ['0'.repeat(32)])], [false, null], 'another code opens nothing')
await gone([inside])
await guest(shared.code)
check([(await one(`SELECT public.mkt_lib_shared($1)`, [shared.code])).files.length, await mayRead(two2.path)], [1, false], 'a folder deleted is not on it')
await back([inside])
const small = await mei(`SELECT public.mkt_lib_share('file', $1, 'never', false)`, [two2.id])
await guest(small.code)
check([(await one(`SELECT public.mkt_lib_shared($1)`, [small.code])).files.map(f => [f.name, f.in]), await mayRead(two2.path), await mayRead(one1.path)], [[['Lights', '']], true, false], 'a file’s link: that file')
await gone([top])
await guest(small.code)
check([await one(`SELECT public.mkt_lib_shared($1)`, [small.code]), await mayRead(two2.path)], [null, false], 'closed while a folder it stands in is deleted')
await as(null, [], null)
await q(`SELECT set_config('request.headers', '', false)`)
await back([top])

// ── The PIC's link opens a Library file while the stage names it ────────────────────────────────────────────────────
const seen = await create('Banner', [{ name: 'Design', who: S.mei, sla: 2, appr: ['pic'], form: [{ label: 'Image', type: 'File' }] }], { name: 'Kelvin', whatsapp: '60123456789' })
await as(U.mei, STAFF)
await one(`SELECT public.mkt_stage_start($1)`, [seen.id])
await save(seen.id, [{ path: two2.path, name: 'Lights', field: 'Image' }])
await as(U.mei, STAFF)
await one(`SELECT public.mkt_stage_submit($1)`, [seen.id])
const picCode = await peek1(`SELECT link_code FROM public.mkt_projects WHERE id = $1`, [seen.id])
await guest(picCode)
const key = two2.path.split('/')[1]
check([(await one(`SELECT public.mkt_pic_file($1, $2::uuid)`, [picCode, key])).path, await mayRead(two2.path), await mayRead(one1.path)], [two2.path, true, false], 'the file on their stage, no other of the Library')
await q(`SELECT set_config('request.headers', '', false)`)
await noGone([two2.id], /^Still used in Banner$/, 'and it stays while they look')

// ── The writes of the page before, by the new ones ──────────────────────────────────────────────────────────────────
await mei(`SELECT public.mkt_lib_move('file', $1, $2)`, [one1.id, LUMEN])
check((await list({ in: 'folder', folder: LUMEN })).files.map(f => f.id), [one1.id], 'moved')
await mei(`SELECT public.mkt_lib_bin('file', $1)`, [one1.id])
await mei(`SELECT public.mkt_lib_restore('file', $1)`, [one1.id])
check((await list({ in: 'folder', folder: LUMEN })).total, 1, 'binned and restored')
await as(U.ali, VIEW)
check([typeof (await one(`SELECT public.mkt_library()`)).files.length], ['number'], 'and it still reads')

// ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
const may = (role, fn) => peek1(`SELECT has_function_privilege($1, $2, 'EXECUTE')`, [role, `public.${fn}`])
for (const fn of ['mkt_lib_tree()', 'mkt_lib_list(jsonb)', 'mkt_lib_folder_new(uuid,uuid,text)', 'mkt_lib_usual(uuid)', 'mkt_lib_unmake(uuid[])', 'mkt_lib_files_new(uuid,jsonb)', 'mkt_lib_edit(uuid,jsonb,jsonb)',
  'mkt_lib_ai_read(uuid,jsonb)', 'mkt_lib_put_in(jsonb)', 'mkt_lib_gone(uuid[])', 'mkt_lib_back(uuid[])', 'mkt_sub_brand(uuid,jsonb,jsonb)', 'mkt_sub_drop(uuid,boolean)', 'mkt_lib_delete(text,uuid)', 'mkt_task_library(uuid)']) {
  check([await may('anon', fn), await may('authenticated', fn)], [false, true], `${fn}: signed in only`)
}
for (const fn of ['mkt_lib_way(uuid)', 'mkt_lib_live()', 'mkt_lib_uses(uuid[])', 'mkt_lib_rows(uuid[],boolean)', 'mkt_sub_hues()', 'mkt_sub_hue()', 'mkt_sub_empty(uuid)', 'mkt_sub_wears(jsonb)', 'mkt_lib_companies(uuid)', 'mkt_lib_usual_set()',
  'mkt_lib_put(uuid,jsonb,integer)', 'mkt_lib_for_work(uuid,jsonb,text)', 'mkt_lib_sweep(text[])', 'mkt_lib_wipe(uuid[],uuid[])', 'mkt_lib_purge()']) {
  check([await may('anon', fn), await may('authenticated', fn), await may('service_role', fn)], [false, false, true], `${fn}: only the functions call it`)
}
check([await may('anon', 'mkt_lib_shared(text)'), await may('anon', 'mkt_lib_shared_file(text,uuid)'), await may('anon', 'mkt_lib_share_may_read(text)')], [true, true, true], 'a guest’s three, as they were')
for (const table of ['mkt_lib_types', 'mkt_lib_folders', 'mkt_lib_files']) {
  check([await peek1(`SELECT has_table_privilege('authenticated', 'public.${table}', 'SELECT')`), await peek1(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.${table}'::regclass`)], [false, true], `${table}: the functions' alone`)
}
check((await peek(`SELECT t, ignore FROM public.audit_registered WHERE t IN ('mkt_lib_files', 'mkt_lib_folders') ORDER BY t`)), [
  { t: 'mkt_lib_files', ignore: ['preview', 'look', 'shape', 'ai_at', 'ai_keys', 'kind', 'known'] }, { t: 'mkt_lib_folders', ignore: [] }], 'both on the audit trail')

m.done('validate-marketing-library-folders')
