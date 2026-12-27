// Local PostgreSQL regression for 20261227130000 (2026-12-27 — Marketing View v2, PR 14: the buddies' Home with Upload 3D,
// and what Working Buddy speaks): the room in its new shape, saved piece by piece, the old one left as it was until its
// owner changes something; a model of one's own — its pictures for everybody, its file for nobody else; everybody's homes
// in one read, as two people see them; the trophies counted from the stages finished this quarter; hearts, and what goes to
// the team chat by itself. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice.
// No live I/O.
import { id, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb({ until: '20261227120000' })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27) ────────────────────────────────────
const PRODUCTION = {
  'mkt_space_save(jsonb)': '0ff34c6de2d57fe1545773719c12efda', 'mkt_buddy_save(jsonb)': 'f559fbe7bc63fd70be8d107991654f9c',
  'mkt_chat_thread(text,bigint)': 'f0c330f1d1296c4d1bea2da111660805',
}
// mkt_lib_unfiled is other pages' too (the Library's, the Minutes'), each adding a line of its own: whatever they made of it
// stays, but for the one statement swapped here.
const UNFILED = 'WHERE p_name IN (sp.cover_path, sp.avatar_path, sp.photo_path, sp.pet_path))'
const unfiled = () => peek1(`SELECT replace(prosrc, chr(13), '') FROM pg_proc WHERE oid = 'public.mkt_lib_unfiled(text)'::regprocedure`)
const [before, after, ...more] = (await unfiled()).split(UNFILED)
check([!!before, !!after, more.length], [true, true, 0], 'mkt_lib_unfiled: its statement about one’s space, once')
// Called as they are, never changed here.
const KEPT = {
  'mkt_space()': '12f556eee9c41a843b09eec4d5771373', 'mkt_space_of(uuid)': 'e03c7fa460423e5b2a71f140f8d9eb4d', 'mkt_lobby()': '737dda0c0430fb6176f2a7945a6249b3',
  'mkt_buddy()': 'f72ddacc6fed999f86afd561ec979758', 'mkt_chat_list()': '28146524321776d0e055e2008ba05dad', 'mkt_chat_send(text,text,uuid)': '1862abbbfbab4fb794ed0fed02ee7b9b',
}
const md5 = fn => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`])
for (const [fn, want] of Object.entries({ ...PRODUCTION, ...KEPT })) check(await md5(fn), want, `${fn}: production's own`)

