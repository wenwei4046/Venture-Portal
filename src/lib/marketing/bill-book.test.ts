import { describe, expect, it } from 'vitest'
import {
  bookFromRow, clashes, cutFrom, duesOf, fig, footOf, inside, invoiceOf, lineFrom, monthSum, onMonth, openBefore, patched, plus, ready, saysOf, standGroups, submittedOn, subOf,
  takenBack, termOf, totalOf, typedPrice, type Book, type BookLine,
} from './bill-book'

// 2026-12-27 — Marketing View v2, Billing (note 17): the page works out what is changed and not kept yet by the rule the database
// has (mkt_sold_due, mkt_sold_save). The same prices over the same months are in tests/member-sql/validate-marketing-sold-lines.mjs.

const NOW = '2026-12'
const span = { now: NOW, from: '2026-07', to: '2027-12' }
const line = (over: Partial<BookLine> = {}): BookLine => {
  const l: BookLine = {
    id: 'l1', project: null, co: 'car', product: 'ads', name: 'Monthly ads', note: '', kind: 'recurring', first: '2026-10', last: null, over: 1, rev: 1, items: [], tasks: [], months: [],
    prices: [{ month: '2026-10', amount: 1900 }], ...over,
  }
  return over.months ? l : patched(l, {}, span)
}
const amounts = (l: BookLine) => Object.fromEntries(l.months.map(c => [c.month, c.amount]))
const sent = (l: BookLine, ...months: string[]) => months.reduce((x, m) => submittedOn(x, m, '2026-12-01'), l)

describe('the rule of a month, as the database has it', () => {
  it('a recurring line: every month from its first, at the price that counts from that month or one before it', () => {
    const steps = { kind: 'recurring' as const, first: '2026-10', last: null, over: 1, prices: [{ month: '2026-10', amount: 1900 }, { month: '2026-12', amount: 2500 }] }
    expect(duesOf(steps, '2026-07', '2027-01').map(d => [d.month, d.amount])).toEqual([['2026-10', 1900], ['2026-11', 1900], ['2026-12', 2500], ['2027-01', 2500]])
    expect(duesOf({ ...steps, last: '2026-11' }, '2026-07', '2027-01').map(d => d.month)).toEqual(['2026-10', '2026-11'])
    // Read from later on: the price of before counts still.
    expect(duesOf(steps, '2027-01', '2027-02').map(d => d.amount)).toEqual([2500, 2500])
  })

  // The numbers of the SQL suite's `twin`.
  it.each([[1000, 3], [100, 7], [99.99, 12], [2600, 12], [12, 12], [0.05, 1], [1234.56, 4], [200, 3], [9999999.99, 6]])('RM %d over %d months: each the same, the last takes the rounding, not a sen lost', (price, over) => {
    const parts = duesOf({ kind: 'one', first: '2026-12', last: null, over, prices: [{ month: '2026-12', amount: price }] }, '2026-12', '2028-12').map(d => Math.round((d.amount ?? 0) * 100))
    const part = Math.round(price * 100 / over)
    expect([parts.length, parts.slice(0, -1), parts.reduce((a, b) => a + b, 0)]).toEqual([over, Array(over - 1).fill(part), Math.round(price * 100)])
  })

  it('RM 1,000 over three: 333.33 · 333.33 · 333.34; stopped, the months after are not billed', () => {
    const l = { kind: 'one' as const, first: '2026-12', last: null, over: 3, prices: [{ month: '2026-12', amount: 1000 }] }
    expect(duesOf(l, '2026-01', '2028-01')).toEqual([{ month: '2026-12', part: 1, amount: 333.33 }, { month: '2027-01', part: 2, amount: 333.33 }, { month: '2027-02', part: 3, amount: 333.34 }])
    expect(duesOf({ ...l, last: '2027-01' }, '2026-01', '2028-01').map(d => d.part)).toEqual([1, 2])
    expect(duesOf({ ...l, prices: [] }, '2026-01', '2028-01').map(d => d.amount)).toEqual([null, null, null])
  })

  it('months: a year ends', () => {
    expect([plus('2026-12', 1), plus('2027-01', -1), plus('2026-12', 12), plus('2026-01', -13)]).toEqual(['2027-01', '2026-12', '2027-12', '2024-12'])
  })
})

