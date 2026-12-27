import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { BillAnswer } from '@/lib/marketing/bill-actions'
import { boardFromRow } from '@/lib/marketing/board'
import { againFrom, bookFromRow, cutFrom, monthName, patched, submittedOn, takenBack, type Book, type BookLine, type LinePatch } from '@/lib/marketing/bill-book'
import { flowPeople } from '@/lib/marketing/flows'
import { packFlowsFromRow, packsFromRow } from '@/lib/marketing/packs'
import { sampleBoard } from '@/test/mkt-sample'
import { sampleBookRow, sampleCo, sampleGood, sampleLine, samplePackRow, type BookRow } from '@/test/mkt-sample-billing'
import { sampleWorkflows } from '@/test/mkt-sample-newtask'

// 2026-12-27 — Builder › Product › Sold (Loo: "product 本身要多一个 tab，显示它已经卖了什么 product"), drawn with the handoff's sample on 24 December: what runs,
// what was sold in a month, what ended; a line stopped, cancelled, sold again. How its queue keeps what nobody answered, and two people at once, is
// billing/BillingPage.test.tsx's: it is the same one. The rules: lib/marketing/bill-book.test.ts.

const actions = vi.hoisted(() => ({
  readMktBills: vi.fn(), addMktSold: vi.fn(), sellMktAgain: vi.fn(), tieMktTask: vi.fn(), saveMktSold: vi.fn(), cutMktSold: vi.fn(), restoreMktSold: vi.fn(), submitMktBills: vi.fn(), takeBackMktBills: vi.fn(),
}))
const packs = vi.hoisted(() => ({ saveMktPack: vi.fn(), copyMktPack: vi.fn(), undoMktPack: vi.fn(), deleteMktPack: vi.fn() }))
vi.mock('@/lib/marketing/bill-actions', () => actions)
vi.mock('@/lib/marketing/pack-actions', () => packs)
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: vi.fn() }) }))
const nav = vi.hoisted(() => ({ ears: new Set<() => void>(), router: { refresh: vi.fn(), push: vi.fn() } }))
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react')
  const hear = (ear: () => void) => { nav.ears.add(ear); return () => { nav.ears.delete(ear) } }
  return {
    usePathname: () => window.location.pathname,
    useRouter: () => nav.router,
    useSearchParams: () => { const q = useSyncExternalStore(hear, () => window.location.search, () => ''); return useMemo(() => new URLSearchParams(q), [q]) },
  }
})

import { DropHost } from '../frame/Drop'
import BillingPage from '../billing/BillingPage'
import ProductPage from '../pack/ProductPage'

// ── The browser's history ──
const HOME = '/marketing/products'
const put = window.history.replaceState.bind(window.history)
let stack: string[] = [], on = 0
const move = (to: number) => { on = to; put(null, '', stack[on]); nav.ears.forEach(ear => ear()) }

