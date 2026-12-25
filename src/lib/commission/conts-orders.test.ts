import { describe, expect, it } from 'vitest'
import { claimHalves, claimStage, contsByMonth, contsOverviewFrom, contsTotals, firstWaitsFor, lastWaitsFor, percent, syncLate, unanswered, type ContsClaim, type ContsOrder } from './conts-orders'

const terms = (first: Partial<{ amount: number; paid: number; waiting: number }> = {}, received = 0) => ({ count: 4, received, first: { label: '1ST PAYMENT', amount: 30000, paid: 0, waiting: 0, ...first } })
const order = (over: Partial<ContsOrder> = {}): ContsOrder => ({
  docNo: 'SO-1', date: '2026-10-08', status: 'CONFIRMED', customer: 'MR LIM', project: '', salesperson: 'ADA', total: 100000, paid: 0, balance: 100000, batches: terms(), firstPaidOn: null, fullyPaidOn: null,
  state: 'written', note: null, companyGuessed: false, orderId: 'b1', month: '2026-10-01', counts: true, takenOut: false, claimed: 0, whole: 10000, first: 5000, open: 0, part: null, ...over,
})
const claim = (on: string, lines: Array<[string, 'first' | 'balance' | 'full' | 'back', number]>, over: Partial<ContsClaim> = {}): ContsClaim => ({
  id: on, on, invoiceNo: `INV-${on}`, note: null, total: 0, byName: 'HR', cancelledAt: null, cancelledByName: null, lines: lines.map(([docNo, part, amount]) => ({ docNo, part, amount, sales: 100000, billPct: 0.1 })), ...over,
})

// The user's own rule (2026-12-25): 10% of the total sales, in two parts: half once the first payment is in, the balance once the last is.
const FIRST_IN = order({ docNo: 'A', paid: 30000, balance: 70000, firstPaidOn: '2026-10-09', open: 5000, part: 'first' })
const CLAIMED_ONCE = order({ docNo: 'B', paid: 30000, balance: 70000, firstPaidOn: '2026-10-09', claimed: 5000 })
const LAST_IN = order({ docNo: 'C', paid: 100000, balance: 0, firstPaidOn: '2026-10-09', fullyPaidOn: '2026-11-20', claimed: 5000, open: 5000, part: 'balance', month: '2026-11-01' })
const DONE = order({ docNo: 'D', paid: 100000, balance: 0, claimed: 10000 })
const CANCELLED = order({ docNo: 'E', counts: false, state: 'out', claimed: 5000, open: -5000, part: 'back' })
const NOTHING_YET = order({ docNo: 'F' })
const ALL = [FIRST_IN, CLAIMED_ONCE, LAST_IN, DONE, CANCELLED, NOTHING_YET]

describe('what the page adds up', () => {
  it('counts the orders that count, and what is due, given back and still to come', () => {
    expect(contsTotals(ALL)).toEqual({ orders: 5, sales: 500000, collected: 260000, share: 50000, claimed: 25000, due: 10000, dueOrders: 2, back: -5000, backOrders: 1, later: 20000, noTerms: 0 })
    expect(contsTotals([])).toEqual({ orders: 0, sales: 0, collected: 0, share: 0, claimed: 0, due: 0, dueOrders: 0, back: 0, backOrders: 0, later: 0, noTerms: 0 })
  })
  it('and those nobody set payment terms for: not one that is paid in full, claimed, or out', () => {
    const none = { batches: null }
    expect(contsTotals([order(none), order({ ...none, paid: 5000 }), order({ ...none, open: 10000, part: 'full' }), order({ ...none, claimed: 5000 }), order({ ...none, counts: false }), order()]).noTerms).toBe(2)
  })
  it('to the sen', () => {
    expect(contsTotals([order({ total: 0.1 }), order({ total: 0.2 })]).sales).toBe(0.3)
  })
  it('by the month each bill sits in; a cancelled order is in none', () => {
    const months = contsByMonth(ALL)
    expect([...months.keys()].sort()).toEqual(['2026-10-01', '2026-11-01'])
    expect([months.get('2026-10-01')!.sales, months.get('2026-11-01')!.sales]).toEqual([400000, 100000])
  })
  it('says where each order stands', () => {
    expect(ALL.map(claimStage)).toEqual(['due', 'waiting', 'due', 'claimed', 'back', 'waiting'])
    expect(claimStage(order({ counts: false, state: 'out' }))).toBeNull()
  })
  // The user, 2026-12-26: "the frist follow by erp batch payment only consider". Whether it is in is the ERP's word; this only says why not.
  it('says why the first payment is not to be claimed yet', () => {
    expect([terms(), terms({ paid: 12000 }), terms({ waiting: 5000 }), terms({ paid: 12000, waiting: 18000 }), terms({ waiting: 29999.5 }), null].map(batches => firstWaitsFor(order({ batches }))))
      .toEqual(['Not paid yet', 'Part paid', 'Part paid', 'Finance to confirm', 'Finance to confirm', 'No payment terms'])
  })
  it('and the last: how many of its payments are in', () => {
    expect([lastWaitsFor(order({ batches: terms({ paid: 30000 }, 2) })), lastWaitsFor(order({ batches: null }))]).toEqual(['2 of 4 paid', 'Not paid in full'])
  })
  it('reads a share as it is written', () => { expect([percent(0.1), percent(0.125), percent(0.5), percent(1)]).toEqual(['10%', '12.5%', '50%', '100%']) })
})

