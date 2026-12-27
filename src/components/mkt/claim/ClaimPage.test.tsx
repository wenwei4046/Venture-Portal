import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { PaymentRequest, SavePayload } from '@/lib/payment-requests/model'
import { claimDatabase, snapOf } from '@/test/claim-database'
import { claimId, sampleClaimPage } from '@/test/mkt-sample-claims'

// 2026-12-27 — the Claim page of Marketing View v2 (note 12), drawn with the handoff's sample: the month by how each stands,
// one beside its invoice, a yes and a no, one being written — and that nothing typed is lost, nothing goes twice, and what is
// open stands in the address. The sums and the words are lib/marketing/claims.test.ts; the desk under it papers.test.ts.

const actions = vi.hoisted(() => ({ saveRequest: vi.fn(), cancelRequest: vi.fn(), discardDraft: vi.fn(), approveRequests: vi.fn(), sendBackRequests: vi.fn() }))
vi.mock('@/lib/payment-requests/actions', () => actions)
const upload = vi.hoisted(() => ({ uploadRequestFile: vi.fn(), removeRequestUpload: vi.fn() }))
vi.mock('@/lib/payment-requests/upload', () => upload)
vi.mock('@/components/member/crm/shared/pdf', () => ({ openPdf: () => new Promise(() => undefined), drawPage: vi.fn() }))
const flash = vi.hoisted(() => vi.fn())
vi.mock('@/components/hrv/toast', () => ({ flash, FLASH_LONG: 6000 }))
const nav = vi.hoisted(() => ({ ears: new Set<() => void>(), router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() } }))
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react')
  const hear = (ear: () => void) => { nav.ears.add(ear); return () => { nav.ears.delete(ear) } }
  return {
    useRouter: () => nav.router, usePathname: () => '/claims',
    useSearchParams: () => { const q = useSyncExternalStore(hear, () => window.location.search, () => ''); return useMemo(() => new URLSearchParams(q), [q]) },
  }
})

import { DropHost } from '../frame/Drop'
import ClaimPage, { type ClaimData } from './ClaimPage'
import { clearDesk, onDesk } from './papers'

const HOME = '/claims'
/** The browser's history, as Next hears it. */
const put = window.history.replaceState.bind(window.history)
let stack: string[] = [], on = 0
const move = (to: number) => { on = to; put(null, '', stack[on]); nav.ears.forEach(ear => ear()) }
const popped = () => window.dispatchEvent(new PopStateEvent('popstate'))
let [version, uploads] = [0, 0]
const all = sampleClaimPage().rows
const no = (n: string) => all.find(r => r.requestNo === n) as PaymentRequest
/** What the database answers a save with. */
const saved = (p: SavePayload, submit: boolean, more: Partial<PaymentRequest> = {}): PaymentRequest => ({
  ...no('PRQ-2612-0017'), id: p.id as string, kind: p.kind, mine: true, status: submit ? 'with_finance' : 'draft', requestNo: submit ? 'PRQ-2612-0020' : null, updatedAt: `2026-12-24T18:0${++version}:00+08:00`,
  submittedAt: submit ? '2026-12-24T18:00:00+08:00' : null, createdAt: '2026-12-24T18:00:00+08:00', description: p.items[0]?.description ?? '', total: p.items.reduce((t, i) => t + Number(i.amount || 0), 0),
  items: p.items.map((x, i) => ({ id: `i${i}`, description: x.description, amount: Number(x.amount || 0) })), payeeName: p.supplier?.name || 'RACHEL', attached: null, unattached: p.attach?.kind === 'none', reviewers: null,
  files: p.files.map((x, i) => ({ id: `f${i}`, kind: 'receipt' as const, name: x.name, contentType: x.contentType, size: x.size, path: x.path })), ...more,
})
beforeEach(() => {
  vi.clearAllMocks()
  version = uploads = 0
  stack = [HOME]
  move(0)
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => { stack = [...stack.slice(0, on + 1), String(url)]; move(on + 1) })
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, url) => { stack[on] = String(url); move(on) })
  vi.spyOn(window.history, 'back').mockImplementation(() => { move(Math.max(0, on - 1)); popped() })
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  upload.uploadRequestFile.mockImplementation(async (f: File) => ({ ok: true, file: { path: `me/${++uploads}/${f.name}`, name: f.name, contentType: 'application/pdf', size: 9 } }))
  upload.removeRequestUpload.mockResolvedValue(undefined)
  actions.saveRequest.mockImplementation(async (_: string | null, p: SavePayload, submit: boolean) => ({ ok: true, data: saved(p, submit) }))
  for (const cancel of [actions.cancelRequest, actions.discardDraft]) cancel.mockImplementation(async (id: string) => ({ ok: true, data: { ...(all.find(r => r.id === id) ?? all[0]), id, status: 'cancelled', updatedAt: '2026-12-24T19:00:00+08:00' } }))
  actions.approveRequests.mockResolvedValue({ ok: true, data: { approved: 1 } })
  actions.sendBackRequests.mockResolvedValue({ ok: true, data: { sentBack: 1 } })
})
afterEach(() => { cleanup(); clearDesk(); vi.restoreAllMocks() })

