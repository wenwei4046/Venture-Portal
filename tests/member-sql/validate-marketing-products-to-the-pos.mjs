// Local PostgreSQL regression for 20261227223000 (2026-12-27 — Marketing View v2, Product, the second round): published, the managers
// are told; what is said of 2990's products is written here and its POS reads it. First our half: what an answer holds and what
// it never holds — a price above all —, the public copies of its photos, the switch that turns when the POS says it has one, what of
// the POS's push is read after that. Then both halves together: the POS's own SQL (docs/pos-sync/2990s-side) runs in a database of
// its own, as the POS's is today, and reads from ours as ours is today: the switch changes nothing on a tablet; then whole rounds,
// there and back. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { id, MANAGER, marketingDb, S, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227223000_marketing_products_to_the_pos.sql'
const STORIES = '20261227110000_marketing_product_stories.sql'
const m = await marketingDb({ skip: [STORIES, MIG, '20261231070000_marketing_default_warranty.sql'] })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const md5 = v => createHash('md5').update(v).digest('hex')

// ── The portal round it ─────────────────────────────────────────────────────────────────────────────────────────────
// The feed's own migration as production has it; the ERP's catalogue and its log stand in, with the columns production has.
await db.exec(await sql('20261224120000_retail_2990_and_stories.sql'))
await db.exec(`
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz);
  CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz);
  CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz);
  CREATE TABLE public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text, PRIMARY KEY (user_id, function_key, action));
  CREATE TABLE public.erp_sync_events (id bigserial PRIMARY KEY, doc_no text, period_month date, status text NOT NULL CHECK (status IN ('applied', 'duplicate', 'stale', 'held', 'skipped', 'rejected', 'error')),
    message text, warnings text[], snapshot_at timestamptz, payload jsonb, received_at timestamptz NOT NULL DEFAULT now());
  ALTER TABLE public.app_notifications ADD CONSTRAINT app_notifications_ref_kind_check CHECK (ref_kind = ANY (ARRAY['mkt_project'::text, 'mkt_quote'::text, 'memo'::text]));
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20) ON CONFLICT DO NOTHING;
`)
await m.run(STORIES)
const HASH = createHash('sha256').update('a key only the POS has, as long as its own is').digest('hex')
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256) VALUES ('product-stories', $1)`, [HASH])

const K = { sofa: id(9001), aria: id(9002), akka: id(9003), off: id(9004), makoto: id(9008), pillow: id(9009), table: id(9010), gone: id(9006) }
const OPTIONS = JSON.stringify({ sizes: ['24', '28'], compartments: ['1A', '2A'], leg_heights: ['4"'], fabrics: ['CG-01'] })
await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category, active, allowed_options, removed_at) VALUES
  ('${K.sofa}', '2392', '2392', 'SOFA', true, $1, NULL), ('${K.aria}', 'aria', 'ARIA', 'BEDFRAME', true, '{}', NULL), ('${K.akka}', 'AKKA-FIRM', 'AKKA-FIRM', 'MATTRESS', true, '{}', NULL),
  ('${K.off}', 'VICTORIA', 'Victoria', 'BEDFRAME', false, '{}', NULL), ('${K.makoto}', 'Makoto', 'Makoto', 'SOFA', true, $1, NULL), ('${K.pillow}', 'PILLOW', 'Pillow', 'FABRIC_ACCESSORY', true, '{}', NULL),
  ('${K.table}', 'OAK', 'Oak', 'DINING', true, '{}', NULL), ('${K.gone}', 'OLDIE', 'Oldie', 'SOFA', true, '{}', now())`, [OPTIONS])
await q(`INSERT INTO public.erp_retail_prices (company_id, item_code, model_erp_id, on_sale, price)
  SELECT 2, m.model_code || '-1', m.erp_id::text, true, 990 FROM public.erp_product_models m WHERE m.active`)

// The managers hold it by their title's template, or by a cell of their own.
await q(`INSERT INTO public.permission_templates (id, name) VALUES ('${id(401)}', 'Marketing · Manager'), ('${id(402)}', 'Marketing · Staff')`)
await q(`INSERT INTO public.permission_template_grants (template_id, function_key, action) VALUES ('${id(401)}', 'marketing', 'manage'), ('${id(401)}', 'marketing', 'edit'), ('${id(402)}', 'marketing', 'edit')`)
await q(`UPDATE public.titles SET template_id = CASE WHEN id IN ('${id(301)}', '${id(304)}') THEN '${id(401)}'::uuid ELSE '${id(402)}'::uuid END`)

/** A photo's name at the POS, and a story as its feed brings one. */
const PIC = (n, ext = 'jpg') => `product-stories/${id(n)}.${ext}`
const img = (n, ext) => ({ key: PIC(n, ext), kind: ext === 'mp4' ? 'video' : 'image' })
const TOLD = {
  hero: null, homes: [{ area: 'Johor Bahru', lay: 'Condo', say: 'We love it', photo: img(8003) }],
  items: [{ name: 'Featured', h: 'Lean back', t: 'It reclines', f: 'All the way', b1: 'Upright', b2: 'Reclined', m: img(8002, 'mp4'), p1: img(8001) }, { name: 'Background', h: '', t: 'From Selat, the narrow water', f: '', b1: '', b2: '', m: null, p1: null }],
}
let clock = Date.parse('2026-12-24T06:34:00Z')
/** What the POS pushes: every live story of its, whole, through the receiver's one function; from its new version on also what else it
 * says (`more`: prices, series, seriesOf). */