describe('a line changed here, before the database answers', () => {
  it('a price counts from its month on; one put back to what it was before is no step', () => {
    const l = line()
    const up = patched(l, { price: { month: '2026-12', amount: 2400 } }, span)
    expect([amounts(up)['2026-11'], amounts(up)['2026-12'], amounts(up)['2027-05']]).toEqual([1900, 2400, 2400])
    expect(patched(up, { price: { month: '2026-12', amount: 1900 } }, span).prices).toEqual([{ month: '2026-10', amount: 1900 }])
    expect(patched(up, { price: { month: '2026-11', amount: 2000 } }, span).prices.map(p => p.amount)).toEqual([1900, 2000, 2400])
  })

  it('what is submitted stays as it was submitted', () => {
    const l = sent(line(), '2026-10', '2026-11')
    const up = patched(l, { price: { month: '2026-10', amount: 5 } }, span)
    expect([amounts(up)['2026-10'], amounts(up)['2026-11'], amounts(up)['2026-12']]).toEqual([1900, 1900, 5])
    expect(up.months.find(c => c.month === '2026-10')?.is).toBe('sub')
  })

  it('one-time instead of every month: one price, no end; over some months: its parts', () => {
    const l = patched(line({ first: NOW, prices: [{ month: NOW, amount: 4800 }], last: '2027-03' }), { kind: 'one' }, span)
    expect([l.last, l.over, amounts(l)]).toEqual([null, 1, { [NOW]: 4800 }])
    const over = patched(l, { over: 3 }, span)
    expect(amounts(over)).toEqual({ '2026-12': 1600, '2027-01': 1600, '2027-02': 1600 })
    expect(patched(over, { price: { month: '2027-01', amount: 300 } }, span).prices).toEqual([{ month: NOW, amount: 300 }])
  })

  it('stopped in a month: the one before is its last; nothing submitted, in its first month: gone', () => {
    expect(cutFrom(line({ first: NOW }), NOW, span)).toBeNull()
    expect(cutFrom(line(), NOW, span)?.last).toBe('2026-11')
    // The month submitted stays, whichever it is stopped in.
    expect(cutFrom(sent(line(), NOW), '2026-11', span)?.last).toBe(NOW)
    expect(cutFrom(line({ last: '2026-10' }), NOW, span)?.last).toBe('2026-10')
  })

  it('submitted, and taken back', () => {
    const l = submittedOn(line(), NOW, '2026-12-24')
    expect(l.months.find(c => c.month === NOW)).toMatchObject({ is: 'sub', amount: 1900, bill: { on: '2026-12-24', no: null } })
    expect(takenBack(l, NOW, span).months.find(c => c.month === NOW)).toMatchObject({ is: 'open', bill: null })
  })

  it('a product just put on a bill: at its list price, from the month on the page', () => {
    const l = lineFrom({ id: 'p', name: 'Fair package', kind: 'one', price: 2600, items: [] }, 'hc', '2027-01', 'new', span)
    expect([l.first, l.kind, l.note, l.months]).toEqual(['2027-01', 'one', '', [{ month: '2027-01', part: 1, amount: 2600, is: 'soon', bill: null }]])
  })

  it('two people at once: the same thing changed by both, or not', () => {
    const was = line()
    const noted = { ...was, note: 'Dealers', rev: 2 }
    expect([clashes(was, noted, { price: { month: NOW, amount: 5 } }), clashes(was, noted, { note: 'x' })]).toEqual([false, true])
    const priced = patched(was, { price: { month: '2026-11', amount: 7 } }, span)
    expect([clashes(was, priced, { price: { month: NOW, amount: 5 } }), clashes(was, priced, { price: { month: '2026-10', amount: 5 } }), clashes(was, priced, { note: 'x' })]).toEqual([true, false, false])
    expect(clashes(was, { ...was, kind: 'one' }, { note: 'x' })).toBe(true)
  })

  it('a price as it is typed: ringgit and sen, nothing is no price', () => {
    expect(['1,900', '1900.505', 'RM 12a.5', '.', '', '0', '0.', '12345678.9', '1.2.3'].map(v => { const p = typedPrice(v); return [p.text, p.amount] }))
      .toEqual([['1900', 1900], ['1900.50', 1900.5], ['12.5', 12.5], ['.', null], ['', null], ['0', null], ['0.', null], ['1234567.9', 1234567.9], ['1.2', 1.2]])
  })
})

