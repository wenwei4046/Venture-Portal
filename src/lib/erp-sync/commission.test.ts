import { describe, expect, it } from 'vitest'
import { parseCommissionDelivery } from './commission'

const good = () => ({
  companyId: 1,
  snapshotAt: '2026-12-24T08:00:00Z',
  months: [{ month: '2026-09', closedAt: '2026-10-12T08:00:00Z', orders: [{ orderNo: 'HC-SO-2609-001', paidSen: 14000 }, { orderNo: 'HC-SO-2609-002', paidSen: -500 }] }],
  marks: [{ orderNo: 'HC-SO-2609-028', kind: 'exclude', month: null, reason: 'Old Bill' }],
  invoices: [{ invoiceNo: 'HC-API-2610-034', month: '2026-09', amountSen: 23367754, status: 'PAID' }],
})

describe('parseCommissionDelivery', () => {
  it('takes a whole record, and one with nothing closed yet', () => {
    expect(parseCommissionDelivery(good())).toMatchObject({ ok: true, counts: { months: 1, orders: 2 } })
    expect(parseCommissionDelivery({ ...good(), months: [], marks: [], invoices: [] })).toMatchObject({ ok: true, counts: { months: 0, orders: 0 } })
  })

  it.each([
    ['not an object', []],
    ['no company', { ...good(), companyId: 0 }],
    ['no time', { ...good(), snapshotAt: undefined }],
    ['no lists', { ...good(), invoices: undefined }],
    ['a month that is not one', { ...good(), months: [{ month: '2026-13', orders: [] }] }],
    ['a month twice', { ...good(), months: [...good().months, ...good().months] }],
    ['a payment that is not whole sen', { ...good(), months: [{ month: '2026-09', orders: [{ orderNo: 'A', paidSen: 1.5 }] }] }],
    ['an order with no number', { ...good(), months: [{ month: '2026-09', orders: [{ orderNo: ' ', paidSen: 1 }] }] }],
    ['a mark it does not know', { ...good(), marks: [{ orderNo: 'A', kind: 'skip' }] }],
    ['an invoice with no amount', { ...good(), invoices: [{ invoiceNo: 'A', month: '2026-09' }] }],
  ])('refuses the whole delivery: %s', (_, body) => {
    expect(parseCommissionDelivery(body)).toMatchObject({ ok: false, error: expect.any(String) })
  })
})
