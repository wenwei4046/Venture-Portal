import { describe, expect, it } from 'vitest'
import { carriesInto } from './carry'
import { closeDrift, closeSnapshots, parseCloseSummary, salespersonFigures } from './closes'
import { closedParts, payoutBalances, payoutStepsOf, standingOf, type PayoutCloseRow } from './payout-steps'
import { toEngineInput, type OrderShareRow, type RunSourceRows, type SalesOrderRow } from './run-payload'
import { ledgerOrigins } from './row-origin'
import { buildCommissionWorkbench, toComeTotal } from './workbench'

/**
 * Payment tranches, month after month (2026-12-26 — the user, of IR's and DC's commission: "就由我们这边来选 … 我可以分为 1、2、3、4
 * 这样子，然后我设多少 percent，多少 percent 就开始 payout"): an order's commission through the engine, the ledger and the closes, as the
 * loader puts a month together. HECTOR (3%) sells, ALEX (4%, 1% over him) is above him.
 */
const DEC = '2026-12-01', JAN = '2027-01-01', FEB = '2027-02-01', MAR = '2027-03-01'
const HALVES = [{ paid: 0.15, pays: 0.5 }, { paid: 1, pays: 0.5 }]
const PEOPLE = [{ staffId: 'hector', name: 'HECTOR' }, { staffId: 'alex', name: 'ALEX' }, { staffId: 'may', name: 'MAY' }]
const rank = (key: string, rate: number, sort: number): RunSourceRows['ranks'][number] => ({
  rank_key: key, title_id: `t-${key}`, titles: { name: key }, label: `${rate * 100}%`, product_rate: rate, can_recruit: true,
  group_sales_threshold: null, personal_sales_threshold: null, consecutive_months: null, sort_order: sort,
})
const RANKS = [rank('c', 0.03, 1), rank('b', 0.035, 2), rank('a', 0.04, 3), rank('pkg', 0.05, 4)]
const at = (staff: string, up: string | null, key: string): RunSourceRows['hierarchy'][number] => ({ staff_id: staff, upline_staff_id: up, rate_mode: 'fixed', comm_ranks: { rank_key: key }, title_id: `t-${key}` })
const TEAM = [at('hector', 'alex', 'c'), at('alex', null, 'a'), at('may', 'alex', 'b')]

/** An order of The Conts ERP: what it comes to and what its customer has paid NOW, whichever month asks. `cancelled`: the day it was found cancelled. */
interface Book { [no: string]: { month: string; total: number; paid: number; staff?: string; stopped?: string | null; cancelled?: string | null; firstIn?: boolean; shares?: Array<[string, number]>; half?: boolean; noComm?: boolean; ratio?: number } }

