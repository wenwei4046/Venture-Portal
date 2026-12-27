import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { BillAnswer } from '@/lib/marketing/bill-actions'
import { bookFromRow, patched, submittedOn, takenBack, type Book, type BookLine } from '@/lib/marketing/bill-book'
import { sampleBook, sampleBookRow, sampleCo, sampleGood, sampleLine, type BookRow } from '@/test/mkt-sample-billing'

// 2026-12-27 — Billing of Marketing View v2 (note 17), drawn with the handoff's sample on 24 December: every company's month by how
// its money stands, one company's bill, a line opened where it stands; what is typed is kept once the typing stops, on the count it
// was read at; a month submitted at the amounts that stood on the page, and taken back. The figures: lib/marketing/bill-book.test.ts.

const actions = vi.hoisted(() => ({
  readMktBills: vi.fn(), addMktSold: vi.fn(), saveMktSold: vi.fn(), cutMktSold: vi.fn(), restoreMktSold: vi.fn(), submitMktBills: vi.fn(), takeBackMktBills: vi.fn(),
}))
vi.mock('@/lib/marketing/bill-actions', () => actions)
const nav = vi.hoisted(() => ({ ears: new Set<() => void>(), router: { refresh: vi.fn() } }))
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react')
  const hear = (ear: () => void) => { nav.ears.add(ear); return () => { nav.ears.delete(ear) } }
  return {
    usePathname: () => '/marketing/billing',
    useRouter: () => nav.router,
    useSearchParams: () => { const q = useSyncExternalStore(hear, () => window.location.search, () => ''); return useMemo(() => new URLSearchParams(q), [q]) },
  }
})

import { DropHost } from '../frame/Drop'
import BillingPage from './BillingPage'

const HOME = '/marketing/billing'
const put = window.history.replaceState.bind(window.history)
let stack: string[] = [], on = 0
const move = (to: number) => { on = to; put(null, '', stack[on]); nav.ears.forEach(ear => ear()) }

/** What the database would hold: each call answers from it. */
let db: Book
/** A later reading than any before it, whichever test asks. */
let clock = 10
const later = () => { clock += 1; return clock }
const answer = (ids: string[], more = {}): BillAnswer => { const lines = db.lines.filter(l => ids.includes(l.id)); return { ok: true, read: later(), lines, gone: ids.filter(i => !lines.some(l => l.id === i)), bills: [], was: null, did: null, ...more } }
/** Refused, with the book as it stands. */
const refusal = (reason: string): BillAnswer => ({ ok: false, reason, book: { ...db, read: later() } })
const offline = async () => { throw new Error('offline') }
const change = (id: string, fn: (l: BookLine) => BookLine | null) => { db = { ...db, lines: db.lines.flatMap(l => { const n = l.id === id ? fn(l) : l; return n ? [n] : [] }) } }
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.clearAllMocks()
  stack = [HOME]
  move(0)
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => { stack = [...stack.slice(0, on + 1), String(url)]; move(on + 1) })
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, url) => { stack[on] = String(url); move(on) })
  // As mkt_sold_save: on the count the line was read at.
  actions.saveMktSold.mockImplementation(async (id: string, rev: number, patch: Parameters<typeof patched>[1]) => {
    const l = db.lines.find(x => x.id === id)
    if (l?.rev !== rev) return refusal(l ? `Mei changed ${l.name} since you opened it.` : 'That line is not on the bill any more.')
    change(id, x => ({ ...patched(x, patch, db), rev: rev + 1 }))
    return answer([id])
  })
  // As mkt_sold_add: under one id, once.
  actions.addMktSold.mockImplementation(async (id: string, co: string, product: string, month: string) => {
    if (db.lines.some(l => l.id === id)) return answer([id])
    const g = db.goods.find(x => x.id === product)!
    db = { ...db, lines: [...db.lines, patched({ ...db.lines[0], id, co, product, name: g.name, note: '', kind: g.kind, first: month, last: null, over: 1, rev: 1, items: g.items, tasks: [], months: [], prices: [{ month, amount: g.price, given: db.today }] }, {}, db)] }
    return answer([id])
  })
  actions.cutMktSold.mockImplementation(async (id: string) => { change(id, () => null); return answer([id], { did: 'removed' }) })
  actions.readMktBills.mockImplementation(async () => ({ ok: true, book: { ...db, read: later() } }))
  actions.submitMktBills.mockImplementation(async (month: string, lines: { id: string }[]) => {
    for (const { id } of lines) change(id, l => { const n = submittedOn(l, month, db.today); return { ...n, months: n.months.map(c => (c.month === month && c.bill ? { ...c, bill: { ...c.bill, id: `bill-${id}` } } : c)) } })
    return answer(lines.map(l => l.id), { bills: lines.map(l => ({ id: `bill-${l.id}`, line: l.id })) })
  })
  actions.takeBackMktBills.mockImplementation(async (_: string[], lines: string[]) => { for (const id of lines) change(id, l => takenBack(l, db.now, db)); return answer(lines) })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

