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
const answer = (ids: string[], more = {}): BillAnswer => { const lines = db.lines.filter(l => ids.includes(l.id)); return { ok: true, read: later(), lines, gone: ids.filter(i => !lines.some(l => l.id === i)), bills: [], was: null, ...more } }
const change = (id: string, fn: (l: BookLine) => BookLine | null) => { db = { ...db, lines: db.lines.flatMap(l => { const n = l.id === id ? fn(l) : l; return n ? [n] : [] }) } }
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.clearAllMocks()
  stack = [HOME]
  move(0)
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => { stack = [...stack.slice(0, on + 1), String(url)]; move(on + 1) })
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, url) => { stack[on] = String(url); move(on) })
  actions.saveMktSold.mockImplementation(async (id: string, rev: number, patch: Parameters<typeof patched>[1]) => { change(id, l => ({ ...patched(l, patch, db), rev: rev + 1 })); return answer([id]) })
  actions.addMktSold.mockImplementation(async (id: string, co: string, product: string, month: string) => {
    const g = db.goods.find(x => x.id === product)!
    db = { ...db, lines: [...db.lines, patched({ ...db.lines[0], id, co, product, name: g.name, note: '', kind: g.kind, first: month, last: null, over: 1, rev: 1, items: g.items, tasks: [], months: [], prices: [{ month, amount: g.price }] }, {}, db)] }
    return answer([id])
  })
  actions.cutMktSold.mockImplementation(async (id: string) => { change(id, () => null); return answer([id]) })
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
    actions.cutMktSold.mockImplementation(async (id: string) => { change(id, l => patched(l, { last: '2026-12' }, db)); return answer([id], { was: null }) })
    await press(line(9))
    await press(within(line(9)).getByRole('button', { name: 'Stop it from Jan' }))
    expect([line(9), said()]).toEqual([null, 'Monthly ads stoppedUndo'])
    await undo()
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(sampleLine(9), 1, { last: null }, false)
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

  it('another amount than the page showed: nothing is submitted, and the page shows it', async () => {
    draw({ at: CARRES })
    actions.submitMktBills.mockImplementationOnce(async () => { change(sampleLine(19), l => patched(l, { price: { month: '2026-12', amount: 3000 } }, db)); return { ok: false, reason: 'Product launch is RM 3,000.00 now: nothing was submitted.', book: { ...db, read: later() } } })
    await press(button('Submit bill'))
    expect([said(), screen.getByRole('contentinfo').textContent]).toEqual(['Product launch is RM 3,000.00 now: nothing was submitted.', 'RM 11,200Submit bill'])
  })

  it('it never got there: what is typed stays, and goes with the next thing done', async () => {
    draw({ at: CARRES })
    actions.saveMktSold.mockRejectedValueOnce(new Error('offline'))
    await press(line(19))
    await type(within(line(19)).getByRole('textbox', { name: 'What for' }), 'Raya')
    await wait(800)
    expect(said()).toBe('It could not be saved. Please try again.')
    expect((within(line(19)).getByRole('textbox', { name: 'What for' }) as HTMLInputElement).value).toBe('Raya')
    await act(async () => { fireEvent.blur(within(line(19)).getByRole('textbox', { name: 'What for' })) })
    expect(actions.saveMktSold.mock.calls.map(c => c[2])).toEqual([{ note: 'Raya' }, { note: 'Raya' }])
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
