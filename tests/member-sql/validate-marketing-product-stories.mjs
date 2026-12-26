// Local PostgreSQL regression for 20261227110000 (2026-12-27 — Marketing View v2, Product): what Marketing says of each
// product. The list comes from the ERP's models (2990) or is typed here (Carres); the POS's stories are read and never
// changed, the first word written here takes over from them; photos, homes with the customer's yes, series, publishing; two
// people at once. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { createHash } from 'node:crypto'
import { id, MANAGER, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb({ until: '20261227090000' })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27).
for (const [f, md5] of [['mkt_lib_unfiled(text)', '56731a5db482813d5dfe9625bdc18262'], ['mkt_lib_uses(uuid[])', '9fa35b08c3685536cf94db62007214cb']])
  check(await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`), md5, `${f}: production’s own`)

// The ERP's catalogue and the POS's stories stand in, with the columns production has.
await q(`CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
           active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_retail_prices (company_id integer NOT NULL DEFAULT 2, item_code text NOT NULL, model_erp_id text, on_sale boolean NOT NULL, price numeric)`)
await q(`CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_erp_id text NOT NULL, model_name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT '', series smallint,
           price numeric, content jsonb NOT NULL DEFAULT '{}', media_base text, story_updated_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now())`)
await q(`INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20) ON CONFLICT DO NOTHING`)

const K = { sofa: id(9001), aria: id(9002), akka: id(9003), off: id(9004), fee: id(9005), gone: id(9006), hc: id(9007), makoto: id(9008), pillow: id(9009) }
await q(`INSERT INTO public.erp_product_models (erp_id, erp_company_id, model_code, name, category, active, allowed_options, removed_at) VALUES
  ('${K.sofa}', 2, '2392', '2392', 'SOFA', true, '{"sizes": ["24", "30"], "compartments": ["1NA", "2S", "L(LHF)"], "leg_heights": ["DEFAULT", "6\\""], "fabrics": ["WEA-01", "WEA 02", "BROWNIE", "CLOUDY", "OLD-01"], "specials": ["Latex Seat"]}', NULL),
  ('${K.aria}', 2, 'aria', 'ARIA', 'BEDFRAME', true, '{"sizes": ["K", "Q"], "divan_heights": ["4\\""], "total_heights": ["10\\""]}', NULL),
  ('${K.akka}', 2, 'AKKA-FIRM', 'AKKA-FIRM', 'MATTRESS', true, '{"sizes": ["K", "Q"], "mattress_thickness_cm": 31}', NULL),
  ('${K.off}', 2, 'VICTORIA', 'Victoria', 'BEDFRAME', false, '{}', NULL),
  ('${K.fee}', 2, 'DELIVERY', 'Delivery', 'SERVICE', true, '{}', NULL),
  ('${K.gone}', 2, 'OLDIE', 'Oldie', 'SOFA', true, '{}', now()),
  ('${K.hc}', 1, 'HOUZS ONE', 'Houzs one', 'SOFA', true, '{}', NULL),
  ('${K.makoto}', 2, 'Makoto', 'Makoto', 'SOFA', true, '{}', NULL),
  ('${K.pillow}', 2, 'NTYR MCP', 'MEMORY  CONTOUR PILLOW', 'ACCESSORY', true, '{}', NULL)`)
await q(`INSERT INTO public.erp_products (item_code, model_erp_id, removed_at) VALUES ('2392-A', '${K.sofa}', NULL), ('2392-B', '${K.sofa}', NULL), ('2392-X', '${K.sofa}', now()), ('ARIA-K', '${K.aria}', NULL), ('AKKA-K', '${K.akka}', NULL), ('MK', '${K.makoto}', NULL)`)
await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ('2392-A', '${K.sofa}', false, 2990), ('2392-B', '${K.sofa}', true, 2990), ('ARIA-K', '${K.aria}', true, 1990), ('AKKA-K', '${K.akka}', true, 990),
  ('MK', '${K.makoto}', false, 990), ('VIC', '${K.off}', true, 990), ('MCP', '${K.pillow}', true, 99)`)
await q(`INSERT INTO public.erp_fabrics (fabric_code, active, removed_at) VALUES ('WEA-01', true, NULL), ('WEA-02', true, NULL), ('WEA-03', true, NULL), ('BROWNIE-01', true, NULL), ('BROWNIE-02', true, NULL), ('BROWNIE-03', false, NULL), ('OLD-01', false, NULL)`)

/** An item of the POS's is known by its name. */
const POS = (name, n = 1) => `pos-${createHash('md5').update(name.trim().toLowerCase()).digest('hex').slice(0, 10)}-${n}`
const PIC = n => `product-stories/${id(n)}.jpg`
const TOLD = { hero: null, homes: [{ area: 'Johor Bahru', lay: 'Condo', say: 'We love it', photo: { key: PIC(8003), kind: 'image' } }], items: [
  { name: 'About', h: '', t: 'from Selat, the narrow water', f: '', b1: '', b2: '', m: { key: PIC(8001), kind: 'image' }, p1: null },
  { name: 'Recliner', h: 'Lean back', t: 'It reclines', f: 'All the way', b1: 'Upright', b2: 'Reclined', m: { key: `product-stories/${id(8002)}.mp4`, kind: 'video' }, p1: { key: PIC(8001), kind: 'image' } }] }
const POS_ROW = [`st-1`, K.sofa, '2392', 'SOFA', 2, 3990, JSON.stringify(TOLD), 'https://pos.example/media', '2026-12-22T03:00:00Z']
await q(`INSERT INTO public.pos_product_stories (story_id, model_erp_id, model_name, category, series, price, content, media_base, story_updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`, POS_ROW)
const feed = () => peek1(`SELECT md5(string_agg(t::text, '|' ORDER BY t.story_id)) FROM public.pos_product_stories t`)
const FEED = await feed()

