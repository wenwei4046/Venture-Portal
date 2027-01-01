// Local PostgreSQL regression for 20270101220000 (2027-01-01 — Marketing › Product: the homes a sofa stands in go to the 2990 POS): with what is known of them and a small picture
// each; a product with no story told by its homes alone, to a POS that says it can show that; taken down, gone with the next answer, its public copies too. Nothing of a delivery
// order, no word of a draft, ever. Then the POS's own SQL (docs/pos-sync/2990s-side) puts our answers in. Marketing's migrations run in production's order (marketing-db.mjs), then
// this one, twice. Every delivery and home here is made up. No live I/O.
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { id, MANAGER, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270101220000_marketing_homes_go_out.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify

// ── The migration, over what production runs ────────────────────────────────────────────────────────────────────────
const sum = f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const WAS = {
  'mkt_product_tablet(jsonb)': 'd3be53f8272ca31fab67c1fb81b1ce2f', 'pos_products_read(text,text[])': '22a120260661fe5376382c97a0c5cfd3',
  'mkt_product_copies(text,text[])': 'a36c9b8a5d2582121b49f78dccad204e', 'pos_products_mirror(jsonb,jsonb)': 'e2953296020c13be008b7a7fcb18fc8f',
}
for (const [f, was] of Object.entries(WAS)) check(await sum(f), was, `${f}: as production runs it before this`)
await m.run(MIG)
const once = await Promise.all(Object.keys(WAS).map(sum))
await m.run(MIG)
check(await Promise.all(Object.keys(WAS).map(sum)), once, 'the same however often it runs')
check(once.filter((x, i) => x === Object.values(WAS)[i]), [], 'each of the four changed')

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
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256, prices) VALUES ('product-stories', repeat('0', 64), '{"series": {"1": 2990, "2": 3990, "3": 4990}, "products": {}}')
         ON CONFLICT (feed) DO UPDATE SET prices = EXCLUDED.prices`)
const K = { kabbin: id(9101), story: id(9102), spec: id(9103), draft: id(9104), theirs: id(9105) }
for (const [name, key] of [['KABBIN', K.kabbin], ['XAMMAR', K.story], ['ANNSA', K.spec], ['TRRBU', K.draft], ['2392', K.theirs]]) {
  await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ($1, $2, $2, 'SOFA')`, [key, name])
  await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ($1, $2, true, 2990)`, [`${name}-1`, key])
}
await asSystem()
await q(`INSERT INTO public.pos_product_stories (story_id, model_erp_id, model_name, category, series, price, content, media_base, story_updated_at) VALUES ('st-1', $1, '2392', 'SOFA', 2, 3990, $2::jsonb, 'https://pos.example/media', now() - interval '9 days')`,
  [K.theirs, J({ hero: null, homes: [], items: [{ name: 'About', h: '', t: 'Told at the POS', f: '', b1: '', b2: '', m: null, p1: null }] })])

const F = n => id(7000 + n)
/** A file in our own bucket, as the page puts it there before it says so. */
const file = async (name, mime = 'image/jpeg') => { await asSystem(); await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, $3::jsonb) ON CONFLICT DO NOTHING`, [name, U.mei, J({ size: 1234, mimetype: mime })]) }
const FACTS = { layout: '2A + L', shape: 'L-shape', seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', homeType: 'Condo', town: 'Subang Jaya', deliveredMonth: '2026-12', parts: ['2A(LHF)', 'L(RHF)'] }
/** A home on the version customers see, in use. */
const home = async (n, facts = FACTS, more = {}) => {
  await file(`product/${F(n)}/home.jpg`)
  await file(`product/${F(n)}/small.jpg`)
  return { id: F(n), path: `product/${F(n)}/home.jpg`, preview: `product/${F(n)}/small.jpg`, area: '', lay: '', say: '', ok: true, ...(facts ? { facts } : {}), ...more }
}
const read = key => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product('2990', $1)`, [key]))
const now = async (key, patch) => { const d = await read(key); await as(U.mei, STAFF); return one(`SELECT public.mkt_product_save('2990', $1, $2, $3::jsonb)`, [key, d.rev, J({ ...patch, ...(d.pos ? { pos: d.pos.seen } : {}) })]) }
const publish = async key => { const d = await read(key); return now(key, { pub: true, out: d.series ?? '' }) }
const sent = h => ({ id: h.id, path: h.path, preview: h.preview, area: h.area, lay: h.lay, say: h.say, ok: h.ok, ...(h.facts ? { facts: h.facts } : {}) })
/** The POS asks; `homes`: it can show a product told by its homes alone. */
const ask = async (have = null, homes = true, not = []) => { await as(null, [], 'service_role'); return one(`SELECT public.pos_products_asked($1, $2::text[], $3)`, [have, not, homes]) }
/** …and says that it put that answer in. */
const put = async a => ask(a.version)
const of = (a, key) => a.products?.find(p => p.modelId === key)
const names = a => a.products.map(p => p.modelName).sort()
/** What was typed rests, what was asked is a while ago. */
const later = async (what = '1 minute') => {
  await asSystem()
  await q(`UPDATE public.mkt_product_stories SET typed_at = CASE WHEN typed_at = 'infinity' THEN typed_at ELSE typed_at - $1::interval END, updated_at = updated_at - $1::interval`, [what])
  await q(`UPDATE public.mkt_product_copies SET asked_at = asked_at - $1::interval, ready_at = ready_at - $1::interval, off_at = off_at - $1::interval`, [what])
  await q(`UPDATE public.pos_feed_state SET read_at = read_at - $1::interval, looked_at = looked_at - $1::interval, first_read_at = first_read_at - $1::interval`, [what])
}
/** The public copies, made and taken away as lib/marketing/story-copies.ts does; what was made from, and what went. */
const sync = async (key = null) => {
  const plan = async done => { await as(key ? U.mei : null, key ? STAFF : [], key ? undefined : 'service_role'); return one(`SELECT public.mkt_product_copies($1, $2::text[])`, [key, done]) }
  const { make, drop } = await plan([])
  await asSystem()
  for (const c of make) await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('product-stories', $1, '{"size": 9, "mimetype": "image/jpeg"}')`, [c.name])
  if (drop.length) await q(`DELETE FROM public.file_objects WHERE bucket_id = 'product-stories' AND name = ANY ($1)`, [drop])
  if (make.length || drop.length) await plan(make.map(c => c.name))
  return [make.map(c => c.from).sort(), drop.length]
}
const inPublic = () => peek1(`SELECT count(*)::int FROM public.file_objects WHERE bucket_id = 'product-stories'`)