const push = async (stories, more = {}, fn = 'pos_feed_heard') => {
  clock += 60_000
  await as(null, [], 'service_role')
  return one(`SELECT public.${fn}($1::jsonb)`, [JSON.stringify({ snapshotAt: new Date(clock).toISOString(), mediaBase: 'https://pos.example/media',
    ...(stories ? { stories: stories.map(s => ({ modelName: '', category: 'Sofa', series: 2, price: 3990, updatedAt: '2026-12-22T03:00:00Z', ...s })) } : {}), ...more })])
}
const P1 = { id: 'st-1', modelId: K.sofa, modelName: '2392', content: TOLD }
await push([P1], {}, 'ingest_pos_product_stories')
// A price typed on a product and on a series before this: none was on production; the POS's stands from here on.
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_save('2990', $1, 0, '{"price": "8888"}'::jsonb)`, [K.akka])
await asSystem()
await q(`UPDATE public.mkt_product_series SET price = 3100 WHERE pos_no = 1`)

// ── The migration ───────────────────────────────────────────────────────────────────────────────────────────────────
const WAS = {
  'mkt_product_save(text,text,integer,jsonb)': 'b18da3f6e58029c8df4f6cb32c5f4411', 'mkt_product_rows(uuid,text,text[],boolean)': 'afe421fd2d361c084e2ac1668bfc80de', 'mkt_product(text,text)': 'a7003beb0231f2a6fb7593649c96ebe8',
  'mkt_product_put(text,jsonb)': '6a791aa9ff315379b4e4306b7277ce45', 'mkt_product_series_price(public.mkt_product_series)': 'd03a05276e657cc93b5acce7ae82258a', 'mkt_product_series_save(text,uuid,integer,jsonb)': '88aea43772559ef1a98738600c9677bf',
}
const STAYS = { 'mkt_product_list(text,boolean)': '6d5e87fd70e3e6bb39c9af7ee917bcf3', 'mkt_product_series_row(public.mkt_product_series)': 'fc8304372218ace94230b72f4ae49fe3',
  'ingest_pos_product_stories(jsonb)': '4072991052af1e5155dc3b09a8e25af6', 'pos_feed_key_hash(text)': '6a15f90e4299afbc93ed30cb68da55ea' }
const sum = f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
for (const [f, was] of Object.entries({ ...WAS, ...STAYS })) check(await sum(f), was, `${f}: as production runs it before this`)
await m.run(MIG)
const once = {}
for (const f of Object.keys(WAS)) once[f] = await sum(f)
await m.run(MIG)
for (const f of Object.keys(WAS)) check(await sum(f), once[f], `${f}: the same however often it runs`)
for (const [f, was] of Object.entries(STAYS)) check(await sum(f), was, `${f}: as it was after it too`)
check([await peek1(`SELECT count(*)::int FROM public.mkt_product_series WHERE price IS NOT NULL`), await peek1(`SELECT price FROM public.mkt_product_stories WHERE model_key = $1`, [K.akka])], [0, null], 'no price of 2990’s is one typed here')
check((await peek1(`SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'app_notifications_ref_kind_check'`)).match(/'([a-z_]+)'/g).sort(), ["'memo'", "'mkt_product'", "'mkt_project'", "'mkt_quote'"], 'a notice may point at a product, and at all it could')
check((await peek(`SELECT t, mode FROM public.audit_registered WHERE t IN ('mkt_product_tablets', 'mkt_product_copies', 'mkt_product_stories') ORDER BY t`)).map(x => `${x.t} ${x.mode}`), ['mkt_product_copies none', 'mkt_product_stories all', 'mkt_product_tablets none'], 'its tables have their line')
check((await peek1(`SELECT ignore FROM public.audit_registered WHERE t = 'mkt_product_stories'`)).filter(x => ['typed_at', 'out_by', 'out_series', 'out_story', 'pos_series', 'withdrawn', 'held'].includes(x)), ['typed_at', 'out_by', 'out_story', 'pos_series', 'withdrawn', 'held'], 'the series published is in the history; that somebody types is not')
for (const t of ['mkt_product_tablets', 'mkt_product_copies', 'pos_feed_state']) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT * FROM public.${t}`, [], /permission denied/, `${t}: nobody reads the table itself`)
}
for (const f of [`pos_products_read(NULL, '{}')`, `pos_feed_heard('{}'::jsonb)`, `mkt_product_take_over()`, `pos_products_mirror('[]'::jsonb, '[]'::jsonb)`, `mkt_pos_reads()`, `mkt_product_tablet('{}'::jsonb)`, `mkt_product_seen('{}'::jsonb)`,
  `mkt_product_tell('2990', 'x', 'x', 'x')`, `mkt_product_copy_plan('x', NULL)`, `mkt_product_price_words(NULL, NULL)`, `mkt_product_news('x', false, NULL, false, NULL, false)`, `mkt_product_plain('{}'::jsonb)`, `mkt_product_unsay('[]'::jsonb, '{}')`]) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT public.${f}`, [], /permission denied/, `${f.split('(')[0]}: no browser may call it, a manager's neither`)
}
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_product_copies(NULL, '{}')`, [], /permission denied/, 'nor a stranger what a writer may')

const read = (key, brand = '2990', user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_product($1, $2)`, [brand, key]))
const list = (brand = '2990', whole = false) => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product_list($1, $2)`, [brand, whole]))
const save = (key, rev, patch, { user = U.mei, actions = STAFF, brand = '2990' } = {}) => as(user, actions).then(() => one(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, JSON.stringify(patch)]))
const saveNo = async (key, rev, patch, pattern, what, { user = U.mei, actions = STAFF, brand = '2990' } = {}) => { await as(user, actions); await refuses(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, JSON.stringify(patch)], pattern, what) }
/** As the page sends one part of a product: on the version it stands at. */
const now = async (key, patch, how) => save(key, (await read(key, how?.brand)).rev, patch, how)
/** Publish, as it is pressed: in the series the presser reads. */
const publish = async (key, how) => { const d = await read(key, how?.brand); return save(key, d.rev, { pub: true, ...(d.typed ? {} : { out: d.series ?? '' }) }, how) }
/** The words of a series. */
const about = async (no, patch, how = {}) => {
  const x = (await list()).series.find(s => s.no === no)
  await as(how.user ?? U.mei, how.actions ?? STAFF)
  return one(`SELECT public.mkt_product_series_save('2990', $1, $2, $3::jsonb)`, [x.id, x.rev, JSON.stringify(patch)])
}
/** The POS asks. */
const ask = async (have = null, not = []) => { await as(null, [], 'service_role'); return one(`SELECT public.pos_products_read($1, $2::text[])`, [have, not]) }
const of = (a, key) => a.products?.find(p => p.modelId === key)
const storyOf = (a, key) => of(a, key)?.story
const feed = () => peek(`SELECT * FROM public.pos_feed_state`).then(r => r[0])
/** Time goes by: what was typed rests, what was asked is a while ago. */
const later = async (what = '1 minute') => {
  await asSystem()
  await q(`UPDATE public.mkt_product_stories SET typed_at = typed_at - $1::interval, updated_at = updated_at - $1::interval WHERE typed_at IS NULL OR typed_at <> 'infinity'`, [what])
  await q(`UPDATE public.mkt_product_stories SET updated_at = updated_at - $1::interval WHERE typed_at = 'infinity'`, [what])
  await q(`UPDATE public.mkt_product_series SET updated_at = updated_at - $1::interval`, [what])
  await q(`UPDATE public.app_notifications SET created_at = created_at - $1::interval`, [what])
  await q(`UPDATE public.mkt_product_copies SET asked_at = asked_at - $1::interval, ready_at = ready_at - $1::interval, off_at = off_at - $1::interval`, [what])
  await q(`UPDATE public.pos_feed_state SET read_at = read_at - $1::interval, looked_at = looked_at - $1::interval, first_read_at = first_read_at - $1::interval`, [what])
}
/** No figure of the POS's in what it is given: not a key that could hold one, whatever a story's own words say. */
const figures = v => (Array.isArray(v) ? v.flatMap(figures) : v && typeof v === 'object'
  ? Object.entries(v).flatMap(([k, x]) => [...(/price|amount|cost|^rm$|ringgit|combo|size|compartment|module|leg|fabric/i.test(k) ? [k] : []), ...figures(x)]) : [])
const series = (await list()).series
const [SIG, BEY, ATE] = series.map(s => s.id)
check(series.map(s => [s.name, Number(s.price)]), [['2990’s Signature', 2990], ['2990’s Beyond', 3990], ['2990’s Atelier', 4990]], 'a series costs what the POS asks for it')

// ── 1 · Published, the managers are told ────────────────────────────────────────────────────────────────────────────
const bells = async () => {
  const rows = await peek(`SELECT u.name, n.title, n.body, n.kind, n.ref_kind, n.ref_id, n.data FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id WHERE n.ref_kind = 'mkt_product' ORDER BY n.created_at, u.name`)
  await asSystem()
  await q(`UPDATE public.app_notifications SET title = title || ' (read)' WHERE title NOT LIKE '% (read)'`)
  return rows.filter(r => !r.title.endsWith('(read)'))
}
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'A bed', h: '', f: '' }] })
check(await bells(), [], 'a draft tells nobody')
await publish(K.aria)
check(await bells(), [{ name: 'Sia Josiah', title: 'Mei published ARIA', body: 'Non-series · no price', kind: 'marketing', ref_kind: 'mkt_product', ref_id: `2990:${K.aria}`, data: { type: 'published', name: 'ARIA', by: S.mei } }],
  'Marketing’s manager hears it, and nobody else: not who pressed, not staff, not Finance’s with the same template')
await now(K.aria, { pub: false })
check(await bells(), [], 'back to draft tells nobody')
await publish(K.aria)
check(await bells(), [], 'published again within the hour is the same news')
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'A bed of oak', h: '', f: '' }] })
check([(await bells()).length, (await read(K.aria)).live], [0, true], 'words typed on a published one are no news')
await now(K.aria, { pub: false })
await later('2 hours')
await publish(K.aria)
check((await bells()).map(b => b.body), ['Non-series · no price'], 'later it is told again')
// What a tablet shows is said, the first time and whenever it changes.
let a = await now(K.aria, { series: SIG })
check([a.live, a.shown, a.series], [true, { by: 'pos', series: null, story: true }, SIG], 'put in a series, published: the tablets still show the one it was published in')
check(await bells(), [], 'which is no news yet')
a = await publish(K.aria)
check([a.shown, (await bells()).map(b => b.body)], [{ by: 'here', series: SIG, story: true }, ['Series Non-series → Signature · no price → RM 2,990']], 'published in it: said, from what to what')
await now(K.aria, { series: BEY })
await publish(K.aria)
check((await bells()).map(b => b.body), ['Series Signature → Beyond · RM 2,990 → 3,990'], 'a price that changes is always told, whenever the last was')
await publish(K.aria)
check(await bells(), [], 'pressed again with nothing changed: nothing')
await now(K.aria, { series: ATE })
await publish(K.aria)
check((await bells()).map(b => b.body), ['Series Beyond → Atelier · RM 3,990 → From RM 4,990'], 'Atelier starts from its price')
await now(K.aria, { series: BEY })
await saveNo(K.aria, (await read(K.aria)).rev, { pub: true, out: ATE }, /Its series changed meanwhile/, 'never in a series the presser did not see')
check([(await read(K.aria)).shown.series, (await bells()).length], [ATE, 0], 'refused, nothing of it goes')
await now(K.aria, { series: SIG })
await publish(K.aria, { user: U.josiah, actions: MANAGER })
check(await bells(), [], 'a manager who publishes is told nothing: he knows')
// Who holds it: a cell of one's own stands before the title's.
await asSystem()
await q(`INSERT INTO public.user_permission_cells (user_id, function_key, action, scope) VALUES ('${U.josiah}', 'marketing', 'manage', NULL), ('${U.ali}', 'marketing', 'manage', 'all')`)
await now(K.aria, { series: BEY })
await publish(K.aria)
check((await bells()).map(b => [b.name, b.body]), [['Ali', 'Series Signature → Beyond · RM 2,990 → 3,990']], 'a manager lowered on it hears nothing, somebody raised on it does')
await asSystem()
await q(`DELETE FROM public.user_permission_cells`)
await q(`INSERT INTO public.user_permission_cells (user_id, function_key, action, scope) VALUES ('${U.josiah}', 'marketing', 'edit', 'all')`)
// Its spec alone is something to publish; a story begun after that waits for a press of its own.
await now(K.off, { rows: [{ id: 'frame', name: 'Frame', v: 'Beech' }], series: BEY })
let off = await publish(K.off)
check([off.shown, (await bells()).map(b => b.body)], [{ by: 'here', series: BEY, story: false }, ['Beyond · its spec']], 'a spec alone is published: said so')
off = await now(K.off, { items: [{ id: 'n1', name: 'About', t: 'Beech, and' }] })
check([off.live, off.shown.story, (await bells()).length], [true, false, 0], 'a story begun on it is told to nobody yet')
await now(K.off, { series: SIG })
off = await publish(K.off)
check([off.shown, (await bells()).map(b => b.body)], [{ by: 'here', series: SIG, story: true }, ['Series Beyond → Signature · its spec → RM 2,990']], 'published again it is, with the price it brings')
await now(K.off, { pub: false, items: [], rows: [] })
await now(K.off, { series: null })
// Carres has no feed and no tablet: published is published.
const forte = (await list('CAR')).rows[0]
await now(forte.key, { items: [{ id: 'n1', name: 'About', t: 'A sofa' }] }, { brand: 'CAR' })
const pubCar = await publish(forte.key, { brand: 'CAR' })
check([(await bells()).map(b => [b.name, b.title, b.body, b.ref_id]), pubCar.shown, pubCar.placed, pubCar.tablet, pubCar.copy], [[['Sia Josiah', `Mei published ${forte.name}`, 'Carres', `CAR:${forte.key}`]], undefined, undefined, undefined, undefined], 'Carres’ too, with nothing of a tablet')
await publish(forte.key, { brand: 'CAR' })
check(await bells(), [], 'once')

// Prices are the POS's to say: none is typed for 2990; Carres, without a POS, is as it was.
await saveNo(K.aria, (await read(K.aria)).rev, { price: '5990' }, /Its price comes from the POS/, 'no price is typed on a product of 2990’s')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_product_series_save('2990', $1, 1, '{"price": "3100"}'::jsonb)`, [SIG], /Its price comes from the POS/, 'nor on a series of its')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_product_series_save('2990', $1, 0, '{"name": "Winter", "price": "3300"}'::jsonb)`, [id(4243)], /Its price comes from the POS/, 'nor on one made here')
check(Number((await now(forte.key, { price: '4500' }, { brand: 'CAR' })).price), 4500, 'Carres’ is typed here')

// ── 2 · What an answer holds ────────────────────────────────────────────────────────────────────────────────────────
await now(K.aria, { pub: false })
await later()
const look = await ask()
check([look.products.map(p => p.modelName), look.gone, look.series, Object.keys(look).sort()], [['2392', 'ARIA'], [], [], ['gone', 'products', 'series', 'version']], 'the POS’s own story, back as it told it, and the one somebody picked a series for here; no series’ words nobody wrote')
const own = of(look, K.sofa)
check(own.story, {
  hero: null, sections: null, homesOn: true,
  items: [{ id: own.story.items[0].id, name: 'Featured', h: 'Lean back', t: 'It reclines', f: 'All the way', two: true, b1: 'Upright', b2: 'Reclined', m: img(8002, 'mp4'), p1: img(8001) },
    { id: own.story.items[1].id, name: 'Background', h: '', t: 'From Selat, the narrow water', f: '', two: false, b1: '', b2: '', m: null, p1: null }],
  homes: [{ id: id(8003), no: 1, photo: img(8003), area: 'Johor Bahru', lay: 'Condo', say: 'We love it', ok: true }],
}, 'in the POS’s own shape, word for word')
check([own.series, own.spec, own.modelName, own.category, Object.keys(own).sort()], [null, [], '2392', 'Sofa', ['category', 'modelId', 'modelName', 'rev', 'series', 'spec', 'stamp', 'story', 'updatedAt']], 'its series stays the POS’s: nobody published it here')
check(await peek1(`SELECT public.mkt_product_plain($1::jsonb) = s.content FROM public.pos_product_stories s WHERE s.model_erp_id = $2`, [JSON.stringify(own.story), K.sofa]), true, 'there and back it is the same story')
const sample = JSON.parse(await readFile(new URL('./pos-story.json', import.meta.url), 'utf8'))
check(await peek1('SELECT public.mkt_product_plain($1::jsonb)', [JSON.stringify(sample.content)]), sample.kept, 'and kept here as the receiver keeps one of the POS’s (src/lib/pos-sync/stories.test.ts)')
check([(await ask()).version, (await ask()).version, (await feed()).reads_since], [look.version, look.version, null], 'asked again it is the same; and looking turns nothing')
// One nobody published goes with the series it was put in here, and with nothing else; one nobody touched is not named.
check([of(look, K.aria).series, of(look, K.aria).spec, of(look, K.aria).story, of(look, K.aria).stamp[0], of(look, K.off), of(look, K.akka)], [2, [], null, 's', undefined, undefined], 'a draft: its series, and not a word of it; one that is where the POS has it again is not named')

// Words as a customer reads them.
const LONG = `${'🛋'.repeat(120)}end`
await now(K.aria, { series: SIG, items: [
  { id: 'n1', name: '  About ', h: ' Oak, all of it ', t: ' A bed of oak \n', f: '', two: false, b1: 'left over', b2: 'too' },
  { id: 'n2', name: 'Half written', h: '', t: '   ', f: 'nobody reads this yet' },
  { id: 'n3', name: 'x'.repeat(150), h: LONG.slice(0, 200), t: 'Long', f: '', two: true, b1: 'Up', b2: 'Down' }],
  secs: [{ id: 'n3', lay: 'left', tint: true, hide: true }, { id: 'n2', lay: 'text' }, { id: 'o1', lay: 'wide', own: 'text', h: 'More', t: 'Of it' }, { id: 'o2', lay: 'wide', own: 'text', h: 'Not for customers', t: 'yet', hide: true }, { id: 'n1', lay: 'text' }],
  rows: [{ id: 'frame', name: ' Frame ', v: 'Solid beech\nand oak ' }, { id: 'care', name: 'Care', v: '  ' }, { id: 'new', name: '', v: 'of what' }, { id: 'warranty', name: 'Warranty', v: '10 years' }], off: ['sizes'] })
await publish(K.aria)
await later()
const bed = of(await ask(), K.aria)
check(bed.spec, [{ name: 'Frame', text: 'Solid beech\nand oak' }, { name: 'Warranty', text: '10 years' }], 'its spec: each row that says something, in their order, by its name')
check(bed.story.items.map(x => [x.id, x.name.slice(0, 5), x.t, x.two, x.b1, x.b2]), [['n1', 'About', 'A bed of oak', false, '', ''], ['n3', 'xxxxx', 'Long', true, 'Up', 'Down']], 'its story: what says something, tidied; positions where it has two')
check([bed.story.items[1].h.length <= 200, LONG.startsWith(bed.story.items[1].h.slice(0, -2))], [true, true], 'never longer than the POS takes: it counts a sign as two')
check(bed.story.sections.map(s => [s.id, s.own ?? null, s.hide, s.h]), [['n3', null, true, ''], ['o1', 'text', false, 'More'], ['n1', null, false, '']], 'its long page as it is laid out; a hidden part written for it alone is nobody’s to read')
check([bed.series, bed.modelName, bed.category], [1, 'ARIA', 'Bedframe'], 'its kind, and the series it was published in')
check([/Mei|Josiah|josiah|staff|owner|by_name|half|Half|of what/.test(JSON.stringify(bed)), /"(24|28|CG-01|1A)"/.test(JSON.stringify(await ask()))], [false, false], 'nobody’s name, nothing half written, and none of the facts SKU Master knows')
await bells()
await now(K.aria, { series: BEY })
check(of(await ask(), K.aria).series, 1, 'a series that nobody published yet stays here')
await publish(K.aria)
check([of(await ask(), K.aria).series, (await bells()).map(b => b.body)], [2, ['Series Signature → Beyond · RM 2,990 → 3,990']], 'published, it goes')
// Its spec without a story; and a story begun since.
await now(K.off, { rows: [{ id: 'frame', name: 'Frame', v: 'Beech' }] })
await publish(K.off)
await later()
check([of(await ask(), K.off).spec, of(await ask(), K.off).story, of(await ask(), K.off).stamp.length], [[{ name: 'Frame', text: 'Beech' }], null, 32], 'one published with a spec alone has no story')
await now(K.off, { items: [{ id: 'n1', name: 'About', t: 'Beech is' }] })
await later()
check(of(await ask(), K.off).story, null, 'and none until it is published with one: its first words are not on a tablet by themselves')
await now(K.off, { pub: false, items: [], rows: [] })
await bells()
// A series made here is none the POS knows.
await as(U.mei, STAFF)
const winter = await one(`SELECT public.mkt_product_series_save('2990', $1, 0, '{"name": "Winter"}'::jsonb)`, [id(4242)])
await now(K.aria, { series: winter.id })
await publish(K.aria)
check([of(await ask(), K.aria).series, (await bells()).map(b => b.body)], [0, ['Series Beyond → Winter · RM 3,990 → no price']], 'the POS has three series and no more')
await now(K.aria, { series: SIG })
await publish(K.aria)
await bells()
// What a series says goes as soon as it rests — of the ones somebody wrote on here.
await about(1, { tone: 'Quiet. From RM2,990, as our price' })
check((await ask()).series, [], 'being typed, it waits')
await later()
const words = (await ask()).series
check(words.map(s => [s.series, s.name, s.tone, s.features, s.description.startsWith('2990’s Signature is the collection'), Object.keys(s).sort()]), [[1, '2990’s Signature', 'Quiet. From RM2,990, as our price', '', true, ['description', 'features', 'name', 'series', 'tone']]], 'its name, text, tone and features: that one alone')
check(figures(await ask()), [], 'NO PRICE IS AMONG IT, nor what is sold in which size: no such key anywhere in the answer')

// ── 3 · Its photos ──────────────────────────────────────────────────────────────────────────────────────────────────
const F = n => id(6000 + n)
const send = async (n, name, mime = 'image/jpeg', user = U.mei) => {
  await asSystem()
  await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, $3::jsonb)`, [`product/${F(n)}/${name}`, user, JSON.stringify({ size: 1234, mimetype: mime })])
  return { id: F(n), path: `product/${F(n)}/${name}` }
}
const copies = async (key, done = [], user = U.mei, actions = STAFF) => { await as(user, actions); return one(`SELECT public.mkt_product_copies($1, $2::text[])`, [key, done]) }
const intoPublic = name => q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('product-stories', $1, '{"size": 1234, "mimetype": "image/jpeg"}')`, [name])
const inPublic = async () => (await peek(`SELECT name FROM public.file_objects WHERE bucket_id = 'product-stories' ORDER BY name`)).map(r => r.name)
/** What the app does with it: the copies made, the ones over taken away, and said so. */
const sync = async (key, user = U.mei, actions = STAFF) => {
  const plan = await copies(key, [], user, actions)
  await as(user, actions)
  for (const f of plan.make) await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('product-stories', $1, (SELECT o.metadata FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = $2))`, [f.name, f.from])
  for (const n of plan.drop) await q(`DELETE FROM public.file_objects WHERE bucket_id = 'product-stories' AND name = $1`, [n])
  return [plan, await copies(key, plan.make.map(f => f.name), user, actions)]
}
const [P1F, P2F, P3F, P4F, FILM, H1, H2, GIF] = [await send(1, 'front.jpg'), await send(2, 'side.png', 'image/png'), await send(3, 'unused.jpg'), await send(4, 'later.jpg'), await send(5, 'recline.mp4', 'video/mp4'), await send(6, 'home.jpg'), await send(7, 'noyes.jpg'), await send(8, 'spin.gif', 'image/gif')]
let t = await now(K.table, { rows: [{ id: 'top', name: 'Top', v: 'Oak' }], photos: [P1F], hero: F(1) })
await publish(K.table)
await later()
check([(await read(K.table)).copy, await copies(K.table), of(await ask(), K.table).spec], [false, { make: [], drop: [] }, [{ name: 'Top', text: 'Oak' }]], 'a spec has no photo: none is made public for it')
await now(K.table, { pub: false })
t = await now(K.table, { items: [{ id: 'a', name: 'Table top', t: 'Oak', m: F(1) }, { id: 'b', name: 'Chairs', t: 'Four', m: F(5), two: true, p1: F(2), b1: 'In', b2: 'Out' }, { id: 'c', name: 'Moves', t: 'It turns', m: F(8) }, { id: 'd', name: 'Not yet', t: '', m: F(3) }],
  photos: [P1F, P2F, P3F, FILM, GIF], hero: null, rows: [], homes: [{ ...H1, area: 'Klang', lay: 'Terrace', say: 'So bright', ok: true }, { ...H2, area: 'Ipoh', lay: 'Condo', say: 'Do not show me', ok: false }], series: BEY })