describe('what stands on the page', () => {
  const cos = [{ id: 'car', code: 'CAR', name: 'Carres', group: true }, { id: 'hc', code: 'HC', name: 'Houzs Century', group: true }]
  const lines: BookLine[] = [
    line({ id: 'a', note: 'Dealers' }), line({ id: 'b', note: 'Kelana Jaya', first: '2026-11', prices: [{ month: '2026-11', amount: 100.1 }] }),
    line({ id: 'c', kind: 'one', name: 'Fair package', co: 'hc', first: NOW, prices: [{ month: NOW, amount: 2600.2 }] }),
    line({ id: 'd', kind: 'one', name: 'Fair package', co: 'hc', first: '2026-11', prices: [{ month: '2026-11', amount: null }] }),
  ]

  it('money is added in sen', () => {
    expect(totalOf(onMonth(lines, NOW))).toBe(4600.3)
    expect([fig(1900), fig(1933.333), fig(4600.3), fig(0)]).toEqual(['1,900', '1,933.33', '4,600.30', '0'])
  })

  it('the month in figures: against the month before it, seven months around it, one to come drawn as such', () => {
    const s = monthSum(lines, span, NOW)
    expect([s.total, s.rec, s.one, s.before, s.more, s.soon]).toEqual([4600.3, 2000.1, 2600.2, 2000.1, 2600.2, false])
    expect(s.bars.map(b => [b.month, b.soon])).toEqual([['2026-07', false], ['2026-08', false], ['2026-09', false], ['2026-10', false], ['2026-11', false], ['2026-12', false], ['2027-01', true]])
    expect(monthSum(lines, span, '2027-03').bars.map(b => b.month).at(-1)).toBe('2027-03')
    expect(monthSum(lines, span, '2026-07')).toMatchObject({ before: null, more: null })
  })

  it('every company by how its money stands: the most first, two of a product as one word', () => {
    const g = standGroups([...lines, submittedOn(line({ id: 'e', co: 'hc', prices: [{ month: '2026-10', amount: 50 }] }), NOW, '2026-12-01')], cos, NOW)
    expect(g.map(x => [x.is, x.total, x.cos.map(c => [c.co.code, c.total, c.what])])).toEqual([
      ['open', 4600.3, [['HC', 2600.2, 'Fair package'], ['CAR', 2000.1, 'Monthly ads ×2']]], ['sub', 50, [['HC', 50, 'Monthly ads']]]])
    expect(standGroups(lines, cos, '2027-01').map(x => x.is)).toEqual(['soon'])
  })

  it('at its foot: what a press submits, and why it cannot be yet', () => {
    const at = (month: string, co: string, l = lines) => footOf(onMonth(l, month, co), month)
    expect(at(NOW, 'car')).toMatchObject({ total: 2000.1, open: true, wait: null, says: 'Submit bill' })
    expect(at('2026-11', 'hc')).toMatchObject({ open: true, wait: 'A price is missing' })
    expect(at('2027-01', 'car')).toMatchObject({ open: true, wait: 'Its month has not started', says: 'Submit from 1 Jan' })
    expect(at(NOW, 'car', lines.map(l => submittedOn(l, NOW, '2026-12-01')))).toMatchObject({ open: false, is: 'sub' })
    expect(ready(onMonth(lines, '2026-11'))).toHaveLength(2)
    expect(openBefore(lines, NOW)).toEqual(['2026-11', '2026-10'])
    expect(openBefore(lines, NOW, 'hc')).toEqual(['2026-11'])
  })

  it('a line in words: what for, which part, until when; where its money is', () => {
    const l = line({ kind: 'one', over: 3, first: '2026-11', note: 'Puchong', prices: [{ month: '2026-11', amount: 4800 }] })
    expect([subOf(l, l.months[1]), subOf(l, l.months[1], true)]).toEqual(['Puchong · 2 of 3', '2 of 3'])
    const until = patched(line({ note: 'Dealers' }), { last: '2027-03' }, span)
    expect(subOf(until, until.months[0])).toBe('Dealers · until Mar 2027')
    const bill = { id: 'b', on: '2026-12-01', by: 'Mei', no: 'HV-INV-202612-0102', billed: '2026-12-02', paid: '2026-12-10' }
    const cell = { month: NOW, part: 1, amount: 5, bill }
    expect([saysOf({ ...cell, is: 'paid' }), saysOf({ ...cell, is: 'sent', bill: { ...bill, paid: null } }), saysOf({ ...cell, is: 'sub', bill: { ...bill, no: null } }), saysOf({ ...cell, is: 'open', bill: null }), saysOf({ ...cell, is: 'soon', bill: null })])
      .toEqual(['Paid 10 Dec · HV-INV-202612-0102', 'Billed 2 Dec · HV-INV-202612-0102', 'Submitted 1 Dec', 'To submit', 'From 1 Dec 2026'])
    expect([invoiceOf(bill), invoiceOf({ ...bill, no: null, billed: null, paid: null })])
      .toEqual([{ no: 'HV-INV-202612-0102', says: 'Billed 2 Dec · Paid 10 Dec' }, { no: 'With Finance', says: 'Submitted 1 Dec' }])
    expect(inside([{ name: 'Reels video', icon: null, n: 2, flow: null, saved: true }, { name: 'Banner', icon: null, n: 1, flow: null, saved: true }])).toBe('Reels video ×2, Banner')
  })

  it('until when, or over how many months: never before what is submitted; a price part of which is submitted keeps its months', () => {
    const rec = sent(line(), NOW, '2026-10')
    expect(termOf(rec, '2026-11')?.items.slice(0, 3)).toEqual([{ v: '', name: 'Until stopped' }, { v: NOW, name: 'Until Dec 2026' }, { v: '2027-01', name: 'Until Jan 2027' }])
    const one = line({ kind: 'one', first: NOW })
    expect([termOf(one, NOW)?.says, termOf(patched(one, { over: 6 }, span), NOW)?.says, termOf(submittedOn(one, NOW, '2026-12-01'), NOW), termOf({ ...one, project: 'MKT-1' }, NOW)]).toEqual(['All at once', 'Over 6 months', null, null])
  })
})

