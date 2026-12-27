import { describe, expect, it } from 'vitest'
import { sampleBook, sampleCo, sampleLine } from '@/test/mkt-sample-billing'
import {
  againAs, againFor, againFrom, againOn, alreadySays, bookFromRow, cancelOn, cancelSays, clashes, cutFrom, duesOf, fig, footOf, inside, invoiceOf, leftOf, lineFrom, monthNear, monthsSay, monthSum, onMonth, openBefore,
  openOn, ownOn, ownTotal, patched, plus, priceAt, priceOpen, ready, runsOf, saysOf, sending, sinceOf, soldOn, soldSince, standGroups, stillOpen, stopOn, submittedOn, subOf, takenBack, termOf, totalOf, typedPrice, type Book,
  type BookItem, type BookLine, type BookTask,
} from './bill-book'

// 2026-12-27 — Marketing View v2, Billing (note 17): the page works out what is changed and not kept yet by the rule the database
// has (mkt_sold_due, mkt_sold_save). The same prices over the same months are in tests/member-sql/validate-marketing-sold-lines.mjs.

const NOW = '2026-12', TODAY = '2026-12-24'
const span = { today: TODAY, now: NOW, from: '2026-07', to: '2027-12', closed: [] as string[] }
const line = (over: Partial<BookLine> = {}): BookLine => {
  const l: BookLine = {
    id: 'l1', project: null, co: 'car', product: 'ads', name: 'Monthly ads', note: '', kind: 'recurring', first: '2026-10', last: null, over: 1, rev: 1, instead: [], items: [], tasks: [], months: [],
    prices: [{ month: '2026-10', amount: 1900, given: '2026-10-01' }], ...over,
  }
  return over.months ? l : patched(l, {}, span)
}
/** A price given before today. */
const step = (month: string, amount: number | null, given = `${month}-01`) => ({ month, amount, given })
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
    expect(patched(up, { price: { month: '2026-12', amount: 1900 } }, span).prices).toEqual([step('2026-10', 1900)])
    expect(patched(up, { price: { month: '2026-11', amount: 2000 } }, span).prices.map(p => p.amount)).toEqual([1900, 2000, 2400])
  })

  it('what is submitted stays as it was submitted', () => {
    const l = sent(line(), '2026-10', '2026-11')
    const up = patched(l, { price: { month: '2026-10', amount: 5 } }, span)
    expect([amounts(up)['2026-10'], amounts(up)['2026-11'], amounts(up)['2026-12']]).toEqual([1900, 1900, 5])
    expect(up.months.find(c => c.month === '2026-10')?.is).toBe('sub')
  })

  it('a price emptied in a month is none from that month on, whatever it was before', () => {
    const none = patched(line(), { price: { month: '2027-01', amount: null } }, span)
    expect(['2026-12', '2027-01', '2027-05'].map(m => [priceAt(none, m), amounts(none)[m]])).toEqual([[1900, 1900], [null, null], [null, null]])
    expect(priceAt(line({ kind: 'one', prices: [step(NOW, null)] }), NOW)).toBeNull()
  })

  const MONTHS = ['2026-10', '2026-11', NOW, '2027-01']
  const open = (l: BookLine, s = span) => MONTHS.map(m => [openOn(l, m, s), priceOpen(l, m, s)].map(Number).join(''))
  it('a month gone by is changed as this one is, until it or one after it is submitted — never once Finance has closed it', () => {
    expect(open(line())).toEqual(['11', '11', '11', '11'])
    // A month submitted has no price to type: its cell says so (Line.tsx).
    expect(open(sent(line(), '2026-10'))).toEqual(['00', '11', '11', '11'])
    expect(open(sent(line(), NOW))).toEqual(['00', '00', '11', '11'])
    expect(open(takenBack(sent(line(), NOW), NOW, span))).toEqual(['11', '11', '11', '11'])
    expect(open(line(), { ...span, closed: ['2026-10', '2026-11'] })).toEqual(['00', '00', '11', '11'])
    expect(open({ ...line(), project: 'MKT-1' })).toEqual(['00', '00', '00', '00'])
  })

  it('before a month submitted a price is given only where the line has none, and that one put right that day — as long as the months after have one of their own', () => {
    // None since October, 1,500 from December on: December submitted.
    const bare = sent(line({ prices: [step('2026-10', null), step(NOW, 1500)] }), NOW)
    expect(open(bare)).toEqual(['01', '01', '11', '11'])
    const given = patched(bare, { price: { month: '2026-11', amount: 1400 } }, span)
    expect([MONTHS.map(m => amounts(given)[m]), open(given), open(given, { ...span, today: '2026-12-25' })]).toEqual([[null, 1400, 1500, 1500], ['01', '01', '11', '11'], ['01', '00', '11', '11']])
    // Given for November and every month after it, the same day; December submitted at it: another one there would be January's too.
    const all = sent(patched(line({ prices: [step('2026-10', null)] }), { price: { month: '2026-11', amount: 1500 } }, span), NOW)
    expect([MONTHS.map(m => amounts(all)[m]), open(all)]).toEqual([[null, 1500, 1500, 1500], ['01', '00', '11', '11']])
  })

  it('a one-time price part of which is submitted is typed nowhere', () => {
    const l = sent(line({ kind: 'one', over: 3, first: NOW, prices: [step(NOW, 4500)] }), NOW)
    expect([priceOpen(l, '2027-01', span), priceOpen(takenBack(l, NOW, span), '2027-01', span)]).toEqual([false, true])
  })

  it('one-time instead of every month: one price, no end; over some months: its parts', () => {
    const l = patched(line({ first: NOW, prices: [step(NOW, 4800)], last: '2027-03' }), { kind: 'one' }, span)
    expect([l.last, l.over, amounts(l)]).toEqual([null, 1, { [NOW]: 4800 }])
    const over = patched(l, { over: 3 }, span)
    expect(amounts(over)).toEqual({ '2026-12': 1600, '2027-01': 1600, '2027-02': 1600 })
    expect(patched(over, { price: { month: '2027-01', amount: 300 } }, span).prices).toEqual([step(NOW, 300, TODAY)])
  })

  it('a one-time line stopped, then over some months again: the whole of its price', () => {
    const l = line({ kind: 'one', over: 3, first: NOW, prices: [step(NOW, 4500)] })
    const stopped = cutFrom(l, '2027-01', span) as BookLine
    expect([stopped.last, amounts(stopped)]).toEqual([NOW, { [NOW]: 1500 }])
    const two = patched(stopped, { over: 2 }, span)
    expect([two.last, amounts(two)]).toEqual([null, { [NOW]: 2250, '2027-01': 2250 }])
    expect(amounts(patched(stopped, { over: 3 }, span))).toEqual({ [NOW]: 1500, '2027-01': 1500, '2027-02': 1500 })
    // Stopped twice, the second taken back: until where the first one put it. Its own last month is no stop.
    const first = cutFrom(l, '2027-02', span) as BookLine
    expect(patched(cutFrom(first, '2027-01', span) as BookLine, { last: first.last }, span)).toMatchObject({ last: '2027-01', over: 3 })
    expect(patched(stopped, { last: '2027-02' }, span).last).toBeNull()
  })

  it('over how many months, picked on one they would not reach: it begins there, its price with it', () => {
    const l = line({ kind: 'one', over: 3, first: '2026-11', prices: [step('2026-11', 4500)] })
    const pick = (month: string, name: string) => termOf(l, month)?.items.find(i => i.name === name)?.patch ?? {}
    expect([pick('2026-11', 'All at once'), pick(NOW, 'All at once'), pick(NOW, 'Over 2 months'), pick('2027-01', 'Over 2 months'), pick('2027-01', 'Over 4 months')])
      .toEqual([{ over: 1 }, { over: 1, first: NOW }, { over: 2 }, { over: 2, first: '2027-01' }, { over: 4 }])
    const whole = patched(l, pick(NOW, 'All at once'), span)
    expect([whole.first, whole.prices, amounts(whole)]).toEqual([NOW, [step(NOW, 4500, '2026-11-01')], { [NOW]: 4500 }])
    expect(amounts(patched(l, pick('2027-01', 'Over 2 months'), span))).toEqual({ '2027-01': 2250, '2027-02': 2250 })
    // Its answer lost, asked again: one's own. Somebody else's meanwhile: words go on top of it, another month does not.
    const kept = { ...whole, rev: 2 }
    expect([{ over: 1, first: NOW }, { note: 'Raya' }, { over: 1, first: '2027-01' }, { over: 2 }].map(p => clashes(l, kept, p))).toEqual([false, false, true, true])
  })

  it('stopped in a month: the one before is its last; nothing submitted, in its first month: gone', () => {
    expect(cutFrom(line({ first: NOW }), NOW, span)).toBeNull()
    expect(cutFrom(line(), NOW, span)?.last).toBe('2026-11')
    expect(cutFrom(sent(line(), NOW), '2027-01', span)?.last).toBe(NOW)
    expect(cutFrom(line({ last: '2026-10' }), NOW, span)?.last).toBe('2026-10')
  })

  it('handed in and not answered yet: as good as submitted for what may be changed, but not said to be', () => {
    const l = sending(line(), NOW, TODAY)
    const cell = l.months.find(c => c.month === NOW)
    expect([cell?.is, cell && saysOf(cell), open(l)]).toEqual(['going', 'Submitting', ['00', '00', '11', '11']])
    // What is submitted stays so.
    const old = line({ months: [{ month: NOW, part: 1, amount: 5, is: 'sub', bill: { id: 'b', on: TODAY, by: 'Mei', no: null, billed: null, paid: null } }] })
    expect(sending(old, NOW, TODAY)).toEqual(old)
    expect(footOf(onMonth([l, { ...old, id: 'l2' }], NOW), NOW, span)).toMatchObject({ open: false, is: 'going' })
    expect(standGroups([l, { ...old, id: 'l2' }], [{ id: 'car', code: 'CAR', name: 'Carres', group: true }], NOW).map(g => g.is)).toEqual(['going', 'sub'])
  })

  it('submitted, and taken back', () => {
    const l = submittedOn(line(), NOW, '2026-12-24')
    expect(l.months.find(c => c.month === NOW)).toMatchObject({ is: 'sub', amount: 1900, bill: { on: '2026-12-24', no: null } })
    expect(takenBack(l, NOW, span).months.find(c => c.month === NOW)).toMatchObject({ is: 'open', bill: null })
    // At the price that counts in it by now; a project's, whose price is its page's, at what it was.
    const since = patched(l, { price: { month: '2026-11', amount: 100 } }, span)
    expect([amounts(since)[NOW], amounts(takenBack(since, NOW, span))[NOW]]).toEqual([1900, 100])
    expect(amounts(takenBack({ ...l, project: 'MKT-1', prices: [] }, NOW, span))[NOW]).toBe(1900)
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
    // Over some months again takes a stop away: somebody else's just now is not taken away unsaid.
    const one = line({ kind: 'one', over: 3, first: NOW, prices: [step(NOW, 4500)] })
    expect([clashes(one, { ...one, last: NOW }, { over: 2 }), clashes(one, { ...one, note: 'Raya' }, { over: 2 })]).toEqual([true, false])
    // Once instead of every month keeps the first price alone: a step of theirs would go.
    expect([clashes(was, priced, { kind: 'one' }), clashes(was, { ...was, prices: [step('2026-10', 7)] }, { kind: 'one' })]).toEqual([true, false])
  })

  it('one’s own change, its answer lost, is nobody else’s when it is asked again', () => {
    const was = line()
    const kept = { ...patched(was, { price: { month: NOW, amount: 5 }, note: 'Dealers' }, span), rev: 2 }
    expect([clashes(was, kept, { price: { month: NOW, amount: 5 } }), clashes(was, kept, { note: ' Dealers ' }), clashes(was, kept, { price: { month: NOW, amount: 6 } })]).toEqual([false, false, true])
    const once = { ...patched(was, { kind: 'one' }, span), rev: 2 }
    expect([clashes(was, once, { kind: 'one' }), clashes(was, once, { price: { month: NOW, amount: 5 } })]).toEqual([false, true])
  })

  it('a price as it is typed: ringgit and sen, nothing is no price', () => {
    expect(['1,900', '1900.505', 'RM 12a.5', '.', '', '0', '0.', '12345678.9', '1.2.3'].map(v => { const p = typedPrice(v); return [p.text, p.amount] }))
      .toEqual([['1900', 1900], ['1900.50', 1900.5], ['12.5', 12.5], ['.', null], ['', null], ['0', null], ['0.', null], ['1234567.9', 1234567.9], ['1.2', 1.2]])
  })
})

