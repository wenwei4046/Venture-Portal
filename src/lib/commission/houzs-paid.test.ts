import { describe, expect, it } from 'vitest'
import { filterHouzsPaid, houzsPaid, type HouzsCommission } from './houzs-paid'
import { tallyBills, type TallyBrand, type TallyOrder } from './tally'

// Comm Cal › Tally › By sales order (2026-12-24): each bill beside what Houzs's closed months really paid on it.

const BRANDS: TallyBrand[] = [
  { code: 'AKEMI', name: 'Akemi', refPrefixes: ['HC'], hcBillPct: 0.14, ownScheme: false },
  { code: '2990S', name: '2990s', refPrefixes: [], hcBillPct: null, ownScheme: true },
]

/** A RM 1,000 Akemi bill (Bill to HC 140.00), at its deposit the day it was keyed. */
function order(orderNo: string, orderDate: string, over: Partial<TallyOrder> = {}): TallyOrder {
  return {
    orderId: orderNo, orderNo, refNo: null, periodMonth: `${orderDate.slice(0, 7)}-01`, orderDate, staffId: 'a', salesperson: 'ANTHONY',
    customer: null, brandCode: 'AKEMI', goods: 1000, cancelled: false, excludedReason: null, depositMet: true, reachedOn: orderDate,
    hasFair: true, fairDate: null, releasedMonth: null, ...over,
  }
}

const SEP = '2026-09-01', OCT = '2026-10-01', NOV = '2026-11-01'
const HOUZS: HouzsCommission = { snapshotAt: '2026-12-24T00:00:00Z', months: [SEP, OCT, NOV], orders: [], marks: [], invoices: [] }

function view(orders: TallyOrder[], over: Partial<HouzsCommission> = {}, from: string | null = SEP) {
  const bills = tallyBills(orders, BRANDS, { feedFloor: null, from })
  return houzsPaid(bills, orders, { ...HOUZS, ...over }, from)
}
const one = (o: TallyOrder, over: Partial<HouzsCommission> = {}) => view([o], over).rows[0]
const pays = (orderNo: string, month: string, paidSen: number) => ({ orderNo, month, paidSen })

describe('what Houzs paid on a sales order', () => {
  it('paid: our Bill to HC, to the ringgit, in the month that paid it', () => {
    expect(one(order('S1', '2026-09-10'), { orders: [pays('s1 ', SEP, 13_950)] }))
      .toMatchObject({ state: 'paid', paid: 139.5, expected: 140, dueMonth: SEP, payments: [{ month: SEP, amount: 139.5 }], note: null })
  })

  it('adds up an order paid in several months, what was taken back included', () => {
    const o = order('S1', '2026-09-10')
    expect(one(o, { orders: [pays('S1', NOV, -4_000), pays('S1', SEP, 18_000)] }))
      .toMatchObject({ state: 'paid', paid: 140, payments: [{ month: SEP, amount: 180 }, { month: NOV, amount: -40 }] })
    expect(one(o, { orders: [pays('S1', SEP, 14_000), pays('S1', NOV, -14_000)] })).toMatchObject({ state: 'differs', paid: 0, note: 'Taken back' })
  })

  it('differs: paid less or more than we bill', () => {
    const o = order('S1', '2026-09-10')
    expect(one(o, { orders: [pays('S1', SEP, 10_000)] })).toMatchObject({ state: 'differs', note: 'Paid less' })
    expect(one(o, { orders: [pays('S1', SEP, 20_000)] })).toMatchObject({ state: 'differs', note: 'Paid more' })
  })

  it('unpaid only when its month is closed and nothing says why', () => {
    expect(one(order('S1', '2026-10-05'))).toMatchObject({ state: 'unpaid', dueMonth: OCT, paid: 0, payments: [] })
    expect(one(order('S1', '2026-12-05'))).toMatchObject({ state: 'waiting', note: null })
    expect(one(order('S1', '2026-10-05', { reachedOn: null, depositMet: false })).state).toBe('below_deposit')
    expect(one(order('S1', '2026-10-05', { hasFair: false })).state).toBe('no_fair')
    expect(one(order('S1', '2026-10-05', { goods: 0 })).state).toBe('nothing')
    expect(one(order('2990-SO-1', '2026-10-05', { brandCode: '2990S' })).state).toBe('no_rate')
  })

  it('left out by Houzs Finance: its reason, or that none was given — a mark never hides a payment', () => {
    const o = order('S1', '2026-10-05')
    const mark = { orderNo: 'S1', kind: 'exclude' as const, month: null }
    expect(one(o, { marks: [{ ...mark, reason: 'Old Bill' }] })).toMatchObject({ state: 'excluded', note: 'Old Bill' })
    expect(one(o, { marks: [{ ...mark, reason: null }] })).toMatchObject({ state: 'excluded', note: 'No reason given' })
    expect(one(o, { marks: [{ ...mark, reason: null }], orders: [pays('S1', OCT, 14_000)] }).state).toBe('paid')
  })

  it('moved to the next month by Houzs: due there', () => {
    const marks = (month: string) => [{ orderNo: 'S1', kind: 'defer' as const, month, reason: null }]
    expect(one(order('S1', '2026-11-05'), { marks: marks(NOV) })).toMatchObject({ state: 'waiting', dueMonth: '2026-12-01', note: 'Moved to Dec 2026 by Houzs' })
    expect(one(order('S1', '2026-10-05'), { marks: marks(OCT) })).toMatchObject({ state: 'unpaid', dueMonth: NOV })
  })

  it('a month paid before Houzs kept a list by order is never called unpaid', () => {
    // Sold in September, its SO dated August: paid in August's total. A later change is not what it was paid.
    const o = order('S1', '2026-08-30', { periodMonth: SEP })
    expect(one(o)).toMatchObject({ state: 'no_list', note: 'Aug 2026 has no list by order' })
    expect(one(o, { orders: [pays('S1', NOV, -1_300)] })).toMatchObject({ state: 'no_list', paid: -13 })
  })

  it('lists what Houzs paid beside our bills, and leaves out bills from before the first month', () => {
    const v = view(
      [order('OLD', '2026-07-05'), order('GONE', '2026-09-20', { cancelled: true }), order('OUT', '2026-09-21', { excludedReason: 'manual' })],
      { orders: [pays('GONE', SEP, 14_000), pays('OUT', SEP, 14_000), pays('HC-SO-000804', NOV, 7_000)] },
    )
    expect(v.rows.map(r => [r.orderNo, r.state, r.note, r.bill !== null])).toEqual([
      ['OUT', 'extra', 'Left out on Comm Cal', true],
      ['GONE', 'extra', 'Cancelled', true],
      ['HC-SO-000804', 'extra', 'Not on Comm Cal', false],
    ])
  })

  it('every sen Houzs lists is in the rows once, so the rows add up to the months', () => {
    const v = view([order('S1', '2026-09-10'), order('S2', '2026-10-10')], { orders: [pays('S1', SEP, 14_000), pays('S1', OCT, -500), pays('S2', OCT, 14_000), pays('X', NOV, 100)] })
    expect(v.rows.reduce((n, r) => n + Math.round(r.paid * 100), 0)).toBe(27_600)
    expect(v.months.map(m => m.listed)).toEqual([1, 135, 140])
  })
})

