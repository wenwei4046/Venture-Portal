// Local PostgreSQL regression for 20270101210000 (2027-01-01 — Marketing › Product: the photos drivers take, looked at): what is new, in use and not used; Use, Don't use, Take
// down and their Undo; what is known of a home; only the customers' version of a photo is ever in use; another story in a product's place takes none of them along, and none that
// was taken down comes back by itself. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. Every delivery here is made up. No live I/O.
import { createHash } from 'node:crypto'
import { id, MANAGER, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270101210000_marketing_delivery_review.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify

// ── The migration, over what production runs ────────────────────────────────────────────────────────────────────────
const sum = f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const WAS = {
  'mkt_product_shots(jsonb, jsonb, jsonb, boolean, jsonb)': 'bf99fa8718aafaa0562d209b1cfcadd7', 'mkt_product_save(text, text, integer, jsonb)': 'dfdcafb8afbfaa9a6c7719365597d04e',
  'mkt_product_take_over()': '30dbc7808902ebc89196c40eb3cc5942', 'mkt_shell()': '2ab0a41f8e7e06e9e18dc8ee521900e1',
}
for (const [f, was] of Object.entries(WAS)) check(await sum(f), was, `${f}: as production runs it before this`)
await m.run(MIG)
const once = await Promise.all(Object.keys(WAS).map(sum))
await m.run(MIG)
check(await Promise.all(Object.keys(WAS).map(sum)), once, 'the same however often it runs')
check(once.filter((x, i) => x === Object.values(WAS)[i]), [], 'each of the four changed')

// ── The portal round it: the ERP's list and the POS's stories stand in, with the columns production has ─────────────
await db.exec(`
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz);
  CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz);
  CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz);
  CREATE TABLE public.erp_retail_prices (company_id integer NOT NULL DEFAULT 2, item_code text NOT NULL, model_erp_id text, on_sale boolean NOT NULL, price numeric);
  CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_erp_id text NOT NULL, model_name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT '', series smallint,
    price numeric, content jsonb NOT NULL DEFAULT '{}', media_base text, story_updated_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text);
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20) ON CONFLICT DO NOTHING;
`)
const K = { kabbin: id(9101), xammar: id(9102), told: id(9103), many: id(9104) }
for (const [name, key] of [['KABBIN', K.kabbin], ['XAMMAR', K.xammar], ['2392', K.told], ['MANY', K.many]]) {
  await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ($1, $2, $2, 'SOFA')`, [key, name])
  await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ($1, $2, true, 2990)`, [`${name}-1`, key])
}
const tellPos = async t => {
  await asSystem()
  await q(`INSERT INTO public.pos_product_stories (story_id, model_erp_id, model_name, category, series, price, content, media_base, story_updated_at) VALUES ('st-1', $1, '2392', 'SOFA', 2, 3990, $2::jsonb, 'https://pos.example/media', clock_timestamp())
           ON CONFLICT (story_id) DO UPDATE SET content = EXCLUDED.content, story_updated_at = clock_timestamp()`, [K.told, J({ hero: null, homes: [], items: [{ name: 'About', h: '', t, f: '', b1: '', b2: '', m: null, p1: null }] })])
}
await tellPos('From Selat')

