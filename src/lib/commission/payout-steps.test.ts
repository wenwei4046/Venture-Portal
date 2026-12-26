import { describe, expect, it } from 'vitest'
import { carriesInto } from './carry'
import { closedParts, firstNeeds, nextStep, openShare, payoutBalances, payoutStepsOf, payoutStepsProblem, shareLabel, standingOf, wholePay, type ClosedPart, type OrderStanding, type PayoutStep, readPayoutSteps, typedPayoutSteps, payoutStepsField, typedTotal, payoutStepsLabel } from './payout-steps'

// 2026-12-26 — the user: "我可以分为 1、2、3、4 这样子，然后我设多少 percent，多少 percent 就开始 payout".

const HALVES: PayoutStep[] = [{ paid: 0.15, pays: 0.5 }, { paid: 1, pays: 0.5 }]
const FOUR: PayoutStep[] = [{ paid: 0.15, pays: 0.4 }, { paid: 0.65, pays: 0.2 }, { paid: 0.95, pays: 0 }, { paid: 1, pays: 0.4 }]

describe('the tranches as they are set', () => {
  it('takes what comes to 100%, each more than the one before', () => {
    expect(payoutStepsProblem(HALVES)).toBeNull()
    expect(payoutStepsProblem(FOUR)).toBeNull()
    expect(payoutStepsProblem([{ paid: 0, pays: 1 }])).toBeNull()
    // Thirds, as somebody types them: 33.33 · 33.33 · 33.34.
    expect(payoutStepsProblem([{ paid: 0.1, pays: 0.3333 }, { paid: 0.5, pays: 0.3333 }, { paid: 1, pays: 0.3334 }])).toBeNull()
  })

  it('says what is wrong in words', () => {
    expect(payoutStepsProblem([])).toBe('Fill in at least one tranche, or switch it off')
    expect(payoutStepsProblem([{ paid: 0.15, pays: 0.5 }, { paid: 1, pays: 0.4 }])).toBe('The commission paid out adds up to 90%. It must come to 100%')
    expect(payoutStepsProblem([{ paid: 0.15, pays: 0.5 }, { paid: 0.5, pays: 0 }, { paid: 0.3, pays: 0.5 }]))
      .toBe('Tranche 3 asks for no more than the one before it')
    expect(payoutStepsProblem([{ paid: 1.2, pays: 1 }])).toBe('Tranche 1: both figures are 0 to 100%')
    expect(payoutStepsProblem([{ paid: NaN, pays: 1 }])).toBe('Tranche 1: both figures are 0 to 100%')
    expect(payoutStepsProblem(Array.from({ length: 13 }, (_, i) => ({ paid: i / 100, pays: 0 })))).toBe('At most 12 tranches')
  })

  it('reads the database’s back, and nothing that could not have been saved', () => {
    expect(payoutStepsOf([{ paid: 0.15, pays: 0.5 }, { paid: 1, pays: 0.5 }])).toEqual(HALVES)
    expect(payoutStepsOf([{ paid: '0.15', pays: '0.5' }, { paid: '1', pays: '0.5' }])).toEqual(HALVES)
    for (const bad of [null, undefined, [], {}, 'x', [{ paid: 0.15 }], [{ paid: 0.15, pays: 0.5 }], [null]]) expect(payoutStepsOf(bad)).toBeNull()
  })
})

