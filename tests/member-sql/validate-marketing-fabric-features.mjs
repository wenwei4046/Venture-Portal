// Local PostgreSQL check of 20270112100000 (2027-01-02 — Marketing › Product › Fabrics): what a fabric series can do is written once, by whoever may
// edit, on the count it was read at; the page's list has it with the series the POS sells; Lead View's AI has it of its own brand alone, and its
// version moves with it; a sofa says its pieces. Marketing's migrations run in production's order, then this one, twice. All made up. No live I/O.
import { createHash } from 'node:crypto'
import { id, marketingDb, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270102100000_lead_ai_catalogue.sql', ADS = '20270102234000_lead_ads_campaigns.sql', COVER = '20270103150000_lead_kind_warranty.sql', LEVELS = '20270101193000_retail_every_price_level.sql'
const STORIES = '20261227110000_marketing_product_stories.sql', TO_THE_POS = '20261227223000_marketing_products_to_the_pos.sql', WARRANTY = '20261231070000_marketing_default_warranty.sql'
/** What Marketing's products went through since, in production's order; the last gives each a photo of its own for the POS's catalogue. */
const SINCE = ['20270101200000_marketing_delivery_photos.sql', '20270101210000_marketing_delivery_review.sql', '20270102010000_marketing_photo_edit.sql', '20270101220000_marketing_homes_go_out.sql',
  '20270102040000_marketing_photo_pin.sql', '20270102233000_marketing_home_colour.sql'], PHOTO = '20270110100000_marketing_pos_photo.sql'
const MINE = '20270112100000_marketing_fabric_features.sql'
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

await db.exec(`
  CREATE OR REPLACE FUNCTION public.lead_actor_name() RETURNS text LANGUAGE sql STABLE AS $f$ SELECT 'Mei Ling' $f$;
  CREATE OR REPLACE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE plpgsql AS $f$ BEGIN IF current_setting('test.closed', true) = ANY (p_pages) THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $f$;
`)
await asSystem()
for (const f of [MIG, ADS, COVER]) await db.exec(await sql(f))
for (const f of [...SINCE, PHOTO]) await m.run(f)

// ── The migration, twice ─────────────────────────────────────────────────────────────────────
const TOUCHED = { 'mkt_product_list(text, boolean)': '5f69946d9464e49c61b7885f3fef3325', 'mkt_product_rows(uuid, text, text[], boolean)': 'b8e6ea789c82af1a1560bb632aae592a', 'lead_ai_catalogue(uuid, text)': 'ee0a8495ba4d47aa4cc4e5f0a16111c2' }
const bodyOf = f => peek1(`SELECT replace(prosrc, chr(13), '') FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const was = {}, once = {}
for (const [f, sum] of Object.entries(TOUCHED)) { was[f] = await bodyOf(f); check(md5(was[f]), sum, `${f}: as production runs it before this`) }
await asSystem()
await m.run(MINE)
for (const f of Object.keys(TOUCHED)) once[f] = await bodyOf(f)
await m.run(MINE)
for (const f of Object.keys(TOUCHED)) check([await bodyOf(f), once[f] === was[f]], [once[f], false], `${f}: changed, and the same however often it runs`)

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


// ── Before anybody writes one ────────────────────────────────────────────────────────────────
const list = (brand = '2990') => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product_list($1, false)`, [brand]))
const NONE = { rev: 0, of: {}, by: null, at: null }
check((await list()).fabrics, { ...NONE, series: [{ name: 'PASAR', colours: 1 }] }, 'the series the POS sells, its switched-off colour left out; nothing of them yet')
check((await list('CAR')).fabrics, { ...NONE, series: [] }, 'Carres has no such list')
check((await one(`SELECT public.mkt_product('2990', $1)`, [K.sofa])).options.pieces, ['2A(LHF)', 'L(RHF)'], 'a sofa says its pieces')
// What it is sold as at one price, each once, of a piece that may be either way round the first: one not yet begun, and another sofa's, never.
await q('RESET ROLE')
await q(`INSERT INTO public.erp_retail_combos (company_id, combo_id, base_model, label, modules, tier, effective_from, prices)
  SELECT 2, v.id, v.b, '', v.m::jsonb, 'PRICE_2', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + v.d, '{}'::jsonb
    FROM (VALUES ('s1', '7101', '[["2A(LHF)","2A(RHF)"],["L(RHF)","L(LHF)"]]', -9), ('s2', '7101', '[["1S"]]', 9), ('s3', 'another', '[["2S"]]', -9)) v(id, b, m, d)`)