// ── What the database would hold: each call answers from it, as the function of its name does ──
let db: Book
let clock = 10_000
const later = () => { clock += 1; return clock }
const answer = (ids: string[], more = {}): BillAnswer => { const lines = db.lines.filter(l => ids.includes(l.id)); return { ok: true, read: later(), lines, gone: ids.filter(i => !lines.some(l => l.id === i)), bills: [], was: null, did: null, back: [], ...more } }
const refusal = (reason: string): BillAnswer => ({ ok: false, reason, book: { ...db, read: later() } })
/** What the page draws as just now has its moment once the database has it. */
const given = (l: BookLine): BookLine => ({ ...l, made: Number.isFinite(l.made) ? l.made : later(), stopped: l.stopped === null || Number.isFinite(l.stopped) ? l.stopped : later() })
const change = (id: string, fn: (l: BookLine) => BookLine | null) => { db = { ...db, lines: db.lines.flatMap(l => { const n = l.id === id ? fn(l) : l; return n ? [n === l ? l : given(n)] : [] }) } }
const billed = (l: BookLine, month: string, bill: string, no: string | null = null): BookLine => {
  const n = submittedOn(l, month, db.today)
  return { ...n, months: n.months.map(c => (c.month === month && c.bill && !c.bill.id ? { ...c, bill: { ...c.bill, id: bill, no } } : c)) }
}
/** Taken off, to be put back. */
let off: BookLine | null = null
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.clearAllMocks()
  off = null
  stack = [HOME]
  move(0)
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => { stack = [...stack.slice(0, on + 1), String(url)]; move(on + 1) })
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, url) => { stack[on] = String(url); move(on) })
  vi.spyOn(window.history, 'back').mockImplementation(() => { if (on) move(on - 1) })
  actions.readMktBills.mockImplementation(async () => ({ ok: true, book: { ...db, read: later() } }))
  actions.saveMktSold.mockImplementation(async (id: string, rev: number, patch: LinePatch) => {
    const l = db.lines.find(x => x.id === id)
    if (l?.rev !== rev) return refusal(l ? `Mei changed ${l.name} since you opened it.` : 'That line is not on the bill any more.')
    change(id, x => ({ ...patched(x, patch, db), rev: rev + 1 }))
    return answer([id])
  })
  actions.addMktSold.mockImplementation(async (id: string, co: string, product: string, month: string) => {
    if (month < db.now) return refusal('A month gone by takes no new line.')
    const g = db.goods.find(x => x.id === product)!
    if (!db.lines.some(l => l.id === id)) {
      const l: BookLine = { id, project: null, co, product, name: g.name, note: '', kind: g.kind, first: month, last: null, over: 1, rev: 1, made: later(), stopped: null, items: g.items, tasks: [], months: [], prices: [{ month, amount: g.price, given: db.today }] }
      db = { ...db, lines: [...db.lines, patched(l, {}, db)] }
    }
    return answer([id])
  })
  // As mkt_sold_again: whole, as the old one was sold, and once.
  actions.sellMktAgain.mockImplementation(async (id: string, of: string, rev: number, month: string) => {
    if (db.lines.some(l => l.id === id)) return answer([id, of])
    const old = db.lines.find(l => l.id === of)!
    if (month < db.now) return refusal('A month gone by takes no new line.')
    if (db.lines.some(l => l.id !== of && [l.co, l.product, l.kind, l.note].join() === [old.co, old.product, old.kind, old.note].join() && l.first > (old.last ?? old.first))) return refusal(`${old.name} was sold again already, from Dec 2026.`)
    if (old.rev !== rev) return refusal(`Mei changed ${old.name} since you opened it.`)
    const made = given({ ...againFrom(old, db.goods.find(g => g.id === old.product)!, month, id, db), rev: 2 })
    db = { ...db, lines: [...db.lines.map(l => (l.id === of ? { ...l, rev: rev + 1 } : l)), made] }
    return answer([id, of])
  })
  packs.saveMktPack.mockImplementation(async (_: string, rev: number) => ({ ok: true, rev: rev + 1, version: 1, name: '2 posts' }))
  // As mkt_sold_cancel: what is submitted from that month on is taken back with it where the page knew of it and no invoice has it — or nothing is done. A bill
  // somebody took back before is not among those that went back with it.
  actions.cutMktSold.mockImplementation(async (id: string, rev: number, month: string, bills: string[]) => {
    const l = db.lines.find(x => x.id === id)
    if (!l) return refusal('That line is not on the bill any more.')
    if (l.rev !== rev) return refusal(`Mei changed ${l.name} since you opened it.`)
    const mine = l.months.filter(c => c.bill && bills.includes(c.bill.id))
    const back = mine.map(c => c.bill!.id)
    const shut = mine.find(c => db.closed.includes(c.month))
    if (shut) return refusal(`Finance has closed ${monthName(shut.month)}: its bill stays.`)
    const held = mine.find(c => c.bill?.no)
    if (held) return refusal(`Finance has it on ${held.bill?.no} (Draft) — ask Finance to delete that draft, then withdraw it.`)
    if (l.months.some(c => c.bill && c.month >= month && !mine.includes(c))) return refusal('Dec 2026 is submitted already: take it back first.')
    const left = cutFrom(mine.reduce((x, c) => takenBack(x, c.month, db), l), month, db)
    if (!left) off = mine.reduce((x, c) => takenBack(x, c.month, db), l)
    change(id, () => left && { ...left, rev: rev + 1 })
    return answer([id], left ? { did: 'stopped', was: l.last, back } : { did: 'removed', back })
  })
  actions.restoreMktSold.mockImplementation(async (id: string) => { if (off) db = { ...db, lines: [...db.lines, { ...off, rev: off.rev + 2 }] }; return answer([id]) })
  actions.submitMktBills.mockImplementation(async (month: string, asked: { id: string; amount: number; bill: string }[]) => {
    for (const x of asked) change(x.id, l => billed(l, month, x.bill))
    return answer(asked.map(l => l.id), { bills: asked.map(x => ({ id: x.bill, line: x.id })) })
  })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

// ── The sample, a little further: 14 (Carres, Kelana Jaya) not submitted, 11 (The Conts) submitted and on no invoice, two that ended ──
type Row = BookRow['lines'][number]
const cell = (l: Row, month: string, to: Record<string, unknown>) => ({ ...l, months: l.months.map(c => (c.month === `${month}-01` ? { ...c, ...to } : c)) })
const [OPEN, SENT, PAID, STOPS, ENDED, LAUNCH, PARTS] = [sampleLine(14), sampleLine(11), sampleLine(9), sampleLine(10), sampleLine(40), sampleLine(19), sampleLine(15)]
const sample = (r: BookRow): BookRow => ({
  ...r,
  lines: [
    ...r.lines.map(l => (l.id === OPEN ? cell(l, '2026-12', { is: 'open', bill: null }) : l.id === SENT ? cell(l, '2026-12', { is: 'sub', bill: { id: 'b-11', on: '2026-12-22', by: 'Rachel', no: null, billed: null, paid: null } })
      : l.id === STOPS ? { ...l, last: '2026-12-01', months: l.months.filter(c => String(c.month) <= '2026-12-01') } : l)),
    { ...r.lines[2], id: ENDED, co: sampleCo('DC'), note: 'Kitchens', first: '2026-08-01', last: '2026-11-01', prices: [{ month: '2026-08-01', amount: 3600, given: '2026-08-01' }], tasks: [],
      months: ['08', '09', '10', '11'].map(m => ({ month: `2026-${m}-01`, part: 1, amount: 3600, is: 'paid', bill: { id: `p${m}`, on: `2026-${m}-01`, by: 'Rachel', no: `HV-${m}`, billed: `2026-${m}-01`, paid: `2026-${m}-10` } })) },
  ],
})
const board = boardFromRow(sampleBoard())
const page = (may = true) => <DropHost><ProductPage packs={packsFromRow(samplePackRow())} flows={packFlowsFromRow(sampleWorkflows())} people={flowPeople(board)} cos={[]} book={db} edit={may} /></DropHost>
const draw = ({ at = '?tab=sold', may = true, book = sample }: { at?: string; may?: boolean; book?: (r: BookRow) => BookRow } = {}) => {
  stack = [`${HOME}${at}`]
  move(0)
  db = { ...(bookFromRow(book(sampleBookRow())) as Book), read: later() }
  return render(page(may))
}

