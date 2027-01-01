// Local PostgreSQL regression for 20270101200000 (2027-01-01 — Marketing › Product, the photos drivers take where a 2990 sofa is delivered; docs/erp-sync/contract.md §16): what the
// ERP says of a delivery and which of its photos are wanted, a photo's file as it arrives, a delivery that is taken back, what is thrown away and when — and who may see any of
// it. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. Every delivery here is made up. No live I/O.
import { id, MANAGER, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270101200000_marketing_delivery_photos.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m

const K = { kabbin: id(9101), xammar: id(9102) }
await db.exec(`
  CREATE TABLE IF NOT EXISTS public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz);
  CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text, PRIMARY KEY (user_id, function_key, action));
  INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ('${K.kabbin}', 'KABBIN', 'KABBIN', 'SOFA'), ('${K.xammar}', 'XAMMAR', NULL, 'SOFA');
`)
// Josiah manages by the template of their title; Siti by a cell of their own; the others do not.
await q(`INSERT INTO public.permission_templates (id, name) VALUES ('${id(401)}', 'Marketing · Manager'), ('${id(402)}', 'Marketing · Staff')`)
await q(`INSERT INTO public.permission_template_grants (template_id, function_key, action) VALUES ('${id(401)}', 'marketing', 'manage'), ('${id(402)}', 'marketing', 'edit')`)
await q(`UPDATE public.titles SET template_id = CASE WHEN id = '${id(301)}' THEN '${id(401)}'::uuid ELSE '${id(402)}'::uuid END`)
await q(`INSERT INTO public.user_permission_cells VALUES ('${U.siti}', 'marketing', 'manage', 'all')`)

// ── The migration ───────────────────────────────────────────────────────────────────────────────────────────────────
const sum = f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const WAS = { 'mkt_product_sweep()': '4dcee7b2ea94de41e7bd9282341850cb' }
for (const [f, was] of Object.entries(WAS)) check(await sum(f), was, `${f}: as production runs it before this`)
await m.run(MIG)
const once = [await sum('mkt_product_sweep()'), await sum('mkt_lib_unfiled(text)')]
await m.run(MIG)
check([await sum('mkt_product_sweep()'), await sum('mkt_lib_unfiled(text)')], once, 'the same however often it runs')

// ── What the ERP says ───────────────────────────────────────────────────────────────────────────────────────────────
const P = n => `photo-${String(n).padStart(4, '0')}`
const photos = (...ns) => ns.map(n => ({ photoId: P(n), n, mime: 'image/webp', bytes: 90_000 + n }))
const SOFA = { modelId: K.kabbin, modelCode: 'KABBIN', layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', specials: [] }
const TOLD = { deliveryId: 'do-1', doNo: '2990-DO-TEST-1', state: 'delivered', deliveredOn: '2026-12-12', town: 'Subang Jaya', homeType: 'Condo', photos: photos(1, 2, 3), sofas: [SOFA] }
const BACK = { deliveryId: 'do-1', doNo: '2990-DO-TEST-1', state: 'withdrawn', deliveredOn: null, town: '', homeType: '', photos: [], sofas: [] }
const erp = () => as(null, [], 'service_role')
const send = async (at, ...deliveries) => { await erp(); return one(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, [JSON.stringify({ companyId: 2, snapshotAt: at, deliveries })]) }
const ask = async (n, path = null) => { await erp(); return one(`SELECT public.ingest_erp_delivery_photo($1, $2)`, [P(n), path]) }
const path = (n, ext = 'webp') => `delivery/${P(n)}/photo.${ext}`
/** Its file, put into the bucket as its receiver does, `days` ago. */
const put = async (name, days = 0) => {
  await asSystem()
  await q(`INSERT INTO public.file_objects (id, bucket_id, name, metadata, created_at) VALUES (gen_random_uuid(), 'marketing', $1, '{"size": 90001, "mimetype": "image/webp"}', now() - make_interval(days => $2))`, [name, days])
}
const arrive = async n => { await put(path(n)); return ask(n, path(n)) }
const files = async () => (await peek(`SELECT name FROM public.file_objects WHERE bucket_id = 'marketing' ORDER BY name`)).map(r => r.name)
const press = async (n, stands, by = U.mei, days = 0) => {
  await asSystem()
  await q(`UPDATE public.mkt_delivery_photos SET stands = $2, model_key = CASE WHEN $2 = 'use' THEN $3 END, pressed_by = $4, by_name = 'Mei', pressed_at = now() - make_interval(days => $5) WHERE photo_id = $1`, [P(n), stands, K.kabbin, by, days])
}
const state = async () => (await peek(`SELECT right(photo_id, 1)::int AS n, off_at IS NOT NULL AS off, path IS NOT NULL AS here, stands FROM public.mkt_delivery_photos WHERE delivery_id = 'do-1' ORDER BY n`))
  .map(r => `${r.n}${r.here ? ' here' : ''}${r.off ? ' off' : ''}${r.stands ? ` ${r.stands}` : ''}`)

check(await send('2026-12-12T08:00:00Z', TOLD), { want: [P(1), P(2), P(3)], stale: 0 }, 'all three are wanted, in the order the driver took them')
check((await peek(`SELECT delivery_id, do_no, state, delivered_on::text, town, home_type, sofas FROM public.mkt_deliveries`))[0],
  { delivery_id: 'do-1', do_no: '2990-DO-TEST-1', state: 'delivered', delivered_on: '2026-12-12', town: 'Subang Jaya', home_type: 'Condo', sofas: [SOFA] }, 'what was delivered, and where to')
check((await peek(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('mkt_deliveries', 'mkt_delivery_photos') AND column_name ~ 'name|phone|email|address|price|lat|lng|driver'`)).map(r => r.column_name), ['by_name'],
  'no column a customer’s name, number, address or a price could stand in; the one name is who pressed')
check([await send('2026-12-12T08:00:00Z', TOLD), await peek1(`SELECT count(*)::int FROM public.mkt_delivery_photos`), await peek1(`SELECT count(*)::int FROM public.mkt_deliveries`)], [{ want: [P(1), P(2), P(3)], stale: 0 }, 3, 1], 'the same twice is the same once')

// ── A photo arrives ─────────────────────────────────────────────────────────────────────────────────────────────────
check([await ask(1), await ask(99)], ['want', 'unknown'], 'one that is wanted, and one nobody told of')
await refuses(`SELECT public.ingest_erp_delivery_photo($1, $2)`, [P(1), path(1)], /not there/, 'a file that is not in the bucket is not noted')
await put(path(2))
await erp()
await refuses(`SELECT public.ingest_erp_delivery_photo($1, $2)`, [P(1), path(2)], /not there/, '…nor another photo’s')
await asSystem()
await q(`DELETE FROM public.file_objects WHERE name = $1`, [path(2)])
check([await arrive(1), await ask(1), await ask(1, path(1))], ['kept', 'here', 'here'], 'it is here, however often it is sent')
check((await send('2026-12-12T08:05:00Z', TOLD)).want, [P(2), P(3)], 'and is asked for no more')
await arrive(2)
await arrive(3)
check((await send('2026-12-12T08:06:00Z', TOLD)).want, [], 'nothing is wanted once all of them are here')
check((await send('2026-12-12T08:07:00Z', { ...TOLD, deliveryId: 'do-big', doNo: 'BIG', photos: [{ photoId: P(21), n: 1, mime: 'image/jpeg', bytes: 4_194_304 }, { photoId: P(22), n: 2, mime: 'image/jpeg', bytes: 4_194_305 }, { photoId: P(23), n: 4, mime: 'image/jpeg', bytes: null }] })).want,
  [P(21), P(23)], 'one over 4 MB is on the list and never asked for; one whose size nobody knows is')
check(await peek1(`SELECT count(*)::int FROM public.mkt_delivery_photos WHERE delivery_id = 'do-big'`), 3, 'all three are known')

// ── The whole list, and the newest one ──────────────────────────────────────────────────────────────────────────────
check((await send('2026-12-12T09:00:00Z', { ...TOLD, photos: photos(1, 3, 4), town: 'Puchong' })).want, [P(4)], 'a photo added later is wanted')
check([await state(), await ask(2)], [['1 here', '2 here off', '3 here', '4'], 'off'], 'one that is not on the list any more is taken off')
check(await send('2026-12-12T08:30:00Z', { ...TOLD, town: 'Kajang' }), { want: [P(4)], stale: 1 }, 'one read earlier that arrives later changes nothing, and is told what is still wanted')
check([await state(), await peek1(`SELECT town FROM public.mkt_deliveries WHERE delivery_id = 'do-1'`)], [['1 here', '2 here off', '3 here', '4'], 'Puchong'], '…nothing at all')
await send('2026-12-12T09:10:00Z', { ...TOLD, deliveryId: 'do-2', doNo: 'TWO', photos: photos(31), sofas: [] })
check([await state(), await peek1(`SELECT state FROM public.mkt_deliveries WHERE delivery_id = 'do-big'`)], [['1 here', '2 here off', '3 here', '4'], 'delivered'], 'a delivery that is not named is left alone')
check([(await send('2026-12-12T09:20:00Z', { ...TOLD, photos: photos(1, 2, 3, 4) })).want, await state()], [[P(4)], ['1 here', '2 here', '3 here', '4']], 'back on the list, its file is here still')

// ── Withdrawn ───────────────────────────────────────────────────────────────────────────────────────────────────────
await press(1, 'use')
await press(3, 'no')
const bell = async () => (await peek(`SELECT u.name AS who, n.title, n.body, n.ref_kind, n.ref_id, n.kind FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id WHERE n.data ->> 'type' = 'delivery' ORDER BY n.created_at, u.name`))
check((await send('2026-12-13T08:00:00Z', BACK)).want, [], 'of a delivery taken back nothing is wanted')
check(await state(), ['1 here off use', '2 here off', '3 here off no', '4 off'], 'all of it is off; the one in use stays in use')
check((await peek(`SELECT state, town, home_type, delivered_on::text, sofas FROM public.mkt_deliveries WHERE delivery_id = 'do-1'`))[0], { state: 'withdrawn', town: 'Subang Jaya', home_type: 'Condo', delivered_on: '2026-12-12', sofas: [SOFA] }, 'what was known of it stays, for the photo that is in use')
const told = { title: 'The ERP took back a delivery of KABBIN', body: 'Its photo is in use still', ref_kind: 'mkt_product', ref_id: `2990:${K.kabbin}`, kind: 'marketing' }
check(await bell(), [{ who: 'Sia Josiah', ...told }, { who: 'Siti', ...told }], 'Marketing’s managers are told, by their title or by a cell of their own')
await send('2026-12-13T08:05:00Z', BACK)
check((await bell()).length, 2, '…once')
check([await ask(1), await ask(4)], ['off', 'off'], 'none of it is taken in any more')
check([await send('2026-12-14T08:00:00Z', { ...BACK, deliveryId: 'do-never', doNo: 'NEVER' }), await send('2026-12-13T07:00:00Z', { ...TOLD, deliveryId: 'do-never', doNo: 'NEVER', photos: photos(41) })], [{ want: [], stale: 0 }, { want: [], stale: 1 }],
  'taken back before anybody heard of it: what was read before that is not taken in when it comes at last')

// ── What goes, and when ─────────────────────────────────────────────────────────────────────────────────────────────
await put('library/one/plan.webp', 40)
await put(`delivery/${P(77)}/photo.webp`, 2)
await put(`delivery/${P(78)}/photo.webp`, 0)
check(await files(), [path(1), path(2), path(3), path(77), path(78), 'library/one/plan.webp'], 'before')
await as(U.mei, STAFF)
await peek(`SELECT public.mkt_product_sweep()`)
check((await files()).length, 6, 'a save of somebody’s waits for none of it')
await asSystem()
await q(`SELECT public.mkt_product_sweep()`)
check(await files(), [path(1), path(2), path(3), path(78), 'library/one/plan.webp'], 'every hour: a file no photo names goes, a day after it came. What the ERP took off just now is there still')
check([(await send('2026-12-14T08:00:00Z', { ...TOLD, photos: photos(1, 2, 3) })).want, await state()], [[], ['1 here use', '2 here', '3 here no', '4 off']], 'taken back by mistake and put right the same day: not one is asked for again')
await send('2026-12-14T09:00:00Z', BACK)
await asSystem()
await q(`UPDATE public.mkt_delivery_photos SET off_at = now() - interval '25 hours' WHERE off_at IS NOT NULL`)
await q(`SELECT public.mkt_product_sweep()`)
check([await files(), await state()], [[path(1), path(78), 'library/one/plan.webp'], ['1 here off use', '2 off', '3 off no', '4 off']], '…a day later it goes, but for the one in use')
check((await send('2026-12-15T08:00:00Z', { ...TOLD, photos: photos(1, 2, 3) })).want, [P(2)], 'delivered after all: the one nobody pressed is asked for afresh, the one they did not use is not')
check((await state())[0], '1 here use', '…and the one in use stands on its delivery again')
await arrive(2)
await press(2, 'no', U.mei, 89)
await asSystem()
await q(`SELECT public.mkt_product_sweep()`)
check((await files()).includes(path(2)), true, 'not used: kept for ninety days')
await press(2, 'no', U.mei, 91)
await press(1, 'use', U.mei, 400)
await asSystem()
await q(`SELECT public.mkt_product_sweep()`)
check([await files(), (await peek(`SELECT stands, by_name, path, pressed_at < now() - interval '90 days' AS long FROM public.mkt_delivery_photos WHERE photo_id = $1`, [P(2)]))[0]],
  [[path(1), path(78), 'library/one/plan.webp'], { stands: 'no', by_name: 'Mei', path: null, long: true }], 'then its file goes and the line stays: who pressed, and when. One in use is never thrown away')
check([await ask(2), (await send('2026-12-16T08:00:00Z', { ...TOLD, photos: photos(1, 2, 3) })).want], ['here', []], '…and it is not asked for again')

// ── What is no delivery ─────────────────────────────────────────────────────────────────────────────────────────────
await erp()
const batch = over => [JSON.stringify({ companyId: 2, snapshotAt: '2026-12-20T08:00:00Z', deliveries: [TOLD], ...over })]
await refuses(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, batch({ companyId: 1 }), /company 2/, 'another company’s')
await refuses(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, batch({ snapshotAt: null }), /snapshotAt/, 'one that does not say when it was read')
await refuses(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, batch({ deliveries: [] }), /1 to 50/, 'none at all')
await refuses(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, batch({ deliveries: Array.from({ length: 51 }, (_, i) => ({ ...TOLD, deliveryId: `x-${i}` })) }), /1 to 50/, 'more than fifty')

// ── Who may see it ──────────────────────────────────────────────────────────────────────────────────────────────────
for (const [who, actions, role] of [[U.josiah, MANAGER, 'authenticated'], [null, [], 'anon']]) {
  await as(who, actions, role)
  for (const t of ['mkt_deliveries', 'mkt_delivery_photos']) await refuses(`SELECT 1 FROM public.${t}`, [], /permission denied/, `${role}: ${t} is the functions’ alone`)
  for (const f of [`ingest_erp_delivery_photos('{}'::jsonb)`, `ingest_erp_delivery_photo('photo-0001')`, `mkt_delivery_sweep()`, `mkt_delivery_tell('x', 1)`]) await refuses(`SELECT public.${f}`, [], /permission denied/, `${role} calls ${f}: refused`)
}
const seen = async (who, actions) => { await as(who, actions); return q(`SELECT name FROM public.file_objects WHERE name = $1`, [path(1)]) }
check([(await seen(U.mei, VIEW)).length, (await seen(U.lee, [])).length], [1, 0], 'a raw photo is Marketing’s to look at, and nobody else’s')
await as(U.mei, MANAGER)
await refuses(`INSERT INTO public.file_objects (id, bucket_id, name, metadata) VALUES (gen_random_uuid(), 'marketing', 'delivery/photo-0099/photo.jpg', '{"size": 1, "mimetype": "image/jpeg"}')`, [], /row-level security/, 'nobody signed in puts a file among them')
await as(U.josiah, MANAGER)
check((await q(`DELETE FROM public.file_objects WHERE name = $1 RETURNING name`, [path(1)])).length, 0, '…nor takes one away from under its photo, a manager neither')
check([await peek1(`SELECT public.mkt_lib_unfiled($1)`, [path(1)]), await peek1(`SELECT public.mkt_lib_unfiled('delivery/photo-0099/photo.jpg')`)], [false, true], 'a photo’s file is filed')
check((await peek(`SELECT t, mode, reads FROM public.audit_registered WHERE t LIKE 'mkt_deliver%' AND t <> 'mkt_deliverables' ORDER BY t`)), [{ t: 'mkt_deliveries', mode: 'none', reads: [] }, { t: 'mkt_delivery_photos', mode: 'people', reads: ['marketing'] }], 'who pressed what is kept; the ERP’s own lists are not')

m.done('marketing delivery photos')
