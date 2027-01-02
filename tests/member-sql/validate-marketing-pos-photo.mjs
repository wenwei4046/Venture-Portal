// Local PostgreSQL regression for 20270108100000 (2027-01-02 — Marketing › Product: the photo the 2990 POS's catalogue shows is put up there alone). Under test: it stands apart from the
// product's story — no draft, no Publish, another telling leaves it, nothing of it in the POS's story feed —; its Undo, its files, and what is refused; the list shows what the POS shows; and
// the ERP, which asks: held off, the whole list, nothing new, what it could not put in, one taken off, one sold no more. Marketing's migrations run in production's order
// (marketing-db.mjs), then this one, twice. Every product here is made up. No live I/O.
import { id, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270108100000_marketing_pos_photo.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify

const CHANGED = ['mkt_product_rows(uuid, text, text[], boolean)', 'mkt_product_save(text, text, integer, jsonb)', 'mkt_product_seen(jsonb)', 'mkt_product_sweep()', 'mkt_lib_unfiled(text)']
const sums = () => Promise.all(CHANGED.map(f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)))
const was = await sums()
await m.run(MIG)
const once = await sums()
await m.run(MIG)
check(await sums(), once, 'the same however often it runs')
check(CHANGED.filter((_, i) => once[i] === was[i]), [], 'each of the five changed')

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
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20), ('CAR', 'Carres', 30) ON CONFLICT DO NOTHING;
`)
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256, prices, reads_since, first_read_at) VALUES ('product-stories', repeat('0', 64), '{"series": {"1": 2990, "2": 3990, "3": 4990}, "products": {}}', now() - interval '1 day', now() - interval '1 day')
         ON CONFLICT (feed) DO UPDATE SET prices = EXCLUDED.prices, reads_since = EXCLUDED.reads_since, first_read_at = EXCLUDED.first_read_at`)
const K = { kabbin: id(9101), xammar: id(9102), lotti: id(9103) }
for (const [name, key] of [['KABBIN', K.kabbin], ['XAMMAR', K.xammar], ['LOTTI', K.lotti]]) {
  await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ($1, $2, $2, 'SOFA')`, [key, name])
  await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ($1, $2, true, 2990)`, [`${name}-1`, key])
}

