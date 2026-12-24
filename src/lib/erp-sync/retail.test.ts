import { describe, expect, it } from 'vitest'
import { parseRetailDelivery } from './retail'

// Loo asked for the 2990 retail price and not the cost, which sits beside it in the ERP (contract §14, 2026-12-24).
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
