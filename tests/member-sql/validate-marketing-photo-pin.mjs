// Local PostgreSQL regression for 20270102030000 (2027-01-02 — Marketing › Product, what Loo asked for after the first photos): taken down, a photo is new again; deleted, it stands
// nowhere, and the ERP is not asked for it again; pinned, a home stands first wherever homes are shown. Marketing's migrations run in production's order (marketing-db.mjs), then
// this one, twice. Every delivery here is made up. No live I/O.
import { id, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270102030000_marketing_photo_pin.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify

const CHANGED = ['mkt_delivery_settle()', 'mkt_home_kept(jsonb, jsonb, boolean)', 'mkt_product_tablet(jsonb)', 'mkt_delivery_press(text, text, text, jsonb, text)', 'mkt_delivery_counts()', 'mkt_shell()',
  'mkt_delivery_book(text, text, integer)', 'mkt_delivery_edit(text, text, text)', 'mkt_delivery_leftovers(integer)', 'ingest_erp_delivery_photos(jsonb)', 'ingest_erp_delivery_photo(text, text)']
const sums = () => Promise.all(CHANGED.map(f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)))
const was = await sums()
await m.run(MIG)
const once = await sums()
await m.run(MIG)
check(await sums(), once, 'the same however often it runs')
check(CHANGED.filter((_, i) => once[i] === was[i]), [], 'each of the eleven changed')

// ── The portal round it: the ERP's list and the POS's feed stand in, with the columns production has ────────────────
await db.exec(`
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz);
  CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz);
  CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz);
  CREATE TABLE public.erp_retail_prices (company_id integer NOT NULL DEFAULT 2, item_code text NOT NULL, model_erp_id text, on_sale boolean NOT NULL, price numeric);
  CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_erp_id text NOT NULL, model_name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT '', series smallint,
    price numeric, content jsonb NOT NULL DEFAULT '{}', media_base text, story_updated_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text);
  CREATE TABLE IF NOT EXISTS public.erp_sync_events (id bigserial PRIMARY KEY, doc_no text, status text, message text, snapshot_at timestamptz);
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20) ON CONFLICT DO NOTHING;
`)
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256, prices) VALUES ('product-stories', repeat('0', 64), '{"series": {"1": 2990, "2": 3990, "3": 4990}, "products": {}}') ON CONFLICT (feed) DO UPDATE SET prices = EXCLUDED.prices`)
const K = { kabbin: id(9101), xammar: id(9102) }
for (const [name, key] of [['KABBIN', K.kabbin], ['XAMMAR', K.xammar]]) {
  await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ($1, $2, $2, 'SOFA')`, [key, name])
  await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ($1, $2, true, 2990)`, [`${name}-1`, key])
}

const P = n => `photo-${String(n).padStart(4, '0')}`
const raw = n => `delivery/${P(n)}/photo.webp`
const sofa = (key, code) => ({ modelId: key, modelCode: code, layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', specials: [] })
let clock = Date.parse('2026-12-31T01:00:00Z')
const erp = async (...list) => { await as(null, [], 'service_role'); return one(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, [J({ companyId: 2, snapshotAt: new Date(clock += 60_000).toISOString(), deliveries: list })]) }
const delivery = (n, photos, sofas) => ({ deliveryId: `do-${n}`, doNo: `2990-DO-TEST-${n}`, state: 'delivered', deliveredOn: `2026-12-0${n}`, town: 'Subang Jaya', homeType: 'Condo', photos: photos.map((p, i) => ({ photoId: P(p), n: i + 1, mime: 'image/webp', bytes: 90_000 })), sofas })
const D1 = delivery(1, [1, 2, 3, 4], [sofa(K.kabbin, 'KABBIN')]), D2 = delivery(2, [5], [sofa(K.kabbin, 'KABBIN'), sofa(K.xammar, 'XAMMAR')])
const file = async (name, user = null) => { await asSystem(); await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, '{"size": 1234, "mimetype": "image/jpeg"}') ON CONFLICT DO NOTHING`, [name, user]) }
const arrive = async n => { await file(raw(n)); await as(null, [], 'service_role'); return one(`SELECT public.ingest_erp_delivery_photo($1, $2)`, [P(n), raw(n)]) }
await erp(D1, D2)
for (const n of [1, 2, 3, 4, 5]) await arrive(n)