check([t.copy, await copies(K.table)], [false, { make: [], drop: [] }], 'a draft has no public copy of anything')
await publish(K.table)
await bells()
check((await read(K.table)).copy, true, 'published: its photos want copying')
await as(U.siti, VIEW)
await refuses(`SELECT public.mkt_product_copies($1, '{}')`, [K.table], /not open to your account/, 'by whoever may write')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_product_copies(NULL, '{}')`, [], /Which product/, 'one at a time')
const plan = await copies(K.table)
check(plan.make.map(f => f.from).sort(), [P1F, P2F, FILM, H1].map(f => f.path).sort(), 'the photos its story shows, its film, the home with a yes: not the one nothing names, not a draft item’s, no home without a yes, none a tablet cannot show')
check([plan.make.every(f => /^[0-9a-f-]{36}\.(jpg|png|mp4)$/.test(f.name)), plan.make.some(f => [K.table, F(1), F(2), F(5), F(6)].some(x => f.name.includes(x))), await copies(K.table)], [true, false, plan], 'under names that tell nothing; asked again, the same')
// The public bucket takes what was asked for, and nothing else.
const file = plan.make[0].name
await as(U.mei, STAFF)
await refuses(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('product-stories', $1, '{"size": 1, "mimetype": "image/jpeg"}')`, [`${id(1)}.jpg`], /row-level security/, 'nobody puts a file of their own there')
await as(U.siti, VIEW)
await refuses(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('product-stories', $1, '{"size": 1, "mimetype": "image/jpeg"}')`, [file], /row-level security/, 'nor one asked for without Edit')
await as(null, [], 'anon')
check(await q(`SELECT * FROM public.file_objects WHERE bucket_id = 'product-stories'`).catch(e => e.message.includes('permission denied') ? [] : [e]), [], 'and a stranger lists none of it')
// Until the copies are there the story waits: a tablet never opens it without its photos.
const early = await ask()
check([of(early, K.table), early.gone], [undefined, []], 'its photos are being copied: it is not in the answer, nor taken back')
await as(U.mei, STAFF)
await intoPublic(file)
check((await copies(K.table, plan.make.map(f => f.name))).make.length, 3, 'only a copy that arrived is one')
await sync(K.table)
check([(await read(K.table)).copy, (await inPublic()).length], [false, 4], 'all there')
const oak = storyOf(await ask(), K.table)
const nameOf = async f => (await peek(`SELECT name FROM public.mkt_product_copies WHERE source = $1 AND off_at IS NULL`, [f.path]))[0]?.name
const at = async f => ({ key: `product-stories/${await nameOf(f)}`, kind: f.path.endsWith('mp4') ? 'video' : 'image' })
check(oak.items.map(x => [x.id, x.m, x.p1]), [['a', await at(P1F), null], ['b', await at(FILM), await at(P2F)], ['c', null, null]], 'and in the story, each where it stands')
check(oak.homes, [{ id: F(6), no: 1, photo: await at(H1), area: 'Klang', lay: 'Terrace', say: 'So bright', ok: true }], 'the home that said yes, and it alone')
check([oak.hero, /Ipoh|Do not show|product\/|noyes|spin/.test(JSON.stringify(oak))], [null, false], 'its cover is the first picture it shows, as the POS comes to it by itself; nothing of the rest')
await now(K.table, { hero: F(2) })
check(storyOf(await ask(), K.table).hero, await at(P2F), 'a main photo picked is named')
await now(K.table, { hero: null })
await as(U.mei, STAFF)
await q(`DELETE FROM public.file_objects WHERE bucket_id = 'product-stories' AND name = $1`, [file])
check((await inPublic()).includes(file), true, 'a copy that is shown is nobody’s to take away')
// A photo that never arrives: after a while the story goes without it.
await now(K.table, { photos: [P1F, P2F, P3F, FILM, GIF, P4F], items: [...(await read(K.table)).items, { id: 'e', name: 'Later', t: 'A photo on its way', m: F(4) }] })
check(of(await ask(), K.table), undefined, 'a photo more: it waits for its copy')
await copies(K.table)
await later('11 minutes')
check(storyOf(await ask(), K.table).items.map(x => x.m?.kind ?? null), ['image', 'video', null, null], 'eleven minutes on it goes without')
const lost = await nameOf(P4F)
const anew = await copies(K.table)
check([anew.make.length, anew.make[0].from, anew.make[0].name !== lost, anew.drop], [1, P4F.path, true, []], 'and the copy is asked for again, under another name')
await sync(K.table)

// ── 4 · The switch ──────────────────────────────────────────────────────────────────────────────────────────────────
// The POS tells four stories: of one nobody wrote here, two that somebody did — a draft, and one that is published —, and a fourth.
const tell = (n, t, more = {}) => ({ hero: null, homes: [], items: [{ name: 'About', h: '', t, f: '', b1: '', b2: '', m: img(n), p1: null }], ...more })
const P2 = { id: 'st-2', modelId: K.makoto, modelName: 'Makoto', series: 3, price: 4990, content: tell(8010, 'The POS tells of Makoto') }
const P3 = { id: 'st-3', modelId: K.akka, modelName: 'AKKA-FIRM', category: 'Mattress', series: 1, price: 2990, content: tell(8011, 'The POS tells of Akka') }
const P4 = { id: 'st-4', modelId: K.pillow, modelName: 'Pillow', category: 'Sofa Accessory', series: 2, price: 3990, content: tell(8012, 'The POS tells of a pillow') }
check((await push([P1])).outcome, 'applied', 'before the switch a push is taken in as ever')
let mk = await now(K.makoto, { items: [{ id: 'n1', name: 'About', t: 'A draft of ours' }], series: SIG })
await now(K.akka, { items: [{ id: 'n1', name: 'About', t: 'Ours, published' }] })
await publish(K.akka)
await bells()
await push([P1, P2, P3, P4])
check([mk.live, (await read(K.makoto)).items[0].t, (await read(K.pillow)).items[0].t, (await read(K.pillow)).tablet], [false, 'A draft of ours', 'The POS tells of a pillow', null], 'as until today: ours where somebody wrote, the POS’s else, nothing said of the tablets')
await later()

const first = await ask()
check(first.products.map(p => [p.modelName, p.story?.items[0].t, p.series]), [['2392', 'It reclines', null], ['ARIA', 'A bed of oak', 1], ['AKKA-FIRM', 'Ours, published', null], ['Pillow', 'The POS tells of a pillow', null], ['Oak', 'Oak', 2]],
  'what a customer may read: ours, the POS’s own; of the one with a draft of ours, nothing: the POS’s story of it stays')
check([(await ask('no version of ours')).products.length, (await feed()).reads_since], [5, null], 'a version it was never given turns nothing')
await now(K.table, { homesOn: false })
const second = await ask()
check([second.version === first.version, (await ask(first.version)).products?.length, (await feed()).reads_since], [false, 5, null], 'nor one that is not the last: it has something older')
check([(await ask(second.version)).same, (await feed()).reads_since, (await read(K.table)).tablet], [true, null, null], 'nor a look by hand that names the last: the POS of today does not tell its prices apart, and does not read')
// Its new version does: what else it says stands here where nobody here said otherwise.
const PRICES = { series: { 1: 2990, 2: 3990, 3: 4990 }, products: { [K.makoto]: 6990 } }
const POS_SAYS = { prices: PRICES, seriesOf: { [K.sofa]: 2, [K.makoto]: 3, [K.akka]: 1, [K.pillow]: 2, [K.gone]: 1, [id(4040)]: 2 },
  series: [{ series: 1, name: '2990’s Signature, renamed there', description: 'x', tone: '', features: '' }, { series: 2, name: "2990's Beyond", description: 'As the POS has it', tone: 'Bold', features: 'One idea further' }, { series: 9, name: 'Nobody’s', description: '', tone: '', features: '' }] }
let r = await push([P1, P2, P3, P4], POS_SAYS)
check([r.outcome, r.stories, r.prices], ['applied', 4, 'changed'], 'it tells its prices beside its stories')
check((await list()).series.map(s => [s.no, s.name, s.tone, Number(s.price)]), [[1, '2990’s Signature', 'Quiet. From RM2,990, as our price', 2990], [2, "2990's Beyond", 'Bold', 3990], [3, '2990’s Atelier', '', 4990], [null, 'Winter', '', 0]],
  'the words of a series are the POS’s until somebody writes on it here')
check([(await read(K.makoto)).asks, (await read(K.sofa)).asks, (await read(K.makoto)).series, (await read(K.akka)).series, (await read(K.akka)).shown], [6990, null, SIG, SIG, { by: 'pos', series: SIG, story: true }], 'a design’s own price is known; a series picked here stands, and where none was the POS’s does, published or not')
check((await push([P1, P2, P3, P4], POS_SAYS)).prices, 'same', 'and the same prices are no news')
// Which products stand in a series, story or no story: they follow the POS until somebody picks another here — or none, or puts it back.
const place = async (key, to) => { await as(U.mei, STAFF); return (await one(`SELECT public.mkt_product_put('2990', $1::jsonb)`, [JSON.stringify([{ key, series: to }])]))[0] }
await push([P1, P2, P3, P4], { ...POS_SAYS, seriesOf: { ...POS_SAYS.seriesOf, [K.off]: 2 } })
check([(await read(K.off)).series, (await read(K.off)).placed, of(await ask(), K.off)], [BEY, false, undefined], 'one without a story stands where the POS has it, and is not named to it')
check([(await place(K.off, null)).series, (await read(K.off)).placed, of(await ask(), K.off).series], [null, true, 0], 'taken out of it here, that is a pick')
await push([P1, P2, P3, P4], { ...POS_SAYS, seriesOf: { ...POS_SAYS.seriesOf, [K.off]: 2 } })
check([(await read(K.off)).series, (await place(K.off, BEY)).placed, of(await ask(), K.off)], [null, false, undefined], 'which no push undoes; put back, it is none any more')
await push([P1, P2, P3, P4], { ...POS_SAYS, seriesOf: { ...POS_SAYS.seriesOf, [K.off]: 1 } })
check((await read(K.off)).series, SIG, 'and moves with the POS again')
await push([P1, P2, P3, P4], POS_SAYS)
check((await read(K.off)).series, null, 'out of every one, too')
await later()

const DRAFT = (await read(K.makoto)).telling
const before = await peek('SELECT * FROM public.mkt_product_stories ORDER BY model_key')
const third = await ask()
check([third.version, third.series.map(s => s.series)], [second.version, [1]], 'the answer is the same: what the POS says itself is not told back')
const turned = await ask(third.version)
check([(await feed()).reads_since !== null, turned.gone, turned.products.length], [true, [K.off], 6], 'the last one is in place there: from now on it reads from here; what an answer told once and tells no more is named as gone')
const bare = ({ updatedAt, rev, ...s }) => s
check(turned.products.filter(p => p.modelId !== K.makoto).map(bare), third.products.map(bare), 'every product of the answer before word for word as it was')
check(await peek1('SELECT public.mkt_product_plain($1::jsonb) = $2::jsonb', [JSON.stringify(storyOf(turned, K.makoto)), JSON.stringify(P2.content)]), true, 'and the POS’s own of the one that had a draft here: nothing on a tablet changes by it')

const mine = await read(K.sofa)
check([mine.telling !== '', mine.live, mine.pos, mine.kept, mine.series, mine.shown, mine.placed, mine.tablet.is, mine.by], [true, true, null, [], BEY, { by: 'pos', series: BEY, story: true }, false, 'on', null], 'the POS’s story is ours now, published as it was, in its series, and on the tablets')
check([mine.items.map(x => [x.name, x.t, x.m, x.p1]), mine.photos.map(f => f.pos), mine.homes.map(h => [h.area, h.ok, h.lost ?? false])], [[['Featured', 'It reclines', id(8002), id(8001)], ['Background', 'From Selat, the narrow water', null, null]], [PIC(8002, 'mp4'), PIC(8001)], [['Johor Bahru', true, false]]], 'with its photos at the POS’s address and its home’s yes')
mk = await read(K.makoto)
check([mk.items[0].t, mk.live, mk.kept.length, mk.kept[0].id === DRAFT, mk.kept[0].by, mk.series, mk.shown.series], ['The POS tells of Makoto', true, 1, true, 'Mei', SIG, ATE], 'a draft of ours gives way to what stands on the tablets, and is set aside; the series picked here waits for Publish')
check([(await read(K.akka)).items[0].t, (await read(K.akka)).kept], ['Ours, published', []], 'one published here stays: it is what the tablets have')
const untouched = before.filter(x => [K.aria, K.table, K.akka].includes(x.model_key))
check((await peek('SELECT * FROM public.mkt_product_stories WHERE model_key = ANY ($1) ORDER BY model_key', [[K.aria, K.table, K.akka]])).map(x => [x.name, x.rev, x.out_by]), untouched.map(x => [x.name, x.rev, x.out_by]), 'and nothing of ours was touched')

// ── 5 · Written here, read there ────────────────────────────────────────────────────────────────────────────────────
/** A round of the POS's: it asks with what it has, puts the answer in, and says so with the next. */
let have = turned.version
const round = async (not = []) => { const x = await ask(have, not); if (!x.same) have = x.version; return x }
const state = async key => (await read(key)).tablet.is
await now(K.sofa, { items: [{ ...mine.items[0], t: 'It reclines, all the w' }, mine.items[1]] })
check([await state(K.sofa), of(await round(), K.sofa)], ['way', undefined], 'a sentence being typed waits')
check([(await round()).same, await state(K.sofa), (await read(K.aria)).tablet.is], [true, 'way', 'on'], 'the tablets keep the one before; the others are as they were')
await later()
check([storyOf(await round(), K.sofa).items[0].t, await state(K.sofa)], ['It reclines, all the w', 'way'], 'it rests: it goes')
check([(await round()).same, await state(K.sofa)], [true, 'on'], 'and is on the tablets once the POS says so, not before')
// Its spec, word by word as its story is.
await now(K.sofa, { rows: [{ id: 'frame', name: 'Frame', v: 'Bee' }] })
check(of(await round(), K.sofa), undefined, 'a row being typed waits too')
await round()
await now(K.sofa, { rows: [{ id: 'frame', name: 'Frame', v: 'Beech' }] })
await later()
check([of(await round(), K.sofa).spec, (await round()).same, await state(K.sofa)], [[{ name: 'Frame', text: 'Beech' }], true, 'on'], 'and goes when it rests')
// A yes taken back waits for nothing, whatever is typed after it.
await now(K.table, { homesOn: true })
await round(); await round()
check([await state(K.table), (await read(K.table)).homes.map(h => h.ok)], ['on', [true, false]], 'a home on the tablets')
const homeFile = await nameOf(H1)
let homes = (await read(K.table)).homes
await now(K.table, { homes: homes.map(h => ({ ...h, ok: false })) })
await now(K.table, { items: [{ ...(await read(K.table)).items[0], t: 'Oak, and typing on' }, ...(await read(K.table)).items.slice(1)] })
const undone = storyOf(await round(), K.table)
check([undone.homes, undone.items[0].t], [[], 'Oak, and typing on'], 'taken back: gone with the next answer, in the middle of a sentence')
const over = await copies(K.table)
check(over, { make: [], drop: [homeFile] }, 'and its photo from the public bucket at once')
await sync(K.table)
check((await inPublic()).includes(homeFile), false, 'it is not there any more')
await round()
await now(K.table, { items: [{ ...(await read(K.table)).items[0], t: 'Oak, typed again' }, ...(await read(K.table)).items.slice(1)] })
await later('5 seconds')
await round()
await later('5 seconds')
await now(K.table, { items: [{ ...(await read(K.table)).items[0], t: 'Oak, typed agai' }, ...(await read(K.table)).items.slice(1)] })
check(of(await round(), K.table), undefined, 'once it is gone there too, words wait again')
await later()
await round(); await round()
// A photo in another's place: the old one stays public until the tablets have the story without it.
const [P9F] = [await send(9, 'new-front.jpg')]
const old = await nameOf(P1F)
t = await read(K.table)
await now(K.table, { photos: [...t.photos, P9F], items: t.items.map(x => (x.id === 'a' ? { ...x, m: F(9) } : x)) })
check([(await copies(K.table)).drop, (await sync(K.table))[1], await state(K.table)], [[], { make: [], drop: [] }, 'way'], 'it is on a tablet still')
check([storyOf(await round(), K.table).items[0].m, (await read(K.table)).copy], [await at(P9F), false], 'the new one goes')
await round()
check([await state(K.table), (await read(K.table)).copy, (await sync(K.table))[0].drop, (await inPublic()).includes(old)], ['on', true, [old], false], 'and once it is there, the old one is taken away')

// Taken back: a draft, one the ERP takes off its list. Turned off in the POS it is told all the same.
await now(K.table, { pub: false })
const back = await round()
check([back.gone, of(back, K.table).story, of(back, K.table).series, await state(K.table), (await copies(K.table)).drop.length], [[K.off], null, 2, 'leaving', (await inPublic()).length], 'a story taken back: the product stays in the series picked here, without a word, and all its photos go')
check([(await round()).same, await state(K.table)], [true, null], 'gone there: nothing to say')
await sync(K.table)
check(await inPublic(), [], 'nothing of a draft is public')
await publish(K.table)
await sync(K.table)
await later()
const again = await round()
check([again.gone, storyOf(again, K.table).items[0].t], [[K.off], 'Oak, typed agai'], 'published again it is back')
await round()
await now(K.sofa, { pub: false })
check([(await round()).gone, await state(K.sofa)], [[K.sofa, K.off], 'leaving'], 'one nobody put in a series here is named as gone')
await publish(K.sofa)
await round(); await later('2 minutes'); await round()
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = now() WHERE erp_id = $1', [K.table])
check([(await round()).same, await state(K.table)], [true, 'leaving'], 'a product that is no more: nothing was written here, and it is not looked for at once')
await later('11 minutes')
check([(await round()).gone, (await copies(K.table)).drop.length > 0], [[K.off, K.table], true], 'but within ten minutes; it takes its story along')
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = NULL WHERE erp_id = $1', [K.table])
await later('11 minutes')
await sync(K.table)
await round(); await round()
await asSystem()
await q('UPDATE public.erp_product_models SET active = false WHERE erp_id = $1', [K.pillow])
check([await state(K.pillow), (await round()).same], ['off', true], 'one turned off in the POS is on no shelf, and never said to be on the tablets')
await asSystem()
await q('UPDATE public.erp_product_models SET active = true WHERE erp_id = $1', [K.pillow])

// One it could not put in: the page never says that it is there.
await now(K.pillow, { items: [{ ...(await read(K.pillow)).items[0], t: 'Ours of the pillow' }] })
await later()
await round()
await round([K.pillow])
check([await state(K.pillow), await state(K.sofa)], ['other', 'on'], 'the POS says which: it is not on the tablets')
await round([K.pillow])
check(await state(K.pillow), 'other', 'for as long as it says so')
await round()
check(await state(K.pillow), 'on', 'and there it is, once it is')

// A series: of a published one with Publish, of any other as it is picked; its words as they rest.
await now(K.aria, { series: ATE })
check([(await round()).same, (await read(K.aria)).shown.series], [true, SIG], 'a published one waits for a press')
await publish(K.aria)
check([of(await round(), K.aria).series, (await round()).same], [3, true], 'and goes with it')
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_put('2990', $1::jsonb)`, [JSON.stringify([{ key: K.off, series: ATE }])])
const put = await round()
check([of(put, K.off).series, of(put, K.off).story, of(put, K.off).spec, (await read(K.off)).tablet.is], [3, null, [], null], 'one with nothing published goes with the series it was put in, and nothing is said of it on its page')
await round()
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_put('2990', $1::jsonb)`, [JSON.stringify([{ key: K.off, series: null }])])
check(of(await round(), K.off).series, 0, 'out of it again, it is in none')
await round()
await about(2, { feat: 'One idea further, always' })
check([(await round()).same, (await later(), (await round()).series.map(s => [s.series, s.features]))], [true, [[1, ''], [2, 'One idea further, always']]], 'the words of a series, once they rest')
await round()

// ── 6 · What the POS still pushes: its prices, and nothing else ─────────────────────────────────────────────────────
const table = () => peek('SELECT story_id, model_erp_id, series, price::int AS price, content FROM public.pos_product_stories ORDER BY model_erp_id')
const had = await table()
check(had.map(x => [x.model_erp_id, x.series, x.price]), [[K.sofa, 2, 3990], [K.aria, 3, 4990], [K.akka, 1, 2990], [K.makoto, 3, 6990], [K.pillow, 2, 3990], [K.table, 2, 3990]], 'what the report and Performance read of 2990’s stories is what the tablets have, at what the POS asks')
check(had[0].content.items[0].t, 'It reclines, all the w', 'its words too')
r = await push([{ ...P1, content: tell(8020, 'Changed in the POS after all') }], { prices: PRICES, series: [{ series: 3, name: 'Changed there', description: '', tone: '', features: '' }], seriesOf: { [K.off]: 1 } })
check([r, (await read(K.sofa)).items[0].t, (await read(K.sofa)).kept.length, (await list()).series[2].name, (await list()).rows.find(x => x.key === K.off).series], [{ outcome: 'applied', prices: 'same' }, 'It reclines, all the w', 0, '2990’s Atelier', null], 'a story, a series, a place it still sends is not read: they are written here')
check(await table(), had, 'nor do they reach the feed’s table')
r = await push(null, { prices: { series: { 1: 2990, 2: 4190, 3: 4990 }, products: { [K.aria]: 7490 } } })
check([r.prices, (await list()).series.map(s => Number(s.price)), (await read(K.aria)).asks, (await read(K.makoto)).asks], ['changed', [2990, 4190, 4990, 0], 7490, null], 'its prices are: here they stand as it has them')
check((await table()).map(x => x.price), [4190, 7490, 2990, 4990, 4190, 4190], 'and in the feed’s table')
check([(await round()).same, await state(K.aria)], [true, 'on'], 'a price that changes there is nothing to give back')
await bells()
await now(K.aria, { series: BEY })
await publish(K.aria)
check((await bells()).map(b => b.body), ['Series Atelier → Beyond · RM 7,490 → 4,190'], 'and the notice says the POS’s figures')
await now(K.aria, { series: ATE })
await publish(K.aria)
await bells(); await round(); await round()
const stale = { snapshotAt: '2020-01-01T00:00:00Z', prices: { series: {}, products: {} } }
await as(null, [], 'service_role')
check([(await one('SELECT public.pos_feed_heard($1::jsonb)', [JSON.stringify(stale)])).outcome, (await read(K.aria)).asks], ['stale', 7490], 'an old delivery changes nothing')
for (const none of ['{}', '{"snapshotAt": "2027-01-01T00:00:00Z"}', '{"snapshotAt": "2027-01-01T00:00:00Z", "prices": 3990}']) {
  await as(null, [], 'service_role')
  await refuses('SELECT public.pos_feed_heard($1::jsonb)', [none], /A delivery is a snapshotAt, with a list of stories or prices/, 'one that is none is refused')
}
const toldThere = async key => (await table()).find(x => x.model_erp_id === key)
await now(K.aria, { pub: false })
await round()
check([await toldThere(K.aria), (await table()).length], [undefined, 5], 'a story taken back goes from the feed’s table')
await round()

// ── 7 · Little is written of it, and it can be turned back ──────────────────────────────────────────────────────────
const logs = () => peek("SELECT status, message FROM public.erp_sync_events WHERE doc_no = 'products-to-pos' ORDER BY id")
const many = await logs()
check([many[0], many.at(-1)], [{ status: 'applied', message: '2 products given to the POS' }, { status: 'applied', message: '1 product given to the POS' }], 'a line when something is given')
check(many.some(x => x.message === '1 taken back'), true, 'or taken back')
await round(); await round(); await round()
check((await logs()).length, many.length, 'none for asking')
// Asked again with nothing written since, it does not look through everything again.
await later('2 minutes'); await round(); await later('5 minutes')
const quietly = await feed()
await round()
const after = await feed()
check([+after.looked_at === +quietly.looked_at, +after.read_at > +quietly.read_at, after.given], [true, true, quietly.given], 'nothing was written: that it asked is noted, and no product is read')
await now(K.sofa, { rows: [{ id: 'frame', name: 'Frame', v: 'Beech, dried' }] })
await later()
check([of(await round(), K.sofa).spec[0].text, +(await feed()).looked_at > +after.looked_at], ['Beech, dried', true], 'something was: it is')
await round()
await asSystem()
await q('ALTER TABLE public.erp_sync_events ADD CONSTRAINT no_more CHECK (doc_no <> $$products-to-pos$$) NOT VALID')
await publish(K.aria)
check([of(await round(), K.aria).series, (await logs()).length > many.length], [3, true], 'and a log that fails stops no product')
await round()
check(await state(K.aria), 'on', 'there it is')

await asSystem()
await q("UPDATE public.pos_feed_state SET reads_since = 'infinity', given = NULL WHERE feed = 'product-stories'")
check([await ask(have), await ask()], [{ off: true }, { off: true }], 'held off: whatever the POS asks, it is given nothing')
await push([{ ...P1, content: tell(8050, 'The POS tells again') }, { ...P2, modelId: K.off, id: 'st-8', content: tell(8051, 'And of this one') }], { prices: PRICES })
let s = await read(K.sofa)
check([s.tablet, s.items[0].t, s.pos !== null, (await read(K.off)).items[0].t], [null, 'It reclines, all the w', true, 'And of this one'], 'as before the switch: what was written here stays, the POS’s story stands beside it')
check((await save(K.sofa, s.rev, { telling: '' })).items[0].t, 'The POS tells again', 'and may be shown again')
await asSystem()
await q("UPDATE public.pos_feed_state SET reads_since = NULL WHERE feed = 'product-stories'")
const open = await ask(have)
check([open.products.length > 0, open.gone, (await feed()).reads_since], [true, [], null], 'opened again, it turns when the POS says that it has an answer, and not before')
await ask(open.version)
check([(await feed()).reads_since !== null, (await read(K.sofa)).items[0].t], [true, 'The POS tells again'], 'as the first time')

// ── 8 · Both sides ──────────────────────────────────────────────────────────────────────────────────────────────────
// The POS's database, as the POS has it: its story tables (its migrations 0229 and 0236), our push of 24 December and, new, what reads
// from the portal. pg_net, pg_cron and the Vault stand in: a question waits in net.asked until serve() has answered it.
const pos = new PGlite()
const pq = async (text, params = []) => (await pos.query(text, params)).rows
const p1 = async (text, params = []) => Object.values((await pq(text, params))[0] ?? { x: undefined })[0]
await pos.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA net; CREATE SCHEMA cron; CREATE SCHEMA vault; CREATE SCHEMA extensions;
  CREATE TABLE net._http_response (id bigint PRIMARY KEY, status_code integer, timed_out boolean, error_msg text, content text);
  CREATE TABLE net.asked (id bigserial PRIMARY KEY, method text, url text, headers jsonb, body jsonb);
  CREATE FUNCTION net.http_get(url text, params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds integer DEFAULT 5000) RETURNS bigint LANGUAGE sql STRICT AS
    $$ INSERT INTO net.asked (method, url, headers) VALUES ('GET', url, headers) RETURNING id $$;
  CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds integer DEFAULT 5000) RETURNS bigint LANGUAGE sql STRICT AS
    $$ INSERT INTO net.asked (method, url, headers, body) VALUES ('POST', url, headers, body) RETURNING id $$;
  CREATE TABLE cron.job (jobname text PRIMARY KEY, schedule text, command text);
  CREATE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS
    $$ INSERT INTO cron.job VALUES (n, s, c) ON CONFLICT (jobname) DO UPDATE SET schedule = excluded.schedule, command = excluded.command RETURNING 1::bigint $$;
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
`)
const side = async name => (await readFile(new URL('../../docs/pos-sync/2990s-side/' + name, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await pos.exec(await side('01_product_stories_push.sql'))
const FIRST = '0241_products_from_marketing_view.sql'
const NEW = async () => { for (const f of [FIRST, '0242_the_pos_says_what_it_has.sql']) await pos.exec(await side(f)) }

// AS THE TWO ARE TODAY (27 December): the POS has one story, the 2392's, in Beyond; its other products stand in no series; nobody wrote a word of
// 2990's here. The POS's words of its series are ours but for the look of an apostrophe.
await asSystem()
await db.exec("DELETE FROM public.mkt_product_stories s USING public.mkt_subsidiaries b WHERE b.id = s.subsidiary_id AND b.code = '2990'; DELETE FROM public.mkt_product_tablets; DELETE FROM public.mkt_product_copies; DELETE FROM public.file_objects WHERE bucket_id = 'product-stories'; DELETE FROM public.pos_product_stories; DELETE FROM public.mkt_product_series WHERE pos_no IS NULL; ALTER TABLE public.erp_sync_events DROP CONSTRAINT no_more")
await q(`UPDATE public.mkt_product_series SET tone = '', features = '', description = 'What ' || name || ' says.', updated_by = NULL, by_name = NULL WHERE pos_no IN (1, 2, 3)`)
await q("UPDATE public.mkt_product_series SET name = '2990’s Beyond' WHERE pos_no = 2")
await pq("INSERT INTO product_series (series, name, description, updated_at) VALUES (0, 'Non-series', '', $1), (1, '2990''s Signature', 'What 2990''s Signature says.', $1), (2, '2990''s Beyond', 'What 2990''s Beyond says.', $1), (3, '2990''s Atelier', 'What 2990''s Atelier says.', $1)", ['2026-12-25T00:00:00Z'])
const KEY = await p1("SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'vp_product_stories_key'")
await q("UPDATE public.pos_feed_state SET key_sha256 = $1, snapshot_at = NULL, reads_since = NULL, given = NULL, read_at = NULL, looked_at = NULL, prices = '{}'", [createHash('sha256').update(KEY).digest('hex')])

/** What the receiver makes of a story pushed (customerContent, lib/pos-sync/stories.ts), and of a delivery (parseStoryDelivery). */
const media = v => (v?.key ? { key: v.key, kind: v.kind } : null)
const received = c => ({ hero: media(c.hero), items: c.items.filter(x => x.name.trim() && x.t.trim()).map(x => ({ name: x.name, h: x.h, t: x.t, f: x.f, b1: x.two ? x.b1 : '', b2: x.two ? x.b2 : '', m: media(x.m), p1: x.two ? media(x.p1) : null })),
  homes: c.homes.filter(h => h.ok && h.photo).map(h => ({ area: h.area, lay: h.lay, say: h.say, photo: media(h.photo) })) })
let down = false
const pushed = []
/** The portal's two addresses: every question of the POS's that waits, answered. They stand behind Vercel's door: where the tag of a question is
 * the answer's, the door says 304, and no tag gets past it (found on production, 2 January 2027). */
const serve = async () => {
  for (const a of await pq('SELECT * FROM net.asked ORDER BY id')) {
    let out
    if (down) out = [500, '{"error":"a database fault"}']
    else if (createHash('sha256').update(a.headers['x-sync-secret']).digest('hex') !== (await feed()).key_sha256) out = [401, '{"error":"Unauthorized"}']
    else if (a.method === 'GET') {
      const q = new URL(a.url).searchParams
      const x = await ask(q.get('have'), (q.get('not') ?? '').split(',').filter(Boolean))
      out = x.off ? [503, '{"error":"held off"}'] : x.same || a.headers['If-None-Match'] === `"${x.version}"` ? [304, null] : [200, JSON.stringify({ ...x, mediaBase: 'https://cdn.houzsventure.com/product-stories' })]
    } else {
      pushed.push(Object.keys(a.body).sort())
      await as(null, [], 'service_role')
      const x = await one('SELECT public.pos_feed_heard($1::jsonb)', [JSON.stringify({ ...a.body, ...(a.body.stories ? { stories: a.body.stories.map(y => ({ ...y, content: received(y.content) })) } : {}) })])
      out = [200, JSON.stringify(x)]
    }
    await pq('INSERT INTO net._http_response (id, status_code, content) VALUES ($1, $2, $3)', [a.id, ...out])
  }
  await pq('DELETE FROM net.asked')
}
/** Half a minute at the POS; and its push, once a minute. */
const tick = async () => { const said = await p1('SELECT vp_feed.pull_portal_products()'); await serve(); return said }
const pushes = async () => { await pq('SELECT vp_feed.push_product_stories()'); await serve(); const said = await p1('SELECT vp_feed.push_product_stories()'); await serve(); return said }
const live = async key => (await pq('SELECT * FROM product_stories WHERE model_id = $1 AND archived_at IS NULL', [key]))[0]
const seriesAt = key => p1('SELECT series FROM product_series_models WHERE model_id = $1', [key])
const specAt = async key => (await p1('SELECT spec FROM product_specs WHERE model_id = $1', [key])) ?? null
/** What the POS's own schema of a story takes (contentSchema): anything else reads there as a story with nothing in it. */
const fits = c => {
  const text = (v, n) => typeof v === 'string' && v.length <= n
  const pic = v => v === null || (/^product-stories\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|mov|webm)$/.test(v.key) && ['image', 'video'].includes(v.kind))
  const name = v => text(v, 64) && v.length > 0
  return pic(c.hero) && typeof c.homesOn === 'boolean'
    && c.items.length <= 100 && c.items.every(x => name(x.id) && text(x.name, 200) && text(x.h, 200) && text(x.t, 20_000) && text(x.f, 20_000) && typeof x.two === 'boolean' && text(x.b1, 200) && text(x.b2, 200) && pic(x.m) && pic(x.p1))
    && (c.sections === null || (c.sections.length <= 200 && c.sections.every(x => name(x.id) && (x.own === undefined || ['text', 'pic'].includes(x.own)) && text(x.h, 200) && text(x.t, 20_000) && pic(x.m) && ['text', 'wide', 'left', 'right'].includes(x.lay) && typeof x.tint === 'boolean' && typeof x.hide === 'boolean')))
    && c.homes.length <= 500 && c.homes.every(h => name(h.id) && Number.isInteger(h.no) && h.no >= 1 && pic(h.photo) && text(h.area, 200) && text(h.lay, 200) && text(h.say, 1000) && h.ok === true)
}
const posItem = (n, name, t, more = {}) => ({ id: 'i' + n, name, h: '', t, f: '', two: false, b1: 'Upright', b2: 'Reclined', m: null, p1: null, pics: [], ...more })
const blank = { draft: false, price: null, photos: [img(8100)], hero: null, items: [], sections: null, homesOn: true, homes: [] }
const put1 = async (key, name, category, no, content) => {
  const sid = await p1('INSERT INTO product_stories (model_id, model_name, category, series, content, updated_by_name, updated_at) VALUES ($1, $2, $3, $4, $5::jsonb, $$Somebody at the POS$$, $$2026-12-22T03:00:00Z$$) RETURNING id', [key, name, category, no || 1, JSON.stringify(content)])
  await pq('INSERT INTO product_series_models (model_id, model_name, series, updated_at) VALUES ($1, $2, $3, $$2026-12-25T00:00:00Z$$) ON CONFLICT (model_id) DO UPDATE SET series = excluded.series', [key, name, no])
  return sid
}
// With what only the POS keeps: who agreed, photos to choose from, an arrangement of the long page; and two links customers hold.
const st2392 = await put1(K.sofa, '2392', 'Sofa', 2, { ...blank, items: [posItem(1, 'About', 'From Selat', { m: { ...img(8100), dur: 3 }, pics: [img(8100), img(8101)] }), posItem(2, 'Featured', 'It reclines', { two: true, p1: img(8101) }), posItem(3, 'Not written', '')],
  sections: [{ id: 'i2', lay: 'wide', tint: true, hide: false, h: '', t: '', m: null }, { id: 'i1', lay: 'left', tint: false, hide: false, h: '', t: '', m: null }],
  homes: [{ id: 'h1', no: 7, photo: img(8102), area: 'Muar', lay: 'Condo', say: '', ok: true, okBy: 'A name', okAt: '2026-12-22' }, { id: 'h2', no: 8, photo: img(8103), area: 'Kulai', lay: '', say: '', ok: false, okBy: null, okAt: null }] })
await pq("INSERT INTO product_story_shares VALUES ('a-link-of-a-customer', $1, true, NULL), ('one-without-the-price', $1, false, NULL)", [st2392])
await pq('UPDATE vp_feed.product_stories_state SET enabled = true')
await pushes()
check((await list()).rows.filter(x => x.live).map(x => x.name), ['2392'], 'as today: the POS of today pushes its one story')

await NEW()
await NEW()
check((await pq('SELECT jobname, schedule FROM cron.job ORDER BY jobname')), [{ jobname: 'vp_portal_products_pull', schedule: '30 seconds' }, { jobname: 'vp_product_stories_push', schedule: '* * * * *' }], 'its new version runs, twice over')
/** All a tablet, a link, the PDF or a card of the Catalog reads. */
const tablets = async () => ({ stories: await pq('SELECT * FROM product_stories ORDER BY id'), series: await pq('SELECT * FROM product_series ORDER BY series'), placed: await pq('SELECT * FROM product_series_models ORDER BY model_id'),
  specs: await pq('SELECT * FROM product_specs'), links: await pq('SELECT * FROM product_story_shares ORDER BY token'), prices: await p1('SELECT vp_feed.build_prices()') })
const asToday = await tablets()
check([await tick(), (await feed()).read_at], ['off', null], 'and starts switched off')
// 9 (the review's ninth): its editor is open until the switch, and a design's own price typed in it is told from then on too.
const ownPrice = key => p1('SELECT price FROM product_own_prices WHERE model_id = $1', [key])
const typePrice = (key, rm) => pq("UPDATE product_stories SET content = jsonb_set(content, '{price}', $2::jsonb) WHERE model_id = $1 AND archived_at IS NULL", [key, JSON.stringify(rm)])
await typePrice(K.sofa, 6990)
const typed9 = [await ownPrice(K.sofa), (await p1('SELECT vp_feed.build_prices()')).products[K.sofa]]
await typePrice(K.sofa, 7990)
typed9.push(await ownPrice(K.sofa))
await typePrice(K.sofa, null)
check([...typed9, await ownPrice(K.sofa)], [6990, 6990, 7990, undefined], '9: typed in the story editor before the switch it is the design’s own; taken out, it is none')
const st9 = await put1(K.pillow, 'Pillow', 'Sofa Accessory', 3, { ...blank, price: 5990 })
const new9 = await ownPrice(K.pillow)
await pq('UPDATE product_stories SET archived_at = now() WHERE id = $1', [st9])
check([new9, await ownPrice(K.pillow)], [5990, undefined], '9: with a new story, and gone with it')
await pq('DELETE FROM product_stories WHERE id = $1', [st9])
await pq('DELETE FROM product_series_models WHERE model_id = $1', [K.pillow])
await pq('UPDATE vp_feed.portal_products_state SET enabled = true')
const switched = async () => { for (let i = 0; i < 8 && !(await feed()).reads_since; i++) await tick(); await tick(); await tick() }
await switched()
check([(await feed()).reads_since !== null, (await p1('SELECT since IS NOT NULL FROM products_from_marketing')), await p1('SELECT last_status FROM vp_feed.portal_products_state'), await p1('SELECT last_error FROM vp_feed.portal_products_state')], [true, true, 304, null], 'THE SWITCH, with both as they are today: it reads from here')
check(await tablets(), asToday, 'and nothing on a tablet changed: not a row, not a word, not a series, not a link')
check([(await read(K.sofa)).live, (await read(K.sofa)).tablet.is, (await read(K.sofa)).items.map(x => x.t), (await list()).series.map(x => x.name), (await list()).rows.filter(x => x.live || x.series).map(x => [x.name, x.series])],
  [true, 'on', ['From Selat', 'It reclines'], ["2990's Signature", "2990's Beyond", "2990's Atelier"], [['2392', BEY]]], 'the 2392 is ours, on the tablets; what the POS said of its series stands here')
await pushes()
check([pushed.at(-1), (await list()).series.map(x => Number(x.price))], [['mediaBase', 'prices', 'snapshotAt'], [2990, 3990, 4990]], 'from then on the POS sends its prices alone')
check([await tick(), await tick(), await tablets()], ['asked', 'asked', asToday], 'and with nothing new, nothing is written there')

// Nobody writes it there any more, whoever asks.
for (const [what, text] of [['a story', "UPDATE product_stories SET content = '{}' WHERE model_id = $1"], ['a series’ words', 'UPDATE product_series SET tone = $1 WHERE series = 1'], ['a product’s series', 'UPDATE product_series_models SET series = 1 WHERE model_id = $1'],
  ['the names offered', "INSERT INTO product_story_lists VALUES ($1, '[]')"], ['a story, deleted', 'DELETE FROM product_stories WHERE model_id = $1']]) {
  const said = await pq(text, [K.sofa]).then(() => 'written', e => e.message)
  check(said, 'Written in Marketing View now.', `${what}: the POS’s database refuses it, in one sentence`)
}
await pq("INSERT INTO product_own_prices (model_id, model_name, price) VALUES ($1, 'ARIA', 6990)", [K.aria])
await pq("INSERT INTO product_story_shares VALUES ('a-new-link', $1, true, NULL)", [st2392])
await pq("DELETE FROM product_story_shares WHERE token = 'a-new-link'")
await pushes()
check((await read(K.aria)).asks, 6990, 'a price is the POS’s to type, and a link sales’ to make')

// A day like any other: a spec, a story with a photo, a series, its words, a yes.
await now(K.akka, { rows: [{ id: 'feel', name: 'Feel', v: 'Firm' }, { id: 'springs', name: 'Springs', v: 'Pocketed' }] })
await publish(K.akka)
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'Of oak', m: F(1) }], photos: [P1F], series: ATE })
await publish(K.aria)
await sync(K.aria)
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_put('2990', $1::jsonb)`, [JSON.stringify([{ key: K.makoto, series: SIG }])])
await about(3, { tone: 'By hand' })
await later()
await tick(); await tick()
check([await specAt(K.akka), await live(K.akka), await seriesAt(K.akka)], [[{ name: 'Feel', text: 'Firm' }, { name: 'Springs', text: 'Pocketed' }], undefined, undefined], 'a spec without a story: it is there, and no story page')
const bedRow = await live(K.aria)
check([bedRow.content.items[0].t, bedRow.content.price, bedRow.series, await seriesAt(K.aria), bedRow.category, bedRow.updated_by_name], ['Of oak', undefined, 3, 3, 'Bedframe', 'Marketing View'], 'a new story is there, in its series, and no price with it')
check([await p1('SELECT price FROM product_own_prices WHERE model_id = $1', [K.aria]), await seriesAt(K.makoto), await live(K.makoto)], [6990, 1, undefined], 'its own price is the POS’s, as it stands; a product with nothing published is in the series picked for it here')
check((await pq('SELECT series, name, description, tone FROM product_series WHERE series > 0 ORDER BY series')).map(x => [x.name, x.tone]), [["2990's Signature", ''], ["2990's Beyond", ''], ["2990's Atelier", 'By hand']], 'what a series says, of the one somebody wrote on')
check([await state(K.sofa), await state(K.aria), await state(K.akka), (await read(K.makoto)).tablet.is], ['on', 'on', 'on', null], 'the page says so of each')
check((await live(K.sofa)).content.homes[0].okBy, 'A name', 'and the 2392 is still not touched')
for (const key of [K.sofa, K.aria]) {
  const here = storyOf(await ask(), key), there = await live(key)
  check([fits(here), await peek1('SELECT public.mkt_product_plain($1::jsonb) = $2::jsonb', [JSON.stringify(here), JSON.stringify(received(there.content))])], [true, true], 'in a shape the POS takes, and the same story on both sides')
}
// A customer's home (1 January 2027): what is said of its sofa is a part of it, and so is its small picture. Undone again below.
await pq('BEGIN')
const HOME = '99999999-0000-4000-8000-000000000001', SMALL = img(8202).key
const homeOf = (facts, small) => ({ id: 'h9', no: 1, photo: { key: img(8201).key, kind: 'image', ...(small ? { small } : {}) }, area: 'Muar', lay: '2A + L', say: '', ok: true, ...(facts ? { facts } : {}) })
let stamp = 0
const givenHome = async h => {
  await pq('SELECT vp_feed.apply_portal_products($1::jsonb)', [JSON.stringify({ products: [{ modelId: HOME, modelName: 'KABBIN', category: 'Sofa', series: null, spec: [], stamp: String(++stamp),
    story: { hero: null, items: [], sections: null, homesOn: true, homes: [h] } }] })])
  const row = await live(HOME)
  return [row.content.homes[0].facts ?? null, row.content.homes[0].photo.small ?? null, await p1('SELECT error FROM vp_feed.portal_products WHERE model_id = $1', [HOME]), row.content.items.length]
}
check(await givenHome(homeOf({ layout: '2A + L', colour: 'Navy' })), [{ layout: '2A + L', colour: 'Navy' }, null, null, 0], 'a product with a customer’s home and no story goes in, with what is said of its sofa')
check(await givenHome(homeOf({ layout: '2A + L', colour: 'Rosewood' })), [{ layout: '2A + L', colour: 'Rosewood' }, null, null, 0], 'its colour alone put right: it reaches the POS')
check(await givenHome(homeOf({ layout: '2A + L', colour: 'Rosewood' }, SMALL)), [{ layout: '2A + L', colour: 'Rosewood' }, SMALL, null, 0], 'its small picture alone: too')
check(await givenHome(homeOf(null)), [null, null, null, 0], 'and neither any more')
const asking = async set => { await pq('DELETE FROM net.asked'); await pq(`UPDATE vp_feed.portal_products_state SET request_id = NULL, failed_at = NULL, ${set}`); await pq('SELECT vp_feed.pull_portal_products()'); return new URL((await pq('SELECT url FROM net.asked'))[0].url).search }
const HAS = `?have=${await p1('SELECT version FROM vp_feed.portal_products_state')}`
check([await asking('homes = false'), await asking('homes = true'), await asking('homes = false, version = NULL')], [HAS, `${HAS}&homes=1`, ''], 'the POS says which answer it has, and asks for such products once it is switched on there, not before')
await pq('UPDATE vp_feed.portal_products_state SET version = $1', [HAS.slice(6)])
await pq("UPDATE vp_feed.portal_products SET error = 'not yet' WHERE model_id = $1", [HOME])
await pq("UPDATE vp_feed.portal_products SET product = product - 'modelName' WHERE model_id = $1", [HOME])
check(await asking('homes = true'), `${HAS}&not=${HOME}&homes=1`, 'beside the ones it could not put in')
await pq('ROLLBACK')

await now(K.sofa, { items: [{ ...(await read(K.sofa)).items[0], t: 'From Selat, told here' }, ...(await read(K.sofa)).items.slice(1)], homes: [] })
await now(K.sofa, { series: ATE })
await later()
await tick(); await tick()
let there = await live(K.sofa)
check([there.id, there.content.items.map(x => x.t), there.content.homes, await seriesAt(K.sofa)], [st2392, ['From Selat, told here', 'It reclines'], [], 2], 'our words are there, in the same row; the series as long as nobody published it')
await publish(K.sofa)
await tick(); await tick()
check([await seriesAt(K.sofa), await state(K.sofa)], [3, 'on'], 'published, its series')

// Taken back, and published again.
await now(K.sofa, { pub: false })
await tick(); await tick()
const shut = (await pq('SELECT archived_at IS NOT NULL AS off, archived_by_name FROM product_stories WHERE id = $1', [st2392]))[0]
const openLinks = () => p1('SELECT count(*)::int FROM product_story_shares s JOIN product_stories p ON p.id = s.story_id WHERE p.archived_at IS NULL')
check([shut, await state(K.sofa), await openLinks(), await seriesAt(K.sofa)], [{ off: true, archived_by_name: 'Marketing View' }, null, 0, 3], 'a draft here is on no tablet, and its links are no longer open; its series stays')
await publish(K.sofa)
await tick(); await tick()
check([(await live(K.sofa)).id, await state(K.sofa), await openLinks()], [st2392, 'on', 2], 'published again: the same story, and the same links open again')
await now(K.akka, { pub: false })
await tick(); await tick()
check([await specAt(K.akka), await state(K.akka)], [null, null], 'a spec taken back is gone there too')
await publish(K.akka)
await tick(); await tick()
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = now() WHERE erp_id = $1', [K.akka])
await later('11 minutes')
await tick(); await tick()
check([await specAt(K.akka), (await read(K.akka)).rows[0].v], [null, 'Firm'], 'a product that is no more goes from the tablets; what was written of it stays here')
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = NULL WHERE erp_id = $1', [K.akka])
await later('11 minutes')
await tick(); await tick()
check((await specAt(K.akka)).length, 2, 'and is back with it')

// One the POS cannot put in: the others are in, and it is tried again.
await pos.exec("ALTER TABLE product_stories ADD CONSTRAINT not_today CHECK (model_name <> 'Oak') NOT VALID")
await now(K.table, { items: [{ id: 'a', name: 'Table top', t: 'Oak' }], rows: [{ id: 'top', name: 'Top', v: 'Oak' }] })
await publish(K.table)
await now(K.akka, { rows: [{ id: 'feel', name: 'Feel', v: 'Firmer' }] })
await later()
await tick(); await tick()
check([await live(K.table), await specAt(K.table), await state(K.table), await specAt(K.akka), await state(K.akka), (await p1('SELECT error FROM vp_feed.portal_products WHERE model_id = $1', [K.table])).includes('not_today')], [undefined, null, 'other', [{ name: 'Feel', text: 'Firmer' }], 'on', true], 'nothing of it is in, and the page never says that it is')
await pos.exec('ALTER TABLE product_stories DROP CONSTRAINT not_today')
await tick(); await tick()
check([(await live(K.table)).content.items[0].t, await specAt(K.table), await state(K.table)], ['Oak', [{ name: 'Top', text: 'Oak' }], 'on'], 'the next round has it')

// The portal is down, or holds it off: every tablet keeps what it has.
const had2 = await tablets()
down = true
await tick()
check([await tick(), await tablets(), await p1('SELECT last_status FROM vp_feed.portal_products_state')], ['later', had2, 500], 'no answer changes nothing, and it is not asked again at once')
down = false
await pq("UPDATE vp_feed.portal_products_state SET failed_at = now() - interval '3 minutes'")
check([await tick(), await tick(), await p1('SELECT last_status FROM vp_feed.portal_products_state')], ['asked', 'asked', 304], 'and it goes on by itself')

// The way back, as the contract has it: on the POS's side, then ours. What stood there before the first answer stands there again.
const contract = (await readFile(new URL('../../docs/pos-sync/contract.md', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const wayBack = which => contract.match(new RegExp(`<!-- ${which} -->\\s*\`\`\`sql\\n([\\s\\S]*?)\`\`\``))[1]
await pq("INSERT INTO product_own_prices (model_id, model_name, price) VALUES ($1, '2392', 7490)", [K.sofa])
await NEW()
await pos.exec(wayBack('back, the POS'))
check([await ownPrice(K.sofa), await ownPrice(K.aria), (await live(K.sofa)).content.price], [7490, 6990, 7490], '9: the way back keeps the prices typed since, and they stand in the editor again')
await typePrice(K.sofa, null)
check(await ownPrice(K.sofa), undefined, '9: which has them from then on')
const restored = await tablets()
const cards = x => ({ stories: x.stories.filter(y => !y.archived_at).map(y => [y.id, y.content]), series: x.series.map(y => [y.series, y.name, y.description, y.tone, y.features]), placed: x.placed.filter(y => y.series).map(y => [y.model_id, y.series]), specs: x.specs, links: x.links })
// Its home was taken off in Marketing since: it is there again, and waits for a new tick.
const unticked = x => ({ ...x, stories: x.stories.map(([id, c]) => [id, { ...c, homes: c.homes.map(h => ({ ...h, ok: false })) }]) })
check([await tick(), cards(restored)], ['off', unticked(cards(asToday))], 'the POS has its own again, as it was before the first answer')
await pq("UPDATE product_series SET tone = 'Written in the POS again' WHERE series = 1")
await pushes()
await asSystem()
await db.exec(wayBack('back, the portal'))
check([(await read(K.sofa)).tablet, (await read(K.sofa)).pos !== null, (await read(K.sofa)).items[0].t, pushed.at(-1).includes('stories')], [null, true, 'From Selat, told here', true], 'its editor is open, it tells its stories, and here nothing written is lost')