/** A call answered once it is let through. */
const held = (call: Mock) => {
  const real = call.getMockImplementation()!
  let go = () => undefined as void
  const wait_ = new Promise<void>(next => { go = next })
  call.mockImplementation(async (...asked: unknown[]) => { await wait_; return real(...asked) })
  return () => act(async () => { go() })
}
const press = async (el: Element) => { await act(async () => { fireEvent.pointerDown(el); fireEvent.click(el, { detail: 1 }) }) }
const wait = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const row = (id: string) => document.querySelector<HTMLElement>(`[data-row="${id}"]`)
const card = (name: string) => screen.queryByRole('region', { name })
const group = (name: string): [string, (string | null)[]] | null => { const c = card(name); return c && [c.querySelector('small')?.textContent ?? '', [...c.querySelectorAll('[data-row]')].map(x => x.textContent)] }
const button = (name: string | RegExp) => screen.getAllByRole('button', { name })[0]
const said = () => [...document.querySelectorAll('[data-mv] [role=status]')].at(-1)?.textContent ?? ''
const undo = () => press(screen.getByRole('button', { name: 'Undo' }))
/** What can be done with a line: its dots, read and left open. */
const acts = async (id: string) => { await press(within(row(id)!).getByRole('button', { name: /, more$/ })); return screen.getAllByRole('menuitem').map(m => `${m.textContent}${(m as HTMLButtonElement).disabled ? ' (off)' : ''}`) }
const act_ = (name: string | RegExp) => press(screen.getByRole('menuitem', { name }))
const at = () => `${window.location.pathname}${window.location.search}`