describe('how much of an order’s commission is open', () => {
  it('opens a tranche once the customer has paid that much of the order', () => {
    expect([0, 1000, 1650, 10_999, 11_000].map(paid => openShare(HALVES, 11_000, paid))).toEqual([0, 0, 0.5, 0.5, 1])
    expect([1650, 7150, 10_450, 11_000].map(paid => openShare(FOUR, 11_000, paid))).toEqual([0.4, 0.6, 0.6, 1])
  })

  it('takes money short by under a ringgit, as the ERP does, and never none at all', () => {
    // 15% of RM 85,594 is RM 12,839.10.
    expect([12_838.1, 12_838.11, 12_839].map(paid => openShare(HALVES, 85_594, paid))).toEqual([0, 0.5, 0.5])
    expect(openShare(HALVES, 5, 0)).toBe(0)
    expect(openShare([{ paid: 0, pays: 0.2 }, { paid: 1, pays: 0.8 }], 11_000, 0)).toBe(0.2)
  })

  it('waits for nothing on an order of nothing, or a credit', () => {
    expect(openShare(HALVES, 0, 0)).toBe(1)
    expect(openShare(HALVES, -500, 0)).toBe(1)
    expect(nextStep(HALVES, 0, 0)).toBeNull()
  })

  it('says what it waits for next, passing over a tranche that pays nothing', () => {
    expect(nextStep(HALVES, 11_000, 0)).toEqual({ paid: 0.15, needed: 1650, short: 1650, pays: 0.5 })
    expect(nextStep(FOUR, 11_000, 8000)).toEqual({ paid: 1, needed: 11_000, short: 3000, pays: 0.4 })
    expect(nextStep(HALVES, 11_000, 11_000)).toBeNull()
    expect(firstNeeds(HALVES, 85_594)).toBe(12_839.1)
    // Half a sen goes up, as the database rounds it: 8,378.325.
    expect(firstNeeds(HALVES, 55_855.5)).toBe(8378.33)
    expect(firstNeeds([{ paid: 0.1, pays: 0 }, { paid: 0.5, pays: 1 }], 11_000)).toBe(5500)
  })

  it('writes a share as people do', () => {
    expect([0.15, 1, 0.3333, 0].map(shareLabel)).toEqual(['15%', '100%', '33.33%', '0%'])
  })
})

describe('what is kept and read back', () => {
  it('reads where an order stands', () => {
    expect(standingOf({ total: 11000, collected: '1650.00', stopped: null })).toEqual({ total: 11_000, collected: 1650, firstDue: null, firstIn: true, stopped: null, cancelledOn: null })
    expect(standingOf({ total: 11000, collected: 0, stopped: 'On hold in the ERP', cancelled_on: null })).toEqual({ total: 11_000, collected: 0, firstDue: null, firstIn: true, stopped: 'On hold in the ERP', cancelledOn: null })
    expect(standingOf({ total: 11000, collected: 0, first_due: '1650.00', first_in: false, stopped: null })).toMatchObject({ firstDue: 1650, firstIn: false })
    expect(standingOf({ total: 11000, collected: 0, stopped: 'Cancelled in the ERP', cancelled_on: '2027-02-10' })).toMatchObject({ stopped: 'Cancelled in the ERP', cancelledOn: '2027-02-10' })
    expect(standingOf({ total: 11000, collected: 0, stopped: null, cancelled_on: 'yes' })).toMatchObject({ cancelledOn: null })
    for (const bad of [null, undefined, 'x', {}, { total: 'x', collected: 0 }]) expect(standingOf(bad)).toBeNull()
  })

  it('reads the parts of a close with whose and when', () => {
    expect(closedParts([{ staff_id: 'hector', period_month: '2026-12-01', payout_parts: [{ order_no: 'TC-1', seller_id: 'hector', component: 'own', amount: '165.00' }, { order_no: '' }] },
      { staff_id: 'old', period_month: '2026-11-01' }])).toEqual([expect.objectContaining({ staffId: 'hector', periodMonth: '2026-12-01', order_no: 'TC-1', component: 'own', amount: 165, brand: null })])
  })
})

// ─── The balance ────────────────────────────────────────────────────────────

const DEC = '2026-12-01', JAN = '2027-01-01', FEB = '2027-02-01', MAR = '2027-03-01'
/** HECTOR's order of RM 11,000 at 3%, half of its RM 330 paid in December; ADA overrides him by 0.5%. */
const part = (over: Partial<ClosedPart> = {}): ClosedPart => ({
  staffId: 'hector', periodMonth: DEC, order_id: 'o1', order_no: 'TC-1', order_date: '2026-12-01', sale_month: DEC, component: 'own', seller_id: 'hector', brand: 'THE CONTS',
  total: 11_000, basis: 11_000, rate: 0.03, factor: 1, share: 0.5, amount: 165, paid_before: 0, ...over,
})
const over = (o: Partial<ClosedPart> = {}) => part({ staffId: 'ada', component: 'override', rate: 0.005, amount: 27.5, ...o })
const stands = (standing: Partial<OrderStanding> = {}) => new Map([['TC-1', { total: 11_000, collected: 11_000, firstDue: 1650, firstIn: true, stopped: null, cancelledOn: null, ...standing }]])
const closedIn = (...months: [string, string][]) => ({ closes: months.map(([staffId, periodMonth]) => ({ staffId, periodMonth })), appliedRuns: [] })
const month = (period: string, parts: ClosedPart[], standings = stands(), steps: PayoutStep[] | null = HALVES, closes = closedIn(...parts.map((p): [string, string] => [p.staffId, p.periodMonth]))) =>
  payoutBalances({ period, parts, standings, steps, paysHere: carriesInto(period, closes) })