const F = n => id(7000 + n)
const made = async n => { for (const f of ['home.jpg', 'small.jpg']) await file(`product/${F(n)}/${f}`, U.mei); return { id: F(n), path: `product/${F(n)}/home.jpg`, preview: `product/${F(n)}/small.jpg` } }
const PRESS = `SELECT public.mkt_delivery_press($1, $2, $3, $4::jsonb, $5)`
const press = async (n, what, { key = K.kabbin, home = null, seen = null, user = U.mei } = {}) => {
  const now = seen ?? await peek1(`SELECT coalesce(stands, 'new') FROM public.mkt_delivery_photos WHERE photo_id = $1`, [P(n)])
  await as(user, STAFF)
  return one(PRESS, [P(n), what, key, home && J(home), now])
}
const code = async (n, what, seen, { key = K.kabbin, home = null, user = U.ali } = {}) => { await as(user, STAFF); try { await q(PRESS, [P(n), what, key, home && J(home), seen]); return 'none' } catch (e) { return e.code } }
/** `again`: the second time and after that — each press makes a version of its own. */
const use = async (n, key = K.kabbin, again = 0) => press(n, 'use', { key, home: { ...(await made(n + 10 * again)), facts: { layout: '2A + L' } } })
const book = async (tab = 'new', key = null) => { await as(U.siti, VIEW); const b = await one(`SELECT public.mkt_delivery_book($1, $2)`, [tab, key]); return b.photos.map(p => Number(p.slice(-1))) }
const counts = async () => { await as(U.siti, VIEW); return (await one(`SELECT public.mkt_delivery_book('new')`)).n }
const doc = async (key = K.kabbin) => { await as(U.siti, VIEW); return one(`SELECT public.mkt_product('2990', $1)`, [key]) }
const homes = async key => (await doc(key)).homes.map(h => `${h.from ? Number(h.from.slice(-1)) : 'own'}${h.pin ? ' pinned' : ''}${h.ok ? '' : ' off'}`)
const row = async n => (await peek(`SELECT stands, model_key, by_name, pressed_at IS NULL AS unpressed, gone_at IS NOT NULL AS gone, path IS NOT NULL AS here FROM public.mkt_delivery_photos WHERE photo_id = $1`, [P(n)]))[0]
const save = async (key, patch) => { const d = await doc(key); await as(U.mei, STAFF); return one(`SELECT public.mkt_product_save('2990', $1, $2, $3::jsonb)`, [key, d.rev, J(patch)]) }
const sent = (h, more = {}) => ({ id: h.id, path: h.path, preview: h.preview, area: h.area, lay: h.lay, say: h.say, ok: h.ok, facts: h.facts, ...more })