const MIG = '20261227110000_marketing_product_stories.sql'
await asSystem()
await m.run(MIG)
await m.run(MIG)
for (const f of ['mkt_lib_unfiled(text)', 'mkt_lib_uses(uuid[])']) check((await peek(`SELECT prosrc FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`))[0].prosrc.split('mkt_product_stories').length, 2, `${f}: swapped once, however often it runs`)
check(await peek1(`SELECT count(*)::int FROM public.permission_page_tabs WHERE page = '/marketing/product' AND tab_id = 'mkt.projects'`), 1, 'its page stands on the Projects tab')
check((await peek(`SELECT t, mode FROM public.audit_registered WHERE t LIKE 'mkt_product\\_s%' OR t = 'mkt_product_names' ORDER BY t`)).map(x => `${x.t} ${x.mode}`), ['mkt_product_names all', 'mkt_product_series all', 'mkt_product_stories all'], 'its tables are in the history')
check(await peek1(`SELECT omit FROM public.audit_registered WHERE t = 'mkt_product_stories'`), ['story', 'spec', 'photos', 'homes', 'gone', 'pos_seen'], 'but not every letter typed')

for (const t of ['mkt_product_series', 'mkt_product_stories', 'mkt_product_names']) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT * FROM public.${t}`, [], /permission denied/, `${t}: nobody reads the table itself`)
}

const list = (brand = '2990', whole = false, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_product_list($1, $2)`, [brand, whole]))
const read = (key, brand = '2990', user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_product($1, $2)`, [brand, key]))
const save = (key, rev, patch, { user = U.mei, actions = STAFF, brand = '2990' } = {}) => as(user, actions).then(() => one(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, JSON.stringify(patch)]))
const saveNo = async (key, rev, patch, pattern, what, { user = U.mei, actions = STAFF, brand = '2990' } = {}) => { await as(user, actions); await refuses(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, JSON.stringify(patch)], pattern, what) }
const put = (moves, brand = '2990', user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_product_put($1, $2::jsonb)`, [brand, JSON.stringify(moves)]))
const codeOf = async (text, params) => { try { await q(text, params); return 'none' } catch (e) { return e.code } }

// ── The list ────────────────────────────────────────────────────────────────────────────────────────────────────────
const all = await list()
check([all.co.code, all.co.id === await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = '2990'`), all.feed], ['2990', true, true], '2990’s list comes by itself; which company’s files the Library opens on')
check(all.rows.map(r => r.name), ['2392', 'AKKA-FIRM', 'ARIA', 'Makoto', 'MEMORY  CONTOUR PILLOW', 'Victoria'], 'every model of the POS, no fee, none of another company’s, none taken off')
const row = (rows, key) => rows.find(r => r.key === key)
check([K.sofa, K.aria, K.off, K.makoto].map(k => row(all.rows, k).on), [true, true, false, false], 'on while the model is, and one of its SKUs is on sale')
check([row(all.rows, K.sofa).skus, row(all.rows, K.aria).code, row(all.rows, K.pillow).code], [2, null, 'NTYR MCP'], 'its SKUs that are there; a code only where it says more than the name')
check(all.series.map(s => [s.no, s.name, Number(s.price), s.from, s.rev]), [[1, '2990’s Signature', 2990, false, 1], [2, '2990’s Beyond', 3990, false, 1], [3, '2990’s Atelier', 4990, true, 1]], 'the POS’s three series')
const [SIG, BEY, ATE] = all.series.map(s => s.id)
check(all.series[1].text.startsWith('2990’s Beyond is a collection of designs that take one idea further; Be it a material'), true, 'in the owner’s own words')
check(Object.keys(all.names).sort(), ['ACCESSORY', 'BEDFRAME', 'DINING', 'FABRIC_ACCESSORY', 'MATTRESS', 'SOFA'], 'the names its items are offered, by kind')
check(all.names.SOFA.map(g => [g.name, g.items.length]), [['Introduction', 3], ['Movement', 5], ['Comfort', 3]], 'in their groups')
check(row(all.rows, K.sofa), { key: K.sofa, name: '2392', kind: 'SOFA', on: true, typed: false, skus: 2, code: null, series: BEY, price: null, rev: 0, told: true, live: true, face: { url: `https://pos.example/media/${id(8001)}.jpg` } },
  'the one the POS tells a story of: published, in its series, with its picture')
check([row(all.rows, K.aria).told, row(all.rows, K.aria).live, row(all.rows, K.aria).face, row(all.rows, K.aria).series], [false, false, null, null], 'nothing is known of the others yet')
check(/cost|margin/i.test(JSON.stringify(await list('2990', true))), false, 'no cost and no margin, whoever reads')

const car = await list('car')
check([car.feed, car.series, car.rows.length, car.rows.filter(r => r.kind === 'SOFA').length, car.rows.every(r => r.typed && r.on && !r.told)], [false, [], 23, 9, true], 'Carres: the models its visit log names, no series yet')
await as(U.siti, VIEW)
await refuses(`SELECT public.mkt_product_list('HC', false)`, [], /Pick 2990 or Carres/, 'no other company has the page')
await refuses(`SELECT public.mkt_product_list(NULL, false)`, [], /Pick 2990 or Carres/, 'nor none')
await as(U.lee, [])
await refuses(`SELECT public.mkt_product_list(NULL, false)`, [], /not open to your account/, 'Marketing’s own')
await refuses(`SELECT public.mkt_product('2990', '2392')`, [], /not open to your account/, 'a product too')
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_product_list(NULL, false)`, [], /permission denied/, 'never a stranger’s')

// ── One product, whole ──────────────────────────────────────────────────────────────────────────────────────────────
const told = await read(K.sofa)
check(told.options, { sizes: ['24', '30'], modules: 3, divan: null, total: null, thick: null, legs: ['DEFAULT', '6"'], fabrics: 5 }, 'what SKU Master knows: a series of fabrics counts its colours, one not on the list itself, one no longer sold does not')
check([told.here, told.rev, told.live, told.liveAt.slice(0, 10), told.by, told.pos.same], [false, 0, true, '2026-12-22', null, false], 'the POS’s own story, as it stands there')
check(told.items.map(x => [x.id, x.name, x.two, x.m, x.p1]), [[POS('about'), 'About', false, id(8001), null], [POS('Recliner'), 'Recliner', true, id(8002), id(8001)]], 'its items, each on its photo; two positions where it has them')
check(told.photos, [{ id: id(8001), pos: PIC(8001), url: `https://pos.example/media/${id(8001)}.jpg`, mime: 'image/jpeg' }, { id: id(8002), pos: `product-stories/${id(8002)}.mp4`, url: `https://pos.example/media/${id(8002)}.mp4`, mime: 'video/mp4' }],
  'its photos once each, at the POS’s own address')