const draw = ({ at = '', may = true, book = (r: BookRow) => r } = {}) => {
  if (at) { stack = [`${HOME}${at}`]; move(0) }
  db = { ...sampleBook(book), read: later() }
  return render(<DropHost><BillingPage book={db} may={may} /></DropHost>)
}
const press = async (el: Element) => { await act(async () => { fireEvent.pointerDown(el); fireEvent.click(el, { detail: 1 }) }) }
const key = async (el: Element, k: string) => { await act(async () => { fireEvent.keyDown(el, { key: k }) }) }
const type = async (el: Element, value: string) => { await act(async () => { fireEvent.change(el, { target: { value } }) }) }
const wait = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const card = (name: string) => screen.getByRole('region', { name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const line = (n: number) => document.querySelector(`[data-line="${sampleLine(n)}"]`) as HTMLElement
const said = () => [...document.querySelectorAll('[data-mv] [role=status]')].at(-1)?.textContent ?? ''
const undo = () => press(screen.getByRole('button', { name: 'Undo' }))
/** Carres: Social media package 3, Monthly ads for Dealers 9 and Kelana Jaya 14, Product launch 19 — the last to submit. */
const CARRES = '?co=CAR'

describe('every company', () => {
  it('the month by how its money stands, the most first; the figure, against the month before it', () => {
    draw()
    const rows = (name: string) => within(card(name)).getAllByRole('button').filter(x => x.textContent?.includes('RM ') && x.title).map(x => x.textContent)
    expect(rows('To submit')).toEqual(['Product launchRM 4,500', 'Fair packageRM 2,600', '2 postsRM 2,400'])
    expect(rows('Billed')).toEqual(['Social media package, Monthly ads, Outlet openingRM 7,400', 'HOOKKAProduct launchRM 4,500'])
    expect(rows('Paid')).toEqual(['Social media package, Monthly ads ×2RM 8,200', 'Monthly adsRM 1,900', 'Monthly adsRM 1,500'])
    const month = card('Dec 2026')
    expect(month.textContent).toMatch(/^DecemberRM33,0007,100RecurringRM 17,400One-timeRM 15,600/)
    expect(within(month).getByRole('button', { name: 'Dec 2026: RM 33,000, to submit' }).getAttribute('aria-pressed')).toBe('true')
    // Who has something to submit, among the companies.
    expect(screen.getAllByRole('button', { name: /, to submit$/ }).map(x => x.getAttribute('aria-label')).filter(x => !x?.includes('RM'))).toEqual(['Carres, to submit', 'Dreamcrafter, to submit', 'Houzs Century, to submit'])
  })

  it('a company opened from its row, the browser’s back; a month turned takes the other’s place; what is to come is so far', async () => {
    draw()
    await press(within(card('To submit')).getByRole('button', { name: /Product launch/ }))
    expect([window.location.search, stack.length]).toEqual(['?co=CAR', 2])
    expect(button('Carres, to submit').getAttribute('aria-current')).toBe('true')
    await press(button('All companies'))
    await press(within(card('Dec 2026')).getByRole('button', { name: /^Jan 2027/ }))
    expect(window.location.search).toBe('?m=2027-01')
    expect(card('Jan 2027').textContent).toContain('so far')
    expect(card('From 1 Jan')).toBeInTheDocument()
    await press(screen.getAllByRole('button', { name: 'This month' })[0])
    expect(window.location.search).toBe('')
  })

  it('Submit all: every company with something to submit is ticked, one is left out; three keys and it is done', async () => {
    draw()
    await press(button('Submit all'))
    const list = screen.getByRole('listbox', { name: 'Whose bills' })
    expect(within(list).getAllByRole('option').map(o => o.getAttribute('aria-selected'))).toEqual(['true', 'true', 'true'])
    expect(button('Submit RM 9,500')).toBeEnabled()
    await press(within(list).getAllByRole('option')[1])
    expect(actions.submitMktBills).not.toHaveBeenCalled()
    await press(button('Submit RM 6,900'))
    expect(actions.submitMktBills).toHaveBeenCalledExactlyOnceWith('2026-12', [{ id: sampleLine(19), amount: 4500 }, { id: sampleLine(21), amount: 2400 }])
    expect(said()).toContain('2 companies: submitted RM 6,900')
    expect(card('Submitted').textContent).toContain('RM 6,900')
    // Undo: the whole submission, taken back.
    await undo()
    expect(actions.takeBackMktBills).toHaveBeenCalledWith([`bill-${sampleLine(19)}`, `bill-${sampleLine(21)}`], [sampleLine(19), sampleLine(21)])
    expect(screen.queryByRole('region', { name: 'Submitted' })).toBeNull()
  })

  it('New bill opens a company — from a month gone by, this month’s; Venture reads the list again', async () => {
    draw({ at: '?m=2026-10' })
    await press(button('New bill'))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['2990 Home', 'Carres', 'Dreamcrafter', 'HOOKKAHookka Industries', 'Houzs Century', 'The Conts', 'OHANAOhana', 'CMICMI'])
    await press(screen.getByRole('option', { name: /Ohana/ }))
    expect(window.location.search).toBe('?co=OHN')
    expect(screen.getByText('Choose a product')).toBeInTheDocument()
    actions.readMktBills.mockResolvedValue({ ok: true, book: { ...db, read: later(), cos: db.cos.slice(0, 2) } })
    await press(button(/^8 companies, from Venture/))
    expect(said()).toBe('2 companies, up to date with Venture')
  })

  it('no bills; an earlier month with something still to submit says so', () => {
    draw({ at: '?m=2027-02', book: r => ({ ...r, lines: [] }) })
    expect(screen.getByText('No bills')).toBeInTheDocument()
    cleanup()
    // Hookka's of December, never submitted, seen from January.
    draw({ at: '?m=2027-01' })
    expect(screen.getAllByRole('button', { name: 'Dec 2026. Dec 2026 is still to submit' })[0]).toBeEnabled()
  })
})

describe('one company’s bill', () => {
  it('its products at the left, its bill at the right: every month and once apart; the foot', () => {
    draw({ at: CARRES })
    expect(within(card('Product list')).getAllByRole('button').map(x => x.textContent)).toEqual([
      '2 postsReels video ×2RM 2,400', 'Social media packageReels video ×2, Social media poster ×4RM 3,900per month', 'Fair packageFair booth, Banner ×2, Media buyingRM 2,600',
      'Product launchProduct photos, Landing page, Reels videoRM 4,500', 'Monthly adsMedia buying, Social media poster ×2RM 1,900per month', 'Outlet openingBanner ×2, Reels video, Social media poster ×3RM 3,200'])
    expect(card('Recurring').textContent).toContain('RM 8,200')
    expect(card('One-time').textContent).toContain('RM 4,500')
    expect(screen.getByRole('contentinfo').textContent).toBe('RM 12,700Submit bill')
    expect(within(line(9)).getByRole('img', { name: 'Paid 10 Dec · HV-INV-202612-0102' })).toBeInTheDocument()
  })

  it('a product put on it at its list price: seen at once, its price ready to be typed; kept under one id', async () => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia
    draw({ at: CARRES })
    await press(button('Add Fair package'))
    const [id, co, product, month] = actions.addMktSold.mock.calls[0]
    expect([co, product, month]).toEqual([sampleCo('CAR'), sampleGood('Fair package'), '2026-12'])
    const it = document.querySelector(`[data-line="${id}"]`) as HTMLElement
    const price = within(it).getByRole('textbox', { name: 'Price in RM' })
    expect([(price as HTMLInputElement).value, document.activeElement === price]).toEqual(['2,600', true])
    // What is typed is kept once, when the typing stops.
    await type(price, '27')
    await type(price, '2750.5')
    expect(actions.saveMktSold).not.toHaveBeenCalled()
    expect(it.textContent).toContain('List 2,600')
    await wait(800)
    expect(actions.saveMktSold).toHaveBeenCalledExactlyOnceWith(id, 1, { price: { month: '2026-12', amount: 2750.5 } }, true)
    // Enter closes it, and gives the focus back.
    await key(price, 'Enter')
    expect([it.textContent, document.activeElement?.textContent]).toEqual(['Fair packageRM 2,750.50', 'Fair package'])
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  // 27 Dec 2026 (PR 15): as a phone puts one on — the list has the screen, and is a step for its Back.
  it('no room beside the bill: the product list opens over it, a layer; a product put on closes it, its line open', async () => {
    draw({ at: CARRES })
    const over = () => screen.queryByRole('dialog', { name: 'Product list' })
    await press(button('Add a product'))
    expect(over()).toBeInTheDocument()
    await key(document.body, 'Escape')
    expect([over(), window.location.search]).toEqual([null, CARRES])
    await press(button('Add a product'))
    await press(within(over()!).getByRole('button', { name: 'Add Fair package' }))
    const [id] = actions.addMktSold.mock.calls[0]
    expect([over(), document.querySelector(`[data-line="${id}"]`)?.hasAttribute('data-on')]).toEqual([null, true])
  })

  it('a double press, or a key held down, puts it on once; the second of two that closed the list submits nothing', async () => {
    draw({ at: CARRES })
    const add = button('Add Fair package')
    await act(async () => { fireEvent.click(add, { detail: 1 }); fireEvent.click(add, { detail: 2 }) })
    expect(actions.addMktSold).toHaveBeenCalledTimes(1)
    expect([fireEvent.keyDown(add, { key: 'Enter' }), fireEvent.keyDown(add, { key: 'Enter', repeat: true })]).toEqual([true, false])
    await act(async () => { fireEvent.click(button('Submit bill'), { detail: 2 }) })
    expect(actions.submitMktBills).not.toHaveBeenCalled()
    await press(button('Submit bill'))
    expect(actions.submitMktBills).toHaveBeenCalledTimes(1)
  })

  it('what for and a price typed one after the other go as one; the bill goes at the price typed a moment before', async () => {
    draw({ at: CARRES })
    await press(line(19))
    await type(within(line(19)).getByRole('textbox', { name: 'What for' }), 'Raya sofa')
    await type(within(line(19)).getByRole('textbox', { name: 'Price in RM' }), '5000')
    await press(button('Submit bill'))
    expect(actions.saveMktSold).toHaveBeenCalledExactlyOnceWith(sampleLine(19), 1, { note: 'Raya sofa', price: { month: '2026-12', amount: 5000 } }, true)
    expect(actions.submitMktBills).toHaveBeenCalledExactlyOnceWith('2026-12', [{ id: sampleLine(19), amount: 5000 }])
    expect(actions.saveMktSold.mock.invocationCallOrder[0]).toBeLessThan(actions.submitMktBills.mock.invocationCallOrder[0])
    expect(said()).toContain('Carres: submitted RM 5,000')
    expect(screen.getByRole('contentinfo').textContent).toBe('RM 13,200Submitted')
  })

  it('no price, no bill: the button says why', async () => {
    draw({ at: CARRES })
    await press(line(19))
    await type(within(line(19)).getByRole('textbox', { name: 'Price in RM' }), '')
    expect(button('Submit bill')).toBeDisabled()
    expect(button('Submit bill').title).toBe('A price is missing')
    await press(document.body)
    expect(line(19).textContent).toContain('No price')
  })

  it('every month or once, until when, over how many months: kept as they are picked', async () => {
    draw({ at: CARRES })
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'All at once' }))
    await press(screen.getByRole('option', { name: 'Over 3 months' }))
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(19), 1, { over: 3 }, false)
    expect(line(19).textContent).toContain('RM 1,500 this month')
    await press(within(line(19)).getByRole('button', { name: 'Recurring' }))
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(19), 2, { kind: 'recurring' }, false)
    expect(within(card('Recurring')).getByRole('button', { name: 'Product launch' }).getAttribute('aria-expanded')).toBe('true')
    await press(within(line(19)).getByRole('button', { name: 'Until stopped' }))
    await press(screen.getByRole('option', { name: 'Until Mar 2027' }))
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(19), 3, { last: '2027-03' }, false)
  })

  it('a price emptied is none, whatever it was before: the box is empty, and the list price is offered', async () => {
    draw({ at: `${CARRES}&m=2027-01` })
    await press(line(9))
    const price = () => within(line(9)).getByRole('textbox', { name: 'Price in RM' }) as HTMLInputElement
    expect(price().value).toBe('2,400')
    await type(price(), '')
    await act(async () => { fireEvent.blur(price()) })
    expect([price().value, within(line(9)).queryByRole('button', { name: 'List 1,900' }) !== null]).toEqual(['', true])
    await press(within(line(9)).getByRole('button', { name: 'List 1,900' }))
    expect([price().value, actions.saveMktSold.mock.calls.map(c => c[2])]).toEqual(['1,900', [{ price: { month: '2027-01', amount: null } }, { price: { month: '2027-01', amount: 1900 } }]])
  })

  it('a one-time price over some months, part of it submitted: read, not typed; stopped, it goes on whole', async () => {
    const over = (last: string | null, submitted: boolean) => (r: BookRow) => ({ ...r, lines: r.lines.map(l => (l.id !== sampleLine(19) ? l : {
      ...l, over: 3, last, months: ['2026-12', '2027-01', '2027-02'].filter(m => !last || `${m}-01` <= last).map((m, i) => ({
        month: `${m}-01`, part: i + 1, amount: 1500, is: i ? 'soon' : submitted ? 'sub' : 'open', bill: !i && submitted ? { id: 'b19', on: '2026-12-20', by: 'Rachel', no: null, billed: null, paid: null } : null })),
    })) })
    draw({ at: `${CARRES}&m=2027-01`, book: over(null, true) })
    await press(line(19))
    expect(within(line(19)).queryByRole('textbox', { name: /Price/ })).toBeNull()
    expect(within(line(19)).getByRole('textbox', { name: 'What for' })).toBeInTheDocument()
    expect(line(19).textContent).toContain('RM 1,500 of 4,500')
    cleanup()
    draw({ at: CARRES, book: over('2026-12-01', false) })
    expect(line(19).textContent).toContain('1 of 3 · until Dec 2026')
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Until Dec 2026' }))
    await press(screen.getByRole('option', { name: 'Over 2 months' }))
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(19), 1, { over: 2 }, false)
    expect(line(19).textContent).toContain('RM 2,250 this month')
    cleanup()
    draw({ at: CARRES, book: over('2026-12-01', true) })
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Until Dec 2026' }))
    await press(screen.getByRole('option', { name: 'All 3 months' }))
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(19), 1, { last: null }, false)
  })

  it('removed, and put back; a line billed before is stopped from this month on', async () => {
    draw({ at: CARRES })
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Remove' }))
    expect(actions.cutMktSold).toHaveBeenCalledExactlyOnceWith(sampleLine(19), 1, '2026-12')
    expect([line(19), said()]).toEqual([null, 'Product launch removedUndo'])
    actions.restoreMktSold.mockImplementation(async (id: string) => { db = { ...db, lines: [...db.lines, sampleBook().lines[18]] }; return answer([id]) })
    await undo()
    expect(actions.restoreMktSold).toHaveBeenCalledExactlyOnceWith(sampleLine(19))
    expect(line(19)).toBeInTheDocument()
    cleanup()
    draw({ at: `${CARRES}&m=2027-01` })
    actions.cutMktSold.mockImplementation(async (id: string) => { change(id, l => patched(l, { last: '2026-12' }, db)); return answer([id], { did: 'stopped', was: null }) })
    await press(line(9))
    await press(within(line(9)).getByRole('button', { name: 'Stop it from Jan' }))
    expect([line(9), said()]).toEqual([null, 'Monthly ads stoppedUndo'])
    await undo()
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(9), 1, { last: null }, false)
  })

  it('somebody submitted it meanwhile: it is not removed, that is said, and it shows as submitted', async () => {
    draw({ at: CARRES })
    actions.cutMktSold.mockImplementationOnce(async (id: string) => { change(id, l => submittedOn(l, '2026-12', db.today)); return refusal('Dec 2026 is submitted already: take it back first.') })
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Remove' }))
    expect([said(), within(line(19)).getByRole('img').getAttribute('aria-label')]).toEqual(['Dec 2026 is submitted already: take it back first.', 'Submitted 24 Dec'])
    cleanup()
    // Which of the two it was, the database says: this page knew of no month submitted.
    draw({ at: CARRES })
    actions.cutMktSold.mockImplementationOnce(async (id: string) => { change(id, l => ({ ...l, first: '2026-11', last: '2026-11', months: [] })); return answer([id], { did: 'stopped', was: '2027-03' }) })
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Remove' }))
    expect(said()).toBe('Product launch stoppedUndo')
    await undo()
    expect([actions.restoreMktSold.mock.calls.length, actions.saveMktSold.mock.lastCall?.[2]]).toEqual([0, { last: '2027-03' }])
  })

  it('taken back until Finance has it on an invoice — a draft of theirs too', async () => {
    const sub = (no: string | null) => (r: BookRow) => ({ ...r, lines: r.lines.map(l => (l.id === sampleLine(9) ? { ...l, months: l.months.map(c => (c.month === '2026-12-01' ? { ...c, is: 'sub', bill: { id: 'b9', on: '2026-12-20', by: 'Rachel', no, billed: null, paid: null } } : c)) } : l)) })
    draw({ at: CARRES, book: sub(null) })
    await press(line(9))
    expect(line(9).textContent).toContain('With FinanceSubmitted 20 Dec')
    await press(within(line(9)).getByRole('button', { name: 'Take it back' }))
    expect(actions.takeBackMktBills).toHaveBeenCalledExactlyOnceWith(['b9'], [sampleLine(9)])
    expect(said()).toContain('Monthly ads taken back')
    expect(within(line(9)).getByRole('textbox', { name: 'Price in RM' })).toBeInTheDocument()
    cleanup()
    draw({ at: CARRES, book: sub('HV-INV-202612-0140') })
    await press(line(9))
    expect(line(9).textContent).toContain('HV-INV-202612-0140Submitted 20 Dec')
    expect(within(line(9)).queryByRole('button', { name: 'Take it back' })).toBeNull()
  })

  it('Start the tasks: New Task for this company, with this line; those made already first; a workflow nobody saved waits', async () => {
    draw({ at: CARRES })
    await press(line(19))
    expect(within(line(19)).getByRole('link', { name: 'Start the tasks' }).getAttribute('href')).toBe(`/marketing/new?sub=CAR&sold=${sampleLine(19)}`)
    cleanup()
    draw({ at: CARRES, book: r => ({ ...r, lines: r.lines.map(l => (l.id === sampleLine(19) ? { ...l, tasks: [{ id: 't1', code: 'TSK-CAR-2612-001', name: 'CNY photos', done: false }] } : l)) }) })
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Tasks: 1' }))
    expect(screen.getAllByRole('menuitem').map(x => [x.textContent, x.getAttribute('href')])).toEqual([['CNY photosTSK-CAR-2612-001', '/marketing/projects/TSK-CAR-2612-001'], ['Start again', `/marketing/new?sub=CAR&sold=${sampleLine(19)}`]])
    cleanup()
    // Made of its own workflows: only the rest is still to start; all of them, nothing.
    const made = (n: number) => (r: BookRow) => ({ ...r, lines: r.lines.map(l => (l.id === sampleLine(19) ? { ...l, tasks: (l.items as { flow: string }[]).slice(0, n).map((i, k) => ({ id: `t${k}`, code: `TSK-${k}`, name: 'A task', done: false, flow: i.flow, covers: true })) } : l)) })
    for (const [n, last] of [[2, 'Start the rest'], [3, 'A taskTSK-2']] as const) {
      draw({ at: CARRES, book: made(n) })
      await press(line(19))
      await press(within(line(19)).getByRole('button', { name: `Tasks: ${n}` }))
      expect(screen.getAllByRole('menuitem').at(-1)?.textContent).toBe(last)
      cleanup()
    }
    draw({ at: CARRES, book: r => ({ ...r, lines: r.lines.map(l => ({ ...l, items: [{ name: 'Media buying', icon: 'ads', n: 1, flow: 'w', saved: false }] })) }) })
    await press(line(19))
    expect(within(line(19)).getByRole('button', { name: 'Save Media buying in Builder first' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('a month gone by: its figures at the left, nothing added; what was never submitted still goes', async () => {
    draw({ at: `${CARRES}&m=2026-11`, book: r => ({ ...r, lines: r.lines.map(l => (l.id === sampleLine(16) ? { ...l, months: l.months.map(c => ({ ...c, is: 'open', bill: null })) } : l)) }) })
    expect(screen.queryByRole('region', { name: 'Product list' })).toBeNull()
    expect(card('Carres, Nov 2026')).toBeInTheDocument()
    await press(button('Submit bill'))
    expect(actions.submitMktBills).toHaveBeenCalledExactlyOnceWith('2026-11', [{ id: sampleLine(16), amount: 2400 }])
  })

  /** Carres' November: 11.11 never submitted, at this price. */
  const never = (amount: number | null) => (r: BookRow): BookRow => ({ ...r, lines: r.lines.map(l => (l.id !== sampleLine(16) ? l : { ...l, prices: [{ month: '2026-11-01', amount, given: '2026-11-01' }], months: l.months.map(c => ({ ...c, amount, is: 'open', bill: null })) })) })
  it('a line in a month gone by is read: no price, no words, nothing stopped from there', async () => {
    draw({ at: `${CARRES}&m=2026-11`, book: never(2400) })
    await press(line(16))
    expect([within(line(16)).queryAllByRole('textbox').length, within(line(16)).queryByRole('button', { name: /Remove|Stop it/ }), line(16).textContent]).toEqual([0, null, expect.stringContaining('RM 2,400')])
    // Monthly ads: between two months it was billed in, this one never was.
    cleanup()
    draw({ at: `${CARRES}&m=2026-11`, book: r => ({ ...r, lines: r.lines.map(l => (l.id !== sampleLine(9) ? l : { ...l, months: l.months.map(c => (c.month === '2026-11-01' ? { ...c, is: 'open', bill: null } : c)) })) }) })
    await press(line(9))
    expect(within(line(9)).queryByRole('button', { name: /Remove|Stop it/ })).toBeNull()
  })

  it('…but one without a price is given it there, from that month on: the box stays while it is typed', async () => {
    draw({ at: `${CARRES}&m=2026-11`, book: never(null) })
    expect(button('Submit bill').title).toBe('A price is missing')
    await press(line(16))
    const price = () => within(line(16)).getByRole('textbox', { name: 'Price in RM' }) as HTMLInputElement
    await type(price(), '2')
    await wait(800)
    await type(price(), '2300')
    await wait(800)
    expect(actions.saveMktSold.mock.calls.map(c => c.slice(1, 3))).toEqual([[1, { price: { month: '2026-11', amount: 2 } }], [2, { price: { month: '2026-11', amount: 2300 } }]])
    expect([price().value, within(line(16)).queryByRole('textbox', { name: 'What for' })]).toEqual(['2300', null])
    await press(button('Submit bill'))
    expect(actions.submitMktBills).toHaveBeenCalledExactlyOnceWith('2026-11', [{ id: sampleLine(16), amount: 2300 }])
  })

  it('a month Finance has closed: its button says why, and nothing of it is still to submit', async () => {
    const shut = (r: BookRow): BookRow => ({ ...never(2400)(r), closed: ['2026-11-01'] })
    draw({ at: `${CARRES}&m=2026-11`, book: shut })
    expect([button('Submit bill'), button('Submit bill').title].map(x => (typeof x === 'string' ? x : (x as HTMLButtonElement).disabled))).toEqual([true, 'Finance has closed Nov 2026'])
    expect(button('Carres')).toBeInTheDocument()
    cleanup()
    draw({ at: CARRES, book: shut })
    expect(screen.getAllByRole('button', { name: /^Nov 2026/ }).map(x => x.getAttribute('aria-label'))).toEqual(['Nov 2026', 'Nov 2026'])
    cleanup()
    // Two companies with something never submitted in it: nothing to submit together either.
    draw({ at: '?m=2026-11', book: r => ({ ...shut(r), lines: shut(r).lines.map(l => (l.id === sampleLine(17) ? { ...l, months: l.months.map(c => ({ ...c, is: 'open', bill: null })) } : l)) }) })
    expect([within(card('To submit')).getAllByRole('button').length, screen.queryByRole('button', { name: 'Submit all' })]).toEqual([2, null])
  })
})

describe('two at once, and nobody', () => {
  it('somebody changed something else of the line meanwhile: this one goes on top of it', async () => {
    draw({ at: CARRES })
    actions.saveMktSold.mockImplementationOnce(async () => { change(sampleLine(19), l => ({ ...l, note: 'Hari Raya', rev: 5 })); return { ok: false, reason: 'Mei changed Product launch since you opened it.', book: { ...db, read: later() } } })
    await press(line(19))
    await type(within(line(19)).getByRole('textbox', { name: 'Price in RM' }), '4000')
    await wait(800)
    expect(actions.saveMktSold.mock.calls.map(c => [c[1], c[2]])).toEqual([[1, { price: { month: '2026-12', amount: 4000 } }], [5, { price: { month: '2026-12', amount: 4000 } }]])
    expect((within(line(19)).getByRole('textbox', { name: 'What for' }) as HTMLInputElement).value).toBe('Hari Raya')
  })

  it('both changed the price: theirs stands, that is said, and Undo puts this one’s there', async () => {
    draw({ at: CARRES })
    actions.saveMktSold.mockImplementationOnce(async () => { change(sampleLine(19), l => ({ ...patched(l, { price: { month: '2026-12', amount: 3000 } }, db), rev: 5 })); return { ok: false, reason: 'Mei changed Product launch since you opened it.', book: { ...db, read: later() } } })
    await press(line(19))
    const price = () => within(line(19)).getByRole('textbox', { name: 'Price in RM' }) as HTMLInputElement
    await type(price(), '4000')
    await act(async () => { fireEvent.blur(price()) })
    await wait(800)
    expect([price().value, said(), actions.saveMktSold.mock.calls.length]).toEqual(['3,000', 'Mei changed Product launch since you opened it.Undo', 1])
    await undo()
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(19), 5, { price: { month: '2026-12', amount: 4000 } }, false)
    expect(price().value).toBe('4,000')
  })

  it('the page drawn again with theirs before this one’s is kept: it is not written over, that is said, and Undo puts this one’s there', async () => {
    const { rerender } = draw({ at: CARRES })
    await press(line(19))
    const price = () => within(line(19)).getByRole('textbox', { name: 'Price in RM' }) as HTMLInputElement
    await type(price(), '4000')
    change(sampleLine(19), l => ({ ...patched(l, { price: { month: '2026-12', amount: 3000 } }, db), rev: 5 }))
    rerender(<DropHost><BillingPage book={{ ...db, read: later() }} may /></DropHost>)
    await act(async () => { fireEvent.blur(price()) })
    expect(actions.saveMktSold.mock.calls.map(c => c[1])).toEqual([1])
    expect([price().value, said(), db.lines.find(l => l.id === sampleLine(19))?.prices[0].amount]).toEqual(['3,000', 'Mei changed Product launch since you opened it.Undo', 3000])
    await undo()
    expect([actions.saveMktSold.mock.lastCall?.[1], db.lines.find(l => l.id === sampleLine(19))?.prices[0].amount, price().value]).toEqual([5, 4000, '4,000'])
  })

  it('typed on while the last of it is on its way: one’s own change is nobody else’s', async () => {
    draw({ at: CARRES })
    let go = () => undefined as void
    const real = actions.saveMktSold.getMockImplementation()!
    actions.saveMktSold.mockImplementationOnce(async (...of: unknown[]) => { await new Promise<void>(next => { go = next }); return real(...of) })
    await press(line(19))
    const price = within(line(19)).getByRole('textbox', { name: 'Price in RM' }) as HTMLInputElement
    await type(price, '40')
    await wait(800)
    await type(price, '4000')
    await wait(800)
    expect(actions.saveMktSold).toHaveBeenCalledTimes(1)
    await act(async () => { go() })
    expect(actions.saveMktSold.mock.calls.map(c => [c[1], c[2].price.amount])).toEqual([[1, 40], [2, 4000]])
    expect([price.value, said()]).toEqual(['4000', ''])
  })

  it('another amount than the page showed: nothing is submitted, and the page shows it', async () => {
    draw({ at: CARRES })
    actions.submitMktBills.mockImplementationOnce(async () => { change(sampleLine(19), l => patched(l, { price: { month: '2026-12', amount: 3000 } }, db)); return { ok: false, reason: 'Product launch is RM 3,000.00 now: nothing was submitted.', book: { ...db, read: later() } } })
    await press(button('Submit bill'))
    expect([said(), screen.getByRole('contentinfo').textContent]).toEqual(['Product launch is RM 3,000.00 now: nothing was submitted.', 'RM 11,200Submit bill'])
  })

  it('it never got there: what is typed stays, that is said once, and it is asked again until somebody answers', async () => {
    draw({ at: CARRES })
    const real = actions.saveMktSold.getMockImplementation()!
    actions.saveMktSold.mockImplementation(offline)
    await press(line(19))
    const note = () => within(line(19)).getByRole('textbox', { name: 'What for' }) as HTMLInputElement
    await type(note(), 'Raya')
    await wait(800)
    expect([said(), note().value]).toEqual(['It could not be saved. Please try again.', 'Raya'])
    await wait(4000)
    expect(said()).toBe('')
    await wait(1100)
    const asked = actions.saveMktSold.mock.calls.length
    expect([asked > 2, said()]).toEqual([true, ''])
    actions.saveMktSold.mockImplementation(real)
    await wait(5100)
    expect([actions.saveMktSold.mock.calls.length, actions.saveMktSold.mock.lastCall?.slice(0, 3), db.lines.find(l => l.id === sampleLine(19))?.note]).toEqual([asked + 1, [sampleLine(19), 1, { note: 'Raya' }], 'Raya'])
    await wait(20000)
    expect(actions.saveMktSold).toHaveBeenCalledTimes(asked + 1)
  })

  it('the bill pressed after a price nobody answered: it is not submitted, that is said — nothing reads Submitted', async () => {
    draw({ at: CARRES })
    const real = actions.saveMktSold.getMockImplementation()!
    actions.saveMktSold.mockImplementation(offline)
    await press(line(19))
    await type(within(line(19)).getByRole('textbox', { name: 'Price in RM' }), '5000')
    await press(button('Submit bill'))
    expect([said(), screen.getByRole('contentinfo').textContent, actions.submitMktBills.mock.calls.length]).toEqual(['It could not be saved: nothing was submitted.', 'RM 13,200Submit bill', 0])
    // Everything else done meanwhile goes the same way, each by its name; what was typed stays.
    await press(button('Add Fair package'))
    expect(said()).toBe('It could not be saved: Fair package was not added.')
    expect(screen.getByRole('contentinfo').textContent).toBe('RM 13,200Submit bill')
    actions.saveMktSold.mockImplementation(real)
    await wait(5100)
    expect(db.lines.find(l => l.id === sampleLine(19))?.prices[0].amount).toBe(5000)
    expect([actions.submitMktBills.mock.calls.length, actions.addMktSold.mock.calls.length]).toEqual([0, 0])
    await press(button('Submit bill'))
    expect(actions.submitMktBills).toHaveBeenCalledExactlyOnceWith('2026-12', [{ id: sampleLine(19), amount: 5000 }])
    expect(screen.getByRole('contentinfo').textContent).toBe('RM 13,200Submitted')
  })

  it('nobody answers Submit itself: the book is read, and says whether it was', async () => {
    draw({ at: CARRES })
    actions.submitMktBills.mockImplementationOnce(offline)
    await press(button('Submit bill'))
    expect([said(), screen.getByRole('contentinfo').textContent, actions.submitMktBills.mock.calls.length]).toEqual(['No answer came back: nothing was submitted.', 'RM 12,700Submit bill', 1])
    // It was, its answer lost: it reads so, and is taken back as any other.
    const real = actions.submitMktBills.getMockImplementation()!
    actions.submitMktBills.mockImplementationOnce(async (...of: unknown[]) => { await real(...of); throw new Error('lost') })
    await press(button('Submit bill'))
    expect([said(), screen.getByRole('contentinfo').textContent]).toEqual(['Carres: submitted RM 4,500Undo', 'RM 12,700Submitted'])
    await undo()
    expect(actions.takeBackMktBills).toHaveBeenCalledWith([`bill-${sampleLine(19)}`], [sampleLine(19)])
  })

  it('…nor can the book be read: nothing reads Submitted until somebody says so', async () => {
    draw({ at: CARRES })
    const real = actions.submitMktBills.getMockImplementation()!
    actions.submitMktBills.mockImplementationOnce(async (...of: unknown[]) => { await real(...of); throw new Error('lost') })
    const reads = actions.readMktBills.getMockImplementation()!
    actions.readMktBills.mockImplementation(offline)
    await press(button('Submit bill'))
    expect([said(), screen.getByRole('contentinfo').textContent]).toEqual(['No answer came back. Please try again.', 'RM 12,700Submit bill'])
    actions.readMktBills.mockImplementation(reads)
    // Pressed again meanwhile, it is not sent twice.
    await press(button('Submit bill'))
    expect([said(), screen.getByRole('contentinfo').textContent, actions.submitMktBills.mock.calls.length]).toEqual(['Carres: submitted RM 4,500Undo', 'RM 12,700Submitted', 1])
  })

  it('…read in a while by itself', async () => {
    draw({ at: CARRES })
    const real = actions.submitMktBills.getMockImplementation()!
    actions.submitMktBills.mockImplementationOnce(async (...of: unknown[]) => { await real(...of); throw new Error('lost') })
    actions.readMktBills.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
    await press(button('Submit bill'))
    expect(screen.getByRole('contentinfo').textContent).toBe('RM 12,700Submit bill')
    await wait(5100)
    expect([said(), screen.getByRole('contentinfo').textContent, actions.submitMktBills.mock.calls.length]).toEqual(['Carres: submitted RM 4,500Undo', 'RM 12,700Submitted', 1])
  })

  it('nobody answers Remove, or Take it back: they are drawn where they are so', async () => {
    draw({ at: CARRES })
    actions.cutMktSold.mockImplementationOnce(offline)
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Remove' }))
    expect([said(), line(19) !== null]).toEqual(['No answer came back: Product launch was not removed.', true])
    actions.cutMktSold.mockImplementationOnce(async (id: string) => { change(id, () => null); throw new Error('lost') })
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Remove' }))
    expect([said(), line(19)]).toEqual(['Product launch removedUndo', null])
    cleanup()
    draw({ at: CARRES })
    await press(button('Submit bill'))
    actions.takeBackMktBills.mockImplementationOnce(offline)
    await press(line(19))
    await press(within(line(19)).getByRole('button', { name: 'Take it back' }))
    expect([said(), screen.getByRole('contentinfo').textContent]).toEqual(['No answer came back: Product launch was not taken back.', 'RM 12,700Submitted'])
  })

  it('a product whose answer was lost is on the bill once: asked again under its own id, and it stays until somebody answers', async () => {
    draw({ at: CARRES })
    const real = actions.addMktSold.getMockImplementation()!
    actions.addMktSold.mockImplementationOnce(async (...of: unknown[]) => { await real(...of); throw new Error('lost') })
    const fairs = () => screen.queryAllByRole('button', { name: 'Fair package' }).length
    await press(button('Add Fair package'))
    expect([actions.addMktSold.mock.calls.length, new Set(actions.addMktSold.mock.calls.map(c => c[0])).size, fairs(), db.lines.filter(l => l.name === 'Fair package' && l.co === sampleCo('CAR')).length]).toEqual([2, 1, 1, 1])
    // Nobody at all: the line stays, with the price typed on it; both are kept once somebody answers.
    actions.addMktSold.mockImplementation(offline)
    await press(button('Add 2 posts'))
    expect(said()).toBe('It could not be saved. Please try again.')
    const id = actions.addMktSold.mock.lastCall?.[0] as string
    const it = () => document.querySelector(`[data-line="${id}"]`) as HTMLElement
    await type(within(it()).getByRole('textbox', { name: 'Price in RM' }), '2000')
    await wait(800)
    expect(actions.saveMktSold).not.toHaveBeenCalled()
    actions.addMktSold.mockImplementation(real)
    await wait(5100)
    expect([actions.addMktSold.mock.lastCall?.[0], actions.saveMktSold.mock.calls.map(c => c.slice(0, 3)), db.lines.find(l => l.id === id)?.prices[0].amount]).toEqual([id, [[id, 1, { price: { month: '2026-12', amount: 2000 } }]], 2000])
  })

  it('a product refused goes, with what was typed on it', async () => {
    draw({ at: CARRES })
    actions.addMktSold.mockImplementationOnce(async () => refusal('That product is not on the list any more.'))
    await press(button('Add Fair package'))
    expect([said(), screen.queryByRole('button', { name: 'Fair package' })]).toEqual(['That product is not on the list any more.', null])
  })

  it('a line somebody removed: what was typed on it is not lost unsaid', async () => {
    const { rerender } = draw({ at: CARRES })
    await press(line(19))
    await type(within(line(19)).getByRole('textbox', { name: 'What for' }), 'Raya')
    change(sampleLine(19), () => null)
    rerender(<DropHost><BillingPage book={{ ...db, read: later() }} may /></DropHost>)
    await wait(800)
    expect([line(19), said()]).toEqual([null, 'Product launch is not on the bill any more.'])
  })

  it('an answer read before a later one is not taken: the page drawn again with an old book changes nothing', async () => {
    const { rerender } = draw({ at: CARRES })
    await press(button('Submit bill'))
    const old = bookFromRow(sampleBookRow()) as Book
    rerender(<DropHost><BillingPage book={{ ...old, read: 2 }} may /></DropHost>)
    expect(screen.getByRole('contentinfo').textContent).toBe('RM 12,700Submitted')
  })

  it('the window back: read again once nothing is on its way — what Finance billed meanwhile shows, what is typed stays', async () => {
    const { rerender } = draw({ at: CARRES })
    const back = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await back()
    expect(nav.router.refresh).toHaveBeenCalledTimes(1)
    await press(line(19))
    await type(within(line(19)).getByRole('textbox', { name: 'What for' }), 'Raya')
    await back()
    expect(nav.router.refresh).toHaveBeenCalledTimes(1)
    await wait(800)
    expect([actions.saveMktSold.mock.calls.length, nav.router.refresh.mock.calls.length]).toEqual([1, 2])
    await type(within(line(19)).getByRole('textbox', { name: 'What for' }), 'Raya sofa')
    change(sampleLine(9), l => ({ ...l, months: l.months.map(c => (c.month === '2026-12' && c.bill ? { ...c, is: 'paid' as const, bill: { ...c.bill, no: 'HV-INV-202612-0999', paid: '2026-12-24' } } : c)) }))
    rerender(<DropHost><BillingPage book={{ ...db, read: later() }} may /></DropHost>)
    expect(within(line(9)).getByTitle(/HV-INV-202612-0999/)).toBeInTheDocument()
    expect((within(line(19)).getByRole('textbox', { name: 'What for' }) as HTMLInputElement).value).toBe('Raya sofa')
  })

  it('while viewing as somebody: everything to read, nothing to change', async () => {
    draw({ at: CARRES, may: false })
    expect([screen.queryByRole('region', { name: 'Product list' }), screen.queryByRole('button', { name: 'Submit bill' })]).toEqual([null, null])
    await press(line(19))
    expect(within(line(19)).queryAllByRole('textbox')).toEqual([])
    expect(within(line(19)).queryByRole('button', { name: 'Remove' })).toBeNull()
    cleanup()
    draw({ may: false })
    expect([screen.queryByRole('button', { name: 'New bill' }), screen.queryByRole('button', { name: 'Submit all' })]).toEqual([null, null])
  })

  it('Esc closes the line and gives the focus back to it; a press beside it closes it too', async () => {
    draw({ at: CARRES })
    await press(within(line(19)).getByRole('button', { name: 'Product launch' }))
    const note = within(line(19)).getByRole('textbox', { name: 'What for' })
    note.focus()
    await key(note, 'Escape')
    expect([line(19).hasAttribute('data-on'), document.activeElement?.textContent]).toEqual([false, 'Product launch'])
    await press(line(9))
    await press(line(14))
    expect([line(9).hasAttribute('data-on'), line(14).hasAttribute('data-on')]).toEqual([false, true])
    await press(screen.getByRole('contentinfo'))
    expect(line(14).hasAttribute('data-on')).toBe(false)
  })
})