describe('an order’s two parts', () => {
  it('nothing paid: both wait', () => {
    expect(claimHalves(NOTHING_YET, [])).toEqual({ first: { amount: 5000, state: 'waiting', on: null, invoiceNo: null }, last: { amount: 5000, state: 'waiting', on: null, invoiceNo: null } })
  })
  it('the first payment in: the first half, from its day', () => {
    expect(claimHalves(FIRST_IN, [])).toMatchObject({ first: { amount: 5000, state: 'due', on: '2026-10-09' }, last: { amount: 5000, state: 'waiting' } })
  })
  it('claimed once, then paid off: the balance, a variation in it', () => {
    const grown = { ...LAST_IN, total: 120000, whole: 12000, first: 6000, open: 7000 }
    expect(claimHalves(grown, [claim('2026-10-31', [['C', 'first', 5000], ['A', 'first', 1]])])).toEqual({
      first: { amount: 5000, state: 'claimed', on: '2026-10-31', invoiceNo: 'INV-2026-10-31' }, last: { amount: 7000, state: 'due', on: '2026-11-20', invoiceNo: null } })
  })
  it('both claimed, in two claims or in one', () => {
    expect(claimHalves(DONE, [claim('2026-11-30', [['D', 'balance', 5000]]), claim('2026-10-31', [['D', 'first', 5000]])])).toMatchObject({ first: { state: 'claimed', on: '2026-10-31' }, last: { amount: 5000, state: 'claimed', on: '2026-11-30' } })
    expect(claimHalves(DONE, [claim('2026-11-30', [['D', 'full', 10000]])])).toMatchObject({ first: { amount: 5000, state: 'claimed', on: '2026-11-30' }, last: { amount: 5000, state: 'claimed', on: '2026-11-30' } })
  })
  it('claimed in full, then a variation paid too: the rest is what the next claim records', () => {
    const more = order({ docNo: 'D', total: 120000, paid: 120000, balance: 0, whole: 12000, first: 6000, claimed: 10000, open: 2000, part: 'balance' })
    expect(claimHalves(more, [claim('2026-10-31', [['D', 'full', 10000]])])).toMatchObject({ first: { amount: 10000, state: 'claimed', on: '2026-10-31' }, last: { amount: 2000, state: 'due' } })
  })
  it('on hold after its first claim: it waits, nothing due and nothing back', () => {
    const held = order({ docNo: 'B', counts: false, state: 'out', note: 'On hold in the ERP', paid: 30000, claimed: 5000 })
    expect([claimStage(held), claimHalves(held, [claim('2026-10-31', [['B', 'first', 5000]])])]).toMatchObject(['waiting', { first: { amount: 5000, state: 'claimed' }, last: { amount: 5000, state: 'waiting' } }])
  })
  it('its total went down after the first claim: the last part is what was given back', () => {
    const less = order({ docNo: 'C', total: 40000, paid: 40000, balance: 0, whole: 4000, first: 2000, claimed: 4000 })
    expect(claimHalves(less, [claim('2026-10-31', [['C', 'first', 5000]]), claim('2026-12-31', [['C', 'back', -1000]])])).toMatchObject({ first: { amount: 5000, state: 'claimed', on: '2026-10-31' }, last: { amount: -1000, state: 'claimed', on: '2026-12-31' } })
  })
  it('a claim taken back, or given back, leaves nothing claimed', () => {
    expect(claimHalves(FIRST_IN, [claim('2026-10-31', [['A', 'first', 5000]], { cancelledAt: '2026-11-01T00:00:00Z' })]).first.state).toBe('due')
    expect(claimHalves(FIRST_IN, [claim('2026-10-31', [['A', 'first', 5000]]), claim('2026-11-30', [['A', 'back', -5000]])]).first).toMatchObject({ state: 'due', amount: 5000 })
  })
})

it('a sync is late half an hour on, or when none has gone through', () => {
  const sync = { running: false, finishedAt: '2026-12-25T10:00:00Z', failedAt: null, error: null, orders: 1, unnamed: 0 }, at = (t: string) => new Date(t).getTime()
  expect([syncLate(sync, at('2026-12-25T10:20:00Z')), syncLate(sync, at('2026-12-25T10:31:00Z')), syncLate({ ...sync, finishedAt: null }, at('2026-12-25T10:00:00Z'))]).toEqual([false, true, true])
})
it('asks about somebody who sells there and has no answer', () => {
  const p = (over = {}) => ({ erpId: 'x', name: 'X', active: true, orders: 2, staffId: null, staffName: null, matchedBy: null, notOurs: false, decidedByName: null, ...over })
  expect(unanswered([p({ erpId: 'ask' }), p({ staffId: 's' }), p({ notOurs: true }), p({ orders: 0 })]).map(x => x.erpId)).toEqual(['ask'])
})
it('is null for a sub-department this ERP does not feed', () => { expect([contsOverviewFrom(null), contsOverviewFrom({}), contsOverviewFrom('x')]).toEqual([null, null, null]) })