check(told.homes.map(h => [h.id, h.area, h.lay, h.say, h.ok]), [[id(8003), 'Johor Bahru', 'Condo', 'We love it', true]], 'a home the POS sends has its owner’s yes')
check([told.rows, told.off, told.secs, told.homesOn], [null, [], null, true], 'no spec yet, the page laid out by itself')
check([(await read('2392')).key, (await read('aria')).key, (await read('Memory Contour Pillow')).key, (await read('ntyr-mcp')).key, (await read(K.aria.toUpperCase())).key], [K.sofa, K.aria, K.pillow, K.pillow, K.aria], 'found by its name or code, as anybody writes it')
check([await read('nothing like it'), await read(''), await read(K.hc), await read(K.fee), await read(K.gone), await read('Delivery')], [null, null, null, null, null, null], 'and by nothing else')
check([(await read('forte', 'CAR')).name, await read('2392', 'CAR')], ['Forte', null], 'each company its own')

// ── The first word written here takes over ──────────────────────────────────────────────────────────────────────────
const SEEN = told.pos.seen
await saveNo(K.sofa, 0, { items: [], pos: SEEN }, /not open to your account/, 'writing asks Edit', { user: U.siti, actions: VIEW })
await saveNo(K.sofa, 0, {}, /Nothing to save/, 'something to save')
await saveNo(K.sofa, 0, { pos: SEEN }, /Nothing to save/, 'which story one saw is nothing by itself')
await saveNo(K.sofa, 0, { items: told.items, pos: 'another' }, /sent a newer story/, 'written on the story as it stood: another one is refused')
await as(U.mei, STAFF)
check(await codeOf(`SELECT public.mkt_product_save('2990', $1, 0, $2::jsonb)`, [K.sofa, JSON.stringify({ items: told.items })]), 'PT409', 'as a conflict, never 40001')
await saveNo(K.sofa, 3, { off: ['legs'] }, /changed this product meanwhile/, 'on the version it was read')
await saveNo(id(4040), 0, { off: ['legs'] }, /not there any more/, 'a product that is there')
await saveNo(K.fee, 0, { off: ['legs'] }, /not there any more/, 'not a fee')
await saveNo(K.gone, 0, { off: ['legs'] }, /not there any more/, 'not one taken off the list')

// Its spec is Marketing's alone: writing it leaves the POS's story as it comes in.
const spec1 = await save(K.sofa, 0, { rows: [{ id: 'material', name: 'Material', v: ' Aniline leather ' }, { id: 'care', name: 'Care', v: '' }], off: ['legs'] })
check([spec1.rev, spec1.here, spec1.live, spec1.items.length, spec1.rows[0].v, spec1.off, spec1.by, spec1.series], [1, false, true, 2, ' Aniline leather ', ['legs'], 'Mei', BEY], 'kept as typed; the story is still the POS’s')
await q(`RESET ROLE`)
await q(`UPDATE public.pos_product_stories SET content = jsonb_set(content, '{items,0,t}', '"from Selat, told anew"'), story_updated_at = '2026-12-26T03:00:00Z'`)
const anew = await read(K.sofa)
check([anew.items[0].t, anew.pos.seen === SEEN, anew.rows[0].v], ['from Selat, told anew', false, ' Aniline leather '], 'and follows the POS, spec and all')
await saveNo(K.sofa, 1, { items: anew.items, pos: SEEN }, /sent a newer story/, 'the story one saw before is another one now')

const mine = anew.items.map(x => (x.id === POS('About') ? { ...x, h: 'A single line ', t: 'from Selat, told here' } : x))
const here = await save(K.sofa, 1, { items: [...mine, { id: 'n1', name: 'Seat', h: '', t: '', f: '', two: false, b1: '', b2: '', m: id(7777), p1: null }], pos: anew.pos.seen })
check([here.rev, here.here, here.live, here.pos.same], [2, true, true, true], 'written here from now on, published as it was')
check(here.items.map(x => [x.id, x.h, x.t, x.m]), [[POS('About'), 'A single line ', 'from Selat, told here', id(8001)], [POS('Recliner'), 'Lean back', 'It reclines', id(8002)], ['n1', '', '', null]], 'as typed; a photo that is not there is none')
check([here.photos.length, here.homes.length, here.homes[0].ok], [2, 1, true], 'with the photos and the home it had')

await q(`RESET ROLE`)
await q(`UPDATE public.pos_product_stories SET content = jsonb_set(content, '{items,0,t}', '"from Selat, told a third time"'), series = 1`)
const stands = await read(K.sofa)
check([stands.items[0].t, stands.series, stands.pos.same, row((await list()).rows, K.sofa).series], ['from Selat, told here', BEY, false, BEY], 'the feed never writes over what stands here, and says that it has another')

