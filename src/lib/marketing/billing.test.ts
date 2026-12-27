import { describe, expect, it } from 'vitest'
import {
  amountLocked, billEditOf, billOf, billPartyLines, billPatch, billProblems, canStop, clientBillFromRow, EMPTY_ADDR, monthKey, monthLabel, projectBillFromRow, projectBillWords, shiftMonth,
} from './billing'

// 2026-10-24 — ②b-2b, billing drafts (the user's answers 43–48, 50, 51): the product page's card, an outside client's billing
// details as their forms edit them. The month and its lines: bill-book.test.ts. The database's side is
// tests/member-sql/validate-marketing-billing.mjs.

const ADDR = { line1: 'No 8, Jalan Kenari 5', line2: '', postcode: '47100', city: 'Puchong', state: 'Selangor', country: 'Malaysia' }
it('a month in words, in an address, back and on', () => {
  expect([monthLabel('2026-09-01'), monthKey('2026-09-01'), shiftMonth('2026-01-01', -1), shiftMonth('2026-12-01', 1)]).toEqual(['Sep 2026', '2026-09', '2025-12-01', '2027-01-01'])
})
it('an outside client’s details as lines', () => {
  expect(billPartyLines({ name: 'Blue Van Trading', address: ADDR, phone: '03-8888 1234', email: null })).toEqual(['Blue Van Trading', 'No 8, Jalan Kenari 5', '47100 Puchong', 'Selangor, Malaysia', '03-8888 1234'])
  expect(billPartyLines(null)).toEqual([])
})

describe('a product project’s billing card', () => {
  const none = { amount: 500, from: null, until: null, confirmed: 0, last: null }

  it('reads its billing (the manager’s), and nothing for anybody else', () => {
    expect(projectBillFromRow({ amount: '450.50', from: '2026-08-01', until: null, confirmed: 2, last: '2026-09-01' }))
      .toEqual({ amount: 450.5, from: '2026-08-01', until: null, confirmed: 2, last: '2026-09-01' })
    expect(projectBillFromRow(null)).toBeNull()
  })

  it('says when it is billed', () => {
    expect([
      projectBillWords('one', none, 'active'),
      projectBillWords('one', none, 'done'),
      projectBillWords('one', { ...none, confirmed: 1, last: '2026-10-01' }, 'done'),
      projectBillWords('recurring', none, 'minutes'),
      projectBillWords('recurring', { ...none, from: '2026-08-01' }, 'active'),
      projectBillWords('recurring', { ...none, from: '2026-08-01', confirmed: 2, last: '2026-09-01' }, 'active'),
      projectBillWords('recurring', { ...none, from: '2026-08-01', until: '2026-10-01' }, 'done'),
      // Paused (②b-2g): billed all the same (answer 51).
      projectBillWords('recurring', { ...none, from: '2026-08-01', confirmed: 2, last: '2026-09-01' }, 'paused'),
      projectBillWords('recurring', { ...none, from: '2026-08-01', until: '2026-10-01' }, 'paused'),
    ]).toEqual([
      'Billed once it is done', 'Done · to submit on Billing', 'Billed once done · submitted for Oct 2026',
      'Monthly · from the month its work starts', 'Monthly · from Aug 2026', 'Monthly · from Aug 2026 · submitted to Sep 2026',
      'Stopped · Aug 2026 – Oct 2026',
      'Monthly · from Aug 2026 · paused, still billed · submitted to Sep 2026', 'Stopped · Aug 2026 – Oct 2026',
    ])
  })

  it('Stop: a recurring project whose work started, not stopped, still open; a one-time amount stays once confirmed', () => {
    const running = { ...none, from: '2026-08-01' }
    expect([canStop('recurring', running, 'active'), canStop('recurring', running, 'paused'), canStop('recurring', none, 'active'),
      canStop('recurring', { ...running, until: '2026-10-01' }, 'active'), canStop('recurring', running, 'done'), canStop('one', running, 'active'),
      canStop('recurring', null, 'active')]).toEqual([true, true, false, false, false, false, false])
    expect([amountLocked('one', { ...none, confirmed: 1 }), amountLocked('one', none), amountLocked('recurring', { ...none, confirmed: 3 })])
      .toEqual([true, false, false])
  })
})

describe('an outside client’s billing details as its forms edit them', () => {
  const saved = billEditOf({ name: 'Blue Van Trading', address: ADDR, phone: '03-8888 1234', email: null })

  it('only what changed, emptied as none; the address whole', () => {
    expect(billPatch(saved, saved)).toEqual({})
    expect(billPatch(saved, { ...saved, billName: '  Blue  Van Trading ', billEmail: 'a@b.my', billPhone: '' }))
      .toEqual({ billEmail: 'a@b.my', billPhone: null })
    expect(billPatch(saved, { ...saved, billAddress: { ...ADDR, postcode: '47110' } })).toEqual({ billAddress: { ...ADDR, postcode: '47110' } })
    expect(billPatch(saved, { ...saved, billAddress: EMPTY_ADDR })).toEqual({ billAddress: null })
  })

  it('a new client’s whole set — none when nothing was given', () => {
    expect(billOf(billEditOf(null))).toBeNull()
    expect(billOf({ ...billEditOf(null), billName: ' Red  Truck ', billEmail: ' accounts@redtruck.my ' }))
      .toEqual({ name: 'Red Truck', address: null, phone: null, email: 'accounts@redtruck.my' })
  })

  it('what the database would refuse, said first', () => {
    expect(billProblems(saved)).toEqual([])
    expect(billProblems({ ...saved, billPhone: '012-ABC', billEmail: 'accounts', billName: 'x'.repeat(121) }))
      .toEqual(['A billing name of at most 120 characters', 'A phone number, digits only', 'An email address, like name@company.com'])
  })

  it('reads the details on file — an address of nothing is none', () => {
    expect(clientBillFromRow({ name: 'A', address: { line1: '', country: 'Malaysia' }, phone: null, email: 'a@b.my' }))
      .toEqual({ name: 'A', address: null, phone: null, email: 'a@b.my' })
    expect(clientBillFromRow(null)).toBeNull()
  })
})
