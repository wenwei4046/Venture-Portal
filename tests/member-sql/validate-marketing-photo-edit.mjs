// Local PostgreSQL regression for 20270102010000 (2027-01-02 — Marketing › Product: a driver's photo changed by hand before its Use): what it was changed to stands for it, the
// driver's own stays; a version made of another one than stands there now is not put in use; its file is nobody's to take away, and goes with its photo. Marketing's migrations run
// in production's order (marketing-db.mjs), then this one, twice. Every delivery here is made up. No live I/O.
import { id, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270102010000_marketing_photo_edit.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify

const CHANGED = ['mkt_delivery_book(text, text, integer)', 'mkt_delivery_press(text, text, text, jsonb, text)', 'mkt_lib_unfiled(text)']
const sums = () => Promise.all(CHANGED.map(f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)))
const was = await sums()
await m.run(MIG)
const once = await sums()
await m.run(MIG)
check(await sums(), once, 'the same however often it runs')
check(once.filter((x, i) => x === was[i]), [], 'each of the three changed')

// ── The portal round it: the ERP's list stands in, with the columns production has ──────────────────────────────────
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
const KABBIN = id(9101)
await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ($1, 'KABBIN', 'KABBIN', 'SOFA')`, [KABBIN])
await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ('KABBIN-1', $1, true, 2990)`, [KABBIN])

const P = n => `photo-${String(n).padStart(4, '0')}`
const raw = n => `delivery/${P(n)}/photo.webp`
const SOFA = { modelId: KABBIN, modelCode: 'KABBIN', layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', specials: [] }
const erp = async (at, photos, state = 'delivered') => { await as(null, [], 'service_role'); return one(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, [J({ companyId: 2, snapshotAt: at, deliveries: [{
  deliveryId: 'do-1', doNo: '2990-DO-TEST-1', state, deliveredOn: '2026-12-31', town: 'Subang Jaya', homeType: 'Condo', photos: photos.map((p, i) => ({ photoId: P(p), n: i + 1, mime: 'image/webp', bytes: 90_000 })), sofas: [SOFA] }] })]) }
const file = async (name, user = null, days = 0) => {
  await asSystem()
  await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata, created_at) VALUES ('marketing', $1, $2, '{"size": 1234, "mimetype": "image/jpeg"}', now() - make_interval(days => $3))`, [name, user, days])
}
await erp('2026-12-31T01:00:00Z', [1, 2, 3])
for (const n of [1, 2, 3]) { await file(raw(n)); await as(null, [], 'service_role'); await one(`SELECT public.ingest_erp_delivery_photo($1, $2)`, [P(n), raw(n)]) }

const E = n => `product/${id(8000 + n)}/edit.jpg`
const edit = async (n, path, before = null, user = U.mei, actions = STAFF) => { await as(user, actions); await q(`SELECT public.mkt_delivery_edit($1, $2, $3)`, [P(n), path, before]) }
const code = async (text, params) => { try { await q(text, params); return 'none' } catch (e) { return e.code } }
const editNo = async (n, path, before, pattern, what, user = U.mei, actions = STAFF) => { await as(user, actions); await refuses(`SELECT public.mkt_delivery_edit($1, $2, $3)`, [P(n), path, before], pattern, what) }
const shown = async (tab = 'new') => { await as(U.siti, VIEW); return (await one(`SELECT public.mkt_delivery_book($1)`, [tab])).deliveries.flatMap(d => d.photos).map(p => [p.id, p.path, p.edit]) }
const made = async n => { for (const f of ['home.jpg', 'small.jpg']) await file(`product/${id(7000 + n)}/${f}`, U.mei); return { id: id(7000 + n), path: `product/${id(7000 + n)}/home.jpg`, preview: `product/${id(7000 + n)}/small.jpg` } }
const USE = `SELECT public.mkt_delivery_press($1, 'use', $2, $3::jsonb, $4)`
const unfiled = async name => { await asSystem(); return peek1(`SELECT public.mkt_lib_unfiled($1)`, [name]) }

// ── Changed ─────────────────────────────────────────────────────────────────────────────────────────────────────────
await file(E(1), U.mei)
check([await shown(), await unfiled(E(1))], [[1, 2, 3].map(n => [P(n), raw(n), null]), true], 'as the driver took them')
await edit(1, E(1))
check([(await shown())[0], await unfiled(E(1)), await unfiled(raw(1))], [[P(1), raw(1), E(1)], false, false], 'what it was changed to stands for it, the driver’s own stays; neither file is anybody’s to take away')
await edit(1, E(1))
check((await shown())[0][2], E(1), 'asked again, for the answer was lost: the same once')
await file(E(2), U.ali)
await as(U.ali, STAFF)
check(await code(`SELECT public.mkt_delivery_edit($1, $2, $3)`, [P(1), E(2), null]), 'PT409', 'changed by somebody else since it was opened: looked at again')
await edit(1, E(2), E(1), U.ali)
check([(await shown())[0][2], await unfiled(E(1))], [E(2), true], 'changed once more, by another: the one before is nobody’s')
await edit(1, E(1), E(2))
check((await shown())[0][2], E(1), '…and its Undo brings it back, whoever put it there')
await edit(1, null, E(1))
check((await shown())[0], [P(1), raw(1), null], 'the driver’s own again')

await editNo(2, `product/${id(8009)}/edit.jpg`, null, /is not there/, 'a file nobody sent')
await file(`product/${id(8010)}/home.jpg`, U.mei)
await editNo(2, `product/${id(8010)}/home.jpg`, null, /is not there/, 'no other file than an edit')
await editNo(2, raw(3), null, /is not there/, '…nor another driver’s photo')
await edit(2, E(1))
await editNo(3, E(1), null, /is not there/, 'one file stands for one photo')
await editNo(99, E(2), null, /not there any more/, 'a photo that is not there')
await editNo(3, E(2), null, /not open to your account/, 'who looks alone changes nothing', U.siti, VIEW)
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_delivery_edit('photo-0001', NULL, NULL)`, [], /permission denied/, 'nobody’s who is not signed in')