const P = n => `photo-${String(n).padStart(4, '0')}`
const SOFA = { modelId: K.kabbin, modelCode: 'KABBIN', layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', specials: [] }
const other = (key, name, more = {}) => ({ ...SOFA, modelId: key, modelCode: name, ...more })
const delivery = (n, ns, more = {}) => ({ deliveryId: `do-${n}`, doNo: `2990-DO-TEST-${n}`, state: 'delivered', deliveredOn: `2026-12-${String(n).padStart(2, '0')}`, town: 'Subang Jaya', homeType: 'Condo',
  photos: ns.map((p, i) => ({ photoId: P(p), n: i + 1, mime: 'image/webp', bytes: 90_000 })), sofas: [SOFA], ...more })
let clock = Date.parse('2026-12-31T01:00:00Z')
const erp = async (...deliveries) => { await as(null, [], 'service_role'); return one(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, [J({ companyId: 2, snapshotAt: new Date(clock += 60_000).toISOString(), deliveries })]) }
const raw = n => `delivery/${P(n)}/photo.webp`
const arrive = async (...ns) => {
  for (const n of ns) {
    await asSystem()
    await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size": 90000, "mimetype": "image/webp"}')`, [raw(n)])
    await as(null, [], 'service_role')
    await one(`SELECT public.ingest_erp_delivery_photo($1, $2)`, [P(n), raw(n)])
  }
}
const D1 = delivery(1, [1, 2, 3]), D2 = delivery(2, [4, 5], { sofas: [SOFA, other(K.xammar, 'XAMMAR', { layout: '3S', parts: ['3S'], colour: 'Grey' })] }), D3 = delivery(3, [6], { sofas: [other('', 'NOBODY KNOWS')] }), D4 = delivery(4, [7])
await erp(D1, D2, D3, D4)
await arrive(1, 2, 3, 4, 5, 6)

const book = (tab = 'new', key = null, from = 0, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_delivery_book($1, $2, $3)`, [tab, key, from]))
const read = key => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product('2990', $1)`, [key]))
const save = async (key, patch, { user = U.mei } = {}) => { const d = await read(key); await as(user, STAFF); return one(`SELECT public.mkt_product_save('2990', $1, $2, $3::jsonb)`, [key, d.rev, J({ ...patch, ...(d.pos ? { pos: d.pos.seen } : {}) })]) }
const PRESS = `SELECT public.mkt_delivery_press($1, $2, $3, $4::jsonb, $5)`
/** As the page sends it: with how the photo stood where it was pressed on. */
const press = async (n, what, key = null, home = null, user = U.mei, actions = STAFF) => {
  const seen = await peek1(`SELECT coalesce(stands, 'new') FROM public.mkt_delivery_photos WHERE photo_id = $1`, [P(n)])
  await as(user, actions)
  return one(PRESS, [P(n), what, key, home && J(home), seen])
}
/** Pressed on a page that still shows it as `seen`. */
const behind = async (n, what, key, seen, home = null) => { await as(U.ali, STAFF); return codeOf(PRESS, [P(n), what, key, home && J(home), seen]) }
const pressNo = async (n, what, key, home, pattern, what2, user = U.mei, actions = STAFF) => { await as(user, actions); await refuses(`SELECT public.mkt_delivery_press($1, $2, $3, $4::jsonb)`, [P(n), what, key, home && J(home)], pattern, what2) }
const codeOf = async (text, params) => { try { await q(text, params); return 'none' } catch (e) { return e.code } }
const F = n => id(7000 + n)
/** The customers' version of a photo, put into the bucket as the page does before it says so. */
const made = async (n, name = 'home.jpg', user = U.mei) => {
  await asSystem()
  for (const f of [name, 'small.jpg']) await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, '{"size": 1234, "mimetype": "image/jpeg"}') ON CONFLICT DO NOTHING`, [`product/${F(n)}/${f}`, user])
  return { id: F(n), path: `product/${F(n)}/${name}`, preview: `product/${F(n)}/small.jpg` }
}
const FACTS = { layout: '2A + L', shape: 'L-shape', seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', homeType: 'Condo', town: 'Subang Jaya', deliveredMonth: '2026-12', parts: ['2A(LHF)', 'L(RHF)'] }
const use = async (n, key = K.kabbin, facts = FACTS, by) => press(n, 'use', key, { ...(await made(n)), facts }, by)
const stands = async (...ns) => (await peek(`SELECT photo_id, stands, model_key, by_name, passed FROM public.mkt_delivery_photos WHERE photo_id = ANY ($1) ORDER BY photo_id`, [ns.map(P)])).map(r => [r.stands, r.model_key, r.by_name])
const homes = async key => (await read(key)).homes.map(h => [h.from ?? null, h.ok])

// ── What is new ─────────────────────────────────────────────────────────────────────────────────────────────────────
const first = await book()
check([first.n, first.photos, first.more, first.homes], [{ new: 6, use: 0, no: 0 }, [6, 4, 5, 1, 2, 3].map(P), false, {}], 'the newest delivery first, its photos in the order they were taken; one that is not here yet is not there')
check(first.deliveries.length, 3, 'a delivery none of whose photos has come is not there')
check(first.deliveries.find(d => d.id === 'do-1'), { id: 'do-1', no: '2990-DO-TEST-1', on: '2026-12-01', town: 'Subang Jaya', home: 'Condo', sofas: [SOFA],
  photos: [1, 2, 3].map(n => ({ id: P(n), n, path: raw(n), stands: null, key: null, by: null, at: null, off: false, passed: [] })) }, 'each with its whole delivery')
check([(await book('new', K.xammar)).photos, (await book('new', K.kabbin)).photos, (await book('new', K.many)).photos], [[4, 5].map(P), [4, 5, 1, 2, 3].map(P), []], 'of one product: a delivery of two models under both')
await as(U.lee, [])
await refuses(`SELECT public.mkt_delivery_book()`, [], /not open to your account/, 'Marketing’s own')
await as(U.siti, VIEW)
await refuses(`SELECT public.mkt_delivery_book('all')`, [], /New, in use or not used/, 'one of the three')
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_delivery_book()`, [], /permission denied/, 'nobody’s who is not signed in')
await refuses(`SELECT public.mkt_delivery_press('photo-0001', 'no')`, [], /permission denied/, '…nor to press')
await as(U.josiah, MANAGER)
for (const f of [`mkt_home_facts('{}')`, `mkt_home_kept('{}', '{}', true)`, `mkt_delivery_stay('[]', '[]')`, `mkt_delivery_counts()`]) await refuses(`SELECT public.${f}`, [], /permission denied/, `${f}: nobody’s to call`)
const shell = (user, actions) => as(user, actions).then(() => one(`SELECT public.mkt_shell() -> 'counts' -> 'product'`))
check([await shell(U.mei, STAFF), await shell(U.siti, VIEW)], [6, 0], 'the menu counts them for whoever may press')