describe('what stands on the page', () => {
  const cos = [{ id: 'car', code: 'CAR', name: 'Carres', group: true }, { id: 'hc', code: 'HC', name: 'Houzs Century', group: true }]
  const lines: BookLine[] = [
    line({ id: 'a', note: 'Dealers' }), line({ id: 'b', note: 'Kelana Jaya', first: '2026-11', prices: [step('2026-11', 100.1)] }),
    line({ id: 'c', kind: 'one', name: 'Fair package', co: 'hc', first: NOW, prices: [step(NOW, 2600.2)] }),
    line({ id: 'd', kind: 'one', name: 'Fair package', co: 'hc', first: '2026-11', prices: [step('2026-11', null)] }),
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
    const g = standGroups([...lines, submittedOn(line({ id: 'e', co: 'hc', prices: [step('2026-10', 50)] }), NOW, '2026-12-01')], cos, NOW)
    expect(g.map(x => [x.is, x.total, x.cos.map(c => [c.co.code, c.total, c.what])])).toEqual([
      ['open', 4600.3, [['HC', 2600.2, 'Fair package'], ['CAR', 2000.1, 'Monthly ads ×2']]], ['sub', 50, [['HC', 50, 'Monthly ads']]]])
    expect(standGroups(lines, cos, '2027-01').map(x => x.is)).toEqual(['soon'])
  })

  it('at its foot: what a press submits, and why it cannot be yet', () => {
    const at = (month: string, co: string, l = lines) => footOf(onMonth(l, month, co), month, span)
    expect(at(NOW, 'car')).toMatchObject({ total: 2000.1, open: true, wait: null, says: 'Submit bill' })
    expect(at('2026-11', 'hc')).toMatchObject({ open: true, wait: 'A price is missing' })
    expect(at('2027-01', 'car')).toMatchObject({ open: true, wait: 'Its month has not started', says: 'Submit from 1 Jan' })
    expect(at(NOW, 'car', lines.map(l => submittedOn(l, NOW, '2026-12-01')))).toMatchObject({ open: false, is: 'sub' })
    expect(ready(onMonth(lines, '2026-11'))).toHaveLength(2)
    expect(openBefore(lines, span, NOW)).toEqual(['2026-11', '2026-10'])
    expect(openBefore(lines, span, NOW, 'hc')).toEqual(['2026-11'])
  })

  it('a month Finance has closed: nothing of it is still to submit, and its button says why', () => {
    const shut = { ...span, closed: ['2026-11'] }
    expect(footOf(onMonth(lines, '2026-11', 'car'), '2026-11', shut)).toMatchObject({ open: true, wait: 'Finance has closed Nov 2026' })
    expect(openBefore(lines, shut, NOW)).toEqual(['2026-10'])
    expect([stillOpen(onMonth(lines, '2026-11'), shut), stillOpen(onMonth(lines, '2026-10'), shut)]).toEqual([false, true])
    expect(monthSum(lines, shut, NOW).bars.filter(b => b.open).map(b => b.month)).toEqual(['2026-10', NOW])
  })

  it('its workflows that no task covers yet: each as often as it is in it, one nobody saved nowhere', () => {
    const item = (flow: string, n: number, saved = true): BookItem => ({ name: flow, icon: null, n, flow, saved })
    const task = (flow: string | null, covers = true): BookTask => ({ id: flow ?? 'x', code: 'TSK', name: 'T', done: false, flow, covers })
    const of = (tasks: BookTask[], items = [item('reel', 2), item('poster', 1), item('booth', 3, false)]) => leftOf(line({ items, tasks }))
    expect([of([]), of([task('reel')]), of([task('reel'), task('reel'), task('reel')]), of([task('reel'), task('reel'), task('poster')])]).toEqual([3, 2, 1, 0])
    expect([of([task('reel', false), task(null)]), of([task('reel')], [item('reel', 1), item('reel', 1)])]).toEqual([3, 1])
  })

  it('a line in words: what for, which part, until when; where its money is', () => {
    const l = line({ kind: 'one', over: 3, first: '2026-11', note: 'Puchong', prices: [step('2026-11', 4800)] })
    expect([subOf(l, l.months[1]), subOf(l, l.months[1], true)]).toEqual(['Puchong · 2 of 3', '2 of 3'])
    // One that was stopped says until when.
    expect(subOf({ ...l, last: NOW }, l.months[0])).toBe('Puchong · 1 of 3 · until Dec 2026')
    const until = patched(line({ note: 'Dealers' }), { last: '2027-03' }, span)
    expect(subOf(until, until.months[0])).toBe('Dealers · until Mar 2027')
    const bill = { id: 'b', on: '2026-12-01', by: 'Mei', no: 'HV-INV-202612-0102', billed: '2026-12-02', paid: '2026-12-10' }
    const cell = { month: NOW, part: 1, amount: 5, bill }
    expect([saysOf({ ...cell, is: 'paid' }), saysOf({ ...cell, is: 'sent', bill: { ...bill, paid: null } }), saysOf({ ...cell, is: 'sub', bill: { ...bill, no: null } }), saysOf({ ...cell, is: 'open', bill: null }), saysOf({ ...cell, is: 'soon', bill: null })])
      .toEqual(['Paid 10 Dec · HV-INV-202612-0102', 'Billed 2 Dec · HV-INV-202612-0102', 'Submitted 1 Dec', 'To submit', 'From 1 Dec 2026'])
    expect([invoiceOf(bill), invoiceOf({ ...bill, no: null, billed: null, paid: null })])
      .toEqual([{ no: 'HV-INV-202612-0102', says: 'Billed 2 Dec · Paid 10 Dec' }, { no: 'With Finance', says: 'Submitted 1 Dec' }])
    expect(inside([{ name: 'Reels video', n: 2 }, { name: 'Banner', n: 1 }])).toBe('Reels video ×2, Banner')
  })

  it('until when, or over how many months: never before what is submitted; a price part of which is submitted keeps its months', () => {
    const rec = sent(line(), NOW, '2026-10')
    expect(termOf(rec, '2026-11')?.items.slice(0, 3)).toEqual([
      { v: '', name: 'Until stopped', patch: { last: null } }, { v: NOW, name: 'Until Dec 2026', patch: { last: NOW } }, { v: '2027-01', name: 'Until Jan 2027', patch: { last: '2027-01' } }])
    const one = line({ kind: 'one', first: NOW })
    expect([termOf(one, NOW)?.says, termOf(patched(one, { over: 6 }, span), NOW)?.says, termOf(submittedOn(one, NOW, '2026-12-01'), NOW), termOf({ ...one, project: 'MKT-1' }, NOW)]).toEqual(['All at once', 'Over 6 months', null, null])
  })

  it('a one-time line stopped says until when, and goes on whole: over as many months as are picked, or over those it had once part of it is submitted', () => {
    const l = cutFrom(line({ kind: 'one', over: 3, first: NOW, prices: [step(NOW, 4500)] }), '2027-01', span) as BookLine
    expect(termOf(l, NOW)).toMatchObject({ says: 'Until Dec 2026', what: 'Until when', now: NOW })
    expect(termOf(l, NOW)?.items.slice(0, 4).map(i => [i.name, i.patch])).toEqual([['Until Dec 2026', { last: NOW }], ['All at once', { over: 1 }], ['Over 2 months', { over: 2 }], ['Over 3 months', { over: 3 }]])
    const billed = termOf(sent(l, NOW), NOW)
    expect([billed?.says, billed?.items.map(i => [i.name, i.patch])]).toEqual(['Until Dec 2026', [['All 3 months', { last: null }], ['Until Dec 2026', { last: NOW }]]])
  })
})