// Back to the POS's, and forth: nothing written is lost.
const back = await save(K.sofa, 2, { here: false })
check([back.here, back.items[0].t, back.rows[0].v, back.live, back.series], [false, 'from Selat, told a third time', ' Aniline leather ', true, SIG], 'back to the POS’s story, in the series the POS has it in')
const forth = await save(K.sofa, 3, { here: true })
check([forth.here, forth.items[0].t, forth.rev, forth.series], [true, 'from Selat, told here', 4, BEY], 'and forth again')
await saveNo(K.aria, 0, { here: false }, /The POS has no story/, 'only where it has one')
check(await peek1(`SELECT content #>> '{items,0,t}' FROM public.pos_product_stories`), 'from Selat, told a third time', 'the POS’s own table is as its feed left it')

// ── Two at once ─────────────────────────────────────────────────────────────────────────────────────────────────────
const a1 = await save(K.aria, 0, { items: [{ id: 'n1', name: 'About', t: 'A bed' }] })
check([a1.rev, a1.items[0], a1.here, a1.live], [1, { id: 'n1', name: 'About', h: '', t: 'A bed', f: '', two: false, b1: '', b2: '', m: null, p1: null }, true, false], 'one nobody wrote of: a draft')
await as(U.ali, STAFF)
check(await codeOf(`SELECT public.mkt_product_save('2990', $1, 0, $2::jsonb)`, [K.aria, JSON.stringify({ rows: [] })]), 'PT409', 'the second first word is told')
const a2 = await save(K.aria, 1, { rows: [{ id: 'frame', name: 'Frame', v: 'Solid wood' }] }, { user: U.ali })
check([a2.rev, a2.items.length, a2.by], [2, 1, 'Ali'], 'on the version as it stands: only its part changes')

// ── What a story may hold ───────────────────────────────────────────────────────────────────────────────────────────
const item = (n, more = {}) => ({ id: `x${n}`, name: 'x', t: 'x', ...more })
await saveNo(K.aria, 2, { items: Array.from({ length: 61 }, (_, i) => item(i)) }, /At most 60 items/, 'at most 60 items')
await saveNo(K.aria, 2, { items: [item(1), item(1)] }, /an id of its own/, 'each with its own id')
await saveNo(K.aria, 2, { items: [item(1, { name: 'x'.repeat(201) })] }, /at most 200 characters/, 'a name that fits')
await saveNo(K.aria, 2, { items: [item(1, { b1: 'x'.repeat(61) })] }, /a position at most 60/, 'a position that fits')
await saveNo(K.aria, 2, { items: 'x' }, /At most 60 items/, 'a list')
await saveNo(K.aria, 2, { secs: [{ id: 'x1', lay: 'round' }] }, /one of the four layouts/, 'a section of the four')
await saveNo(K.aria, 2, { rows: [{ id: 'a', name: 'x'.repeat(101), v: '' }] }, /at most 100 characters/, 'a row that fits')
await saveNo(K.aria, 2, { off: ['legs; drop'] }, /customers do not see/, 'a fact by its key')
await saveNo(K.aria, 2, { price: '12.345' }, /A price in RM/, 'a price in ringgit')
await saveNo(K.aria, 2, { series: id(5) }, /series is not there/, 'a series that is there')
await saveNo(K.aria, 2, { name: 'Aria II' }, /comes from the POS/, 'the POS’s product keeps its name')
await saveNo(K.aria, 2, { on: false }, /comes from the POS/, 'and is turned on and off there')
const laid = await save(K.aria, 2, { secs: [{ id: 'n1', lay: 'left', tint: true, hide: false }, { id: 'o1', lay: 'wide', own: 'pic', h: 'More', m: id(1) }] })
check(laid.secs, [{ id: 'n1', lay: 'left', tint: true, hide: false }, { id: 'o1', lay: 'wide', tint: false, hide: false, own: 'pic', h: 'More', t: '', m: null }], 'laid out by hand')
check((await save(K.aria, 3, { secs: null })).secs, null, 'and by itself again')

// ── Published ───────────────────────────────────────────────────────────────────────────────────────────────────────
await saveNo(K.akka, 0, { pub: true }, /Nothing is written of it yet/, 'nothing written, nothing published')
await saveNo(K.akka, 0, { pub: true, items: [{ id: 'n1', name: 'About', t: '  ' }] }, /Nothing is written of it yet/, 'spaces are nothing')
const pub = await save(K.aria, 4, { pub: true })
check([pub.live, !!pub.liveAt, row((await list()).rows, K.aria).live, row((await list()).rows, K.aria).told], [true, true, true, true], 'published')
check((await save(K.aria, 5, { pub: false })).live, false, 'and a draft again')
check((await save(K.akka, 0, { rows: [{ id: 'feel', name: 'Feel', v: 'Firm' }], pub: true })).live, true, 'a spec alone is enough')
check([(await save(K.akka, 1, { rows: [{ id: 'feel', name: 'Feel', v: '' }] })).live, row((await list()).rows, K.akka).told], [true, false], 'all of it taken out again: published, but nothing is told')