describe('the two calendars apart', () => {
  const FAIR = { fairDate: '2026-11-29', periodMonth: NOV }
  it('we paid the team by the fair date, and Houzs has not paid by the SO date yet', () => {
    // Sold at a November fair, keyed on 1 December.
    expect(one(order('S1', '2026-12-01', { ...FAIR, releasedMonth: NOV })))
      .toMatchObject({ carry: 'we_first', state: 'waiting', dueMonth: '2026-12-01', fairDate: '2026-11-29', ours: { state: 'paid', month: NOV } })
    // Once Houzs pays, it is square.
    expect(one(order('S1', '2026-12-01', { ...FAIR, releasedMonth: NOV }), { months: [SEP, OCT, NOV, '2026-12-01'], orders: [pays('S1', '2026-12-01', 14_000)] }).carry).toBeNull()
  })

  it('Houzs has paid and the team is not paid yet', () => {
    expect(one(order('S1', '2026-11-05'), { orders: [pays('S1', NOV, 14_000)] })).toMatchObject({ carry: 'houzs_first', state: 'paid' })
  })

  it('under its deposit on both sides: neither pays, nothing is carried or missing', () => {
    expect(one(order('S1', '2026-10-05', { depositMet: false, reachedOn: null }))).toMatchObject({ state: 'below_deposit', note: 'Neither pays yet', carry: null })
  })
})

describe('the commission invoices', () => {
  it('stand beside what their month’s orders add up to; a month with no list says so', () => {
    const v = view([], {
      months: [SEP],
      orders: [pays('S1', SEP, 22_924_110)],
      invoices: [
        { invoiceNo: 'HC-API-2609-039', month: '2026-08-01', amountSen: 25_522_802, status: 'PAID' },
        { invoiceNo: 'HC-API-2610-034', month: SEP, amountSen: 23_367_754, status: 'PAID' },
      ],
    })
    expect(v.months).toEqual([
      { month: SEP, invoices: [{ no: 'HC-API-2610-034', status: 'PAID' }], invoiced: 233_677.54, listed: 229_241.1 },
      { month: '2026-08-01', invoices: [{ no: 'HC-API-2609-039', status: 'PAID' }], invoiced: 255_228.02, listed: null },
    ])
  })
})

describe('the filter', () => {
  const rows = view(
    [order('HC-SO-2609-001', '2026-09-10', { refNo: 'HC1001' }), order('HC-SO-2610-002', '2026-10-10', { salesperson: 'SALLY' })],
    { orders: [pays('HC-SO-2609-001', SEP, 13_000), pays('HC-SO-2609-001', NOV, 1_000)] },
  ).rows
  const found = (...args: [Parameters<typeof filterHouzsPaid>[1], string, string]) => filterHouzsPaid(rows, ...args).map(r => r.orderNo)

  it('finds an order by number, Ref No. or salesperson, by status, and by any month that paid it', () => {
    expect(found('all', '', '2610-002')).toEqual(['HC-SO-2610-002'])
    expect(found('all', '', 'hc1001')).toEqual(['HC-SO-2609-001'])
    expect(found('all', '', ' sally ')).toEqual(['HC-SO-2610-002'])
    expect(found('unpaid', '', '')).toEqual(['HC-SO-2610-002'])
    expect(found('all', NOV, '')).toEqual(['HC-SO-2609-001'])
    expect(found('all', OCT, '')).toEqual(['HC-SO-2610-002'])
  })
})
