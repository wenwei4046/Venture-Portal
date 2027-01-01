import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NONE_KEPT, parseRetailDelivery, PRICE_LEVELS, retailKept } from './retail'

// Loo asked for the 2990 retail price and not the cost, which sits beside it in the ERP (contract §15, 2026-12-24).
const list = (over = {}) => ({
  companyId: 2, snapshotAt: '2026-12-24T01:00:00Z', combos: [], ...over,
  products: [{ id: 'mfg-1', code: 'BOAAT-2A(LHF)', name: 'SOFA', category: 'SOFA', baseModel: 'BOAAT', onSale: true, cost_price_sen: 777, base_price_sen: 888,
    seatPrices: [{ height: '28', tier: 'PRICE_1', priceSen: 199000, costSen: 999 }] }],
})

describe('parseRetailDelivery', () => {
  it('drops a cost sent by mistake, wherever it is', () => {
    const r = parseRetailDelivery(list({
      combos: [{ id: 'c1', baseModel: 'BOAAT', modules: [['2A(LHF)', 7], 'L(RHF)'], pricesSen: { 28: 299000 }, prices_by_height: { 28: 777 } }],
      extras: [{ group: 'special', label: 'Latex Seat', priceSen: 49000, cost_price_sen: 777 }],
    }))
    expect(r.ok).toBe(true)
    expect(JSON.stringify(r)).not.toMatch(/777|888|999|cost/i)
    expect(r.ok && r.delivery.products[0].seatPrices).toEqual([{ height: '28', tier: 'PRICE_1', priceSen: 199000 }])
    expect(r.ok && r.delivery.combos[0].modules).toEqual([['2A(LHF)'], ['L(RHF)']])
  })
  it('refuses another company, an empty list and what is not one, with the reason', () => {
    expect(parseRetailDelivery({ ...list(), companyId: 1 })).toMatchObject({ ok: false, error: "companyId must be 2 (2990's Home)" })
    expect(parseRetailDelivery({ ...list(), products: [] })).toMatchObject({ ok: false })
    expect(parseRetailDelivery({ ...list(), products: [{ name: 'no code' }] })).toMatchObject({ ok: false, error: 'no product has a code' })
    expect(parseRetailDelivery({ ...list(), snapshotAt: undefined })).toMatchObject({ ok: false, error: 'snapshotAt must be a time' })
    expect(parseRetailDelivery(null)).toMatchObject({ ok: false })
  })
})