// ── Who may ask ─────────────────────────────────────────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
for (const f of [`pos_products_asked(NULL, '{}', true)`, `mkt_pos_homes('x')`]) await refuses(`SELECT public.${f}`, [], /permission denied/, `${f}: no browser may call it, a manager's neither`)

// ── What there is: a product nobody wrote of; a published story; a published spec; a draft; one the POS tells of itself ────
/** A driver's photo of this product, put in use: its order is the team's alone. */
const delivered = async (n, key, made) => {
  const photo = `photo-${String(n).padStart(4, '0')}`
  await as(null, [], 'service_role')
  await one(`SELECT public.ingest_erp_delivery_photos($1::jsonb)`, [J({ companyId: 2, snapshotAt: '2026-12-31T01:00:00Z', deliveries: [{ deliveryId: `do-${n}`, doNo: `2990-DO-TEST-${n}`, state: 'delivered', deliveredOn: '2026-12-30', town: 'Subang Jaya', homeType: 'Condo',
    photos: [{ photoId: photo, n: 1, mime: 'image/webp', bytes: 9 }], sofas: [{ modelId: key, modelCode: 'X' }] }] })])
  await file(`delivery/${photo}/photo.webp`, 'image/webp')
  await as(null, [], 'service_role')
  await one(`SELECT public.ingest_erp_delivery_photo($1, $2)`, [photo, `delivery/${photo}/photo.webp`])
  await as(U.mei, STAFF)
  await one(`SELECT public.mkt_delivery_press($1, 'use', $2, $3::jsonb, 'new')`, [photo, key, J(made)])
}
await delivered(1, K.kabbin, await home(1))
for (const n of [11, 12, 13]) await file(`product/${F(n)}/photo.jpg`)
const photo = n => ({ id: F(n), path: `product/${F(n)}/photo.jpg` })
await now(K.story, { items: [{ id: 'i1', name: 'About', t: 'Words customers read', m: F(11) }], photos: [photo(11)], homes: [await home(2, { ...FACTS, colour: ' Oat ' })] })
await publish(K.story)
await now(K.spec, { rows: [{ id: 'r1', name: 'Foam', v: 'High density' }, { id: 'warranty', name: 'Warranty', v: '' }], photos: [photo(12)], homes: [await home(3, null, { area: 'Klang', lay: '3S' })] })
await publish(K.spec)
await now(K.draft, { items: [{ id: 'i1', name: 'About', t: 'A secret still being written', m: F(13) }], photos: [photo(13)], hero: F(13), secs: [{ id: 's1', own: 'pic', lay: 'wide', tint: false, hide: false, h: 'Another secret', t: '', m: F(13) }], homes: [await home(4)] })
await delivered(5, K.theirs, await home(5))
await now(K.theirs, { pub: false })
await asSystem()
await q(`INSERT INTO public.mkt_product_names (subsidiary_id, kind, groups, warranty) SELECT id, 'SOFA', '[]', 'Ten years on the frame' FROM public.mkt_subsidiaries WHERE code = '2990'
         ON CONFLICT (subsidiary_id, kind) DO UPDATE SET warranty = EXCLUDED.warranty`)