/** Comm Cal over a few months: what each close kept is what the next month reads. */
function comm(options: { steps?: unknown; team?: RunSourceRows['hierarchy']; scheme?: Partial<RunSourceRows['scheme']> } = {}) {
  const book: Book = {}, closes: Array<PayoutCloseRow & { period_month: string; orders: string[] }> = []
  const settings = { steps: 'steps' in options ? options.steps : HALVES, team: options.team ?? TEAM }
  const month = (period: string) => {
    const releasedIn = (test: (month: string) => boolean) => closes.filter(c => test(c.period_month)).flatMap(c => c.orders)
    const here = new Set(releasedIn(m => m === period)), before = new Set(releasedIn(m => m !== period))
    const row = (no: string): SalesOrderRow => {
      const o = book[no]
      // A bill whose commission has begun stays as it was counted; where it stands now is `standing`.
      const counted = closes.flatMap(c => closedParts([c])).find(p => p.order_no === no)
      const total = counted?.total ?? o.total
      return {
        id: `id-${no}`, order_no: no, staff_id: o.staff ?? 'hector', order_date: `${o.month.slice(0, 7)}-10`, event_date: `${o.month.slice(0, 7)}-10`, period_month: o.month,
        order_total: total, paid_amount: o.paid, deposit_needed: null, deposit_reached: counted ? true : o.firstIn ?? true, standing: { total: o.total, collected: o.paid, first_due: o.total * 0.15, first_in: o.firstIn ?? true, stopped: o.stopped ?? (o.cancelled ? 'Cancelled in the ERP' : null), cancelled_on: o.cancelled ?? null },
        manual_margin_pct: null, brand_code: 'DC', source: 'conts_erp', half_comm: o.half, no_comm: o.noComm, ...(o.ratio !== undefined ? { comm_ratio: { ratio: o.ratio, by: 'KRIS' } } : {}),
        sales_order_lines: [{ id: `line-${no}`, item_group: 'RENOVATION', product_code: 'RENO', product_name: 'Renovation', qty: 1, line_amount: total, brand_code: 'DC', cost_amount: null }],
      }
    }
    const paysHere = carriesInto(period, { closes: closes.map(c => ({ staffId: c.staff_id, periodMonth: c.period_month })), appliedRuns: [] })
    const live = Object.keys(book).filter(no => !(book[no].stopped || book[no].cancelled) || here.has(no) || before.has(no))
    const orders = live.filter(no => book[no].month === period || (book[no].month < period && !before.has(no) && (here.has(no) || paysHere({ staffId: book[no].staff ?? 'hector', periodMonth: book[no].month })))).map(row)
    const payouts = payoutBalances({
      period, parts: closedParts(closes), steps: payoutStepsOf(settings.steps),
      standings: new Map(Object.keys(book).map(no => [no, standingOf(row(no).standing)!])),
      paysHere: part => paysHere({ staffId: part.staffId, periodMonth: part.periodMonth }),
    })
    const shares: OrderShareRow[] = Object.entries(book).flatMap(([no, o]) => (o.shares ?? []).map(([staff, pct]) => ({ order_id: `id-${no}`, staff_id: staff, share_pct: pct })))
    const input = toEngineInput({
      periodMonth: period, ranks: RANKS, itemGroups: [{ item_group: 'RENOVATION', commissionable: true }], kpiItems: [], kpiThresholds: [], marginBands: [],
      scheme: { id: 's', sub_department_id: 'dc', override_includes_kpi: false, deposit_threshold_pct: null, default_rate_mode: 'fixed', enable_product_revenue: true, enable_kpi: false,
        enable_override: true, enable_margin_penalty: false, enable_margin_incentive: false, payout_steps: settings.steps, ...options.scheme },
      hierarchy: settings.team, orders, shares, releasedOrderNos: [...before], releasedHereNos: [...here], payoutCloses: closes, payouts, priorMonths: [],
    })
    const board = buildCommissionWorkbench(input, { people: PEOPLE }), of = (staff: string) => board.people.find(p => p.staffId === staff)
    return { input, board, of, pay: (staff: string) => of(staff)?.totalCommission ?? 0 }
  }
  /** HR closes them for the month: what it paid is kept, as `comm_close_salespeople` keeps it. */
  const close = (period: string, ...staff: string[]) => staff.map(id => {
    const { input, board } = month(period), snapshot = closeSnapshots(input, board, [id])[0]
    closes.push({ staff_id: id, period_month: period, payout_parts: JSON.parse(JSON.stringify(snapshot.payout_parts)), orders: snapshot.released_orders.map(r => r.order_no) })
    return snapshot
  })
  return { book, month, close, closes, settings }
}