describe('what was sold', () => {
  it('what runs, what was sold once, what ended: a product after another, for what and whose, since when, how much and where its money stands', () => {
    draw()
    expect(group('Running')).toEqual(['RM 17,400 a month', [
      'Monthly adssince Oct 2026 · until Dec 2026RM 1,900Billed', 'Monthly adsDealers · since Oct 2026RM 2,400Paid', 'Monthly adsKelana Jaya · since Nov 2026RM 1,900To submit', 'Monthly adssince Jul 2026RM 1,900Paid',
      'Monthly adsHost sign-up · since Oct 2026RM 1,500Submitted', 'Social media packagesince Sep 2026RM 3,900Billed', 'Social media packagesince Aug 2026RM 3,900Paid']])
    expect(group('One-time')).toEqual(['RM 15,600', ['2 postsBefore / after renoRM 2,400To submit', 'Fair packageMid Valley fairRM 2,600To submit', 'Outlet openingPuchong · 2 of 3RM 1,600Billed',
      'Product launchCNY sofa subscriptionRM 4,500To submit', 'Product launchBed framesHOOKKARM 4,500Billed']])
    expect(group('Stopped')).toEqual(['', ['Social media packageKitchens · Aug – Nov 2026RM 3,600a monthSell again']])
    // Whose, the days and the invoice: in its tooltip; the whole line leads to its bill, under a hand that moves a little too.
    const link = within(row(PAID)!).getByRole('link', { name: 'Monthly ads' })
    expect(link.getAttribute('draggable')).toBe('false')
    expect([link.title, link.getAttribute('href')]).toEqual(['Monthly ads, Carres\nDealers · since Oct 2026\nRM 2,400 · Paid 10 Dec · HV-INV-202612-0102', `/marketing/billing?co=CAR&line=${PAID}`])
    // The month in figures, as Billing has it.
    expect(card('Dec 2026')?.textContent).toMatch(/^DecemberRM33,000/)
  })

  it('another month: what recurred in it, new or not, its parts, its sum; it takes this one’s place in the address', async () => {
    draw()
    await press(button('Nov 2026'))
    expect(at()).toBe(`${HOME}?tab=sold&m=2026-11`)
    expect([card('Running'), card('Stopped'), group('Recurring')?.[0]]).toEqual([null, null, 'RM 21,000'])
    expect(row(OPEN)?.textContent).toBe('Monthly adsKelana Jaya · new in NovRM 1,900Paid')
    expect(row(PARTS)?.textContent).toBe('Outlet openingPuchong · 1 of 3RM 1,600Paid')
    expect(within(row(PAID)!).getByRole('link').getAttribute('href')).toBe(`/marketing/billing?co=CAR&m=2026-11&line=${PAID}`)
    await press(button('This month'))
    expect([at(), stack.length]).toEqual([`${HOME}?tab=sold`, 1])
  })

  it('narrowed by company and by product, the figures with it', async () => {
    draw()
    await press(button('Carres'))
    await press(button('Product: All products'))
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['All products', '2 posts', 'Fair package', 'Monthly ads', 'Outlet opening', 'Product launch', 'Social media package'])
    await press(screen.getByRole('option', { name: 'Monthly ads' }))
    expect(at()).toBe(`${HOME}?tab=sold&co=CAR&of=${sampleGood('Monthly ads')}`)
    expect([group('Running')?.[0], group('Running')?.[1].length, card('One-time'), card('Dec 2026'), card('Monthly ads, Carres, Dec 2026')?.textContent?.slice(0, 15)]).toEqual(['RM 4,300 a month', 2, null, null, 'DecemberRM4,300'])
    await press(button('Product: Monthly ads'))
    await press(screen.getByRole('option', { name: 'Outlet opening' }))
    expect(screen.getByText('Nothing sold')).toBeInTheDocument()
    await press(button('All companies'))
    expect([at(), group('One-time')?.[1]]).toEqual([`${HOME}?tab=sold&of=${sampleGood('Outlet opening')}`, ['Outlet openingPuchong · 2 of 3RM 1,600Billed']])
  })

  it('opened from the products — on all, from a card’s count, from its dots —, and back to them as they were', async () => {
    draw({ at: '' })
    expect(screen.getAllByRole('article').map(a => /(\d+) running/.exec(a.textContent ?? '')?.[1] ?? '')).toEqual(['', '2', '', '', '5', ''])
    await press(button('Sold'))
    expect([at(), stack.length, button('Sold').getAttribute('aria-pressed')]).toEqual([`${HOME}?tab=sold`, 2, 'true'])
    await press(button('Nov 2026'))
    await press(button('List'))
    expect([at(), on, screen.getAllByRole('article').length]).toEqual([HOME, 0, 6])
    await press(within(screen.getByRole('article', { name: 'Monthly ads' })).getByRole('button', { name: '5 running' }))
    expect([at(), group('Running')?.[1].length]).toEqual([`${HOME}?tab=sold&of=${sampleGood('Monthly ads')}`, 5])
    await press(button('List'))
    await press(button('Social media package, more'))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Provide to a brand', 'Sold2 running', 'Edit', 'Duplicate', 'Delete'])
    await act_(/^Sold/)
    expect([at(), group('Running')?.[1].length]).toEqual([`${HOME}?tab=sold&of=${sampleGood('Social media package')}`, 2])
    // One open with something typed and not kept yet: it stands there as it was left.
    await press(button('List'))
    await press(screen.getByRole('article', { name: '2 posts' }))
    const price = () => screen.getByRole('textbox', { name: 'Price in RM' }) as HTMLInputElement
    await act(async () => { fireEvent.change(price(), { target: { value: '2600' } }) })
    await press(button('Rename, duplicate, delete'))
    await act_('Sold')
    expect([at(), screen.queryByRole('textbox')]).toEqual([`${HOME}?tab=sold&of=${sampleGood('2 posts')}`, null])
    await act(async () => { window.history.back() })
    expect([at(), price().value]).toEqual([`${HOME}?p=${sampleGood('2 posts')}`, '2,600'])
    // By its address there is nothing under it: the products take its place.
    cleanup()
    draw()
    await press(button('List'))
    expect([at(), stack.length]).toEqual([HOME, 1])
  })

  it('opened from a page that has stood there for a while it is read again, and so is either view once the window comes back', async () => {
    clock = Date.now()
    draw({ at: '' })
    await press(button('Sold'))
    expect(nav.router.refresh).not.toHaveBeenCalled()
    await press(button('List'))
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(nav.router.refresh).toHaveBeenCalledTimes(1)
    await wait(61_000)
    await press(button('Sold'))
    expect(nav.router.refresh).toHaveBeenCalledTimes(2)
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(nav.router.refresh).toHaveBeenCalledTimes(3)
  })

  it('a press beside an open list closes it, and opens nobody’s bill', async () => {
    draw()
    await acts(OPEN)
    const link = within(row(PAID)!).getByRole('link')
    let went = true
    await act(async () => { fireEvent.pointerDown(link); went = fireEvent.click(link, { detail: 1 }) })
    expect([went, screen.queryByRole('menu')]).toEqual([false, null])
  })

  it('a month before the first there is anything of opens nothing', async () => {
    draw({ at: '?tab=sold&m=2026-11', book: r => ({ ...sample(r), from: '2026-10-01' }) })
    await press(within(card('Nov 2026')!).getByRole('button', { name: /^Aug 2026/ }))
    expect(at()).toBe(`${HOME}?tab=sold&m=2026-11`)
    await press(within(card('Nov 2026')!).getByRole('button', { name: /^Oct 2026/ }))
    expect(at()).toBe(`${HOME}?tab=sold&m=2026-10`)
  })

  it('a draft that could not be kept is said while Sold is looked at', async () => {
    draw({ at: '' })
    packs.saveMktPack.mockResolvedValue({ ok: false, reason: 'Mei changed this product since you opened it' })
    await press(screen.getByRole('article', { name: '2 posts' }))
    await act(async () => { fireEvent.change(screen.getByRole('textbox', { name: 'Price in RM' }), { target: { value: '2600' } }) })
    await press(button('Rename, duplicate, delete'))
    await act_('Sold')
    await wait(900)
    expect([button('Sold').getAttribute('aria-pressed'), [...document.querySelectorAll('[role=status]')].some(x => x.textContent?.includes('Mei changed this product'))]).toEqual(['true', true])
  })

  it('nothing sold yet: the way to Billing; while viewing as somebody, everything to read and nothing to do', async () => {
    draw({ book: r => ({ ...r, lines: [] }) })
    expect(screen.getByText('Nothing sold yet').parentElement?.querySelector('a')?.getAttribute('href')).toBe('/marketing/billing')
    cleanup()
    draw({ may: false })
    expect([group('Running')?.[1].length, screen.queryByRole('button', { name: 'Sell again' })]).toEqual([7, null])
    expect(await acts(OPEN)).toEqual(['Open in Billing'])
  })
})