// And to it once more: what was written there meanwhile is ours first. Somebody is still writing there as it changes hands.
await asSystem()
await q("UPDATE public.pos_feed_state SET reads_since = NULL WHERE feed = 'product-stories'")
await pushes()
await pq('UPDATE vp_feed.portal_products_state SET enabled = true')
const stMakoto = await put1(K.makoto, 'Makoto', 'Sofa', 1, { ...blank, items: [posItem(1, 'About', 'Written there at the last moment')] })
check([await tick(), (await feed()).reads_since], ['telling', null], 'something is not told yet: that goes first')
check([await tick(), await tick(), (await feed()).reads_since], ['telling', 'asked', null], 'its answer is in: then it asks')
await pq("UPDATE product_stories SET content = jsonb_set(content, '{items,0,t}', '\"Written there, and changed while it asked\"'), updated_at = now() WHERE id = $1", [stMakoto])
check([await tick(), await p1('SELECT since FROM products_from_marketing')], ['telling', null], 'changed since: that answer is not put in, it is told first')
// As it went on 2 January 2027, with 0241 alone: the POS had turned, and the portal never heard of it. With 0242 it does.
await pos.exec(await side(FIRST))
await switched()
check([await p1('SELECT since IS NOT NULL FROM products_from_marketing'), await p1('SELECT last_status FROM vp_feed.portal_products_state'), (await feed()).reads_since], [true, 304, null], 'a version said in the tag alone is heard by nobody behind that door')
await NEW()
await switched()
check((await feed()).reads_since !== null, true, 'said in the address, it turns the switch here too')
check([(await live(K.makoto)).content.items[0].t, (await read(K.makoto)).items[0].t, (await read(K.makoto)).live, await state(K.makoto)], ['Written there, and changed while it asked', 'Written there, and changed while it asked', true, 'on'], 'and nothing of it is lost: it is ours')
check([(await live(K.sofa)).content.items[0].t, await state(K.sofa)], ['From Selat, told here', 'on'], 'what was published here is what the tablets have')