describe('an order paid in two tranches', () => {
  // The example given to the user: RM 11,000 at 3% is RM 330.
  it('pays half once 15% is in and the rest once all of it is, to its salesperson and to the one above', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_000 }
    // Below the first tranche: held, and said how much it wants.
    let dec = c.month(DEC)
    expect(dec.pay('hector')).toBe(0)
    expect(dec.board.personalRows[0]).toMatchObject({ status: 'deposit_pending', ownDeposit: { needed: 1_650, reached: false } })
    expect(dec.board.toCome).toEqual([])

    c.book['SO-1'].paid = 1_650
    dec = c.month(DEC)
    expect([dec.pay('hector'), dec.pay('alex')]).toEqual([165, 55])
    expect(dec.board.personalRows[0]).toMatchObject({ status: 'eligible', productCommission: 165, payout: { share: 0.5, whole: 330, paidBefore: 0, total: 11_000, collected: 1_650, next: { paid: 1, needed: 11_000, short: 9_350, pays: 0.5 } } })
    expect(dec.of('alex')!.overridingRows[0]).toMatchObject({ overrideAmount: 55, overrideRate: expect.closeTo(0.01, 10), payout: { share: 0.5, whole: 110 } })
    expect(dec.board.toCome.map(t => [t.payeeName, t.component, t.whole, t.paid, t.left])).toEqual([['HECTOR', 'own', 330, 165, 165], ['ALEX', 'override', 110, 55, 55]])
    expect(toComeTotal(dec.board.toCome)).toBe(220)
    c.close(DEC, 'hector', 'alex')

    // Nothing more has come in: January pays none of it, and lists what is still to come.
    let jan = c.month(JAN)
    expect([jan.pay('hector'), jan.board.personalRows, jan.board.toCome.length]).toEqual([0, [], 2])

    c.book['SO-1'].paid = 11_000
    jan = c.month(JAN)
    expect([jan.pay('hector'), jan.pay('alex')]).toEqual([165, 55])
    expect(jan.board.toCome).toEqual([])
    const [row] = jan.of('hector')!.personalRows
    expect(row).toMatchObject({ orderNo: 'SO-1', periodMonth: DEC, commissionOnly: true, productCommission: 165, payout: { from: 0.5, share: 1, whole: 330, paidBefore: 165 } })
    expect(ledgerOrigins(JAN, { orders: [] }, new Map())({ ...row, orderId: row.orderId })).toMatchObject({ kind: 'balance', label: 'Balance', detail: 'Dec 2026 order · 50% → 100%', paysHere: true })
    expect(jan.of('hector')!.statement!.lines[0].note).toBe('SO-1 · 2026-12-10 · balance 50% → 100% of 330.00, 165.00 paid · sold in 2026-12')
    c.close(JAN, 'hector', 'alex')
    // Every ringgit of it is paid, and never again.
    const feb = c.month(FEB)
    expect([feb.pay('hector'), feb.pay('alex'), feb.board.toCome]).toEqual([0, 0, []])
  })

  it('counts its sale once, in the month that begins it', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    const dec = c.month(DEC)
    expect(dec.of('hector')!.statement!.productRevenue).toBe(11_000)
    expect(dec.of('alex')!.statement!.groupRevenue).toBe(11_000)
    expect(salespersonFigures(dec.of('hector')!)).toMatchObject({ orders: 1, salesValue: 11_000, commissionable: 11_000, personal: 165 })
    c.close(DEC, 'hector', 'alex')
    c.book['SO-1'].paid = 11_000
    c.book['SO-2'] = { month: JAN, total: 20_000, paid: 20_000 }
    const jan = c.month(JAN)
    expect(jan.of('hector')!.statement!.productRevenue).toBe(20_000)
    expect(jan.of('alex')!.statement!.groupRevenue).toBe(20_000)
    // 600 of its own month, 165 of December's.
    expect(salespersonFigures(jan.of('hector')!)).toMatchObject({ orders: 1, salesValue: 20_000, commissionable: 20_000, personal: 765, total: 765 })
  })

  it('pays the rest at the rate it began with, whatever anybody is paid at by then', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector', 'alex')
    // HECTOR is at 3.5% now, and reports to nobody: ALEX still has the rest of the override he began.
    c.settings.team = [at('hector', null, 'b'), at('alex', null, 'a')]
    c.book['SO-1'].paid = 11_000
    c.book['SO-2'] = { month: JAN, total: 10_000, paid: 10_000 }
    const jan = c.month(JAN)
    expect([jan.pay('hector'), jan.pay('alex')]).toEqual([165 + 350, 55])
  })

  it('waits for the month it began in to be closed: until then that month pays it all', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'].paid = 11_000
    // HECTOR's December is closed, ALEX's is not: her override on it stays at the share it was closed at.
    expect([c.month(DEC).pay('hector'), c.month(DEC).pay('alex')]).toEqual([165, 55])
    expect([c.month(JAN).pay('hector'), c.month(JAN).pay('alex')]).toEqual([165, 0])
    c.close(DEC, 'alex')
    expect(c.month(JAN).pay('alex')).toBe(55)
    // Nobody closed: December follows the customer to the end by itself.
    const open = comm()
    open.book['SO-1'] = { month: DEC, total: 11_000, paid: 11_000 }
    expect([open.month(DEC).pay('hector'), open.month(JAN).pay('hector')]).toEqual([330, 0])
    expect(open.month(DEC).board.personalRows[0].payout).toMatchObject({ share: 1, next: null })
  })

  it('leaves a closed month as it was closed, and says nothing moved', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    const [snapshot] = c.close(DEC, 'hector')
    expect(snapshot.summary.bills).toEqual([expect.objectContaining({ no: 'SO-1', paidOut: { share: 0.5 } })])
    c.book['SO-1'].paid = 11_000
    const person = c.month(DEC).of('hector')!
    expect(person.totalCommission).toBe(165)
    const summary = parseCloseSummary(JSON.parse(JSON.stringify(snapshot.summary)), 'HECTOR')
    expect(summary.bills[0].paidOut).toEqual({ share: 0.5 })
    expect(closeDrift({ staffId: 'hector', total: 165, summary, closedAt: '', closedByName: null }, person)).toBeNull()
    // A balance's close says the share it started from.
    expect(c.close(JAN, 'hector')[0].summary.bills).toEqual([expect.objectContaining({ no: 'SO-1', paidOut: { share: 1, from: 0.5 }, commissionOnly: true })])
  })
})

