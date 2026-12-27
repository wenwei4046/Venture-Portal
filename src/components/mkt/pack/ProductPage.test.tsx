import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { boardFromRow } from '@/lib/marketing/board'
import { bookFromRow } from '@/lib/marketing/bill-book'
import { flowPeople } from '@/lib/marketing/flows'
import { linesPayload, packFlowsFromRow, packsFromRow } from '@/lib/marketing/packs'
import { sampleBoard } from '@/test/mkt-sample'
import { sampleBookRow, sampleGood, samplePackRow } from '@/test/mkt-sample-billing'
import { sampleFlowId, sampleWorkflows } from '@/test/mkt-sample-newtask'

// 2026-12-27 — Builder › Product (Marketing View v2, note 17), drawn with the handoff's six products: a card each, one open with what is in it
// at the left and how it looks at the right. How a draft is kept until Save it shares with the Workflow tab (flow/WorkflowPage.test.tsx
// holds the slow answers, the lost ones and somebody else's changes); here is what a product is made of, and what is sent of it. What was sold
// of them, the tab's other view: sold/Sold.test.tsx.

const actions = vi.hoisted(() => ({ saveMktPack: vi.fn(), copyMktPack: vi.fn(), undoMktPack: vi.fn(), deleteMktPack: vi.fn() }))
vi.mock('@/lib/marketing/pack-actions', () => actions)
vi.mock('@/lib/marketing/bill-actions', () => ({ readMktBills: vi.fn(), addMktSold: vi.fn(), sellMktAgain: vi.fn(), saveMktSold: vi.fn(), cutMktSold: vi.fn(), restoreMktSold: vi.fn(), submitMktBills: vi.fn(), takeBackMktBills: vi.fn() }))
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => db }))
/** The address, as Next's own history keeps it. */
const url = vi.hoisted(() => ({
  q: '', heard: new Set<() => void>(), push: vi.fn(),
  set(to: string) { this.q = to.split('?')[1] ?? ''; for (const f of this.heard) f() },
}))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return {
    useRouter: () => ({ push: url.push }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(f => { url.heard.add(f); return () => { url.heard.delete(f) } }, () => url.q, () => url.q)),
  }
})

import { DropHost } from '../frame/Drop'
import ProductPage from './ProductPage'

type Row = Record<string, unknown>
const [REELS, POSTER, BANNER] = ['Reels video', 'Social media poster', 'Banner'].map(sampleFlowId)
const SOCIAL = sampleGood('Social media package')
const board = boardFromRow(sampleBoard())
const book = bookFromRow(sampleBookRow())!
const packs = (change: (p: Row) => Row = p => p) => packsFromRow({ products: samplePackRow().products.map(change) })
/** `saved` false: none of the workflows was ever saved. */
const flows = (saved = true) => { const v = sampleWorkflows() as { workflows: Row[] }; return packFlowsFromRow(saved ? v : { workflows: v.workflows.map(w => ({ ...w, version: 0 })) }) }
const page = (sent = packs(), over: { edit?: boolean; flows?: ReturnType<typeof flows> } = {}) => (
  <DropHost><ProductPage packs={sent} flows={over.flows ?? flows()} people={flowPeople(board)} cos={[{ code: 'CAR', name: 'Carres' }, { code: '2990', name: '2990 Home' }]} book={book} edit={over.edit ?? true} /></DropHost>
)
const draw = (...args: Parameters<typeof page>) => render(page(...args))
const press = async (el: Element) => { await act(async () => { fireEvent.pointerDown(el); fireEvent.click(el, { detail: 1 }) }) }
const write = async (el: Element, value: string) => { await act(async () => { fireEvent.change(el, { target: { value } }) }) }
const wait = async (ms = 800) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const cards = () => screen.queryAllByRole('article').filter(a => a.dataset.card).map(a => a.getAttribute('aria-label'))
const card = (name: string) => screen.getByRole('article', { name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const open = async (name: string) => { await press(card(name)) }
const left = () => within(screen.getByRole('region', { name: 'What is in it' }))
const right = () => within(screen.getByRole('region', { name: 'How it looks' }))
const lines = () => left().queryAllByRole('group').map(g => [g.getAttribute('aria-label')?.replace('How many: ', ''), g.querySelector('b')?.textContent])
const more = (name: string) => within(left().getByRole('group', { name: `How many: ${name}` })).getByRole('button', { name: 'One more' })
const less = (name: string) => within(left().getByRole('group', { name: `How many: ${name}` })).getByRole('button', { name: /One less|Remove/ })
const price = () => left().getByRole('textbox', { name: 'Price in RM' })
const sent = () => actions.saveMktPack.mock.calls
const KEY = expect.stringMatching(/^[0-9a-f]{8}-/)

beforeEach(() => {
  vi.useFakeTimers()
  url.q = ''
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, to) => url.set(String(to)))
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, to) => url.set(String(to)))
  vi.spyOn(window.history, 'back').mockImplementation(() => url.set(''))
  for (const f of [...Object.values(actions), db.rpc, url.push]) f.mockReset()
  actions.saveMktPack.mockImplementation(async (id: string, rev: number | null, patch: { name?: string }, publish: boolean) => ({ ok: true, rev: (rev ?? 0) + 1, version: publish ? 2 : 1, name: patch.name ?? packs().find(p => p.id === id)?.name ?? '' }))
  actions.deleteMktPack.mockResolvedValue({ ok: true })
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })

describe('the cards', () => {
  it('one a product, as they were made: what is in it, what it sells for; a search looks through its workflows too', async () => {
    draw()
    expect(cards()).toEqual(['2 posts', 'Social media package', 'Fair package', 'Product launch', 'Monthly ads', 'Outlet opening'])
    expect(card('Social media package')).toHaveTextContent('Reels video ×2, Social media poster ×4RM 3,900per month')
    expect(card('Fair package')).toHaveTextContent('Fair booth, Banner ×2, Media buyingRM 2,600')
    const find = screen.getAllByRole('searchbox', { name: 'Search products' })[0]
    await write(find, 'poster')
    expect(cards()).toEqual(['Social media package', 'Monthly ads', 'Outlet opening'])
    await write(find, 'nothing like it')
    expect(screen.getByText('No results')).toBeInTheDocument()
  })
  it('never saved, or changed since; nobody gave it a price: none is made up', () => {
    draw(packs((p => (p.id === SOCIAL ? { ...p, status: 'draft', version: 0, price: null } : p.name === '2 posts' ? { ...p, changed: true } : p))))
    expect(card('Social media package')).toHaveTextContent('Draft · Reels video ×2, Social media poster ×4No price')
    expect(card('2 posts')).toHaveTextContent('Edited · Reels video ×2')
  })
  it('its dots: provide, what was sold of it, edit, duplicate, delete — asked once', async () => {
    draw()
    await press(button('2 posts, more'))
    expect(screen.getAllByRole('menuitem').map(m => [m.textContent, (m as HTMLButtonElement).disabled])).toEqual([['Provide to a brand', false], ['Sold', false], ['Edit', false], ['Duplicate', false], ['Delete', false]])
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    await press(screen.getByRole('menuitem', { name: 'Delete 2 posts' }))
    expect(actions.deleteMktPack).toHaveBeenCalledExactlyOnceWith(sampleGood('2 posts'), 1)
    expect(cards()).not.toContain('2 posts')
  })
  it('none yet: said, and + New Product makes the first', () => {
    draw([])
    expect(screen.getByText('No products')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'New Product' }).length).toBeGreaterThan(0)
  })
  it('the price list and the quotations stand behind the dots of the bar', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'Price list, quotations' })[0])
    expect(screen.getAllByRole('menuitem').map(m => [m.textContent, m.getAttribute('href')])).toEqual([['Price list', '/marketing/products?tab=catalog'], ['Quotations', '/marketing/products?tab=quotes']])
  })
})