await later()

// ── A POS that does not say it ──────────────────────────────────────────────────────────────────────────────────────
let a = await ask(null, false)
check([(await peek(`SELECT homes FROM public.pos_feed_state`))[0].homes, a.copy], [false, true], 'its first question: nothing is known of what it can show')
check((await sync())[0], ['home.jpg', 'small.jpg'].map(f => `product/${F(2)}/${f}`).concat(`product/${F(11)}/photo.jpg`).sort(), 'public are the photos of the story that is published, each home with its small picture — and no other home')
a = await ask(null, false)
check([names(a), of(a, K.spec).story, a.gone], [['ANNSA', 'XAMMAR'], null, []], 'what is published, as before: a spec alone has no story, whatever homes it has')
const told = of(a, K.story).story
const nameOf = async source => `product-stories/${await peek1(`SELECT name FROM public.mkt_product_copies WHERE source = $1 AND off_at IS NULL`, [source])}`
check(told.homes, [{ id: F(2), no: 1, photo: { key: await nameOf(`product/${F(2)}/home.jpg`), kind: 'image', small: await nameOf(`product/${F(2)}/small.jpg`) }, area: 'Subang Jaya', lay: '2A + L', say: '', ok: true, facts: { ...FACTS, colour: 'Oat' } }],
  'a home goes with what is known of it, its words without the spaces round them, and with its small picture')
check([told.items[0].t, told.items[0].m.key], ['Words customers read', await nameOf(`product/${F(11)}/photo.jpg`)], 'its story is as it was')

// ── It says it ──────────────────────────────────────────────────────────────────────────────────────────────────────
a = await ask()
check([(await peek(`SELECT homes FROM public.pos_feed_state`))[0].homes, names(a), a.gone, a.copy], [true, ['XAMMAR'], [], true], 'homes=1: what has homes to show now waits for their public copies, and stays there as it is')
check((await sync())[0], [1, 3, 4].flatMap(n => [`product/${F(n)}/home.jpg`, `product/${F(n)}/small.jpg`]).sort(), 'made now: their homes, and nothing else of them — no photo of a draft')
a = await ask()
check([names(a), a.gone], [['ANNSA', 'KABBIN', 'TRRBU', 'XAMMAR'], []], 'there they are')
const kabbin = of(a, K.kabbin)
check([kabbin.series, kabbin.spec, kabbin.story], [null, [], { hero: null, items: [], sections: null, homesOn: true, homes: [
  { id: F(1), no: 1, photo: { key: await nameOf(`product/${F(1)}/home.jpg`), kind: 'image', small: await nameOf(`product/${F(1)}/small.jpg`) }, area: 'Subang Jaya', lay: '2A + L', say: '', ok: true, facts: FACTS }] }],
  'a product nobody wrote of: its homes, in the shape agreed, and not its kind’s warranty')