describe('an order still waiting when its month was closed', () => {
  it.each([['tranches', HALVES], ['none set', null]])('is paid once, by the first month after its money comes in (%s)', (_, steps) => {
    const c = comm({ steps })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_000, firstIn: false }
    // A close records nothing of an order it did not pay: a record would pay it a second time, beside the order itself.
    expect(c.close(DEC, 'hector', 'alex').map(s => [s.total_commission, s.payout_parts])).toEqual([[0, []], [0, []]])
    expect(c.month(JAN).pay('hector')).toBe(0)
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 11_000 }
    const jan = c.month(JAN)
    expect([jan.pay('hector'), jan.pay('alex'), jan.board.personalRows.length]).toEqual([330, 110, 1])
    c.close(JAN, 'hector', 'alex')
    expect([c.month(FEB).pay('hector'), c.month(FEB).pay('alex'), c.month(FEB).board.toCome]).toEqual([0, 0, []])
    // Cancelled after that: exactly what was paid comes back.
    c.book['SO-1'].cancelled = '2027-02-10'
    c.book['SO-2'] = { month: FEB, total: 20_000, paid: 20_000 }
    expect([c.month(FEB).pay('hector'), c.month(FEB).pay('alex')]).toEqual([600 - 330, 200 - 110])
  })
})

describe('an order that changes while it is being paid', () => {
  it('settles a variation order with the next payment', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector', 'alex')
    c.book['SO-1'] = { month: DEC, total: 12_000, paid: 12_000 }
    // 3% of 12,000 is 360: 195 is left. ALEX's 1%: 120, 65 left.
    expect([c.month(JAN).pay('hector'), c.month(JAN).pay('alex')]).toEqual([195, 65])
    // Not all in yet: the half that is open grew by 15.
    c.book['SO-1'].paid = 2_000
    const jan = c.month(JAN)
    expect(jan.pay('hector')).toBe(15)
    const [row] = jan.of('hector')!.personalRows
    expect(ledgerOrigins(JAN, { orders: [] }, new Map())(row)).toMatchObject({ kind: 'balance', detail: 'Dec 2026 order · its total changed' })
  })

  it('takes back what a smaller order was overpaid', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'] = { month: DEC, total: 5_000, paid: 5_000 }
    c.book['SO-2'] = { month: JAN, total: 1_000, paid: 1_000 }
    const jan = c.month(JAN), row = jan.of('hector')!.personalRows.find(r => r.orderNo === 'SO-1')!
    expect([jan.pay('hector'), row.totalCommission]).toEqual([30 - 15, -15])
    expect(ledgerOrigins(JAN, { orders: [] }, new Map())(row)).toMatchObject({ kind: 'taken_back', label: 'Taken back', detail: 'Dec 2026 order · 50% → 100%' })
  })

  it('never takes back a share that only closed again because the order grew', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'].total = 30_000
    const jan = c.month(JAN)
    expect(jan.pay('hector')).toBe(0)
    expect(jan.board.toCome.filter(t => t.component === 'own')).toEqual([expect.objectContaining({ whole: 900, paid: 165, left: 735, next: expect.objectContaining({ paid: 0.15, short: 2_850 }) })])
  })

  it('pays nothing more on one the ERP put on hold, takes nothing back, and says why', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 11_000, stopped: 'On hold in the ERP' }
    const jan = c.month(JAN)
    expect(jan.pay('hector')).toBe(0)
    expect(jan.board.toCome).toEqual([expect.objectContaining({ stopped: 'On hold in the ERP', paid: 165 })])
    expect(toComeTotal(jan.board.toCome)).toBe(0)
    // The month that began it says so too, in the place of what it waited for.
    expect(c.month(DEC).board.toCome.find(t => t.component === 'own')).toMatchObject({ stopped: 'On hold in the ERP', left: 165 })
    // Back in the ERP, the rest is paid.
    c.book['SO-1'].stopped = null
    expect(c.month(JAN).pay('hector')).toBe(165)
  })
})