// ── Taken down, it is new again ─────────────────────────────────────────────────────────────────────────────────────
for (const n of [1, 2, 3]) await use(n)
check([await book(), await book('use'), await homes()], [[5, 4], [3, 2, 1], ['1', '2', '3']], 'three in use')
const down = await press(2, 'no')
check([down.stands, down.n, down.was.id, await book(), await book('no')], [null, { new: 3, use: 2, no: 0 }, F(2), [5, 2, 4], []], 'taken down, it stands where it came from, to be chosen again; not among those not used')
check(await row(2), { stands: null, model_key: null, by_name: null, unpressed: true, gone: false, here: true }, 'as one nobody pressed')
check([await code(2, 'no', 'use'), await code(2, 'new', 'use')], ['PT409', 'PT409'], 'a page that shows it in use still is told')
const back = await press(2, 'use', { home: down.was })
check([back.stands, back.home.id, await homes()], ['use', F(2), ['1', '2', '3']], 'its Undo: the very version, in its place')
const d = await doc()
await save(K.kabbin, { homes: d.homes.filter(h => h.from !== P(3)).map(h => sent(h)) })
check([await book(), await homes()], [[5, 3, 4], ['1', '2']], 'taken down on the product’s own page: the same')
await save(K.kabbin, { homes: d.homes.map(h => sent(h)) })
check([await book(), await homes()], [[5, 4], ['1', '2', '3']], '…and its Undo there')
await use(5, K.xammar)
await press(5, 'no', { key: K.xammar })
check([await book('new', K.xammar), await book('new', K.kabbin)], [[5], [5, 4]], 'a delivery of two models: new under both again')
check((await press(4, 'no')).stands, 'no', 'Don’t use is what it was')
check([await book('no'), await counts()], [[4], { new: 1, use: 3, no: 1 }], '…among those not used')
// One that was turned down before it was used: counted as new, it has to stand somewhere too.
const passed = async n => { await asSystem(); return (await one(`SELECT passed FROM public.mkt_delivery_photos WHERE photo_id = $1`, [P(n)])) }
await use(4, K.kabbin, 1)
await press(4, 'no')
check([await book('new', K.kabbin), await passed(4)], [[5, 4], []], 'not used once, found back, used and taken down: new under its product')
await press(4, 'no')
await use(4, K.xammar, 2)
await press(4, 'no', { key: K.xammar })
check([await book('new', K.kabbin), await passed(4)], [[5, 4], []], 'used for a product its delivery did not bring: new under the one it brought')
await press(5, 'no', { key: K.xammar })
await use(5, K.kabbin, 1)
await press(5, 'no')
check([await book('new', K.kabbin), await book('new', K.xammar)], [[5, 4], []], 'turned down for one of the two it came with, that stays so')
await press(5, 'no')
await use(5, K.kabbin, 2)
await press(5, 'new')
for (const key of [K.xammar, K.kabbin]) await press(5, 'no', { key })
check([(await row(5)).stands, (await row(5)).model_key], ['no', K.kabbin], 'Use undone, of one found back among those not used: there again')
await press(5, 'new')
await press(5, 'new', { key: K.xammar })
await press(4, 'no')
check([await book('new', K.xammar), await book('no'), await counts()], [[5], [4], { new: 1, use: 3, no: 1 }], 'as it was')

