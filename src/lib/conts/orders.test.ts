import { describe, expect, it } from 'vitest'
import { orderFromErp, ringgit, sellersFromErp } from './orders'

// An order as the ERP's /sales-orders answers it (Conts-ERP engine conts/ir-crm/orders.ts, IrOrder).
const ERP = {
  docNo: 'SO-2610-001', date: '2026-10-08', status: 'CONFIRMED', onHold: false, side: 'conts', sideFrom: 'contract', brand: 'The Conts', salespersonId: '11111111-1111-4111-8111-111111111111',
  customer: 'MR LIM', projectCode: 'P1', projectName: 'Setia 12', totalSen: 12_000_050, paidSen: 3_000_000, balanceSen: 9_000_050,
  payments: [{ on: '2026-10-09', sen: 3_000_000 }], variations: [{ no: 'VO-1', on: '2026-10-20', sen: -50_005 }], plan: [{ seq: 1, label: 'Deposit', bp: 3000 }], updatedAt: '2026-10-20T03:00:00Z',
}

describe('an order of The Conts ERP', () => {
  it('is handed to the database in ringgit, to the sen', () => {
    expect(orderFromErp(ERP)).toEqual({
      docNo: 'SO-2610-001', date: '2026-10-08', status: 'CONFIRMED', onHold: false, side: 'conts', sideFrom: 'contract', brand: 'The Conts', salespersonId: ERP.salespersonId,
      customer: 'MR LIM', projectCode: 'P1', projectName: 'Setia 12', total: '120000.50', paid: '30000.00', balance: '90000.50',
      payments: [{ on: '2026-10-09', amount: '30000.00' }], variations: [{ no: 'VO-1', on: '2026-10-20', amount: '-500.05' }], plan: [{ seq: 1, label: 'Deposit', bp: 3000 }], updatedAt: '2026-10-20T03:00:00Z',
    })
    expect([ringgit(5), ringgit(-5), ringgit(0), ringgit(1.5), ringgit('5')]).toEqual(['0.05', '-0.05', '0.00', null, null])
  })
  it('carries nothing the ERP might add later', () => {
    expect(Object.keys(orderFromErp({ ...ERP, phone: '0123456789', cost: 1 })!)).not.toEqual(expect.arrayContaining(['phone']))
    expect(JSON.stringify(orderFromErp({ ...ERP, phone: '0123456789', payments: [{ on: '2026-10-09', sen: 1, slip: 'x' }] }))).not.toMatch(/0123456789|slip/)
  })
  it('is refused with no number, day, company, salesperson or money', () => {
    for (const broken of [{ docNo: ' ' }, { date: '' }, { date: '2026-13-40' }, { side: 'houzs' }, { salespersonId: null }, { totalSen: '100' }, { paidSen: NaN }, { balanceSen: undefined }]) expect(orderFromErp({ ...ERP, ...broken })).toBeNull()
    expect([orderFromErp(null), orderFromErp('SO')]).toEqual([null, null])
  })
  it('keeps a payment that has no day out of the days, never out of what was paid', () => {
    expect(orderFromErp({ ...ERP, payments: [{ on: '', sen: 5 }, { on: '2026-10-09', sen: 7 }] })).toMatchObject({ paid: '30000.00', payments: [{ on: '2026-10-09', amount: '0.07' }] })
  })
})

it('reads who sells there', () => {
  expect(sellersFromErp([{ id: 'a', name: ' Ada ', active: true, orders: 3, email: 'Ada@X.my' }, { id: 'b', name: 'Ben', active: false, orders: -1, email: null }, { id: '' }, null])).toEqual([
    { id: 'a', name: 'Ada', active: true, orders: 3, email: 'ada@x.my' }, { id: 'b', name: 'Ben', active: false, orders: 0, email: null }])
  expect(sellersFromErp('nothing')).toEqual([])
})