check([of(a, K.spec).spec.map(r => r.name), of(a, K.spec).story.items, of(a, K.spec).story.hero, of(a, K.spec).story.homes.map(h => [h.area, h.lay, 'facts' in h])], [['Foam', 'Warranty'], [], null, [['Klang', '3S', false]]], 'a spec that is published, and beside it the homes; one of which nothing more is known says no facts')
check([of(a, K.draft).spec, of(a, K.draft).story.items, of(a, K.draft).story.sections, of(a, K.draft).story.hero, of(a, K.draft).story.homes.length], [[], [], null, null, 1], 'of a draft, its homes alone')
for (const no of ['secret', F(13), F(12), 'photo-0001', '2990-DO', 'delivery/', '"from"', 'Mei']) check(J(a).includes(no), false, `never told: ${no}`)
check(of(a, K.theirs), undefined, 'one the POS tells a story of itself keeps that story until the POS reads from here')

// ── Both halves: the POS's own SQL puts it in ───────────────────────────────────────────────────────────────────────
const pos = new PGlite()
const pq = async (text, params = []) => (await pos.query(text, params)).rows
await pos.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA net; CREATE SCHEMA cron; CREATE SCHEMA vault; CREATE SCHEMA extensions;
  CREATE TABLE net._http_response (id bigint PRIMARY KEY, status_code integer, timed_out boolean, error_msg text, content text);
  CREATE FUNCTION net.http_get(url text, params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds integer DEFAULT 5000) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
  CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds integer DEFAULT 5000) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
  CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
  CREATE TABLE cron.job (jobname text PRIMARY KEY, schedule text, command text);
  CREATE TABLE vault.secrets (name text, secret text);
  CREATE VIEW vault.decrypted_secrets AS SELECT name, secret AS decrypted_secret FROM vault.secrets;
  CREATE FUNCTION vault.create_secret(s text, n text, d text) RETURNS uuid LANGUAGE sql AS $$ INSERT INTO vault.secrets VALUES (n, s) RETURNING gen_random_uuid() $$;
  CREATE FUNCTION extensions.gen_random_bytes(n integer) RETURNS bytea LANGUAGE sql AS $$ SELECT decode(repeat('ab', n), 'hex') $$;
  CREATE TABLE product_stories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), model_id text NOT NULL, model_name text NOT NULL, category text NOT NULL, series smallint NOT NULL, content jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_by text, created_by_name text, created_at timestamptz NOT NULL DEFAULT now(), updated_by text, updated_by_name text, updated_at timestamptz NOT NULL DEFAULT now(),
    archived_at timestamptz, archived_by text, archived_by_name text, CONSTRAINT product_stories_series_chk CHECK (series IN (1, 2, 3)), CONSTRAINT product_stories_name_chk CHECK (btrim(model_name) <> ''));
  CREATE UNIQUE INDEX uq_product_stories_live_model ON product_stories (model_id) WHERE archived_at IS NULL;
  CREATE TABLE product_story_shares (token text PRIMARY KEY, story_id uuid NOT NULL REFERENCES product_stories (id), show_price boolean NOT NULL, revoked_at timestamptz);
  CREATE TABLE product_story_lists (category text PRIMARY KEY, groups jsonb NOT NULL);
  CREATE TABLE product_series (series smallint PRIMARY KEY CHECK (series IN (0, 1, 2, 3)), name text NOT NULL, description text NOT NULL DEFAULT '', tone text NOT NULL DEFAULT '', features text NOT NULL DEFAULT '',
    updated_by text, updated_by_name text, updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT product_series_name_chk CHECK (btrim(name) <> ''));
  CREATE TABLE product_series_models (model_id text PRIMARY KEY, model_name text NOT NULL, series smallint NOT NULL REFERENCES product_series (series), updated_by text, updated_by_name text, updated_at timestamptz NOT NULL DEFAULT now());
  INSERT INTO product_series (series, name) VALUES (0, 'Non-series'), (1, 'Signature'), (2, 'Beyond'), (3, 'Atelier');