it('reads mkt_bill_book: months without their day, a figure sent as words, nothing it does not know', () => {
  const raw = {
    read: 1798300000000.123, today: '2026-12-27', now: '2026-12-01', from: '2026-10-01', to: '2027-12-01',
    cos: [{ id: 'car', code: 'CAR', name: 'Carres', group: true }], goods: [{ id: 'g', name: 'Ads', kind: 'recurring', price: null, items: [{ name: 'Media buying', icon: 'ads', n: 1, flow: 'w', saved: false }] }],
    lines: [{ id: 'l', project: null, co: 'car', product: 'g', name: 'Ads', note: '', kind: 'recurring', first: '2026-10-01', last: null, over: 1, rev: 3, items: [], prices: [{ month: '2026-10-01', amount: '1900.50' }],
      tasks: [{ id: 't', code: 'TSK-1', name: 'Reel', done: true }],
      months: [{ month: '2026-10-01', part: 1, amount: 1900.5, is: 'paid', bill: { id: 'b', on: '2026-10-01', by: 'Mei', no: 'X', billed: '2026-10-02', paid: '2026-10-09' } }, { month: 'soon' }] }],
  }
  const book = bookFromRow(raw) as Book
  expect([book.now, book.from, book.goods[0].price, book.goods[0].items[0].saved]).toEqual(['2026-12', '2026-10', null, false])
  expect(book.lines[0]).toMatchObject({ first: '2026-10', rev: 3, prices: [{ month: '2026-10', amount: 1900.5 }], tasks: [{ code: 'TSK-1', done: true }] })
  expect(book.lines[0].months).toHaveLength(1)
  expect([bookFromRow(null), bookFromRow({ now: 'today' })]).toEqual([null, null])
})