// ── Series, many at once ────────────────────────────────────────────────────────────────────────────────────────────
const moved = await put([{ key: K.aria, series: SIG }, { key: K.makoto, series: SIG }, { key: K.sofa, series: ATE }])
check(moved.map(r => [r.name, r.series]), [['2392', ATE], ['ARIA', SIG], ['Makoto', SIG]], 'each in its series, whatever is written of it')
check([row(moved, K.makoto).rev, row(moved, K.makoto).told, (await read(K.makoto)).here], [1, false, false], 'one nobody wrote of stays unwritten')
check((await put([{ key: K.makoto, series: SIG }]))[0].rev, 1, 'put there twice, it moved once')
check((await put([{ key: K.makoto, series: null }, { key: K.aria, series: null }])).map(r => r.series), [null, null], 'and in none')
await as(U.siti, VIEW)
await refuses(`SELECT public.mkt_product_put('2990', $1::jsonb)`, [JSON.stringify([{ key: K.aria, series: SIG }])], /not open to your account/, 'it asks Edit')
for (const [moves, pattern, what] of [[[], /Pick the products/, 'something to move'], [[{ key: K.fee, series: SIG }], /product is not there/, 'a product of the list'], [[{ key: 'x', series: SIG }], /product is not there/, 'by its id'],
  [[{ key: K.aria, series: id(5) }], /series is not there/, 'a series of the list']]) {
  await as(U.mei, STAFF)
  await refuses(`SELECT public.mkt_product_put('2990', $1::jsonb)`, [JSON.stringify(moves)], pattern, what)
}
// A story the POS tells keeps coming in when only its series was picked here.
await q(`RESET ROLE`)
await q(`INSERT INTO public.pos_product_stories (story_id, model_erp_id, series, price, content, media_base) VALUES ('st-2', $1, 3, 6990, $2::jsonb, 'https://pos.example/media')`, [K.makoto, JSON.stringify({ hero: { key: PIC(8001), kind: 'image' }, items: [{ name: 'About', t: 'Relax' }], homes: [] })])
const mak = await read(K.makoto)
check([mak.series, mak.items[0].t, mak.hero, mak.live, mak.here], [ATE, 'Relax', id(8001), true, false], 'in no series here as there was none there: the POS’s once it has one')
const none = (await put([{ key: K.makoto, series: null }]))[0]
check([none.series, (await read(K.makoto)).series, (await read(K.makoto)).items[0].t], [null, null, 'Relax'], 'in none, picked here: the story the POS’s all the same')
check([(await put([{ key: K.makoto, series: ATE }]))[0].price, (await read(K.sofa)).price], [6990, null], 'a design’s own price comes with the POS’s story, where its series starts from one')
// Nobody here said where it belongs: it moves with the POS, whatever else is written of it here.
await q(`RESET ROLE`)
await q(`INSERT INTO public.pos_product_stories (story_id, model_erp_id, series, price, content, media_base) VALUES ('st-3', $1, 1, 2990, $2::jsonb, 'https://pos.example/media')`,
  [K.off, JSON.stringify({ hero: null, items: [{ name: 'Seat', t: 'Soft' }, { name: 'seat ', t: 'And wide' }], homes: [] })])
let vic = await save(K.off, 0, { off: ['legs'] })
check([vic.series, vic.items.map(x => x.id)], [SIG, [POS('Seat'), POS('Seat', 2)]], 'a fact hidden here, its series still the POS’s; two items of one name are two')
await q(`RESET ROLE`)
await q(`UPDATE public.pos_product_stories SET series = 2, content = jsonb_set(content, '{items}', '[{"name": "About", "t": "New"}]' || (content -> 'items')) WHERE story_id = 'st-3'`)
vic = await read(K.off)
check([vic.series, vic.items.map(x => x.id)], [BEY, [POS('About'), POS('Seat'), POS('Seat', 2)]], 'it goes where the POS moves it; an item put before another is not taken for it')
check((await put([{ key: K.off, series: BEY }])).map(r => r.series), [BEY], 'put where it is already')
await q(`RESET ROLE`)
await q(`UPDATE public.pos_product_stories SET series = 1 WHERE story_id = 'st-3'`)
check((await read(K.off)).series, SIG, 'that is no pick of its own')
await put([{ key: K.off, series: ATE }])
vic = await read(K.off)
check([vic.series, vic.price], [ATE, null], 'picked here: another series than the POS’s')
vic = await save(K.off, vic.rev, { items: [{ ...vic.items[0], h: 'First words' }], pos: vic.pos.seen })
check([vic.series, vic.price, vic.live, vic.here], [ATE, null, true, true], 'its first word here is taken: the POS’s RM 2,990 is no price of an Atelier')
await q(`RESET ROLE`)
await q(`UPDATE public.pos_product_stories SET series = 2 WHERE story_id = 'st-3'`)
check((await save(K.off, vic.rev, { here: false })).series, ATE, 'the POS’s story again, in the series picked here')

// ── A price of its own ──────────────────────────────────────────────────────────────────────────────────────────────
let sofa = await read(K.sofa)
check([sofa.series, sofa.price, sofa.live], [ATE, null, true], 'Atelier, from its price')
await saveNo(K.sofa, sofa.rev, { price: '3990' }, /Atelier starts from RM 4,990/, 'published, never under what the series starts from')
sofa = await save(K.sofa, sofa.rev, { price: '6990' })
check(Number(sofa.price), 6990, 'its own price')
sofa = await save(K.sofa, sofa.rev, { pub: false, price: '3990' })
check([sofa.live, Number(sofa.price)], [false, 3990], 'a draft may hold any')
await saveNo(K.sofa, sofa.rev, { pub: true }, /Atelier starts from RM 4,990/, 'until it is published')
sofa = await save(K.sofa, sofa.rev, { price: '', pub: true })
check([sofa.price, sofa.live], [null, true], 'no price of its own: from the series’')