describe('stopped, cancelled, sold again', () => {
  it('Stop after Dec: that month is its last, and what is submitted of it stays; Undo', async () => {
    draw()
    expect(await acts(SENT)).toEqual(['Stop after Dec', 'Cancel from Decbill taken back', 'Open in Billing'])
    await act_('Stop after Dec')
    expect(actions.saveMktSold).toHaveBeenCalledExactlyOnceWith(SENT, 1, { last: '2026-12' }, false)
    expect([said(), row(SENT)?.textContent]).toEqual(['Monthly ads for The Conts stopped after DecUndo', 'Monthly adsHost sign-up · since Oct 2026 · until Dec 2026RM 1,500Submitted'])
    // It ends by then: there is nothing more to stop; sold again it goes on from the month after, never twice in one.
    expect(await acts(SENT)).toEqual(['Cancel from Decbill taken back', 'Sell again from JanRM 1,500', 'Open in Billing'])
    await undo()
    expect([actions.saveMktSold.mock.lastCall, row(SENT)?.textContent]).toEqual([[SENT, 2, { last: null }, false], 'Monthly adsHost sign-up · since Oct 2026RM 1,500Submitted'])
  })

  it('Cancel from Dec, not submitted: it goes from this month on, stands under Stopped, and every month until then stays; Undo', async () => {
    draw()
    expect(await acts(OPEN)).toEqual(['Stop after Dec', 'Cancel from Dec', 'Open in Billing'])
    await act_('Cancel from Dec')
    expect(actions.cutMktSold).toHaveBeenCalledExactlyOnceWith(OPEN, 1, '2026-12', [])
    expect([said(), group('Running')?.[0], group('Stopped')?.[1]]).toEqual(['Monthly ads for Carres cancelled from DecUndo', 'RM 15,500 a month',
      ['Monthly adsKelana Jaya · Nov 2026RM 1,900a monthSell again', 'Social media packageKitchens · Aug – Nov 2026RM 3,600a monthSell again']])
    await undo()
    expect([actions.saveMktSold.mock.lastCall, group('Running')?.[0], actions.submitMktBills]).toEqual([[OPEN, 2, { last: null }, false], 'RM 17,400 a month', expect.anything()])
    expect(actions.submitMktBills).not.toHaveBeenCalled()
  })

  it('…submitted, and on no invoice yet: its bill is taken back in the same request, said in one line; Undo submits it again', async () => {
    draw()
    const go = held(actions.cutMktSold)
    await acts(SENT)
    await act_(/^Cancel from Dec/)
    expect(actions.cutMktSold).toHaveBeenCalledExactlyOnceWith(SENT, 1, '2026-12', ['b-11'])
    // Drawn so at once, said once it is so.
    expect([group('Running')?.[0], group('Stopped')?.[1].length, said()]).toEqual(['RM 15,900 a month', 2, ''])
    await go()
    expect([said(), actions.takeBackMktBills.mock.calls.length, row(SENT)?.textContent]).toEqual(['Monthly ads for The Conts cancelled from Dec, its bill taken backUndo', 0, 'Monthly adsHost sign-up · Oct – Nov 2026RM 1,500a monthSell again'])
    await undo()
    expect(actions.saveMktSold).toHaveBeenLastCalledWith(SENT, 2, { last: null }, false)
    expect(actions.submitMktBills).toHaveBeenCalledExactlyOnceWith('2026-12', [{ id: SENT, amount: 1500, bill: expect.any(String) }])
    expect([said(), row(SENT)?.textContent]).toEqual(['Monthly ads for The Conts submittedUndo', 'Monthly adsHost sign-up · since Oct 2026RM 1,500Submitted'])
  })

  it('…a bill a colleague had taken back before is not this one’s: it is not said, and Undo does not submit it', async () => {
    draw()
    // Mei took it back on Billing; this page does not know.
    change(SENT, l => takenBack(l, '2026-12', db))
    await acts(SENT)
    await act_(/^Cancel from Dec/)
    expect(said()).toBe('Monthly ads for The Conts cancelled from DecUndo')
    await undo()
    expect([actions.saveMktSold.mock.lastCall, actions.submitMktBills.mock.calls, row(SENT)?.textContent]).toEqual([[SENT, 2, { last: null }, false], [], 'Monthly adsHost sign-up · since Oct 2026RM 1,500To submit'])
  })

  it('…two months’ bills: as many are said, before and after, and both are submitted again', async () => {
    draw({ at: '?tab=sold&m=2026-11', book: r => { const s = sample(r); return { ...s, lines: s.lines.map(l => (l.id === SENT ? cell(l, '2026-11', { is: 'sub', bill: { id: 'b-nov', on: '2026-11-22', by: 'Rachel', no: null, billed: null, paid: null } }) : l)) } } })
    expect(await acts(SENT)).toContain('Cancel from Nov2 bills taken back')
    await act_(/^Cancel from Nov/)
    expect([actions.cutMktSold.mock.lastCall, said()]).toEqual([[SENT, 1, '2026-11', ['b-nov', 'b-11']], 'Monthly ads for The Conts cancelled from Nov, its 2 bills taken backUndo'])
    await undo()
    expect(actions.submitMktBills.mock.calls.map(([month]) => month)).toEqual(['2026-11', '2026-12'])
  })

  it('…a month Finance closed since the page was read: refused, and from then on its bill stays', async () => {
    draw({ at: '?tab=sold&m=2026-11', book: r => { const s = sample(r); return { ...s, lines: s.lines.map(l => (l.id === SENT ? cell(l, '2026-11', { is: 'sub', bill: { id: 'b-nov', on: '2026-11-22', by: 'Rachel', no: null, billed: null, paid: null } }) : l)) } } })
    db = { ...db, closed: ['2026-11'] }
    await acts(SENT)
    await act_(/^Cancel from Nov/)
    expect([said(), await acts(SENT)]).toEqual(['Finance has closed Nov 2026: its bill stays.', ['Stop after Dec', 'Cancel from Decbill taken back', 'Open in Billing']])
  })

  it('…what Finance has stays, and is said: it goes from the month after', async () => {
    draw()
    expect(await acts(PAID)).toEqual(['Stop after Dec', 'Cancel from JanDec stays', 'Open in Billing'])
    await act_(/^Cancel from Jan/)
    expect(actions.cutMktSold).toHaveBeenCalledExactlyOnceWith(PAID, 1, '2027-01', [])
    expect([said(), row(PAID)?.textContent]).toEqual(['Monthly ads for Carres cancelled from Jan. Dec stays, on HV-INV-202612-0102Undo', 'Monthly adsDealers · since Oct 2026 · until Dec 2026RM 2,400Paid'])
  })

  it('…nothing of it is left: gone, and Undo puts it back', async () => {
    draw()
    expect(await acts(LAUNCH)).toEqual(['Cancel', 'Sell again in JanRM 4,500', 'Open in Billing'])
    await act_('Cancel')
    expect([said(), row(LAUNCH)]).toEqual(['Product launch for Carres cancelledUndo', null])
    await undo()
    expect([actions.restoreMktSold.mock.calls, row(LAUNCH)?.textContent]).toEqual([[[LAUNCH]], 'Product launchCNY sofa subscriptionRM 4,500To submit'])
  })

  it('a price over some months: the parts to come go, the one Finance has stays; all of it billed, there is nothing left to cancel', async () => {
    draw()
    // Sold again from the month after its last part: never twice in one.
    expect(await acts(PARTS)).toEqual(['Stop after Dec', 'Cancel from JanDec stays', 'Sell again in FebRM 4,800', 'Open in Billing'])
    await act_('Stop after Dec')
    expect([said(), row(PARTS)?.textContent]).toEqual(['Outlet opening for 2990 Home stopped after DecUndo', 'Outlet openingPuchong · 2 of 3 · until Dec 2026RM 1,600Billed'])
    expect(await acts(sampleLine(18))).toEqual(['Sell again in JanRM 4,500', 'Open in Billing'])
  })

  it('in another month the words name it: from that one on, or up to it', async () => {
    draw({ at: '?tab=sold&m=2027-01' })
    expect(await acts(OPEN)).toEqual(['Stop after Jan', 'Cancel from Jan', 'Open in Billing'])
    cleanup()
    // Gone by, and December submitted since: that is the last it can be stopped after; cancelled, December is taken back with it.
    draw({ at: '?tab=sold&m=2026-11', book: r => { const s = sample(r); return { ...s, lines: s.lines.map(l => (l.id === SENT ? cell(l, '2026-11', { is: 'open', bill: null }) : l)) } } })
    expect(await acts(SENT)).toEqual(['Stop after Dec', 'Cancel from Novbill taken back', 'Open in Billing'])
    await act_(/^Cancel from Nov/)
    expect(actions.cutMktSold).toHaveBeenCalledExactlyOnceWith(SENT, 1, '2026-11', ['b-11'])
  })

  it('Sell again: on the company’s bill once more from this month, as it was sold — its price, its words; a double press, once; Undo', async () => {
    draw()
    const again = () => within(row(ENDED)!).getByRole('button', { name: 'Sell again' })
    expect(again().title).toBe('Sell again from Dec: RM 3,600')
    // A right click says the same, and leads to its last month.
    await act(async () => { fireEvent.contextMenu(row(ENDED)!, { clientX: 5, clientY: 5 }) })
    expect(screen.getAllByRole('menuitem').map(m => [m.textContent, m.getAttribute('href')])).toEqual([['Sell again from DecRM 3,600', null], ['Open in Billing', `/marketing/billing?co=DC&m=2026-11&line=${ENDED}`]])
    await act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }) })
    const el = again()
    await act(async () => { fireEvent.click(el, { detail: 1 }); fireEvent.click(el, { detail: 2 }) })
    // One request, whole: there is no moment between a line at the list's price and one at its own.
    expect([actions.sellMktAgain.mock.calls, actions.addMktSold.mock.calls, actions.saveMktSold.mock.calls]).toEqual([[[expect.any(String), ENDED, 1, '2026-12']], [], []])
    const id = actions.sellMktAgain.mock.calls[0][0]
    // It runs again: it does not stand under Stopped any more.
    expect([said(), row(id)?.textContent, card('Stopped'), group('Running')?.[0]]).toEqual(['Social media package for Dreamcrafter sold again from Dec, RM 3,600 a monthUndo', 'Social media packageKitchens · new in DecRM 3,600To submit', null, 'RM 21,000 a month'])
    await undo()
    expect([actions.cutMktSold.mock.lastCall, row(id), group('Stopped')?.[1].length]).toEqual([[id, 2, '2026-12', []], null, 1])
  })

  it('…of one still billed this month, from the next; then it is there, and is not offered a second time', async () => {
    draw()
    expect(await acts(STOPS)).toEqual(['Sell again from JanRM 1,900', 'Open in Billing'])
    await act_(/^Sell again/)
    expect(actions.sellMktAgain).toHaveBeenCalledExactlyOnceWith(expect.any(String), STOPS, 1, '2027-01')
    expect([said(), group('Running')?.[1].length, await acts(STOPS)]).toEqual(['Monthly ads for 2990 Home sold again from Jan, RM 1,900 a monthUndo', 7, ['Open in Billing']])
    await press(button('Jan 2027'))
    expect(row(actions.sellMktAgain.mock.calls[0][0])?.textContent).toBe('Monthly adsnew in JanRM 1,900Coming')
  })

  it('…whatever the list says by now: at the price it was sold at, as often — what is said is what is billed', async () => {
    draw()
    // The list put up its price, and sells it once, since this page was read.
    db = { ...db, goods: db.goods.map(g => (g.name === 'Monthly ads' ? { ...g, price: 2600, kind: 'one' as const } : g)) }
    expect(await acts(STOPS)).toContain('Sell again from JanRM 1,900')
    await act_(/^Sell again/)
    const made = db.lines.find(l => l.id === actions.sellMktAgain.mock.calls[0][0])!
    expect([made.kind, made.prices.map(p => p.amount), said()]).toEqual(['recurring', [1900], 'Monthly ads for 2990 Home sold again from Jan, RM 1,900 a monthUndo'])
  })

  it('…somebody else sold it again meanwhile: that is said, theirs shows, and nothing is billed twice', async () => {
    draw()
    const old = db.lines.find(l => l.id === ENDED)!
    db = { ...db, lines: [...db.lines, { ...againFrom(old, db.goods.find(g => g.id === old.product)!, '2026-12', 'rachel', db), rev: 2 }] }
    await press(within(row(ENDED)!).getByRole('button', { name: 'Sell again' }))
    expect([said(), row('rachel')?.textContent, db.lines.filter(l => l.co === old.co && l.product === old.product && !l.last).length, card('Stopped')])
      .toEqual(['Social media package was sold again already, from Dec 2026.', 'Social media packageKitchens · new in DecRM 3,600To submit', 1, null])
  })

  it('…its answer lost, it is asked again under the same id: there once, whole', async () => {
    draw()
    actions.sellMktAgain.mockRejectedValue(new Error('offline'))
    await press(within(row(ENDED)!).getByRole('button', { name: 'Sell again' }))
    const id = actions.sellMktAgain.mock.calls[0][0]
    expect([row(id)?.textContent, said()]).toEqual(['Social media packageKitchens · new in DecNot savedRM 3,600To submit', 'It could not be saved. Please try again.'])
    actions.sellMktAgain.mockImplementation(async (now: string, of: string) => {
      const old = db.lines.find(l => l.id === of)!
      db = { ...db, lines: [...db.lines, { ...againFrom(old, db.goods.find(g => g.id === old.product)!, '2026-12', now, db), rev: 2 }] }
      return answer([now, of])
    })
    await wait(5100)
    expect([new Set(actions.sellMktAgain.mock.calls.map(c => c[0])).size, row(id)?.textContent]).toEqual([1, 'Social media packageKitchens · new in DecRM 3,600To submit'])
  })

  it('…one cancelled beside an identical one that goes on stands under Stopped still, and may be sold again', async () => {
    draw({ book: r => { const s = sample(r); return { ...s, lines: s.lines.map(l => (l.id === OPEN || l.id === PAID ? { ...l, note: '' } : l)) } } })
    await acts(OPEN)
    await act_('Cancel from Dec')
    expect([row(PAID)?.textContent, group('Stopped')?.[1]]).toEqual(['Monthly adssince Oct 2026RM 2,400Paid', ['Monthly adsNov 2026RM 1,900a monthSell again', 'Social media packageKitchens · Aug – Nov 2026RM 3,600a monthSell again']])
  })

  it('…a product no longer on the list cannot be: said where it is asked', async () => {
    draw({ book: r => { const s = sample(r); return { ...s, goods: s.goods.filter(g => g.name !== 'Social media package' && g.name !== 'Product launch') } } })
    const again = within(row(ENDED)!).getByRole('button', { name: 'Sell again' }) as HTMLButtonElement
    expect([again.disabled, again.title]).toEqual([true, 'Sell again from Dec: Not on the list'])
    expect(await acts(LAUNCH)).toEqual(['Cancel', 'Sell again in JanNot on the list (off)', 'Open in Billing'])
  })

  it('a product project’s line is stopped on its own page', async () => {
    draw({ book: r => { const s = sample(r); return { ...s, lines: s.lines.map(l => (l.id === OPEN ? { ...l, project: 'MKT-CAR-2611-001' } : l)) } } })
    expect(await acts(OPEN)).toEqual(['Open in Billing', 'MKT-CAR-2611-001'])
  })
})