// Builder › Product › Sold (Loo, 27 Dec: "可以选择 stop 掉那个 product，或者 cancel 掉正在卖着的 product … 如果要加回去，再卖").
describe('stopped, cancelled, sold again', () => {
  /** Submitted in a month; `no`: on this invoice of Finance's. */
  const billed = (l: BookLine, month: string, no: string | null = null): BookLine => {
    const n = sent(l, month)
    return { ...n, months: n.months.map(c => (c.month === month && c.bill ? { ...c, is: no ? 'sent' : 'sub', bill: { ...c.bill, id: `b-${month}`, no } } : c)) }
  }
  const plan = (l: BookLine, month: string, closed: string[] = []) => {
    const p = cancelOn(l, month, { ...span, closed })
    return p && [p.from, p.gone, p.back.map(c => c.month), p.stays?.month ?? null]
  }
  const thrice = line({ kind: 'one', over: 3, first: NOW, prices: [step(NOW, 4500)] })

  it('stopped, the month on the page is its last — one submitted later, that one: nothing submitted changes', () => {
    expect([stopOn(line(), NOW), stopOn(line(), '2027-03'), stopOn(line(), '2026-10'), stopOn(billed(line(), NOW), '2026-10')]).toEqual([NOW, '2027-03', '2026-10', NOW])
    // It ends by then anyway: a line stopped already, a price billed once, the last part of one; a product project is stopped on its own page.
    expect([stopOn(line({ last: NOW }), NOW), stopOn(line({ kind: 'one', first: NOW }), NOW), stopOn(thrice, '2027-02'), stopOn(line({ project: 'MKT-1' }), NOW)]).toEqual([null, null, null, null])
    expect([stopOn(line({ last: '2027-05' }), NOW), stopOn(thrice, NOW)]).toEqual([NOW, NOW])
  })

  it('cancelled, it goes from the month on the page, and what was submitted from it on, on no invoice yet, is taken back with it', () => {
    expect([plan(line(), NOW), plan(billed(line(), '2026-11', 'HV-1'), NOW)]).toEqual([[NOW, false, [], null], [NOW, false, [], null]])
    expect([plan(line(), '2026-10'), plan(line({ kind: 'one', first: NOW }), NOW), plan(billed(line({ first: NOW }), NOW), NOW)]).toEqual([['2026-10', true, [], null], [NOW, true, [], null], [NOW, true, [NOW], null]])
    expect([plan(billed(line(), NOW), NOW), plan(billed(line(), NOW), '2026-11'), plan(billed(billed(line(), '2026-11'), NOW), '2026-11')])
      .toEqual([[NOW, false, [NOW], null], ['2026-11', false, [NOW], null], ['2026-11', false, ['2026-11', NOW], null]])
  })

  it('what Finance has stays — on a draft of theirs, billed, paid —, and it goes from the month after', () => {
    expect([plan(billed(line(), NOW, 'HV-1'), NOW), plan(billed(line(), NOW, 'HV-1'), '2026-11'), plan(billed(thrice, NOW, 'HV-1'), NOW)])
      .toEqual([['2027-01', false, [], NOW], ['2027-01', false, [], NOW], ['2027-01', false, [], NOW]])
    // Before it one that is on no invoice: that one is taken back alone.
    expect(plan(billed(billed(line(), '2026-11', 'HV-1'), NOW), '2026-11')).toEqual([NOW, false, [NOW], '2026-11'])
    // Nothing of it is left to go: all of it is billed, or it ended with what is.
    expect([plan(billed(line({ kind: 'one', first: NOW }), NOW, 'HV-1'), NOW), plan(billed(line({ last: NOW }), NOW, 'HV-1'), NOW), plan(line({ project: 'MKT-1' }), NOW)]).toEqual([null, null, null])
    // Nothing is changed in a month gone by that Finance has closed; this one may be closed already, and is still changed.
    expect([plan(line(), '2026-11', ['2026-10', '2026-11']), plan(line(), NOW, [NOW])]).toEqual([[NOW, false, [], '2026-11'], [NOW, false, [], null]])
    // A bill of a month they closed is not taken back, whichever it is: it could never be submitted again.
    expect([plan(billed(line(), '2026-11'), '2026-10', ['2026-11']), plan(billed(line(), NOW), NOW, [NOW]), plan(billed(billed(line(), '2026-11'), NOW), '2026-10', ['2026-11'])])
      .toEqual([[NOW, false, [], '2026-11'], ['2027-01', false, [], NOW], [NOW, false, [NOW], '2026-11']])
    // October opened again, November closed and never submitted in: what was put on October by mistake goes from October.
    expect(plan(line(), '2026-10', ['2026-11'])).toEqual(['2026-10', true, [], null])
  })

  it('what is drawn is what was said: the months it had until then, nothing after', () => {
    const l = billed(billed(line(), '2026-11', 'HV-1'), NOW)
    const p = cancelOn(l, NOW, span)!
    const left = cutFrom(p.back.reduce((x, c) => takenBack(x, c.month, span), l), p.from, span)!
    expect([left.last, left.months.map(c => [c.month, c.is])]).toEqual(['2026-11', [['2026-10', 'open'], ['2026-11', 'sent']]])
  })

  it('…in one line: from when, its bill, what stays and why', () => {
    const says = (l: BookLine, month: string, closed: string[] = [], word?: string) => cancelSays(cancelOn(l, month, { ...span, closed })!, NOW, word)
    expect([says(line(), NOW), says(line({ first: NOW }), NOW), says(line({ first: NOW }), NOW, [], 'removed')]).toEqual(['cancelled from Dec', 'cancelled', 'removed'])
    expect([says(billed(line(), NOW), NOW), says(billed(billed(line(), '2026-11'), NOW), '2026-11')]).toEqual(['cancelled from Dec, its bill taken back', 'cancelled from Nov, its 2 bills taken back'])
    expect([says(billed(line(), NOW, 'HV-INV-202612-0044'), NOW), says(line(), '2026-11', ['2026-11'])])
      .toEqual(['cancelled from Jan. Dec stays, on HV-INV-202612-0044', 'cancelled from Dec. Nov stays, closed by Finance'])
    // A year from now has the same name.
    expect([monthNear('2027-11', NOW), monthNear('2027-12', NOW), monthNear('2025-12', NOW)]).toEqual(['Nov', 'Dec 2027', 'Dec 2025'])
  })

  it('sold again from this month — still billed until some month, every month or in parts, from the one after it: never twice in one; what goes on by itself is not', () => {
    const from = (over: Partial<BookLine>, ...others: BookLine[]) => { const l = line(over); return againOn(l, span, [l, ...others]) }
    expect([from({}), from({ last: '2026-11' }), from({ last: '2026-08' }), from({ last: NOW }), from({ last: '2027-12' })]).toEqual([null, NOW, NOW, '2027-01', null])
    expect([from({ kind: 'one', first: '2026-10' }), from({ kind: 'one', first: NOW }), from({ kind: 'one', over: 3, first: '2026-11' }), from({ kind: 'one', over: 3, first: '2026-11', last: '2026-11' })]).toEqual([NOW, '2027-01', '2027-02', NOW])
    expect(from({ project: 'MKT-1', last: '2026-11' })).toBeNull()
  })

  it('…nor once more where it was already: the same thing, for the same, to the same company, begun after it ended', () => {
    const l = line({ last: NOW, note: 'Dealers' })
    const with_ = (over: Partial<BookLine>) => againOn(l, span, [l, line({ id: 'new', first: '2027-01', note: 'dealers ', instead: ['l1'], ...over })])
    expect([with_({}), with_({ last: '2027-01' })]).toEqual([null, null])
    // Beside it all along, for something else, another's, once: that is not it.
    expect([with_({ first: '2026-10' }), with_({ first: '2026-10', last: '2026-11' }), with_({ note: 'Johor' }), with_({ co: 'hc' }), with_({ product: 'p2' }), with_({ kind: 'one' })]).toEqual(Array(6).fill('2027-01'))
    const once = line({ kind: 'one', first: NOW })
    expect([againOn(once, span, [once, line({ id: 'on' })]), againOn(once, span, [once, line({ id: 'new', kind: 'one', first: '2027-01' })])]).toEqual(['2027-01', null])
  })

  // mkt_sold.instead: tests/member-sql/validate-marketing-bill-ties.mjs.
  it('…by whose place it took: in that of this one, stopped by then, it is this one sold again; else it stood beside it', () => {
    const l = line({ last: '2026-11' })
    const other = (over: Partial<BookLine> = {}) => line({ id: 'new', first: NOW, instead: ['l1'], ...over })
    const since = (...others: BookLine[]) => soldSince(l, [l, ...others])?.id
    expect([since(other()), since(other({ instead: ['another'] })), since(other({ first: '2026-11' }))]).toEqual(['new', undefined, undefined])
    // The first of several; one that goes on was never sold again.
    expect([since(other({ id: 'b', first: '2027-02' }), other({ id: 'a', first: '2027-01' })), soldSince(line(), [other()])]).toEqual(['a', undefined])
    // Beside it, it holds nothing back.
    expect([againOn(l, span, [l, other()]), againOn(l, span, [l, other({ instead: [] })])]).toEqual([null, NOW])
  })

  it('…whole, as it was sold: its words, how often, over how many months, the price it had last — whatever the list says; the product is today’s', () => {
    const good = { id: 'g', name: 'Ads by the month', kind: 'one' as const, price: 2600, items: [] }
    const agreed = line({ last: '2026-11', note: 'Dealers', prices: [step('2026-10', 1900), step('2026-11', 2400), step('2027-01', 3000)] })
    const made = againFrom(agreed, good, NOW, 'l2', span)
    expect([made.id, made.co, made.name, made.note, made.kind, made.first, made.last, made.prices.map(p => [p.month, p.amount]), made.months.slice(0, 2).map(c => c.amount)])
      .toEqual(['l2', agreed.co, 'Ads by the month', 'Dealers', 'recurring', NOW, null, [[NOW, 2400]], [2400, 2400]])
    const parts = againFrom(line({ kind: 'one', over: 3, first: '2026-09', last: '2026-10', note: 'Puchong', prices: [step('2026-09', 4800)] }), { ...good, kind: 'recurring' }, NOW, 'l3', span)
    expect([parts.note, parts.last, parts.months.map(c => [c.month, c.amount])]).toEqual(['Puchong', null, [[NOW, 1600], ['2027-01', 1600], ['2027-02', 1600]]])
    // Never given a price: none again.
    expect([againFor(line({ last: '2026-11', prices: [] })), againFrom(line({ last: '2026-11', prices: [] }), good, NOW, 'l4', span).months[0].amount]).toEqual([null, null])
    // Whether it is still what was pressed.
    expect([againAs({ ...agreed, rev: 9, tasks: [] }) === againAs(agreed), againAs({ ...agreed, last: NOW }) === againAs(agreed), againAs({ ...agreed, note: 'Johor' }) === againAs(agreed)]).toEqual([true, false, false])
  })
})

