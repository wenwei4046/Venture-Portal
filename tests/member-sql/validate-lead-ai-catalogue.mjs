// Local PostgreSQL check of 20270102100000, 20270102234000, 20270103150000 and, of 20270110100000, what it does to the AI's reading (2027-01-02 — what Lead
// View's AI Agent looks things up in; then what an ad is about, and the campaigns a customer may be told of; then what each kind of product is covered for;
// then a product's photo for its POS, which is none of the AI's: what the first answers is asked of the last one's body). Marketing's migrations run in
// production's order (marketing-db.mjs), then the price list's two, then this one, twice. Under test: who may read it; that a brand
// reads its own list and cards alone; what is in it — sold and no longer sold, every level, the switched-off left out, what a salesperson
// gives left out, a story only once published, a home only once Marketing uses it — and what never is: a price of Marketing's series, who
// wrote a story, another brand's card; that the version alone comes back while nothing changed, and moves with each thing that can;
// a fabric add-on of nothing kept apart from the amounts 2990 Sales reads. Every product and price here is made up. No live I/O.
import { createHash } from 'node:crypto'
import { id, MAKER, marketingDb, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270102100000_lead_ai_catalogue.sql', ADS = '20270102234000_lead_ads_campaigns.sql', COVER = '20270103150000_lead_kind_warranty.sql', LEVELS = '20270101193000_retail_every_price_level.sql'
const STORIES = '20261227110000_marketing_product_stories.sql', TO_THE_POS = '20261227223000_marketing_products_to_the_pos.sql', WARRANTY = '20261231070000_marketing_default_warranty.sql'
/** What Marketing's products went through since, in production's order; the last gives each a photo of its own for the POS's catalogue. */
const SINCE = ['20270101200000_marketing_delivery_photos.sql', '20270101210000_marketing_delivery_review.sql', '20270102010000_marketing_photo_edit.sql', '20270101220000_marketing_homes_go_out.sql',
  '20270102040000_marketing_photo_pin.sql', '20270102233000_marketing_home_colour.sql'], PHOTO = '20270110100000_marketing_pos_photo.sql'
const m = await marketingDb({ skip: [STORIES, TO_THE_POS, WARRANTY] })
const { db, q, one, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify, md5 = s => createHash('md5').update(s).digest('hex')

// ── The portal round it ──────────────────────────────────────────────────────────────────────
await db.exec(await sql('20261224120000_retail_2990_and_stories.sql'))
await db.exec(`
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz, synced_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz);
  CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz);
  CREATE TABLE public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text, PRIMARY KEY (user_id, function_key, action));
  CREATE TABLE public.erp_sync_events (id bigserial PRIMARY KEY, doc_no text, period_month date, status text NOT NULL, message text, warnings text[], snapshot_at timestamptz, payload jsonb, received_at timestamptz NOT NULL DEFAULT now());
  ALTER TABLE public.app_notifications ADD CONSTRAINT app_notifications_ref_kind_check CHECK (ref_kind = ANY (ARRAY['mkt_project'::text, 'mkt_quote'::text, 'memo'::text]));
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20), ('CAR', 'Carres', 30) ON CONFLICT DO NOTHING;
  CREATE TABLE public.lead_brands (id uuid PRIMARY KEY, name text NOT NULL, deleted_at timestamptz);
  CREATE TABLE public.lead_info_cats (id uuid PRIMARY KEY, kind text NOT NULL, label text NOT NULL, sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
  CREATE TABLE public.lead_info_cards (id uuid PRIMARY KEY, cat_id uuid NOT NULL REFERENCES public.lead_info_cats(id), brand_id uuid, brand_ids uuid[] NOT NULL DEFAULT '{}', name text NOT NULL DEFAULT '', code text NOT NULL DEFAULT 'c',
    status text NOT NULL DEFAULT 'on', valid_from date, valid_until date, note text NOT NULL DEFAULT '', fields jsonb NOT NULL DEFAULT '[]', sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
  -- Production's own (mig 20261102220000), so that the app's server is let through as it is there.
  CREATE OR REPLACE FUNCTION public.lead_need(p_wants text[], p_words text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
  BEGIN
    IF NOT public.has_any_action(p_wants)
       AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '') <> 'service_role' THEN
      RAISE EXCEPTION '%', p_words USING ERRCODE = '42501';
    END IF;
  END $f$;
`)
await m.run(STORIES)
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256) VALUES ('product-stories', $1)`, [createHash('sha256').update('a key only the POS has, as long as its own is').digest('hex')])
await m.run(TO_THE_POS)
await m.run(WARRANTY)
await db.exec(await sql(LEVELS))

// ── The function, and the one statement of the receiver's ────────────────────────────────────
const body = async () => (await peek1(`SELECT prosrc FROM pg_proc WHERE oid = 'public.ingest_erp_retail_prices(jsonb)'::regprocedure`)).replace(/\r/g, '')
const before = await body()
check(md5(before), 'b4782c014f60ce5e133e08020750e6b3', 'the receiver is the one this was written from')
await asSystem()
await db.exec(await sql(MIG))
const after = await body()
await db.exec(await sql(MIG))
check(await body(), after, 'twice is once')
check(after.replace(/,\n {6}-- Free for one product[\s\S]*?'\[\]'::jsonb\)\),\n {6}v_fabrics/, '),\n      v_fabrics') === before, true, 'one statement is added, and nothing else moves')
await db.exec(`CREATE FUNCTION public.zz_keep() RETURNS text LANGUAGE sql AS $f$ SELECT prosrc FROM pg_proc WHERE oid = 'public.ingest_erp_retail_prices(jsonb)'::regprocedure $f$`)
await db.exec(`CREATE OR REPLACE FUNCTION public.ingest_erp_retail_prices(p_batch jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $f$ BEGIN RETURN p_batch; END $f$`)
await refuses((await sql(MIG)).replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '').split('DO $do$')[1].replace(/^/, 'DO $do$').split('$do$;')[0] + '$do$', [], /changed since this migration was written/, 'a receiver it does not know stops it')
await db.exec(`CREATE OR REPLACE FUNCTION public.ingest_erp_retail_prices(p_batch jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $f$${after}$f$; DROP FUNCTION public.zz_keep()`)
check(await peek1(`SELECT string_agg(grantee || ' ' || privilege_type, ', ' ORDER BY grantee) FROM information_schema.routine_privileges WHERE routine_name = 'lead_ai_catalogue' AND grantee <> 'postgres'`), 'authenticated EXECUTE, service_role EXECUTE', 'nobody signed out may call it')

// ── What an ad is about, and a campaign's switch: over it, twice ─────────────────────────────
await db.exec(`
  CREATE OR REPLACE FUNCTION public.lead_actor_name() RETURNS text LANGUAGE sql STABLE AS $f$ SELECT 'Mei Ling' $f$;
  CREATE OR REPLACE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE plpgsql AS $f$ BEGIN IF current_setting('test.closed', true) = ANY (p_pages) THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $f$;
`)
const bodyOf = f => peek1(`SELECT replace(prosrc, chr(13), '') FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const [SAVE, WHOLE] = ['mkt_campaign_save(uuid, integer, jsonb)', 'mkt_campaign_whole(uuid)']
const as_was = { [SAVE]: await bodyOf(SAVE), [WHOLE]: await bodyOf(WHOLE) }
await asSystem()
await db.exec(await sql(ADS))
const once = { [SAVE]: await bodyOf(SAVE), [WHOLE]: await bodyOf(WHOLE), ai: await bodyOf('lead_ai_catalogue(uuid, text)') }
await db.exec(await sql(ADS))
check([await bodyOf(SAVE), await bodyOf(WHOLE), await bodyOf('lead_ai_catalogue(uuid, text)')], [once[SAVE], once[WHOLE], once.ai], 'twice is once')
check(once[WHOLE].replace(" 'told', c.for_customers,", ''), as_was[WHOLE], 'the page’s read gains the switch, and nothing else of it moves')
check(once[SAVE].replace(/  -- The AI may tell customers of it \(2027-01-02\): on, or off\.\n  IF p_patch \? 'told' THEN\n[^\n]*\n  END IF;\n/, '').replace(', for_customers = v_c.for_customers,', ','), as_was[SAVE], 'its save gains two statements')
check(await peek1(`SELECT jsonb_build_array(reads, mode) FROM public.audit_registered WHERE t = 'lead_ad_products'`), [['leads'], 'all'], 'who confirmed an ad is in the Audit log')

// ── What each kind is covered for: two statements of it, twice ───────────────────────────────
const AI = 'lead_ai_catalogue(uuid, text)', whoMay = () => peek1(`SELECT jsonb_build_array(prosecdef, provolatile, proconfig, proacl::text) FROM pg_proc WHERE oid = 'public.${AI}'::regprocedure`)
check(md5(once.ai), '43f95c47b42f1af04e80872989f98ec0', 'the body it was written from')
const mayWas = await whoMay()
await db.exec(await sql(COVER))
const covers = await bodyOf(AI)
await db.exec(await sql(COVER))
check(await bodyOf(AI), covers, 'twice is once')
check(covers.replace(/ {4}-- What each kind is covered for,[\s\S]*?'\[\]'::jsonb\)\),\n/, '').replace("md5(concat_ws('|', '3', v_today,", "md5(concat_ws('|', '2', v_today,"), once.ai, 'two statements, and nothing else of it moves')
check(await whoMay(), mayWas, 'and whoever may ask may ask')
await db.exec(`CREATE OR REPLACE FUNCTION public.lead_ai_catalogue(p_brand uuid, p_known text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $f$ BEGIN RETURN '{}'; END $f$`)
await refuses(`DO $do$${(await sql(COVER)).replace(/\r/g, '').split('DO $do$')[1].split('$do$;')[0]}$do$`, [], /changed since this migration was written/, 'a body it does not know stops it')
await db.exec(`CREATE OR REPLACE FUNCTION public.lead_ai_catalogue(p_brand uuid, p_known text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $f$${covers}$f$`)

// ── A product's photo for its POS: two more of its words it is not to read, twice ────────────
for (const f of SINCE) await m.run(f)
check([md5(covers), await bodyOf(AI)], ['0c47b66cf4e870c15a36b60e26644d80', covers], 'production’s body of 2 January, and nothing since has touched it')
await m.run(PHOTO)
const apart = await bodyOf(AI)
await m.run(PHOTO)
check([await bodyOf(AI), await whoMay()], [apart, mayWas], 'twice is once, and whoever may ask may ask')
check(apart.replace(", 'posPhoto', 'posPhotoAt'];", '];'), covers, 'two words, and nothing else of it moves')

// ── A brand, its products and its cards ──────────────────────────────────────────────────────
const B = { home: id(7001), carres: id(7002), mini: id(7003), gone: id(7004) }
const K = { sofa: id(9001), old: id(9002), bed: id(9003), gone: id(9004), service: id(9005) }
const C = { shop: id(7101), pay: id(7102), offer: id(7103) }
await q(`INSERT INTO public.lead_brands VALUES ('${B.home}', '2990s', NULL), ('${B.carres}', 'Carres', NULL), ('${B.mini}', '2990s mini', NULL), ('${B.gone}', 'Old', now())`)
await q(`INSERT INTO public.lead_info_cats (id, kind, label, sort_order) VALUES ('${C.shop}', 'showroom', 'Showrooms', 1), ('${C.pay}', 'topic', 'Payment methods', 2), ('${C.offer}', 'topic', 'Sofa ask', 3)`)
const card = (n, cat, brands, name, more = '') => q(`INSERT INTO public.lead_info_cards (id, cat_id, brand_id, brand_ids, name, note${more ? ', status' : ''}) VALUES ('${id(n)}', '${cat}', ${brands.length === 1 ? `'${brands[0]}'` : 'NULL'}, $1::uuid[], $2, 'words'${more ? `, '${more}'` : ''})`, [brands, name])
await card(7201, C.shop, [B.home], 'Our showroom')
await card(7202, C.shop, [B.carres], 'Their showroom')
await card(7203, C.pay, [], 'For every brand')
await card(7204, C.shop, [B.home], 'Not ready', 'draft')
await card(7205, C.offer, [B.home], 'From RM490')
await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category, active, allowed_options, removed_at) VALUES
  ('${K.sofa}', '7101', 'Meranti', 'SOFA', true, $1, NULL), ('${K.old}', 'Kapur', 'Kapur', 'SOFA', false, '{}', NULL), ('${K.bed}', 'rusa', ' RUSA ', 'BEDFRAME', true, '{"sizes": ["K"]}', NULL),
  ('${K.gone}', 'Lama', 'Lama', 'SOFA', true, '{}', now()), ('${K.service}', 'SVC', 'Carried up', 'SERVICE', true, '{}', NULL)`,
[J({ sizes: ['24'], fabrics: ['PS-01'], compartments: ['2A(LHF)', 'L(RHF)'], specials: ['Latex Seat'], leg_heights: ['4"'], arms_optional: true, mixed_seat_sizes: true })])
let clock = Date.parse('2027-01-01T01:00:00Z')
const LIST = {
  companyId: 2,
  products: [{ code: '7101-2A(LHF)', name: 'SOFA 2A', category: 'SOFA', baseModel: '7101', modelId: K.sofa, onSale: true, levelPrices: [{ height: '24', level: 'PRICE_2', priceSen: 170000 }, { height: '24', level: 'PRICE_3', priceSen: 210000 }] },
    { code: '7101-L(RHF)', name: 'SOFA L', category: 'SOFA', baseModel: '7101', modelId: K.sofa, onSale: false, levelPrices: [{ height: '24', level: 'PRICE_2', priceSen: 150000 }] },
    { code: 'RUSA-(K)', name: 'RUSA', category: 'BEDFRAME', modelId: K.bed, size: '6FT', onSale: true, levelPrices: [{ level: 'PRICE_2', priceSen: 130000, pwpPriceSen: 90000 }] },
    { code: 'NO-PRICE', name: 'NEW', category: 'SOFA', modelId: K.sofa, onSale: true }, { code: 'SVC-1', name: 'CARRIED', category: 'SERVICE', modelId: K.service, onSale: true, levelPrices: [{ priceSen: 8000 }] }],
  combos: [{ id: 'k1', baseModel: '7101', modules: [['2A(LHF)'], ['L(RHF)']], tier: 'PRICE_2', effectiveFrom: '2026-12-01', pickOrder: 1, pricesSen: { 24: 290000 }, levelPricesSen: { PRICE_2: { 24: 290000 } }, includes: [] }],
  fabric: [{ on: 'sofa', tier: 'PRICE_2', priceSen: 10000 }, { on: 'sofa with', ref: 'CNR', tier: 'PRICE_2', priceSen: 15000 }, { on: 'model', ref: '7101', tier: 'PRICE_2', priceSen: 0 }, { on: 'sofa', tier: 'PRICE_3', priceSen: 0 }, { on: 'model', tier: 'PRICE_2', priceSen: 0 }],
  extras: [{ group: 'special', label: 'Latex Seat', priceSen: 40000 }],
  fabrics: [{ series: 'PASAR', code: 'PS-01', name: 'Pearl', active: true, sofaLevel: 'PRICE_2', bedframeLevel: 'PRICE_2', sofaAddOn: 'A', bedframeAddOn: 'none' }, { series: 'PASAR', code: 'PS-02', name: 'Sand', active: false, sofaLevel: 'PRICE_2', sofaAddOn: 'A' }],
  promotions: [{ id: 'p1', name: 'PWP 1', type: 'pwp', active: true, qty: 1, buy: [{ category: 'SOFA', modelId: K.sofa }], get: [{ category: 'BEDFRAME', modelId: K.bed }] }, { id: 'p2', name: 'Lucky', type: 'free_item', active: true, qty: 1, buy: [], get: [{ modelId: K.bed }] },
    { id: 'p3', name: 'Over', type: 'promo', active: false, qty: 1, buy: [{ modelId: K.sofa }], get: [{ modelId: K.sofa }] }],
  delivery: { baseSen: 20000, crossCategorySen: 10000 }, orderAddOns: [{ id: 'a', name: 'Old mattress taken away', priceSen: 7000, per: 'piece' }],
}
const send = async (more = {}) => { clock += 60_000; await as(null, [], 'service_role'); return one(`SELECT public.ingest_erp_retail_prices($1::jsonb)`, [J({ ...LIST, ...more, snapshotAt: new Date(clock).toISOString() })]) }
check((await send()).outcome, 'applied', 'the list comes in')
const READ = ['leads.view', 'leads.create']
const ask = async (brand = B.home, known = null, cells = READ) => { await as(U.siti, cells); return one(`SELECT public.lead_ai_catalogue($1, $2)`, [brand, known]) }

// ── Who may ──────────────────────────────────────────────────────────────────────────────────
for (const [cells, what] of [[[], 'nothing'], [['leads.view'], 'Lead View · View alone'], [['marketing.manage'], 'Marketing alone']]) {
  await as(U.siti, cells)
  await refuses(`SELECT public.lead_ai_catalogue($1)`, [B.home], /needs Lead View · Create or Manage/, `${what} reads none of it`)
}
check((await ask(B.home, null, ['leads.manage'])).brand.name, '2990s', 'Manage does')
await as(null, [], 'service_role')
await q(`SELECT set_config('request.jwt.claims', '{"role": "service_role"}', false)`)
check((await one(`SELECT public.lead_ai_catalogue($1)`, [B.home])).list, '2990', 'the app’s own server does, with nobody signed in')
await q(`SELECT set_config('request.jwt.claims', '', false)`)
await as(U.siti, READ)
for (const b of [id(7999), B.gone]) await refuses(`SELECT public.lead_ai_catalogue($1)`, [b], /not in Lead View/, 'a brand that is not there, or no more')

// ── What is in it ────────────────────────────────────────────────────────────────────────────
const a = await ask()
check([a.brand, a.list, a.list_rows], [{ id: B.home, name: '2990s' }, '2990', null], 'whose it is')
check(a.pos.models.map(x => [x.code, x.name, x.kind, x.on]), [['7101', 'Meranti', 'SOFA', true], ['Kapur', 'Kapur', 'SOFA', false], ['Lama', 'Lama', 'SOFA', false], ['rusa', 'RUSA', 'BEDFRAME', true]], 'every model, the stopped ones said so, no service')
check(a.pos.models[0].o, { sizes: ['24'], fabrics: ['PS-01'], compartments: ['2A(LHF)', 'L(RHF)'], specials: ['Latex Seat'], arms_optional: true, mixed_seat_sizes: true }, 'of its options the ones a price or a question needs')
check(a.pos.skus.map(x => [x.c, x.l]), [['7101-2A(LHF)', [{ h: '24', p: 1700, t: 'PRICE_2' }, { h: '24', p: 2100, t: 'PRICE_3' }]], ['RUSA-(K)', [{ p: 1300, t: 'PRICE_2', w: 900 }]]], 'what is on sale with a price, at every level')
check(a.pos.sets.map(x => [x.b, x.l, x.o, x.i]), [['7101', { PRICE_2: { 24: 2900 } }, 1, []]], 'the sets')
check(a.pos.fabrics.map(x => x.code), ['PS-01'], 'a fabric switched off is not there')
check(a.pos.promotions.map(x => x.name), ['PWP 1'], 'nor a promotion that is over, nor what a salesperson gives')
check([a.pos.delivery, a.pos.orderAddOns.map(x => x.name)], [{ base: 200, cross: 100, rules: [] }, ['Old mattress taken away']], 'the delivery fee and what may be added')
check(a.pos.addOns, [{ on: 'sofa', ref: null, tier: 'PRICE_2', price: 100 }, { on: 'sofa with', ref: 'CNR', tier: 'PRICE_2', price: 150 }, { on: 'model', ref: '7101', tier: 'PRICE_2', price: 0 }], 'an add-on of nothing for one product is an answer; one without a product, or for every sofa, is not')
check(await peek1(`SELECT d.addons -> 'fabric' FROM public.erp_retail_deliveries d`), [{ on: 'sofa', ref: null, tier: 'PRICE_2', price: 100 }, { on: 'sofa with', ref: 'CNR', tier: 'PRICE_2', price: 150 }], 'and 2990 Sales reads the amounts it read')
check([a.info.cats.map(x => x.label), a.info.cards.map(x => x.name)], [['Showrooms', 'Payment methods'], ['Our showroom', 'For every brand']], 'its own showrooms and instalments, not a draft, not another brand’s, not an old offer')
check(a.docs, [], 'nothing is published yet')
check(Object.keys(a.at).filter(k => a.at[k]).sort(), ['info', 'prices', 'products'], 'when each last changed')

// ── Stories and homes ────────────────────────────────────────────────────────────────────────
const product = (key, brand = '2990') => as(U.mei, STAFF).then(() => one(`SELECT public.mkt_product($1, $2)`, [brand, key]))
const write = async (key, patch, brand = '2990') => { const { rev } = await product(key, brand); return one(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, J(patch)]) }
await write(K.sofa, { items: [{ id: 'n1', name: 'About', t: 'It is low and wide', h: '', f: '' }] })
check((await ask()).docs, [], 'a draft is not told')
await write(K.sofa, { pub: true, out: '' })
const [doc] = (await ask()).docs
check([doc.name, doc.live, doc.items[0].t], ['Meranti', true, 'It is low and wide'], 'a published one is')
check(['price', 'asks', 'by', 'at', 'kept', 'pos', 'shown', 'placed', 'telling', 'rev', 'skus'].filter(k => k in doc), [], 'without what it costs in its series, or who wrote it')
await asSystem()
await q(`UPDATE public.mkt_product_stories SET pos_photo = $1::jsonb, pos_photo_at = now() WHERE model_key = '${K.sofa}'`, [J({ id: id(7300), path: 'product/front/front.jpg', by: 'Mei' })])
check([J((await ask()).docs).includes('front.jpg'), 'posPhoto' in (await ask()).docs[0], 'posPhotoAt' in (await ask()).docs[0]], [false, false, false], 'nor the photo its POS shows: that is no photo of its story')
await asSystem()
await q(`INSERT INTO public.mkt_product_series (subsidiary_id, name, description, tone, features, price, by_name) SELECT s.id, 'Pasir', 'Soft', 'calm', 'deep seats', 3990, 'Mei' FROM public.mkt_subsidiaries s WHERE s.code = '2990'`)
const series = (await ask()).series
check([series.at(-1).name, series.at(-1).text, series.at(-1).feat], ['Pasir', 'Soft', 'deep seats'], 'a series says what it is')
check([...new Set(series.flatMap(x => Object.keys(x)))].sort(), ['feat', 'id', 'name', 'text'], 'never what it costs, nor who wrote it')
await asSystem()
await q(`INSERT INTO public.mkt_product_stories (subsidiary_id, model_key, typed, written, published, homes, homes_on) SELECT s.id, '${K.bed}', false, true, false, $1::jsonb, true FROM public.mkt_subsidiaries s WHERE s.code = '2990'`,
  [J([{ id: 'h1', path: 'product/h1/a.jpg', mime: 'image/jpeg', area: 'Ipoh', lay: 'King', say: '', ok: false }])])
const homes = async () => (await ask()).docs.map(d => [d.name, d.live, d.homes.length])
check(await homes(), [['Meranti', true, 0]], 'a home nobody uses brings nothing')
await asSystem()
await q(`UPDATE public.mkt_product_stories SET homes = jsonb_set(homes, '{0,ok}', 'true'), rev = rev + 1, updated_at = now() WHERE model_key = '${K.bed}'`)
check(await homes(), [['Meranti', true, 0], ['RUSA', false, 1]], 'one Marketing uses comes, published or not')

// ── What each kind is covered for ────────────────────────────────────────────────────────────
const cover = async (set, brand = '2990') => { await as(U.mei, STAFF); const { warranty } = await one(`SELECT public.mkt_product_list($1, false)`, [brand]); return one(`SELECT public.mkt_product_warranty($1, $2, $3::jsonb)`, [brand, warranty.rev, J(set)]) }
const covered = async (brand = B.home) => { const { warranty } = await ask(brand); return [warranty.of, warranty.own] }
check([await covered(), (await ask()).warranty.at], [[{}, []], null], 'nobody wrote any')
await cover({ BEDFRAME: '5 years\nT&C apply', SOFA: '3 years on foam' })
check(await covered(), [{ SOFA: '3 years on foam', BEDFRAME: '5 years\nT&C apply' }, []], 'written once for a kind, the AI has it as it was typed: published or not')
check([Object.keys((await ask()).warranty).sort(), !!(await ask()).warranty.at], [['at', 'of', 'own'], true], 'with when, and never who')
await write(K.bed, { rows: [{ id: 'size', name: 'Size', v: 'King' }, { id: 'warranty', name: 'Warranty', v: '' }] })
check((await covered())[1], [], 'a product whose own row is empty goes by it')
await write(K.bed, { rows: [{ id: 'warranty', name: 'Warranty', v: '2 years' }] })
check((await covered())[1], [K.bed], 'one somebody writes another for does not')
await write(K.bed, { rows: [{ id: 'size', name: 'Size', v: 'King' }] })
check((await covered())[1], [K.bed], 'nor one whose row was taken off')
await write(K.bed, { rows: [{ id: 'warranty', name: 'Warranty', v: ' ' }] })
check((await covered())[1], [], 'put back, it goes by it again')
await cover({ BEDFRAME: '' })
check((await covered())[0], { SOFA: '3 years on foam' }, 'emptied, a kind has none')
await cover({ MATTRESS: '10 years' }, 'CAR')
check([await covered(B.carres), (await covered())[0], await covered(B.mini)], [[{ MATTRESS: '10 years' }, []], { SOFA: '3 years on foam' }, [{}, []]], 'each brand its own, and a brand without a list none')
await cover({ SOFA: '' }); await cover({ MATTRESS: '' }, 'CAR')

// ── The other brands ─────────────────────────────────────────────────────────────────────────
await as(U.mei, STAFF)
await asSystem()
await q(`INSERT INTO public.mkt_product_stories (subsidiary_id, model_key, typed, name, kind, on_sale) SELECT s.id, $1, true, 'Nilam', 'MATTRESS', true FROM public.mkt_subsidiaries s WHERE s.code = 'CAR'`, [id(9101)])
const c = await ask(B.carres)
check([c.list, c.pos, c.info.cards.map(x => x.name)], ['CAR', null, ['Their showroom', 'For every brand']], 'Carres reads no price of the POS, and its own cards')
check(J(c).includes('Meranti'), false, 'nor a product of 2990')
const n = await ask(B.mini)
check([n.list, n.pos, n.docs, n.series, n.info.cards.map(x => x.name)], [null, null, [], [], ['For every brand']], 'a brand without a list has none')
check(c.list_rows.filter(x => x.name === 'Nilam').map(x => [x.kind, x.on, Object.keys(x).sort().join()]), [['MATTRESS', true, 'code,key,kind,name,on']], 'Carres has the products typed for it, by name and kind alone')

// ── The version ──────────────────────────────────────────────────────────────────────────────
let v = (await ask()).v
check(await ask(B.home, v), { v, same: true }, 'nothing changed: the version alone')
check((await ask(B.carres, v)).list, 'CAR', 'another brand’s version stands for nothing here')
const moved = async (what, change) => { await asSystem(); await change(); const now = await ask(B.home, v); check([now.same, now.v === v], [undefined, false], `it moves with ${what}`); v = now.v }
await moved('a new price list', () => send())
await moved('a product switched off in Modular', () => q(`UPDATE public.erp_product_models SET active = false WHERE erp_id = '${K.bed}'`))
await moved('a product’s fabrics', () => q(`UPDATE public.erp_product_models SET allowed_options = allowed_options || '{"fabrics": []}' WHERE erp_id = '${K.sofa}'`))
await moved('a story taken back', async () => { await write(K.sofa, { pub: false }) })
await moved('a series put in other words', () => q(`UPDATE public.mkt_product_series SET description = 'Firm', rev = rev + 1, updated_at = now() + interval '1 second'`))
await moved('a kind’s warranty', () => q(`INSERT INTO public.mkt_product_names (subsidiary_id, kind, groups, warranty) SELECT id, 'SOFA', '[]', '5 years' FROM public.mkt_subsidiaries WHERE code = '2990' ON CONFLICT (subsidiary_id, kind) DO UPDATE SET warranty = excluded.warranty`))
await moved('a card of General info', () => q(`UPDATE public.lead_info_cards SET note = 'other words', updated_at = now() + interval '1 second' WHERE id = '${id(7201)}'`))
await moved('a card taken away', () => q(`UPDATE public.lead_info_cards SET deleted_at = now() WHERE id = '${id(7201)}'`))
check(await ask(B.home, v), { v, same: true }, 'and then stands')

// ── A campaign, once Marketing opens it to customers ─────────────────────────────────────────
await asSystem()
const [POS, CAR] = [await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = '2990'`), await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)]
const day = n => peek1(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + $1::integer)::text`, [n])
const [Y, D0, D5] = [await day(-3), await day(0), await day(5)]
const campaign = (patch, user = U.mei, cells = MAKER) => as(user, cells).then(() => one(`SELECT public.mkt_campaign_save(NULL, NULL, $1::jsonb)`, [J({ sub: POS, name: 'New year, new sofa', from: D0, until: D5, ...patch })]))
const change = (c, patch, cells = STAFF) => as(U.siti, cells).then(() => one(`SELECT public.mkt_campaign_save($1, $2, $3::jsonb)`, [c.id, c.rev, J(patch)]))
const told = async (brand = B.home) => (await ask(brand)).campaigns
let sale = await campaign({ theme: 'Sit before you buy', products: [{ name: 'sofa' }], offers: [{ id: 'o1', kind: 'discount', text: '50% off' }] })
check([sale.told, await told(), await ask(B.home, v)], [false, [], { v, same: true }], 'a new one is not told, and the AI’s copy stands')
sale = await change(sale, { told: true })
check(sale.told, true, 'switched on by whoever may change a campaign')
const open = await ask(B.home, v)
check([open.same, open.campaigns], [undefined, [{ name: 'New year, new sofa', kind: 'promotion', theme: 'Sit before you buy', products: [{ name: 'sofa' }], from: D0, until: D5 }]], 'the AI hears of it at once: what, which products, which days')
check(J(open).includes('50% off'), false, 'never what it gives: an amount is the POS’s to say')
check([(await told(B.carres)).length, (await told(B.mini)).length], [0, 0], 'no other brand’s AI does')
v = open.v
sale = await change(sale, { theme: 'Try it first' })
check([sale.told, (await told())[0].theme, (await ask(B.home, v)).v === v], [true, 'Try it first', false], 'another change leaves the switch, and reaches the AI')
await as(U.siti, VIEW)
await refuses(`SELECT public.mkt_campaign_save($1, $2, '{"told": false}'::jsonb)`, [sale.id, sale.rev], /not open to your account/, 'looking at it changes nothing')
await refuses(`UPDATE public.mkt_campaigns SET for_customers = true`, [], /permission denied/, 'nor does the table let anybody')
for (const [patch, what] of [[{ from: await day(2), until: D5 }, 'one that has not begun'], [{ from: Y, until: await day(-1) }, 'one that is over'], [{ from: Y, until: D5, name: 'TEST raya' }, 'a trial one']]) {
  sale = await change(sale, patch)
  check(await told(), [], `${what} is not told, switch or no switch`)
}
sale = await change(sale, { name: 'Testimonials week', from: Y, until: D0 })
check((await told()).map(x => x.name), ['Testimonials week'], 'on its last day it still is')
check((await change(sale, { told: 'yes' })).told, false, 'anything but on is off')
check(await told(), [], 'and off, it is gone')

// ── What an ad is about ──────────────────────────────────────────────────────────────────────
const AD = '120251150603950254', MANAGE = ['leads.view', 'leads.manage']
const confirm = (data, { ad = AD, brand = B.home, cells = MANAGE } = {}) => as(U.siti, cells).then(() => one(`SELECT public.lead_set_ad_products($1, $2, $3::jsonb)`, [ad, brand, data === null ? null : J(data)]))
const SAY = `SELECT public.lead_set_ad_products($1, $2, $3::jsonb)`
v = (await ask()).v
check((await ask()).ads, [], 'an ad nobody confirmed is about nothing: the AI is not to guess')
const said = await confirm({ name: ' [Promo] Meranti ', kind: 'sofa', products: [{ key: K.sofa, name: 'Meranti' }, { key: '', name: 'x' }] })
check([said.adId, said.kind, said.products, said.by], [AD, 'sofa', [{ key: K.sofa, name: 'Meranti' }], 'Mei Ling'], 'confirmed, with who did')
check([(await ask(B.home, v)).ads, (await ask(B.carres)).ads], [[{ id: AD, name: '[Promo] Meranti', kind: 'sofa', products: [{ key: K.sofa, name: 'Meranti' }] }], []], 'its brand’s AI hears of it at once, no other')
await confirm({ kind: 'mattress' })
check((await ask()).ads.map(x => [x.kind, x.products]), [['mattress', []]], 'said otherwise, it is that')
await as(U.siti, ['leads.view'])
check((await one(`SELECT public.lead_ad_products()`)).map(x => [x.adId, x.kind, x.by]), [[AD, 'mattress', 'Mei Ling']], 'Settings reads them with View')
await refuses(SAY, [AD, B.home, J({ kind: 'sofa' })], /Lead View · Manage/, 'View confirms nothing')
await as(U.siti, [])
await refuses(`SELECT public.lead_ad_products()`, [], /own permission/, 'and nobody else reads them')
await refuses(`SELECT * FROM public.lead_ad_products`, [], /permission denied/, 'the table is the functions’ alone')
await as(U.siti, MANAGE)
await q(`SELECT set_config('test.closed', '/leads/settings', false)`)
await refuses(SAY, [AD, B.home, J({ kind: 'sofa' })], /Not open to you/, 'the Settings page’s unticked box closes it')
await q(`SELECT set_config('test.closed', '', false)`)
for (const [args, pattern] of [[['x', B.home, J({ kind: 'sofa' })], /not one of Meta/], [[AD, B.gone, J({ kind: 'sofa' })], /brand is gone/], [[AD, B.home, J({ kind: 'boat' })], /what the ad sells/], [[AD, B.home, '{}'], /what the ad sells/],
  [[AD, B.home, J({ kind: 'sofa', products: Array.from({ length: 13 }, (_, i) => ({ key: `k${i}`, name: 'n' })) })], /At most 12/]]) await refuses(SAY, args, pattern, `${args[2]} is refused`)
v = (await ask()).v
check([await confirm(null), (await ask(B.home, v)).ads], [null, []], 'taken off, the AI forgets it')

m.done('lead-ai-catalogue')
await db.close()