// ── Photos and homes ────────────────────────────────────────────────────────────────────────────────────────────────
const F = n => id(6000 + n)
const send = async (n, name, user, mime = 'image/jpeg', folder = `product/${F(n)}`) => {
  await q(`RESET ROLE`)
  await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, $3::jsonb)`, [`${folder}/${name}`, user, JSON.stringify({ size: 1234, mimetype: mime })])
  return `${folder}/${name}`
}
const has = name => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])
await as(U.mei, STAFF)
await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size": 9, "mimetype": "image/jpeg"}')`, [`product/${F(90)}/try.jpg`])
check(await has(`product/${F(90)}/try.jpg`), 1, 'Marketing sends its photos under product/')
await as(U.siti, VIEW)
await refuses(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size": 9, "mimetype": "image/jpeg"}')`, [`product/${F(91)}/try.jpg`], /row-level security/, 'with Edit')

const P1 = await send(1, 'front.jpg', U.mei), S1 = await send(1, 'small.jpg', U.mei), P2 = await send(2, 'side.jpg', U.mei), V3 = await send(3, 'recline.mp4', U.mei, 'video/mp4'), D4 = await send(4, 'price.pdf', U.mei, 'application/pdf'), A5 = await send(5, 'ali.jpg', U.ali)
let aria = await read(K.aria)
const keep = aria.photos
await saveNo(K.aria, aria.rev, { photos: [{ id: F(5), path: A5 }] }, /has not arrived/, 'one’s own photo, not somebody else’s')
await saveNo(K.aria, aria.rev, { photos: [{ id: F(9), path: `product/${F(9)}/x.jpg` }] }, /has not arrived/, 'one that arrived')
await saveNo(K.aria, aria.rev, { photos: [{ id: F(2), path: P1 }] }, /has not arrived/, 'under its own id')
await saveNo(K.aria, aria.rev, { photos: [{ id: 'x', path: P1 }] }, /an id of its own/, 'with one')
await saveNo(K.aria, aria.rev, { photos: [{ id: F(4), path: D4 }] }, /A photo or a video/, 'no paper')
await saveNo(K.aria, aria.rev, { photos: Array.from({ length: 81 }, () => ({ id: F(1), path: P1 })) }, /At most 80 photos/, 'at most 80')
aria = await save(K.aria, aria.rev, { photos: [...keep, { id: F(1), path: P1, preview: S1, name: '  Front   view.jpg ' }, { id: F(2), path: P2, preview: S1 }, { id: F(3), path: V3 }], hero: F(1),
  items: [{ id: 'n1', name: 'About', t: 'A bed', two: true, b1: 'Upright', b2: 'Lowered', m: F(2), p1: F(3) }] })
check(aria.photos.map(p => [p.id, p.path, p.preview ?? null, p.name, p.mime, p.size, p.by]), [[F(1), P1, S1, 'Front view.jpg', 'image/jpeg', 1234, 'Mei'], [F(2), P2, null, 'side.jpg', 'image/jpeg', 1234, 'Mei'], [F(3), V3, null, 'recline.mp4', 'video/mp4', 1234, 'Mei']],
  'each with the small picture beside it, where it has one of its own')
check([aria.hero, aria.items[0].m, aria.items[0].p1], [F(1), F(2), F(3)], 'the main one, and the ones the story shows')
check(row((await list()).rows, K.aria).face, { path: P1, preview: S1 }, 'its face is the main one, small')
await as(U.mei, STAFF)
check([await peek1(`SELECT public.mkt_lib_unfiled($1)`, [P1]), await peek1(`SELECT public.mkt_lib_unfiled($1)`, [S1]), await peek1(`SELECT public.mkt_lib_unfiled($1)`, [D4])], [false, false, true], 'filed: its sender cannot take it back')
await saveNo(K.akka, 2, { photos: [{ id: F(1), path: P1 }] }, /has not arrived/, 'nor is it another product’s')

// One taken off waits an hour, and is named nowhere.
let less = await save(K.aria, aria.rev, { photos: [aria.photos[0]] })
check([less.photos.length, less.items[0].m, less.items[0].p1, less.hero, await has(P2), await has(V3)], [1, null, null, F(1), 1, 1], 'taken off, its bytes wait')
less = await save(K.aria, less.rev, { photos: [{ id: F(2) }, aria.photos[0]], items: aria.items })
check([less.photos.map(p => p.path), less.items[0].m], [[P2, P1], F(2)], 'Undo: it stands again, the order as sent')
await q(`RESET ROLE`)
await q(`UPDATE public.mkt_product_stories SET gone = (SELECT jsonb_agg(e || jsonb_build_object('off', now() - interval '61 minutes')) FROM jsonb_array_elements(gone) e) WHERE model_key = $1`, [K.aria])
less = await save(K.aria, less.rev, { off: ['legs'] })
check([await has(V3), await has(P1), await has(P2), await peek1(`SELECT gone FROM public.mkt_product_stories WHERE model_key = $1`, [K.aria])], [0, 1, 1, []], 'an hour later its row goes, the others stay')
await saveNo(K.aria, less.rev, { photos: [{ id: F(3), path: V3 }] }, /has not arrived/, 'and it cannot be put back')

const H6 = await send(6, 'home.jpg', U.mei), H7 = await send(7, 'home.mp4', U.mei, 'video/mp4')
await saveNo(K.aria, less.rev, { homes: [{ id: F(7), path: H7, area: '' }] }, /A photo of the home/, 'a home is a photo')
await saveNo(K.aria, less.rev, { homes: [{ id: F(6), path: H6, say: 'x'.repeat(1001) }] }, /at most 1,000/, 'its words fit')
let home = await save(K.aria, less.rev, { homes: [{ id: F(6), path: H6, area: 'Kepong', lay: '3 rooms', say: 'So soft' }] })
check(home.homes.map(h => [h.id, h.path, h.area, h.ok]), [[F(6), H6, 'Kepong', false]], 'a customer’s home, without a yes until somebody ticks it')
home = await save(K.aria, home.rev, { homes: [{ ...home.homes[0], ok: true }], homesOn: false })
check([home.homes[0].ok, home.homesOn, await peek1(`SELECT public.mkt_lib_unfiled($1)`, [H6])], [true, false, false], 'agreed, and shown or not')
// The Library's: its one copy, wherever it lies there; the Library knows who uses it, and keeps it.
await q(`RESET ROLE`)
const lay = (name, parent = null) => peek1(`INSERT INTO public.mkt_lib_folders (subsidiary_id, name, color, parent_id) SELECT s.id, $1, 'oklch(0.62 0.13 55)', $2 FROM public.mkt_subsidiaries s WHERE s.code = '2990' RETURNING id`, [name, parent])
const shelf = await lay('Product photos'), box = await lay('Beds', shelf)
const L8 = await send(8, 'lib.jpg', U.ali, 'image/jpeg', `library/${F(8)}`)
const libFile = (name, path, mime, more = '') => peek1(`INSERT INTO public.mkt_lib_files (folder_id, name, path, size, mime, preview) VALUES ($1, $2, $3, 99, $4, $5) RETURNING id`, [box, name, path, mime, more || null])
const file = await libFile('Catalogue.jpg', L8, 'image/jpeg', `library/${F(8)}/small.jpg`), film = await libFile('Film.mp4', `library/${F(9)}/film.mp4`, 'video/mp4'), paper = await libFile('Prices.pdf', `library/${F(10)}/prices.pdf`, 'application/pdf')
const L8_IS = { id: F(8), lib: file, path: L8, preview: `library/${F(8)}/small.jpg`, name: 'Catalogue.jpg', size: 99, mime: 'image/jpeg' }
let lib = await save(K.aria, home.rev, { photos: [{ id: F(8), lib: file }, ...home.photos] })
check([lib.photos[0], row((await list()).rows, K.aria).face.path], [L8_IS, P1], 'one of the Library’s, its one copy')
await saveNo(K.aria, lib.rev, { photos: [{ id: F(10), lib: paper }] }, /not in the Library/, 'a photo or a film, no paper')
await saveNo(K.aria, lib.rev, { homes: [{ id: F(9), lib: film }] }, /A photo of the home/, 'no film as a home either')
lib = await save(K.aria, lib.rev, { homes: [{ id: F(11), lib: file, area: 'Ipoh', ok: true }] })
check([lib.homes.map(h => [h.path, h.area, h.ok])], [[[L8, 'Ipoh', true]]], 'a home may be one of the Library’s')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_lib_uses(ARRAY[$1]::uuid[])`, [file], /permission denied/, 'who uses it is the Library’s to say')
await asSystem()
check(await peek(`SELECT used_by, track, title, open FROM public.mkt_lib_uses(ARRAY[$1]::uuid[])`, [file]), [{ used_by: K.aria, track: 'Product 2990', title: 'ARIA', open: true }], 'the Library says which product uses it, once')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_lib_gone(ARRAY[$1]::uuid[])`, [file], /Still used in ARIA/, 'and does not delete it from under it')
await refuses(`SELECT public.mkt_lib_gone(ARRAY[$1]::uuid[])`, [shelf], /1 of these is still used/, 'nor with the folder it lies in')
await q(`RESET ROLE`)
await q(`UPDATE public.mkt_lib_folders SET trashed_at = now() WHERE id = $1`, [shelf])
check([(await read(K.aria)).photos.length, (await read(K.aria)).homes.length], [2, 0], 'not while a folder above it is deleted')
await saveNo(K.akka, 2, { photos: [{ id: F(8), lib: file }] }, /not in the Library/, 'nor from there')
await q(`RESET ROLE`)
await q(`UPDATE public.mkt_lib_folders SET trashed_at = NULL WHERE id = $1`, [shelf])
check((await read(K.aria)).photos[0], L8_IS, 'back in the Library, it stands here again')
lib = await save(K.aria, lib.rev, { photos: [], homes: [] })
await asSystem()
check([await peek(`SELECT 1 FROM public.mkt_lib_uses(ARRAY[$1]::uuid[])`, [file]), await peek1(`SELECT count(*)::int FROM public.mkt_lib_files WHERE id = $1 AND trashed_at IS NULL`, [file])], [[], 1], 'taken off the product, it stays in the Library, used by nothing')