// 2026-12-26 — the user, asked whether what was paid on an order the ERP cancels should come back by itself, as Fair's does: "need auto deduct".
describe('an order the ERP cancels after its commission was given', () => {
  it('takes back what it paid, from its salesperson and from the one above, off the month’s other commission', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector', 'alex')
    c.book['SO-1'].cancelled = '2027-01-20'
    c.book['SO-2'] = { month: JAN, total: 20_000, paid: 20_000 }
    const jan = c.month(JAN)
    // 600 less 165; ALEX's 1% over him: 200 less 55.
    expect([jan.pay('hector'), jan.pay('alex')]).toEqual([435, 145])
    expect(jan.board.toCome).toEqual([])
    const row = jan.of('hector')!.personalRows.find(r => r.orderNo === 'SO-1')!
    expect(row).toMatchObject({ productCommission: -165, commissionOnly: true, payout: { share: 0, from: 0.5, paidBefore: 165, stopped: 'Cancelled in the ERP' } })
    expect(ledgerOrigins(JAN, { orders: [] }, new Map())(row)).toMatchObject({ kind: 'taken_back', label: 'Taken back', detail: 'Dec 2026 order · cancelled in the ERP', paysHere: true })
    expect(jan.of('hector')!.statement!.lines.map(l => l.note)).toContain('SO-1 · 2026-12-10 · taken back: Cancelled in the ERP, 165.00 paid · sold in 2026-12')
    expect(jan.of('hector')!.reconciliationDifference).toBe(0)
    // No sale of January's is touched: neither his figures nor the group's.
    expect([jan.of('hector')!.statement!.productRevenue, jan.of('alex')!.statement!.groupRevenue]).toEqual([20_000, 20_000])
    expect(jan.board.result.warnings).toEqual([])

    c.close(JAN, 'hector', 'alex')
    const feb = c.month(FEB)
    expect([feb.pay('hector'), feb.pay('alex'), feb.board.toCome]).toEqual([0, 0, []])
  })

  it('does the same where no tranches are set: paid whole, taken back whole', () => {
    const c = comm({ steps: null })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector', 'alex')
    c.book['SO-1'].cancelled = '2027-01-05'
    c.book['SO-2'] = { month: JAN, total: 20_000, paid: 3_000 }
    const jan = c.month(JAN)
    expect([jan.pay('hector'), jan.pay('alex')]).toEqual([600 - 330, 200 - 110])
  })

  it('never pays a month less than nothing: it takes what there is, and the rest comes off a later one', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'].cancelled = '2027-01-20'
    // January: nothing sold, nothing to take it off.
    let jan = c.month(JAN)
    expect([jan.pay('hector'), jan.of('hector')!.personalRows]).toEqual([0, []])
    expect(jan.board.toCome).toEqual([expect.objectContaining({ orderNo: 'SO-1', payeeName: 'HECTOR', whole: 0, paid: 165, left: -165, stopped: 'Cancelled in the ERP' })])
    expect(toComeTotal(jan.board.toCome)).toBe(-165)
    expect(jan.board.result.warnings).toEqual([])
    // RM 3,000 sold pays 90: all of it goes, and 75 is left.
    c.book['SO-2'] = { month: JAN, total: 3_000, paid: 3_000 }
    jan = c.month(JAN)
    expect(jan.pay('hector')).toBe(0)
    expect(jan.of('hector')!.personalRows.map(r => [r.orderNo, r.totalCommission])).toEqual([['SO-2', 90], ['SO-1', -90]])
    expect(jan.board.toCome.map(t => [t.orderNo, t.left])).toEqual([['SO-1', -75]])
    expect(c.close(JAN, 'hector')[0]).toMatchObject({ total_commission: 0, payout_parts: [{ order_no: 'SO-2', amount: 90, share: 1 }, { order_no: 'SO-1', amount: -90, share: 0, paid_before: 165 }] })
    // February has enough for the rest, once.
    c.book['SO-3'] = { month: FEB, total: 10_000, paid: 10_000 }
    expect(c.month(FEB).pay('hector')).toBe(300 - 75)
    c.close(FEB, 'hector')
    expect([c.month(MAR).pay('hector'), c.month(MAR).board.toCome]).toEqual([0, []])
    // A closed month still reads as it was closed.
    expect([c.month(JAN).pay('hector'), c.month(FEB).pay('hector')]).toEqual([0, 225])
  })

  it('comes off everything a month pays: an override, a group’s package, a balance of another order', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.book['SO-2'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'].cancelled = '2027-01-20'
    c.book['SO-2'].paid = 11_000
    expect(c.month(JAN).pay('hector')).toBe(0)
    expect(c.month(JAN).of('hector')!.personalRows.map(r => [r.orderNo, r.totalCommission])).toEqual([['SO-1', -165], ['SO-2', 165]])
  })

  it('is taken back in the month it was cancelled in, though an earlier one is still open', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'].cancelled = '2027-02-10'
    c.book['SO-2'] = { month: JAN, total: 20_000, paid: 20_000 }
    c.book['SO-3'] = { month: FEB, total: 10_000, paid: 10_000 }
    expect([c.month(JAN).pay('hector'), c.month(FEB).pay('hector')]).toEqual([600, 300 - 165])
  })

  it('pays nothing of one cancelled before anybody was closed on it', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650, cancelled: '2026-12-20' }
    expect([c.month(DEC).pay('hector'), c.month(JAN).pay('hector'), c.month(JAN).board.toCome]).toEqual([0, 0, []])
  })

  it('pays it again when the ERP has it back, before the deduction was closed or after', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.book['SO-1'].cancelled = '2027-01-20'
    c.book['SO-2'] = { month: JAN, total: 20_000, paid: 20_000 }
    expect(c.month(JAN).pay('hector')).toBe(435)
    c.book['SO-1'].cancelled = null
    expect(c.month(JAN).pay('hector')).toBe(600)
    c.book['SO-1'].cancelled = '2027-01-20'
    c.close(JAN, 'hector')
    c.book['SO-1'].cancelled = null
    const [row] = c.month(FEB).of('hector')!.personalRows
    expect(row).toMatchObject({ orderNo: 'SO-1', totalCommission: 165, payout: { from: 0, share: 0.5, paidBefore: 0 } })
    c.book['SO-1'].paid = 11_000
    expect(c.month(FEB).pay('hector')).toBe(330)
  })

  it('takes back each holder’s part of a shared one, and leaves whoever was not paid alone', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650, shares: [['may', 0.5]] }
    c.close(DEC, 'hector', 'may')
    c.book['SO-1'].cancelled = '2027-01-20'
    c.book['SO-2'] = { month: JAN, total: 20_000, paid: 20_000 }
    c.book['SO-3'] = { month: JAN, total: 20_000, paid: 20_000, staff: 'may' }
    const jan = c.month(JAN)
    expect([jan.pay('hector'), jan.pay('may')]).toEqual([600 - 82.5, 700 - 96.25])
    expect(jan.board.personalRows.filter(r => r.orderNo === 'SO-1').map(r => r.staffId)).toEqual(['hector', 'may'])
  })
})