describe('two at once, and nobody', () => {
  it('two things done with a line before the first is answered: what one did oneself is nobody else’s change', async () => {
    draw({ at: '?tab=sold&m=2027-02' })
    const go = held(actions.cutMktSold)
    await acts(OPEN)
    await act_('Cancel from Feb')
    await press(button('This month'))
    expect(row(OPEN)?.textContent).toBe('Monthly adsKelana Jaya · since Nov 2026 · until Jan 2027RM 1,900To submit')
    await acts(OPEN)
    await act_('Stop after Dec')
    expect(actions.saveMktSold).not.toHaveBeenCalled()
    await go()
    expect(actions.saveMktSold).toHaveBeenCalledExactlyOnceWith(OPEN, 2, { last: '2026-12' }, false)
    expect([said(), row(OPEN)?.textContent]).toEqual(['Monthly ads for Carres stopped after DecUndo', 'Monthly adsKelana Jaya · since Nov 2026 · until Dec 2026RM 1,900To submit'])
  })

  it('submitted by somebody meanwhile: not taken back unseen — that is said, it shows, and pressed again its bill goes with it', async () => {
    draw()
    change(OPEN, l => billed(l, '2026-12', 'ali'))
    await acts(OPEN)
    await act_('Cancel from Dec')
    expect([said(), row(OPEN)?.textContent]).toEqual(['Dec 2026 is submitted already: take it back first.', 'Monthly adsKelana Jaya · since Nov 2026RM 1,900Submitted'])
    expect(await acts(OPEN)).toEqual(['Stop after Dec', 'Cancel from Decbill taken back', 'Open in Billing'])
    await act_(/^Cancel from Dec/)
    expect([actions.cutMktSold.mock.lastCall, said()]).toEqual([[OPEN, 1, '2026-12', ['ali']], 'Monthly ads for Carres cancelled from Dec, its bill taken backUndo'])
  })

  it('on an invoice of Finance’s by now: nothing is done, that is said, and it shows', async () => {
    draw()
    change(SENT, l => ({ ...l, months: l.months.map(c => (c.bill?.id === 'b-11' ? { ...c, bill: { ...c.bill, no: 'HV-INV-202612-0044' } } : c)) }))
    await acts(SENT)
    await act_(/^Cancel from Dec/)
    expect([said().slice(0, 40), row(SENT)?.textContent]).toEqual(['Finance has it on HV-INV-202612-0044 (Dr', 'Monthly adsHost sign-up · since Oct 2026RM 1,500Submitted'])
    expect(await acts(SENT)).toEqual(['Stop after Dec', 'Cancel from JanDec stays', 'Open in Billing'])
  })

  it('the month turned while the page was open: the words said which one, and that is what is done; a new sale is refused, and the page turns', async () => {
    draw()
    db = { ...db, now: '2027-01', today: '2027-01-02' }
    await acts(OPEN)
    await act_('Stop after Dec')
    expect(actions.saveMktSold).toHaveBeenCalledExactlyOnceWith(OPEN, 1, { last: '2026-12' }, false)
    await press(within(row(ENDED)!).getByRole('button', { name: 'Sell again' }))
    expect([said(), card('Jan 2027') !== null]).toEqual(['A month gone by takes no new line.', true])
    // What was to be typed on it went with it.
    expect([actions.saveMktSold.mock.calls.length, document.querySelectorAll('[data-row]').length > 0, within(row(ENDED)!).getByRole('button', { name: 'Sell again' }).title]).toEqual([1, true, 'Sell again from Jan: RM 3,600'])
  })

  it('nobody answers Stop: its line says so until somebody does, and a link asks first; nobody answers Cancel: it is drawn where it is so', async () => {
    draw()
    actions.saveMktSold.mockRejectedValue(new Error('offline'))
    await acts(OPEN)
    await act_('Stop after Dec')
    expect([said(), row(OPEN)?.textContent]).toEqual(['It could not be saved. Please try again.', 'Monthly adsKelana Jaya · since Nov 2026 · until Dec 2026Not savedRM 1,900To submit'])
    // The way to its bill is a link to another page.
    await press(within(row(PAID)!).getByRole('link'))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Stay', 'Leave'])
    await act_('Stay')
    actions.saveMktSold.mockImplementation(async (id: string, rev: number, patch: LinePatch) => { change(id, l => ({ ...patched(l, patch, db), rev: rev + 1 })); return answer([id]) })
    await wait(5100)
    expect([said(), row(OPEN)?.textContent]).toEqual(['Monthly ads for Carres stopped after DecUndo', 'Monthly adsKelana Jaya · since Nov 2026 · until Dec 2026RM 1,900To submit'])
    actions.cutMktSold.mockRejectedValue(new Error('offline'))
    await acts(LAUNCH)
    await act_('Cancel')
    await wait(2600)
    expect([said(), row(LAUNCH) !== null]).toEqual(['No answer came back: Product launch for Carres was not cancelled.', true])
  })

  it('what is done here stands on Billing at once, and the other way round: one queue, one book', async () => {
    const old = draw()
    const read = db
    await acts(SENT)
    await act_(/^Cancel from Dec/)
    old.unmount()
    // The router shows Billing as it was read before.
    stack = ['/marketing/billing?co=CONTS']
    move(0)
    const bill = render(<DropHost><BillingPage book={read} may /></DropHost>)
    expect([document.querySelector(`[data-line="${SENT}"]`), screen.getByText('Choose a product')]).toEqual([null, expect.anything()])
    await press(button('Add Monthly ads'))
    const id = actions.addMktSold.mock.calls[0][0]
    bill.unmount()
    stack = [`${HOME}?tab=sold&co=CONTS`]
    move(0)
    render(<DropHost><ProductPage packs={[]} flows={[]} people={[]} cos={[]} book={read} edit /></DropHost>)
    expect([group('Running')?.[1], row(id) !== null]).toEqual([['Monthly adsnew in DecRM 1,900To submit'], true])
  })
})