// ── Used ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const h1 = await made(1)
await as(U.ali, STAFF)
check(await code(USE, [P(2), KABBIN, J({ ...h1, facts: {} }), 'new']), 'PT409', 'a page that was open before the address was covered: its version does not go out')
check(await code(USE, [P(2), KABBIN, J({ ...h1, facts: {}, edit: E(2) }), 'new']), 'PT409', '…nor one of another change')
await as(U.mei, STAFF)
const done = await one(USE, [P(2), KABBIN, J({ ...h1, facts: { layout: '2A + L' }, edit: E(1) }), 'new'])
check([done.stands, 'edit' in done.home, done.home.path], ['use', false, h1.path], 'made of what stands there: in use, and its home says nothing of the change')
await as(U.mei, STAFF)
check(await code(`SELECT public.mkt_delivery_edit($1, NULL, $2)`, [P(2), E(1)]), 'PT409', 'in use, it is taken down before it is changed')
const h3 = await made(3)
await as(U.mei, STAFF)
check((await one(USE, [P(3), KABBIN, J({ ...h3, facts: {} }), 'new'])).stands, 'use', 'one nobody changed, from a page that says nothing of it')
await as(U.mei, STAFF)
await one(`SELECT public.mkt_delivery_press($1, 'no', $2, NULL, 'use')`, [P(2), KABBIN])
check((await shown('no')).find(x => x[0] === P(2)), [P(2), raw(2), E(1)], 'taken down, it is as it was changed')

// ── What goes, and when ─────────────────────────────────────────────────────────────────────────────────────────────
// Photo 1: nobody pressed, as the driver took it. 2: not used, edited. 3: in use.
const left = async () => { await as(null, [], 'service_role'); return (await one(`SELECT public.mkt_delivery_leftovers(200)`)).sort() }
const stands = async () => (await peek(`SELECT right(photo_id, 1)::int AS n, path IS NOT NULL AS here, edit IS NOT NULL AS edited, off_at IS NOT NULL AS off, stands FROM public.mkt_delivery_photos ORDER BY 1`))
  .map(r => `${r.n}${r.here ? ' here' : ''}${r.edited ? ' edited' : ''}${r.off ? ' off' : ''}${r.stands ? ` ${r.stands}` : ''}`)
const aged = async (what, days) => { await asSystem(); await q(`UPDATE public.${what} ${days}`) }
await file('library/one/plan.webp', null, 40)
await file(`delivery/${P(77)}/photo.webp`, null, 2)
await file(`delivery/${P(78)}/photo.webp`)
await file(`product/${id(8077)}/home.jpg`, U.mei, 2)
check([await left(), await stands()], [[`delivery/${P(77)}/photo.webp`], ['1 here', '2 here edited no', '3 here use']], 'a file under delivery/ that no photo names, a day after it came; no other page’s, and an edit that stands for none waits a day')
await aged('file_objects', `SET created_at = now() - interval '25 hours' WHERE name LIKE '%/edit.jpg' OR name LIKE 'delivery/photo-000%'`)
check(await left(), [`delivery/${P(77)}/photo.webp`, E(2)], '…then it goes, and is named until the bucket took it out; one that stands for a photo stays')
await erp('2027-01-01T01:00:00Z', [], 'withdrawn')
check([(await left()).length, await stands()], [2, ['1 here off', '2 here edited off no', '3 here off use']], 'what the ERP took off just now is there still')
check([(await erp('2027-01-01T02:00:00Z', [1, 2, 3])).want, await stands()], [[], ['1 here', '2 here edited no', '3 here use']], 'taken back by mistake and put right the same day: not one is asked for again')
await aged('mkt_delivery_photos', `SET pressed_at = now() - interval '89 days' WHERE stands = 'no'`)
check((await left()).length, 2, 'not used: kept for ninety days')
await aged('mkt_delivery_photos', `SET pressed_at = now() - interval '91 days' WHERE stands IS NOT NULL`)
check([await left(), await stands()], [[raw(2), `delivery/${P(77)}/photo.webp`, E(1), E(2)], ['1 here', '2 no', '3 here use']], 'then both its files go and the line stays: who pressed, and when. One in use is never thrown away')
check((await erp('2027-01-01T03:00:00Z', [1, 2, 3])).want, [], '…and it is not asked for again')
await erp('2027-01-01T04:00:00Z', [], 'withdrawn')
await aged('mkt_delivery_photos', `SET off_at = now() - interval '25 hours'`)
check([(await left()).includes(raw(1)), (await left()).includes(raw(3)), await stands()], [true, false, ['1 off', '2 off no', '3 here off use']], 'a day after the ERP took it off it goes, but for the one in use')
check((await erp('2027-01-01T05:00:00Z', [1, 2, 3])).want, [P(1)], 'delivered after all, days later: the one nobody pressed is asked for afresh')
for (const role of ['anon', 'authenticated']) {
  await as(role === 'anon' ? null : U.mei, role === 'anon' ? [] : STAFF, role)
  await refuses(`SELECT public.mkt_delivery_leftovers(200)`, [], /permission denied/, `${role}: nobody’s to call`)
}
m.done('marketing photo edit')