// ── 9 · What the review of 27 December found, by its numbers ────────────────────────────────────────────────────────────
/** Nothing written of 2990's, nothing asked yet; the POS tells `stories`, and its prices. */
const afresh = async (...stories) => {
  await asSystem()
  await db.exec("DELETE FROM public.mkt_product_stories s USING public.mkt_subsidiaries b WHERE b.id = s.subsidiary_id AND b.code = '2990'; DELETE FROM public.mkt_product_tablets; DELETE FROM public.mkt_product_copies; DELETE FROM public.file_objects WHERE bucket_id = 'product-stories'; DELETE FROM public.pos_product_stories")
  await q("UPDATE public.pos_feed_state SET snapshot_at = NULL, reads_since = NULL, given = NULL, read_at = NULL, looked_at = NULL, first_read_at = NULL, prices = '{}'")
  await push(stories, { prices: PRICES })
}
/** The POS asks, puts the answer in, and says so: the switch. Answers with what it is given then. */
const turn = async () => { const x = await ask(); have = x.version; const y = await round(); return y.same ? x : y }
const NOHOMES = { ...TOLD, homes: [] }
/** The first word written on the POS's story, as the page sends it. */
const first1 = async (key, patch) => { const d = await read(key); return save(key, d.rev, { ...patch, pos: d.pos.seen }) }
const yes = async key => (await read(key)).homes.map(h => h.ok)