const draw = (more: Partial<ClaimData> = {}, { me = 'Rachel', at = '' } = {}) => {
  if (at) { stack = [`${HOME}${at}`]; move(0) }
  const data = { ...sampleClaimPage(me), ...more }
  const ui = (d: ClaimData) => <DropHost><ClaimPage {...d} /></DropHost>
  const r = render(ui(data))
  return { again: (next: Partial<ClaimData>) => r.rerender(ui({ ...data, ...next })), leave: r.unmount }
}
const press = async (el: HTMLElement, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const key = async (k: string, el: Element | Window = window) => { await act(async () => { fireEvent.keyDown(el as Element, { key: k }) }) }
const type = async (el: HTMLElement, value: string) => { await act(async () => { fireEvent.change(el, { target: { value } }) }) }
const settle = () => act(async () => { await new Promise(r => setTimeout(r)) })
const back = () => act(async () => { move(Math.max(0, on - 1)); popped() })
/** The month and the search stand twice, in the bar and over the list of a phone; the stylesheet draws one. */
const button = (name: string | RegExp, root: HTMLElement = document.body) => within(root).getAllByRole('button', { name })[0]
const find = () => screen.getAllByRole('searchbox')[0] as HTMLInputElement
const cards = () => [...document.querySelectorAll<HTMLElement>('section[aria-label]')].filter(x => x.querySelector('[data-row]')).map(x => `${x.getAttribute('aria-label')}: ${[...x.querySelectorAll('[data-row]')].map(r => r.getAttribute('data-row')!.slice(-2)).join(' ')}`)
const line = (n: string) => document.querySelector<HTMLElement>(`[data-row="${claimId(n)}"]`)!
const win = () => screen.queryByRole('dialog')
const inWin = (name: string | RegExp) => button(name, win()!)
const field = (name: string | RegExp) => within(win()!).getByLabelText(name) as HTMLInputElement
/** At the foot of the page; a warning in the window is not it, nor how many are ticked. */
const said = () => [...document.querySelectorAll('[role="status"]')].find(x => !x.closest('[role="dialog"], [role="toolbar"]'))?.querySelector('span')?.textContent ?? ''
const list = () => screen.getByRole('listbox')
/** Into which account the money of the one that is open goes. */
const into = () => win()!.querySelector('b[title] + small')?.textContent ?? ''
const listField = () => list().closest('[data-mv]')!.querySelector<HTMLInputElement>('input')!
const option = (name: string | RegExp) => within(list()).getByRole('option', { name })
const menuItem = (name: string | RegExp) => screen.getByRole('menuitem', { name })
const tile = (kind: 'claim' | 'direct_pay') => document.querySelector<HTMLElement>(`[data-kind="${kind}"]`)!
/** The box before a line that waits for a yes, and the bar once some are ticked. */
const box = (n: string) => within(line(n).parentElement!).queryByRole('checkbox')
const tick = (n: string) => press(box(n)!)
const bar = () => screen.queryByRole('toolbar', { name: 'Those that are ticked' })
const inBar = (name: string | RegExp) => button(name, bar()!)
const pdf = (name = 'Invoice.pdf') => new File(['x'], name, { type: 'application/pdf' })
const attach = async (...files: File[]) => { await act(async () => { fireEvent.change(win()!.querySelector('input[type="file"]')!, { target: { files } }) }); await settle() }
const asked = (i = 0) => actions.saveRequest.mock.calls[i] as [string | null, SavePayload, boolean]

describe('the month', () => {
  it('what waits for a yes first, then with Finance, then paid; a month back and forward stands in the address', async () => {
    draw()
    expect(cards()).toEqual(['To approve: 19 18 16', 'With Finance: 17 15 13', 'Paid: 11 09 08 06 04'])
    expect(button('Jan 2027')).toBeDisabled()
    await press(button('Nov 2026'))
    expect([cards(), window.location.search, stack.length]).toEqual([['Paid: 21 17 12 10 08'], '?month=2026-11', 1])
    await press(button('Oct 2026'))
    expect(button('Sep 2026')).toBeDisabled()
    await press(button('Nov 2026'))
    await press(button('Dec 2026'))
    expect(window.location.search).toBe('')
  })
  it('a link opens its month; one that is not there opens this one', () => {
    draw({}, { at: '?month=2026-10' })
    expect(cards()).toEqual(['Paid: 14 09'])
    cleanup()
    draw({}, { at: '?month=2031-01' })
    expect(cards()).toHaveLength(3)
  })
  it('the team sees its own alone; an account number stands in its window, not on the list', () => {
    draw({}, { me: 'Aina' })
    expect(cards()).toEqual(['To approve: 19 18'])
    cleanup()
    draw()
    expect(document.body.innerHTML).not.toContain('8001')
  })
  it('a search looks in every month and says how each stands; Esc ends it; the chart’s line is a search, pressed again none', async () => {
    draw()
    await type(find(), 'bright print')
    expect(cards()).toEqual(['December: 18 15 09', 'November: 10'])
    expect(line('PRQ-2612-0009').querySelector('[title="Paid"]')).toBeTruthy()
    // What is looked for may be an account number: it never goes into the address.
    expect(window.location.search).toBe('')
    await key('Escape')
    expect(cards()).toHaveLength(3)
    const chart = document.querySelector<HTMLElement>('section[aria-label^="What it was for"]')!
    expect([...chart.querySelectorAll('button')].map(b => b.querySelector('b')!.textContent)).toEqual(['Mid Valley fair', 'January price book', 'CNY sofa subscription', '12.12 Sale', 'Christmas window sticker', 'Penang fair', 'No attachment'])
    await press(within(chart).getByRole('button', { name: /Mid Valley fair/ }))
    expect(cards()).toEqual(['December: 18 11', 'November: 08'])
    await press(within(chart).getByRole('button', { name: /Mid Valley fair/ }))
    expect(cards()).toHaveLength(3)
    await type(find(), 'nothing like it')
    expect(screen.getByText('No results')).toBeInTheDocument()
  })
  it('nothing sent yet, a list that could not be read, a login with no People record, somebody else’s view', () => {
    draw({ rows: [] })
    expect(screen.getByText('Nothing in December')).toBeInTheDocument()
    cleanup()
    draw({ rows: [], none: 'Your claims could not be read. Please reload the page.' })
    expect(screen.getByText('Your claims could not be read. Please reload the page.')).toBeInTheDocument()
    cleanup()
    draw({ rows: [], write: { why: 'Your login is not on a People record yet.' } })
    expect([tile('claim').hasAttribute('disabled'), tile('claim').title]).toEqual([true, 'Your login is not on a People record yet.'])
    cleanup()
    draw({ rows: [], write: null, none: 'Their claims are theirs to see' })
    expect([tile('claim'), document.querySelectorAll('[data-row]').length]).toEqual([null, 0])
  })
})

describe('one of them, beside its invoice', () => {
  it('a line opens it, a step of the history; its ✕, Esc and the browser’s Back close it', async () => {
    draw()
    await press(line('PRQ-2612-0018'))
    expect([win()?.getAttribute('aria-label'), window.location.search, stack.length]).toEqual(['Backdrop print, 50% deposit', `?open=${claimId('PRQ-2612-0018')}`, 2])
    // Whose, how much, into which account: whole, for whoever says yes to it.
    expect(into()).toBe('CIMB Bank 8001 2345 67')
    expect(within(win()!).getByText('1,425.00')).toBeInTheDocument()
    await press(inWin('Close'))
    expect([win(), on]).toEqual([null, 0])
    await press(line('PRQ-2612-0011'))
    // One's own is whole.
    expect(into()).toBe('RHB Bank 2126 4500 1188')
    await key('Escape')
    expect([win(), on]).toEqual([null, 0])
    await press(line('PRQ-2612-0009'))
    await back()
    expect(win()).toBeNull()
  })
  it('a link opens the same one, in a new month too; closed, the address is clean and nothing before it is lost', async () => {
    draw({}, { at: `?open=${claimId('PRQ-2611-0008')}` })
    expect(win()?.getAttribute('aria-label')).toBe('Booth space, first half')
    await press(inWin('Close'))
    expect([win(), window.location.search, stack.length]).toEqual([null, '', 1])
  })
  it('a link to one that is not there, or was cancelled, says so and leaves the page as it is', async () => {
    draw({}, { at: `?open=${claimId('PRQ-2612-0099')}` })
    await settle()
    expect([win(), said(), window.location.search]).toEqual([null, 'It is not here any more', ''])
    cleanup()
    draw({ rows: all.map(r => (r.requestNo === 'PRQ-2612-0018' ? { ...r, status: 'cancelled' as const } : r)) }, { at: `?open=${claimId('PRQ-2612-0018')}` })
    await settle()
    expect([win(), said()]).toEqual([null, 'It was cancelled'])
  })
  it('what it is attached to opens; all that was spent on it is one search away', async () => {
    draw()
    await press(line('PRQ-2612-0018'))
    expect(within(win()!).getByText('Task · Brief · 28 Dec')).toBeInTheDocument()
    await press(inWin(/Mid Valley fair booth backdrop/))
    expect(nav.router.push).toHaveBeenCalledWith('/marketing/projects/TSK-HC-2612-021')
    await press(inWin(/^Mid Valley fair, in all/))
    expect([win(), cards()]).toEqual([null, ['December: 18 11', 'November: 08']])
    // A campaign's page.
    await press(line('PRQ-2612-0011'))
    await press(inWin(/Mid Valley fair.*Campaign/))
    expect(nav.router.push).toHaveBeenLastCalledWith('/marketing/campaigns/CMP-HC-2612-001')
  })
  it('a claim says whether it goes to the salary account or to another one: whoever says yes has to see which', async () => {
    const other = { ...no('PRQ-2612-0019'), id: claimId('PRQ-2612-0098'), payToSalary: false, payeeBank: 'Public Bank', payeeAccount: '•••• 4567' }
    draw({ rows: [...all, other, { ...other, id: claimId('PRQ-2612-0097'), payeeBank: null, payeeAccount: null }] })
    const of = async (n: string) => { await press(line(n)); const words = into().trim(); await press(inWin('Close')); return words }
    // A salary account nobody typed: its last four, for whoever says yes. One's own is whole.
    expect([await of('PRQ-2612-0019'), await of('PRQ-2612-0098'), await of('PRQ-2612-0097')]).toEqual(['Salary account · CIMB Bank •••• 2210', 'Public Bank •••• 4567', 'Another account'])
    expect(await of('PRQ-2612-0017')).toBe('Salary account · Maybank 5140 1234 4821')
    // A payment is somebody else's: of an account that is not known nothing is said.
    await press(line('PRQ-2612-0018'))
    expect(within(win()!).queryByText(/Salary account/)).toBeNull()
  })
  it('a deleted task stays named, and opens nothing', async () => {
    draw({ rows: all.map(r => (r.requestNo === 'PRQ-2612-0018' ? { ...r, attached: { ...r.attached!, gone: true } } : r)) })
    await press(line('PRQ-2612-0018'))
    await press(inWin(/Mid Valley fair booth backdrop/))
    expect([nav.router.push.mock.calls.length, said()]).toEqual([0, 'Mid Valley fair booth backdrop was deleted'])
  })
})

describe('a yes, and a no', () => {
  it('Approve: once however often it is pressed, then it stands with Finance, and the menu counts again', async () => {
    let answer: (v: unknown) => void = () => undefined
    actions.approveRequests.mockReturnValueOnce(new Promise(r => { answer = r }))
    const heard = vi.fn()
    window.addEventListener('mkt:shell-reload', heard)
    draw()
    await press(line('PRQ-2612-0018'))
    await press(inWin('Approve'))
    expect(inWin('Approving')).toBeDisabled()
    await press(inWin('Approving'))
    await act(async () => { answer({ ok: true, data: { approved: 1 } }) })
    // On the version that was read.
    expect(actions.approveRequests.mock.calls).toEqual([[[claimId('PRQ-2612-0018')], { [claimId('PRQ-2612-0018')]: no('PRQ-2612-0018').updatedAt }]])
    expect([win(), said(), cards().slice(0, 2), heard.mock.calls.length]).toEqual([null, 'Approved. With Finance now', ['To approve: 19 16', 'With Finance: 18 17 15 13'], 1])
    window.removeEventListener('mkt:shell-reload', heard)
  })
  it('the page read again takes over from what was said here', async () => {
    const { again } = draw()
    await press(line('PRQ-2612-0018'))
    await press(inWin('Approve'))
    // Finance sent it back meanwhile: the newer row is the one that counts.
    again({ rows: all.map(r => (r.requestNo === 'PRQ-2612-0018' ? { ...r, status: 'rejected' as const, rejectedStage: 'finance' as const, updatedAt: '2026-12-24T20:00:00+08:00' } : r)) })
    expect(cards().slice(0, 2)).toEqual(['To approve: 19 16', 'Sent back: 18'])
  })
  it('refused, it says why, stays open, and the page is read again', async () => {
    actions.approveRequests.mockResolvedValue({ ok: false, reason: 'Someone approved it already.' })
    draw()
    await press(line('PRQ-2612-0018'))
    await press(inWin('Approve'))
    expect([said(), !!win(), nav.router.refresh.mock.calls.length]).toEqual(['Someone approved it already.', true, 1])
    // No answer at all is said as well: it may have gone.
    actions.approveRequests.mockRejectedValue(new Error('network'))
    await press(inWin('Approve'))
    expect(said()).toBe('No answer. It may have gone through all the same')
  })
  it('Send back asks why; Esc leaves the box, not the window; with its reason it goes back to its sender', async () => {
    draw()
    await press(line('PRQ-2612-0019'))
    await press(inWin('Send back'))
    const box = field('What should Aina fix?')
    expect(document.activeElement).toBe(box)
    expect(inWin('Send back')).toBeDisabled()
    await key('Escape', box)
    expect([!!win(), !!inWin('Approve')]).toEqual([true, true])
    await press(inWin('Send back'))
    await type(field('What should Aina fix?'), '  The receipt is cut off  ')
    await key('Enter', field('What should Aina fix?'))
    expect(actions.sendBackRequests.mock.calls).toEqual([[[claimId('PRQ-2612-0019')], 'The receipt is cut off', { [claimId('PRQ-2612-0019')]: no('PRQ-2612-0019').updatedAt }]])
    expect([win(), said(), cards()[1]]).toEqual([null, 'Sent back to Aina', 'Sent back: 19'])
    await press(line('PRQ-2612-0019'))
    expect(within(win()!).getByText('The receipt is cut off')).toBeInTheDocument()
  })
  it('nobody is asked for a yes to their own, nor for one that has had it; the team for none at all', async () => {
    draw()
    for (const n of ['PRQ-2612-0017', 'PRQ-2612-0015', 'PRQ-2612-0009']) {
      await press(line(n))
      expect([n, within(win()!).queryByRole('button', { name: 'Approve' })]).toEqual([n, null])
      await press(inWin('Close'))
    }
    cleanup()
    draw({}, { me: 'Aina' })
    await press(line('PRQ-2612-0018'))
    expect(within(win()!).queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(into()).toBe('CIMB Bank 8001 2345 67')
  })
  it('for whoever approves it, the same amount to the same payee is pointed out', async () => {
    draw({ rows: [...all, { ...no('PRQ-2612-0018'), id: claimId('PRQ-2612-0002'), requestNo: 'PRQ-2612-0002', submittedAt: '2026-12-02T10:00:00+08:00', status: 'paid' }] })
    await press(line('PRQ-2612-0018'))
    expect(within(win()!).getByText('Same amount sent on 2 Dec')).toBeInTheDocument()
  })
  it('one’s own is cancelled, asked once more first', async () => {
    draw({}, { me: 'Aina' })
    await press(line('PRQ-2612-0019'))
    await press(inWin('Cancel it'))
    await press(menuItem('Keep it'))
    expect([actions.cancelRequest.mock.calls.length, !!win()]).toEqual([0, true])
    await press(inWin('Cancel it'))
    await press(menuItem('Cancel it'))
    expect(actions.cancelRequest).toHaveBeenCalledWith(claimId('PRQ-2612-0019'))
    expect([win(), said(), cards()]).toEqual([null, 'Paint, tape and brushes cancelled', ['To approve: 18']])
  })
})

// 2026-12-27, the user: "可以加回来" — several at once, as the old phone app could.
describe('several at once', () => {
  const versions = (...ns: string[]) => Object.fromEntries(ns.map(n => [claimId(n), no(n).updatedAt]))
  const [PAINT, PRINT, PROPS] = ['PRQ-2612-0019', 'PRQ-2612-0018', 'PRQ-2612-0016']

  it('ticked on the line, which says how much, to whom and what for; the bar how many and their sum; the line itself still opens', async () => {
    draw()
    expect(bar()).toBeNull()
    expect(box(PRINT)!.getAttribute('aria-label')).toBe('RM 1,425.00 to Bright Print, Backdrop print, 50% deposit')
    // Never ticked by itself, once a new version was loaded over it (lib/click-trail.ts).
    expect(screen.getAllByRole('checkbox').every(x => x.hasAttribute('data-half-done'))).toBe(true)
    await tick(PRINT)
    expect([win(), bar()!.textContent, box(PRINT)!.getAttribute('aria-checked')]).toEqual([null, '1 tickedRM 1,425.00Send backApprove', 'true'])
    await tick(PAINT)
    expect(bar()!.textContent).toMatch(/^2 tickedRM 1,611\.40/)
    // Its window has a yes of its own: the bar waits behind it, and nothing of it is lost.
    await press(line(PAINT))
    expect([!!win(), bar()]).toEqual([true, null])
    await press(inWin('Close'))
    expect(bar()!.textContent).toMatch(/^2 ticked/)
    await tick(PRINT)
    await press(inBar('Clear'))
    expect([bar(), box(PAINT)!.getAttribute('aria-checked')]).toEqual([null, 'false'])
  })
  it('Approve: all of them in one press, each on the version that was read; pressed twice they go once', async () => {
    let answer: (v: unknown) => void = () => undefined
    actions.approveRequests.mockReturnValueOnce(new Promise(r => { answer = r }))
    const heard = vi.fn()
    window.addEventListener('mkt:shell-reload', heard)
    draw()
    await tick(PRINT)
    await tick(PAINT)
    await press(inBar('Approve'))
    expect([inBar('Approving'), inBar('Send back'), box(PAINT), box(PROPS)].map(x => x!.hasAttribute('disabled'))).toEqual([true, true, true, true])
    await press(inBar('Approving'))
    // Esc lets nothing go that is on its way.
    await key('Escape')
    expect(bar()).toBeTruthy()
    await act(async () => { answer({ ok: true, data: { approved: 2 } }) })
    expect(actions.approveRequests.mock.calls).toEqual([[[claimId(PAINT), claimId(PRINT)], versions(PAINT, PRINT)]])
    expect([bar(), said(), cards().slice(0, 2), heard.mock.calls.length]).toEqual([null, '2 approved. With Finance now', ['To approve: 16', 'With Finance: 19 18 17 15 13'], 1])
    window.removeEventListener('mkt:shell-reload', heard)
  })
  it('one of them was edited since: said by its name, none is approved, and only that one is ticked no more', async () => {
    actions.approveRequests.mockResolvedValue({ ok: false, reason: 'Backdrop print, 50% deposit (PRQ-2612-0018) was changed since you opened it. Please read it again.', stale: true })
    const { again } = draw()
    await tick(PRINT)
    await tick(PAINT)
    await press(inBar('Approve'))
    expect(said()).toBe('Backdrop print, 50% deposit (PRQ-2612-0018) was changed since you opened it. Please read it again. None was approved')
    expect([cards()[0], nav.router.refresh.mock.calls.length, bar()!.textContent]).toEqual(['To approve: 19 18 16', 1, '2 tickedRM 1,611.40Send backApprove'])
    again({ rows: all.map(r => (r.requestNo === PRINT ? { ...r, total: 1525, updatedAt: '2026-12-24T12:00:00+08:00' } : r)) })
    expect([bar()!.textContent, box(PRINT)!.getAttribute('aria-checked'), box(PAINT)!.getAttribute('aria-checked')]).toEqual(['1 tickedRM 186.40Send backApprove', 'false', 'true'])
    // Read, and ticked again: the yes is to what stands there now.
    actions.approveRequests.mockResolvedValue({ ok: true, data: { approved: 2 } })
    await tick(PRINT)
    await press(inBar('Approve'))
    expect(actions.approveRequests).toHaveBeenLastCalledWith([claimId(PAINT), claimId(PRINT)], { ...versions(PAINT), [claimId(PRINT)]: '2026-12-24T12:00:00+08:00' })
    // No answer at all: nobody knows whether they are.
    cleanup()
    actions.approveRequests.mockRejectedValue(new Error('network'))
    draw()
    await tick(PRINT)
    await press(inBar('Approve'))
    expect(said()).toBe('No answer. It may have gone through all the same')
  })
  it('one that was approved by somebody else, or taken back, is ticked no more once the page is read again', async () => {
    const { again } = draw()
    await tick(PRINT)
    await tick(PAINT)
    again({ rows: all.map(r => (r.requestNo === PRINT ? { ...r, status: 'with_finance' as const, updatedAt: '2026-12-24T12:00:00+08:00' } : r)) })
    expect(bar()!.textContent).toMatch(/^1 tickedRM 186\.40/)
    again({ rows: all.filter(r => r.requestNo !== PAINT).map(r => (r.requestNo === PRINT ? { ...r, status: 'cancelled' as const } : r)) })
    expect(bar()).toBeNull()
  })
  it('Send back: one reason for all of them; Esc leaves the reason, then the ticks', async () => {
    draw()
    await tick(PRINT)
    await tick(PAINT)
    await press(inBar('Send back'))
    const why = () => within(bar()!).getByLabelText('What should they fix?') as HTMLInputElement
    expect([document.activeElement === why(), inBar('Send 2 back').hasAttribute('disabled')]).toEqual([true, true])
    await key('Escape', why())
    await act(async () => { await new Promise(r => window.requestAnimationFrame(r)) })
    expect([bar()!.textContent, document.activeElement === inBar('Send back')]).toEqual(['2 tickedRM 1,611.40Send backApprove', true])
    await press(inBar('Send back'))
    await type(why(), '  The invoice is not for us  ')
    await key('Enter', why())
    expect(actions.sendBackRequests.mock.calls).toEqual([[[claimId(PAINT), claimId(PRINT)], 'The invoice is not for us', versions(PAINT, PRINT)]])
    expect([bar(), said(), cards().slice(0, 3)]).toEqual([null, '2 sent back', ['To approve: 16', 'Sent back: 19 18', 'With Finance: 17 15 13']])
    await tick(PROPS)
    await key('Escape')
    expect([bar(), box(PROPS)!.getAttribute('aria-checked')]).toEqual([null, 'false'])
  })
  it('one alone is sent back to its sender by name; refused, the reason typed is still there', async () => {
    actions.sendBackRequests.mockResolvedValueOnce({ ok: false, reason: 'Someone was faster.' })
    draw()
    await tick(PRINT)
    await press(inBar('Send back'))
    await type(within(bar()!).getByLabelText('What should Aina fix?'), 'Whose deposit?')
    await press(inBar('Send 1 back'))
    expect([said(), (within(bar()!).getByLabelText('What should Aina fix?') as HTMLInputElement).value]).toEqual(['Someone was faster.', 'Whose deposit?'])
    await press(inBar('Send 1 back'))
    expect([said(), bar()]).toEqual(['Sent back to Aina', null])
  })
  // 2026-12-27, the review of #1378.
  it('no answer: they may have gone. Nobody says that none did, and the page and the menu are read again', async () => {
    const heard = vi.fn()
    window.addEventListener('mkt:shell-reload', heard)
    actions.approveRequests.mockRejectedValue(new Error('network'))
    actions.sendBackRequests.mockRejectedValue(new Error('network'))
    const { again } = draw()
    await tick(PRINT)
    await tick(PAINT)
    await press(inBar('Approve'))
    expect([said(), nav.router.refresh.mock.calls.length, heard.mock.calls.length]).toEqual(['No answer. It may have gone through all the same', 1, 1])
    await press(inBar('Send back'))
    await type(within(bar()!).getByLabelText('What should they fix?'), 'Which fair?')
    await press(inBar('Send 2 back'))
    expect([said(), nav.router.refresh.mock.calls.length]).toEqual(['No answer. It may have gone through all the same', 2])
    // They had: the page shows it, and nothing is ticked.
    again({ rows: all.map(r => ([PRINT, PAINT].includes(r.requestNo!) ? { ...r, status: 'rejected' as const, updatedAt: '2026-12-24T12:00:00+08:00' } : r)) })
    expect([bar(), cards()[0]]).toEqual([null, 'To approve: 16'])
    window.removeEventListener('mkt:shell-reload', heard)
  })
  it('refused for one was edited since: the reason that was typed waits until it is sent, or cleared', async () => {
    actions.sendBackRequests.mockResolvedValueOnce({ ok: false, reason: 'It was changed since you opened it. Please read it again.', stale: true })
    const { again } = draw()
    const why = (n = 'Aina') => (within(bar()!).getByLabelText(`What should ${n} fix?`) as HTMLInputElement).value
    await tick(PRINT)
    await press(inBar('Send back'))
    await type(within(bar()!).getByLabelText('What should Aina fix?'), 'The deposit is 30%, not 50%')
    await press(inBar('Send 1 back'))
    again({ rows: all.map(r => (r.requestNo === PRINT ? { ...r, total: 1525, updatedAt: '2026-12-24T12:00:00+08:00' } : r)) })
    expect(bar()).toBeNull()
    await tick(PRINT)
    expect(bar()!.textContent).toMatch(/^1 ticked/)
    await press(inBar('Send back'))
    expect(why()).toBe('The deposit is 30%, not 50%')
    // ✕ lets it all go.
    await press(inBar('Clear'))
    await tick(PRINT)
    await press(inBar('Send back'))
    expect(why()).toBe('')
    await type(within(bar()!).getByLabelText('What should Aina fix?'), 'Whose?')
    await press(inBar('Send 1 back'))
    // Sent: the next one starts with none.
    await tick(PAINT)
    await press(inBar('Send back'))
    expect((within(bar()!).getByRole('textbox') as HTMLInputElement).value).toBe('')
  })
  it('more than fifty: fifty are ticked, and it says so; the box on top lets them go again', async () => {
    const many = Array.from({ length: 53 }, (_, i) => ({ ...no(PRINT), id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`, requestNo: `PRQ-2612-1${String(i).padStart(3, '0')}` }))
    draw({ rows: many })
    const boxes = () => [...document.querySelectorAll<HTMLElement>('[role="checkbox"]')]
    await press(boxes()[0])
    expect([bar()!.textContent!.slice(0, 9), said(), boxes()[0].title, boxes()[0].getAttribute('aria-checked')]).toEqual(['50 ticked', '50 at once is the most', 'Untick them all', 'mixed'])
    await press(boxes().at(-1)!)
    expect([bar()!.textContent!.slice(0, 9), boxes().at(-1)!.getAttribute('aria-checked')]).toEqual(['50 ticked', 'false'])
    await press(boxes()[0])
    expect(bar()).toBeNull()
    await press(boxes()[0])
    await press(inBar('Approve'))
    expect(actions.approveRequests.mock.calls[0][0]).toHaveLength(50)
  })
  it('all of them by the box on top: half ticked it says so, and ticks the rest', async () => {
    draw()
    const top = () => within(line(PRINT).closest('section')!.querySelector('header')!).getByRole('checkbox')
    await tick(PRINT)
    expect([top().getAttribute('aria-checked'), top().title]).toEqual(['mixed', 'Tick them all'])
    await press(top())
    expect([bar()!.textContent, top().getAttribute('aria-checked'), top().title]).toEqual(['3 tickedRM 1,880.30Send backApprove', 'true', 'Untick them all'])
    await press(top())
    expect(bar()).toBeNull()
  })
  it('only what waits for this one’s yes: not their own, nor what is with Finance; the team has none', async () => {
    // A manager whose own one goes to the other manager first.
    draw({ rows: all.map(r => (r.requestNo === 'PRQ-2612-0017' ? { ...r, status: 'pending_approval' as const, reviewers: ['MEI'] } : r)) })
    expect(cards()[0]).toBe('To approve: 19 18 17 16')
    expect([box('PRQ-2612-0017'), box('PRQ-2612-0015'), box('PRQ-2612-0009')]).toEqual([null, null, null])
    await press(screen.getByRole('checkbox', { name: 'Tick them all' }))
    expect(bar()!.textContent).toMatch(/^3 ticked/)
    cleanup()
    draw({}, { me: 'Aina' })
    expect(screen.queryAllByRole('checkbox')).toEqual([])
    cleanup()
    // Reads their department's, and may say yes to none of it.
    draw({ decides: false })
    expect(screen.queryAllByRole('checkbox')).toEqual([])
  })
  it('looked for, they are the months’ again: nothing out of sight is approved with what is seen', async () => {
    draw()
    await tick(PRINT)
    await type(find(), 'props')
    expect([bar(), screen.queryAllByRole('checkbox')]).toEqual([null, []])
    await type(find(), '')
    expect(bar()!.textContent).toMatch(/^1 ticked/)
  })
  it('the page left before the answer came: said where one is now', async () => {
    let answer: (v: unknown) => void = () => undefined
    actions.approveRequests.mockReturnValueOnce(new Promise(r => { answer = r }))
    const { leave } = draw()
    await tick(PRINT)
    await tick(PAINT)
    await press(inBar('Approve'))
    leave()
    await act(async () => { answer({ ok: true, data: { approved: 2 } }) })
    await settle()
    expect([flash.mock.calls.map(c => c[0]), nav.router.refresh.mock.calls.length]).toEqual([['2 approved. With Finance now'], 0])
  })
})

describe('Submit claim', () => {
  it('its button leads to what is missing, one after the other; whole, it is sent, and stands in the list', async () => {
    draw()
    await press(tile('claim'))
    expect([win()?.getAttribute('aria-label'), window.location.search]).toEqual(['Submit claim', '?write=claim'])
    const submit = () => inWin('Submit claim')
    // Its salary account, not to be changed.
    expect(within(win()!).getByText('Maybank •••• 4821')).toBeInTheDocument()
    await press(submit())
    expect([submit().title, document.activeElement?.textContent]).toEqual(['The invoice is missing', 'Add the invoicePDF or photo'])
    await attach(pdf())
    await press(submit())
    expect([submit().title, document.activeElement]).toEqual(['The amount is missing', field('Amount in RM')])
    await type(field('Amount in RM'), '1234.567x')
    await act(async () => { fireEvent.blur(field('Amount in RM')) })
    expect(field('Amount in RM').value).toBe('1,234.56')
    await key('Enter', field('Amount in RM'))
    expect(document.activeElement).toBe(field('What for'))
    await type(field('What for'), 'Taxi to the hall')
    await key('Enter', field('What for'))
    // The last field: Enter leads to what is still missing.
    expect([submit().title, document.activeElement?.textContent]).toEqual(['Task, campaign or none?', 'Task'])
    expect(actions.saveRequest).not.toHaveBeenCalled()
    await press(inWin('None'))
    expect(submit().title).toBe('To Finance')
    await press(submit())
    await settle()
    expect(asked()).toMatchObject([null, { kind: 'claim', payTo: { salary: true }, items: [{ description: 'Taxi to the hall', amount: '1234.56' }], attach: { kind: 'none' }, shares: [] }, true])
    expect([asked()[1].files.map(x => x.path), actions.saveRequest.mock.calls.length]).toEqual([['me/1/Invoice.pdf'], 1])
    expect([win(), said(), on]).toEqual([null, 'Claim sent to Finance', 0])
    expect(cards()[1]).toMatch(/^With Finance: .. 17 15 13$/)
  })
  it('says whom it goes to first; pressed twice it goes once; its window stays while it goes', async () => {
    let answer: (v: unknown) => void = () => undefined
    actions.saveRequest.mockImplementationOnce(() => new Promise(r => { answer = r }))
    draw({}, { me: 'Aina' })
    await press(tile('claim'))
    await attach(pdf())
    await type(field('Amount in RM'), '20')
    await type(field('What for'), 'Glue')
    await press(inWin('None'))
    expect(inWin('Submit claim').title).toBe('To Rachel, then Finance')
    await press(inWin('Submit claim'))
    await press(inWin('Sending'))
    await key('Escape')
    expect([!!win(), actions.saveRequest.mock.calls.length]).toEqual([true, 1])
    await act(async () => { answer({ ok: true, data: saved(asked()[1], true, { status: 'pending_approval', reviewers: ['RACHEL'] }) }) })
    expect([win(), said()]).toEqual([null, 'Claim sent to Rachel'])
  })
  it('refused, everything typed is still there', async () => {
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'At most thirty a day.' })
    draw()
    await press(tile('claim'))
    await attach(pdf())
    await type(field('Amount in RM'), '20')
    await type(field('What for'), 'Glue')
    await press(inWin('None'))
    await press(inWin('Submit claim'))
    await settle()
    expect([said(), field('What for').value, field('Amount in RM').value]).toEqual(['At most thirty a day.', 'Glue', '20'])
  })
  it('its window left by the browser’s Back while it goes, and refused: said, and it waits on its tile', async () => {
    let answer: (v: unknown) => void = () => undefined
    actions.saveRequest.mockImplementationOnce(() => new Promise(r => { answer = r }))
    draw()
    await press(tile('claim'))
    await attach(pdf())
    await type(field('Amount in RM'), '20')
    await type(field('What for'), 'Glue')
    await press(inWin('None'))
    await press(inWin('Submit claim'))
    await back()
    expect([win(), said()]).toEqual([null, ''])
    await act(async () => { answer({ ok: false, reason: 'At most thirty a day.' }) })
    await settle()
    expect([win(), said(), asked(1)[2], tile('claim').querySelector('small')?.textContent]).toEqual([null, 'Not sent. At most thirty a day.', false, 'Draft · RM 20.00'])
  })
  it('several lines: the figure on top is their total; one line left is one again', async () => {
    draw()
    await press(tile('claim'))
    await type(field('Amount in RM'), '20')
    await type(field('What for'), 'Glue')
    await press(inWin('Add a line'))
    expect(document.activeElement).toBe(field('Line 2, what for'))
    await type(field('Line 2, what for'), 'Tape')
    await type(field('Amount of line 2 in RM'), '5.50')
    expect(within(win()!).getByText('25.50')).toBeInTheDocument()
    await press(inWin('Take line 1 off'))
    expect([field('What for').value, field('Amount in RM').value]).toEqual(['Tape', '5.50'])
  })
  it('who bears it is folded away: a split by percent goes as percents', async () => {
    draw()
    await press(tile('claim'))
    await type(field('Amount in RM'), '100')
    await press(inWin('More'))
    await press(inWin('Marketing'))
    await press(option('Split it'))
    await press(inWin('%'))
    await press(inWin('Who'))
    await press(option(/^Interior Design/))
    await type(field('Interior Design, percent'), '33.33')
    expect(within(win()!).getByText('RM 33.33')).toBeInTheDocument()
    expect(within(win()!).getByText('RM 66.67')).toBeInTheDocument()
    await press(inWin('Close'))
    await settle()
    expect(asked()[1].shares).toEqual([{ party: 'department', departmentId: 'dept-id', amount: '', percent: '33.33' }])
  })
})

describe('Submit payment', () => {
  it('one paid before fills in the bank and the account; the same amount is pointed out, and another account', async () => {
    draw()
    await press(tile('direct_pay'))
    expect(win()?.getAttribute('aria-label')).toBe('Submit payment')
    await press(inWin('Paid before'))
    await press(option(/^Grand Hall Events/))
    expect([field('Pay to').value, field('Account no.').value, !!inWin('RHB Bank')]).toEqual(['Grand Hall Events', '2126 4500 1188', true])
    await type(field('Amount in RM'), '3800')
    expect(within(win()!).getByText('Same amount sent on 14 Dec')).toBeInTheDocument()
    expect(within(win()!).queryByText('Not the account paid before')).toBeNull()
    await type(field('Account no.'), '2126 4500 1180')
    expect(within(win()!).getByText('Not the account paid before')).toBeInTheDocument()
    // Both let it through.
    await attach(pdf())
    await type(field('What for'), 'Booth space, third half')
    await press(inWin('Campaign'))
    await type(listField(), 'mid valley')
    await press(option(/^Mid Valley fair/))
    expect(within(win()!).getByText('Campaign · 7–11 Jan')).toBeInTheDocument()
    await press(inWin('Submit payment'))
    await settle()
    expect(asked()[1]).toMatchObject({ kind: 'direct_pay', supplier: { name: 'Grand Hall Events', bank: 'RHB Bank', accountNo: '212645001180' }, attach: { kind: 'campaign' } })
    expect(said()).toBe('Payment sent to Finance')
  })
  it('another name typed over one paid before: its bank and account number are not the next one’s', async () => {
    draw()
    await press(tile('direct_pay'))
    await press(inWin('Paid before'))
    await press(option(/^Grand Hall Events/))
    await type(field('Pay to'), 'Kapas Props')
    expect([field('Account no.').value, within(win()!).queryByRole('button', { name: 'RHB Bank' })]).toEqual(['', null])
    await press(inWin('Submit payment'))
    expect(actions.saveRequest).not.toHaveBeenCalled()
    // Its own typed in, and the first one's name again: that one's own.
    await type(field('Account no.'), '5566 7788')
    await type(field('Pay to'), 'Grand Hall Events')
    expect(field('Account no.').value).toBe('5566 7788')
  })
  it('turned to a claim and back, each is paid where it was to be: a claim never into the supplier’s account', async () => {
    draw()
    await press(tile('claim'))
    await type(field('What for'), 'Backdrop')
    await press(inWin('Payment'))
    await type(field('Pay to'), 'Kapas Props')
    await type(field('Account no.'), '5566 7788')
    await press(inWin('Claim'))
    expect(within(win()!).getByText('Maybank •••• 4821')).toBeInTheDocument()
    await press(inWin('Close'))
    await settle()
    expect(asked()[1]).toMatchObject({ kind: 'claim', payTo: { salary: true } })
    await press(tile('claim'))
    await press(inWin('Payment'))
    expect(field('Account no.').value).toBe('')
  })
  it('a bank that is not on the list is typed; the claim turned into a payment takes what was typed along', async () => {
    draw()
    await press(tile('claim'))
    await type(field('What for'), 'Backdrop')
    await press(inWin('Payment'))
    expect([win()?.getAttribute('aria-label'), field('What for').value, window.location.search]).toEqual(['Submit payment', 'Backdrop', '?write=payment'])
    await press(inWin('Choose'))
    await type(listField(), 'GX Bank')
    await press(option(/Add .GX Bank/))
    expect(inWin('GX Bank')).toBeInTheDocument()
    // It leads on to the account number.
    expect(document.activeElement).toBe(field('Account no.'))
  })
})

describe('a draft', () => {
  const half = async (words = 'Glue') => {
    await press(tile('claim'))
    await type(field('What for'), words)
    await type(field('Amount in RM'), '20')
  }
  it('waits when its window is closed: said, on its tile, opened again as it was; Discard throws it away', async () => {
    draw()
    await half()
    await press(inWin('Close'))
    await settle()
    expect([win(), said(), window.location.search]).toEqual([null, 'Draft kept', ''])
    expect(tile('claim').querySelector('small')?.textContent).toBe('Draft · RM 20.00')
    expect([asked()[0], asked()[2]]).toEqual([null, false])
    await press(tile('claim'))
    const id = asked()[1].id as string
    expect([field('What for').value, window.location.search]).toEqual(['Glue', `?write=${id}`])
    // Looked at and closed again: not saved again, and it still says that it waits.
    await key('Escape')
    await settle()
    expect(actions.saveRequest).toHaveBeenCalledTimes(1)
    await press(button('Discard'))
    await settle()
    expect(actions.discardDraft).toHaveBeenCalledWith(id)
    expect(tile('claim').querySelector('small')?.textContent).toBe('Paid to me')
  })
  it('thrown away while something typed was not kept yet: it goes, and nothing is said to be kept', async () => {
    const draft: PaymentRequest = { ...no('PRQ-2612-0017'), status: 'draft', requestNo: null, submittedAt: null }
    draw({ rows: all.map(r => (r.id === draft.id ? draft : r)) }, { at: `?write=${draft.id}` })
    await type(field('What for'), 'Glue and tape')
    await press(inWin('Discard this draft'))
    await press(menuItem('Discard it'))
    await settle()
    expect([win(), said(), flash.mock.calls.length, tile('claim').querySelector('small')?.textContent]).toEqual([null, '', 0, 'Paid to me'])
    expect([actions.saveRequest.mock.calls.length, actions.discardDraft.mock.calls.length]).toEqual([0, 1])
  })
  it('blank, nothing is kept', async () => {
    draw()
    await press(tile('claim'))
    await press(inWin('Close'))
    await settle()
    expect([actions.saveRequest.mock.calls.length, said()]).toEqual([0, ''])
  })
  it('not kept, it says so, stays here and is tried again', async () => {
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'The request could not be saved. Please try again.' })
    draw()
    await half()
    await press(inWin('Close'))
    await settle()
    expect(said()).toBe('Not kept yet. The request could not be saved. Please try again.')
    expect(tile('claim').querySelector('small')?.textContent).toBe('Draft · RM 20.00')
    await press(button('Try again'))
    await settle()
    expect([actions.saveRequest.mock.calls.length, asked(1)[1].items[0].description]).toEqual([2, 'Glue'])
  })
  it('emptied and closed while nothing answers: why is said, and it is the draft it was', async () => {
    const draft: PaymentRequest = { ...no('PRQ-2612-0017'), status: 'draft', requestNo: null, submittedAt: null, files: [], attached: null }
    actions.discardDraft.mockRejectedValueOnce(new Error('network'))
    draw({ rows: all.map(r => (r.id === draft.id ? draft : r)) }, { at: `?write=${draft.id}` })
    await type(field('What for'), '')
    await type(field('Amount in RM'), '')
    await press(inWin('Close'))
    await settle()
    expect([said(), tile('claim').querySelector('small')?.textContent]).toEqual(['No answer. Please try again.', 'Draft · RM 124.60'])
  })
  it('several of them: a list, and a new one beside them; a right click offers the same', async () => {
    const draft = (n: string, description: string, total: number): PaymentRequest => ({ ...no('PRQ-2612-0017'), id: claimId(n), requestNo: null, status: 'draft', submittedAt: null, description, total, items: [{ id: n, description, amount: total }], updatedAt: `2026-12-24T1${n.slice(-1)}:00:00+08:00` })
    draw({ rows: [...all, draft('PRQ-0000-0001', 'Glue', 20), draft('PRQ-0000-0002', '', 0)] })
    expect(tile('claim').querySelector('small')?.textContent).toBe('2 drafts')
    await press(tile('claim'))
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['No words yet23 Dec', 'GlueRM 20.00 · 23 Dec', 'New claim'])
    await press(menuItem(/^Glue/))
    expect([field('What for').value, window.location.search]).toEqual(['Glue', `?write=${claimId('PRQ-0000-0001')}`])
    await key('Escape')
    await act(async () => { fireEvent.contextMenu(tile('direct_pay')) })
    expect(screen.getAllByRole('menuitem').map(x => x.textContent)).toEqual(['New payment'])
  })
  it('left by the menu: kept all the same, and said where one is now', async () => {
    const { leave } = draw()
    await half()
    leave()
    await settle()
    expect([asked()[1].items[0].description, flash.mock.calls.map(c => c[0])]).toEqual(['Glue', ['Draft kept']])
  })
  it('left by the menu and not kept: said, and it still waits on its tile', async () => {
    actions.saveRequest.mockRejectedValueOnce(new Error('network'))
    const { leave } = draw()
    await half()
    leave()
    await settle()
    expect(flash.mock.calls.at(-1)?.[0]).toBe('Not kept yet. It waits on Claim')
    draw()
    expect(tile('claim').querySelector('small')?.textContent).toBe('Draft · RM 20.00')
    await press(tile('claim'))
    expect(field('What for').value).toBe('Glue')
  })
  it('one that was sent back is written on: its reason on top, and it goes again under its own number', async () => {
    const rows = sampleClaimPage('Aina').rows.map(r => (r.requestNo === 'PRQ-2612-0019' ? { ...r, status: 'rejected' as const, rejectedStage: 'approval' as const, rejectReason: 'The receipt is cut off', rejectedByName: 'RACHEL', rejectedAt: '2026-12-24T12:00:00+08:00' } : r))
    draw({ rows }, { me: 'Aina' })
    expect(cards()).toEqual(['To approve: 18', 'Sent back: 19'])
    await press(line('PRQ-2612-0019'))
    await press(inWin('Fix and send again'))
    expect([win()?.getAttribute('aria-label'), field('What for').value, field('Amount in RM').value]).toEqual(['Submit claim', 'Paint, tape and brushes', '186.40'])
    expect(within(win()!).getByText('The receipt is cut off')).toBeInTheDocument()
    await type(field('What for'), 'Paint and tape')
    await press(inWin('Submit claim'))
    await settle()
    const was = rows.find(r => r.requestNo === 'PRQ-2612-0019')!
    expect([asked()[0], asked()[1].seen, asked()[1].items[0].description]).toEqual([was.id, was.updatedAt, 'Paint and tape'])
    // Its receipt stays: a save names every file there is to be.
    expect([asked()[1].files.map(x => x.path), asked()[1].filesAll]).toEqual([was.files.map(x => x.path), true])
  })
  it('changed on another computer since: said, and pressed again what stands here goes over it', async () => {
    const draft: PaymentRequest = { ...no('PRQ-2612-0017'), status: 'draft', requestNo: null, submittedAt: null }
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'It was changed somewhere else since you opened it.', stale: true })
    draw({ rows: all.map(r => (r.id === draft.id ? draft : r)) }, { at: `?write=${draft.id}` })
    await type(field('What for'), 'Fuel alone')
    await press(inWin('Submit claim'))
    await settle()
    expect([said(), field('What for').value]).toEqual(['It was changed somewhere else since you opened it. Press again to keep what stands here.', 'Fuel alone'])
    await press(inWin('Submit claim'))
    await settle()
    expect([asked(1)[1].seen, asked(1)[1].id, said()]).toEqual([undefined, draft.id, 'Claim sent to Finance'])
  })
})

/** The database itself, as far as the page asks it: what it answers is what stands there. */
const database = (first: readonly PaymentRequest[] = []) => {
  const db = claimDatabase(first)
  actions.saveRequest.mockImplementation(db.save)
  actions.discardDraft.mockImplementation(db.discard)
  return db
}

// 2026-12-27: "Payment sent" was said of a request that had gone before with the old account.
describe('the answer to Submit was lost', () => {
  const lost = async (db: ReturnType<typeof claimDatabase>) => {
    await press(tile('direct_pay'))
    await attach(pdf())
    await type(field('Amount in RM'), '1425')
    await type(field('What for'), 'Backdrop')
    await type(field('Pay to'), 'Kapas Props')
    await press(inWin('Choose'))
    await press(option('CIMB Bank'))
    await type(field('Account no.'), '8001 2345 67')
    await press(inWin('None'))
    db.lose()
    await press(inWin('Submit payment'))
    await settle()
  }
  it('pressed again as it stands, it has gone — once', async () => {
    const db = database()
    draw()
    await lost(db)
    expect([said(), !!win()]).toEqual(['No answer. It may have gone through all the same. Press again to be sure', true])
    await press(inWin('Submit payment'))
    await settle()
    expect([win(), said(), db.all().length]).toEqual([null, 'Payment sent to Finance', 1])
  })
  it('the account put right since: never called sent; what went is said and opens, what is here stays here as a new one', async () => {
    const db = database()
    draw()
    await lost(db)
    await type(field('Account no.'), '8001 2345 99')
    await press(inWin('Submit payment'))
    await settle()
    expect(said()).toBe('Sent already, with CIMB Bank •••• 4567. What is here now is a new one')
    expect([win()?.getAttribute('aria-label'), field('Account no.').value, window.location.search]).toEqual(['Submit payment', '8001 2345 99', '?write=payment'])
    expect(db.all().map(r => [r.status, r.payeeAccount])).toEqual([['with_finance', '8001234567']])
    // The one that went stands in the list by now: the same amount to the same one is pointed out.
    expect(within(win()!).getByText('Same amount sent on 24 Dec')).toBeInTheDocument()
    await press(button('See it'))
    await settle()
    expect([win()?.getAttribute('aria-label'), into()]).toEqual(['Backdrop', 'CIMB Bank 8001 2345 67'])
    // What was written is a draft of its own.
    expect(db.all().map(r => [r.status, r.payeeAccount])).toEqual([['with_finance', '8001234567'], ['draft', '8001234599']])
    await press(inWin('Close'))
    expect(tile('direct_pay').querySelector('small')?.textContent).toBe('Draft · RM 1,425.00')
  })
  it('closed after it: as it stands it was sent, and no draft of it is said to be kept', async () => {
    const db = database()
    draw()
    await lost(db)
    await press(inWin('Close'))
    await settle()
    expect([said(), db.all().map(r => r.status), tile('direct_pay').querySelector('small')?.textContent]).toEqual(['Payment sent to Finance', ['with_finance'], 'Paid to others'])
  })
  it('changed and closed: what went is said, and what was changed is a draft beside it', async () => {
    const db = database()
    draw()
    await lost(db)
    await type(field('Amount in RM'), '1245')
    await press(inWin('Close'))
    await settle()
    expect(said()).toBe('Sent already, with RM 1,425.00. What you changed is a draft')
    expect(db.all().map(r => [r.status, r.total])).toEqual([['with_finance', 1425], ['draft', 1245]])
    await press(button('See it'))
    expect(win()?.getAttribute('aria-label')).toBe('Backdrop')
  })
})

describe('the same draft on another computer, while it lies open here', () => {
  const draft: PaymentRequest = { ...no('PRQ-2612-0017'), status: 'draft', requestNo: null, submittedAt: null, updatedAt: '2026-12-24T10:00:00+08:00' }
  const rows = all.map(r => (r.id === draft.id ? draft : r))
  const SENT = { status: 'with_finance' as const, requestNo: 'PRQ-2612-0017', submittedAt: '2026-12-24T18:30:00+08:00' }
  const open = async () => { const db = database(rows); const page = draw({ rows }, { at: `?write=${draft.id}` }); await settle(); return { db, ...page } }
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['x'])))) })
  afterEach(() => { vi.unstubAllGlobals() })

  it('sent there as it stands: Submit says it is sent, and it is one', async () => {
    const { db } = await open()
    db.become(draft.id, SENT)
    await press(inWin('Submit claim'))
    await settle()
    expect([win(), said(), cards()[1], tile('claim').querySelector('small')?.textContent]).toEqual([null, 'Claim sent to Finance', 'With Finance: 17 15 13', 'Paid to me'])
  })
  it('sent there, and something else stands here: what went is said, and what is typed here is still here', async () => {
    const { db } = await open()
    await type(field('What for'), 'Fuel alone')
    db.become(draft.id, SENT)
    await press(inWin('Submit claim'))
    await settle()
    expect([said(), field('What for').value, window.location.search]).toEqual(['Sent already, with Fuel and toll, hall visit. What is here now is a new one', 'Fuel alone', '?write=claim'])
    expect(cards()[1]).toBe('With Finance: 17 15 13')
  })
  it('closed, and opened again before that is known: what is typed stays open, a new one', async () => {
    const { db } = await open()
    await type(field('What for'), 'Fuel alone')
    db.become(draft.id, SENT)
    let go: () => void = () => undefined
    actions.saveRequest.mockImplementationOnce((id, p, submit) => new Promise(r => { go = () => r(db.save(id, p, submit)) }))
    await press(inWin('Close'))
    await press(tile('claim'))
    expect(field('What for').value).toBe('Fuel alone')
    await act(async () => { go() })
    await settle()
    expect([said(), field('What for').value, db.all().some(r => r.description === 'Fuel alone')]).toEqual(['Sent already, with Fuel and toll, hall visit. What is here now is a new one', 'Fuel alone', false])
    // Its address is not the one of what was sent.
    expect(window.location.search).not.toContain(draft.id)
  })
  // It was called sent, with a request that nobody will ever pay.
  it('discarded there: said in its own words, never as sent; what is typed stays, and pressed again it goes as a new one', async () => {
    const { db } = await open()
    await type(field('What for'), 'Fuel alone')
    db.become(draft.id, { status: 'cancelled' })
    await press(inWin('Submit claim'))
    await settle()
    expect([said(), field('What for').value]).toEqual(['It was cancelled somewhere else. Press again to send it as a new one', 'Fuel alone'])
    expect(db.all().filter(r => r.status === 'with_finance' && r.description === 'Fuel alone')).toEqual([])
    await press(inWin('Submit claim'))
    await settle()
    const [now] = db.all().filter(r => r.description === 'Fuel alone')
    expect([win(), said(), now.status, now.id === draft.id, now.files.length]).toEqual([null, 'Claim sent to Finance', 'with_finance', false, 1])
    expect(db.rows.get(draft.id)?.status).toBe('cancelled')
  })
  it('discarded there, and closed here: what was typed is kept as a new draft, and said to be one', async () => {
    const { db } = await open()
    await type(field('What for'), 'Fuel alone')
    db.become(draft.id, { status: 'cancelled' })
    await press(inWin('Close'))
    await settle()
    expect([said(), db.all().filter(r => r.description === 'Fuel alone').map(r => r.status)]).toEqual(['It was cancelled somewhere else. Kept as a new draft', ['draft']])
  })
  it('Discard never cancels what was sent: it stands in the list, and is said to have gone', async () => {
    const { db } = await open()
    db.become(draft.id, SENT)
    await press(inWin('Discard this draft'))
    await press(menuItem('Discard it'))
    await settle()
    expect([win(), said(), cards()[1], db.rows.get(draft.id)?.status, actions.cancelRequest.mock.calls.length]).toEqual([null, 'It was sent already', 'With Finance: 17 15 13', 'with_finance', 0])
  })
  it('the page read again meanwhile: what is typed here and not kept still waits on its tile', async () => {
    const { again } = await open()
    await type(field('What for'), 'Fuel alone')
    actions.saveRequest.mockRejectedValueOnce(new Error('network'))
    await press(inWin('Close'))
    await settle()
    again({ rows: all.map(r => (r.id === draft.id ? { ...no('PRQ-2612-0017'), updatedAt: '2026-12-24T18:30:00+08:00' } : r)) })
    expect(tile('claim').querySelector('small')?.textContent).toMatch(/^Draft · RM/)
    await press(tile('claim'))
    expect(field('What for').value).toBe('Fuel alone')
  })
})

// 2026-12-27, the user: "送出的 claim 可以按 edit，但是 of course 它会显示曾经被 edit 过了".
describe('edited after it was sent', () => {
  const [PRINT, TOLL] = ['PRQ-2612-0018', 'PRQ-2612-0017']
  const mine = sampleClaimPage('Aina').rows
  const with_ = (n: string, patch: Partial<PaymentRequest>, rows = mine) => rows.map(r => (r.requestNo === n ? { ...r, ...patch } : r))
  const YES = { status: 'with_finance' as const, reviewers: null, approvedAt: '2026-12-24T10:00:00+08:00', approvedByName: 'RACHEL' }
  const note = () => within(win()!).queryByText(/approved it. It needs a yes again$/)?.textContent ?? null
  /** Aina's payment to the printers, in the window it is edited in. */
  const edit = async (rows = mine, { me = 'Aina', n = PRINT } = {}) => {
    const db = database(rows)
    const page = draw({ rows }, { me })
    await press(line(n))
    await press(inWin('Edit'))
    return { db, ...page }
  }
  const send = async () => { await press(inWin('Send again')); await settle() }

  it('the same window, as it was sent; grey until something is changed; sent on what was read, once, and it says Edited', async () => {
    const { db } = await edit()
    const was = db.rows.get(claimId(PRINT))!
    expect([win()?.getAttribute('aria-label'), field('Pay to').value, field('Account no.').value, field('Amount in RM').value, window.location.search, stack.length]).toEqual(['Edit', 'Bright Print', '8001 2345 67', '1,425.00', `?write=${was.id}`, 2])
    expect(note()).toBeNull()
    expect([inWin('Send again').title, within(win()!).queryByRole('button', { name: 'Discard the changes' })]).toEqual(['Nothing is changed yet', null])
    await send()
    expect([said(), actions.saveRequest.mock.calls.length]).toEqual(['Nothing is changed yet', 0])
    await type(field('Amount in RM'), '1525')
    expect(inWin('Send again').title).toBe('To Rachel, then Finance')
    let go: () => void = () => undefined
    actions.saveRequest.mockImplementationOnce((id, p, submit) => new Promise(r => { go = () => r(db.save(id, p, submit)) }))
    await press(inWin('Send again'))
    await press(inWin('Sending'))
    await key('Escape')
    await act(async () => { go() })
    await settle()
    expect(actions.saveRequest).toHaveBeenCalledTimes(1)
    expect(asked()).toMatchObject([was.id, { id: was.id, seen: was.updatedAt, edit: expect.stringMatching(/^[0-9a-f-]{36}$/), items: [{ amount: '1525' }], filesAll: true }, true])
    expect([win(), said(), cards(), on]).toEqual([null, 'Changes sent to Rachel', ['To approve: 19 18'], 0])
    expect([line(PRINT).textContent, line('PRQ-2612-0019').textContent].map(x => x!.includes('Edited'))).toEqual([true, false])
    expect(line(PRINT).title).toMatch(/Edited$/)
  })
  it('whoever says yes to it sees who, when, and what it was → what it is; the invoice it had still opens', async () => {
    const { db, leave } = await edit()
    await type(field('Amount in RM'), '1525')
    await type(field('Account no.'), '8001 2345 99')
    await press(inWin('Remove this one'))
    await attach(pdf('Right.pdf'))
    await send()
    leave()
    draw({ rows: with_(PRINT, { ...db.rows.get(claimId(PRINT))!, mine: false }, [...all]) })
    await press(line(PRINT))
    expect(within(win()!).queryByText('RM 1,425.00')).toBeNull()
    await press(inWin(/^Edited /))
    const what = Object.fromEntries([...win()!.querySelectorAll('dl > div')].map(x => [x.querySelector('dt')!.textContent, [x.querySelector('del')!.textContent, x.querySelector('ins')!.textContent]]))
    expect(what).toEqual({ Amount: ['RM 1,425.00', 'RM 1,525.00'], Account: ['CIMB Bank 8001 2345 67', 'CIMB Bank 8001 2345 99'], Invoice: ['Invoice BP-1182.pdf', 'Right.pdf'] })
    const old = within(win()!).getByRole('link', { name: 'Invoice BP-1182.pdf' })
    expect([old.getAttribute('href'), old.getAttribute('target')]).toEqual([expect.stringContaining('Invoice%20BP-1182.pdf'), '_blank'])
    // It waits for a yes on what it is now.
    await press(inWin('Approve'))
    expect(actions.approveRequests).toHaveBeenCalledWith([claimId(PRINT)], { [claimId(PRINT)]: db.rows.get(claimId(PRINT))!.updatedAt })
  })
  it('approved already: before it is sent it says that it needs a yes again, and then it waits for one', async () => {
    const { db } = await edit(with_(PRINT, YES))
    expect(note()).toBe('Rachel approved it. It needs a yes again')
    await type(field('Amount in RM'), '1525')
    await send()
    expect([said(), cards()]).toEqual(['Changes sent to Rachel', ['To approve: 19 18']])
    expect(db.rows.get(claimId(PRINT))).toMatchObject({ status: 'pending_approval', approvedByName: null, requestNo: PRINT, submittedAt: '2026-12-24T09:40:00+08:00' })
    await press(line(PRINT))
    await press(inWin(/^Edited /))
    expect(within(win()!).getByText('Rachel had approved it')).toBeInTheDocument()
  })
  it('a manager’s own goes to Finance as before: nobody is asked for a yes, and nothing says so', async () => {
    await edit([...all], { me: 'Rachel', n: TOLL })
    expect(note()).toBeNull()
    await type(field('Amount in RM'), '120')
    expect(inWin('Send again').title).toBe('To Finance')
    await send()
    expect([said(), cards()[1]]).toEqual(['Changes sent to Finance', 'With Finance: 17 15 13'])
  })
  it('closed before it is sent: not sent, never a draft; it goes on where it was left, and Discard leaves the request as it was', async () => {
    await edit()
    await type(field('Amount in RM'), '1525')
    await press(inWin('Close'))
    await settle()
    expect([win(), said(), actions.saveRequest.mock.calls.length, tile('direct_pay').querySelector('small')?.textContent]).toEqual([null, 'Not sent yet', 0, 'Paid to others'])
    await press(line(PRINT))
    expect(within(win()!).getByText('1,425.00')).toBeInTheDocument()
    await press(inWin('Go on editing'))
    expect(field('Amount in RM').value).toBe('1525')
    await press(inWin('Discard the changes'))
    await press(menuItem('Keep them'))
    expect(field('Amount in RM').value).toBe('1525')
    await press(inWin('Discard the changes'))
    await press(menuItem('Discard them'))
    await settle()
    expect([win(), said(), actions.saveRequest.mock.calls.length, actions.discardDraft.mock.calls.length, actions.cancelRequest.mock.calls.length]).toEqual([null, 'Not sent yet', 0, 0, 0])
    await press(line(PRINT))
    await press(inWin('Edit'))
    expect(field('Amount in RM').value).toBe('1,425.00')
    // Looked at and closed: nothing to say.
    await press(inWin('Close'))
    await settle()
    await press(line(PRINT))
    expect(inWin('Edit')).toBeInTheDocument()
  })
  // 2026-12-27, the review of #1378: an edit that went in, its answer lost, was "Not sent yet"; Discard said nothing, and the list showed what it had been.
  describe('its answer lost', () => {
    const gone = async (lose = true) => {
      const e = await edit()
      await type(field('Amount in RM'), '9999')
      if (lose) e.db.lose()
      else actions.saveRequest.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      await send()
      expect([said(), !!win(), nav.router.refresh.mock.calls.length]).toEqual(['No answer. It may have gone through all the same. Press again to be sure', true, 1])
      return e
    }
    const amount = () => line(PRINT).textContent!.match(/RM [\d,.]+/)?.[0]
    it('closed: the page is read again, and says that it went', async () => {
      const { db, again } = await gone()
      await press(inWin('Close'))
      await settle()
      expect([said(), nav.router.refresh.mock.calls.length, amount()]).toEqual(['No answer. It may have gone through all the same', 2, 'RM 1,425.00'])
      again({ rows: db.all() })
      await settle()
      expect([said(), amount(), onDesk(claimId(PRINT))]).toEqual(['Changes sent to Rachel', 'RM 9,999.00', undefined])
    })
    it('closed, and it had not: it is said to be here still, and may be thrown away', async () => {
      const { db, again } = await gone(false)
      await press(inWin('Close'))
      await settle()
      again({ rows: [...db.all()] })
      await settle()
      expect([said(), amount(), !!onDesk(claimId(PRINT))]).toEqual(['Not sent yet', 'RM 1,425.00', true])
      await press(line(PRINT))
      await press(inWin('Go on editing'))
      expect(field('Amount in RM').value).toBe('9999')
      await send()
      expect([said(), db.rows.get(claimId(PRINT))!.edits!.length]).toEqual(['Changes sent to Rachel', 1])
    })
    it('thrown away: that it had gone is said, and the list shows it', async () => {
      const { db, again } = await gone()
      await press(inWin('Discard the changes'))
      await press(menuItem('Discard them'))
      await settle()
      expect([win(), nav.router.refresh.mock.calls.length]).toEqual([null, 2])
      again({ rows: db.all() })
      await settle()
      expect([said(), amount()]).toEqual(['It was sent already', 'RM 9,999.00'])
    })
    it('pressed again: it went in once, and is said to be sent', async () => {
      const { db } = await gone()
      await send()
      expect([win(), said(), db.rows.get(claimId(PRINT))!.edits!.length, amount()]).toEqual([null, 'Changes sent to Rachel', 1, 'RM 9,999.00'])
    })
  })
  it('Discard where it was closed takes back what was typed, and nothing else', async () => {
    const { db } = await edit()
    await type(field('Amount in RM'), '1525')
    await key('Escape')
    await settle()
    await press(button('Discard'))
    await settle()
    await press(line(PRINT))
    expect([!!inWin('Edit'), db.rows.get(claimId(PRINT))!.status, actions.discardDraft.mock.calls.length]).toEqual([true, 'pending_approval', 0])
  })
  it('a yes was faster: said, everything typed stays, and nothing goes in unless it is pressed again', async () => {
    const { db } = await edit()
    await type(field('Amount in RM'), '1525')
    db.approve(claimId(PRINT), 'RACHEL')
    await send()
    expect([said(), field('Amount in RM').value, note(), db.rows.get(claimId(PRINT))!.total]).toEqual(['RACHEL approved it meanwhile. Press again to send yours', '1525', 'Rachel approved it. It needs a yes again', 1425])
    await send()
    expect([win(), said(), cards(), db.rows.get(claimId(PRINT))!.edits!.length]).toEqual([null, 'Changes sent to Rachel', ['To approve: 19 18'], 1])
  })
  it('a voucher was faster: said, and there is nothing left to edit', async () => {
    const { db } = await edit(with_(PRINT, YES))
    await type(field('Amount in RM'), '1525')
    db.become(claimId(PRINT), { status: 'in_pv', pvId: 'pv-1', pvNo: 'PV-2612-0099' })
    await send()
    expect([said(), win()?.getAttribute('aria-label'), window.location.search]).toEqual(['Finance has made its payment voucher — it can no longer be changed.', 'Backdrop print, 50% deposit', `?open=${claimId(PRINT)}`])
    expect([within(win()!).queryByRole('button', { name: /edit/i }), db.rows.get(claimId(PRINT))!.total]).toEqual([null, 1425])
  })
  it('a no was faster: it is what is fixed now, with the reason on top and all that was typed', async () => {
    const { db } = await edit()
    await type(field('Amount in RM'), '1525')
    db.become(claimId(PRINT), { status: 'rejected', rejectedStage: 'approval', rejectedByName: 'RACHEL', rejectReason: 'Whose deposit?', rejectedAt: '2026-12-24T12:00:00+08:00' })
    await send()
    expect([said(), win()?.getAttribute('aria-label'), field('Amount in RM').value]).toEqual(['RACHEL sent it back meanwhile.', 'Submit payment', '1525'])
    expect(within(win()!).getByText('Whose deposit?')).toBeInTheDocument()
    await press(inWin('Submit payment'))
    await settle()
    expect([win(), said(), db.rows.get(claimId(PRINT))!.total, db.rows.get(claimId(PRINT))!.edits!.length]).toEqual([null, 'Payment sent to Finance', 1525, 1])
  })
  // 2026-12-27, the review of #1378: approved at 1,425, sent back, sent again at 9,900 into another account — and nothing said so.
  it('sent back, and changed as it is put right: whoever says yes again sees from what to what; as it was, there is nothing to see', async () => {
    const came = { status: 'rejected' as const, rejectedStage: 'finance' as const, rejectReason: 'Whose deposit?', reviewers: null, approvedAt: YES.approvedAt, approvedByName: YES.approvedByName }
    const fix = async (change: () => Promise<void>) => {
      const db = database(with_(PRINT, came))
      const { leave } = draw({ rows: db.all() }, { me: 'Aina' })
      await press(line(PRINT))
      await press(inWin('Fix and send again'))
      await change()
      await press(inWin('Submit payment'))
      await settle()
      leave()
      clearDesk()
      stack = [HOME]
      move(0)
      draw({ rows: with_(PRINT, { ...db.rows.get(claimId(PRINT))!, mine: false, status: 'pending_approval', reviewers: ['RACHEL'] }, [...all]) })
      await press(line(PRINT))
    }
    await fix(async () => { await type(field('Amount in RM'), '9900'); await type(field('Account no.'), '9999 8888 7777') })
    await press(inWin(/^Edited /))
    expect([...win()!.querySelectorAll('dl > div')].map(x => x.textContent)).toEqual(['AmountRM 1,425.00→RM 9,900.00', 'AccountCIMB Bank 8001 2345 67→CIMB Bank 9999 8888 7777'])
    expect(within(win()!).getByText('Rachel had approved it')).toBeInTheDocument()
    cleanup()
    clearDesk()
    await fix(async () => undefined)
    expect([within(win()!).queryByRole('button', { name: /^Edited / }), within(win()!).getByText('1,425.00').textContent]).toEqual([null, '1,425.00'])
  })
  it('attached to something else, and to what is not this one’s to know: said in words, never “– → –”', async () => {
    const one = { ...no(PRINT), attached: null, unattached: false }
    const snap = snapOf(one)
    draw({ rows: [{ ...one, edits: [{ id: 'e1', at: '2026-12-24T15:04:00+08:00', byName: 'AINA', approvedAt: null, approvedByName: null, accountChanged: false, attachedChanged: true, was: snap, now: snap }] }] })
    await press(line(PRINT))
    await press(inWin(/^Edited /))
    expect([...win()!.querySelectorAll('dl > div')].map(x => [x.querySelector('dt')!.textContent, x.querySelector('dd')!.textContent])).toEqual([['Attached to', 'Something else']])
  })
  it('a split that no longer adds up, the amount or the invoice taken away: its button says so, and nothing goes', async () => {
    const half = { id: 's1', party: 'department' as const, departmentId: 'dept-id', departmentName: 'Interior Design', amount: 700, percent: null, companyId: null, companyName: null, invoiceId: null } as unknown as PaymentRequest['shares'][number]
    await edit(with_(PRINT, { shares: [half] }))
    const tip = () => inWin('Send again').title
    await type(field('Amount in RM'), '500')
    expect(tip()).toBe('The shares come to more than the total')
    await send()
    await type(field('Amount in RM'), '')
    expect(tip()).toBe('The amount is missing')
    await send()
    await type(field('Amount in RM'), '1500')
    expect(tip()).toBe('To Rachel, then Finance')
    await press(inWin('Remove this one'))
    expect(tip()).toBe('The invoice is missing')
    await send()
    expect([actions.saveRequest.mock.calls.length, !!win()]).toEqual([0, true])
  })
  it('refused for itself, and by nobody faster: only that is said', async () => {
    const { db } = await edit()
    await type(field('Amount in RM'), '1525')
    actions.saveRequest.mockResolvedValueOnce({ ok: false, reason: 'That is 50 edits in a day — send the rest tomorrow.', now: db.rows.get(claimId(PRINT)) })
    await send()
    expect([said(), field('Amount in RM').value]).toEqual(['That is 50 edits in a day — send the rest tomorrow.', '1525'])
  })
  it('its answer was lost: pressed again it is found, and it went in once', async () => {
    const { db } = await edit()
    await type(field('Amount in RM'), '1525')
    db.lose()
    await send()
    expect([said(), !!win()]).toEqual(['No answer. It may have gone through all the same. Press again to be sure', true])
    await send()
    expect([win(), said(), db.rows.get(claimId(PRINT))!.edits!.length]).toEqual([null, 'Changes sent to Rachel', 1])
  })
  it('only one’s own, and only until there is a voucher: not a paid one, a colleague’s, nor one with a share that is billed back', async () => {
    const billed = { ...no(TOLL), id: claimId('PRQ-2612-0098'), requestNo: 'PRQ-2612-0098', shares: [{ ...({} as PaymentRequest['shares'][number]), id: 's1', party: 'company' as const, companyId: 'c', companyName: 'Carres', amount: 20, invoiceId: 'i1', invoiceNo: 'HV-INV-1', invoiceStatus: 'draft' }] }
    draw({ rows: [...all, billed, { ...billed, id: claimId('PRQ-2612-0097'), requestNo: 'PRQ-2612-0097', shares: [{ ...billed.shares[0], invoiceStatus: 'voided' }] }, { ...no(TOLL), id: claimId('PRQ-2612-0096'), requestNo: 'PRQ-2612-0096', status: 'in_pv', pvId: 'pv-1' }] })
    const may = async (n: string) => { await press(line(n)); const it = !!within(win()!).queryByRole('button', { name: 'Edit' }); await press(inWin('Close')); return it }
    expect([await may(TOLL), await may('PRQ-2612-0097')]).toEqual([true, true])
    for (const n of [PRINT, 'PRQ-2612-0015', 'PRQ-2612-0013', 'PRQ-2612-0011', 'PRQ-2612-0098', 'PRQ-2612-0096']) expect([n, await may(n)]).toEqual([n, false])
    cleanup()
    // Reads it, and writes nothing here.
    draw({ write: null })
    expect(await may(TOLL)).toBe(false)
  })
  it('cancelled while an edit of it lies here: that goes too, and the browser asks about nothing', async () => {
    const asks = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented }
    await edit()
    await type(field('Amount in RM'), '1525')
    await press(inWin('Close'))
    await settle()
    expect(asks()).toBe(true)
    await press(line(PRINT))
    await press(inWin('Cancel it'))
    await press(menuItem('Cancel it'))
    await settle()
    expect([said(), cards(), asks()]).toEqual(['Backdrop print, 50% deposit cancelled', ['To approve: 19'], false])
  })
  it('the page read again, and a voucher has it: what was typed here can go nowhere any more, and that is said', async () => {
    const { again } = await edit()
    await type(field('Amount in RM'), '1525')
    // While its window is open, nothing is taken from under it.
    again({ rows: with_(PRINT, { ...YES, status: 'in_pv', pvId: 'pv-1', updatedAt: '2026-12-24T12:00:00+08:00' }) })
    expect(field('Amount in RM').value).toBe('1525')
    await press(inWin('Close'))
    await settle()
    again({ rows: with_(PRINT, { ...YES, status: 'in_pv', pvId: 'pv-1', updatedAt: '2026-12-24T12:00:01+08:00' }) })
    expect(said()).toBe('Backdrop print, 50% deposit can no longer be edited. What you changed was not sent')
    await press(line(PRINT))
    expect(within(win()!).queryByRole('button', { name: /edit/i })).toBeNull()
  })
  it('left by the menu: said that it was not sent; back on Claim it goes on where it was', async () => {
    const { leave } = await edit()
    await type(field('Amount in RM'), '1525')
    leave()
    await settle()
    expect([flash.mock.calls.map(c => c[0]), actions.saveRequest.mock.calls.length]).toEqual([['Not sent yet. It waits on Claim'], 0])
    draw({ rows: mine }, { me: 'Aina' })
    await press(line(PRINT))
    await press(inWin('Go on editing'))
    expect(field('Amount in RM').value).toBe('1525')
  })
  it('a link to one that is edited opens it so; a claim turned into a payment is said on the version it was read', async () => {
    const db = database(mine)
    draw({ rows: mine }, { me: 'Aina', at: `?write=${claimId('PRQ-2612-0019')}` })
    expect([win()?.getAttribute('aria-label'), field('What for').value]).toEqual(['Edit', 'Paint, tape and brushes'])
    await press(inWin('Payment'))
    expect(window.location.search).toBe(`?write=${claimId('PRQ-2612-0019')}`)
    await type(field('Pay to'), 'Kapas Props')
    await press(inWin('Choose'))
    await press(option('Maybank'))
    await type(field('Account no.'), '5566 7788 9900')
    await send()
    expect(db.rows.get(claimId('PRQ-2612-0019'))!.edits![0]).toMatchObject({ was: { kind: 'claim', payeeName: 'AINA' }, now: { kind: 'direct_pay', payeeName: 'Kapas Props', payeeAccount: '556677889900' } })
  })
})

// 2026-12-27: whoever had gone on to the Calendar was taken back to Claim when the answer came.
describe('the page left before the answer came', () => {
  /** The next page by now: what this one still does to the browser is wrong. */
  const goOn = (leave: () => void) => {
    leave()
    stack = [...stack.slice(0, on + 1), '/marketing/calendar']
    move(on + 1)
    const { pushState, replaceState, back: home } = window.history
    for (const x of [pushState, replaceState, home]) vi.mocked(x).mockClear()
    return () => [window.location.pathname, ...[pushState, replaceState, home].map(x => vi.mocked(x).mock.calls.length), nav.router.refresh.mock.calls.length, flash.mock.calls.map(c => c[0])]
  }
  const held = <T,>(of: ReturnType<typeof vi.fn>) => { let answer: (v: T) => void = () => undefined; of.mockImplementationOnce(() => new Promise<T>(r => { answer = r })); return async (v: T) => { await act(async () => { answer(v) }); await settle() } }
  const whole = async () => {
    await press(tile('claim'))
    await attach(pdf())
    await type(field('Amount in RM'), '20')
    await type(field('What for'), 'Glue')
    await press(inWin('None'))
  }

  it('Submit: said where one is now, and that page stays', async () => {
    const answer = held(actions.saveRequest)
    const { leave } = draw()
    await whole()
    await press(inWin('Submit claim'))
    const now = goOn(leave)
    await answer({ ok: true, data: saved(asked()[1], true) })
    expect(now()).toEqual(['/marketing/calendar', 0, 0, 0, 0, ['Claim sent to Finance']])
  })
  it('Submit refused: said, and it waits as a draft', async () => {
    const answer = held(actions.saveRequest)
    const { leave } = draw()
    await whole()
    await press(inWin('Submit claim'))
    const now = goOn(leave)
    await answer({ ok: false, reason: 'At most thirty a day.' })
    expect(now()).toEqual(['/marketing/calendar', 0, 0, 0, 0, ['Not sent. At most thirty a day.']])
    expect([asked(1)[1].items[0].description, asked(1)[2]]).toEqual(['Glue', false])
  })
  it('Submit, and no answer: it is asked again, and said as it is', async () => {
    const db = database()
    const { leave } = draw()
    await whole()
    let go: () => void = () => undefined
    actions.saveRequest.mockImplementationOnce((id, p, submit) => new Promise((_, no) => { go = () => { void db.save(id, p, submit); no(new Error('network')) } }))
    await press(inWin('Submit claim'))
    const now = goOn(leave)
    await act(async () => { go() })
    await settle()
    expect(now()).toEqual(['/marketing/calendar', 0, 0, 0, 0, ['Claim sent to Finance']])
    expect(db.all().map(r => r.status)).toEqual(['with_finance'])
  })
  it('Submit, and it had gone with something else: what went is said, what was here waits as a draft', async () => {
    const db = database()
    const { leave } = draw()
    await whole()
    db.lose()
    await press(inWin('Submit claim'))
    await settle()
    await type(field('Amount in RM'), '25')
    let go: () => void = () => undefined
    actions.saveRequest.mockImplementationOnce((id, p, submit) => new Promise(r => { go = () => r(db.save(id, p, submit)) }))
    await press(inWin('Submit claim'))
    const now = goOn(leave)
    await act(async () => { go() })
    await settle()
    // The first press had no answer: the page was read again, while it was open.
    expect(now()).toEqual(['/marketing/calendar', 0, 0, 0, 1, ['Sent already, with RM 20.00. What you changed is a draft']])
    expect(db.all().map(r => [r.status, r.total])).toEqual([['with_finance', 20], ['draft', 25]])
  })
  it('Approve, Send back and Cancel the same, taken or refused', async () => {
    const presses = {
      yes: { of: actions.approveRequests, good: { ok: true, data: { approved: 1 } }, words: 'Approved. With Finance now', on: async () => { await press(line('PRQ-2612-0018')); await press(inWin('Approve')) } },
      no: { of: actions.sendBackRequests, good: { ok: true, data: { sentBack: 1 } }, words: 'Sent back to Aina', on: async () => { await press(line('PRQ-2612-0019')); await press(inWin('Send back')); await type(field('What should Aina fix?'), 'Cut off'); await press(inWin('Send back')) } },
      cancel: { of: actions.cancelRequest, good: { ok: true, data: { ...no('PRQ-2612-0017'), status: 'cancelled' } }, words: 'Fuel and toll, hall visit cancelled', on: async () => { await press(line('PRQ-2612-0017')); await press(inWin('Cancel it')); await press(menuItem('Cancel it')) } },
    }
    for (const { of, good, words, on: pressed } of Object.values(presses)) {
      for (const [v, says] of [[good, words], [{ ok: false, reason: 'Someone was faster.' }, 'Someone was faster.']] as const) {
        vi.clearAllMocks()
        stack = [HOME]
        move(0)
        const answer = held(of)
        const { leave } = draw()
        await pressed()
        const now = goOn(leave)
        await answer(v)
        expect([words, now()]).toEqual([words, ['/marketing/calendar', 0, 0, 0, 0, [says]]])
      }
    }
  })
})

describe('a notice pressed while one is on Claim', () => {
  /** A link in the bell: Next puts its address there, and the page stays. */
  const link = async (search: string) => { await act(async () => { stack = [...stack.slice(0, on + 1), `${HOME}${search}`]; move(on + 1) }); await settle() }
  it('opens what it is about, in place of what was open; closed, one is on Claim again', async () => {
    draw()
    await link(`?open=${claimId('PRQ-2612-0018')}`)
    expect(win()?.getAttribute('aria-label')).toBe('Backdrop print, 50% deposit')
    await link(`?open=${claimId('PRQ-2612-0011')}`)
    expect(win()?.getAttribute('aria-label')).toBe('Booth space, second half')
    await press(inWin('Close'))
    expect([win(), window.location.search, vi.mocked(window.history.back).mock.calls.length]).toEqual([null, '', 0])
  })
  it('while something is being written: that is kept first', async () => {
    draw()
    await press(tile('claim'))
    await type(field('What for'), 'Glue')
    await link(`?open=${claimId('PRQ-2612-0018')}`)
    expect([win()?.getAttribute('aria-label'), asked()[1].items[0].description, asked()[2], said()]).toEqual(['Backdrop print, 50% deposit', 'Glue', false, 'Draft kept'])
  })
  it('about one that came after this page was read: read again once, it opens — or is said not to be there', async () => {
    const { again } = draw({ rows: all.filter(r => r.requestNo !== 'PRQ-2612-0019') })
    await link(`?open=${claimId('PRQ-2612-0019')}`)
    expect([win(), said(), nav.router.refresh.mock.calls.length]).toEqual([null, '', 1])
    again({ rows: all })
    expect([win()?.getAttribute('aria-label'), window.location.search]).toEqual(['Paint, tape and brushes', `?open=${claimId('PRQ-2612-0019')}`])
    // …also where its address and older rows came in one: what a link brings may have been kept by the browser for a while.
    await press(inWin('Close'))
    await act(async () => { stack = [...stack.slice(0, on + 1), `${HOME}?open=${claimId('PRQ-2612-0099')}`]; move(on + 1); again({ rows: [...all] }) })
    await settle()
    expect([said(), nav.router.refresh.mock.calls.length]).toEqual(['', 2])
    again({ rows: [...all] })
    await settle()
    expect([win(), said(), window.location.search, nav.router.refresh.mock.calls.length]).toEqual([null, 'It is not here any more', '', 2])
  })
})

describe('an invoice let go, or pasted', () => {
  const carry = (files: File[]) => ({ dataTransfer: { types: ['Files'], files } })
  const over = async (el: Element, files: File[]) => { await act(async () => { fireEvent.dragOver(el, carry(files)) }) }
  const drop = async (el: Element, files: File[]) => { await act(async () => { fireEvent.drop(el, carry(files)) }); await settle() }
  it('on a tile it starts a new one with it; held over the page, both tiles take it; beside them it opens nowhere', async () => {
    draw()
    await over(document.body, [pdf()])
    expect([...document.querySelectorAll('[data-kind] small')].map(x => x.textContent)).toEqual(['Drop the invoice', 'Drop the invoice'])
    const beside = new Event('drop', { bubbles: true, cancelable: true })
    Object.assign(beside, carry([pdf()]))
    await act(async () => { document.body.dispatchEvent(beside) })
    expect([beside.defaultPrevented, win()]).toEqual([true, null])
    await drop(tile('direct_pay'), [pdf('Bright Print.pdf')])
    expect([win()?.getAttribute('aria-label'), upload.uploadRequestFile.mock.calls.length]).toEqual(['Submit payment', 1])
  })
  it('a draft that waits for its invoice gets it', async () => {
    const draft: PaymentRequest = { ...no('PRQ-2612-0017'), status: 'draft', requestNo: null, submittedAt: null, files: [] }
    draw({ rows: all.map(r => (r.id === draft.id ? draft : r)) })
    await drop(tile('claim'), [pdf()])
    expect([field('What for').value, window.location.search]).toEqual(['Fuel and toll, hall visit', `?write=${draft.id}`])
    await press(inWin('Close'))
    await settle()
    expect([asked()[0], asked()[1].files.length]).toEqual([draft.id, 1])
  })
  it('let go anywhere on the window it is the window’s, beside the first one', async () => {
    draw()
    await drop(tile('claim'), [pdf('One.pdf')])
    await over(win()!, [pdf('Two.pdf')])
    await drop(win()!, [pdf('Two.pdf')])
    expect(upload.uploadRequestFile.mock.calls.map(c => (c[0] as File).name)).toEqual(['One.pdf', 'Two.pdf'])
    expect(button('Two.pdf', win()!).getAttribute('aria-pressed')).toBe('true')
  })
  it('pasted into the window it lies on it; what the voucher cannot take is said, and nothing else is lost', async () => {
    draw()
    await press(tile('claim'))
    await act(async () => { fireEvent.paste(win()!, { clipboardData: { files: [new File(['x'], 'film.mov', { type: 'video/quicktime' }), pdf()], getData: () => '' } }) })
    await settle()
    expect(said()).toMatch(/^film\.mov: /)
    expect(upload.uploadRequestFile).toHaveBeenCalledTimes(1)
    expect(button('Remove this one', win()!)).toBeInTheDocument()
  })
})

it('Esc closes the top thing alone: the list, the window, then the search', async () => {
  draw()
  await type(find(), 'fair')
  await press(line('PRQ-2612-0011'))
  await key('Escape')
  expect([win(), find().value]).toEqual([null, 'fair'])
  await press(tile('claim'))
  await press(inWin('Task'))
  expect(list()).toBeInTheDocument()
  await key('Escape')
  expect([screen.queryByRole('listbox'), !!win()]).toEqual([null, true])
  await key('Escape')
  expect([win(), find().value]).toEqual([null, 'fair'])
  await key('Escape')
  expect(find().value).toBe('')
})
