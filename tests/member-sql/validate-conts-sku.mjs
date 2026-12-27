// Local PostgreSQL regression for 20261223110500 (IR's SKU Master from The Conts ERP). The migration runs VERBATIM, twice.
// Under test: the ERP's price is followed until IR types its own, which no later sync touches and a reset gives back; every
// SKU starts off; category, model and SKU switches; what a quote may pick; a short sync empties nothing; who may do what.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const reject = async (sql, params, pattern, what) => { await assert.rejects(() => q(sql, params), pattern, what); checks++ }
const EDITOR = '00000000-0000-4000-8000-000000000001', SALES = '00000000-0000-4000-8000-000000000002', NOBODY = '00000000-0000-4000-8000-000000000003'
const as = async user => { await db.exec('RESET ROLE'); await q(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [user]); await db.exec('SET ROLE authenticated') }

await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE ROLE service_role;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  CREATE FUNCTION public.has_any_action(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT CASE auth.uid() WHEN '${EDITOR}' THEN 'product_list.edit' = ANY(p) OR 'product_list.view' = ANY(p) WHEN '${SALES}' THEN 'revenue_app.create:own' = ANY(p) ELSE false END $$;
  CREATE FUNCTION public.audit_register(text, text, text, text[], text, p_reason text DEFAULT null) RETURNS void LANGUAGE sql AS $$ SELECT $$;`)
const sql = await readFile(new URL('../../supabase/migrations/20261223110500_ir_conts_sku.sql', import.meta.url), 'utf8')
const where = await readFile(new URL('../../supabase/migrations/20261224010000_ir_conts_sku_where.sql', import.meta.url), 'utf8')
const supplier = await readFile(new URL('../../supabase/migrations/20261224130000_ir_conts_sku_supplier.sql', import.meta.url), 'utf8')
const ownItems = await readFile(new URL('../../supabase/migrations/20261224140000_ir_conts_own_items.sql', import.meta.url), 'utf8')
const byHand = await readFile(new URL('../../supabase/migrations/20261224173000_ir_conts_own_items_by_hand.sql', import.meta.url), 'utf8')
const photos = await readFile(new URL('../../supabase/migrations/20261224150000_ir_conts_sku_photos.sql', import.meta.url), 'utf8')
const modular = await readFile(new URL('../../supabase/migrations/20261226233000_ir_conts_modular.sql', import.meta.url), 'utf8')
const itemSku = await readFile(new URL('../../supabase/migrations/20261227200000_ir_conts_item_sku.sql', import.meta.url), 'utf8')
const ownWords = await readFile(new URL('../../supabase/migrations/20261228001500_ir_conts_sku_words.sql', import.meta.url), 'utf8')
const itemCategory = await readFile(new URL('../../supabase/migrations/20261228010000_ir_conts_item_category.sql', import.meta.url), 'utf8')
const itemPhoto = await readFile(new URL('../../supabase/migrations/20261227233000_ir_conts_item_photo.sql', import.meta.url), 'utf8')
for (const m of [sql, where, sql, where, supplier, supplier, ownItems, ownItems, photos, photos, byHand, byHand, modular, modular, itemSku, itemSku, itemPhoto, itemPhoto, ownWords, ownWords, itemCategory, itemCategory]) await db.exec(m)
// The live database refuses an API call's UPDATE without a WHERE (safeupdate); PGlite does not, so the functions' text is read.
const bodies = (await db.query("select proname, prosrc from pg_proc where proname like 'conts\\_%'")).rows
check(bodies.flatMap(b => b.prosrc.split(';').filter(t => /^\s*(?:--.*\s+)*(update|delete)\s/i.test(t) && !/\swhere\s/i.test(t)).map(() => b.proname)), [], 'every update names its rows')

const sku = (code, price, over = {}) => ({ code, name: `Name ${code}`, group: 'FURNITURE', subCategory: 'Sofa', groupSort: 30, subSort: 10, model: 'M1', modelName: 'Milan', uom: 'UNIT', active: true, price, photo: null, ...over })
const sync = async rows => { const run = await one('select conts_sku_sync_start()'); await q('select conts_sku_ingest($1, $2)', [run, JSON.stringify(rows)]); return one('select conts_sku_sync_finish($1)', [run]) }
const set = (codes, patch, filter = null) => one('select conts_sku_set($1, $2, $3)', [codes, filter && JSON.stringify(filter), JSON.stringify(patch)])
const row = async code => (await one('select conts_sku_page($1)', [JSON.stringify({ q: code })])).rows[0]
const total = async p => (await one('select conts_sku_page($1)', [JSON.stringify(p)])).total
const quote = async () => (await one('select conts_sku_for_quote()')).map(x => `${x.code}:${x.price}`)

await as(EDITOR)
const LIST = [sku('A1', 100), sku('A2', 200), sku('B1', 0, { subCategory: '', group: 'LIGHTING', groupSort: 20, model: '' }), sku('B2', 50, { subCategory: 'Lamp', model: 'M2', active: false })]
check(await sync(LIST), { total: 4, gone: 0 }, 'the first sync')
check(await quote(), [], 'every SKU starts off')
await sync([{ ...LIST[0], mainSupplier: ' HIN LIM ' }, ...LIST.slice(1)])
check([(await row('A1')).main_supplier, (await row('A2')).main_supplier], ['HIN LIM', ''], 'the main supplier, for the Product List')
check(await total({ q: 'hin lim' }), 1, 'found by supplier')
await set(['A1'], { on: true })
check(JSON.stringify(await one('select conts_sku_for_quote()')).includes('HIN LIM'), false, 'a quote never carries the supplier')
await set(['A1'], { on: false })
check((await row('B1')).category, 'LIGHTING', 'no sub-category: the group')

check(await set(null, { on: true }, {}), 4, 'everything the filters keep, at once')
check(await quote(), ['A1:100', 'A2:200'], 'no price and inactive are not offered')
check(await total({ state: 'attention' }), 2, 'on but not offered: shown apart')

check(await set(['A1'], { price: 88.5 }), 1, 'a price of its own')
await sync([sku('A1', 120), sku('A2', 250), ...LIST.slice(2)])
check(await quote(), ['A1:88.5', 'A2:250'], 'a sync moves the ERP price, never the typed one, nor the switch')
await set(['A1'], { price: null })
check(await quote(), ['A1:120', 'A2:250'], 'reset: the ERP price again')
await reject('select conts_sku_set($1, null, $2)', [['A1'], '{"price":0}'], /above 0/, 'a price of 0')
await reject('select conts_sku_set(null, $1, $2)', ['{}', '{"price":5}'], /Pick the SKUs/, 'one price over a whole filter')

await set(['A1'], { category: 'Living room' })
check([(await row('A1')).category, (await row('A1')).is_on], ['Living room', true], 're-categorised, still on')
await sync(LIST)
check((await row('A1')).category, 'Living room', 'a sync keeps the category')
await q(`select conts_sku_switch('category', 'Living room', false)`)
check(await quote(), ['A2:200'], 'its category off')
await q(`select conts_sku_switch('category', 'Living room', true)`)
await q(`select conts_sku_switch('model', 'M1', false)`)
check(await quote(), [], 'its model off')
const o = await one('select conts_sku_overview()')
check(o.models.find(m => m.key === 'M1'), { key: 'M1', name: 'Milan', on: false, skus: 2, offered: 0, groups: ['FURNITURE'], categories: ['Living room', 'Sofa'] }, 'the model in the overview')
await q(`select conts_sku_switch('model', 'M1', true)`)
check(await quote(), ['A1:100', 'A2:200'], 'and on again: the SKUs kept their own switches')

check(await total({ q: 'milan a2' }), 1, 'every word typed')
check(await total({ category: 'Sofa' }), 1, 'by category')
check(await total({ group: 'LIGHTING' }), 1, 'by the ERP category')
await q(`select conts_sku_switch('group', 'FURNITURE', false)`)
check([await quote(), (await one('select conts_sku_overview()')).groups.map(g => [g.key, g.on, g.skus])], [[], [['LIGHTING', true, 1], ['FURNITURE', false, 3]]], 'a whole ERP category off, in the ERP’s order')
await q(`select conts_sku_switch('group', 'FURNITURE', true)`)

const run = await one('select conts_sku_sync_start()')
await q('select conts_sku_ingest($1, $2)', [run, JSON.stringify([sku('A1', 100)])])
await reject('select conts_sku_sync_finish($1)', [run], /only 1 of 4/, 'a short answer empties nothing')
check(await total({}), 4, 'all four still there')
check(await sync(LIST.slice(0, 3)), { total: 3, gone: 1 }, 'one gone from the ERP')
check([await total({ state: 'gone' }), await total({})], [1, 3], 'kept apart')
check(await sync(LIST), { total: 4, gone: 0 }, 'and back')
check((await row('B2')).is_on, true, 'with its switch')
await reject('select conts_sku_ingest($1, $2)', [run, '[]'], /Another update/, 'an older sync is refused')

// The hourly cron: no user, the service role.
const cron = async on => { await db.exec('RESET ROLE'); await q(`SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', $1, false)`, [on ? 'service_role' : 'authenticated']); await db.exec(`SET ROLE ${on ? 'service_role' : 'authenticated'}`) }
await set(['A1'], { price: 77 })
await cron(true)
check(await sync([sku('A1', 130), sku('A2', 210), ...LIST.slice(2)]), { total: 4, gone: 0 }, 'the cron syncs by itself')
await reject('select conts_sku_set($1, null, $2)', [['A1'], '{"on":false}'], /permission denied/, 'and changes no choice')
await cron(false); await as(EDITOR)
check(await quote(), ['A1:77', 'A2:210'], 'the ERP price followed, the typed one kept')
check((await one('select conts_sku_overview()')).sync.late, false, 'a fresh sync is not late')
await one('select conts_sku_sync_start()')
await cron(true)
check(await one('select conts_sku_sync_start()'), null, "somebody's running sync is left alone")
await db.exec('RESET ROLE'); await q(`update conts_sku_sync set started_at = now() - interval '4 hours', finished_at = now() - interval '5 hours'`)
await cron(false); await as(EDITOR)
check((await one('select conts_sku_overview()')).sync.late, true, 'three hours without a sync is said')
await cron(true)
check(typeof await one('select conts_sku_sync_start()'), 'string', 'an abandoned one is not waited for')
await cron(false); await as(EDITOR)
await set(['A1'], { price: null }); await sync(LIST)

// The ERP tells of a change by itself: no session, its key.
const KEY = 'the key both sides hold, long enough'
const erp = async (key, codes, rows) => { await db.exec('RESET ROLE'); await q(`SELECT set_config('request.jwt.claim.sub', '', false)`); await db.exec('SET ROLE anon'); try { return await one('select conts_sku_push($1, $2, $3)', [key, codes, JSON.stringify(rows)]) } finally { await as(EDITOR) } }
await assert.rejects(() => erp(KEY, ['A1'], []), /Not allowed/); checks++
await cron(true); await q(`select conts_sku_key(encode(sha256(convert_to($1, 'UTF8')), 'hex'))`, [KEY]); await cron(false); await as(EDITOR)
await reject('select conts_sku_key($1)', ['x'], /permission denied/, 'nobody signed in sets the key')
await assert.rejects(() => erp('another key', ['A1'], []), /Not allowed/); checks++
const before = await one('select conts_sku_version()')
check(await erp(KEY, ['A1'], [sku('A1', 155)]), 1, 'one price pushed')
check(await quote(), ['A1:155', 'A2:200'], 'the quote has it at once')
check(await one('select conts_sku_version()') > before, true, 'and an open screen is told')
await q('select conts_sku_prices($1)', [JSON.stringify([{ code: 'A1', price: 99 }, { code: 'A2', price: 88 }])])
await erp(KEY, ['A1'], [sku('A1', 170)])
check(await quote(), ['A1:99', 'A2:88'], 'prices confirmed together; a push leaves them')
await reject('select conts_sku_prices($1)', [JSON.stringify([{ code: 'A1', price: 5 }, { code: 'NONE', price: 5 }])], /Nothing was saved/, 'all or none')
check(await quote(), ['A1:99', 'A2:88'], 'none')
await q('select conts_sku_prices($1)', [JSON.stringify([{ code: 'A1', price: null }, { code: 'A2', price: null }])])
check(await quote(), ['A1:170', 'A2:200'], 'both the ERP price again')
const slow = await one('select conts_sku_sync_start()')
await erp(KEY, ['A1'], [sku('A1', 180)])
await q('select conts_sku_ingest($1, $2)', [slow, JSON.stringify(LIST)])
check(await one('select conts_sku_sync_finish($1)', [slow]), { total: 4, gone: 0 }, 'a push during a full read')
check(await quote(), ['A1:180', 'A2:200'], 'is not undone by the older page')
check(await erp(KEY, ['A2'], []), 1, 'a SKU the ERP no longer has')
check(await quote(), ['A1:180'], 'leaves the quote')
await sync(LIST)
check(await quote(), ['A1:100', 'A2:200'], 'the next full read is the truth again')

await as(SALES)
await reject('select conts_sku_prices($1)', ['[{"code":"A1","price":1}]'], /Only somebody who may edit/, 'sales change no price')
await reject('select conts_sku_push($1, $2, $3)', [KEY, ['A1'], '[]'], /permission denied/, 'a push is not for the signed in')
check(await quote(), ['A1:100', 'A2:200'], 'sales read what is offered')
await reject('select conts_sku_page($1)', ['{}'], /not open/, 'sales read no list')
await reject('select conts_sku_set($1, null, $2)', [['A1'], '{"on":false}'], /Only somebody who may edit/, 'sales change nothing')
await reject('select conts_sku_sync_start()', [], /Only somebody who may edit/, 'sales sync nothing')
await reject('select * from conts_skus', [], /permission denied/, 'no table read')
await reject('select * from conts_sku_list_v', [], /permission denied/, 'no view read')
await reject('select conts_sku_matching($1)', ['{}'], /permission denied/, 'no inner function')
await as(NOBODY)
check(await quote(), [], 'nobody else reads any')

// ── IR's own items: on the price list, no SKU in the ERP yet ──
await as(EDITOR)
const erpOnes = await quote(), live = (await one('select conts_sku_overview()')).total
await db.exec("reset role")
await db.exec("insert into conts_skus (code, name, erp_group, sub_category, uom, run_id, own) values ('OWN-1', 'WAINSCOTING A', 'Price list', 'Walls', 'A', gen_random_uuid(), true), ('OWN-2', 'PARTITION DOOR', 'Price list', 'Walls', 'UNIT', gen_random_uuid(), true)")
await as(EDITOR)
check((await one('select conts_sku_overview()')).total, live + 2, 'listed with the others')
await set(['OWN-1'], { on: true, price: 328.9 }); await set(['OWN-2'], { on: true })
const sold = await one('select conts_sku_for_quote()')
check(sold.filter(x => x.own).map(x => [x.name, x.price]), [['PARTITION DOOR', null], ['WAINSCOTING A', 328.9]], 'on the quote, the one with no price as having none')
check(sold.filter(x => !x.own).map(x => `${x.code}:${x.price}`), erpOnes, 'the ERP SKUs as before')
check((await one('select conts_sku_overview()')).unpriced, ['PARTITION DOOR'], 'named until it is priced')
check([(await row('OWN-1')).own, (await row('OWN-2')).offered], [true, false], 'marked, and no price is not offered')
const still = (await one('select conts_sku_page($1, 0, 200)', ['{}'])).rows.filter(r => !r.own).map(r => sku(r.code, r.erp_price ?? 0))
check((await sync(still)).gone, 0, 'a sync leaves them alone')
check([(await row('OWN-1')).gone, (await row('OWN-1')).price], [false, 328.9], 'and their price')
await sync([...still, sku('OWN-1', 0, { name: 'Works - Wainscoting A' })])
check([(await row('OWN-1')).own, (await row('OWN-1')).name, (await row('OWN-1')).price, (await row('OWN-1')).is_on], [false, 'Works - Wainscoting A', 328.9, true], 'the ERP opened the SKU: it takes the row over, IR\'s price and switch stay')
await set(['OWN-2'], { price: 780 })
check((await one('select conts_sku_overview()')).unpriced, [], 'priced: no longer named')
// ── IR's own photo ──
const PIC = '/files/ir-quote/config/11111111-1111-4111-8111-111111111111/a1.jpg'
await set(['A1'], { photo: PIC, on: true })
check([(await row('A1')).photo_url, (await row('A1')).own_photo], [PIC, PIC], 'on the list')
check((await one('select conts_sku_for_quote()')).find(x => x.code === 'A1').photo, PIC, 'and on the quote')
await set(['A1'], { on: true })
await sync((await one('select conts_sku_page($1, 0, 200)', ['{}'])).rows.filter(r => !r.own).map(r => sku(r.code, r.erp_price ?? 0, { photo: 'https://erp.example/p.webp' })))
check((await row('A1')).photo_url, PIC, 'kept by a switch and by a sync')
await reject('select conts_sku_set($1, null, $2)', [['A1'], JSON.stringify({ photo: 'https://elsewhere.example/x.jpg' })], /could not be used/, 'only a picture uploaded here')
await reject('select conts_sku_set(null, $1, $2)', ['{}', JSON.stringify({ photo: PIC })], /Pick the SKUs first/, 'never on every SKU at once')
await set(['A1'], { photo: null })
check((await row('A1')).photo_url, 'https://erp.example/p.webp', "taken off: the ERP's again")

// ── Add item, by hand ──
const save = (item, isNew) => one('select conts_sku_own_save($1, $2)', [JSON.stringify(item), isNew])
const shelf = { code: '', name: 'Shelf', description: 'Oak', category: 'sofa', uom: 'PCS' }
check([await save({ ...shelf, price: 88.5, on: true }, true), await save({ ...shelf, name: 'Rack', price: null, on: true }, true)], ['IR-0001', 'IR-0002'], 'a blank code is the next number')
check((({ name, price, is_on, own, offered, erp_group, category }) => [name, price, is_on, own, offered, erp_group, category])(await row('IR-0001')), ['Shelf', 88.5, true, true, true, 'FURNITURE', 'Sofa'], "on the quote at its price, under the ERP's category")
check((await one('select conts_sku_overview()')).unpriced, ['Rack'], 'one with no price is named')
check(await save({ ...shelf, code: 'my-shelf 2' }, true), 'MY-SHELF 2', 'its own code, in capitals')
for (const [over, isNew, why, what] of [[{ code: 'a1' }, true, /already on the list/, 'a code in use'], [{ code: 'A;B' }, true, /letters, numbers/, 'a code of odd signs'], [{ name: ' ' }, true, /a name/, 'no name'], [{ category: '' }, true, /a category/, 'no category'], [{ category: 'Walls' }, true, /no category Walls/, "a category the ERP has not"], [{ price: 0 }, true, /above 0/, 'a price of 0'], [{ code: 'A1' }, false, /is an ERP SKU/, 'changing an ERP SKU']])
  await reject('select conts_sku_own_save($1, $2)', [JSON.stringify({ ...shelf, ...over }), isNew], why, what)
await set(['IR-0001'], { category: 'Typed' }); await save({ ...shelf, code: 'IR-0001', name: 'Wall shelf', category: 'Sofa' }, false)
check((({ name, price, category }) => [name, price, category])(await row('IR-0001')), ['Wall shelf', 88.5, 'Sofa'], 'changed words, the same price')
await save({ ...shelf, code: 'OWN-2', name: 'PARTITION DOOR', category: 'Walls' }, false)
check([(await row('OWN-2')).category, (await row('OWN-2')).erp_group], ['Walls', 'Price list'], 'one filed elsewhere before keeps its place until it is moved')
await save({ ...shelf, code: 'OWN-2', name: 'PARTITION DOOR' }, false)
check((await one('select conts_sku_overview()')).groups.some(g => g.key === 'Price list'), false, 'and with nothing left in it, Price list is gone')
await reject('select conts_sku_own_remove($1)', ['A1'], /Only items added here/, 'an ERP SKU is not deleted')
await one('select conts_sku_own_remove($1)', ['IR-0001'])
check(await total({ q: 'IR-0001' }), 0, 'deleted')
await as(SALES)
await reject('select conts_sku_own_save($1, true)', [JSON.stringify(shelf)], /Only somebody who may edit/, 'sales add nothing')
await reject('select conts_sku_own_remove($1)', ['IR-0002'], /Only somebody who may edit/, 'nor delete')


// ── Modular: the items as cards, under the ERP's categories ──
await reject('select conts_sku_board($1)', ['{}'], /not open/, 'sales read no board')
await as(EDITOR)
for (const code of ['IR-0002', 'MY-SHELF 2', 'OWN-2']) await one('select conts_sku_own_remove($1)', [code])
await sync([sku('C1', 10, { model: 'CH', modelName: 'Chair' }), sku('C2', 20, { model: 'CH', modelName: 'Chair' }), sku('C3', 30, { model: 'TB', subCategory: 'Table', subSort: 5 }), sku('D1', 40, { model: '', group: 'LIGHTING', groupSort: 20, subCategory: 'Lamp' }), sku('CH', 50, { model: '' })])
await q("select conts_sku_set(null, '{}', '{\"on\":false}')")
const board = async (p, ...page) => one(`select conts_sku_board($1${page.map((_, i) => `, $${i + 2}`).join('')})`, [JSON.stringify(p), ...page])
const mine = b => b.cards.filter(x => ['FURNITURE', 'LIGHTING'].includes(x.group)).map(x => `${x.category}/${x.key}${x.solo ? '*' : ''}:${x.skus.map(s => s.code)}`)
check(mine(await board({})), ['Lamp/D1*:D1', 'Table/TB:C3', 'Sofa/CH:C1,C2', 'Sofa/CH*:CH'], "a card a model, in the ERP's order; a SKU with no model its own, even when a model has its code")
check(mine(await board({ q: 'C2' })), ['Sofa/CH:C1,C2'], 'one size found: the whole model')
check(mine(await board({ group: 'FURNITURE', category: 'Table' })), ['Table/TB:C3'], 'by category')
await set(['C1'], { on: true })
const furniture = (await board({ group: 'FURNITURE' })).sections
check(furniture, [{ group: 'FURNITURE', category: 'Table', cards: 1, on: 0 }, { group: 'FURNITURE', category: 'Sofa', cards: 2, on: 1 }], 'each sub-category counted')
check([mine(await board({ show: 'on' })), (await board({ show: 'on' })).cards[0].offered], [['Sofa/CH:C1,C2'], 1], 'switched on')
await q("select conts_sku_switch('model', 'CH', false)")
check([mine(await board({ show: 'on' })), (await board({ show: 'off', group: 'FURNITURE' })).total], [[], 3], 'its model off: the card is off')
check((await board({ q: 'C1' })).cards[0].skus[0].is_on, true, 'its SKU keeps its tick')
const [p1, p2] = [await board({}, 0, 2), await board({}, 2, 2)]
check([p1.total === p2.total, [...p1.cards, ...p2.cards].map(x => x.key), p1.sections.length === p2.sections.length], [true, (await board({}, 0, 4)).cards.map(x => x.key), true], 'a page at a time, the counts whole')
check(JSON.stringify(await board({})).includes('HIN LIM'), false, 'no supplier on it')

// ── IR's own items sold as one ERP SKU ──
await sync([sku('RN-PAINTING', 0, { name: 'Works - Painting', model: '', group: 'WORKS', groupSort: 5, subCategory: 'Painting', subSort: 90 }), sku('RN-OLD', 0, { active: false, model: '' }), sku('C1', 10), sku('C2', 20)])
const paint = { code: '', name: 'Painting- Living Sofa', description: 'One Colour', category: 'Sofa', uom: '', erpSku: ' rn-painting ' }
const P1 = await save({ ...paint, price: 500, on: true }, true), P2 = await save({ ...paint, category: '', name: 'Whole Painting', price: 1000, on: true }, true)
check([P1, P2].length && await Promise.all([row(P1), row(P2)]).then(x => x.map(r => [r.erp_group, r.category])), [['WORKS', 'Painting'], ['WORKS', 'Painting']], "filed with the SKU, whatever was typed")
const quoted = async () => (await one('select conts_sku_for_quote()')).filter(x => [P1, P2].includes(x.code)).map(x => [x.name, x.price, x.erp ?? null])
const works = { code: 'RN-PAINTING', name: 'Works - Painting' }
check(await quoted(), [['Painting- Living Sofa', 500, works], ['Whole Painting', 1000, works]], 'two items, two prices, one SKU')
check([(await row(P1)).erp_sku, (await row(P1)).erp_sku_ok, (await row('C1')).erp_sku], ['RN-PAINTING', true, ''], 'on the list, as the ERP writes it')
check((await one('select conts_sku_page($1)', [JSON.stringify({ q: 'RN-PAINTING' })])).total, 3, 'found by the SKU')
for (const [erpSku, what] of [['NOPE', 'no such SKU'], ['RN-OLD', 'an inactive one'], [P2, "another of IR's own"]])
  await reject('select conts_sku_own_save($1, false)', [JSON.stringify({ ...paint, code: P1, erpSku })], /no active SKU/, what)
const { erpSku: _, ...words } = paint
await save({ ...words, code: P1, name: 'Painting- Sofa wall' }, false)
check((await row(P1)).erp_sku, 'RN-PAINTING', 'a save that does not name it leaves it')
await sync([sku('RN-PAINTING', 0, { name: 'Works - Painting', model: '', active: false }), sku('RN-OLD', 0, { active: false, model: '' }), sku('C1', 10), sku('C2', 20)])
check([(await row(P1)).erp_sku_ok, (await quoted())[0]], [false, ['Painting- Sofa wall', 500, null]], 'no longer sold there: not sent')
await save({ ...paint, code: P1, name: 'Sofa wall', erpSku: 'RN-PAINTING' }, false)
check((await row(P1)).name, 'Sofa wall', 'and its words can still be changed')
await save({ ...paint, code: P1, erpSku: '' }, false)
check([(await row(P1)).erp_sku, (await row(P1)).category], ['', 'Sofa'], 'taken off: the category typed')

// ── and shown with that SKU's photo ──
const ERP_PIC = 'https://erp.example/paint.webp', shows = async code => [(await row(code)).photo_url, (await row(code)).own_photo]
await sync([sku('RN-PAINTING', 0, { name: 'Works - Painting', model: '', photo: ERP_PIC }), sku('RN-OLD', 0, { active: false, model: '' }), sku('C1', 10), sku('C2', 20)])
check([await shows(P1), await shows(P2)], [[null, null], [ERP_PIC, null]], 'only the item sold as it')
check((await one('select conts_sku_for_quote()')).find(x => x.code === P2).photo, ERP_PIC, 'and on the quote')
await set([P2], { photo: PIC })
check(await shows(P2), [PIC, PIC], 'its own goes first')
await set([P2], { photo: null })
check(await shows(P2), [ERP_PIC, null], "taken off: the SKU's again")
await save({ ...paint, code: P2, name: 'Whole Painting', erpSku: 'C1' }, false)
check(await shows(P2), [null, null], 'another SKU, its photo: here none')

// ── IR's own words for an ERP SKU ──
const paintErp = desc => [sku('RN-PAINTING', 9, { name: 'Works - Painting', description: desc, model: '' }), sku('RN-OLD', 0, { active: false, model: '' }), sku('C1', 10), sku('C2', 20)]
const RN = 'RN-PAINTING', said = async () => { const r = await row(RN); return [r.name, r.description, r.own_name, r.own_description, r.erp_name] }
const forQuote = async () => { const x = (await one('select conts_sku_for_quote()')).find(y => y.code === RN); return [x.name, x.description, x.said ?? null, x.erp ?? null] }
await sync(paintErp('Supplier 300-T'))
await set([RN], { on: true })
check([await said(), await forQuote()], [['Works - Painting', 'Supplier 300-T', null, null, 'Works - Painting'], ['Works - Painting', 'Supplier 300-T', null, null]], "the ERP's until one is typed")
await set([RN], { name: ' Wall painting ', description: ' Two coats ' })
check([await said(), await forQuote()], [['Wall painting', 'Two coats', 'Wall painting', 'Two coats', 'Works - Painting'], ['Wall painting', 'Two coats', true, { code: RN, name: 'Works - Painting' }]], "IR's go first, and the quote knows the ERP's name")
await sync(paintErp('Supplier 301-T'))
await set([RN], { on: true })
check(await said(), ['Wall painting', 'Two coats', 'Wall painting', 'Two coats', 'Works - Painting'], 'kept by a sync and by a switch')
check([(await one('select conts_sku_page($1)', [JSON.stringify({ q: 'wall painting' })])).total > 0, (await one('select conts_sku_page($1)', [JSON.stringify({ q: 'works - painting 301-t' })])).total], [true, 1], 'found by either')
await set([RN], { name: 'Works - Painting', description: '' })
check([await said(), (await row(RN)).is_on], [['Works - Painting', 'Supplier 301-T', null, null, 'Works - Painting'], true], "the ERP's name typed, or a blank: the ERP's again, its switch left")
await reject('select conts_sku_set($1, null, $2)', [['C1', 'C2'], JSON.stringify({ name: 'Same' })], /one SKU at a time/, 'never one name on many')
await reject('select conts_sku_set(null, $1, $2)', ['{}', JSON.stringify({ description: 'Same' })], /one SKU at a time/, 'nor on all found')
await reject('select conts_sku_set($1, null, $2)', [[P1], JSON.stringify({ name: 'X' })], /own/, "an item of IR's own is changed in its own window")
await reject('select conts_sku_set($1, null, $2)', [['C1'], JSON.stringify({ name: 'x'.repeat(201) })], /at most 200/, 'too long')

console.log(`conts sku: ${checks} checks passed`)