describe('the balance of an order begun in an earlier month', () => {
  it('pays what is open now less what was paid, at the rate it began with', () => {
    const { due, waiting } = month(JAN, [part(), over()])
    expect(waiting).toEqual([])
    expect(due.map(b => [b.payeeStaffId, b.component, b.shareFrom, b.shareTo, b.whole, b.paidBefore, b.amount])).toEqual([
      ['ada', 'override', 0.5, 1, 55, 27.5, 27.5], ['hector', 'own', 0.5, 1, 330, 165, 165]])
  })

  it('waits, and says for what, while the next tranche is not in', () => {
    const { due, waiting } = month(JAN, [part()], stands({ collected: 5000 }))
    expect(due).toEqual([])
    expect(waiting).toEqual([expect.objectContaining({ orderNo: 'TC-1', whole: 330, paidBefore: 165, stopped: null, next: { paid: 1, needed: 11_000, short: 6000, pays: 0.5 } })])
  })

  it('is one month’s to pay: the first still open for that person', () => {
    // January is closed for HECTOR and paid nothing (the money was not in): February pays it, and January says nothing of it.
    const closes = closedIn(['hector', DEC], ['hector', JAN])
    expect(month(JAN, [part()], stands(), HALVES, closes).due).toEqual([])
    expect(month(FEB, [part()], stands(), HALVES, closes).due).toHaveLength(1)
    expect(month(MAR, [part()], stands(), HALVES, closes)).toEqual({ due: [], waiting: [] })
    // December itself holds the first part: no balance of its own.
    expect(month(DEC, [part()])).toEqual({ due: [], waiting: [] })
  })

  it('keeps what a closed month paid, whatever came in since', () => {
    const FOUR_WAYS = [{ paid: 0.15, pays: 0.25 }, { paid: 0.5, pays: 0.25 }, { paid: 0.9, pays: 0.25 }, { paid: 1, pays: 0.25 }]
    const parts = [part({ share: 0.25, amount: 82.5 }), part({ periodMonth: JAN, share: 0.5, amount: 82.5, paid_before: 82.5 })]
    expect(month(JAN, parts, stands(), FOUR_WAYS).due).toEqual([expect.objectContaining({ shareFrom: 0.25, shareTo: 0.5, paidBefore: 82.5, amount: 82.5, whole: 330 })])
    expect(month(FEB, parts, stands(), FOUR_WAYS).due).toEqual([expect.objectContaining({ shareFrom: 0.5, shareTo: 1, paidBefore: 165, amount: 165 })])
  })

  it('says nothing more of an order paid out in full', () => {
    const paid = [part(), part({ periodMonth: JAN, share: 1, amount: 165, paid_before: 165 })]
    expect(month(FEB, paid)).toEqual({ due: [], waiting: [] })
  })

  it('follows the total: a variation is settled by the next tranche', () => {
    // + RM 5,000 before the last payment: 3% × 16,000 = 480, less the 165.
    expect(month(JAN, [part()], stands({ total: 16_000, collected: 16_000 })).due[0]).toMatchObject({ total: 16_000, basis: 16_000, whole: 480, amount: 315 })
    // The same money is a smaller part of a bigger order: what was paid stands, nothing more until its tranche is in.
    expect(month(JAN, [part()], stands({ total: 16_000, collected: 1650 })))
      .toEqual({ due: [], waiting: [expect.objectContaining({ whole: 480, paidBefore: 165, next: { paid: 0.15, needed: 2400, short: 750, pays: 0.5 } })] })
    // A variation after everything was paid: its commission once it is paid too.
    const paid = [part(), part({ periodMonth: JAN, share: 1, amount: 165, paid_before: 165 })]
    expect(month(FEB, paid, stands({ total: 12_000, collected: 11_000 })).due).toEqual([])
    expect(month(FEB, paid, stands({ total: 12_000, collected: 12_000 })).due[0]).toMatchObject({ whole: 360, paidBefore: 330, amount: 30, shareFrom: 1, shareTo: 1 })
  })

  it('takes back what a smaller order was overpaid', () => {
    // Down to RM 4,000 and paid: 3% is RM 120, RM 165 was paid.
    expect(month(JAN, [part()], stands({ total: 4000, collected: 4000 })).due[0]).toMatchObject({ whole: 120, amount: -45 })
  })

  it('pays nothing while its ERP has stopped it, or it left Comm Cal', () => {
    expect(month(JAN, [part()], stands({ stopped: 'On hold in the ERP' }))).toEqual({ due: [], waiting: [expect.objectContaining({ stopped: 'On hold in the ERP' })] })
    expect(month(JAN, [part()], new Map())).toEqual({ due: [], waiting: [expect.objectContaining({ stopped: 'No longer on Comm Cal', whole: 330 })] })
  })

  it('opens all of the rest when the tranches are switched off', () => {
    expect(month(JAN, [part()], stands({ collected: 1650 }), null).due[0]).toMatchObject({ shareTo: 1, amount: 165, next: null })
  })

  it('keeps two people’s apart: whoever was closed before the tranche opened is paid theirs in their next month', () => {
    const parts = [part(), over(), part({ periodMonth: JAN, share: 1, amount: 165, paid_before: 165 })]
    // ADA's January was closed before the last payment came in; HECTOR's after.
    const closes = closedIn(['hector', DEC], ['hector', JAN], ['ada', DEC], ['ada', JAN])
    expect(month(FEB, parts, stands(), HALVES, closes).due.map(b => [b.payeeStaffId, b.amount])).toEqual([['ada', 27.5]])
  })

  it('pays a holder’s part of a shared order, after half comm or a director’s ratio', () => {
    const half = part({ basis: 5500, factor: 0.5, amount: round(wholePay(5500, 0.03, 0.5) / 2) })
    expect(month(JAN, [half], stands({ total: 22_000, collected: 22_000 })).due[0]).toMatchObject({ basis: 11_000, whole: 165, paidBefore: 41.25, amount: 123.75 })
  })

  it('pays out to the sen over any number of tranches', () => {
    // 3.5% of RM 55,855.50 is RM 1,954.94 (1,954.9425): thirds of it, and the last takes what is left.
    const steps = [{ paid: 0.1, pays: 0.3333 }, { paid: 0.5, pays: 0.3333 }, { paid: 1, pays: 0.3334 }], total = 55_855.5
    const terms = { total, basis: total, rate: 0.035 }
    const parts = [part({ ...terms, share: 0.3333, amount: 651.58 })]
    const second = month(JAN, parts, stands({ total, collected: total / 2 }), steps).due[0]
    const third = month(FEB, [...parts, part({ ...terms, periodMonth: JAN, share: second.shareTo, amount: second.amount, paid_before: 651.58 })], stands({ total, collected: total }), steps).due[0]
    expect(round(651.58 + second.amount + third.amount)).toBe(1954.94)
  })
})