// 1. A home whose owner took the yes back in the POS, on a story written here: it is on no tablet, before the switch or after it.
await afresh(P1)
let h1 = await first1(K.sofa, { items: (await read(K.sofa)).items.map((x, i) => (i ? x : { ...x, t: 'It reclines, ours' })) })
check([h1.live, h1.homes.map(h => h.ok)], [true, [true]], '1: written here from the POS’s story, with the yes of its home')
await push([{ ...P1, content: NOHOMES }], { prices: PRICES })
await later()
const openPage = await read(K.sofa)
check([openPage.homes.map(h => [h.ok, h.lost]), storyOf(await ask(), K.sofa).homes], [[[false, true]], []], '1: taken back in the POS it is told to nobody')
let sw = await turn()
check([(await feed()).reads_since !== null, storyOf(sw, K.sofa).homes, await yes(K.sofa)], [true, [], [false]], '1: nor by the switch')
await saveNo(K.sofa, openPage.rev, { homes: openPage.homes.map(({ lost, ...h }) => ({ ...h, ok: true })) }, /Somebody changed this product meanwhile/, '1: and a page that stood open does not send it back')
await now(K.sofa, { items: (await read(K.sofa)).items })
await later()
check(storyOf(await ask(), K.sofa).homes, [], '1: whatever is written after that')
await now(K.sofa, { homes: (await read(K.sofa)).homes.map(h => ({ ...h, ok: true })) })
await later()
check([storyOf(await ask(), K.sofa).homes.length, (await peek1('SELECT withdrawn FROM public.mkt_product_stories WHERE model_key = $1', [K.sofa]))], [1, []], '1: until somebody here ticks a new yes')
// …the same where the POS has no story of it left, and in a story set aside.
await afresh(P1)
h1 = await first1(K.sofa, { items: (await read(K.sofa)).items.slice(0, 1) })
const TOLD1 = h1.telling
await now(K.sofa, { telling: '' })
await push([], { prices: PRICES })
await later()
await turn()
await now(K.sofa, { telling: TOLD1 })
await publish(K.sofa)
await later()
check([await yes(K.sofa), storyOf(await ask(), K.sofa).homes], [[false], []], '1: a story set aside comes back without the yes the POS had taken back, though it told no story of it any more')
// Taken back here, on a story that gives way to the POS's at the switch: the POS's copy of that home comes over without it.
await afresh(P1)
await first1(K.sofa, { homes: (await read(K.sofa)).homes.map(h => ({ ...h, ok: false })) })
await now(K.sofa, { pub: false })
await now(K.sofa, { telling: '' })
check(await yes(K.sofa), [false], '1: taken back here, the POS’s own story does not bring it back either')
await later()
sw = await turn()
check([await yes(K.sofa), storyOf(sw, K.sofa)?.homes ?? []], [[false], []], '1: nor when it becomes ours')