// ── Use ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
await pressNo(1, 'use', K.kabbin, { ...(await made(1)), facts: FACTS }, /not open to your account/, 'Use asks Edit', U.siti, VIEW)
await pressNo(1, 'maybe', K.kabbin, null, /Use, or Don't use/, 'one of the two')
await pressNo(1, 'use', K.kabbin, null, /Use, or Don't use/, 'with its customers’ version')
await pressNo(1, 'use', K.kabbin, { id: F(1), path: raw(1) }, /is not there\. Upload it again/, 'the driver’s own file is never what customers get')
await pressNo(1, 'use', K.kabbin, { ...(await made(90, 'photo.jpg')), facts: FACTS }, /was not made for customers/, 'nor any file that was not made for them')
await pressNo(1, 'use', id(4040), await made(1), /not there any more/, 'of a product that is there')
await pressNo(99, 'use', K.kabbin, await made(1), /not there any more/, 'a photo that is')
check([(await book()).n, (await read(K.kabbin)).rev], [{ new: 6, use: 0, no: 0 }, 0], 'nothing of all that changed anything')

const used = await use(1)
check([used.n, used.stands, used.key, used.was], [{ new: 5, use: 1, no: 0 }, 'use', K.kabbin, null], 'in use')
check({ ...used.home, at: null }, { id: F(1), path: `product/${F(1)}/home.jpg`, preview: `product/${F(1)}/small.jpg`, name: 'home.jpg', size: 1234, mime: 'image/jpeg', by: 'Mei', at: null, from: P(1), facts: FACTS, area: 'Subang Jaya', lay: '2A + L', say: '', ok: true },
  'a home of its product, with what is known of it — and its town and layout for a POS that knows no more')
const kabbin = await read(K.kabbin)
check([kabbin.homes.length, kabbin.live, kabbin.told, kabbin.story, kabbin.rev, kabbin.by], [1, false, false, false, 1, 'Mei'], 'nobody wrote a story of it: it has the photo all the same, and is as published as before')
check(await stands(1), [['use', K.kabbin, 'Mei']], 'who pressed')
check((await book()).photos, [6, 4, 5, 2, 3].map(P), 'new no more')
const inUse = await book('use')
check([inUse.photos, inUse.deliveries.map(d => d.no), inUse.homes[P(1)].facts.colour, inUse.homes[P(1)].id], [[P(1)], ['2990-DO-TEST-1'], 'Sand', F(1)], 'in use: its delivery, and the home it is')
const late = J(await made(2))
await as(U.ali, STAFF)
check(await codeOf(`SELECT public.mkt_delivery_press($1, 'use', $2, $3::jsonb)`, [P(1), K.kabbin, late]), 'PT409', 'pressed by two: the second is told, as a conflict')
check([await behind(1, 'no', K.kabbin, 'new'), await stands(1)], ['PT409', [['use', K.kabbin, 'Mei']]], 'Don’t use, pressed where it read as new still: what somebody has put in use meanwhile is not taken down')
await use(2)
await use(3, K.kabbin, { ...FACTS, colour: 'Stone\n\tgrey ', leg: '  ', shape: 'round', deliveredMonth: 'December', town: '', parts: 'x', extra: 'nobody asked', layout: 'x'.repeat(200) })
const facts3 = (await read(K.kabbin)).homes[2]
check([facts3.facts, facts3.area, facts3.lay], [{ layout: 'x'.repeat(120), seatSize: '28', fabricCode: 'EZ-002', colour: 'Stone grey ', homeType: 'Condo' }, '', 'x'.repeat(120)], 'only what has a name we know and says something, on one line, as long as it may be')
check((await homes(K.kabbin)).map(h => h[0]), [1, 2, 3].map(P), 'the last one used stands last')

// ── What is known of it, put right ──────────────────────────────────────────────────────────────────────────────────
const right = await press(2, 'facts', null, { facts: { ...FACTS, colour: 'Linen', town: 'Kajang' } })
check([right.home.facts.colour, right.home.area, right.home.ok, right.home.id, right.stands], ['Linen', 'Kajang', true, F(2), 'use'], 'put right where it stands')
const none = await press(2, 'facts', null, { facts: {} })
check([none.home.facts ?? null, none.home.area, none.home.lay], [null, '', ''], 'all of it taken out')
await press(2, 'facts', null, { facts: FACTS })
await pressNo(5, 'facts', null, { facts: FACTS }, /pressed on that photo meanwhile/, 'only of one in use')

// ── Taken down, and back ────────────────────────────────────────────────────────────────────────────────────────────
const down = await press(2, 'no', K.kabbin)
check([down.n, down.stands, down.home, down.was.place, down.was.id], [{ new: 3, use: 2, no: 1 }, 'no', null, 1, F(2)], 'taken down')
check([await homes(K.kabbin), (await book('use')).photos, (await book('no')).photos], [[[P(1), true], [P(3), true]], [3, 1].map(P), [P(2)]], 'it is no home any more, and lies among those not used')
check([await behind(2, 'use', K.kabbin, 'new', down.was), await behind(2, 'new', K.kabbin, 'use'), (await stands(2))[0][0]], ['PT409', 'PT409', 'no'], 'nor is one set aside meanwhile put in use, or made new, by a page that does not know')
const back = await press(2, 'use', K.kabbin, down.was)
check([back.n, back.home.id, (await homes(K.kabbin)).map(h => h[0])], [{ new: 3, use: 3, no: 0 }, F(2), [1, 2, 3].map(P)], 'Undo: the same file, in the place it had')
const undone = await press(3, 'new', K.kabbin)
check([undone.n, undone.stands, await stands(3), (await book()).photos], [{ new: 4, use: 2, no: 0 }, null, [[null, null, null]], [6, 4, 5, 3].map(P)], 'Undo of Use: as if nobody had pressed')

// ── A delivery of two models ────────────────────────────────────────────────────────────────────────────────────────
const at = await press(4, 'no', K.xammar)
check([at.n, at.stands, (await book('new', K.xammar)).photos, (await book('new', K.kabbin)).photos], [{ new: 4, use: 2, no: 0 }, null, [P(5)], [4, 5, 3].map(P)], 'Don’t use, said of one of them: new under the other still')
check((await book()).deliveries.find(d => d.id === 'do-2').photos[0].passed, [K.xammar], '…and the list of all says where it was said')
const both = await press(4, 'no', K.kabbin)
check([both.n, both.stands, await stands(4)], [{ new: 3, use: 2, no: 1 }, 'no', [['no', K.kabbin, 'Mei']]], 'said of both, it is not used')
const again = await press(4, 'new', K.kabbin)
check([again.stands, (await book('new', K.xammar)).photos, (await book('new', K.kabbin)).photos], [null, [P(5)], [4, 5, 3].map(P)], 'Undo takes back the last of the two alone')
await use(5, K.xammar, { ...FACTS, layout: '3S' })
check([(await book('new', K.kabbin)).photos, (await homes(K.xammar))], [[4, 3].map(P), [[P(5), true]]], 'Use is of the photo itself: it is new under neither')
// One the ERP gave no model for.
await press(6, 'no', '')
check([(await stands(6)), (await book('no')).photos], [[['no', null, 'Mei']], [P(6)]], 'not used, of a model nobody knows')
await use(6, K.xammar)
check([await stands(6), (await homes(K.xammar)).length], [[['use', K.xammar, 'Mei']], 2], 'found back, and put with the product somebody picked')

// ── The product's own page ──────────────────────────────────────────────────────────────────────────────────────────
const sent = h => ({ id: h.id, path: h.path, preview: h.preview, name: h.name, area: h.area, lay: h.lay, say: h.say, ok: h.ok })
let doc = await read(K.kabbin)
doc = await save(K.kabbin, { homes: [...doc.homes].reverse().map(sent) })
check(doc.homes.map(h => [h.from, h.facts.colour, h.ok]), [[P(2), 'Sand', true], [P(1), 'Sand', true]], 'put in another order there: what it is made of and what is known of it stay')
doc = await save(K.kabbin, { homes: doc.homes.map(h => ({ ...sent(h), ...(h.from === P(1) ? { facts: { ...h.facts, colour: 'Oat' } } : {}) })) })
check(doc.homes.map(h => h.facts.colour), ['Sand', 'Oat'], 'written on there: of that one')
const own = await made(20)
doc = await save(K.kabbin, { homes: [...doc.homes.map(sent), { ...own, area: '', lay: '', say: 'So soft', ok: false }] })
doc = await save(K.kabbin, { homes: doc.homes.map(h => ({ ...sent(h), ok: true, from: h.from ?? P(3) })) })
check(doc.homes.map(h => [h.from ?? null, h.ok, h.say]), [[P(2), true, ''], [P(1), true, ''], [null, true, 'So soft']], 'one of Marketing’s own, used: no page says which delivery it is of')
check(await stands(3), [[null, null, null]], '…and the photo it named is new still')
doc = await save(K.kabbin, { homes: doc.homes.map(h => ({ ...sent(h), from: h.from ?? '' })) })
check(doc.homes.map(h => h.from ?? null), [P(2), P(1), null], 'nor does it say so without a name')
const plain = await made(21, 'living-room.jpg')
doc = await save(K.kabbin, { homes: [...doc.homes.map(sent), { ...plain, area: 'Klang', lay: '', say: '', ok: true }] })
check([doc.homes[3].ok, doc.homes[3].area], [false, 'Klang'], 'a file nobody made for customers is never in use, whatever is sent')
doc = await save(K.kabbin, { homes: doc.homes.filter(h => h.from !== P(1)).map(sent) })
check([await stands(1, 2), (await book()).n], [[['no', K.kabbin, 'Mei'], ['use', K.kabbin, 'Mei']], { new: 2, use: 3, no: 1 }], 'taken off there, it is taken down here')
doc = await save(K.kabbin, { homes: [{ id: F(1), ok: true }, ...doc.homes.map(sent)] })
check([await stands(1), doc.homes[0].from, doc.homes[0].facts.colour], [[['use', K.kabbin, 'Mei']], P(1), 'Oat'], 'and its Undo puts it back, with all that was known of it')
doc = await save(K.kabbin, { homes: doc.homes.map(h => ({ ...sent(h), ok: h.from !== P(1) && h.ok })) })
check(await stands(1), [['no', K.kabbin, 'Mei']], 'without its Use it is not in use')

// One photo, one product.
await press(1, 'use', K.xammar, { ...(await made(31)), facts: FACTS })
check((await homes(K.xammar)).length, 3, 'used with another product')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_product_save('2990', $1, $2, $3::jsonb)`, [K.kabbin, doc.rev, J({ homes: doc.homes.map(h => ({ ...sent(h), ok: true })) })], /in use with another product/, 'a page that stood open does not put it with two')
await press(1, 'no', K.xammar)

// ── Another story in its place ──────────────────────────────────────────────────────────────────────────────────────
await erp(delivery(10, [11, 12, 13], { sofas: [other(K.told, '2392')] }))
await arrive(11, 12, 13)
await use(11, K.told)
let told = await read(K.told)
check([told.live, told.telling !== '', told.items[0].t, told.homes.length], [true, true, 'From Selat', 1], 'a product the POS tells of: its story is ours from there on, word for word, and as published as it was')
told = await save(K.told, { items: told.items.map(x => ({ ...x, t: 'Told here' })) })
const OURS = told.telling
await use(12, K.told)
told = await save(K.told, { telling: '' })
check([told.items[0].t, told.homes.map(h => [h.from, h.ok])], ['From Selat', [[P(11), true], [P(12), true]]], 'back to the POS’s story: the photos in use stay where they are')
await press(11, 'no', K.told)
await use(13, K.told)
told = await save(K.told, { telling: OURS })
check([told.items[0].t, told.homes.map(h => [h.from, h.ok]), await stands(11)], ['Told here', [[P(12), true], [P(13), true]], [['no', K.told, 'Mei']]], 'ours again: with the photos of now — the one taken down does not come back with it')
await tellPos('From Selat, told anew')
check((await homes(K.told)).length, 2, 'nor does a newer story of the POS’s change them')
await erp(delivery(10, [11, 12, 13], { sofas: [other(K.told, '2392')] }))
check([(await homes(K.told)).length, (await stands(11))[0][0], (await book()).n.new], [2, 'no', 2], 'nor the ERP, which sends its list again')
// The day the POS reads from here, a story of the POS's takes the place of a draft of ours.
await save(K.told, { pub: false })
await asSystem()
await q(`SELECT public.mkt_product_take_over()`)
told = await read(K.told)
check([told.items[0].t, told.homes.map(h => [h.from, h.ok]), await stands(12, 13)], ['From Selat, told anew', [[P(12), true], [P(13), true]], [['use', K.told, 'Mei'], ['use', K.told, 'Mei']]], 'the switch leaves them too')
// The last one goes: nobody wrote of that product any more.
await press(5, 'no', K.xammar)
await press(6, 'no', K.xammar)
const bare = await read(K.xammar)
check([bare.homes, bare.telling, bare.told, bare.live], [[], '', false, false], 'the last one taken down: as before the first')

// ── The ERP takes one back ──────────────────────────────────────────────────────────────────────────────────────────
await erp({ ...D1, state: 'withdrawn', photos: [], sofas: [] })
const off = (await book('use')).deliveries.find(d => d.id === 'do-1')
check([off.photos.map(p => [p.id, p.off]), off.sofas.length, (await book('no')).photos.includes(P(1))], [[[P(2), true]], 1, false], 'one in use stays, and says so; the others are gone from every list')
await pressNo(3, 'use', K.kabbin, await made(3), /The ERP took that photo back/, 'one it took back is not put in use')
const gone = await press(2, 'no', K.kabbin)
check([gone.stands, (await book('use')).photos.includes(P(2)), (await book('no')).photos.includes(P(2))], ['no', false, false], 'taken down it is gone')

// ── More than a page of them ────────────────────────────────────────────────────────────────────────────────────────
await erp(delivery(20, Array.from({ length: 40 }, (_, i) => 100 + i), { sofas: [other(K.many, 'MANY')] }), delivery(21, Array.from({ length: 30 }, (_, i) => 200 + i), { sofas: [other(K.many, 'MANY')] }))
await arrive(...Array.from({ length: 40 }, (_, i) => 100 + i), ...Array.from({ length: 30 }, (_, i) => 200 + i))
const [one60, next] = [await book('new', K.many), await book('new', K.many, 60)]
check([one60.photos.length, one60.more, one60.photos[0], one60.deliveries.length, next.photos.length, next.more, new Set([...one60.photos, ...next.photos]).size], [60, true, P(200), 2, 10, false, 70], 'sixty at a time, each once')

// ── What is thrown away ─────────────────────────────────────────────────────────────────────────────────────────────
const has = name => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'marketing' AND name = $1`, [name])
await use(100, K.many)
await press(100, 'no', K.many)
check([await has(`product/${F(100)}/home.jpg`), await has(raw(100))], [1, 1], 'taken down, both files wait')
await asSystem()
await q(`UPDATE public.mkt_product_stories SET gone = (SELECT jsonb_agg(e || jsonb_build_object('off', now() - interval '61 minutes')) FROM jsonb_array_elements(gone) e) WHERE model_key = $1`, [K.many])
await q(`SELECT public.mkt_product_sweep()`)
check([await has(`product/${F(100)}/home.jpg`), await has(`product/${F(100)}/small.jpg`), await has(raw(100))], [0, 0, 1], 'an hour later what customers saw is gone, and the driver’s own photo is there still')
await use(100, K.many)
check((await homes(K.many)).length, 1, 'to be made again')
await as(U.mei, STAFF)
check((await q(`DELETE FROM public.file_objects WHERE name = $1 RETURNING name`, [`product/${F(100)}/home.jpg`])).length, 0, 'one in use is taken away by nobody')

m.done('marketing delivery review')