describe('what was sold, over every company', () => {
  const book = sampleBook()
  const code = (l: BookLine) => book.cos.find(c => c.id === l.co)?.code
  it('a month’s: every month and once apart, a product after another, its companies as Venture lists them', () => {
    const { every, once, ended } = soldOn(book.lines, book.cos, NOW, book)
    expect(every.map(x => [x.line.name, code(x.line), x.line.note])).toEqual([
      ['Monthly ads', '2990', ''], ['Monthly ads', 'CAR', 'Dealers'], ['Monthly ads', 'CAR', 'Kelana Jaya'], ['Monthly ads', 'HC', ''], ['Monthly ads', 'CONTS', 'Host sign-up'],
      ['Social media package', '2990', ''], ['Social media package', 'CAR', '']])
    expect([totalOf(every), once.map(x => [x.line.name, code(x.line)]), ended]).toEqual([17400, [['2 posts', 'DC'], ['Fair package', 'HC'], ['Outlet opening', '2990'], ['Product launch', 'CAR'], ['Product launch', 'HK']], []])
    expect(soldOn(book.lines, book.cos, '2027-01', book).once.map(x => [x.line.name, x.cell.part])).toEqual([['Fair package', 1], ['Outlet opening', 3]])
    expect([...runsOf(book.lines, NOW).values()]).toEqual([5, 2])
  })

  it('beside this month what ended and was not sold again since, the latest first', () => {
    const over = (n: number, last: string, more: Partial<BookLine> = {}) => ({ ...book.lines.find(l => l.id === sampleLine(n))!, last, ...more })
    const ads = over(1, '2026-10'), social = over(3, '2026-11')
    const at = (lines: BookLine[], month = NOW) => soldOn(lines, book.cos, month, book).ended.map(l => l.id)
    expect([at([ads, social]), at([ads, social], '2026-11')]).toEqual([[social.id, ads.id], []])
    // Sold again since, from this month or the next: it is there, not here. Another of the product, for something else, is another.
    const anew = (more: Partial<BookLine>) => at([ads, { ...ads, id: 'new', first: NOW, last: null, instead: [ads.id], ...more }])
    expect([anew({}), anew({ first: '2027-01' }), anew({ note: 'Johor' })]).toEqual([[], [], [ads.id]])
    // An identical one that ran beside it all along, and goes on, is not it sold again: else this one stood nowhere.
    expect([at([ads, { ...ads, id: 'twin', last: null }]), at([ads, { ...ads, id: 'twin' }])]).toEqual([[ads.id], [ads.id, 'twin']])
    // Sold and stopped twice: the later one. Over a year ago, or a product project's: not here.
    expect([at([{ ...ads, first: '2026-09', instead: ['older'] }, { ...ads, id: 'older', first: '2026-07', last: '2026-08' }]), at([over(1, '2025-11')]), at([over(1, '2026-11', { project: 'MKT-1' })])]).toEqual([[ads.id], [], []])
  })

  it('a line in words: since when, new in its first month, which part, until when', () => {
    const of = (l: BookLine, month = NOW) => sinceOf(l, l.months.find(c => c.month === month)!)
    expect([of(line()), of(line({ first: NOW })), of(line({ last: NOW })), of(line({ kind: 'one', first: NOW })), of(line({ kind: 'one', over: 3, first: '2026-11' }))])
      .toEqual(['since Oct 2026', 'new in Dec', 'since Oct 2026 · until Dec 2026', '', '2 of 3'])
    expect([monthsSay('2026-07', '2026-11'), monthsSay('2026-11', '2027-01'), monthsSay('2026-11', '2026-11')]).toEqual(['Jul – Nov 2026', 'Nov 2026 – Jan 2027', 'Nov 2026'])
    expect(sampleCo('CAR')).toBe(book.cos.find(c => c.code === 'CAR')?.id)
  })
})