// 2026-12-26 — the user, asked whether what was paid on an order the ERP cancels should come back by itself: "need auto deduct".
describe('an order its ERP cancelled', () => {
  const cancelled = (on: string, standing: Partial<OrderStanding> = {}) => stands({ collected: 1650, stopped: 'Cancelled in the ERP', cancelledOn: on, ...standing })

  it('takes back all that was paid on it, from each person their own', () => {
    const { due, waiting } = month(JAN, [part(), over()], cancelled('2027-01-20'))
    expect(waiting).toEqual([])
    expect(due.map(b => [b.payeeStaffId, b.amount, b.paidBefore, b.shareFrom, b.shareTo, b.whole, b.stopped])).toEqual([
      ['ada', -27.5, 27.5, 0.5, 0, 0, 'Cancelled in the ERP'], ['hector', -165, 165, 0.5, 0, 0, 'Cancelled in the ERP']])
    // With no tranches the same: what was paid whole comes back whole.
    expect(month(JAN, [part({ share: 1, amount: 330 })], cancelled('2027-01-20'), null).due[0]).toMatchObject({ amount: -330 })
  })

  it('does it in the month it was cancelled in, never in an earlier one still open', () => {
    // Cancelled in February while January is still being closed: January is not touched, and February does not wait for it.
    const feb = cancelled('2027-02-10')
    expect(month(JAN, [part()], feb)).toEqual({ due: [], waiting: [] })
    expect(month(FEB, [part()], feb).due.map(b => b.amount)).toEqual([-165])
    expect(month(MAR, [part()], feb)).toEqual({ due: [], waiting: [] })
    // February closed before it was seen: the first month after it still open for them.
    const closes = closedIn(['hector', DEC], ['hector', JAN], ['hector', FEB])
    expect(month(FEB, [part()], feb, HALVES, closes).due).toEqual([])
    expect(month(MAR, [part()], feb, HALVES, closes).due.map(b => b.amount)).toEqual([-165])
    // In the month that paid it, after that was closed: the next.
    expect(month(JAN, [part()], cancelled('2026-12-30')).due.map(b => b.amount)).toEqual([-165])
  })

  it('leaves to a later month what a month could not take back, and stops at nothing', () => {
    const some = [part(), part({ periodMonth: JAN, share: 0, amount: -100, paid_before: 165 })]
    expect(month(FEB, some, cancelled('2027-01-20')).due[0]).toMatchObject({ amount: -65, paidBefore: 65, shareFrom: 0, shareTo: 0 })
    expect(month(JAN, some, cancelled('2027-01-20')).due).toEqual([expect.objectContaining({ amount: -100, paidBefore: 165, whole: 0, settled: true })])
    const all = [part(), part({ periodMonth: JAN, share: 0, amount: -165, paid_before: 165 })]
    expect(month(FEB, all, cancelled('2027-01-20'))).toEqual({ due: [], waiting: [] })
  })

  it('pays it again once the ERP has it back, of its size again too', () => {
    // The ERP may empty an order it cancels: what it was before says what is theirs of it.
    const back = [part(), part({ periodMonth: JAN, share: 0, amount: -165, paid_before: 165, total: 0, basis: 0 })]
    expect(month(FEB, back, stands({ collected: 1650 })).due[0]).toMatchObject({ amount: 165, whole: 330, shareFrom: 0, shareTo: 0.5, stopped: null })
    expect(month(FEB, back, stands({ total: 22_000, collected: 22_000 })).due[0]).toMatchObject({ amount: 660, basis: 22_000 })
  })

  it('is not one on hold: nothing more is paid, and nothing comes back', () => {
    expect(month(JAN, [part()], stands({ stopped: 'On hold in the ERP' })).due).toEqual([])
  })
})

