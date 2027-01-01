// Local PostgreSQL check of 20270101193000 (2027-01-01 — what 2990's Home charges at every price level, for Lead View's AI
// Agent; contract §15). The migration that made the price tables and this one run VERBATIM, this one twice. Under test: a
// list without the new parts leaves everything as it was, to the letter of what 2990 Sales reads; with them each part is
// kept in RM and counted; no cost is kept, wherever it hides; a level nobody wrote down is left out and the count says so;
// what a later list leaves out is emptied while the old prices stay; the migration stops on a function it does not know.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const one = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refused = async (p, re) => { await assert.rejects(p, re); checks++ }
const migration = async name => (await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')

try {
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE TABLE erp_product_models(erp_id uuid PRIMARY KEY, name text);
    CREATE TABLE erp_products(erp_id text PRIMARY KEY, erp_company_id bigint, item_code text, category text, base_model text, module_code text,
      size_label text, size_display text, model_erp_id uuid, synced_at timestamptz DEFAULT now(), removed_at timestamptz);
    CREATE TABLE report_branches(id text PRIMARY KEY, name text, type text);
    CREATE FUNCTION report_scope() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{"all": true}'::jsonb $$;
    CREATE FUNCTION audit_register(text, text, text, text[], text DEFAULT 'people', p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ SELECT $$;
  `)
  const tables = await migration('20261224120000_retail_2990_and_stories'), levels = await migration('20270101193000_retail_every_price_level')
  await db.exec(tables)

  // The list as the ERP has sent it since December, and the parts it adds. 777 is a cost, put wherever one could hide.
  const old = at => ({
    companyId: 2, snapshotAt: at,
    products: [
      { id: 'a', code: '2392-1A(LHF)', name: 'SOFA SELLAT 1A', category: 'SOFA', baseModel: '2392', modelId: 'm-sellat', onSale: true,
        seatPrices: [{ height: '24', tier: 'PRICE_2', priceSen: 129000 }, { height: '24', tier: 'PRICE_3', priceSen: 139000 }] },
      { id: 'b', code: 'CODY-(K)', name: 'CODY', category: 'BEDFRAME', baseModel: 'CODY', size: '6FT', onSale: true, priceSen: 139000 },
      { id: 'c', code: 'DEWCOOL-(Q)', name: 'DEWCOOL', category: 'MATTRESS', size: 'QUEEN', onSale: true, priceSen: 299000 },
      { id: 'd', code: 'MAKOTO-1S', name: 'SOFA MAKOTO', category: 'SOFA', baseModel: 'MAKOTO', onSale: false },
    ],
    combos: [{ id: 'k1', baseModel: '2392', label: '1A + 2A', modules: [['1A(LHF)'], ['2A(RHF)']], tier: 'PRICE_2', effectiveFrom: '2026-12-01', pricesSen: { 24: 328000, 30: 368000 } },
      { id: 'k2', baseModel: '2392', label: '1A + 2A with pillows', modules: [['1A(LHF)'], ['2A(RHF)']], tier: 'PRICE_2', effectiveFrom: '2026-12-01', pricesSen: { 24: 338000 } }],
    fabric: [{ on: 'sofa', tier: 'PRICE_2', priceSen: 19000 }, { on: 'sofa with', ref: 'CNR', tier: 'PRICE_2', priceSen: 25000 }],
    extras: [{ group: 'special', label: 'Latex Seat', priceSen: 49000 }],
  })
  const full = at => {
    const b = old(at)
    b.products[0].levelPrices = [{ height: '24', level: 'PRICE_2', priceSen: 129000, costSen: 777 }, { height: '24', level: 'PRICE_3', priceSen: 139000 }, { height: '36_32', level: 'PRICE_FTL', priceSen: 239000 },
      { height: '30', level: 'PRICE_4', priceSen: 0 }, { height: '30', level: 'PRICE_9', priceSen: 777 }, 777]
    b.products[1].levelPrices = [{ level: 'PRICE_2', priceSen: 139000, pwpPriceSen: 99000 }, { level: 'PRICE_3', priceSen: 169000, pwpPriceSen: 0 }]
    b.products[2].levelPrices = [{ priceSen: 299000 }]
    Object.assign(b.combos[0], { pickOrder: 2, levelPricesSen: { PRICE_2: { 24: 328000, 30: 368000 }, PRICE_3: { 24: 358000, 30: 0 }, cost: { 24: 777 } }, levelPwpPricesSen: { PRICE_2: { 24: 298000 } } })
    Object.assign(b.combos[1], { pickOrder: 1, levelPricesSen: { PRICE_2: { 24: 338000 } }, includes: [{ modelId: 'm-pillow', model: 'SQUARE PILLOW', qty: 2, costSen: 777 }, { modelId: 'm-odd', qty: 'two' }] })
    b.fabrics = [
      { series: 'SERIES A', code: 'SA-01', name: 'Sand', active: true, sofaLevel: 'PRICE_2', bedframeLevel: 'PRICE_2', sofaAddOn: 'A', bedframeAddOn: 'none', priceSen: 777, supplier: 'Mill 777' },
      { series: 'MONZA LEATHER', code: 'ML-09', name: 'Tan', active: false, sofaLevel: 'PRICE_HTL', bedframeLevel: 'PRICE_X', sofaAddOn: 'C', bedframeAddOn: 'none' },
      { series: 'NO CODE' },
    ]
    b.promotions = [
      { id: 'p1', name: 'PWP 1', type: 'pwp', active: true, qty: 1, marginSen: 777, buy: [{ category: 'MATTRESS', modelId: 'm-dew', model: 'DEWCOOL', sizes: ['Q', 777], costSen: 777 }, { category: 'SOFA', comboId: 'k1', baseModel: '2392', modules: [['1A(LHF)'], ['2A(RHF)']] }], get: [{ category: 'BEDFRAME', model: 'CODY' }] },
      { id: 'p2', name: 'Gift', type: 'free_gift', active: true, qty: 2, buy: [{ model: 'AKKA-SOFT', sizes: ['QUEEN'] }], get: [{ code: 'PILLOW', name: 'Memory pillow', costSen: 777 }] },
      { id: 'p3', name: 'Unknown', type: 'clearance', active: true },
    ]
    b.delivery = { baseSen: 25000, crossCategorySen: 12500, costSen: 777, rules: [{ on: [{ modelId: 'm-ketta', model: 'KETTA-SOFT' }], feeSen: 50000, crossCategorySen: 25000, costSen: 777 }, { on: [{ model: 'FREE' }], feeSen: 0 },
      { id: 'r3', label: 'With a corner', on: [{ category: 'SOFA', compartments: ['CNR'] }], crossCategorySen: 50000 }, { on: [], feeSen: 1 }, { on: [{ model: 'SAYS NOTHING' }] }] }
    b.orderAddOns = [{ id: 'dispose', name: 'Old mattress taken away', about: 'One for one', priceSen: 10000, per: 'piece', costSen: 777 }, { id: 'stairs', name: 'Stair carry', priceSen: 3000, per: 'floor_item', freeFloors: 2 }, { id: 'x', name: 'No price' }, { id: 'y', name: 'Odd', priceSen: 100, per: 'week' }]
    return b
  }
  const ingest = b => one('SELECT ingest_erp_retail_prices($1)', [JSON.stringify(b)])
  const sales = async () => { const r = await one('SELECT report_products_read()'); delete r.pricesAt; return r }
  const row = async (t, where) => (await db.query(`SELECT * FROM ${t} WHERE ${where}`)).rows[0]

  check(await ingest(old('2027-01-01T01:00:00Z')), { outcome: 'applied', products: 4, priced: 3, combos: 2, retired: 0 }, 'before the migration')
  const before = await sales()

  // It is written from one body alone: a function somebody changed since is not written over.
  const body = await one(`SELECT prosrc FROM pg_proc WHERE proname = 'ingest_erp_retail_prices'`)
  await db.exec(`CREATE OR REPLACE FUNCTION ingest_erp_retail_prices(p_batch jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $x$${body.replace('BEGIN', '-- a fix made on production\nBEGIN')}$x$`)
  await refused(db.exec(levels), /changed since this migration was written/)
  await db.exec('ROLLBACK')
  check(await one(`SELECT count(*)::int FROM information_schema.columns WHERE column_name = 'level_prices'`), 0, 'and nothing of it stays')
  await db.exec(tables)
  await db.exec(levels)
  await db.exec(levels)
  check(await sales(), before, 'the migration alone changes nothing 2990 Sales reads')

  // A list without the new parts, as the ERP sends today.
  const NONE = { levelPrices: 0, comboLevelPrices: 0, fabrics: 0, promotions: 0, deliveryRules: 0, orderAddOns: 0 }
  check(await ingest(old('2027-01-01T02:00:00Z')), { outcome: 'applied', products: 4, priced: 3, combos: 2, retired: 0, ...NONE }, 'every count is there, 0 where nothing was sent')
  check(await sales(), before, 'the old list reads as it read')

  // With them.
  check(await ingest(full('2027-01-01T03:00:00Z')), { outcome: 'applied', products: 4, priced: 3, combos: 2, retired: 0, levelPrices: 6, comboLevelPrices: 4, fabrics: 2, promotions: 2, deliveryRules: 3, orderAddOns: 3 }, 'counted')
  check(await sales(), before, '2990 Sales reads the same, whatever else came')
  check((await row('erp_retail_prices', `item_code = '2392-1A(LHF)'`)).level_prices,
    [{ h: '24', t: 'PRICE_2', p: 1290 }, { h: '24', t: 'PRICE_3', p: 1390 }, { h: '36_32', t: 'PRICE_FTL', p: 2390 }], 'RM; a zero is not for sale, a level nobody wrote down is left out')
  check((await row('erp_retail_prices', `item_code = 'CODY-(K)'`)).level_prices, [{ t: 'PRICE_2', p: 1390, w: 990 }, { t: 'PRICE_3', p: 1690 }], 'a bed frame by level, a PWP price only where there is one')
  check((await row('erp_retail_prices', `item_code = 'DEWCOOL-(Q)'`)).level_prices, [{ p: 2990 }], 'a mattress has no level')
  const set = await row('erp_retail_combos', `combo_id = 'k1'`), pillows = await row('erp_retail_combos', `combo_id = 'k2'`)
  check([set.level_prices, set.level_pwp, set.pick_order, set.includes], [{ PRICE_2: { 24: 3280, 30: 3680 }, PRICE_3: { 24: 3580 } }, { PRICE_2: { 24: 2980 } }, 2, []], 'a set at each level')
  check([pillows.pick_order, pillows.includes], [1, [{ modelId: 'm-pillow', model: 'SQUARE PILLOW', qty: 2 }, { modelId: 'm-odd' }]], 'what it needs, also where the quantity cannot be read')
  const held = await row('erp_retail_deliveries', 'company_id = 2')
  check(held.fabrics, [{ series: 'SERIES A', code: 'SA-01', name: 'Sand', active: true, sofaLevel: 'PRICE_2', bedframeLevel: 'PRICE_2', sofaAddOn: 'A', bedframeAddOn: 'none' },
    { series: 'MONZA LEATHER', code: 'ML-09', name: 'Tan', active: false, sofaLevel: 'PRICE_HTL', bedframeAddOn: 'none' }], 'fabrics: what is not one of ours is not said')
  check(held.promotions, [
    { id: 'p1', name: 'PWP 1', type: 'pwp', active: true, qty: 1, buy: [{ category: 'MATTRESS', modelId: 'm-dew', model: 'DEWCOOL', sizes: ['Q'] }, { category: 'SOFA', comboId: 'k1', baseModel: '2392', modules: [['1A(LHF)'], ['2A(RHF)']] }], get: [{ category: 'BEDFRAME', model: 'CODY' }] },
    { id: 'p2', name: 'Gift', type: 'free_gift', active: true, qty: 2, buy: [{ model: 'AKKA-SOFT', sizes: ['QUEEN'] }], get: [{ code: 'PILLOW', name: 'Memory pillow' }] }], 'promotions')
  check(held.delivery, { base: 250, cross: 125, rules: [{ on: [{ modelId: 'm-ketta', model: 'KETTA-SOFT' }], fee: 500, cross: 250 }, { on: [{ model: 'FREE' }], fee: 0 }, { label: 'With a corner', on: [{ category: 'SOFA', compartments: ['CNR'] }], cross: 500 }] }, 'the fee; nothing to pay is an answer, and a rule may change one of the two alone')
  check(held.order_add_ons, [{ id: 'dispose', name: 'Old mattress taken away', about: 'One for one', price: 100, per: 'piece' }, { id: 'stairs', name: 'Stair carry', price: 30, per: 'floor_item', freeFloors: 2 }, { id: 'y', name: 'Odd', price: 1 }], 'what an order may add')
  for (const t of ['erp_retail_prices', 'erp_retail_combos', 'erp_retail_deliveries']) check(/777|cost|supplier|margin/i.test(JSON.stringify((await db.query(`SELECT * FROM ${t}`)).rows)), false, `no cost in ${t}`)

  // The ERP takes a part back by not sending it; an older list changes nothing.
  check((await ingest(full('2026-12-31T00:00:00Z'))).outcome, 'stale', 'an older list')
  const back = old('2027-01-01T04:00:00Z')
  back.fabrics = { not: 'a list' }; back.delivery = { rules: [{ on: [{ model: 'X' }], feeSen: 100 }] }; back.combos[0].levelPricesSen = 'odd'
  check(await ingest(back), { outcome: 'applied', products: 4, priced: 3, combos: 2, retired: 0, ...NONE }, 'taken back, and what cannot be read is none')
  check(await sales(), before, 'the old prices stay')
  check([await one(`SELECT count(*)::int FROM erp_retail_prices WHERE level_prices <> '[]'`), await one(`SELECT count(*)::int FROM erp_retail_combos WHERE level_prices <> '{}' OR level_pwp <> '{}' OR includes <> '[]' OR pick_order IS NOT NULL`)], [0, 0], 'no level of the list before is left')
  const empty = await row('erp_retail_deliveries', 'company_id = 2')
  check([empty.fabrics, empty.promotions, empty.delivery, empty.order_add_ons], [[], [], null, []], 'nor a fabric, a promotion, a fee, an add-on')

  // As large as the real one: 720 SKUs, 30 prices each.
  const big = old('2027-01-01T05:00:00Z'), LEVELS = ['PRICE_1', 'PRICE_2', 'PRICE_3', 'PRICE_HTL', 'PRICE_4', 'PRICE_FTL']
  big.products = Array.from({ length: 720 }, (_, i) => ({ id: `x${i}`, code: `SKU-${i}`, name: `SKU ${i}`, category: 'SOFA', baseModel: `M${i % 36}`, onSale: true,
    levelPrices: ['24', '26', '28', '30', '32'].flatMap(height => LEVELS.map(level => ({ height, level, priceSen: 100000 + i }))) }))
  const at = Date.now()
  check((await ingest(big)).levelPrices, 720 * 30, 'a list of 21,600 prices')
  check(Date.now() - at < 15_000, true, `in ${Date.now() - at} ms`)

  for (const t of ['erp_retail_prices', 'erp_retail_combos', 'erp_retail_deliveries']) check(await one(`SELECT has_table_privilege('authenticated', '${t}', 'SELECT') OR has_table_privilege('anon', '${t}', 'SELECT')`), false, `${t} is nobody's to read`)
  for (const f of ['ingest_erp_retail_prices(jsonb)', 'retail_fee(jsonb)', 'retail_levels_rm(jsonb, text[])', 'retail_items(jsonb)']) check(await one(`SELECT has_function_privilege('authenticated', '${f}', 'EXECUTE') OR has_function_privilege('anon', '${f}', 'EXECUTE')`), false, `${f} is nobody's to call`)
  check(await one(`SELECT prosecdef AND proconfig::text LIKE '%search_path%' FROM pg_proc WHERE proname = 'ingest_erp_retail_prices'`), true, 'it runs as it ran')
  console.log(`retail-levels: ${checks} checks passed`)
} finally {
  await db.close()
}