// The user, 27 Dec: "同公司同月已有 invoice 就显示" — and "leave it first": they are in no sum.
it('Finance’s own invoices: read by company and month, added in sen, counted nowhere', () => {
  const o = (id: string, co: string, month: string, total: unknown, is = 'sent') => ({ id, co, month, no: `HV-${id}`, total, is })
  const raw = { today: TODAY, now: '2026-12-01', from: '2026-10-01', to: '2027-12-01', cos: ['car', 'hc'].map(id => ({ id, code: id, name: id })), goods: [], lines: [] }
  const book = bookFromRow({ ...raw, own: [o('1', 'car', '2026-12-01', '0.1'), o('2', 'car', '2026-12-01', 0.2, 'paid'), o('3', 'hc', '2026-12-01', 5, 'draft'), o('4', 'car', '2026-11-01', 7), o('5', 'car', 'soon', 7), o('6', 'gone', '2026-12-01', 7)] }) as Book
  expect(book.own[0]).toEqual({ id: '1', co: 'car', month: NOW, no: 'HV-1', is: 'sent', total: 0.1 })
  expect([ownOn(book.own, NOW).map(x => x.id), ownOn(book.own, NOW, 'car').map(x => x.is), ownTotal(ownOn(book.own, NOW, 'car')), ownOn(book.own, '2027-01')]).toEqual([['1', '2', '3'], ['sent', 'paid'], 0.3, []])
  // What of them is a draft is said to be one.
  const says = (...ids: string[]) => alreadySays({ name: 'Carres' }, [...book.own, { ...book.own[2], id: '7', total: 1 }].filter(x => ids.includes(x.id)), NOW)
  expect([says('1', '2'), says('3'), says('3', '7'), says('1', '3')]).toEqual([
    'Finance already billed Carres RM 0.30 for Dec', 'Finance has a draft of RM 5 for Carres, for Dec', 'Finance has drafts of RM 6 for Carres, for Dec', 'Finance already billed Carres RM 0.10 for Dec, and has a draft of RM 5'])
  // The database of before this one says none.
  expect([bookFromRow(raw)?.own, totalOf(onMonth(book.lines, NOW))]).toEqual([[], 0])
})