describe('an order paid whole, where no tranches are set', () => {
  const whole = part({ share: 1, amount: 330 })
  it('pays what a variation adds once the ERP’s own first payment is in, as the order did', () => {
    const grown = { total: 16_000, collected: 1650, firstDue: 2400 }
    expect(month(JAN, [whole], stands({ ...grown, firstIn: false }), null)).toEqual({ due: [], waiting: [expect.objectContaining({ whole: 480, paidBefore: 330, stopped: null, next: { paid: 0.15, needed: 2400, short: 750, pays: 1 } })] })
    expect(month(JAN, [whole], stands({ ...grown, collected: 2400 }), null).due[0]).toMatchObject({ amount: 150, shareFrom: 1, shareTo: 1 })
    // No terms there: nobody knows what it waits for.
    expect(month(JAN, [whole], stands({ ...grown, firstDue: null, firstIn: false }), null).waiting[0]).toMatchObject({ next: null })
  })
  it('takes back what a smaller total overpaid, whatever is in', () => {
    expect(month(JAN, [whole], stands({ total: 10_000, collected: 0, firstIn: false }), null).due[0]).toMatchObject({ amount: -30 })
  })
})

describe('a sen of rounding', () => {
  it('is nobody’s pay while nothing of the order moved', () => {
    // An override is one figure over a month's orders, shared out among them: one of them may be a sen off its own rounding.
    const off = over({ share: 1, amount: 54.99 })
    expect(month(JAN, [off])).toEqual({ due: [], waiting: [] })
    expect(month(JAN, [off], stands(), null)).toEqual({ due: [], waiting: [] })
    // It is put right with the next payment.
    expect(month(JAN, [over({ amount: 27.49 })]).due[0]).toMatchObject({ amount: 27.51 })
  })
})

function round(n: number) { return Math.round(n * 100) / 100 }