// 3. Back to an earlier story: a yes taken back since is no yes.
await afresh(P1)
await turn()
h1 = await read(K.sofa)
await asSystem()
await q(`UPDATE public.mkt_product_stories SET kept = jsonb_build_array(jsonb_build_object('id', $2::text, 'at', now(), 'by', 'Mei', 'story', story, 'photos', photos, 'hero', hero, 'homes', homes, 'homesOn', true)) WHERE model_key = $1`, [K.sofa, id(4242)])
await now(K.sofa, { homes: h1.homes.map(h => ({ ...h, ok: false })) })
await now(K.sofa, { telling: id(4242) })
await later()
check([await yes(K.sofa), storyOf(await ask(), K.sofa).homes], [[false], []], '3: an earlier story brings no yes back')
await now(K.sofa, { homes: (await read(K.sofa)).homes.map(h => ({ ...h, ok: true })) })
await now(K.sofa, { homes: [] })
await now(K.sofa, { telling: (await read(K.sofa)).kept[0].id })
check(await yes(K.sofa), [false], '3: nor of a home that was taken off')

// 2. The switch publishes the POS's story; a spec that is a draft beside it stays one.
await afresh(P1)
await first1(K.sofa, { rows: [{ id: 'r1', name: 'Foam', v: 'DRAFT not decided' }] })
await now(K.sofa, { pub: false })
await later()
sw = await turn()
let held = await read(K.sofa)
check([of(sw, K.sofa).spec, storyOf(sw, K.sofa).items[0].t, held.live, held.shown], [[], 'It reclines', true, { by: 'pos', series: BEY, story: true, held: true }], '2: a spec that was a draft is on no tablet by the switch; the POS’s story is')
await now(K.sofa, { rows: [{ id: 'r1', name: 'Foam', v: 'Still not decided' }] })
await later()
check(of(await ask(), K.sofa).spec, [], '2: nor as it is written on')
await bells()
await later('2 hours')
held = await publish(K.sofa)
check([of(await ask(), K.sofa).spec, held.shown.held, (await bells()).map(b => b.title)], [[{ name: 'Foam', text: 'Still not decided' }], undefined, ['Mei published 2392']], '2: Publish tells it, and the managers')
await afresh(P1)
await first1(K.sofa, { rows: [{ id: 'r1', name: 'Foam', v: 'Soft' }] })
await later()
sw = await turn()
check([of(sw, K.sofa).spec, (await read(K.sofa)).shown.held], [[{ name: 'Foam', text: 'Soft' }], undefined], '2: one that was published goes on being told')
await afresh(P1)
await first1(K.sofa, { rows: [{ id: 'r1', name: 'Foam', v: 'No' }] })
await now(K.sofa, { pub: false })
await later()
await turn()
check((await now(K.sofa, { rows: [] })).shown.held, undefined, '2: emptied, nothing waits')

