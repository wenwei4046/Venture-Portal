// Local PostgreSQL regression for 20261227223000 (2026-12-27 — Marketing View v2, Product, the second round): published, the managers
// are told; the stories are written here and the 2990 POS reads them. First our half: what an answer holds and what it never
// holds, the public copies of its photos, the switch that turns when the POS says it has one, what the POS still pushes after
// that. Then both halves together: the POS's own SQL (docs/pos-sync/2990s-side) runs in a database of its own, as the POS's
// is, and reads from ours — whole rounds, there and back. Marketing's migrations run in production's order
// (marketing-db.mjs), then this one, twice. No live I/O.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { id, MANAGER, marketingDb, S, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227223000_marketing_stories_to_the_pos.sql'
const STORIES = '20261227110000_marketing_product_stories.sql'
const m = await marketingDb({ skip: [STORIES, MIG] })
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
await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category, active, removed_at) VALUES
  ('${K.sofa}', '2392', '2392', 'SOFA', true, NULL), ('${K.aria}', 'aria', 'ARIA', 'BEDFRAME', true, NULL), ('${K.akka}', 'AKKA-FIRM', 'AKKA-FIRM', 'MATTRESS', true, NULL),
  ('${K.off}', 'VICTORIA', 'Victoria', 'BEDFRAME', false, NULL), ('${K.makoto}', 'Makoto', 'Makoto', 'SOFA', true, NULL), ('${K.pillow}', 'PILLOW', 'Pillow', 'FABRIC_ACCESSORY', true, NULL),
  ('${K.table}', 'OAK', 'Oak', 'DINING', true, NULL), ('${K.gone}', 'OLDIE', 'Oldie', 'SOFA', true, now())`)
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
/** What the POS pushes: every live story of its, whole, through the receiver's one function. */
const push = async (stories, fn = 'pos_stories_heard') => {
  clock += 60_000
  await as(null, [], 'service_role')
  return one(`SELECT public.${fn}($1::jsonb)`, [JSON.stringify({ snapshotAt: new Date(clock).toISOString(), mediaBase: 'https://pos.example/media',
    stories: stories.map(s => ({ modelName: '', category: 'Sofa', series: 2, price: 3990, updatedAt: '2026-12-22T03:00:00Z', ...s })) })])
}
const P1 = { id: 'st-1', modelId: K.sofa, modelName: '2392', content: TOLD }
await push([P1], 'ingest_pos_product_stories')

// ── The migration ───────────────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
const WAS = {
  'mkt_product_save(text,text,integer,jsonb)': 'b18da3f6e58029c8df4f6cb32c5f4411', 'mkt_product_rows(uuid,text,text[],boolean)': 'afe421fd2d361c084e2ac1668bfc80de', 'mkt_product(text,text)': 'a7003beb0231f2a6fb7593649c96ebe8',
  'mkt_product_list(text,boolean)': '6d5e87fd70e3e6bb39c9af7ee917bcf3', 'mkt_product_put(text,jsonb)': '6a791aa9ff315379b4e4306b7277ce45',
  'mkt_product_series_price(public.mkt_product_series)': 'd03a05276e657cc93b5acce7ae82258a', 'mkt_product_series_row(public.mkt_product_series)': 'fc8304372218ace94230b72f4ae49fe3',
  'ingest_pos_product_stories(jsonb)': '4072991052af1e5155dc3b09a8e25af6', 'pos_feed_key_hash(text)': '6a15f90e4299afbc93ed30cb68da55ea',
}
const sum = f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
for (const [f, was] of Object.entries(WAS)) check(await sum(f), was, `${f}: as production runs it before this`)
await m.run(MIG)
const once = {}
for (const f of Object.keys(WAS)) once[f] = await sum(f)
await m.run(MIG)
for (const f of Object.keys(WAS)) check(await sum(f), once[f], `${f}: the same however often it runs`)
check([once['ingest_pos_product_stories(jsonb)'], once['pos_feed_key_hash(text)']], [WAS['ingest_pos_product_stories(jsonb)'], WAS['pos_feed_key_hash(text)']], 'the receiver’s own two stay as they are')
check((await peek1(`SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'app_notifications_ref_kind_check'`)).match(/'([a-z_]+)'/g).sort(), ["'memo'", "'mkt_product'", "'mkt_project'", "'mkt_quote'"], 'a notice may point at a product, and at all it could')
check((await peek(`SELECT t, mode FROM public.audit_registered WHERE t IN ('mkt_product_tablets', 'mkt_product_copies', 'mkt_product_stories') ORDER BY t`)).map(x => `${x.t} ${x.mode}`), ['mkt_product_copies none', 'mkt_product_stories all', 'mkt_product_tablets none'], 'its tables have their line')
check((await peek1(`SELECT ignore FROM public.audit_registered WHERE t = 'mkt_product_stories'`)).filter(x => ['typed_at', 'out_by', 'out_series', 'out_price'].includes(x)), ['typed_at', 'out_by'], 'a price published is in the history; that somebody types is not')
for (const t of ['mkt_product_tablets', 'mkt_product_copies', 'pos_feed_state']) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT * FROM public.${t}`, [], /permission denied/, `${t}: nobody reads the table itself`)
}
for (const f of [`pos_stories_read(NULL, '{}')`, `pos_stories_heard('{}'::jsonb)`, `mkt_product_take_over()`, `mkt_product_mirror('[]'::jsonb, '[]'::jsonb)`, `mkt_pos_reads()`, `mkt_product_tablet('{}'::jsonb)`, `mkt_product_seen('{}'::jsonb)`,
  `mkt_product_tell('2990', 'x', 'x', 'x')`, `mkt_product_copy_plan('x', NULL)`, `mkt_product_price_words(NULL, NULL)`, `mkt_product_plain('{}'::jsonb)`]) {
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
const stamp = d => `${d.series ?? ''}|${d.price ?? ''}`
/** Publish, as it is pressed: at the series and the price the presser reads. */
const publish = async (key, how) => { const d = await read(key, how?.brand); return save(key, d.rev, { pub: true, ...(d.typed ? {} : { out: stamp(d) }) }, how) }
/** The POS asks. */
const ask = async (have = null, not = []) => { await as(null, [], 'service_role'); return one(`SELECT public.pos_stories_read($1, $2::text[])`, [have, not]) }
const storyOf = (a, key) => a.stories?.find(s => s.modelId === key)
const feed = () => peek(`SELECT * FROM public.pos_feed_state`).then(r => r[0])
/** Time goes by: what was typed rests, what was asked is a while ago. */
const later = async (what = '1 minute') => {
  await asSystem()
  await q(`UPDATE public.mkt_product_stories SET typed_at = typed_at - $1::interval, updated_at = updated_at - $1::interval WHERE typed_at IS NULL OR typed_at <> 'infinity'`, [what])
  await q(`UPDATE public.mkt_product_stories SET updated_at = updated_at - $1::interval WHERE typed_at = 'infinity'`, [what])
  await q(`UPDATE public.app_notifications SET created_at = created_at - $1::interval`, [what])
  await q(`UPDATE public.mkt_product_copies SET asked_at = asked_at - $1::interval, ready_at = ready_at - $1::interval, off_at = off_at - $1::interval`, [what])
  await q(`UPDATE public.pos_feed_state SET read_at = read_at - $1::interval`, [what])
}
const series = (await list()).series
const [SIG, BEY, ATE] = series.map(s => s.id)
check(series.map(s => [s.name, Number(s.price), Number(s.asks)]), [['2990’s Signature', 2990, 2990], ['2990’s Beyond', 3990, 3990], ['2990’s Atelier', 4990, 4990]], 'a series says what the POS itself asks for it')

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
// The price a tablet shows is said, the first time and whenever it changes.
let a = await now(K.aria, { series: SIG })
check([a.live, a.shown, a.series], [true, { by: 'here', series: null, price: null }, SIG], 'put in a series, published: the tablets still show what it was published at')
check(await bells(), [], 'which is no news yet')
a = await publish(K.aria)
check([a.shown, (await bells()).map(b => b.body)], [{ by: 'here', series: SIG, price: null }, ['Series Non-series → Signature · no price → RM 2,990']], 'published at it: said, from what to what')
await now(K.aria, { series: BEY })
await publish(K.aria)
check((await bells()).map(b => b.body), ['Series Signature → Beyond · RM 2,990 → 3,990'], 'a price that changes is always told, whenever the last was')
await publish(K.aria)
check(await bells(), [], 'pressed again with nothing changed: nothing')
await now(K.aria, { series: ATE })
await publish(K.aria)
check((await bells()).map(b => b.body), ['Series Beyond → Atelier · RM 3,990 → From RM 4,990'], 'Atelier starts from its price')
await now(K.aria, { price: '5990' })
await publish(K.aria)
check((await bells()).map(b => b.body), ['From RM 4,990 → RM 5,990'], 'until the design has its own')
await now(K.aria, { price: '6490' })
await saveNo(K.aria, (await read(K.aria)).rev, { pub: true, out: `${ATE}|5990` }, /Its series or its price changed meanwhile/, 'never at a price the presser did not see')
await saveNo(K.aria, (await read(K.aria)).rev, { pub: true, out: `${BEY}|6490` }, /Its series or its price changed meanwhile/, 'nor in a series')
check([(await read(K.aria)).shown.price, (await bells()).length], [5990, 0], 'refused, nothing of it goes')
await now(K.aria, { price: '6490.50' })
await saveNo(K.aria, (await read(K.aria)).rev, { pub: true, out: `${ATE}|6490.5` }, /The tablets show whole ringgit/, 'a price a tablet can show')
await now(K.aria, { price: '6490' })
await publish(K.aria, { user: U.josiah, actions: MANAGER })
check(await bells(), [], 'a manager who publishes is told nothing: he knows')
// Who holds it: a cell of one's own stands before the title's.
await asSystem()
await q(`INSERT INTO public.user_permission_cells (user_id, function_key, action, scope) VALUES ('${U.josiah}', 'marketing', 'manage', NULL), ('${U.ali}', 'marketing', 'manage', 'all')`)
await now(K.aria, { price: '6990' })
await publish(K.aria)
check((await bells()).map(b => [b.name, b.body]), [['Ali', 'RM 6,490 → 6,990']], 'a manager lowered on it hears nothing, somebody raised on it does')
await asSystem()
await q(`DELETE FROM public.user_permission_cells`)
await q(`INSERT INTO public.user_permission_cells (user_id, function_key, action, scope) VALUES ('${U.josiah}', 'marketing', 'edit', 'all')`)
// Carres has no feed and no tablet: published is published.
const forte = (await list('CAR')).rows[0]
await now(forte.key, { items: [{ id: 'n1', name: 'About', t: 'A sofa' }] }, { brand: 'CAR' })
const pubCar = await publish(forte.key, { brand: 'CAR' })
check([(await bells()).map(b => [b.name, b.title, b.body, b.ref_id]), pubCar.shown, pubCar.tablet, pubCar.copy], [[['Sia Josiah', `Mei published ${forte.name}`, 'Carres', `CAR:${forte.key}`]], undefined, undefined, undefined], 'Carres’ too, with nothing of a tablet')
await publish(forte.key, { brand: 'CAR' })
check(await bells(), [], 'once')

// ── 2 · What an answer holds ────────────────────────────────────────────────────────────────────────────────────────
await now(K.aria, { pub: false })
const look = await ask()
check([look.stories.length, look.gone, Object.keys(look).sort()], [1, [], ['gone', 'stories', 'version']], 'before anything is written for them: the POS’s own story, back as it told it')
const own = storyOf(look, K.sofa)
check(own.content, {
  draft: false, price: null, photos: [], hero: null, sections: null, homesOn: true,
  items: [{ id: own.content.items[0].id, name: 'Featured', h: 'Lean back', t: 'It reclines', f: 'All the way', two: true, b1: 'Upright', b2: 'Reclined', m: img(8002, 'mp4'), p1: img(8001), pics: [] },
    { id: own.content.items[1].id, name: 'Background', h: '', t: 'From Selat, the narrow water', f: '', two: false, b1: '', b2: '', m: null, p1: null, pics: [] }],
  homes: [{ id: id(8003), no: 1, photo: img(8003), area: 'Johor Bahru', lay: 'Condo', say: 'We love it', ok: true, okBy: null, okAt: null }],
}, 'in the POS’s own shape, word for word; no name of who said yes')
check([own.series, own.modelName, own.category, Object.keys(own).sort()], [null, '2392', 'Sofa', ['category', 'content', 'modelId', 'modelName', 'rev', 'series', 'stamp', 'updatedAt']], 'its series and price stay the POS’s: nobody published it here')
check(await peek1(`SELECT public.mkt_product_plain($1::jsonb) = s.content FROM public.pos_product_stories s WHERE s.model_erp_id = $2`, [JSON.stringify(own.content), K.sofa]), true, 'there and back it is the same story')
check([(await ask()).version, (await ask()).version, (await feed()).reads_since], [look.version, look.version, null], 'asked again it is the same; and looking turns nothing')

// Words as a customer reads them.
const LONG = `${'🛋'.repeat(120)}end`
await now(K.aria, { price: '', series: SIG, items: [
  { id: 'n1', name: '  About ', h: ' Oak, all of it ', t: ' A bed of oak \n', f: '', two: false, b1: 'left over', b2: 'too' },
  { id: 'n2', name: 'Half written', h: '', t: '   ', f: 'nobody reads this yet' },
  { id: 'n3', name: 'x'.repeat(150), h: LONG.slice(0, 200), t: 'Long', f: '', two: true, b1: 'Up', b2: 'Down' }],
  secs: [{ id: 'n3', lay: 'left', tint: true, hide: true }, { id: 'n2', lay: 'text' }, { id: 'o1', lay: 'wide', own: 'text', h: 'More', t: 'Of it' }, { id: 'o2', lay: 'wide', own: 'text', h: 'Not for customers', t: 'yet', hide: true }, { id: 'n1', lay: 'text' }] })
await publish(K.aria)
await later()
const bed = storyOf(await ask(), K.aria)
check(bed.content.items.map(x => [x.id, x.name.slice(0, 5), x.t, x.two, x.b1, x.b2]), [['n1', 'About', 'A bed of oak', false, '', ''], ['n3', 'xxxxx', 'Long', true, 'Up', 'Down']], 'what says something, tidied; positions where it has two')
check([bed.content.items[1].h.length <= 200, LONG.startsWith(bed.content.items[1].h.slice(0, -2))], [true, true], 'never longer than the POS takes: it counts a sign as two')
check(bed.content.sections.map(s => [s.id, s.own ?? null, s.hide, s.h]), [['n3', null, true, ''], ['o1', 'text', false, 'More'], ['n1', null, false, '']], 'its long page as it is laid out; a hidden part written for it alone is nobody’s to read')
check([bed.series, bed.content.price, bed.modelName, bed.category], [1, null, 'ARIA', 'Bedframe'], 'the series it was published in')
check(/Mei|Josiah|josiah|staff|owner|by_name/.test(JSON.stringify(bed)), false, 'nobody’s name')
await bells()
await now(K.aria, { series: ATE, price: '7990' })
check([storyOf(await ask(), K.aria).series, storyOf(await ask(), K.aria).content.price], [1, null], 'a series and a price that nobody published yet stay here')
await publish(K.aria)
check([storyOf(await ask(), K.aria).series, storyOf(await ask(), K.aria).content.price, (await bells()).map(b => b.body)], [3, 7990, ['Series Signature → Atelier · RM 2,990 → 7,990']], 'published, they go')
// A series made here is none the POS knows; one typed at another price here is still the POS's price there.
await as(U.mei, STAFF)
const winter = await one(`SELECT public.mkt_product_series_save('2990', $1, 0, '{"name": "Winter", "price": "3300"}'::jsonb)`, [id(4242)])
await now(K.aria, { series: winter.id, price: '' })
await publish(K.aria)
check([storyOf(await ask(), K.aria).series, (await bells()).map(b => b.body)], [0, ['Series Atelier → Winter · RM 7,990 → no price']], 'the POS has three series and no more')
await now(K.aria, { series: SIG })
await publish(K.aria)
await bells()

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
let t = await now(K.table, { items: [{ id: 'a', name: 'Table top', t: 'Oak', m: F(1) }, { id: 'b', name: 'Chairs', t: 'Four', m: F(5), two: true, p1: F(2), b1: 'In', b2: 'Out' }, { id: 'c', name: 'Moves', t: 'It turns', m: F(8) }, { id: 'd', name: 'Not yet', t: '', m: F(3) }],
  photos: [P1F, P2F, P3F, FILM, GIF], homes: [{ ...H1, area: 'Klang', lay: 'Terrace', say: 'So bright', ok: true }, { ...H2, area: 'Ipoh', lay: 'Condo', say: 'Do not show me', ok: false }], series: BEY })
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
check([storyOf(early, K.table), early.gone], [undefined, []], 'its photos are being copied: it is not in the answer, nor taken back')
await as(U.mei, STAFF)
await intoPublic(file)
check((await copies(K.table, plan.make.map(f => f.name))).make.length, 3, 'only a copy that arrived is one')
await sync(K.table)
check([(await read(K.table)).copy, (await inPublic()).length], [false, 4], 'all there')
const oak = storyOf(await ask(), K.table)
const nameOf = async f => (await peek(`SELECT name FROM public.mkt_product_copies WHERE source = $1 AND off_at IS NULL`, [f.path]))[0]?.name
const at = async f => ({ key: `product-stories/${await nameOf(f)}`, kind: f.path.endsWith('mp4') ? 'video' : 'image' })
check(oak.content.items.map(x => [x.id, x.m, x.p1]), [['a', await at(P1F), null], ['b', await at(FILM), await at(P2F)], ['c', null, null]], 'and in the story, each where it stands')
check(oak.content.homes, [{ id: F(6), no: 1, photo: await at(H1), area: 'Klang', lay: 'Terrace', say: 'So bright', ok: true, okBy: null, okAt: null }], 'the home that said yes, and it alone')
check([oak.content.hero, /Ipoh|Do not show|product\/|noyes|spin/.test(JSON.stringify(oak))], [null, false], 'its cover is the first picture it shows, as the POS comes to it by itself; nothing of the rest')
await now(K.table, { hero: F(2) })
check(storyOf(await ask(), K.table).content.hero, await at(P2F), 'a main photo picked is named')
await now(K.table, { hero: null })
await as(U.mei, STAFF)
await q(`DELETE FROM public.file_objects WHERE bucket_id = 'product-stories' AND name = $1`, [file])
check((await inPublic()).includes(file), true, 'a copy that is shown is nobody’s to take away')
// A photo that never arrives: after a while the story goes without it.
await now(K.table, { photos: [P1F, P2F, P3F, FILM, GIF, P4F], items: [...(await read(K.table)).items, { id: 'e', name: 'Later', t: 'A photo on its way', m: F(4) }] })
check(storyOf(await ask(), K.table), undefined, 'a photo more: it waits for its copy')
await copies(K.table)
await later('11 minutes')
check(storyOf(await ask(), K.table).content.items.map(x => x.m?.kind ?? null), ['image', 'video', null, null], 'eleven minutes on it goes without')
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
let mk = await now(K.makoto, { items: [{ id: 'n1', name: 'About', t: 'A draft of ours' }] })
await now(K.akka, { items: [{ id: 'n1', name: 'About', t: 'Ours, published' }], price: null })
await publish(K.akka)
await bells()
await push([P1, P2, P3, P4])
check([mk.live, (await read(K.makoto)).items[0].t, (await read(K.pillow)).items[0].t, (await read(K.pillow)).tablet, (await list()).tablets], [false, 'A draft of ours', 'The POS tells of a pillow', null, null], 'as until today: ours where somebody wrote, the POS’s else, nothing said of the tablets')
await later()

const first = await ask()
check(first.stories.map(s => [s.modelName, s.content.items[0].t, s.series]), [['2392', 'It reclines', null], ['ARIA', 'A bed of oak', 1], ['AKKA-FIRM', 'Ours, published', 0], ['Pillow', 'The POS tells of a pillow', null], ['Oak', 'Oak', 2]], 'what a customer may read: ours, the POS’s own; the draft of ours is neither')
check([(await ask('no version of ours')).stories.length, (await feed()).reads_since], [5, null], 'a version it was never given turns nothing')
await now(K.table, { homesOn: false })
const second = await ask()
check([second.version === first.version, (await ask(first.version)).stories?.length, (await feed()).reads_since], [false, 5, null], 'nor one that is not the last: it has something older')
const DRAFT = (await read(K.makoto)).telling
const before = await peek('SELECT * FROM public.mkt_product_stories ORDER BY model_key')
const turned = await ask(second.version)
check([(await feed()).reads_since !== null, turned.gone, turned.stories.length], [true, [], 6], 'the last one is in place there: from now on it reads from here')
const bare = ({ updatedAt, rev, ...s }) => s
check(turned.stories.filter(s => s.modelId !== K.makoto).map(bare), second.stories.map(bare), 'every story of the answer before word for word as it was')
check(await peek1('SELECT public.mkt_product_plain($1::jsonb) = $2::jsonb', [JSON.stringify(storyOf(turned, K.makoto).content), JSON.stringify(P2.content)]), true, 'and the POS’s own of the one that had a draft here: nothing on a tablet changes by it')

const mine = await read(K.sofa)
check([mine.telling !== '', mine.live, mine.pos, mine.kept, mine.series, mine.shown, mine.tablet.is, mine.by], [true, true, null, [], BEY, { by: 'pos', series: BEY }, 'on', null], 'the POS’s story is ours now, published as it was, in its series, and on the tablets')
check([mine.items.map(x => [x.name, x.t, x.m, x.p1]), mine.photos.map(f => f.pos), mine.homes.map(h => [h.area, h.ok, h.lost ?? false])], [[['Featured', 'It reclines', id(8002), id(8001)], ['Background', 'From Selat, the narrow water', null, null]], [PIC(8002, 'mp4'), PIC(8001)], [['Johor Bahru', true, false]]], 'with its photos at the POS’s address and its home’s yes')
mk = await read(K.makoto)
check([mk.items[0].t, mk.live, mk.kept.length, mk.kept[0].id === DRAFT, mk.kept[0].by, mk.series], ['The POS tells of Makoto', true, 1, true, 'Mei', ATE], 'a draft of ours gives way to what stands on the tablets, and is set aside')
check([(await read(K.akka)).items[0].t, (await read(K.akka)).kept], ['Ours, published', []], 'one published here stays: it is what the tablets have')
const untouched = before.filter(r => [K.aria, K.table, K.akka].includes(r.model_key))
check((await peek('SELECT * FROM public.mkt_product_stories WHERE model_key = ANY ($1) ORDER BY model_key', [[K.aria, K.table, K.akka]])).map(r => [r.name, r.rev, r.out_by]), untouched.map(r => [r.name, r.rev, r.out_by]), 'and nothing of ours was touched')
check([(await list()).tablets !== null, (await list()).rows.find(r => r.key === K.pillow).series], [true, BEY], 'the page is told that they read')
check((await list()).series.map(s => [s.no, s.asks]), [[1, 2990], [2, 3990], [3, 4990], [null, null]], 'and what the POS asked for its series is kept')

// ── 5 · Written here, read there ────────────────────────────────────────────────────────────────────────────────────
/** A round of the POS's: it asks with what it has, puts the answer in, and says so with the next. */
let have = turned.version
const round = async (not = []) => { const x = await ask(have, not); if (!x.same) have = x.version; return x }
const state = async key => (await read(key)).tablet.is
await now(K.sofa, { items: [{ ...mine.items[0], t: 'It reclines, all the w' }, mine.items[1]] })
check([await state(K.sofa), storyOf(await round(), K.sofa)], ['way', undefined], 'a sentence being typed waits')
check([(await round()).same, await state(K.sofa), (await read(K.aria)).tablet.is], [true, 'way', 'on'], 'the tablets keep the one before; the others are as they were')
await later()
check([storyOf(await round(), K.sofa).content.items[0].t, await state(K.sofa)], ['It reclines, all the w', 'way'], 'it rests: it goes')
check([(await round()).same, await state(K.sofa)], [true, 'on'], 'and is on the tablets once the POS says so, not before')
// A yes taken back waits for nothing, whatever is typed after it.
await now(K.table, { homesOn: true })
await round(); await round()
check([await state(K.table), (await read(K.table)).homes.map(h => h.ok)], ['on', [true, false]], 'a home on the tablets')
const homeFile = await nameOf(H1)
let homes = (await read(K.table)).homes
await now(K.table, { homes: homes.map(h => ({ ...h, ok: false })) })
await now(K.table, { items: [{ ...(await read(K.table)).items[0], t: 'Oak, and typing on' }, ...(await read(K.table)).items.slice(1)] })
const undone = storyOf(await round(), K.table)
check([undone.content.homes, undone.content.items[0].t], [[], 'Oak, and typing on'], 'taken back: gone with the next answer, in the middle of a sentence')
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
check(storyOf(await round(), K.table), undefined, 'once it is gone there too, words wait again')
await later()
await round(); await round()
// A photo in another's place: the old one stays public until the tablets have the story without it.
const [P9F] = [await send(9, 'new-front.jpg')]
const old = await nameOf(P1F)
t = await read(K.table)
await now(K.table, { photos: [...t.photos, P9F], items: t.items.map(x => (x.id === 'a' ? { ...x, m: F(9) } : x)) })
check([(await copies(K.table)).drop, (await sync(K.table))[1], await state(K.table)], [[], { make: [], drop: [] }, 'way'], 'it is on a tablet still')
check([storyOf(await round(), K.table).content.items[0].m, (await read(K.table)).copy], [await at(P9F), false], 'the new one goes')
await round()
check([await state(K.table), (await read(K.table)).copy, (await sync(K.table))[0].drop, (await inPublic()).includes(old)], ['on', true, [old], false], 'and once it is there, the old one is taken away')

// Taken back: a draft, one the ERP takes off its list. Turned off in the POS it is told all the same.
await now(K.table, { pub: false })
const back = await round()
check([back.gone, storyOf(back, K.table), await state(K.table), (await copies(K.table)).drop.length], [[K.table], undefined, 'leaving', (await inPublic()).length], 'a story taken back is named, and all its photos go')
check([(await round()).same, await state(K.table)], [true, null], 'gone there: nothing to say')
await sync(K.table)
check(await inPublic(), [], 'nothing of a draft is public')
await publish(K.table)
await sync(K.table)
await later()
const again = await round()
check([again.gone, storyOf(again, K.table).content.items[0].t], [[], 'Oak, typed agai'], 'published again it is back')
await round()
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = now() WHERE erp_id = $1', [K.table])
check([(await round()).gone, await state(K.table), (await copies(K.table)).drop.length > 0], [[K.table], 'leaving', true], 'a product that is no more takes its story along')
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = NULL WHERE erp_id = $1', [K.table])
await sync(K.table)
await round(); await round()
await asSystem()
await q('UPDATE public.erp_product_models SET active = false WHERE erp_id = $1', [K.pillow])
check([await state(K.pillow), (await round()).same], ['off', true], 'one turned off in the POS is on no shelf, and never said to be on the tablets')
await asSystem()
await q('UPDATE public.erp_product_models SET active = true WHERE erp_id = $1', [K.pillow])

// Another story stands there: it could not be put in, or somebody changed it in the POS.
await now(K.pillow, { items: [{ ...(await read(K.pillow)).items[0], t: 'Ours of the pillow' }] })
await later()
await round()
await round([K.pillow])
check([await state(K.pillow), await state(K.sofa)], ['other', 'on'], 'the POS says which: it is not on the tablets, and the page never says it is')
await round([K.pillow])
check(await state(K.pillow), 'other', 'for as long as it stands')
const s1 = storyOf(await ask(), K.pillow).stamp
await now(K.pillow, { again: true })
const s2 = storyOf(await round(), K.pillow)
check([s2.stamp !== s1, s2.content.items[0].t, await state(K.pillow)], [true, 'Ours of the pillow', 'way'], 'sent again by hand it is a new one to put in')
await round()
check(await state(K.pillow), 'on', 'and there it is')

// ── 6 · What the POS still pushes ───────────────────────────────────────────────────────────────────────────────────
/** What it has, as it pushes it back: every story it was given, and what stands beside them. */
const plain = async content => peek1('SELECT public.mkt_product_plain($1::jsonb)', [JSON.stringify(content)])
const echo = async (but = {}) => {
  const all = await ask()
  return Promise.all(all.stories.map(async s => ({ id: 'st-' + s.modelId.slice(-4), modelId: s.modelId, modelName: s.modelName, category: s.category, series: s.series ?? 2, updatedAt: '2026-12-27T06:00:00Z', content: but[s.modelId] ?? await plain(s.content) })))
}
const kept = async key => (await read(key)).kept
const quiet = Object.fromEntries(await Promise.all([K.sofa, K.aria, K.akka, K.table, K.makoto, K.pillow].map(async k => [k, (await kept(k)).length])))
let r = await push(await echo())
check([r.outcome, r.changedThere, (await list()).rows.filter(x => x.heard).length], ['applied', undefined, 0], 'its own echo of what it was given is no change made there')
check(await peek1("SELECT count(*)::int FROM public.pos_product_stories"), 6, 'and is taken in, for the report')
// One it was given before, not yet the last.
const older = await plain(storyOf(await ask(), K.sofa).content)
await now(K.sofa, { items: [{ ...(await read(K.sofa)).items[0], t: 'Told anew' }] })
await later()
await round(); await round()
await push(await echo({ [K.sofa]: older }))
check([(await kept(K.sofa)).length, (await read(K.sofa)).items[0].t], [quiet[K.sofa], 'Told anew'], 'nor is the one before, pushed late')
// Somebody used the POS's editor.
const theirs = tell(8020, 'Changed in the POS', { homes: [{ area: 'Muar', lay: 'Terrace', say: 'Ours', photo: img(8021) }] })
r = await push(await echo({ [K.sofa]: theirs }))
let s = await read(K.sofa)
check([r.changedThere, s.items[0].t, s.kept[0].pos, s.kept[0].by, new Date(s.kept[0].at).toISOString(), s.heard], [['2392'], 'Told anew', true, 'the POS', '2026-12-27T06:00:00.000Z', true], 'a change made there is kept and shown on its product, and takes nothing over')
check([(await list()).rows.filter(x => x.heard).map(x => x.name), (await round()).same], [['2392'], true], 'the list says so; the tablets are given what stands here')
await push(await echo({ [K.sofa]: theirs }))
check((await kept(K.sofa)).length, quiet[K.sofa] + 1, 'pushed again, it is one')
await push(await echo({ [K.sofa]: tell(8020, 'Changed in the POS, twice') }))
s = await read(K.sofa)
check([s.kept.filter(x => x.pos).length, s.rev === (await read(K.sofa)).rev], [1, true], 'changed there again: the latest of them')
const rev = s.rev
const taken = await save(K.sofa, rev, { telling: s.kept[0].id })
check([taken.items[0].t, taken.live, taken.kept.map(x => [x.by, x.pos ?? null]), taken.heard, taken.photos.map(p => p.pos)], ['Changed in the POS, twice', true, [['Mei', null]], false, [PIC(8020)]], 'taken over by whoever says so; ours is set aside, never lost')
const taking = storyOf(await round(), K.sofa)
check([taking.content.items[0].t, (await round()).same, await state(K.sofa)], ['Changed in the POS, twice', true, 'on'], 'and is ours from there on')
await push(await echo({ [K.aria]: tell(8022, 'A bed, told in the POS') }))
s = await read(K.aria)
const left = await save(K.aria, s.rev, { leave: s.kept[0].id })
check([left.heard, left.kept[0].left, left.items[0].t.trim(), (await list()).rows.some(x => x.heard)], [false, true, 'A bed of oak', false], 'or left: it is shown no more, and still there')
await push(await echo({ [K.aria]: tell(8022, 'A bed, told in the POS') }))
check((await read(K.aria)).heard, false, 'pushed again as it stood, it is not news')
await now(K.akka, { items: [{ ...(await read(K.akka)).items[0], t: 'Ours, published, changed' }] })
await later()
await round(); await round([K.aria])
await push(await echo({ [K.aria]: tell(8022, 'A bed, told in the POS') }))
check([(await read(K.aria)).heard, (await kept(K.aria)).filter(x => x.pos).length], [false, 1], 'nor beside a change of another product')
// One nobody ever wrote of here, told there after the switch.
await push([...(await echo()), { id: 'st-9', modelId: K.off, modelName: 'Victoria', content: tell(8030, 'Told in the POS, too late') }])
s = await read(K.off)
check([s.heard, s.live, s.items, s.kept[0].pos, (await ask()).stories.some(x => x.modelId === K.off)], [true, false, [], true, false], 'a new one told there is kept the same way, and on no answer by itself')
check([(await save(K.off, s.rev, { telling: s.kept[0].id })).items[0].t, (await read(K.off)).live], ['Told in the POS, too late', false], 'taken over it is a draft of ours')
await push([...(await echo()), { id: 'st-x', modelId: id(4040), content: tell(1, 'Of nothing we know') }])
check(await peek1('SELECT count(*)::int FROM public.mkt_product_stories WHERE model_key = $1', [id(4040)]), 0, 'a product nobody knows is none')
const stale = { snapshotAt: '2020-01-01T00:00:00Z', stories: [{ ...P1, content: tell(1, 'Old news') }] }
await as(null, [], 'service_role')
check([(await one('SELECT public.pos_stories_heard($1::jsonb)', [JSON.stringify(stale)])).outcome, (await read(K.sofa)).heard], ['stale', false], 'an old delivery changes nothing')
await as(null, [], 'service_role')
await refuses("SELECT public.pos_stories_heard('{}'::jsonb)", [], /A story delivery is a snapshotAt and a list/, 'one that is none is refused as ever')

// What the report and Performance read of 2990's stories is what the tablets have, its push on or off.
const told = async key => (await peek('SELECT story_id, model_name, category, series, price::int AS price, content, story_updated_at FROM public.pos_product_stories WHERE model_erp_id = $1', [key]))[0]
await push([])
check(await peek1('SELECT count(*)::int FROM public.pos_product_stories'), 0, 'whatever its last push said')
await now(K.aria, { series: ATE, price: '8990' })
await publish(K.aria)
await now(K.sofa, { items: [{ ...(await read(K.sofa)).items[0], t: 'With its push off' }] })
await later()
await round()
check([(await told(K.aria)).series, (await told(K.aria)).price, (await told(K.sofa)).content.items[0].t, (await told(K.sofa)).series, await peek1('SELECT count(*)::int FROM public.pos_product_stories')], [3, 8990, 'With its push off', null, 6], 'they stand in the feed’s table with the series and the price they were published at')
await now(K.aria, { pub: false })
await round()
check([await told(K.aria), await peek1('SELECT count(*)::int FROM public.pos_product_stories')], [undefined, 5], 'and go from it')
await round()

// ── 7 · Little is written of it, and it can be turned back ──────────────────────────────────────────────────────────
const logs = () => peek("SELECT status, message FROM public.erp_sync_events WHERE doc_no = 'stories-to-pos' ORDER BY id")
const many = await logs()
check([many[0], many.at(-1)], [{ status: 'applied', message: '1 product story given to the POS' }, { status: 'applied', message: '1 taken back' }], 'a line when something is given or taken back')
await round(); await round(); await round()
check((await logs()).length, many.length, 'none for asking')
await asSystem()
await q('ALTER TABLE public.erp_sync_events ADD CONSTRAINT no_more CHECK (doc_no <> $$stories-to-pos$$) NOT VALID')
await publish(K.aria)
check([storyOf(await round(), K.aria).series, (await logs()).length], [3, many.length], 'and a log that fails stops no story')
await round()
check([await state(K.aria), Date.now() - new Date((await list()).tablets).getTime() < 60_000], ['on', true], 'when the POS asked last is known to the minute')

await asSystem()
await q("UPDATE public.pos_feed_state SET reads_since = 'infinity', given = NULL WHERE feed = 'product-stories'")
check([await ask(have), await ask()], [{ off: true }, { off: true }], 'held off: whatever the POS asks, it is given nothing')
await push([{ ...P1, content: tell(8050, 'The POS tells again') }, { ...P2, modelId: K.off, id: 'st-8', content: tell(8051, 'And of this one') }])
s = await read(K.sofa)
check([s.tablet, s.heard, s.items[0].t, s.pos !== null, (await list()).tablets, (await read(K.off)).items[0].t], [null, false, 'With its push off', true, null, 'Told in the POS, too late'], 'as before the switch: what was written here stays, the POS’s story stands beside it')
check((await save(K.sofa, s.rev, { telling: '' })).items[0].t, 'The POS tells again', 'and may be shown again')
await asSystem()
await q("UPDATE public.pos_feed_state SET reads_since = NULL WHERE feed = 'product-stories'")
const open = await ask(have)
check([open.stories.length > 0, open.gone, (await feed()).reads_since], [true, [], null], 'opened again, it turns when the POS says that it has an answer, and not before')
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
  CREATE TABLE product_series (series smallint PRIMARY KEY CHECK (series IN (0, 1, 2, 3)), name text NOT NULL);
  CREATE TABLE product_series_models (model_id text PRIMARY KEY, model_name text NOT NULL, series smallint NOT NULL REFERENCES product_series (series), updated_by text, updated_by_name text, updated_at timestamptz NOT NULL DEFAULT now());
  INSERT INTO product_series VALUES (0, 'Non-series'), (1, '2990''s Signature'), (2, '2990''s Beyond'), (3, '2990''s Atelier');
`)
const side = async name => (await readFile(new URL('../../docs/pos-sync/2990s-side/' + name, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await pos.exec(await side('01_product_stories_push.sql'))
await pos.exec(await side('02_read_stories_from_the_portal.sql'))
await pos.exec(await side('02_read_stories_from_the_portal.sql'))
check((await pq('SELECT jobname, schedule FROM cron.job ORDER BY jobname')), [{ jobname: 'vp_portal_stories_pull', schedule: '30 seconds' }, { jobname: 'vp_product_stories_push', schedule: '* * * * *' }], 'the POS side runs, twice over')

// The portal as it is before all this: nothing of the rounds above.
await asSystem()
await db.exec("DELETE FROM public.mkt_product_stories s USING public.mkt_subsidiaries b WHERE b.id = s.subsidiary_id AND b.code = '2990'; DELETE FROM public.mkt_product_tablets; DELETE FROM public.mkt_product_copies; DELETE FROM public.file_objects WHERE bucket_id = 'product-stories'; DELETE FROM public.pos_product_stories; ALTER TABLE public.erp_sync_events DROP CONSTRAINT no_more")
const KEY = await p1("SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'vp_product_stories_key'")
await q("UPDATE public.pos_feed_state SET key_sha256 = $1, snapshot_at = NULL, reads_since = NULL, given = NULL, read_at = NULL", [createHash('sha256').update(KEY).digest('hex')])

/** What the receiver makes of a story pushed (customerContent, lib/pos-sync/stories.ts). */
const media = v => (v?.key ? { key: v.key, kind: v.kind } : null)
const received = c => ({ hero: media(c.hero), items: c.items.filter(x => x.name.trim() && x.t.trim()).map(x => ({ name: x.name, h: x.h, t: x.t, f: x.f, b1: x.two ? x.b1 : '', b2: x.two ? x.b2 : '', m: media(x.m), p1: x.two ? media(x.p1) : null })),
  homes: c.homes.filter(h => h.ok && h.photo).map(h => ({ area: h.area, lay: h.lay, say: h.say, photo: media(h.photo) })) })
let down = false
/** The portal's two addresses: every question of the POS's that waits, answered. */
const serve = async () => {
  for (const a of await pq('SELECT * FROM net.asked ORDER BY id')) {
    let out
    if (down) out = [500, '{"error":"a database fault"}']
    else if (createHash('sha256').update(a.headers['x-sync-secret']).digest('hex') !== (await feed()).key_sha256) out = [401, '{"error":"Unauthorized"}']
    else if (a.method === 'GET') {
      const r = await ask(a.headers['If-None-Match']?.replaceAll('"', '') ?? null, (new URL(a.url).searchParams.get('not') ?? '').split(',').filter(Boolean))
      out = r.off ? [503, '{"error":"held off"}'] : r.same ? [304, null] : [200, JSON.stringify({ version: r.version, mediaBase: 'https://cdn.houzsventure.com/product-stories', stories: r.stories, gone: r.gone })]
    } else {
      await as(null, [], 'service_role')
      const r = await one('SELECT public.pos_stories_heard($1::jsonb)', [JSON.stringify({ ...a.body, stories: a.body.stories.map(s => ({ ...s, content: received(s.content) })) })])
      out = [200, JSON.stringify(r)]
    }
    await pq('INSERT INTO net._http_response (id, status_code, content) VALUES ($1, $2, $3)', [a.id, ...out])
  }
  await pq('DELETE FROM net.asked')
}
/** Half a minute at the POS; and its push, once a minute, while it is on. */
const tick = async () => { const said = await p1('SELECT vp_feed.pull_portal_stories()'); await serve(); return said }
const pushes = async () => { await pq('SELECT vp_feed.push_product_stories()'); await serve(); const said = await p1('SELECT vp_feed.push_product_stories()'); await serve(); return said }
const live = async key => (await pq('SELECT * FROM product_stories WHERE model_id = $1 AND archived_at IS NULL', [key]))[0]
const seriesAt = key => p1('SELECT series FROM product_series_models WHERE model_id = $1', [key])
/** What the POS's own schema of a story takes (contentSchema): anything else reads there as a story with nothing in it. */
const fits = c => {
  const text = (v, n) => typeof v === 'string' && v.length <= n
  const pic = v => v === null || (/^product-stories\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|mov|webm)$/.test(v.key) && ['image', 'video'].includes(v.kind))
  const name = v => text(v, 64) && v.length > 0
  return typeof c.draft === 'boolean' && (c.price === null || (Number.isInteger(c.price) && c.price >= 1 && c.price <= 9_999_999)) && Array.isArray(c.photos) && pic(c.hero) && typeof c.homesOn === 'boolean'
    && c.items.length <= 100 && c.items.every(x => name(x.id) && text(x.name, 200) && text(x.h, 200) && text(x.t, 20_000) && text(x.f, 20_000) && typeof x.two === 'boolean' && text(x.b1, 200) && text(x.b2, 200) && pic(x.m) && pic(x.p1) && Array.isArray(x.pics))
    && (c.sections === null || (c.sections.length <= 200 && c.sections.every(s => name(s.id) && (s.own === undefined || ['text', 'pic'].includes(s.own)) && text(s.h, 200) && text(s.t, 20_000) && pic(s.m) && ['text', 'wide', 'left', 'right'].includes(s.lay) && typeof s.tint === 'boolean' && typeof s.hide === 'boolean')))
    && c.homes.length <= 500 && c.homes.every(h => name(h.id) && Number.isInteger(h.no) && h.no >= 1 && pic(h.photo) && text(h.area, 200) && text(h.lay, 200) && text(h.say, 1000) && typeof h.ok === 'boolean' && h.okBy === null && h.okAt === null)
}

// The POS as somebody left it: a story of its own, with what only the POS keeps — who agreed, photos to choose from — and two links customers hold; a
// draft; and one of a product that is published here too.
const posItem = (n, name, t, more = {}) => ({ id: 'i' + n, name, h: '', t, f: '', two: false, b1: 'Upright', b2: 'Reclined', m: null, p1: null, pics: [], ...more })
const blank = { draft: false, price: null, photos: [img(8100)], hero: null, items: [], sections: null, homesOn: true, homes: [] }
const put1 = async (key, name, category, no, content) => {
  const sid = await p1('INSERT INTO product_stories (model_id, model_name, category, series, content, updated_by_name, updated_at) VALUES ($1, $2, $3, $4, $5::jsonb, $$Somebody at the POS$$, $$2026-12-22T03:00:00Z$$) RETURNING id', [key, name, category, no || 1, JSON.stringify(content)])
  await pq('INSERT INTO product_series_models (model_id, model_name, series) VALUES ($1, $2, $3)', [key, name, no])
  return sid
}
const st2392 = await put1(K.sofa, '2392', 'Sofa', 2, { ...blank, items: [posItem(1, 'About', 'From Selat', { m: { ...img(8100), dur: 3 }, pics: [img(8100), img(8101)] }), posItem(2, 'Featured', 'It reclines', { two: true, p1: img(8101) }), posItem(3, 'Not written', '')],
  homes: [{ id: 'h1', no: 7, photo: img(8102), area: 'Muar', lay: 'Condo', say: '', ok: true, okBy: 'A name', okAt: '2026-12-22' }, { id: 'h2', no: 8, photo: img(8103), area: 'Kulai', lay: '', say: '', ok: false, okBy: null, okAt: null }] })
await pq("INSERT INTO product_story_shares VALUES ('a-link-of-a-customer', $1, true, NULL), ('one-without-the-price', $1, false, NULL)", [st2392])
await put1(K.makoto, 'Makoto', 'Sofa', 3, { ...blank, draft: true, price: 6990, items: [posItem(1, 'About', 'Still being written there')] })
const stAkka = await put1(K.akka, 'AKKA-FIRM', 'Mattress', 1, { ...blank, items: [posItem(1, 'About', 'What the POS says of Akka')] })
await pq('UPDATE vp_feed.product_stories_state SET enabled = true')
await pushes()
check((await list()).rows.filter(x => x.live).map(x => x.name), ['2392', 'AKKA-FIRM'], 'the POS pushes its two; a draft of its is its own')

// Written and published here, with a photo and a price: a new one, and one the POS tells differently.
await now(K.aria, { items: [{ id: 'n1', name: 'About', t: 'Of oak', m: F(1) }], photos: [P1F], series: ATE, price: '5990' })
await publish(K.aria)
await sync(K.aria)
const ak = await read(K.akka)
await save(K.akka, ak.rev, { pos: ak.pos.seen, items: [{ ...ak.items[0], t: 'What we say of Akka' }] })
await publish(K.akka)
await later()

// Off, it asks nothing. On: a first answer, then "I have it" — and there the switch turns.
check([await tick(), (await feed()).read_at], ['off', null], 'the POS side starts switched off')
await pq('UPDATE vp_feed.portal_stories_state SET enabled = true')
const row0 = await live(K.sofa)
check([await tick(), (await feed()).reads_since], ['asked', null], 'the first question')
check([await tick(), (await feed()).reads_since !== null], ['asked', true], 'its answer is in, and the next question says so')
check(await live(K.sofa), row0, 'the POS’s own story was not touched: not its row, not who agreed, not the photos to choose from')
check(await pq('SELECT token, story_id FROM product_story_shares ORDER BY token'), [{ token: 'a-link-of-a-customer', story_id: st2392 }, { token: 'one-without-the-price', story_id: st2392 }], 'nor the links customers hold')
const bedRow = await live(K.aria)
check([bedRow.content.items[0].t, bedRow.content.price, bedRow.series, await seriesAt(K.aria), bedRow.category, bedRow.updated_by_name], ['Of oak', 5990, 3, 3, 'Bedframe', 'Venture Portal'], 'a new one is there, in its series and at its price')
const akRow = await live(K.akka)
check([akRow.id, akRow.content.items[0].t, await seriesAt(K.akka)], [stAkka, 'What we say of Akka', 1], 'ours stands where the POS said something else: in the same row')
check([(await pq("SELECT model_id, story #>> '{content,items,0,t}' AS t, series FROM vp_feed.replaced_stories")), await p1('SELECT count(*)::int FROM vp_feed.product_stories_before')], [[{ model_id: K.akka, t: 'What the POS says of Akka', series: 1 }], 3], 'what it said is kept, and all of them as they were before')
check([(await live(K.makoto)).content.items[0].t, (await live(K.makoto)).content.draft], ['Still being written there', true], 'a draft of the POS’s is its own')
check([await state(K.sofa), await state(K.aria), await state(K.akka), (await read(K.sofa)).telling !== ''], ['on', 'on', 'on', true], 'the page says so of each')
check([await tick(), await tick(), await p1('SELECT last_status FROM vp_feed.portal_stories_state')], ['asked', 'asked', 304], 'and with nothing new, nothing is sent')

// There and back again: what the POS pushes of ours is ours, and nothing doubles.
await pushes()
check([(await list()).rows.filter(x => x.heard || x.live).map(x => [x.name, x.heard]), await peek1('SELECT count(*)::int FROM public.mkt_product_stories s WHERE s.kept <> $$[]$$')], [[['2392', false], ['AKKA-FIRM', false], ['ARIA', false]], 0], 'our stories come back as nothing new')
for (const key of [K.sofa, K.aria, K.akka]) {
  const here = storyOf(await ask(), key), there = await live(key)
  check([fits(here.content), await peek1('SELECT public.mkt_product_plain($1::jsonb) = $2::jsonb', [JSON.stringify(here.content), JSON.stringify(received(there.content))])], [true, true], here.modelName + ': in a shape the POS takes, and the same story on both sides')
}

// A day like any other: words, a series, a yes, a photo.
await now(K.sofa, { items: [{ ...(await read(K.sofa)).items[0], t: 'From Selat, told here' }, ...(await read(K.sofa)).items.slice(1)], homes: [] })
await now(K.sofa, { series: ATE, price: '9990' })
await later()
await tick(); await tick()
let there = await live(K.sofa)
check([there.id, there.content.items.map(x => x.t), there.content.homes, await seriesAt(K.sofa), there.content.price, there.updated_at > row0.updated_at], [st2392, ['From Selat, told here', 'It reclines'], [], 2, null, true], 'our words are there within the minute, in the same row; the series as long as nobody published it')
await publish(K.sofa)
await tick(); await tick()
there = await live(K.sofa)
check([await seriesAt(K.sofa), there.content.price, await state(K.sofa)], [3, 9990, 'on'], 'published, its series and its price')
check((await pq('SELECT model_id FROM vp_feed.replaced_stories ORDER BY id')).map(x => x.model_id), [K.akka], 'nothing of ours is kept there as somebody’s words: the POS’s own stand with what was there before')

// Somebody still uses the POS's editor.
await pq("UPDATE product_stories SET content = jsonb_set(content, '{items,0,t}', '\"Changed at the POS\"'), updated_at = now(), updated_by_name = 'Somebody at the POS' WHERE model_id = $1 AND archived_at IS NULL", [K.aria])
await tick()
check([(await live(K.aria)).content.items[0].t, await state(K.aria), await state(K.sofa)], ['Changed at the POS', 'other', 'on'], 'it stays on the tablets, and the page says that ours is not there')
await pushes()
check([(await read(K.aria)).heard, (await read(K.aria)).items[0].t], [true, 'Of oak'], 'what they wrote is shown here, and takes nothing over')
await now(K.akka, { items: [{ ...(await read(K.akka)).items[0], t: 'Akka, once more' }] })
await later()
await tick(); await tick()
check([(await live(K.aria)).content.items[0].t, (await live(K.akka)).content.items[0].t], ['Changed at the POS', 'Akka, once more'], 'a change of another product leaves it alone')
await now(K.aria, { again: true })
await tick(); await tick()
check([(await live(K.aria)).content.items[0].t, await state(K.aria), await p1("SELECT story #>> '{content,items,0,t}' FROM vp_feed.replaced_stories ORDER BY id DESC LIMIT 1")], ['Of oak', 'on', 'Changed at the POS'], 'sent again, ours is back; theirs is kept there too')

// Taken back, and published again.
await now(K.sofa, { pub: false })
await tick(); await tick()
const shut = (await pq('SELECT archived_at IS NOT NULL AS off, archived_by_name FROM product_stories WHERE id = $1', [st2392]))[0]
check([shut, await state(K.sofa), await p1('SELECT count(*)::int FROM product_story_shares s JOIN product_stories p ON p.id = s.story_id WHERE p.archived_at IS NULL')], [{ off: true, archived_by_name: 'Venture Portal' }, null, 0], 'a draft here is on no tablet, and its links are no longer open')
await publish(K.sofa)
await tick(); await tick()
check([(await live(K.sofa)).id, await state(K.sofa), await p1('SELECT count(*)::int FROM product_story_shares s JOIN product_stories p ON p.id = s.story_id WHERE p.archived_at IS NULL')], [st2392, 'on', 2], 'published again: the same story, and the same links open again')
await pushes()
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = now() WHERE erp_id = $1', [K.akka])
await tick(); await tick()
check([await live(K.akka), (await read(K.akka)).items[0].t], [undefined, 'Akka, once more'], 'a product that is no more goes from the tablets; what was written of it stays here')
await asSystem()
await q('UPDATE public.erp_product_models SET removed_at = NULL WHERE erp_id = $1', [K.akka])
await tick(); await tick()
check((await live(K.akka)).id, stAkka, 'and is back with it')

// One the POS cannot put in: the others are in, and it is tried again.
await pos.exec("ALTER TABLE product_stories ADD CONSTRAINT not_today CHECK (model_name <> 'Oak') NOT VALID")
await now(K.table, { items: [{ id: 'a', name: 'Table top', t: 'Oak' }] })
await publish(K.table)
await now(K.akka, { items: [{ ...(await read(K.akka)).items[0], t: 'Akka, beside it' }] })
await later()
await tick(); await tick()
check([await live(K.table), await state(K.table), (await live(K.akka)).content.items[0].t, await state(K.akka), (await p1('SELECT error FROM vp_feed.portal_stories WHERE model_id = $1', [K.table])).includes('not_today')], [undefined, 'other', 'Akka, beside it', 'on', true], 'the page never says that it is on the tablets')
await pos.exec('ALTER TABLE product_stories DROP CONSTRAINT not_today')
await tick(); await tick()
check([(await live(K.table)).content.items[0].t, await state(K.table)], ['Oak', 'on'], 'the next round has it')

// The portal is down, or holds it off: every tablet keeps what it has.
const all = () => pq('SELECT id, content, archived_at FROM product_stories ORDER BY id')
const had = await all()
down = true
await tick()
check([await tick(), await all(), await p1('SELECT last_status FROM vp_feed.portal_stories_state')], ['later', had, 500], 'no answer changes nothing')
down = false
await pq("UPDATE vp_feed.portal_stories_state SET failed_at = now() - interval '3 minutes'")
check([await tick(), await tick(), await p1('SELECT last_status FROM vp_feed.portal_stories_state')], ['asked', 'asked', 304], 'and it goes on by itself')

// The way back, as README.md has it: on the POS's side, then ours.
const readme = await side('README.md')
const back1 = readme.match(/<!-- back -->\s*```sql\n([\s\S]*?)```/)[1]
await pos.exec(back1)
check([await tick(), (await live(K.sofa)).content.items[0].t, (await live(K.sofa)).content.homes[0].okBy, await seriesAt(K.sofa), (await live(K.akka)).content.items[0].t, await live(K.aria), await p1('SELECT count(*)::int FROM product_story_shares s JOIN product_stories p ON p.id = s.story_id WHERE p.archived_at IS NULL')],
  ['off', 'From Selat', 'A name', 2, 'What the POS says of Akka', undefined, 2], 'the POS has its own stories again, as they were before the first answer')
await pushes()
await asSystem()
await db.exec(readme.match(/<!-- back, the portal's half -->\s*```sql\n([\s\S]*?)```/)[1])
check([(await list()).tablets, (await read(K.sofa)).pos !== null, (await read(K.sofa)).items[0].t], [null, true, 'From Selat, told here'], 'and here nothing written is lost')

m.done('Marketing stories to the POS')