`)
for (const f of ['01_product_stories_push.sql', '0241_products_from_marketing_view.sql', '0242_the_pos_says_what_it_has.sql']) await pos.exec((await readFile(new URL('../../docs/pos-sync/2990s-side/' + f, import.meta.url), 'utf8')).replace(/\r\n/g, '\n'))
/** Put in there, and said so here. What could not be put in is said. */
const puts = async x => {
  await pq(`SELECT vp_feed.apply_portal_products($1::jsonb)`, [J({ ...x, mediaBase: 'https://cdn.example/product-stories' })])
  await put(x)
  return (await pq(`SELECT model_id, error FROM vp_feed.portal_products WHERE error IS NOT NULL`)).map(r => r.error)
}
const there = async key => (await pq(`SELECT content FROM product_stories WHERE model_id = $1 AND archived_at IS NULL`, [key]))[0]?.content
check(await puts(a), [], 'the POS takes all of it')
check([(await there(K.kabbin)).homes, (await there(K.kabbin)).items, (await there(K.story)).homes[0].photo.small === told.homes[0].photo.small], [kabbin.story.homes, [], true], 'and has each home as we told it')
check([(await read(K.kabbin)).tablet.is, (await read(K.kabbin)).live, (await read(K.story)).tablet.is, (await read(K.draft)).tablet.is], ['on', false, 'on', 'on'], 'the page knows that they are on the tablets, published or not')
check((await peek(`SELECT model_name FROM public.pos_product_stories ORDER BY model_name`)).map(r => r.model_name), ['2392', 'XAMMAR'], 'homes alone are no story to the report and Performance')

// The switch has turned: the story the POS told is ours, and the home of that product goes with it.
check([(await read(K.theirs)).live, (await peek1(`SELECT reads_since IS NOT NULL FROM public.pos_feed_state`))], [true, true], 'it reads from here now')
await sync()
await later('11 minutes')
a = await ask()
check([of(a, K.theirs).story.items[0].t, of(a, K.theirs).story.homes.length], ['Told at the POS', 1], 'with its own words, and the home that was put in use here')
await puts(a)

// ── Put right ───────────────────────────────────────────────────────────────────────────────────────────────────────
let d = await read(K.kabbin)
await now(K.kabbin, { homes: [...d.homes.map(h => ({ ...sent(h), facts: { ...h.facts, colour: 'Linen' } })), await home(6, { ...FACTS, town: 'Kajang' })] })
a = await ask(a.version)
check([of(a, K.kabbin), a.gone], [undefined, []], 'while it is typed it is in neither list, and stays there as it is')
await later()
await sync(K.kabbin)
a = await ask(a.version)
check(of(a, K.kabbin).story.homes.map(h => [h.no, h.facts.colour, h.facts.town]), [[1, 'Linen', 'Subang Jaya'], [2, 'Sand', 'Kajang']], 'a colour put right, and another home behind it, in the order they stand in')
check(await puts(a), [], 'taken')
check((await there(K.kabbin)).homes.map(h => h.facts.colour), ['Linen', 'Sand'], 'the colour alone reaches the tablets')

// ── Back to draft ───────────────────────────────────────────────────────────────────────────────────────────────────
await now(K.story, { pub: false })
a = await ask(a.version)
check([of(a, K.story).story.items, of(a, K.story).story.homes.length, (await peek(`SELECT model_name FROM public.pos_product_stories ORDER BY model_name`)).map(r => r.model_name)], [[], 1, ['2392']], 'its words are gone, the home somebody put in use stays, and the report reads no story of it')
check([await puts(a), (await there(K.story)).items, (await there(K.story)).homes.length], [[], [], 1], 'on the tablets too')
await publish(K.story)
await sync(K.story)
await later()
a = await ask(a.version)
check([await puts(a), (await there(K.story)).items.map(x => x.t)], [[], ['Words customers read']], 'published again, they are back')

// ── Taken down ──────────────────────────────────────────────────────────────────────────────────────────────────────
const copies = await inPublic()
await as(U.mei, STAFF)
await one(`SELECT public.mkt_delivery_press('photo-0001', 'no', $1, NULL, 'use')`, [K.kabbin])
a = await ask(a.version)
check([of(a, K.kabbin).story.homes.map(h => h.id), a.gone], [[F(6)], []], 'taken down: not in the very next answer, without waiting for anything to rest')
check([(await sync(K.kabbin)), await inPublic()], [[[], 2], copies - 2], 'and both its public copies are gone')
await puts(a)
d = await read(K.kabbin)
await now(K.kabbin, { homes: [] })
a = await ask(a.version)
check([of(a, K.kabbin), a.gone], [undefined, [K.kabbin]], 'the last one: the product is told no more')
check([(await read(K.kabbin)).tablet.is, await puts(a), await there(K.kabbin), (await read(K.kabbin)).tablet.is], ['leaving', [], undefined, null], 'it leaves the tablets')
await now(K.spec, { homesOn: false })
a = await ask(a.version)
check([of(a, K.spec).story, of(a, K.spec).spec.length], [null, 2], 'Show to customers, off: its spec stays, its homes do not')
await puts(a)

// ── A copy that cannot be made ──────────────────────────────────────────────────────────────────────────────────────
await now(K.kabbin, { homes: [await home(7)] })
await later()
a = await ask(a.version)
check([of(a, K.kabbin), a.copy], [undefined, true], 'a home whose copy is still to be made waits')
await later('11 minutes')
a = await ask(a.version)
check((of(a, K.kabbin) ?? { story: null }).story, null, 'ten minutes on there is still no story with nothing in it')
await sync(K.kabbin)
await later()
a = await ask(a.version)
check(of(a, K.kabbin).story.homes.map(h => h.id), [F(7)], 'once it is there, it goes')
await puts(a)

// Another file beside it is no small picture of it: whoever made that one did not make it for customers.
await file(`product/${F(8)}/door.jpg`)
await now(K.kabbin, { homes: [{ ...(await home(8)), preview: `product/${F(8)}/door.jpg` }] })
check((await sync(K.kabbin))[0], [`product/${F(8)}/home.jpg`], 'only the picture made with it is ever public')
await later()
a = await ask(a.version)
check(of(a, K.kabbin).story.homes.map(h => [h.id, 'small' in h.photo]), [[F(8), false]], 'and the home goes without a small one')
await puts(a)

// ── It says it no more ──────────────────────────────────────────────────────────────────────────────────────────────
await ask(null, false)
check((await peek(`SELECT homes FROM public.pos_feed_state`))[0].homes, true, 'a look by hand takes nothing away')
a = await ask(a.version, false)
check([names(a), a.gone.sort()], [['2392', 'ANNSA', 'XAMMAR'], [K.kabbin, K.draft].sort()], 'the POS’s own switch, off: what was told by its homes alone is gone')
check([of(a, K.story).story.homes.length, of(a, K.story).story.homes[0].facts.colour], [1, 'Oat'], 'a published story keeps its homes')
await pq(`SELECT vp_feed.apply_portal_products($1::jsonb)`, [J(a)])
await ask(a.version, false)
check([await there(K.kabbin), await there(K.draft), (await there(K.story)).items.length], [undefined, undefined, 1], 'there too')
const [, gone] = await sync()
check([gone, (await peek(`SELECT DISTINCT model_key FROM public.mkt_product_copies WHERE home AND off_at IS NULL ORDER BY 1`)).map(r => r.model_key)], [5, [K.story, K.theirs]], 'and the public copies of their homes go within the hour, those of a product that shows none any more with them')

m.done('marketing homes go out')