const call = (fn, user, params, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params.map(p => (p && typeof p === 'object' ? JSON.stringify(p) : p))))
const no = async (fn, user, params, pattern, what, actions = STAFF) => {
  await as(user, actions)
  await refuses(`SELECT public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params.map(p => (p && typeof p === 'object' ? JSON.stringify(p) : p)), pattern, what)
}
/** The code a refusal comes with. */
const codeOf = async (user, text, params, actions = STAFF) => { await as(user, actions); return q(text, params).then(() => null, e => e.code) }

// ── A room and buddies from before it ───────────────────────────────────────────────────────────────────────────────
const OLD = { wall: 'peach', floor: 'oak', items: [{ id: 'bed-1', k: 'bed', x: 20, flip: 1 }] }
await call('mkt_space_save', U.mei, [{ room: OLD, status: 'Shooting' }])
const SET = { on: true, who: ['snake', 'dog'], talk: 'all', care: 'hour', skip: [], names: { snake: 'Olive' } }
await call('mkt_buddy_save', U.mei, [{ set: SET }])

const MIG = '20261227130000_marketing_home.sql'
await asSystem()
await m.run(MIG)
await m.run(MIG)
for (const [fn, want] of Object.entries(KEPT)) check(await md5(fn), want, `${fn}: as it was`)
{
  const now = await unfiled()
  check([now.startsWith(before), now.endsWith(after), now.split('mkt_home_models').length], [true, true, 2], 'mkt_lib_unfiled: that statement alone, once')
}

// ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
const may = async (role, fn) => peek1(`SELECT has_function_privilege('${role}', 'public.${fn}', 'EXECUTE')`)
for (const fn of ['mkt_homes()', 'mkt_home_save(jsonb)', 'mkt_home_model_add(text,text,jsonb,text,jsonb,jsonb)', 'mkt_home_model_drop(uuid)', 'mkt_home_say(jsonb)', 'mkt_home_like(uuid,boolean)']) {
  check([await may('anon', fn), await may('authenticated', fn)], [false, true], `${fn}: signed in only`)
}
for (const fn of ['mkt_home_cups()', 'mkt_home_pieces(jsonb,uuid)', 'mkt_home_post(uuid,text,jsonb)', 'mkt_staff_first(uuid)', 'mkt_numbers(jsonb,integer)']) {
  check([await may('anon', fn), await may('authenticated', fn)], [false, false], `${fn}: the functions' own`)
}
check(await peek1(`SELECT count(*)::int FROM pg_proc WHERE proname IN ('mkt_homes', 'mkt_home_save', 'mkt_home_model_add', 'mkt_home_model_drop', 'mkt_home_say', 'mkt_home_like', 'mkt_home_cups', 'mkt_home_pieces', 'mkt_home_post', 'mkt_staff_first') AND prosecdef AND proconfig @> ARRAY['search_path=public']`), 10, 'as their owner, on their own path')
for (const t of ['mkt_home_models', 'mkt_home_likes']) {
  check(await peek1(`SELECT relrowsecurity FROM pg_class WHERE oid = 'public.${t}'::regclass`), true, `${t}: row security on`)
  check([await peek1(`SELECT has_table_privilege('authenticated', 'public.${t}', 'SELECT')`), await peek1(`SELECT has_table_privilege('anon', 'public.${t}', 'SELECT')`)], [false, false], `${t}: nobody reads it straight`)
  check(await peek1(`SELECT mode FROM public.audit_registered WHERE t = '${t}'`), 'none', `${t}: no history`)
}
await no('mkt_homes', U.lee, [], /not open to your account/, 'the homes: Marketing · View', [])
for (const [fn, params] of [['mkt_home_save', [{ wall: 'sage' }]], ['mkt_home_model_drop', [id(1)]], ['mkt_home_say', [{ stick: 'wave', pet: 'dog' }]], ['mkt_home_like', [S.ali, true]], ['mkt_home_model_add', ['x', 'x', {}, 'x', [0, 0.5], null]]]) {
  await no(fn, U.mei, params, /not open to your account/, `${fn}: Marketing · Edit`, VIEW)
}

// ── The room: what was kept stays until its owner changes something ─────────────────────────────────────────────────
const homes = (user, actions = VIEW) => call('mkt_homes', user, [], actions)
let h = await homes(U.mei)
check([h.me.staff, h.me.first, h.me.room, h.me.likes, h.models], [S.mei, 'Mei', null, 0, []], 'an old room: none in the new shape — the page draws a given one')
check(h.people.map(p => [p.first, p.room, p.buddy.who]), [['Ali', null, ['tiger']], ['SIA', null, ['tiger']], ['Siti', null, ['tiger']]], 'everybody else on the roster with a login — not Kai (no login), not Lee (not on it), not me')
check((await call('mkt_space', U.mei, [], VIEW)).room, OLD, 'the old one is still there for the old page')

const BASE = { wall: 'cream', floor: 'oak', art: 'hills', has: { sofa: [0.4, 0.08], frame: [0.5, 6.9], lamp: [-3.7, 0.06] } }
await no('mkt_home_save', U.mei, [{ put: { rug: [0, 0.5] } }], /Pick a wall and a floor/, 'the first change says what the page drew')
await no('mkt_home_save', U.mei, [{ base: BASE }], /Nothing to save/, 'nothing changed')
await no('mkt_home_save', U.mei, [null], /Nothing to save/, 'nothing sent')
await no('mkt_home_save', U.mei, [{ base: { ...BASE, has: { throne: [0, 0.5] } }, wall: 'sage' }], /from the tray/, 'a piece that does not exist')
await no('mkt_home_save', U.mei, [{ base: BASE, wall: 'black' }], /Pick a wall and a floor/, 'a wall that does not exist')
await no('mkt_home_save', U.mei, [{ base: BASE, put: { sofa: ['x', 0.5] } }], /place is numbers/, 'a place that is words')
await no('mkt_home_save', U.mei, [{ base: BASE, put: { sofa: [1] } }], /place is numbers/, 'half a place')
await no('mkt_home_save', U.mei, [{ base: BASE, put: [1] }], /from the tray/, 'pieces are named')
let room = await call('mkt_home_save', U.mei, [{ base: BASE, wall: 'sage', put: { rug: [1.23456, 0.56789, 0, 2] } }])
check(room, { wall: 'sage', floor: 'oak', art: 'hills', has: { sofa: [0.4, 0.08, 0, 0], frame: [0.5, 6.9, 0, 0], lamp: [-3.7, 0.06, 0, 0], rug: [1.23, 0.568, 0, 2] } }, 'the given home and the change over it')
room = await call('mkt_home_save', U.mei, [{ base: { ...BASE, has: {} }, put: { sofa: [99, 7, 5, 9] }, off: ['lamp', 'nothing'] }])
check([room.wall, room.has.sofa, room.has.lamp, room.has.rug], ['sage', [40, 0.92, 1, 4], undefined, [1.23, 0.568, 0, 2]], 'one piece and one put away: the rest stays; numbers kept within the room; what the page drew no longer counts')
room = await call('mkt_home_save', U.mei, [{ put: { clock: [-5, 8.4] }, floor: 'wool' }])
check([room.floor, room.has.clock], ['wool', [-5, 8.4, 0, 0]], 'what hangs keeps its height')
check((await homes(U.mei)).me.room, room, 'read again: the same')
check((await homes(U.ali)).people.find(p => p.staff === S.mei).room, room, 'and Ali sees it on his computer')
check([(await call('mkt_space_of', U.ali, [S.mei], VIEW)).space.room, (await call('mkt_lobby', U.ali, [], VIEW)).find(p => p.staff === S.mei).buddy.who], [room, ['snake', 'dog']], 'the visit and the lobby of before answer too')
check(await codeOf(U.mei, `SELECT public.mkt_space_save($1::jsonb)`, [JSON.stringify({ room: OLD })]), 'PT409', 'an old page’s whole room is not put over it')
check((await call('mkt_space_save', U.mei, [{ status: 'Editing' }])).room, room, '…the rest of an old page still saves, the room as it is')
check((await call('mkt_space_save', U.ali, [{ room: OLD }])).room, OLD, 'somebody with nothing new yet: the old page goes on')

// ── The drawing in the frame ────────────────────────────────────────────────────────────────────────────────────────
const put = async (user, name, type = 'image/webp', size = 2048) => {
  await as(user, STAFF)
  await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, $2)`, [name, JSON.stringify({ size, mimetype: type })])
  return name
}
const there = name => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])
const art = await put(U.mei, `space/${id(701)}/picture.webp`)
const his = await put(U.ali, `space/${id(702)}/picture.webp`)
await no('mkt_home_save', U.mei, [{ art: `space/${id(799)}/picture.webp` }], /has not arrived/, 'a picture never sent')
await no('mkt_home_save', U.mei, [{ art: his }], /has not arrived/, 'somebody else’s')
await no('mkt_home_save', U.mei, [{ art: await put(U.mei, `space/${id(703)}/song.mp3`, 'audio/mpeg') }], /is an image/, 'not a picture')
await no('mkt_home_save', U.mei, [{ art: 'mona-lisa' }], /has not arrived/, 'a picture that is not one of the eight')
check((await call('mkt_home_save', U.mei, [{ art }])).art, art, 'her drawing hangs')
check(await call('mkt_lib_unfiled', U.mei, [art], VIEW), false, 'filed: never taken back from under the frame')
check((await homes(U.ali)).people.find(p => p.staff === S.mei).room.art, art, 'Ali sees it')
await as(U.ali, VIEW)
check(await one(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [art]), 1, '…and may open it')
const art2 = await put(U.mei, `space/${id(704)}/picture.webp`)
await call('mkt_home_save', U.mei, [{ art: art2, over: art }])
check([await there(art), await there(art2)], [0, 1], 'a new one: the old one’s bytes go')
const art3 = await put(U.mei, `space/${id(705)}/picture.webp`)
await no('mkt_home_save', U.mei, [{ art: art3, over: art }], /Another picture hangs there now/, 'drawn over one that hangs there no more: refused')
await no('mkt_home_save', U.mei, [{ art: art3, over: 'hills', base: BASE }], /Another picture hangs there now/, '…a page of before anything was kept too')
check([await there(art2), (await homes(U.mei)).me.room.art], [1, art2], 'the one hung from the other computer hangs, its bytes are there')
check((await call('mkt_home_save', U.mei, [{ wall: 'sky' }])).art, art2, 'another change: the drawing stays without being sent again')
await call('mkt_home_save', U.mei, [{ art: art3, over: art2 }])
check([await there(art2), await there(art3)], [0, 1], 'asked again, over what hangs there now: replaced')
await call('mkt_home_save', U.mei, [{ art: 'moon' }])
check(await there(art3), 0, 'back to one of the eight: hers goes')

// ── A model of one's own ────────────────────────────────────────────────────────────────────────────────────────────
const SHOTS = { w: 1200, h: 640, sides: Array.from({ length: 8 }, (_, i) => ({ at: [(i % 4) * 300, Math.floor(i / 4) * 320, 298, 318], box: [-1.4, 2.8, 3.1, 3.3], foot: [1.1, 0.9], more: 'x' })) }
const sheet = await put(U.mei, `space/${id(711)}/rocket.webp`)
const file = await put(U.mei, `mine/${id(711)}/rocket.glb`, 'model/gltf-binary', 5_000_000)
const add = (over = {}, user = U.mei) => [user, [over.name ?? 'Rocket', over.sheet ?? sheet, over.shots ?? SHOTS, over.file ?? file, over.at ?? [2, 0.5], over.base ?? null]]
const addNo = (over, re, what, user) => no('mkt_home_model_add', add(over, user)[0], add(over, user)[1], re, what)
await addNo({ name: '   ' }, /Name it/, 'a name')
await addNo({ name: 'A rocket with a very long name' }, /at most 24/, '…of 24 characters')
await addNo({ sheet: `space/${id(798)}/rocket.webp` }, /pictures have not arrived/, 'its pictures sent first')
await addNo({ sheet: await put(U.mei, `space/${id(712)}/big.webp`, 'image/webp', 30_000_000) }, /pictures have not arrived/, '…a sheet, not a film')
await addNo({ file: `mine/${id(798)}/rocket.glb` }, /model has not arrived/, 'the model sent first')
await addNo({ file: await put(U.mei, `mine/${id(713)}/rocket.fbx`, 'application/octet-stream') }, /model has not arrived/, 'FBX')
await addNo({ file: await put(U.mei, `mine/${id(714)}/heavy.glb`, 'model/gltf-binary', 62_914_561) }, /over 60 MB/, 'more than 60 MB')
await addNo({ file: await put(U.mei, `space/${id(715)}/open.glb`, 'model/gltf-binary') }, /model has not arrived/, 'the file is kept where only she reads')
await addNo({ shots: { ...SHOTS, sides: SHOTS.sides.slice(1) } }, /eight sides/, 'seven sides')
await addNo({ shots: { ...SHOTS, sides: SHOTS.sides.map(s => ({ ...s, box: ['a', 1, 1, 1] })) } }, /eight sides/, 'sides without a place')
await addNo({ shots: { ...SHOTS, sides: SHOTS.sides.map(s => ({ ...s, at: [0, 0, 1e9, 1] })) } }, /eight sides/, 'absurd numbers')
await addNo({}, /pictures have not arrived/, 'somebody else’s pictures', U.ali)
check(await peek1(`SELECT count(*)::int FROM public.mkt_home_models`), 0, 'nothing kept of what was refused')
const made = await call('mkt_home_model_add', ...add())
const rocket = made.model.id
check([made.model.name, made.model.file, made.model.size, made.model.shots.sides[0], made.room.has[`m:${rocket}`]],
  ['Rocket', file, 5_000_000, { at: [0, 0, 298, 318], box: [-1.4, 2.8, 3.1, 3.3], foot: [1.1, 0.9] }, [2, 0.5, 0, 0]], 'kept, and in her room at once')
await addNo({}, /mkt_home_models_(sheet|file)_key/, 'the same pictures twice')
check((await homes(U.mei)).models.map(x => [x.id, x.file]), [[rocket, file]], 'she has the file')
const seen = (await homes(U.ali)).people.find(p => p.staff === S.mei)
check([seen.models.map(x => Object.keys(x).sort()), seen.models[0].sheet, seen.room.has[`m:${rocket}`]], [[['id', 'name', 'sheet', 'shots']], sheet, [2, 0.5, 0, 0]], 'Ali sees the pictures in her room — and nothing of the file')
const reads = async (user, name, actions = VIEW) => { await as(user, actions); return one(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name]) }
check([await reads(U.ali, sheet), await reads(U.ali, file), await reads(U.josiah, file, MANAGER), await reads(U.mei, file)], [1, 0, 0, 1], 'the sheet is everybody’s; the model is hers — not a manager’s either')
check([await call('mkt_lib_unfiled', U.mei, [sheet], VIEW), await call('mkt_lib_unfiled', U.mei, [file], VIEW)], [false, false], 'both filed')
room = await call('mkt_home_save', U.mei, [{ put: { [`m:${rocket}`]: [3, 0.6, 9, 9] } }])
check(room.has[`m:${rocket}`], [3, 0.6, 7, 6], 'turned to one of eight sides, seven sizes up at most')
check((await call('mkt_home_save', U.mei, [{ put: { [`m:${rocket}`]: [3, 0.6, 2, -9] } }])).has[`m:${rocket}`], [3, 0.6, 2, -5], '…five down')
await no('mkt_home_save', U.ali, [{ base: BASE, put: { [`m:${rocket}`]: [0, 0.5] } }], /not here any more/, 'her model does not stand in his room')
await call('mkt_home_save', U.mei, [{ off: [`m:${rocket}`] }])
check([(await homes(U.ali)).people.find(p => p.staff === S.mei).models, (await homes(U.mei)).models.length], [[], 1], 'put away: nobody is sent it, she still has it')
await call('mkt_home_save', U.mei, [{ put: { [`m:${rocket}`]: [3, 0.6] } }])
await no('mkt_home_model_drop', U.ali, [rocket], /not here any more/, 'nobody deletes hers')
room = await call('mkt_home_model_drop', U.mei, [rocket])
check([room.has[`m:${rocket}`], room.wall, (await homes(U.mei)).models, await there(sheet), await there(file)], [undefined, 'sky', [], 0, 0], 'deleted: out of the room and the bucket')
await no('mkt_home_model_drop', U.mei, [rocket], /not here any more/, 'twice: once')

// ── Hearts ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const thread = async (user = U.ali, actions = VIEW) => (await call('mkt_chat_thread', user, ['lobby', null], actions)).messages
const liked = await call('mkt_home_like', U.ali, [S.mei, true])
check([liked.liked, liked.likes, liked.said.body, liked.said.data, liked.said.first], [true, 1, 'likes Mei\'s home', { liked: S.mei }, 'Ali'], 'a heart, and the chat hears of it')
check([(await homes(U.ali)).people.find(p => p.staff === S.mei).liked, (await homes(U.siti)).people.find(p => p.staff === S.mei).liked, (await homes(U.mei)).me.likes], [true, false, 1], 'his, not Siti’s; Mei has one')
check((await call('mkt_home_like', U.ali, [S.mei, true])).said, null, 'pressed twice: one heart, said once')
check((await call('mkt_home_like', U.ali, [S.mei, false])).likes, 0, 'taken back')
check([(await call('mkt_home_like', U.ali, [S.mei, true])).said, (await thread()).filter(x => x.data?.liked).length], [null, 1], 'and given again the same day: not said again')
await no('mkt_home_like', U.mei, [S.mei, true], /a colleague's home/, 'not one’s own')
await no('mkt_home_like', U.mei, [S.kai, true], /a colleague's home/, 'nobody without a home')
check((await call('mkt_home_like', U.boss, [S.mei, true])).said, null, 'the shared login gives a heart; it is nobody in the chat')
check((await homes(U.boss)).me, { staff: null, first: null, room: null, cups: {}, likes: 0 }, '…and has a home without trophies')

// ── What goes to the chat by itself ─────────────────────────────────────────────────────────────────────────────────
const say = (user, what) => call('mkt_home_say', user, [what])
const sayNo = (user, what, re, words) => no('mkt_home_say', user, [what], re, words)
check([(await say(U.mei, { stick: 'cheer', pet: 'snake', more: 1 })).data, (await thread()).at(-1).body], [{ stick: 'cheer', pet: 'snake' }, 'Yay'], 'a sticker, in words too')
await sayNo(U.mei, { stick: 'dance', pet: 'snake' }, /one of the stickers/, 'a movement that is not a sticker')
await sayNo(U.mei, { stick: 'cheer', pet: 'cat' }, /one of the stickers/, 'an animal that is not there')
const fed = await say(U.ali, { fed: S.mei, pet: 'snake', food: 'icecream' })
check([fed.body, fed.data], ['fed Mei\'s snake an ice cream', { fed: S.mei, pet: 'snake', food: 'icecream' }], 'a snack for a colleague’s buddy')
await sayNo(U.ali, { fed: S.ali, pet: 'tiger', food: 'cake' }, /a colleague's buddy/, 'one’s own is nobody’s news')
await sayNo(U.ali, { fed: S.mei, pet: 'snake', food: 'chilli' }, /a colleague's buddy/, 'something that is not a snack')
const photo = await put(U.ali, `space/${id(721)}/photo.webp`)
const shot = await say(U.ali, { photo, w: 960, h: 690, of: S.mei })
check([shot.body, shot.data], ['A photo of Mei\'s home', { photo, w: 960, h: 690, of: S.mei }], 'a photo of her home')
check([(await say(U.ali, { photo: await put(U.ali, `space/${id(722)}/photo.webp`), w: 960, h: 690 })).body, (await say(U.ali, { photo: await put(U.ali, `space/${id(723)}/photo.webp`), w: 960, h: 690, of: S.ali })).body],
  ['A photo of the park', 'A photo of my home'], 'the park; his own')
await sayNo(U.ali, { photo, w: 960, h: 690 }, /has not arrived/, 'the same photo twice')
await sayNo(U.mei, { photo: await put(U.ali, `space/${id(724)}/photo.webp`), w: 960, h: 690 }, /has not arrived/, 'somebody else’s')
await sayNo(U.ali, { photo: `space/${id(724)}/photo.webp`, w: 'wide', h: 690 }, /has not arrived/, 'without its size')
check(await call('mkt_lib_unfiled', U.ali, [photo], VIEW), false, 'a photo in the chat is filed')
await sayNo(U.boss, { stick: 'wave', pet: 'dog' }, /Only Marketing's team chats here/, 'the shared login does not speak')
await sayNo(U.mei, {}, /Write something/, 'nothing')
const words = await call('mkt_chat_send', U.siti, ['lobby', 'Cute!', null])
check([words.body, (await thread(U.mei)).at(-1)], ['Cute!', { id: words.id, from: S.siti, first: 'Siti', body: 'Cute!', project: null, data: null, at: words.at }], 'words as before, beside the rest')
check((await call('mkt_chat_list', U.mei, [], VIEW)).lobby.unread, true, 'the list of before still answers')
for (let i = 1; i < 20; i++) await say(U.mei, { stick: 'wave', pet: 'snake' })
await sayNo(U.mei, { stick: 'wave', pet: 'snake' }, /a lot at once/, 'twenty a minute, no more')
check([(await say(U.siti, { stick: 'nod', pet: 'dog' })).body, (await call('mkt_chat_send', U.mei, ['lobby', 'Sorry!', null])).body], ['Okay', 'Sorry!'], 'somebody else’s, and her words, go on')
await asSystem()
await q(`UPDATE public.mkt_chat SET at = at - interval '61 seconds' WHERE sender = $1`, [S.mei])
check((await say(U.mei, { stick: 'wave', pet: 'snake' })).body, 'Hi', 'a minute later again')

// ── The trophies: this quarter's finished stages ────────────────────────────────────────────────────────────────────
await asSystem()
const sub = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const quarter = await peek1(`SELECT date_trunc('quarter', now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const plus = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
let n = 0
const project = async (title, status = 'done', type = 'other') => {
  n++
  await q(`INSERT INTO public.mkt_projects (id, track_id, kind, subsidiary_id, title, status, q_type) VALUES ($1, $2, 'quick', $3, $4, $5, $6)`, [id(800 + n), `TSK-CAR-2612-${900 + n}`, sub, title, status, type])
  return id(800 + n)
}
// Finished at noon in the office on that day.
const stage = (p, idx, name, who, { day = today, due = today, ver = 1, appr = [], status = 'done' } = {}) =>
  q(`INSERT INTO public.mkt_stages (project_id, idx, name, dept, mode, owner_staff, sla, due_on, status, ver, appr, done_at)
     VALUES ($1, $2, $3, '', 'person', $4, 1, $5, $6, $7, $8::jsonb, CASE WHEN $6 = 'done' THEN ($9 || 'T04:00:00Z')::timestamptz END)`,
  [p, idx, name, who, due, status, ver, JSON.stringify(appr), day])
const YES = [{ ids: [S.josiah], rule: 'any' }]
const a = await project('CNY reels', 'active')
await stage(a, 0, 'Script', S.mei, { due: plus(today, 1), appr: YES }) // a day early, first try, words
await stage(a, 1, 'Shoot', S.ali, { appr: YES, ver: 2 }) // on the day, after changes, in Mei's task: a video
await stage(a, 2, 'Edit', S.ali) // no yes asked; the same video
await stage(a, 3, 'Script review', S.siti, { due: plus(today, -1) }) // late; a review is neither copy nor a video
await stage(a, 4, 'Post', S.ali, { status: 'todo' })
const b = await project('Raya banner', 'done', 'content')
await stage(b, 0, 'Design', S.ali, { due: null }) // no due day: nothing on time; its kind says video
const c = await project('Dropped reel', 'cancelled')
await stage(c, 0, 'Copy', S.mei)
const d = await project('Last quarter')
await stage(d, 0, 'Copy', S.mei, { day: plus(quarter, -1) })
const e = await project('First of the quarter')
await stage(e, 0, 'Idea', S.mei, { day: quarter, due: quarter })
const cups = async who => { const x = await homes(U.siti); return x.people.find(p => p.staff === who)?.cups ?? x.me.cups }
check(await cups(S.mei), { ontime: 2, early: 1, first: 1, help: 0, reel: 1, idea: 2 }, 'Mei: the script early, the idea on the first day — not the cancelled one, not last quarter’s')
check(await cups(S.ali), { ontime: 2, early: 0, first: 0, help: 2, reel: 2, idea: 0 }, 'Ali: two on the day, in Mei’s task; two videos, not three stages')
check(await cups(S.siti), { ontime: 0, early: 0, first: 0, help: 1, reel: 0, idea: 0 }, 'Siti: a review, late, in somebody else’s task')
check(await cups(S.josiah), {}, 'nothing finished: nothing')
await asSystem()
await q(`UPDATE public.mkt_projects SET deleted_at = now() WHERE id = $1`, [a])
check((await cups(S.siti)), {}, 'a task deleted takes its trophies along')

// ── What it speaks ──────────────────────────────────────────────────────────────────────────────────────────────────
const buddy = (user, patch) => call('mkt_buddy_save', user, [patch])
check((await buddy(U.mei, { set: { ...SET, lang: 'en' } })).set, { ...SET, lang: 'en' }, 'English')
check((await buddy(U.mei, { set: { ...SET, talk: 'big' } })).set, { ...SET, talk: 'big', lang: 'en' }, 'an old page that does not know it: English stays')
check((await buddy(U.mei, { set: { ...SET, lang: 'zh' } })).set.lang, 'zh', 'back to 中文')
await no('mkt_buddy_save', U.mei, [{ set: { ...SET, lang: 'ms' } }], /from the list/, 'a language they do not speak')
check((await buddy(U.siti, { set: SET })).set, SET, 'never said: nothing kept')
check(Object.keys((await homes(U.ali)).people.find(p => p.staff === S.mei).buddy).sort(), ['names', 'on', 'who'], 'a colleague reads who lives there and their names — nothing else of the choice')

m.done('validate-marketing-home')