// ── Carres: typed here ──────────────────────────────────────────────────────────────────────────────────────────────
const C = { brand: 'CAR' }, NEW = id(3001)
await saveNo(NEW, 0, { kind: 'SOFA' }, /not there any more/, 'a new one has a name', C)
await saveNo(NEW, 0, { name: 'Noah' }, /what kind of product/, 'and a kind', C)
await saveNo(NEW, 0, { name: ' ', kind: 'SOFA' }, /1 to 120 characters/, 'a name that says something', C)
await saveNo(NEW, 0, { name: 'am9055', kind: 'SOFA' }, /am9055 is on the list already/, 'once, however it is written', C)
check([(await save(id(3003), 0, { name: '沙发', kind: 'SOFA' }, C)).name, (await save(id(3004), 0, { name: '床 2', kind: 'BEDFRAME' }, C)).name, (await read('沙 发', 'CAR')).key], ['沙发', '床 2', id(3003)], 'names of any language are names')
await saveNo(id(3005), 0, { name: '沙-发', kind: 'SOFA' }, /沙-发 is on the list already/, 'once as well', C)
await as(U.mei, STAFF)
for (const k of [3003, 3004]) await one(`SELECT public.mkt_product_drop('CAR', $1, false)`, [id(k)])
let noah = await save(NEW, 0, { name: ' Noah  LSD013 ', kind: 'BEDFRAME' }, C)
check([noah.name, noah.kind, noah.on, noah.typed, noah.skus, noah.rev, noah.here, noah.pos], ['Noah LSD013', 'BEDFRAME', true, true, 0, 1, true, null], 'a model added by its name')
noah = await save(NEW, 1, { on: false, name: 'Noah', items: [{ id: 'n1', name: 'About', t: 'A bed' }], pub: true }, C)
check([noah.on, noah.name, noah.live], [false, 'Noah', true], 'turned off, renamed, told of')
await saveNo(NEW, 0, { name: 'Another', kind: 'SOFA' }, /changed this product meanwhile/, 'pressed twice, it is made once', C)
await saveNo(id(3002), 0, { name: 'New sofa', kind: 'SOFA' }, /not there any more/, '2990’s are made in the POS')
const drop = (key, b = false, brand = 'CAR', user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_product_drop($1, $2, $3)`, [brand, key, b]))
check(await drop(NEW), { key: NEW, name: 'Noah' }, 'taken off the list')
check([(await list('CAR')).rows.length, await read(NEW, 'CAR')], [23, null], 'and it is')
await saveNo(NEW, 2, { on: true }, /not there any more/, 'nothing is written on it then', C)
check((await drop(NEW, true)).name, 'Noah', 'Undo')
check((await read(NEW, 'CAR')).items[0].t, 'A bed', 'as it was')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_product_drop('2990', $1, false)`, [K.aria], /comes from the POS/, 'the POS’s are turned off there')
await refuses(`SELECT public.mkt_product_drop('CAR', $1, true)`, [NEW], /not there any more/, 'nothing to put back')
await as(U.siti, VIEW)
await refuses(`SELECT public.mkt_product_drop('CAR', $1, false)`, [NEW], /not open to your account/, 'it asks Edit')