describe('the rows as Rules has them typed', () => {
  const rows = (...typed: Array<[string, string]>) => typed.map(([payment, pays]) => ({ payment, pays }))
  // The user's own, typed as the ERP's payment terms are, and refused by a column that asked for 15 · 65 · 95 · 100:
  // "it should be 0 , but i cant save".
  it('takes each payment on its own, one that pays nothing out too', () => {
    const terms = rows(['15', '50'], ['50', '0'], ['30', '0'], ['5', '50'])
    const steps = [{ paid: 0.15, pays: 0.5 }, { paid: 0.65, pays: 0 }, { paid: 0.95, pays: 0 }, { paid: 1, pays: 0.5 }]
    expect(readPayoutSteps(terms)).toEqual({ steps })
    expect([typedTotal(terms, 'payment'), typedTotal(terms, 'pays')]).toEqual([100, 100])
    expect(typedPayoutSteps(steps)).toEqual(terms)
    // Half at the first payment, half once all of it is in; nothing in between.
    expect([1_600, 1_650, 7_150, 10_450, 10_998, 11_000].map(paid => openShare(steps, 11_000, paid))).toEqual([0, 0.5, 0.5, 0.5, 0.5, 1])
  })
  // "一开始是 15% of revenue。比如 revenue 是 100 千，15% of 100 千是 15 千。然后第二个 50% 不是 top up 50%，而是给多 50% of 100 千 …
  // 第一个窗 50% · 第二个窗 20% · 第三个窗 0 · 最后一个窗 30%".
  it('is a share of the whole order and of its whole commission, each time', () => {
    const read = readPayoutSteps(rows(['15', '50'], ['50', '20'], ['30', '0'], ['5', '30']))
    const steps = 'steps' in read ? read.steps : []
    // RM 100,000 at 3% is RM 3,000 of commission: RM 1,500 with the first RM 15,000, RM 600 with the next RM 50,000, RM 900 at the end.
    const out = [15_000, 65_000, 95_000, 100_000].map(paid => openShare(steps, 100_000, paid) * 3_000)
    expect(out.map((sum, i) => Math.round(sum - (out[i - 1] ?? 0)))).toEqual([1_500, 600, 0, 900])
    expect(openShare(steps, 100_000, 50_000)).toBe(0.5)
  })
  it('leaves out the ones nobody filled in, and keeps the hundredths', () => {
    expect(readPayoutSteps(rows(['15', '33.33'], ['', ''], [' 85 ', '66.67']))).toEqual({ steps: [{ paid: 0.15, pays: 0.3333 }, { paid: 1, pays: 0.6667 }] })
    expect(readPayoutSteps(rows(['33.33', '0'], ['33.33', '0'], ['33.34', '100']))).toEqual({ steps: [{ paid: 0.3333, pays: 0 }, { paid: 0.6666, pays: 0 }, { paid: 1, pays: 1 }] })
    // Part of the order may be enough for all of its commission, and none of it for some.
    expect(readPayoutSteps(rows(['30', '100']))).toEqual({ steps: [{ paid: 0.3, pays: 1 }] })
    expect(readPayoutSteps(rows(['0', '20'], ['100', '80']))).toEqual({ steps: [{ paid: 0, pays: 0.2 }, { paid: 1, pays: 0.8 }] })
  })
  it('calls a row by its place on the page', () => {
    expect(readPayoutSteps(rows(['', ''], ['30', '']))).toEqual({ problem: 'Tranche 2: fill in both figures' })
    expect(readPayoutSteps(rows(['50', '50'], ['', ''], ['0', '50']))).toEqual({ problem: 'Tranche 3: the customer pays nothing with it. Type its share of the order, or remove it' })
    // Typed added up already.
    expect(readPayoutSteps(rows(['15', '50'], ['65', '0'], ['95', '0'], ['100', '50']))).toEqual({ problem: 'What the customer pays adds up to 275% of the order. It cannot be more than 100%' })
    expect(readPayoutSteps(rows(['50', 'x']))).toEqual({ problem: 'Tranche 1: both figures are 0 to 100%' })
    expect(readPayoutSteps(rows(['', '']))).toEqual({ problem: 'Fill in at least one tranche, or switch it off' })
  })
  it('go back to the page as they were typed, and add up as they go', () => {
    expect(typedPayoutSteps(HALVES)).toEqual(rows(['15', '50'], ['85', '50']))
    for (const steps of [HALVES, FOUR]) expect(readPayoutSteps(typedPayoutSteps(steps))).toEqual({ steps })
    expect([typedTotal(rows(['15', '33.33'], ['', ''], ['85', '66.67']), 'pays'), typedTotal(rows(['', ''], ['', '']), 'pays')]).toEqual([100, null])
    expect(payoutStepsLabel(HALVES)).toBe('15% paid → 50%, 100% paid → 50%')
  })
  it('are never read from a page that still sends them added up', () => {
    expect(payoutStepsField(JSON.stringify(rows(['15', '50'], ['85', '50'])))).toEqual(HALVES)
    // 15 and 85 from it were 15% and 85%, not 15% and all of it.
    expect(() => payoutStepsField(JSON.stringify([{ paid: '15', pays: '50' }, { paid: '85', pays: '50' }]))).toThrow('Refresh the page and try again')
  })
})
