// Local PostgreSQL regression for 20261231034000 (2026-12-31 — the user, of the Library: "file in file, like google drive can create a same. make sure ai still can read"): a folder of
// somebody's computer goes in with all the folders in it, folders go 20 deep, and what lies at the bottom is found, read by an AI and shared as what lies on top. Marketing's
// migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { id, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261231034000_marketing_library_folder_in_folder.sql'
const m = await marketingDb({ before: MIG, finance: false })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
const md5 = fn => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`])
const FNS = ['mkt_lib_folder_new(uuid,uuid,text)', 'mkt_lib_put_in(jsonb)']
check([await md5(FNS[0]), await md5(FNS[1])], ['792dd9a6239b9e13b75f62a9f2300de7', '0eed4ccc06aad16dbe83c3cb6da0ccf1'], 'it starts from production’s own')

await asSystem()
await m.run(MIG)
const once = [await md5(FNS[0]), await md5(FNS[1])]
await m.run(MIG)
check([await md5(FNS[0]), await md5(FNS[1])], once, 'run again: nothing')

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const mei = async (text, params = [], actions = STAFF) => { await as(U.mei, actions); return one(text, params) }
const no = async (user, text, params, pattern, what, actions = STAFF) => { await as(user, actions); await refuses(text, params, pattern, what) }
const folder = (name, parent = null) => mei(`SELECT public.mkt_lib_folder_new($1, $2, $3)`, [CAR, parent, name])
const MAKE = `SELECT public.mkt_lib_folders_make($1, $2, $3::jsonb)`
const make = async (ways, parent = null, sub = CAR) => (await mei(MAKE, [sub, parent, JSON.stringify(ways)])).folders
const tree = () => as(U.ali, VIEW).then(() => one(`SELECT public.mkt_lib_tree()`))
const list = ask => as(U.ali, VIEW).then(() => one(`SELECT public.mkt_lib_list($1::jsonb)`, [JSON.stringify(ask)]))
const names = r => r.files.map(f => f.name)
/** The names on the way down to each folder there is. */
const ways = async () => {
  const all = (await tree()).folders
  const way = d => (d.parent ? [...way(all.find(x => x.id === d.parent)), d.name] : [d.name])
  return all.map(d => way(d).join(' / '))
}

// ── One in another, as deep as a computer's ─────────────────────────────────────────────────────────────────────────
let deep = (await folder('Level 1')).id
const top = deep
for (let i = 2; i <= 20; i++) deep = (await folder(`Level ${i}`, deep)).id
await no(U.mei, `SELECT public.mkt_lib_folder_new($1, $2, 'Level 21')`, [CAR, deep], /20 deep at most/, 'no deeper than twenty')
const loose = await folder('Loose')
await no(U.mei, `SELECT public.mkt_lib_put_in($1::jsonb)`, [JSON.stringify([{ id: loose.id, folder: deep }])], /20 deep at most/, 'nor by moving one there')
await mei(`SELECT public.mkt_lib_put_in($1::jsonb)`, [JSON.stringify([{ id: loose.id, folder: await peek1(`SELECT parent_id FROM public.mkt_lib_folders WHERE id = $1`, [deep]) }])])
check((await ways()).filter(w => w.endsWith('/ Loose'))[0].split(' / ').length, 20, 'beside the last one it may stand')

// ── A folder of a computer, with those in it ────────────────────────────────────────────────────────────────────────
const SOFA = [['Sofa 2026'], ['Sofa 2026', 'Makoto'], ['Sofa 2026', 'Makoto', 'Clay'], ['Sofa 2026', 'Makoto', 'Oak'], ['Sofa 2026', '  Price   lists ']]
const made = await make(SOFA)
check(made.map(d => d.name), ['Sofa 2026', 'Makoto', 'Clay', 'Oak', 'Price lists'], 'each in the order it was asked, its name tidied')
check(made.map(d => d.parent), [null, made[0].id, made[1].id, made[1].id, made[0].id], 'each in the one it stands in')
check((await ways()).filter(w => w.startsWith('Sofa 2026')), ['Sofa 2026', 'Sofa 2026 / Makoto', 'Sofa 2026 / Makoto / Clay', 'Sofa 2026 / Makoto / Oak', 'Sofa 2026 / Price lists'], 'and so they stand')
check(new Set(made.map(d => d.sub)).size === 1 && made[0].sub === CAR, true, 'all of them the company’s')
check((await make(SOFA)).map(d => d.id), made.map(d => d.id), 'asked once more, its answer lost: the same folders')
const more = await make([['sofa 2026'], ['sofa 2026', 'MAKOTO'], ['sofa 2026', 'MAKOTO', 'Walnut']])
check([more[0].id, more[1].id, more[2].parent], [made[0].id, made[1].id, made[1].id], 'one there by that name already is that one, however it is written; what is new goes into it')
const inIt = await make([['2027']], made[0].id)
check([inIt[0].parent, inIt[0].sub], [made[0].id, CAR], 'into a folder too — whose company it is, the folder says')
check((await make([['2028']], made[0].id, id(99)))[0].sub, CAR, 'whatever was asked')
await mei(`SELECT public.mkt_lib_gone($1::uuid[])`, [[made[2].id]])
const again = await make([['Sofa 2026'], ['Sofa 2026', 'Makoto'], ['Sofa 2026', 'Makoto', 'Clay']])
check([again[1].id, again[2].id === made[2].id], [made[1].id, false], 'one that was deleted is not it: a new one')

await no(U.mei, MAKE, [CAR, null, '[]'], /Up to 500/, 'something')
await no(U.mei, MAKE, [CAR, null, JSON.stringify(Array.from({ length: 501 }, (_, i) => [`F${i}`]))], /Up to 500/, 'and not all at once')
await no(U.mei, MAKE, [CAR, null, '[["A"],["B","C"]]'], /after the one it stands in/, 'each after the one it stands in')
await no(U.mei, MAKE, [CAR, null, '[["A"],"B"]'], /has a name/, 'by the names down to it')
await no(U.mei, MAKE, [CAR, null, JSON.stringify([['x'.repeat(61)]])], /at most 60/, 'of sixty characters')
await no(U.mei, MAKE, [CAR, deep, '[["A"]]'], /20 deep/, 'twenty deep')
await no(U.mei, MAKE, [CAR, id(99), '[["A"]]'], /folder is not there/, 'in a folder that is there')
await no(U.mei, MAKE, [id(99), null, '[["A"]]'], /company is not there/, 'or a company')
await no(U.ali, MAKE, [CAR, null, '[["A"]]'], /not open to your account/, 'Marketing · Edit alone', VIEW)
check((await ways()).some(w => w === 'A'), false, 'refused, none of them was made')
check(await peek1(`SELECT has_function_privilege('anon', 'public.mkt_lib_folders_make(uuid,uuid,jsonb)', 'EXECUTE')`), false, 'never for a stranger')
const wide = await make(Array.from({ length: 200 }, (_, i) => (i % 2 ? [`Shoot ${i - 1}`, 'Raw'] : [`Shoot ${i}`])))
check([wide.length, new Set(wide.map(d => d.id)).size, (await tree()).folders.filter(d => d.parent === null && /^Shoot /.test(d.name)).map(d => d.name).slice(0, 3)], [200, 200, ['Shoot 0', 'Shoot 2', 'Shoot 4']], 'two hundred in one go, in their order')

// ── What lies at the bottom ─────────────────────────────────────────────────────────────────────────────────────────
await as(U.mei, STAFF)
const at = `library/${id(7001)}`
for (const [name, size] of [['Velvet.webp', 5_000_000], ['preview~.webp', 20_000], ['look~.webp', 200_000]]) {
  await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, $2)`, [`${at}/${name}`, JSON.stringify({ size, mimetype: 'image/webp' })])
}
const [velvet] = await mei(`SELECT public.mkt_lib_files_new($1, $2::jsonb)`, [deep, JSON.stringify([{ name: 'Velvet', path: `${at}/Velvet.webp`, preview: `${at}/preview~.webp`, look: `${at}/look~.webp` }])])
check([velvet.known, velvet.asked, names(await list({ in: 'missing', sub: CAR })), names(await list({ in: 'missing', folder: top }))], [false, false, ['Velvet'], ['Velvet']], 'twenty deep, an AI is still to read it — and the folder on top says so')
await mei(`SELECT public.mkt_lib_ai_read($1, $2::jsonb)`, [velvet.id, JSON.stringify({ shows: 'A green velvet sofa in a loft', words: 'RM2,990' })])
check((await list({ in: 'ids', ids: [velvet.id] })).files.map(f => [f.known, f.reads.shows]), [[true, 'A green velvet sofa in a loft']], 'read as any other')
for (const words of ['green velvet', 'rm2,990', 'level 1 velvet', 'level 20 loft', 'carres level 11']) check(names(await list({ in: 'find', q: words })), ['Velvet'], `found by “${words}”`)
check(names(await list({ in: 'recent', folder: top })), ['Velvet'], 'the folder on top knows it')
const share = await mei(`SELECT public.mkt_lib_share('folder', $1, '7d', true)`, [top])
await as(null, [], 'anon')
const page = await one(`SELECT public.mkt_lib_shared($1)`, [share.code])
check(page.files.map(f => [f.name, f.in.split(' / ').length]), [['Velvet', 19]], 'a guest’s link to the folder on top opens it, by the names on the way')
await mei(`SELECT public.mkt_lib_gone($1::uuid[])`, [[top]])
check([names(await list({ in: 'find', q: 'velvet' })), (await ways()).some(w => w.startsWith('Level'))], [[], false], 'the folder on top deleted, all in it goes with it')
await mei(`SELECT public.mkt_lib_back($1::uuid[])`, [[top]])
check(names(await list({ in: 'find', q: 'velvet' })), ['Velvet'], 'and comes back')

m.done('Marketing: folders in folders')