describe('tranches of any number', () => {
  const FOUR = [{ paid: 0.15, pays: 0.25 }, { paid: 0.5, pays: 0.25 }, { paid: 0.8, pays: 0.25 }, { paid: 1, pays: 0.25 }]
  it('pays whatever opened since the last one it was paid for, over as many months as it takes', () => {
    const c = comm({ steps: FOUR })
    c.book['SO-1'] = { month: DEC, total: 10_000, paid: 1_500 }
    expect(c.month(DEC).pay('hector')).toBe(75)
    c.close(DEC, 'hector')
    c.close(JAN, 'hector') // Nothing came in.
    c.book['SO-1'].paid = 8_000
    expect(c.month(FEB).pay('hector')).toBe(150)
    c.close(FEB, 'hector')
    c.book['SO-1'].paid = 10_000
    const mar = c.month(MAR)
    expect(mar.pay('hector')).toBe(75)
    expect(mar.of('hector')!.personalRows[0].payout).toMatchObject({ from: 0.75, share: 1, paidBefore: 225 })
  })

  it('adds up to the whole commission to the sen, however it falls', () => {
    const thirds = [{ paid: 0.2, pays: 0.3333 }, { paid: 0.6, pays: 0.3333 }, { paid: 1, pays: 0.3334 }]
    for (const total of [11_000, 55_855.5, 85_594, 41_930, 0.99, 100.01, 33_333.33, 12_345.67]) {
      const c = comm({ steps: thirds })
      let paid = 0
      c.book['SO-1'] = { month: DEC, total, paid: 0 }
      for (const [period, share] of [[DEC, 0.2], [JAN, 0.6], [FEB, 1]] as const) {
        c.book['SO-1'].paid = Math.ceil(total * share * 100) / 100
        paid += c.close(period, 'hector')[0].total_commission
      }
      expect([total, Math.round(paid * 100) / 100]).toEqual([total, Math.round((total * 0.03 + Number.EPSILON) * 100) / 100])
    }
  })

  it('opens the rest when they are switched off, and takes nothing back when they are changed', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    c.settings.steps = null
    expect(c.month(JAN).pay('hector')).toBe(165)
    c.settings.steps = [{ paid: 0.15, pays: 0.2 }, { paid: 1, pays: 0.8 }]
    const jan = c.month(JAN)
    expect(jan.pay('hector')).toBe(0)
    expect(jan.board.toCome.find(t => t.component === 'own')).toMatchObject({ paid: 165, left: 165, next: { paid: 1 } })
  })
})