// ── A series made here ──────────────────────────────────────────────────────────────────────────────────────────────
const ser = (sid, rev, patch, brand = 'CAR', user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_product_series_save($1, $2, $3, $4::jsonb)`, [brand, sid, rev, JSON.stringify(patch)]))
const serNo = async (sid, rev, patch, pattern, what, brand = 'CAR', user = U.mei, actions = STAFF) => { await as(user, actions); await refuses(`SELECT public.mkt_product_series_save($1, $2, $3, $4::jsonb)`, [brand, sid, rev, JSON.stringify(patch)], pattern, what) }
await serNo(id(2001), 0, { name: ' ' }, /Give this series a name/, 'a series has a name')
await serNo(id(2001), 0, { name: 'x' }, /not open to your account/, 'it asks Edit', 'CAR', U.siti, VIEW)
await serNo(id(2001), 4, { name: 'x' }, /not there any more/, 'one that was never there')
const s1 = await ser(id(2001), 0, { name: 'Weekend ' })
check([s1.name, s1.no, s1.price, s1.shade, s1.rev, s1.by], ['Weekend ', null, null, 0, 1, 'Mei'], 'made here, as typed')
const s2 = await ser(id(2002), 0, { name: 'Office', tone: 'Calm' })
check([s2.shade, s2.tone], [1, 'Calm'], 'each in the next colour')
check([(await ser(id(2001), 1, { feat: 'Slim' })).feat, (await ser(BEY, 1, { tone: 'Curious' }, '2990')).tone], ['Slim', 'Curious'], 'only what changed; the POS’s three may be written on too')
await as(U.ali, STAFF)
check(await codeOf(`SELECT public.mkt_product_series_save('CAR', $1, 1, '{"tone": "Loud"}')`, [id(2001)]), 'PT409', 'on the version it was read')
await serNo(BEY, 2, { tone: 'x' }, /not there any more/, 'each company its own')
await serNo(id(2001), 2, { text: 'x'.repeat(5001) }, /at most 5,000/, 'a description that fits')
await put([{ key: NEW, series: id(2001) }], 'CAR')
const serDrop = (sid, b = false, user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_product_series_drop($1, $2)`, [sid, b]))
check((await serDrop(id(2001))).name, 'Weekend ', 'deleted')
check([(await list('CAR')).series.map(s => s.name), (await read(NEW, 'CAR')).series], [['Office'], null], 'its products are in none')
await serDrop(id(2001), true)
check((await read(NEW, 'CAR')).series, id(2001), 'Undo: they are in it again')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_product_series_drop($1, false)`, [SIG], /it stays/, 'the POS’s three stay')
await refuses(`SELECT public.mkt_product_series_drop($1, true)`, [id(2002)], /not there any more/, 'nothing to put back')

// ── The names an item is offered ────────────────────────────────────────────────────────────────────────────────────
const name = (kind, n, on, brand = '2990', user = U.mei, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.mkt_product_name($1, $2, $3, $4)`, [brand, kind, n, on]))
check((await name('SOFA', ' Cup  holder ', true)).at(-1), { name: 'Comfort', items: ['Seat', 'Backrest', 'Armrest', 'Cup holder'] }, 'a name for every sofa, at the end')
check((await name('SOFA', 'cup HOLDER', true)).at(-1).items.length, 4, 'once')
check((await name('SOFA', 'about', false))[0].items, ['Featured', 'Background'], 'taken off')
check([(await list('2990')).names.SOFA[0].items.length, (await list('CAR')).names.SOFA[0].items.length], [2, 3], 'each company its own')
check((await name('CARPET', 'Pile', true)).map(g => g.items), [['About', 'Featured', 'Background'], ['Material', 'Pile']], 'a kind nobody listed yet starts plain')
await as(U.siti, VIEW)
await refuses(`SELECT public.mkt_product_name('2990', 'SOFA', 'x', true)`, [], /not open to your account/, 'it asks Edit')

// ── What stays shut, and what was never touched ─────────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
for (const [f, args] of [['mkt_product_word', `'x'`], ['mkt_product_lib', `'[]'`], ['mkt_product_rows', `NULL, '2990', NULL, true`], ['mkt_product_pos', 'NULL'], ['mkt_product_sweep', ''], ['mkt_product_brand', `'2990'`], ['mkt_product_file', `'{}', '[]'`], ['mkt_product_shots', `'[]', '[]', '[]', false`],
  ['mkt_product_items', `'[]', '{}'`], ['mkt_product_secs', `'[]', '{}'`], ['mkt_product_spec', `'[]'`]]) await refuses(`SELECT public.${f}(${args})`, [], /permission denied/, `${f} is nobody’s to call`)
await q(`RESET ROLE`)
await q(`DELETE FROM public.pos_product_stories WHERE story_id IN ('st-2', 'st-3')`)
await q(`UPDATE public.pos_product_stories SET content = $1::jsonb, series = 2, story_updated_at = $2`, [POS_ROW[6], POS_ROW[8]])
check(await feed(), FEED, 'the POS’s table holds what its feed brought: nothing here ever wrote in it')
check(await peek1(`SELECT count(*)::int FROM pg_proc p WHERE p.proname LIKE 'mkt\\_product\\_%' AND p.prosrc ~* '(insert into|update|delete from)\\s+(public\\.)?(pos_|erp_)'`), 0, 'no function of the page writes to the POS’s or the ERP’s tables')

m.done('validate-marketing-product-stories')