// ── Deleted ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const gone = await press(5, 'gone')
check([gone.n, await book(), await book('new', K.xammar)], [{ new: 0, use: 3, no: 1 }, [], []], 'deleted, it is new nowhere any more, under neither model')
await as(U.siti, STAFF)
check((await one(`SELECT public.mkt_shell()`)).counts.product, 0, 'nor does the menu count it')
check([await code(5, 'use', 'new', { home: { ...(await made(5)), facts: {} } }), await code(5, 'no', 'new'), await code(1, 'gone', 'use')], ['PT409', 'PT409', 'PT409'], 'a page that shows it still is told; one in use is taken down first')
await file(`product/${F(95)}/edit.jpg`, U.mei)
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_delivery_edit($1, $2, NULL)`, [P(5), `product/${F(95)}/edit.jpg`], /Somebody worked on that photo meanwhile/, 'nor does it take a change')
check([(await press(5, 'back')).n, await book()], [{ new: 1, use: 3, no: 1 }, [5]], 'Undo brings it back')
await press(4, 'gone')
check([await book('no'), (await press(4, 'back', { seen: 'no' })).stands, await book('no')], [[], 'no', [4]], 'one that was not used, the same: back among those')
await press(4, 'gone')
await press(5, 'gone')
const left = async () => { await as(null, [], 'service_role'); return (await one(`SELECT public.mkt_delivery_leftovers(200)`)).sort() }
await asSystem()
await q(`UPDATE public.file_objects SET created_at = now() - interval '2 days' WHERE name LIKE 'delivery/%'`)
check([await left(), (await row(5)).here], [[], true], 'its files wait an hour')
await asSystem()
await q(`UPDATE public.mkt_delivery_photos SET gone_at = now() - interval '61 minutes' WHERE gone_at IS NOT NULL`)
check([await left(), (await row(5)).here, (await row(4)).here], [[raw(4), raw(5)], false, false], '…then they go')
check([(await erp(D1, D2)).want, await book(), await counts()], [[], [], { new: 0, use: 3, no: 0 }], 'and the ERP, which sends its list again, is not asked for them')
await as(null, [], 'service_role')
check(await one(`SELECT public.ingest_erp_delivery_photo($1)`, [P(5)]), 'here', '…nor is it taken in, should it come all the same')

// ── Pinned ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const pinned = await press(3, 'pin', { key: '', home: { pin: true } })
check([pinned.home.pin, await homes(), await book('use')], [true, ['3 pinned', '1', '2'], [3, 2, 1]], 'pinned, it stands first')
await press(2, 'pin', { key: '', home: { pin: true } })
check(await homes(), ['3 pinned', '2 pinned', '1'], 'the next one after it')
await press(1, 'facts', { key: '', home: { facts: { layout: '3S' } } })
const now = await doc()
await save(K.kabbin, { homes: now.homes.map(h => sent(h)) })
check([await homes(), (await doc()).homes.map(h => h.facts.layout)], [['3 pinned', '2 pinned', '1'], ['2A + L', '2A + L', '3S']], 'a page that says nothing of the pin takes none away')
await save(K.kabbin, { homes: [now.homes[2], now.homes[1], now.homes[0]].map(h => sent(h, { pin: h.from === P(1) || h.from === P(2) })) })
check(await homes(), ['1 pinned', '2 pinned', '3'], 'on the product’s own page: pinned first, the rest in the order they were put in')
await press(2, 'pin', { key: '', home: { pin: false } })
check(await homes(), ['1 pinned', '2', '3'], 'not pinned any more')
check([await code(5, 'pin', 'new', { home: { pin: true } })], ['PT409'], 'only one in use can be pinned')
const off = (await doc()).homes
await save(K.kabbin, { homes: off.map(h => sent(h, h.from === P(1) ? { ok: false, pin: true } : {})) })
check([await homes(), (await doc()).homes.some(h => h.pin)], [['1 off', '2', '3'], false], 'without its Use it has no pin')
await save(K.kabbin, { homes: off.map(h => sent(h, { ok: true, pin: h.from === P(3) })) })
const taken = await press(3, 'no')
check([taken.was.pin, await homes()], [true, ['1', '2']], 'taken down with its pin')
await press(3, 'use', { home: taken.was })
check(await homes(), ['3 pinned', '1', '2'], '…its Undo has it again')

// ── What the POS is told ────────────────────────────────────────────────────────────────────────────────────────────
const ask = async () => { await as(null, [], 'service_role'); return one(`SELECT public.pos_products_asked(NULL, '{}', true)`) }
await ask()
await asSystem()
for (const h of (await doc()).homes) for (const [photo, source] of [[h.id, h.path], [`${h.id}/small`, h.preview]]) {
  await asSystem()
  await q(`INSERT INTO public.mkt_product_copies (name, model_key, photo, source, home, ready_at) VALUES (gen_random_uuid() || '.jpg', $1, $2, $3, true, now())`, [K.kabbin, photo, source])
}
await asSystem()
await q(`UPDATE public.mkt_product_stories SET typed_at = NULL, updated_at = now() - interval '1 hour'`)
const told = (await ask()).products.find(p => p.modelId === K.kabbin).story.homes
check(told.map(h => [h.no, h.id, 'pinned' in h ? h.pinned : null]), [[1, F(3), true], [2, F(1), null], [3, F(2), null]], 'the POS is told the pinned one first, and that it is')
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_delivery_press('photo-0001', 'gone')`, [], /permission denied/, 'nobody’s who is not signed in')
m.done('marketing photo pin')