describe('whose it is', () => {
  it('pays each holder of a shared order their own part, at their own rate', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650, shares: [['may', 0.5]] }
    // Half of 5,500 at 3% and at 3.5%.
    expect([c.month(DEC).pay('hector'), c.month(DEC).pay('may')]).toEqual([82.5, 96.25])
    c.close(DEC, 'hector', 'may')
    c.book['SO-1'].paid = 11_000
    expect([c.month(JAN).pay('hector'), c.month(JAN).pay('may')]).toEqual([82.5, 96.25])
  })

  it('pays them the same whoever is closed first, and whatever the customer pays in between', () => {
    const c = comm()
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650, shares: [['may', 0.5]] }
    // MAY, who only shares it, is closed first: nothing of HECTOR's is settled by that.
    c.close(DEC, 'may')
    expect([c.month(DEC).pay('hector'), c.month(DEC).pay('may')]).toEqual([82.5, 96.25])
    c.book['SO-1'].paid = 11_000
    // Closed, MAY's December stands and her rest is January's; HECTOR's December, still open, takes all of his.
    expect([c.month(DEC).pay('hector'), c.month(DEC).pay('may')]).toEqual([165, 96.25])
    c.close(DEC, 'hector')
    expect([c.month(JAN).pay('hector'), c.month(JAN).pay('may')]).toEqual([0, 96.25])
    c.close(JAN, 'may')
    expect(c.month(FEB).board.toCome.filter(t => t.component === 'own')).toEqual([])
  })

  it('leaves whoever was paid whole before there were tranches as they were paid', () => {
    const c = comm({ steps: null })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650, shares: [['may', 0.5]] }
    expect(c.close(DEC, 'hector')[0].total_commission).toBe(165)
    c.settings.steps = HALVES
    // HECTOR's December is closed on all of it: MAY's part of the same order is paid as his was, and January owes nobody.
    expect([c.month(DEC).pay('hector'), c.month(DEC).pay('may')]).toEqual([165, 192.5])
    c.close(DEC, 'may')
    c.book['SO-1'].paid = 11_000
    expect([c.month(JAN).pay('hector'), c.month(JAN).pay('may'), c.month(JAN).board.toCome.filter(t => t.component === 'own')]).toEqual([0, 0, []])
  })

  it('keeps a half comm and a director’s ratio on the rest, and pays nobody on a no-commission order', () => {
    const c = comm()
    c.book.HALF = { month: DEC, total: 11_000, paid: 1_650, half: true }
    c.book.RATIO = { month: DEC, total: 11_000, paid: 1_650, ratio: 0.75 }
    c.book.NONE = { month: DEC, total: 11_000, paid: 1_650, noComm: true }
    const paid = (period: string) => Object.fromEntries(c.month(period).of('hector')!.personalRows.map(r => [r.orderNo, r.productCommission]))
    expect(paid(DEC)).toEqual({ HALF: 82.5, RATIO: 123.75, NONE: 0 })
    c.close(DEC, 'hector')
    for (const no of ['HALF', 'RATIO', 'NONE']) c.book[no].paid = 11_000
    expect(paid(JAN)).toEqual({ HALF: 82.5, RATIO: 123.75 })
  })

  it('pays nothing of a component that is switched off', () => {
    const c = comm({ scheme: { enable_override: false } })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    expect([c.month(DEC).pay('hector'), c.month(DEC).pay('alex')]).toEqual([165, 0])
    expect(c.month(DEC).board.toCome.map(t => t.component)).toEqual(['own'])
  })
})