// 4. Its series deleted, a product publishes in none.
await afresh()
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_series_save('2990', $1, 0, '{"name": "Autumn"}'::jsonb)`, [id(7777)])
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'Oak' }], series: id(7777) })
await as(U.mei, STAFF)
await one('SELECT public.mkt_product_series_drop($1)', [id(7777)])
let d4 = await publish(K.aria)
check([d4.live, d4.series, d4.shown], [true, null, { by: 'here', series: null, story: true }], '4: a product whose series was deleted is published, in none')
await as(U.mei, STAFF)
await one('SELECT public.mkt_product_series_drop($1, true)', [id(7777)])
d4 = await read(K.aria)
check([d4.series, d4.shown.series], [id(7777), null], '4: the series put back, it is in it again, and waits for a press')
await as(U.mei, STAFF)
await one('SELECT public.mkt_product_series_drop($1)', [id(7777)])

// 5. Given, not taken in, typed on, then a draft: it is named as gone all the same.
await afresh(P1)
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'Oak' }] })
await publish(K.aria)
await later()
await turn()
await round()
check(await state(K.aria), 'on', '5: on the tablets')
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'Oak two' }] })
await later()
await round()
await round([K.aria])
check(await state(K.aria), 'other', '5: the POS cannot put the new words in')
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'Oak three' }] })
await round([K.aria])
await now(K.aria, { pub: false })
await later()
let gone5 = await round([K.aria])
check([gone5.gone, await state(K.aria)], [[K.aria], 'leaving'], '5: a draft now: named as gone, and said to be leaving')
await round([K.aria])
check(await state(K.aria), 'leaving', '5: for as long as the POS did not take it off')
await round()
check([await state(K.aria), (await ask()).gone], [null, [K.aria]], '5: gone; every later answer names it, for a POS put back from a backup')
await publish(K.aria)
await later()
gone5 = await round()
check([gone5.gone, storyOf(gone5, K.aria).items[0].t], [[], 'Oak three'], '5: until it is told again')

// 6. No photo is public before a tablet reads it; the first question has them made; held off, all of them go.
await afresh()
await now(K.table, { items: [{ id: 'a', name: 'Table top', t: 'Oak', m: F(1) }], photos: [P1F] })
await publish(K.table)
await now(K.akka, { rows: [{ id: 'feel', name: 'Feel', v: 'Firm' }] })
await publish(K.akka)
await later('20 minutes')
check([(await read(K.table)).copy, await copies(K.table), await inPublic()], [false, { make: [], drop: [] }, []], '6: published, and nobody asked yet: nothing is made public')
let a6 = await ask()
check([of(a6, K.table), of(a6, K.akka).spec.length, a6.gone, a6.copy], [undefined, 1, [], true], '6: the first question: the one with a photo waits, and is named; its copies are to be made')
check((await turn()).copy, true, '6: asked again before anybody tried, still')
await as(null, [], 'service_role')
const all6 = await one("SELECT public.mkt_product_copies(NULL, '{}')")
check([all6.make.map(f => f.from), (await ask()).copy], [[P1F.path], undefined], '6: somebody is at it: not asked twice')
await asSystem()
await intoPublic(all6.make[0].name)
await as(null, [], 'service_role')
await one('SELECT public.mkt_product_copies(NULL, $1::text[])', [[all6.make[0].name]])
a6 = await round()
check([storyOf(a6, K.table).items[0].m, a6.copy, (await round(), await state(K.table))], [await at(P1F), undefined, 'on'], '6: they are there: the next answer has it, with its photo')
await asSystem()
await db.exec(wayBack('back, the portal'))
await as(null, [], 'service_role')
const off6 = await one("SELECT public.mkt_product_copies(NULL, '{}')")
check([off6, (await feed()).first_read_at], [{ make: [], drop: [all6.make[0].name] }, null], '6: held off, every copy goes with the next hour')
await asSystem()
await q('DELETE FROM public.file_objects WHERE bucket_id = $$product-stories$$')
// A yes taken back before any tablet read of it: it waits for its photos as any other.
await afresh()
await now(K.table, { items: [{ id: 'a', name: 'Table top', t: 'Oak', m: F(1) }], photos: [P1F], homes: [{ ...H1, area: 'Klang', lay: '', say: '', ok: true }] })
await publish(K.table)
await now(K.table, { homes: (await read(K.table)).homes.map(h => ({ ...h, ok: false })) })
await later()
check(of(await ask(), K.table), undefined, '6: a story no tablet had does not come without its photos because a yes was taken back')
await later('11 minutes')
check(storyOf(await ask(), K.table).items[0].m, null, '6: nor does it wait for ever')

// ── 10 · The second look, 28 December ─────────────────────────────────────────────────────────────────────────────────
// A yes taken back while the hourly job or the POS's own question had its photo on the way: the job's hands pass every policy, and the
// copy arrived after everything had forgotten it — in the public bucket, for good.
await afresh()
await now(K.table, { items: [{ id: 'a', name: 'Table top', t: 'Oak', m: F(1) }], photos: [P1F], homes: [{ ...H1, area: 'Klang', lay: '', say: '', ok: true }] })
await publish(K.table)
await later()
await ask()
await as(null, [], 'service_role')
const jobs = done => as(null, [], 'service_role').then(() => one('SELECT public.mkt_product_copies(NULL, $1::text[])', [done]))
const run10 = await jobs([])
const home10 = run10.make.find(f => f.from === H1.path).name
await now(K.table, { homes: (await read(K.table)).homes.map(h => ({ ...h, ok: false })) })
let writer = await copies(K.table)
check([writer.make.map(f => f.from), writer.drop], [[P1F.path], []], '10: the yes taken back, its photo is not asked for any more; who has it on the way takes it away, nobody before')
await asSystem()
for (const f of run10.make) await intoPublic(f.name)
const said10 = await jobs(run10.make.map(f => f.name))
check([said10.drop, (await inPublic()).includes(home10)], [[home10], true], '10: arrived all the same, it is to be taken away again at once')
await later('11 minutes')
check((await jobs([])).drop, [home10], '10: …and by the next hour, had the first one died on the way')
await as(U.mei, STAFF)
await q(`DELETE FROM public.file_objects WHERE bucket_id = 'product-stories' AND name = $1`, [home10])
check((await inPublic()).includes(home10), false, '10: whoever writes may take it away too')
const kept10 = () => peek1('SELECT count(*)::int FROM public.mkt_product_copies WHERE name = $1', [home10])
check([(await jobs([])).drop, await kept10(), (await read(K.table)).copy], [[], 1, false], '10: for an hour it is remembered — one may still be on its way —, and nobody is sent for it')
await later('50 minutes')
await jobs([])
check(await kept10(), 0, '10: then it is over')

// A draft spec stays a draft at a second switch as well, whatever was done with the story in between.
await afresh(P1)
await first1(K.sofa, { rows: [{ id: 'r1', name: 'Foam', v: 'DRAFT not decided' }] })
await now(K.sofa, { pub: false })
await later()
await turn()
await asSystem()
await db.exec(wayBack('back, the portal'))
await asSystem()
await q("UPDATE public.pos_feed_state SET reads_since = NULL WHERE feed = 'product-stories'")
await push([P1], { prices: PRICES })
await now(K.sofa, { telling: '' })
await later()
sw = await turn()
check([(await feed()).reads_since !== null, of(sw, K.sofa).spec, (await read(K.sofa)).shown.held], [true, [], true], '10: the POS’s story used again, and a second switch: the draft spec still waits for Publish')

// The POS's half once more. A story of its own, with a customer's home, and the switch.
const POSHOME = n => ({ id: `h${n}`, no: n, ok: true, okAt: '2026-12-01T03:00:00Z', okBy: 'Amir', area: `Muar ${n}`, lay: 'Condo', say: '', photo: { key: `product-stories/${id(8100 + n)}.jpg`, kind: 'image' } })
const start10 = async (...homes) => {
  await asSystem()
  await pos.exec(wayBack('back, the POS'))
  await pos.exec('UPDATE product_stories SET archived_at = now() WHERE archived_at IS NULL')
  await afresh()
  await put1(K.sofa, '2392', 'Sofa', 2, { ...blank, items: [posItem(1, 'About', 'From Selat')], homes })
  await pushes()
  await pq('UPDATE vp_feed.portal_products_state SET enabled = true, failed_at = NULL')
  await switched()
}
const posHomes = async () => (await live(K.sofa))?.content.homes.map(h => [h.area, h.ok])
await start10(POSHOME(1), POSHOME(2))
check(await posHomes(), [['Muar 1', true], ['Muar 2', true]], '10: at the switch both homes stand there')
await now(K.sofa, { homes: (await read(K.sofa)).homes.map(h => (h.area === 'Muar 1' ? { ...h, ok: false } : h)) })
for (let i = 0; i < 6; i++) { await later(); await tick() }
check(await posHomes(), [['Muar 2', true]], '10: a yes taken back in Marketing is off the tablets')
await pos.exec(wayBack('back, the POS'))
check(await posHomes(), [['Muar 1', false], ['Muar 2', true]], '10: and the way back does not bring it with it: that home waits for a new tick')

// The POS's database put back from a backup of before the switch, while the portal goes on: what was taken back since goes there too.
await start10()
await now(K.sofa, { pub: false })
for (let i = 0; i < 4; i++) await tick()
check(!!(await live(K.sofa)), false, '10: a story taken back is off the tablets')
await pos.exec(wayBack('back, the POS'))
await pq('DELETE FROM vp_feed.portal_products')
await pq('UPDATE vp_feed.portal_products_state SET enabled = true')
for (let i = 0; i < 12; i++) { await pushes(); await tick() }
check([await p1('SELECT since IS NOT NULL FROM products_from_marketing'), !!(await live(K.sofa))], [true, false], '10: also from a POS that was put back from a backup')

// One that could not be put in stands there as the POS goes its own way again: the next switch does not begin with it.
await start10()
await pos.exec("ALTER TABLE product_stories ADD CONSTRAINT not_today CHECK (model_name <> 'Oak') NOT VALID")
await now(K.table, { items: [{ id: 'a', name: 'Top', t: 'Oak' }], homes: [{ ...H1, area: 'Klang', lay: '', say: '', ok: true }], photos: [] })
await publish(K.table)
await sync(K.table)
await later()
await tick(); await tick()
check((await pq('SELECT model_id FROM vp_feed.portal_products WHERE error IS NOT NULL')).map(r => r.model_id), [K.table], '10: it could not be put in')
await pos.exec('ALTER TABLE product_stories DROP CONSTRAINT not_today')
await pos.exec(wayBack('back, the POS'))
await db.exec(wayBack('back, the portal'))
await now(K.table, { homes: (await read(K.table)).homes.map(h => ({ ...h, ok: false })) })
await asSystem()
await q("UPDATE public.pos_feed_state SET reads_since = NULL WHERE feed = 'product-stories'")
await pushes()
await pq("UPDATE product_stories SET content = jsonb_set(content, '{items,0,t}', '\"typed at the POS, not told yet\"') WHERE model_id = $1 AND archived_at IS NULL", [K.sofa])
await pq('UPDATE vp_feed.portal_products_state SET enabled = true, failed_at = NULL')
check([await tick(), await p1('SELECT since FROM products_from_marketing'), !!(await live(K.table))], ['telling', null, false], '10: first the POS tells what it has; nothing old is put in, and nothing changes hands by it')
await switched()
check([(await feed()).reads_since !== null, (await live(K.table)).content.items[0].t, (await live(K.table)).content.homes], [true, 'Oak', []], '10: and the switch brings what stands in Marketing now, without the home whose yes was taken back')

m.done('Marketing products to the POS')