const F = n => id(7000 + n)
const file = async (name, { user = U.mei, mime = 'image/jpeg', size = 1234 } = {}) => { await asSystem(); await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, $3::jsonb) ON CONFLICT DO NOTHING`, [name, user, J({ size, mimetype: mime })]) }
/** A photo sent up: its file, and the small picture beside it. */
const sent = async (n, { name = 'front.jpg', ...more } = {}) => { await file(`product/${F(n)}/${name}`, more); await file(`product/${F(n)}/small.jpg`, { user: more.user }); return { id: F(n), path: `product/${F(n)}/${name}`, preview: `product/${F(n)}/small.jpg` } }
const doc = async (key = K.kabbin, brand = '2990') => { await as(U.siti, VIEW); return one(`SELECT public.mkt_product($1, $2)`, [brand, key]) }
const list = async (brand = '2990') => { await as(U.siti, VIEW); return (await one(`SELECT public.mkt_product_list($1)`, [brand])).rows }
const SAVE = `SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`
const save = async (key, patch, brand = '2990') => { const d = await doc(key, brand); await as(U.mei, STAFF); return one(SAVE, [brand, key, d?.rev ?? 0, J(patch)]) }
const face = async (name, brand) => (await list(brand)).find(r => r.name === name)?.face?.preview ?? null
const files = async () => (await peek(`SELECT name FROM public.file_objects WHERE bucket_id = 'marketing' ORDER BY name`)).map(r => r.name)
const row = async key => (await peek(`SELECT written, published, pos_photo ->> 'id' AS photo, pos_photo_at IS NOT NULL AS said, jsonb_array_length(gone) AS gone FROM public.mkt_product_stories WHERE model_key = $1`, [key]))[0]
const told = async () => { await as(null, [], 'service_role'); return (await one(`SELECT public.pos_products_asked(NULL, '{}', true)`)).products.map(p => p.modelId) }
const small = n => `product/${F(n)}/small.jpg`

// ── It is the product's, and nothing of its story's ─────────────────────────────────────────────────────────────────
check([await face('KABBIN'), (await doc()).posPhoto, (await doc()).posPhotoAt], [null, null, null], 'nobody said anything of it yet')
const first = await save(K.kabbin, { posPhoto: { ...(await sent(1)), name: 'KABBIN.jpg' } })
check([first.posPhoto.id, first.posPhoto.path, first.posPhoto.name, first.posPhoto.mime, first.rev], [F(1), `product/${F(1)}/front.jpg`, 'KABBIN.jpg', 'image/jpeg', 1], 'put up, as a photo of a story is kept')
check([await face('KABBIN'), await face('XAMMAR')], [small(1), null], 'in the list it is its picture')
check(await row(K.kabbin), { written: false, published: null, photo: F(1), said: true, gone: 0 }, 'no story is begun by it')
const line = (await list()).find(r => r.name === 'KABBIN')
check([line.told, line.live, first.photos, first.telling, await told()], [false, false, [], '', []], '…no draft, nothing to publish, and its POS hears of no story')
const story = [{ id: 'a', name: 'About', t: 'Made to be sat in.', m: F(2) }]
await save(K.kabbin, { photos: [await sent(2, { name: 'room.jpg' })], hero: F(2), items: story, pub: true })
const both = await doc()
check([both.posPhoto.id, both.hero, both.photos.map(p => p.id), await face('KABBIN')], [F(1), F(2), [F(2)], small(1)], 'its story has photos of its own; in the list it stays the one its POS shows')
await asSystem()
await q(`UPDATE public.mkt_product_stories SET typed_at = NULL, updated_at = now() - interval '1 hour'`)
await as(null, [], 'service_role')
const answer = J(await one(`SELECT public.pos_products_asked(NULL, '{}', true)`))
check([answer.includes(F(1)), answer.includes('posPhoto')], [false, false], 'nor is it among what the POS is told of that story')
await save(K.xammar, { photos: [await sent(3, { name: 'room.jpg' })], hero: F(3), items: [{ ...story[0], m: F(3) }] })
check(await face('XAMMAR'), null, 'a photo of its story alone is not in the POS: the list does not say it is')

// ── Changed, taken off, and the way back ────────────────────────────────────────────────────────────────────────────
const two = await save(K.kabbin, { posPhoto: await sent(4) })
check([two.posPhoto.id, (await row(K.kabbin)).gone, two.photos.map(p => p.id)], [F(4), 1, [F(2)]], 'another in its place: the one before waits an hour')
const undo = await save(K.kabbin, { posPhoto: first.posPhoto })
check([undo.posPhoto.id, undo.posPhoto.name, (await row(K.kabbin)).gone], [F(1), 'KABBIN.jpg', 1], 'Undo: the one before, by its name')
const none = await save(K.kabbin, { posPhoto: null })
check([none.posPhoto, !!none.posPhotoAt, await face('KABBIN'), (await row(K.kabbin)).gone], [null, true, null, 2], 'taken off: none, and that is said')
await save(K.kabbin, { posPhoto: first.posPhoto })
await as(U.mei, STAFF)
check(await one(`SELECT public.mkt_lib_unfiled($1)`, [`product/${F(1)}/front.jpg`]), false, 'in use, nobody takes its file away from under it')
await asSystem()
await q(`UPDATE public.mkt_product_stories SET gone = (SELECT jsonb_agg(e || '{"off": "2026-01-01T00:00:00Z"}'::jsonb) FROM jsonb_array_elements(gone) e) WHERE model_key = $1`, [K.kabbin])
await q(`SELECT public.mkt_product_sweep()`)
check((await files()).filter(n => n.includes(F(4)) || n.includes(F(1))), [`product/${F(1)}/front.jpg`, small(1)], 'an hour on the files of the other one go, and never those in use')
const telling = (await doc()).telling
await save(K.kabbin, { rows: [{ id: 'size', name: 'Size', v: '2.4 m' }] })
await asSystem()
await q(`UPDATE public.mkt_product_stories SET kept = jsonb_build_array(jsonb_build_object('id', $2::text, 'at', now(), 'by', 'Mei', 'story', '{"items": [{"id": "b", "name": "Background", "t": "Another one."}], "secs": null}'::jsonb, 'photos', '[]'::jsonb, 'hero', NULL, 'homes', '[]'::jsonb, 'homesOn', true, 'seen', NULL)) WHERE model_key = $1`, [K.kabbin, id(8001)])
const other = await save(K.kabbin, { telling: id(8001) })
check([other.telling, other.items.map(x => x.name), other.photos, other.posPhoto.id], [id(8001), ['Background'], [], F(1)], 'another telling in its place leaves it')
check((await save(K.kabbin, { telling })).posPhoto.id, F(1), '…and so does the way back')

// ── What is not taken ───────────────────────────────────────────────────────────────────────────────────────────────
const no = async (photo, words, user = U.mei, actions = STAFF) => { const { rev } = await doc(); await as(user, actions); await refuses(SAVE, ['2990', K.kabbin, rev, J({ posPhoto: photo })], words, String(words)) }
await no(await sent(5, { name: 'clip.mp4', mime: 'video/mp4' }), /A JPG, PNG or WebP of 4 MB at the most/)
await no(await sent(6, { name: 'move.gif', mime: 'image/gif' }), /A JPG, PNG or WebP/)
await no(await sent(7, { size: 4194305 }), /A JPG, PNG or WebP of 4 MB/)
await no(await sent(8, { user: U.ali }), /That photo is not there\. Upload it again/)
await no({ id: F(2), path: `product/${F(2)}/room.jpg` }, /That photo is not there/)
await no({ id: F(99), path: `product/${F(99)}/front.jpg` }, /That photo is not there/)
await no(await sent(9), /not open to your account/, U.siti, VIEW)
check((await doc()).posPhoto.id, F(1), 'it stands as it did')

// ── A brand whose list is typed here ────────────────────────────────────────────────────────────────────────────────
const sofa = id(9201)
await as(U.mei, STAFF)
await q(SAVE, ['CAR', sofa, 0, J({ name: 'Made up 1', kind: 'SOFA' })])
await save(sofa, { photos: [await sent(11, { name: 'room.jpg' })], hero: F(11) }, 'CAR')
check(await face('Made up 1', 'CAR'), small(11), 'it has no POS: its story’s photo is its picture')
check([(await save(sofa, { posPhoto: await sent(12) }, 'CAR')).posPhotoIs ?? null, await face('Made up 1', 'CAR')], [null, small(12)], '…until it has one of its own')

// ── The ERP asks ────────────────────────────────────────────────────────────────────────────────────────────────────
const ask = async (have = null, not = []) => { await as(null, [], 'service_role'); return one(`SELECT public.erp_pos_photos_asked($1, $2)`, [have, not]) }
const at = async photo => { await as(null, [], 'service_role'); return one(`SELECT public.erp_pos_photo_file($1)`, [photo]) }
const is = async (key = K.kabbin) => { const x = (await doc(key)).posPhotoIs; return x && [x.in, x.quiet] }
check([await ask(), await at(F(1)), await is()], [{ off: true }, null, null], 'held off: it is told nothing, and the page says nothing of it')
await asSystem()
await q(`UPDATE public.mkt_pos_photos_feed SET open_since = now()`)
check(await is(), [false, true], 'from then on the page says where it is: it has never asked')
await save(K.lotti, { posPhoto: await sent(13) })
const a = await ask()
check(a.photos, [{ modelId: K.kabbin, photoId: F(1), mime: 'image/jpeg', bytes: 1234 }, { modelId: K.lotti, photoId: F(13), mime: 'image/jpeg', bytes: 1234 }],
  'every product a photo was ever said of, by ids alone: no name, no path, none of a story’s, none of Carres’s')
check([await at(F(1)), await at(F(13)), await at(F(2)), await at(F(12)), await at('x')], [{ path: `product/${F(1)}/front.jpg`, mime: 'image/jpeg' }, { path: `product/${F(13)}/front.jpg`, mime: 'image/jpeg' }, null, null, null], 'its file, while a product has it — no other photo of Marketing’s')
check([await is(), (await ask()).version], [[false, false], a.version], 'told, and not said to be there yet')
check([await ask(a.version), await is(), await is(K.lotti)], [{ version: a.version, same: true }, [true, false], [true, false]], 'it has put them in: nothing newer')
const since = (await doc()).posPhotoIs.at
await ask(a.version)
check((await doc()).posPhotoIs.at, since, 'since when stays')

await save(K.kabbin, { posPhoto: await sent(14) })
await save(K.lotti, { posPhoto: null })
check([await is(), await is(K.lotti)], [[false, false], [false, false]], 'changed here: on its way')
const b = await ask(a.version)
check(b.photos.map(p => [p.modelId, p.photoId]), [[K.kabbin, F(14)], [K.lotti, null]], 'the whole list again; one taken off is said to have none')
const c = await ask(b.version, [K.kabbin])
check([c.same ?? false, c.photos.length, await is(), await is(K.lotti)], [false, 2, [false, false], [true, false]], 'one it could not put in: the list comes again, and only that one is still on its way')
check([(await ask(b.version)).same, await is()], [true, [true, false]], '…until it is')
check((await peek(`SELECT status, message FROM public.erp_sync_events WHERE doc_no = 'product-photos' ORDER BY id`)).map(e => `${e.status}: ${e.message}`),
  ['applied: 2 product photos told to the ERP', 'applied: 2 product photos told to the ERP'], 'noted when there is something to tell, not each time it asks')
await asSystem()
await q(`UPDATE public.mkt_pos_photos_feed SET read_at = now() - interval '6 minutes'`)
check(await is(), [true, true], 'it has not asked for a while')
await ask(b.version)
check(await is(), [true, false], '…and now it has')

// ── One the ERP took off its list ───────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q(`UPDATE public.erp_product_models SET removed_at = now() WHERE erp_id = ANY ($1::uuid[])`, [[K.lotti, K.xammar]])
check([(await ask()).photos.map(p => p.modelId), (await list()).map(r => r.name)], [[K.kabbin], ['KABBIN', 'XAMMAR']], 'is told of no more, and a photo alone does not keep it in the list: words written of it do')
await asSystem()
await q(`UPDATE public.erp_product_models SET removed_at = NULL WHERE erp_id = $1`, [K.lotti])
check([(await ask()).photos.map(p => [p.modelId, p.photoId]), (await list()).map(r => r.name)], [[[K.kabbin, F(14)], [K.lotti, null]], ['KABBIN', 'LOTTI', 'XAMMAR']], 'back on it, as it stood')

// ── One typed here, deleted for good ────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q(`UPDATE public.mkt_product_stories SET deleted_at = now() - interval '31 days' WHERE model_key = $1`, [sofa])
await q(`SELECT public.mkt_product_sweep()`)
check((await files()).filter(n => n.includes(F(12))), [], 'takes its photo along')

// ── Whose it is to ask ──────────────────────────────────────────────────────────────────────────────────────────────
for (const role of ['anon', 'authenticated']) {
  await as(role === 'anon' ? null : U.mei, STAFF, role)
  for (const fn of [`erp_pos_photos_asked()`, `erp_pos_photo_file('x')`, `mkt_pos_photo_is('{}'::jsonb)`]) await refuses(`SELECT public.${fn}`, [], /permission denied/, `${fn} is not ${role}'s`)
  await refuses(`SELECT * FROM public.mkt_pos_photos`, [], /permission denied/, `nor its table`)
  await refuses(`UPDATE public.mkt_pos_photos_feed SET open_since = now()`, [], /permission denied/, `nor its switch`)
}
m.done('marketing pos photo')