describe('where there are no tranches', () => {
  it('pays an order whole once its own ERP says its first payment is in, as before', () => {
    const c = comm({ steps: null })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    const dec = c.month(DEC)
    expect([dec.pay('hector'), dec.pay('alex')]).toEqual([330, 110])
    // Nothing on it says tranches; the close keeps what it paid, for the ERP is followed after it.
    expect(dec.board.personalRows[0].payout).toMatchObject({ share: 1, whole: 330, next: null })
    expect(dec.board.toCome).toEqual([])
    expect(dec.input.payoutSteps).toBeUndefined()
    expect(c.close(DEC, 'hector')[0].payout_parts).toEqual([expect.objectContaining({ order_no: 'SO-1', share: 1, amount: 330 })])
    c.book['SO-1'].paid = 11_000
    expect([c.month(JAN).pay('hector'), c.month(JAN).board.toCome.filter(t => t.component === 'own')]).toEqual([0, []])
  })

  it('settles in a later month what a variation, or a smaller total, moved of an order already paid', () => {
    const c = comm({ steps: null })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    c.close(DEC, 'hector')
    // Paid once the ERP's first payment on the new total is in: until then it is listed.
    c.book['SO-1'] = { month: DEC, total: 16_000, paid: 1_650, firstIn: false }
    expect([c.month(JAN).pay('hector'), c.month(JAN).board.toCome.filter(t => t.component === 'own').map(t => [t.left, t.next?.short])]).toEqual([0, [[150, 750]]])
    c.book['SO-1'] = { month: DEC, total: 16_000, paid: 2_400 }
    expect(c.month(JAN).pay('hector')).toBe(150)
    c.book['SO-1'].total = 10_000
    c.book['SO-2'] = { month: JAN, total: 20_000, paid: 20_000 }
    expect(c.month(JAN).pay('hector')).toBe(600 - 30)
  })

  it('leaves no sen of an override’s rounding for a later month', () => {
    const c = comm({ steps: null })
    for (const [i, total] of [1_001.4, 1_001.4, 1_001.4].entries()) c.book[`SO-${i}`] = { month: DEC, total, paid: total }
    const dec = c.month(DEC)
    expect(dec.pay('alex')).toBe(30.04)
    expect(dec.of('alex')!.overridingRows.map(r => r.overrideAmount).sort()).toEqual([10.01, 10.01, 10.02])
    expect(dec.board.toCome).toEqual([])
    c.close(DEC, 'hector', 'alex')
    expect([c.month(JAN).pay('alex'), c.month(JAN).board.toCome]).toEqual([0, []])
  })

  it('leaves an order whose ERP says nothing of where it stands as it always was', () => {
    const c = comm({ steps: null })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    const { input } = c.month(DEC), [order] = input.orders
    const { payout, ...plain } = order
    expect(payout).toMatchObject({ share: 1 })
    expect(buildCommissionWorkbench({ ...input, orders: [plain] }, { people: PEOPLE }).people.map(p => [p.staffId, p.totalCommission])).toEqual(c.month(DEC).board.people.map(p => [p.staffId, p.totalCommission]))
  })

  it('reads a set nobody could have saved as none', () => {
    const c = comm({ steps: [{ paid: 0.15, pays: 0.5 }] })
    c.book['SO-1'] = { month: DEC, total: 11_000, paid: 1_650 }
    expect(c.month(DEC).pay('hector')).toBe(330)
  })
})