describe('provided to a company', () => {
  it('one is picked, and Start opens New Task for it with the product', async () => {
    draw()
    await press(button('Social media package, more'))
    await press(screen.getByRole('menuitem', { name: 'Provide to a brand' }))
    const list = within(screen.getByRole('dialog', { name: 'Provide Social media package to' }))
    expect(list.getByRole('button', { name: 'Start' })).toBeDisabled()
    await press(list.getByRole('option', { name: 'Carres' }))
    await press(list.getByRole('option', { name: '2990 Home' }))
    expect(list.getAllByRole('option', { selected: true }).map(o => o.textContent)).toEqual(['2990 Home'])
    await press(list.getByRole('button', { name: 'Start' }))
    expect(url.push).toHaveBeenCalledExactlyOnceWith(`/marketing/new?sub=2990&product=${SOCIAL}`)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it.each([
    ['not saved', packs(p => ({ ...p, changed: true })), flows(), 'Save first'],
    ['nothing in it', packs(p => ({ ...p, groups: [] })), flows(), 'No workflow'],
    ['none of its workflows saved: New Task would have none of them', packs(), flows(false), 'No saved workflow'],
  ])('%s: it waits, and says why', async (_, all, w, why) => {
    draw(all, { flows: w })
    await press(button('2 posts, more'))
    const item = screen.getByRole('menuitem', { name: new RegExp(`^Provide to a brand ?${why}$`) })
    expect(item).toBeDisabled()
  })
})

describe('one open', () => {
  it('stands at its own address: its workflows and how many of each, its price; at the right how it looks', async () => {
    draw()
    await open('Social media package')
    expect(url.q).toBe(`p=${SOCIAL}`)
    expect(lines()).toEqual([['Reels video', '2'], ['Social media poster', '4']])
    expect([price()].map(i => (i as HTMLInputElement).value)).toEqual(['3,900'])
    expect(right().getByRole('heading', { name: 'Social media package' })).toBeInTheDocument()
    expect(right().getAllByRole('link').map(a => [a.textContent, a.getAttribute('href')])).toEqual([['Reels video', `/marketing/workflows?w=${REELS}`], ['Social media poster', `/marketing/workflows?w=${POSTER}`]])
    expect(right().getByRole('article')).toHaveTextContent(/PriceRM 3,900per month$/)
    expect(right().getByLabelText('Script, Mei, Rachel approves')).toBeInTheDocument()
    await press(screen.getByRole('link', { name: 'Back to all products' }))
    await wait(5000)
    expect([url.q, cards().length, sent().length]).toEqual(['', 6, 0])
  })
  it('more, less, and one less than one takes it out; the keys go on from the line in its place', async () => {
    draw()
    await open('Social media package')
    await press(more('Reels video'))
    expect(right().getByText('×3')).toBeInTheDocument()
    await wait()
    // Only what changed goes, on the count it was read at.
    expect(sent()).toEqual([[SOCIAL, 1, { groups: linesPayload([{ flow: REELS, name: '', n: 3 }, { flow: POSTER, name: '', n: 4 }]) }, false, KEY]])
    for (let i = 0; i < 2; i++) await press(less('Reels video'))
    less('Reels video').focus()
    expect(less('Reels video')).toHaveAccessibleName('Remove')
    await press(less('Reels video'))
    await wait(50)
    expect(lines()).toEqual([['Social media poster', '4']])
    expect(document.activeElement).toBe(less('Social media poster'))
  })
  it('+ Workflow: one more of what is in it, or a line at the end; one never saved says so', async () => {
    const some = flows().map(w => (w.id === BANNER ? { ...w, saved: false } : w))
    draw(packs(), { flows: some })
    await open('2 posts')
    const add = async (name: RegExp) => { await press(left().getByRole('button', { name: 'Workflow' })); await press(screen.getByRole('option', { name })) }
    await press(left().getByRole('button', { name: 'Workflow' }))
    expect(screen.getAllByRole('option').slice(0, 2).map(o => o.textContent)).toEqual(['BannerDraft', 'Design photo3d'])
    await press(left().getByRole('button', { name: 'Workflow' }))
    await add(/^Reels video/)
    await add(/^Banner/)
    expect(lines()).toEqual([['Reels video', '3'], ['Banner', '1']])
    expect(left().getByText('Draft')).toBeInTheDocument()
  })
  it('its price: as it is typed, in ringgit and sen; emptied, it has none', async () => {
    draw()
    await open('2 posts')
    await write(price(), '1,250.5')
    expect([(price() as HTMLInputElement).value, right().getByText('RM 1,250.50').textContent]).toEqual(['1250.5', 'RM 1,250.50'])
    await act(async () => { fireEvent.blur(price()) })
    expect((price() as HTMLInputElement).value).toBe('1,250.50')
    await write(price(), '')
    expect(right().getByText('No price')).toBeInTheDocument()
    await wait()
    expect(sent().map(c => c[2])).toEqual([{ price: null }])
  })
  it('one-time or per month', async () => {
    draw()
    await open('2 posts')
    await press(left().getByRole('button', { name: /One-time/ }))
    await press(screen.getByRole('option', { name: 'Per month' }))
    expect(right().getByText('per month')).toBeInTheDocument()
    await wait()
    expect(sent().map(c => c[2])).toEqual([{ kind: 'recurring' }])
  })
  it('a workflow pointed at in the preview shows who does it, how long, who says yes', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(hover: hover)', addEventListener: () => undefined, removeEventListener: () => undefined }))
    draw()
    await open('Social media package')
    const row = right().getByRole('link', { name: 'Social media poster' }).closest('li')!
    await act(async () => { fireEvent.mouseEnter(row, { clientX: 10 }) })
    expect(screen.queryByRole('tooltip')).toBeNull()
    await wait(200)
    expect(within(screen.getByRole('tooltip')).getAllByRole('listitem').map(l => l.textContent)).toEqual(['1Copy1dJason', '2Design2dSitiRachel', '3Post1dJason'])
    await act(async () => { fireEvent.mouseLeave(row) })
    expect(screen.queryByRole('tooltip')).toBeNull()
    vi.unstubAllGlobals()
  })
  it('a right click on the preview says what can be done with it', async () => {
    draw()
    await open('2 posts')
    await act(async () => { fireEvent.contextMenu(right().getByRole('article'), { clientX: 5, clientY: 5 }) })
    expect(screen.getAllByRole('menuitem').map(m => [m.textContent, (m as HTMLButtonElement).disabled])).toEqual([['Provide to a brand', false], ['Sold', false], ['Rename', false], ['Duplicate', false], ['Undo changes', true], ['Delete', false]])
  })
  // 27 Dec 2026 (PR 15): the phone's Back led from the preview to the cards, past what is in the product.
  it('with the screen to itself the preview is a layer over what is in it; beside it, it is none', async () => {
    draw()
    await open('Social media package')
    const at = url.q
    const alone = () => !!document.querySelector('[data-looking]')
    const esc = () => act(async () => { fireEvent.keyDown(document.body, { key: 'Escape' }) })
    await press(left().getByRole('button', { name: 'How it looks' }))
    expect(alone()).toBe(true)
    await esc()
    expect(alone()).toBe(true)
    await press(right().getByRole('button', { name: 'Back to what is in it' }))
    // As the stylesheet has it on a narrow screen.
    screen.getByRole('region', { name: 'What is in it' }).style.display = 'none'
    await press(document.querySelector('[data-see]')!)
    expect(alone()).toBe(true)
    await esc()
    expect([alone(), url.q]).toEqual([false, at])
  })
  it('viewing as somebody: read, nothing to change', async () => {
    draw(packs(), { edit: false })
    expect(screen.queryByRole('button', { name: /New Product|more|Price list/ })).toBeNull()
    await open('Social media package')
    expect([left().queryByRole('textbox'), left().queryByRole('button', { name: /Save|One more|Workflow/ })]).toEqual([null, null])
    expect(left().getByText('×2')).toBeInTheDocument()
  })
})

describe('a draft until Save', () => {
  it('Save keeps it and puts it on the list in one step; Ctrl S does the same', async () => {
    draw()
    await open('2 posts')
    expect(button('Saved')).toBeDisabled()
    await write(price(), '2600')
    await press(button('Save'))
    await wait(50)
    expect(sent()).toEqual([[sampleGood('2 posts'), 1, { price: 2600 }, true, KEY]])
    expect(button('Saved')).toBeDisabled()
    await press(more('Reels video'))
    await act(async () => { fireEvent.keyDown(document.body, { key: 's', ctrlKey: true }) })
    await wait(50)
    expect(sent()[1].slice(1, 4)).toEqual([2, { groups: linesPayload([{ flow: REELS, name: '', n: 3 }]) }, true])
  })
  it('a new one asks for its name first; left empty, it is kept nowhere', async () => {
    draw()
    await press(screen.getAllByRole('button', { name: 'New Product' })[0])
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Product name' }))
    await press(screen.getByRole('link', { name: 'Back to all products' }))
    await wait()
    expect([sent().length, cards().length]).toEqual([0, 6])
    await press(screen.getAllByRole('button', { name: 'New Product' })[0])
    await press(left().getByRole('button', { name: 'Workflow' }))
    await press(screen.getByRole('option', { name: /^Banner/ }))
    await press(button('Save'))
    // Without a name nothing is put on the list: the name is asked for.
    expect(sent().filter(c => c[3])).toHaveLength(0)
    await write(screen.getByRole('textbox', { name: 'Product name' }), 'Fair corner')
    await press(button('Save'))
    await wait(50)
    const [id, rev, patch, publish] = sent().at(-1)!
    expect([id, publish, patch.name]).toEqual([url.q.replace('p=', ''), true, 'Fair corner'])
    // Made under the id the page calls it by, whatever was sent first.
    expect(sent()[0].slice(0, 2)).toEqual([id, null])
    expect(rev === null || rev === 1).toBe(true)
  })
  it('a copy is made by the database, of all the product holds', async () => {
    actions.copyMktPack.mockImplementation(async (id: string, to: string) => ({ ok: true, pack: { ...packs().find(p => p.id === id)!, id: to, name: '2 posts copy 2', version: 0, edited: true } }))
    draw()
    await press(button('2 posts, more'))
    await press(screen.getByRole('menuitem', { name: 'Duplicate' }))
    await wait()
    const id = url.q.replace('p=', '')
    expect(actions.copyMktPack).toHaveBeenCalledExactlyOnceWith(sampleGood('2 posts'), id)
    expect(sent()).toHaveLength(0)
    expect(lines()).toEqual([['Reels video', '2']])
  })
  it('what was changed since Save, taken back', async () => {
    const was = packs(p => (p.name === '2 posts' ? { ...p, price: 9, changed: true, rev: 4 } : p))
    actions.undoMktPack.mockImplementation(async (id: string) => ({ ok: true, pack: { ...packs().find(p => p.id === id)!, rev: 5 } }))
    draw(was)
    await open('2 posts')
    await press(button('Rename, duplicate, delete'))
    await press(screen.getByRole('menuitem', { name: 'Undo changes' }))
    await wait(50)
    expect(actions.undoMktPack).toHaveBeenCalledExactlyOnceWith(sampleGood('2 posts'), 4)
    expect((price() as HTMLInputElement).value).toBe('2,400')
    expect(button('Saved')).toBeDisabled()
  })
  it('somebody was faster: theirs is not written over, and it is read again when asked', async () => {
    actions.saveMktPack.mockResolvedValue({ ok: false, reason: 'Mei changed this product since you opened it — reload to see it.' })
    db.rpc.mockResolvedValue({ data: { products: samplePackRow().products.map(p => (p.name === '2 posts' ? { ...p, price: 77, rev: 9 } : p)) }, error: null })
    draw()
    await open('2 posts')
    await write(price(), '1')
    await act(async () => { fireEvent.blur(price()) })
    await wait()
    expect(screen.getByRole('status')).toHaveTextContent('Mei changed this product since you opened it')
    await press(more('Reels video'))
    await wait(5000)
    expect(sent()).toHaveLength(1)
    await press(button('Reload'))
    await wait(50)
    expect([db.rpc.mock.calls[0][0], (price() as HTMLInputElement).value, lines()]).toEqual(['mkt_products', '77', [['Reels video', '2']]])
  })
})