it('reads mkt_bill_book: months without their day, a figure sent as words, nothing it does not know', () => {
  const raw = {
    read: 1798300000000.123, today: '2026-12-27', now: '2026-12-01', from: '2026-10-01', to: '2027-12-01', closed: ['2026-10-01', null],
    cos: [{ id: 'car', code: 'CAR', name: 'Carres', group: true }], goods: [{ id: 'g', name: 'Ads', kind: 'recurring', price: null, items: [{ name: 'Media buying', icon: 'ads', n: 1, flow: 'w', saved: false }] }],
    lines: [{ id: 'l', project: null, co: 'car', product: 'g', name: 'Ads', note: '', kind: 'recurring', first: '2026-10-01', last: null, over: 1, rev: 3, items: [], prices: [{ month: '2026-10-01', amount: '1900.50', given: '2026-10-05' }],
      tasks: [{ id: 't', code: 'TSK-1', name: 'Reel', done: true, flow: 'w', covers: true }],
      months: [{ month: '2026-10-01', part: 1, amount: 1900.5, is: 'paid', bill: { id: 'b', on: '2026-10-01', by: 'Mei', no: 'X', billed: '2026-10-02', paid: '2026-10-09' } }, { month: 'soon' }] }],
  }
  const book = bookFromRow(raw) as Book
  expect([book.now, book.from, book.closed, book.goods[0].price, book.goods[0].items[0].saved]).toEqual(['2026-12', '2026-10', ['2026-10'], null, false])
  expect(book.lines[0]).toMatchObject({ first: '2026-10', rev: 3, prices: [{ month: '2026-10', amount: 1900.5, given: '2026-10-05' }], tasks: [{ code: 'TSK-1', done: true, flow: 'w', covers: true }] })
  expect(book.lines[0].months).toHaveLength(1)
  expect([bookFromRow(null), bookFromRow({ now: 'today' })]).toEqual([null, null])
})
