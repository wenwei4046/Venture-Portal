// Local PostgreSQL check of 20261224110000 (2026-12-24 — 2990's Home's retail prices and product stories). The tables and
// functions it calls stand in; the migration runs VERBATIM, twice. Under test: sen become RM and a zero is no price; no
// cost is kept; another company's list and an empty one are refused; an older one changes nothing and a missing SKU goes;
// the stories the same; and the reader answers All, Marketing and a showroom's manager alone. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const one = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const refused = async (p, re) => { await assert.rejects(p, re); checks++ }

try {
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE TABLE erp_product_models(erp_id uuid PRIMARY KEY, name text);
    CREATE TABLE erp_products(erp_id text PRIMARY KEY, erp_company_id bigint, item_code text, category text, base_model text, module_code text,
      size_label text, size_display text, model_erp_id uuid, synced_at timestamptz DEFAULT now(), removed_at timestamptz);
    CREATE TABLE report_branches(id text PRIMARY KEY, name text, type text);
    INSERT INTO report_branches VALUES ('PJ', '2990s PJ', 'Showroom'), ('IR', 'Revenue Team (IR)', 'Revenue Team');
    CREATE FUNCTION report_scope() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('test.scope')::jsonb $$;
    CREATE FUNCTION audit_register(text, text, text, text[], text DEFAULT 'people', p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ SELECT $$;
    INSERT INTO erp_product_models VALUES ('00000000-0000-4000-8000-000000000001', 'Boaat');
    INSERT INTO erp_products VALUES ('a', 1, 'BOAAT-2A', 'SOFA', 'WRONG', 'X', null, null, null), ('b', 2, 'BOAAT-2A', 'SOFA', 'BOAAT', '2A(LHF)', null, null, '00000000-0000-4000-8000-000000000001');
  `)
  const sql = (await readFile(new URL('../../supabase/migrations/20261224110000_retail_2990_and_stories.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(sql)
  await db.exec(sql)

  const list = (over = {}) => ({
    companyId: 2, snapshotAt: '2026-12-24T01:00:00Z',
    products: [
      { id: 'b', code: 'BOAAT-2A', name: 'SOFA BOAAT 2A', category: 'SOFA', baseModel: 'BOAAT', modelId: '00000000-0000-4000-8000-000000000001', onSale: true, priceSen: 0, costSen: 777,
        seatPrices: [{ height: '24', tier: 'PRICE_1', priceSen: 199000, costSen: 777 }, { height: '28', tier: 'PRICE_1', priceSen: 0 }] },
      { code: 'AKKA (K)', name: 'AKKA', category: 'mattress', size: 'KING', onSale: false, priceSen: 299050 },
    ],
    combos: [{ id: 'c1', baseModel: 'BOAAT', label: '2A + L', modules: [['2A(LHF)'], ['L(RHF)']], tier: 'PRICE_1', effectiveFrom: '2026-10-01', pricesSen: { 24: 299000, 28: null } }],
    fabric: [{ on: 'sofa', tier: 'PRICE_2', priceSen: 19000, costSen: 777 }],
    extras: [{ group: 'special', label: 'Latex Seat', priceSen: 49000 }, { group: 'special', label: 'Free', priceSen: 0 }], ...over,
  })
  const ingest = b => one('SELECT ingest_erp_retail_prices($1)', [JSON.stringify(b)])
  check(await ingest(list()), { outcome: 'applied', products: 2, priced: 2, combos: 1, retired: 0 }, 'taken in')
  check((await ingest(list({ snapshotAt: '2026-12-23T01:00:00Z', products: [{ code: 'X' }] }))).outcome, 'stale', 'an older list')
  await refused(ingest(list({ companyId: 1 })), /company 2/)
  await refused(ingest(list({ products: [] })), /price list/)
  await refused(ingest(list({ products: [{ name: 'no code' }] })), /could be read/)
  check(await one('SELECT count(*)::int FROM erp_retail_prices'), 2, 'a refused list takes nothing away')

  await db.exec(`INSERT INTO pos_feed_state(feed, key_sha256) VALUES ('product-stories', repeat('a', 64))`)
  const stories = (at, ...s) => one('SELECT ingest_pos_product_stories($1)', [JSON.stringify({ snapshotAt: at, mediaBase: 'https://m.example', stories: s })])
  const story = { id: 's1', modelId: '00000000-0000-4000-8000-000000000001', modelName: 'Boaat', category: 'Sofa', series: 2, price: 3990, updatedAt: '2026-12-22T03:18:49Z', content: { items: [] } }
  check(await stories('2026-12-24T01:00:00Z', story, { ...story, id: 's2' }), { outcome: 'applied', stories: 2, retired: 0 }, 'stories')
  check(await stories('2026-12-24T02:00:00Z', story), { outcome: 'applied', stories: 1, retired: 1 }, 'one taken down')
  check((await stories('2026-12-24T01:00:00Z')).outcome, 'stale', 'older stories')
  check(await one(`SELECT pos_feed_key_hash('product-stories')`), 'a'.repeat(64), 'the hash')
  check(await one(`SELECT pos_feed_key_hash('other')`), null, 'no key')

  const read = async scope => { await db.query(`SELECT set_config('test.scope', $1, false)`, [JSON.stringify(scope)]); return one('SELECT report_products_read()') }
  const all = await read({ all: true })
  check(all.skus, [
    { c: 'AKKA (K)', n: 'AKKA', k: 'MATTRESS', sz: 'KING', on: false, p: 2990.5 },
    { c: 'BOAAT-2A', n: 'SOFA BOAAT 2A', k: 'SOFA', m: 'Boaat', bm: 'BOAAT', id: '00000000-0000-4000-8000-000000000001', mod: '2A(LHF)', on: true, s: [{ h: '24', p: 1990, t: 'PRICE_1' }] },
  ], 'RM, its own company’s model, a zero is no price')
  check(all.combos, [{ bm: 'BOAAT', l: '2A + L', mods: [['2A(LHF)'], ['L(RHF)']], p: { 24: 2990 } }], 'sets')
  check([all.addons.fabric.length, all.addons.fabric[0].price, all.addons.extras.map(x => x.label), all.stories.length], [1, 190, ['Latex Seat'], 1], 'add-ons and stories')
  check(/777|cost/i.test(JSON.stringify([all, (await db.query('SELECT * FROM erp_retail_prices')).rows, (await db.query('SELECT * FROM erp_retail_deliveries')).rows])), false, 'no cost')
  check((await read({ marketing: true })).skus.length, 2, 'Marketing')
  check((await read({ branches: ['PJ'] })).skus.length, 2, 'a showroom’s manager')
  await refused(read({ branches: ['IR'] }), /Not allowed/)
  await refused(read({}), /Not allowed/)

  check(await ingest(list({ snapshotAt: '2026-12-25T01:00:00Z', products: list().products.slice(0, 1), combos: [] })), { outcome: 'applied', products: 1, priced: 1, combos: 0, retired: 2 }, 'gone from the list')
  for (const t of ['erp_retail_prices', 'erp_retail_combos', 'erp_retail_deliveries', 'pos_product_stories', 'pos_feed_state']) check(await one(`SELECT has_table_privilege('authenticated', '${t}', 'SELECT') OR has_table_privilege('anon', '${t}', 'SELECT')`), false, t)
  for (const f of ['ingest_erp_retail_prices(jsonb)', 'ingest_pos_product_stories(jsonb)', 'pos_feed_key_hash(text)']) check(await one(`SELECT has_function_privilege('authenticated', '${f}', 'EXECUTE') OR has_function_privilege('anon', '${f}', 'EXECUTE')`), false, f)
  check(await one(`SELECT has_function_privilege('anon', 'report_products_read()', 'EXECUTE')`), false, 'the reader is not anon’s')
  console.log(`retail-2990: ${checks} checks passed`)
} finally {
  await db.close()
}