// Every price level, fabrics, promotions, fees and add-ons, for Lead View's AI Agent (2027-01-01, mig 20270101193000).
describe('the newer parts of a price list', () => {
  const COST = { costSen: 777, supplier: 'Mill 777', marginPct: 777 }
  const parts = {
    combos: [{ id: 'c1', baseModel: '2392', modules: [['1A(LHF)']], pricesSen: { 24: 328000 }, pickOrder: 2, includes: [{ modelId: 'm1', model: 'PILLOW', qty: 2, ...COST }],
      levelPricesSen: { PRICE_2: { 24: 328000 }, PRICE_3: { 24: 358000, 30: null }, cost: { 24: 777 }, PRICE_9: { 24: 777 } }, levelPwpPricesSen: { PRICE_2: { 24: 298000 } }, ...COST }],
    fabrics: [{ series: 'SERIES A', code: 'SA-01', name: 'Sand', active: true, sofaLevel: 'PRICE_2', bedframeLevel: 'PRICE_2', sofaAddOn: 'A', bedframeAddOn: 'none', priceSen: 777, ...COST }],
    promotions: [{ id: 'p1', name: 'PWP 1', type: 'pwp', active: true, qty: 1, ...COST,
      buy: [{ category: 'MATTRESS', model: 'DEWCOOL', sizes: ['Q', { ...COST }], ...COST }, { category: 'SOFA', comboId: 'c1', baseModel: '2392', modules: [['1A(LHF)', { ...COST }]] }], get: [{ code: 'PILLOW', name: 'Pillow', ...COST }] }],
    delivery: { baseSen: 25000, crossCategorySen: 12500, ...COST, rules: [{ label: 'KETTA', on: [{ modelId: 'm2', model: 'KETTA', compartments: ['CNR'], ...COST }], feeSen: 50000, ...COST }] },
    orderAddOns: [{ id: 'a1', name: 'Old mattress taken away', about: 'One for one', priceSen: 10000, per: 'piece', freeFloors: 2, ...COST }],
  }

  it('are kept by their names, and no cost hides in any of them', () => {
    const r = parseRetailDelivery({ ...list(parts), products: [{ ...list().products[0], levelPrices: [{ height: '24', level: 'PRICE_3', priceSen: 139000, pwpPriceSen: 99000, ...COST }] }] })
    if (!r.ok) throw new Error(r.error)
    expect(JSON.stringify(r)).not.toMatch(/777|888|999|cost|supplier|margin|PRICE_9/i)
    expect(r.delivery.products[0].levelPrices).toEqual([{ height: '24', level: 'PRICE_3', priceSen: 139000, pwpPriceSen: 99000 }])
    expect(r.delivery.combos[0]).toMatchObject({ pickOrder: 2, includes: [{ modelId: 'm1', model: 'PILLOW', qty: 2 }], levelPricesSen: { PRICE_2: { 24: 328000 }, PRICE_3: { 24: 358000 } }, levelPwpPricesSen: { PRICE_2: { 24: 298000 } } })
    expect(r.delivery.fabrics).toEqual([{ series: 'SERIES A', code: 'SA-01', name: 'Sand', active: true, sofaLevel: 'PRICE_2', bedframeLevel: 'PRICE_2', sofaAddOn: 'A', bedframeAddOn: 'none' }])
    expect(r.delivery.promotions).toEqual([{ id: 'p1', name: 'PWP 1', type: 'pwp', active: true, qty: 1,
      buy: [{ category: 'MATTRESS', model: 'DEWCOOL', sizes: ['Q'] }, { category: 'SOFA', comboId: 'c1', baseModel: '2392', modules: [['1A(LHF)']] }], get: [{ code: 'PILLOW', name: 'Pillow' }] }])
    expect(r.delivery.delivery).toEqual({ baseSen: 25000, crossCategorySen: 12500, rules: [{ label: 'KETTA', feeSen: 50000, on: [{ modelId: 'm2', model: 'KETTA', compartments: ['CNR'] }] }] })
    expect(r.delivery.orderAddOns).toEqual([{ id: 'a1', name: 'Old mattress taken away', about: 'One for one', priceSen: 10000, per: 'piece', freeFloors: 2 }])
  })

  it('may all be missing, or be nothing that can be read: the list is taken in without them', () => {
    const none = { fabrics: [], promotions: [], delivery: null, orderAddOns: [] }
    const old = parseRetailDelivery(list())
    expect(old).toMatchObject({ ok: true, unreadable: 0, delivery: none })
    expect(old.ok && old.delivery.products[0]).toMatchObject({ seatPrices: [{ height: '28', tier: 'PRICE_1', priceSen: 199000 }], levelPrices: [] })
    expect(parseRetailDelivery(list({ fabrics: 'x', promotions: {}, delivery: [1], orderAddOns: 7 }))).toMatchObject({ ok: true, delivery: none })
  })

  it('are counted under the same names here and in the database, which knows the same six levels', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20270101193000_retail_every_price_level.sql'), 'utf8')
    expect(/v_levels CONSTANT text\[\] := ARRAY\[([^\]]+)\]/.exec(sql)?.[1].split(', ')).toEqual(PRICE_LEVELS.map((l) => `'${l}'`))
    for (const part of Object.keys(NONE_KEPT)) expect(sql).toContain(`'${part}', `)
  })

  it('are in the log only where the list had them', () => {
    const was = { products: 717, priced: 440, combos: 113 }
    expect(retailKept({ ...was, ...NONE_KEPT })).toBe('717 products (440 priced), 113 sofa sets')
    expect(retailKept({ ...was, ...NONE_KEPT, levelPrices: 1410, comboLevelPrices: 498, fabrics: 192 })).toBe('717 products (440 priced), 113 sofa sets, 1,410 level prices, 498 set prices by level, 192 fabrics')
  })
})