check((await one(`SELECT public.mkt_product('2990', $1)`, [K.sofa])).options.sets, [['2A(LHF)', 'L(RHF)']], 'the sofas it is sold as, each once')
check((await one(`SELECT public.mkt_product('2990', $1)`, [K.bed])).options.sets ?? null, null, 'a bed frame has none')
await q(`DELETE FROM public.erp_retail_combos WHERE combo_id IN ('s1', 's2', 's3')`)
check((await one(`SELECT public.mkt_product('2990', $1)`, [K.sofa])).options.cloths, [{ name: 'PASAR', colours: 1 }], 'and the fabric series it comes in')
check((await one(`SELECT public.mkt_product('2990', $1)`, [K.bed])).options.cloths, [], 'one without a fabric says none')
const ai0 = await ask()
check(ai0.fabricFeatures, {}, 'the AI is told of none')

// ── Written ──────────────────────────────────────────────────────────────────────────────────
const SAVE = `SELECT public.mkt_product_fabric($1, $2, $3::jsonb)`
const save = async (rev, set, brand = '2990') => { await as(U.mei, STAFF); return one(SAVE, [brand, rev, J(set)]) }
const PASAR = { can: { repel: 'yes', proof: 'no' }, note: 'Wipe dry' }
let w = await save(0, { pasar: PASAR })
check([w.rev, w.of, w.by, !!w.at], [1, { pasar: PASAR }, 'Mei', true], 'who wrote it, and when')
check([(await list()).fabrics, (await list('CAR')).fabrics.of], [w, {}], 'on its list, and not on Carres’s')
const ai1 = await ask()
check([ai1.fabricFeatures, ai1.v === ai0.v, (await ask(B.carres)).fabricFeatures, (await ask(B.mini)).fabricFeatures ?? {}], [{ pasar: PASAR }, false, {}, {}], 'the AI has it at once, of its own brand alone')
check((await save(1, { pasar: PASAR })).rev, 1, 'the same again is no change')
w = await save(1, { pasar: { can: {}, note: '' } })
check([w.rev, w.of], [2, {}], 'taken out, it is not known again; the count goes on')
check((await ask()).fabricFeatures, {}, 'the AI forgets it')

// ── What is not taken ────────────────────────────────────────────────────────────────────────
await as(U.mei, STAFF)
await refuses(SAVE, ['2990', 1, J({ pasar: PASAR })], /Somebody changed the fabrics/, 'on the count they were read at, no other')
for (const [set, pattern] of [[{}, /Nothing to save/], [[], /Nothing to save/], [{ pasar: { can: { proof: 'maybe' } } }, /can do it, or it cannot/], [{ pasar: { can: { fire: 'yes' } } }, /can do it, or it cannot/], [{ pasar: { can: {}, note: 'x'.repeat(301) } }, /300 characters/], [{ pasar: 'yes' }, /300 characters/]])
  await refuses(SAVE, ['2990', 2, J(set)], pattern, `${J(set).slice(0, 40)} is refused`)
await as(U.siti, VIEW)
await refuses(SAVE, ['2990', 2, J({ pasar: PASAR })], /not open to your account/, 'View writes nothing')
await refuses(`SELECT * FROM public.mkt_product_fabrics`, [], /permission denied/, 'the table is the functions’ alone')
await refuses(`SELECT public.mkt_product_fabric_book('${id(1)}')`, [], /permission denied/, 'and so is its reader')

m.done('marketing-fabric-features')
await db.close()
