import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { HomePress, PressDone } from '@/lib/marketing/delivery-actions'
import type { ProductRow } from '@/lib/marketing/stories'
import { sampleBook, sampleDeliveries, sampleHomes, SOFAS } from '@/test/mkt-sample-deliveries'

// 2027-01-01 — Marketing › Product › From deliveries (Loo: "两个大按钮：Don’t use 和 Use。键盘 ← 和 → 也可以。按了自动跳下一张，有 Undo … 三个 tab：New、In use、Not used … In use 每张有 Take down"): pressed
// through, one photo after another, while what customers see is made behind it. What the database does with a press is validate-marketing-delivery-review.mjs; how that
// version is made, make.test.ts. Every delivery here is made up.

type Row = Record<string, unknown>
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), press: vi.fn(), make: vi.fn(), back: vi.fn(async () => undefined), edit: vi.fn(), keep: vi.fn(), open: vi.fn(async () => 'a picture'), save: vi.fn(async () => true) }))
vi.mock('@/lib/marketing/delivery-actions', () => ({ pressMktDelivery: mocks.press, editMktDelivery: mocks.edit }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: mocks.rpc }) }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
vi.mock('./picture', () => ({ opened: mocks.open, download: mocks.save }))
vi.mock('./make', () => ({ makeHome: mocks.make, takeBack: mocks.back, keepEdit: mocks.keep }))
// The editor itself: EditPhoto.test.tsx. Here, what it was opened with, and what becomes of what it hands over.
vi.mock('./EditPhoto', () => ({
  default: ({ now, own, name, left, onDone, onClose }: Parameters<typeof import('./EditPhoto').default>[0]) => (
    <div role="dialog" aria-label={`Edit ${name}`} data-now={now} data-own={own} data-left={left?.steps.length}>
      <button type="button" onClick={() => void onDone({} as HTMLCanvasElement).then(no => { if (no) window.dispatchEvent(new CustomEvent('no', { detail: no })) })}>Keep</button>
      <button type="button" onClick={() => void onDone(null)}>Own again</button>
      <button type="button" onClick={() => onClose({ own: false, steps: [{ do: 'turn' }] })}>Leave</button>
    </div>
  ),
}))

import { DropHost } from '../frame/Drop'
import { useSay } from '../frame/Say'
import Deliveries from './Deliveries'

const product = (key: string, name: string, kind = 'SOFA') => ({ key, name, kind, code: null }) as unknown as ProductRow
const PRODUCTS = [product(SOFAS.kabbin, 'KABBIN'), product(SOFAS.xammar, 'XAMMAR'), product(SOFAS.annsa, 'ANNSA'), product('bed', 'ARIA', 'BEDFRAME')]

// ── The database: what a press does to a photo, as mkt_delivery_press ──
let all: Row[]
let homes: Record<string, Row>
const find = (id: string) => { for (const d of all) for (const p of d.photos as Row[]) if (p.id === id) return { d, p }; throw new Error(id) }
const numbers = () => sampleBook('new', null, all).n as { new: number; use: number; no: number }
const database = async (id: string, what: string, key: string, home: HomePress | null, seen: string): Promise<PressDone> => {
  const { d, p } = find(id)
  if (seen !== (p.stands ?? 'new')) return { ok: false, reason: 'Somebody pressed on that photo meanwhile. Look at it again.', stale: true }
  const was = homes[id]
  if (what === 'pin') { homes[id] = { ...was, pin: home?.pin || undefined }; return { ok: true, n: numbers(), stands: 'use', home: homes[id] as never, was: null } }
  if (what === 'gone' || what === 'back') { p.off = what === 'gone'; return { ok: true, n: numbers(), stands: p.stands as 'no' | null, home: null, was: null } }
  if (what === 'facts') { homes[id] = { ...was, facts: home?.facts }; return { ok: true, n: numbers(), stands: 'use', home: homes[id] as never, was: null } }
  delete homes[id]
  if (what === 'use') { Object.assign(p, { stands: 'use', key, at: '2026-12-31T09:00:00Z' }); homes[id] = { id: home!.id, path: home!.path, mime: 'image/jpeg', from: id, area: '', lay: '', say: '', ok: true, facts: home!.facts } }
  if (what === 'new') Object.assign(p, { stands: null, key: null, passed: (p.passed as string[]).filter(k => k !== key) })
  if (what === 'no' && p.stands === 'use') {
    const passed = (p.passed as string[]).filter(k => k !== p.key)
    Object.assign(p, { stands: null, key: null, passed: (d.sofas as Row[]).every(s => passed.includes(s.modelId as string)) ? [] : passed })
  }
  else if (what === 'no') {
    p.passed = [...(p.passed as string[]), key]
    if ((d.sofas as Row[]).every(s => (p.passed as string[]).includes(s.modelId as string))) Object.assign(p, { stands: 'no', key })
  }
  return { ok: true, n: numbers(), stands: p.stands as 'use' | 'no' | null, home: (homes[id] ?? null) as never, was: was ? { home: was as never, place: 0 } : null }
}
/** The versions customers see: made when the test says so. */
let makes: { done: (ok?: boolean) => Promise<void> }[]
const opened = vi.fn()
function Page({ can = true }: { can?: boolean }) {
  const { say, said } = useSay()
  return <DropHost><Deliveries products={PRODUCTS} can={can} say={say} onOpen={opened} onFoot={() => undefined} />{said}</DropHost>
}
const draw = async (can = true) => { render(<Page can={can} />); await act(async () => { await vi.advanceTimersByTimeAsync(0) }) }
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); await vi.advanceTimersByTimeAsync(0) }) }
const key = async (k: string, more: object = {}, on: HTMLElement = document.body) => { await act(async () => { fireEvent.keyDown(on, { key: k, ...more }); await vi.advanceTimersByTimeAsync(0) }) }
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const rows = () => within(screen.getByRole('region', { name: 'Photos' })).getAllByRole('button').filter(b => b.querySelector('b')).map(b => b.textContent)
const tabs = () => within(screen.getByRole('group', { name: 'Photos from deliveries' })).getAllByRole('button').map(b => b.textContent)
const shown = () => screen.getByRole('button', { name: /^Photo \d of \d, / }).getAttribute('aria-label')
const field = (name: string) => (screen.getByRole('textbox', { name }) as HTMLInputElement)
const said = () => screen.queryByRole('status')?.textContent ?? ''
const sent = () => mocks.press.mock.calls.map(c => c.slice(0, 3).join(' '))

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  all = sampleDeliveries()
  homes = sampleHomes()
  makes = []
  mocks.rpc.mockImplementation(async (_: string, a: { p_tab: 'new'; p_key: string | null }) => ({ data: structuredClone(sampleBook(a.p_tab, a.p_key, all, homes)), error: null }))
  mocks.press.mockImplementation(database)
  let edits = 0
  mocks.keep.mockImplementation(async () => ({ ok: true, path: `product/e${++edits}/edit.jpg` }))
  mocks.edit.mockImplementation(async (id: string, path: string | null, was: string | null) => {
    const { p } = find(id)
    if ((p.edit ?? null) !== was) return { ok: false, reason: 'Somebody worked on that photo meanwhile. Look at it again.', stale: true }
    p.edit = path
    return { ok: true }
  })
  mocks.make.mockImplementation(() => new Promise(done => {
    const n = makes.length + 1
    makes.push({ done: async (ok = true) => { await act(async () => { done(ok ? { ok: true, home: { id: `m${n}`, path: `product/m${n}/home.jpg` } } : { ok: false, why: 'this browser cannot open it' }); await vi.advanceTimersByTimeAsync(0) }) } })
  }))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['x'], { type: 'image/webp' }))))
})
afterEach(async () => {
  cleanup()
  // What is on its way is kept beside the page: nothing of one test reaches the next.
  for (const m of makes) await m.done(false)
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('what stands there', () => {
  it('one read; whose they are with how many; the photo with the others of its delivery, and what is known of the home', async () => {
    await draw()
    expect(mocks.rpc.mock.calls).toEqual([['mkt_delivery_book', { p_tab: 'new', p_key: null, p_from: 0 }]])
    expect([tabs(), rows()]).toEqual([['New8', 'In use2', 'Not used1'], ['KABBIN2A + L · Sand4', 'XAMMAR1A + CNR + 2A · Stone2', 'ANNSA3S2', 'Which product?OLD NAME1', 'KABBIN2A + L · Oat, 3S · Oat1']])
    expect([shown(), ...['Layout', 'Seat size', 'Colour', 'Fabric code', 'Legs', 'Condo or landed', 'Town'].map(k => field(k).value)]).toEqual(['Photo 1 of 4, KABBIN', '2A + L', '28', 'Sand', 'EZ-002', '6"', 'Condo', 'Subang Jaya'])
    expect(screen.getByText('31 Dec 2026')).toBeInTheDocument()
    // Its order is the team's.
    expect(screen.getByText('2990-DO-TEST-1').closest('[title]')).toHaveAttribute('title', 'Only the team sees it')
  })
  it('whoever may not press reads alone', async () => {
    await draw(false)
    expect([screen.queryByRole('button', { name: 'Use' }), screen.queryByRole('textbox'), rows().length]).toEqual([null, null, 5])
    await key('ArrowRight')
    expect(mocks.press).not.toHaveBeenCalled()
  })
  it('not read: said, and asked again', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    await draw()
    expect(screen.getByText('The photos could not be read.')).toBeInTheDocument()
    await press(button('Try again'))
    expect(rows().length).toBe(5)
  })
})

describe('pressed through', () => {
  it('Don’t use, Use: on to the next at once, the version for customers made behind it, the numbers along', async () => {
    const count = vi.fn()
    window.addEventListener('mkt:new-photos', count)
    await draw()
    await press(button('Don’t use'))
    expect([shown(), tabs(), said(), sent()]).toEqual(['Photo 2 of 4, KABBIN', ['New7', 'In use2', 'Not used2'], 'Not usedUndo', [`photo-0001 no ${SOFAS.kabbin}`]])
    await press(button('Use'))
    // Nothing is in use yet, and nobody waits for it.
    expect([shown(), tabs(), said(), sent().length]).toEqual(['Photo 3 of 4, KABBIN', ['New6', 'In use3', 'Not used2'], '1 photo in useUndo', 1])
    await makes[0].done()
    expect(mocks.press).toHaveBeenLastCalledWith('photo-0002', 'use', SOFAS.kabbin, { id: 'm1', path: 'product/m1/home.jpg', facts: { layout: '2A + L', seatSize: '28', fabricCode: 'EZ-002', colour: 'Sand', leg: '6"', homeType: 'Condo', town: 'Subang Jaya', shape: 'L-shape', deliveredMonth: '2026-12', parts: ['2A(LHF)', 'L(RHF)'] }, edit: null }, 'new')
    expect([tabs(), count.mock.calls.map(c => (c[0] as CustomEvent).detail)]).toEqual([['New6', 'In use3', 'Not used2'], [7, 6]])
    window.removeEventListener('mkt:new-photos', count)
  })
  it('← and → do the same; held down it is one press, and not while one writes', async () => {
    await draw()
    await key('ArrowLeft')
    await key('ArrowLeft', { repeat: true })
    await key('ArrowRight', { ctrlKey: true })
    await key('ArrowRight', {}, field('Colour'))
    expect([sent(), makes.length, shown()]).toEqual([[`photo-0001 no ${SOFAS.kabbin}`], 0, 'Photo 2 of 4, KABBIN'])
    await key('ArrowRight')
    expect([makes.length, shown()]).toEqual([1, 'Photo 3 of 4, KABBIN'])
    // Only where there are two to choose from.
    await press(button(/^Not used/))
    await key('ArrowLeft')
    await key('ArrowRight')
    expect([sent().length, makes.length]).toEqual([1, 1])
  })
  it('the version customers see cannot be made: it is not put in use, goes back among the new ones, and why is said', async () => {
    await draw()
    await press(button('Use'))
    await makes[0].done(false)
    expect([tabs(), said(), sent()]).toEqual([['New8', 'In use2', 'Not used1'], 'KABBIN, photo 1, is not in use: this browser cannot open it', []])
    // Refused by the database: what was made for it is taken away again.
    mocks.press.mockResolvedValueOnce({ ok: false, reason: 'At most 80 homes.' })
    await press(button('Use'))
    await makes[1].done()
    expect([tabs()[0], said(), mocks.back.mock.calls]).toEqual(['New8', 'At most 80 homes.', [[{ id: 'm2', path: 'product/m2/home.jpg' }]]])
  })
  it('the order of one product’s homes is the order Use was pressed in, whichever is made first', async () => {
    await draw()
    await press(button('Use'))
    await press(button('Use'))
    await makes[1].done()
    expect(sent()).toEqual([])
    await makes[0].done()
    expect(sent()).toEqual([`photo-0001 use ${SOFAS.kabbin}`, `photo-0002 use ${SOFAS.kabbin}`])
  })
  it('the last one: nothing is left, and that is said', async () => {
    all = all.slice(0, 1)
    await draw()
    for (let i = 0; i < 4; i++) await key('ArrowLeft')
    expect([screen.getByText('No new photos').textContent, tabs()]).toEqual(['No new photos', ['New', 'In use', 'Not used4']])
  })
  it('somebody else was faster: it is said, read again, and what they did stands', async () => {
    await draw()
    Object.assign(find('photo-0001').p, { stands: 'use', key: SOFAS.kabbin, at: '2026-12-31T09:30:00Z' })
    await press(button('Don’t use'))
    expect([said(), mocks.rpc.mock.calls.length, rows()[0], find('photo-0001').p.stands]).toEqual(['Somebody pressed on that photo meanwhile. Look at it again.', 2, 'KABBIN2A + L · Sand3', 'use'])
  })
})

describe('Undo', () => {
  it('of Don’t use: new again, where it stood', async () => {
    await draw()
    await press(button('Don’t use'))
    await press(button('Undo'))
    expect([sent(), tabs(), rows()[0]]).toEqual([[`photo-0001 no ${SOFAS.kabbin}`, `photo-0001 new ${SOFAS.kabbin}`], ['New8', 'In use2', 'Not used1'], 'KABBIN2A + L · Sand4'])
  })
  it('of Use, before it was made: nothing is sent at all, and what was made is thrown away', async () => {
    await draw()
    await press(button('Use'))
    await press(button('Undo'))
    expect(tabs()).toEqual(['New8', 'In use2', 'Not used1'])
    await makes[0].done()
    expect([sent(), tabs()[0], mocks.back.mock.calls.length]).toEqual([[], 'New8', 1])
  })
  it('of Use, once it is: taken out again', async () => {
    await draw()
    await press(button('Use'))
    await makes[0].done()
    await press(button('Undo'))
    expect([sent(), tabs()]).toEqual([[`photo-0001 use ${SOFAS.kabbin}`, `photo-0001 new ${SOFAS.kabbin}`], ['New8', 'In use2', 'Not used1']])
  })
  it('of Take down: the very version that was there, in its place', async () => {
    await draw()
    await press(button(/^In use/))
    await press(button('Take down'))
    // Loo, 2 January: "when press take down, i want it back to the original place , so that can reselect again".
    expect([said(), tabs()]).toEqual(['Taken down: it is new againUndo', ['New9', 'In use1', 'Not used1']])
    await press(button('Undo'))
    expect(mocks.press).toHaveBeenLastCalledWith('photo-0009', 'use', SOFAS.kabbin, expect.objectContaining({ id: 'h9', path: 'product/h9/home.jpg', place: 0 }), 'new')
    expect([makes.length, tabs()]).toEqual([0, ['New8', 'In use2', 'Not used1']])
  })
})

// 2027-01-02 — Loo, after the first photos: "can press delete right click, then will remove"; "add one pin action … will send this prefer photo first".
describe('a right click on a photo', () => {
  const list = async (el: HTMLElement) => { await act(async () => { fireEvent.contextMenu(el, { button: 2, clientX: 5, clientY: 5 }); await vi.advanceTimersByTimeAsync(0) }); return screen.queryAllByRole('menuitem').map(x => x.textContent) }
  const photo = () => screen.getByRole('button', { name: /^Photo \d of \d, / })
  const pick = async (name: string) => press(screen.getByRole('menuitem', { name }))
  it('Delete: it is gone, the next one stands there; Undo brings it back', async () => {
    await draw()
    expect(await list(photo())).toEqual(['Edit', 'Download', 'Delete'])
    await pick('Delete')
    expect([mocks.press.mock.lastCall, said(), tabs(), shown()]).toEqual([['photo-0001', 'gone', SOFAS.kabbin, null, 'new'], 'DeletedUndo', ['New7', 'In use2', 'Not used1'], 'Photo 1 of 3, KABBIN'])
    await press(button('Undo'))
    expect([mocks.press.mock.lastCall, tabs()]).toEqual([['photo-0001', 'back', SOFAS.kabbin, null, 'new'], ['New8', 'In use2', 'Not used1']])
  })
  it('another of its delivery, from its small picture, and one that was not used', async () => {
    await draw()
    await list(button('Photo 3'))
    await pick('Delete')
    expect([mocks.press.mock.lastCall?.slice(0, 2), shown()]).toEqual([['photo-0003', 'gone'], 'Photo 1 of 3, KABBIN'])
    await press(button(/^Not used/))
    expect(await list(photo())).toEqual(['Edit', 'Download', 'Delete'])
  })
  it('of one in use: Pin and Take down, no Delete; whoever looks alone may save it', async () => {
    await draw()
    await press(button(/^In use/))
    expect(await list(photo())).toEqual(['Pin', 'Download', 'Take down'])
    await pick('Pin')
    expect([mocks.press.mock.lastCall, said(), photo().textContent, button('Pinned').getAttribute('aria-pressed')]).toEqual([[expect.any(String), 'pin', '', { pin: true }, 'use'], 'Pinned: shown and sent firstUndo', 'Pinned', 'true'])
    await press(button('Pinned'))
    expect([mocks.press.mock.lastCall?.[3], said(), photo().textContent]).toEqual([{ pin: false }, 'Not pinned any moreUndo', ''])
    cleanup()
    await draw(false)
    expect(await list(photo())).toEqual(['Download'])
  })
  it('Download: the photo as it stands, under its product’s name', async () => {
    await draw()
    await list(photo())
    await pick('Download')
    expect([mocks.open.mock.lastCall, mocks.save.mock.lastCall]).toEqual([['/files/marketing/delivery/photo-0001/photo.webp'], ['a picture', 'KABBIN, photo 1']])
    mocks.save.mockResolvedValueOnce(false)
    await list(photo())
    await pick('Download')
    expect(said()).toBe('The photo could not be saved')
  })
})

describe('whose it is', () => {
  it('two models on one delivery: not used for one of them, it is new under the other still; used for one, under neither', async () => {
    await draw()
    await press(button(/^ANNSA/))
    await press(button('Don’t use'))
    expect([sent(), tabs()[0], rows().slice(1, 3)]).toEqual([[`photo-0005 no ${SOFAS.annsa}`], 'New8', ['XAMMAR1A + CNR + 2A · Stone2', 'ANNSA3S1']])
    await press(button('Use'))
    expect([rows().slice(1, 3), tabs()[0]]).toEqual([['XAMMAR1A + CNR + 2A · Stone1', 'Which product?OLD NAME1'], 'New7'])
  })
  it('the ERP says none: Use asks which, and the whole delivery is of that one from there on', async () => {
    await draw()
    await press(button(/^Which product\? OLD NAME/))
    await press(button('Use'))
    // 2990's sofas, and nothing else.
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['ANNSA', 'KABBIN', 'XAMMAR'])
    await press(screen.getByRole('option', { name: 'XAMMAR' }))
    await makes[0].done()
    expect(sent()).toEqual([`photo-0007 use ${SOFAS.xammar}`])
  })
  it('two sofas of one model that are not the same: which of them it shows is asked', async () => {
    await draw()
    await press(button(/^KABBIN 2A \+ L · Oat/))
    // Until then only what is so of both: where they went to.
    expect([screen.queryByRole('textbox'), screen.getByText('Shah Alam').textContent]).toEqual([null, 'Shah Alam'])
    await press(button('Use'))
    expect([screen.getByRole('listbox', { name: 'Which sofa?' }), ...screen.getAllByRole('option')].map(o => o.textContent).slice(1)).toEqual(['2A + L · Oat28', '3S · Oat28'])
    await press(screen.getByRole('option', { name: /^3S/ }))
    await makes[0].done()
    expect(mocks.press).toHaveBeenLastCalledWith('photo-0008', 'use', SOFAS.kabbin, expect.objectContaining({ facts: expect.objectContaining({ layout: '3S', shape: '3-seater', town: 'Shah Alam' }) }), 'new')
  })
  it('picked beforehand, it is filled in and nobody is asked; another product too', async () => {
    await draw()
    await press(button(/^KABBIN 2A \+ L · Oat/))
    await press(button('Which sofa?'))
    await press(screen.getByRole('option', { name: /^3S/ }))
    expect([field('Layout').value, field('Town').value]).toEqual(['3S', 'Shah Alam'])
    await press(within(screen.getByRole('region', { name: 'KABBIN' })).getByRole('button', { name: 'KABBIN' }))
    await press(screen.getByRole('option', { name: 'ANNSA' }))
    await press(button('Use'))
    await makes[0].done()
    expect(sent()).toEqual([`photo-0008 use ${SOFAS.annsa}`])
  })
})

describe('what is known of the home, put right', () => {
  const type = async (name: string, v: string) => { await act(async () => { fireEvent.change(field(name), { target: { value: v } }) }) }
  it('on a new one: for every photo of that delivery still to come', async () => {
    await draw()
    await type('Colour', 'Linen')
    await type('Layout', '1A + CNR + 2A')
    await press(button('Use'))
    expect([shown(), field('Colour').value, field('Layout').value]).toEqual(['Photo 2 of 4, KABBIN', 'Linen', '1A + CNR + 2A'])
    await makes[0].done()
    // Another layout is another shape; its parts are the ERP's no more.
    const { facts } = mocks.press.mock.calls[0][3] as HomePress
    expect([facts?.colour, facts?.shape, facts?.parts, facts?.fabricCode]).toEqual(['Linen', 'Corner', undefined, 'EZ-002'])
    await press(button(/^XAMMAR/))
    expect(field('Colour').value).toBe('Stone')
  })
  it('on one in use: kept a moment later, on every photo of that sofa', async () => {
    await draw()
    await press(button(/^In use/))
    expect(field('Colour').value).toBe('Sand')
    await type('Colour', 'Lin')
    await type('Colour', 'Linen')
    expect([field('Colour').value, sent()]).toEqual(['Linen', []])
    await act(async () => { await vi.advanceTimersByTimeAsync(900) })
    expect(mocks.press.mock.calls.map(c => [c[0], c[1], (c[3] as HomePress).facts?.colour])).toEqual([['photo-0009', 'facts', 'Linen'], ['photo-0010', 'facts', 'Linen']])
    await press(button('Photo 2'))
    expect(field('Colour').value).toBe('Linen')
  })
  it('left a moment after: kept all the same', async () => {
    await draw()
    await press(button(/^In use/))
    await type('Town', 'Kajang')
    cleanup()
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(mocks.press.mock.calls.map(c => c[1])).toEqual(['facts', 'facts'])
  })
})

// 2027-01-02 — Loo: "给 marketing 他们自己手动按 use 之前，他们可以按 edit 那个照片，这样就不需要 AI 那边确认".
describe('changed by hand before it is used', () => {
  const window2 = () => screen.queryByRole('dialog')
  const photo = () => screen.getByRole('button', { name: /^Photo \d of \d, / })
  it('kept: it stands in the photo’s place, and the version customers see is made out of it', async () => {
    await draw()
    await press(button('Edit'))
    expect([window2()!.getAttribute('aria-label'), window2()!.dataset.now, window2()!.dataset.own]).toEqual(['Edit KABBIN, photo 1', '/files/marketing/delivery/photo-0001/photo.webp', undefined])
    // ← and → press nothing while it is open.
    await key('ArrowRight')
    await press(button('Keep'))
    expect([window2(), mocks.edit.mock.calls, said(), shown()]).toEqual([null, [['photo-0001', 'product/e1/edit.jpg', null]], 'The photo is changedUndo', 'Photo 1 of 4, KABBIN'])
    expect([photo().querySelector('img')!.getAttribute('src'), photo().textContent]).toEqual(['/files/marketing/product/e1/edit.jpg', 'Edited'])
    await press(button('Use'))
    expect([vi.mocked(fetch).mock.calls.at(-1)![0], makes.length]).toEqual(['/files/marketing/product/e1/edit.jpg', 1])
    await makes[0].done()
    expect(mocks.press.mock.calls[0][3]).toMatchObject({ path: 'product/m1/home.jpg', edit: 'product/e1/edit.jpg' })
  })
  it('Undo, and the driver’s own again', async () => {
    await draw()
    await press(button('Edit'))
    await press(button('Keep'))
    await press(button('Undo'))
    expect([mocks.edit.mock.calls.at(-1), photo().textContent]).toEqual([['photo-0001', null, 'product/e1/edit.jpg'], ''])
    await press(button('Edit'))
    await press(button('Keep'))
    await press(button('Edit'))
    expect([window2()!.dataset.now, window2()!.dataset.own]).toEqual(['/files/marketing/product/e2/edit.jpg', '/files/marketing/delivery/photo-0001/photo.webp'])
    await press(button('Own again'))
    expect([mocks.edit.mock.calls.at(-1), said(), mocks.keep.mock.calls.length]).toEqual([['photo-0001', null, 'product/e2/edit.jpg'], 'As the driver took itUndo', 2])
  })
  it('it cannot be kept, or somebody else was at it meanwhile: why is said in its window, which stays', async () => {
    const no = vi.fn()
    window.addEventListener('no', e => no((e as CustomEvent).detail))
    mocks.keep.mockResolvedValueOnce({ ok: false, why: 'it could not be saved. Please try again' })
    await draw()
    await press(button('Edit'))
    await press(button('Keep'))
    find('photo-0001').p.edit = 'product/other/edit.jpg'
    await press(button('Keep'))
    expect([no.mock.calls, window2() !== null]).toEqual([[['The photo is not changed: it could not be saved. Please try again'], ['Somebody worked on that photo meanwhile. Look at it again.']], true])
    // Read again: what they made of it stands there.
    expect(photo().querySelector('img')!.getAttribute('src')).toBe('/files/marketing/product/other/edit.jpg')
  })
  it('left with something not kept: said, and gone on from', async () => {
    await draw()
    await press(button('Edit'))
    await press(button('Leave'))
    expect([window2(), said()]).toEqual([null, 'The photo is not changedGo on'])
    await press(button('Go on'))
    expect([window2()!.getAttribute('aria-label'), window2()!.dataset.left]).toEqual(['Edit KABBIN, photo 1', '1'])
  })
  it('not in use alone: one in use is taken down first; whoever looks alone has none', async () => {
    await draw()
    await press(button(/^Not used/))
    expect(button('Edit')).toBeInTheDocument()
    await press(button(/^In use/))
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    cleanup()
    await draw(false)
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
  })
})

describe('in use, and not used', () => {
  it('in use: what customers see of it, who pressed, and the way to its product', async () => {
    await draw()
    await press(button(/^In use/))
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_delivery_book', { p_tab: 'use', p_key: null, p_from: 0 })
    expect(button(/^Photo 1 of 3/).querySelector('img')).toHaveAttribute('src', '/files/marketing/product/h9/home.jpg')
    expect(screen.getByText('Mei Ling, 31 Dec, 10:00')).toBeInTheDocument()
    await press(within(screen.getByRole('region', { name: 'KABBIN' })).getByRole('button', { name: 'KABBIN' }))
    expect(opened).toHaveBeenCalledExactlyOnceWith(PRODUCTS[0])
    // Each tab is read once.
    await press(button(/^New/))
    await press(button(/^In use/))
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
  })
  it('another product picked for the rest of a delivery: one in use stays under its own', async () => {
    await draw()
    await press(button('Use'))
    await makes[0].done()
    await press(within(screen.getByRole('region', { name: 'KABBIN' })).getByRole('button', { name: 'KABBIN' }))
    await press(screen.getByRole('option', { name: 'ANNSA' }))
    expect(shown()).toBe('Photo 2 of 4, ANNSA')
    await press(button(/^In use/))
    expect([rows(), shown()]).toEqual([['KABBIN2A + L · Sand1', 'KABBIN2A + L · Sand2'], 'Photo 1 of 4, KABBIN'])
  })
  it('not used: found back with Use', async () => {
    await draw()
    await press(button(/^Not used/))
    expect([screen.queryByRole('button', { name: 'Don’t use' }), screen.queryByRole('button', { name: 'Take down' })]).toEqual([null, null])
    await press(button('Use'))
    await makes[0].done()
    expect([sent(), tabs()]).toEqual([[`photo-0011 use ${SOFAS.kabbin}`], ['New8', 'In use3', 'Not used']])
    // Undone, it lies among those not used again.
    await press(button('Undo'))
    expect([sent().slice(1), tabs(), rows().length]).toEqual([[`photo-0011 new ${SOFAS.kabbin}`, `photo-0011 no ${SOFAS.kabbin}`], ['New8', 'In use2', 'Not used1'], 1])
  })
  it('found back, used, and taken down later: it is new under its product, not only in the number', async () => {
    await draw()
    await press(button(/^Not used/))
    await press(button('Use'))
    await makes[0].done()
    await press(button(/^In use/))
    await press(button('Photo 3'))
    await press(button('Take down'))
    expect([sent().at(-1), tabs()]).toEqual([`photo-0011 no ${SOFAS.kabbin}`, ['New9', 'In use2', 'Not used']])
    await press(button(/^New/))
    expect(rows().at(-1)).toBe('KABBIN2A + L · Sand1')
  })
  it('the others of a delivery say where they are, and lead there', async () => {
    await draw()
    await press(button(/^In use/))
    await press(button('Photo 3, not used'))
    expect([tabs().length, screen.getByRole('button', { name: /^Not used/ }).getAttribute('aria-pressed'), shown()]).toEqual([3, 'true', 'Photo 3 of 3, KABBIN'])
  })
  it('one whose delivery the ERP took back stays in use, and says so', async () => {
    Object.assign(find('photo-0009').p, { off: true })
    await draw()
    await press(button(/^In use/))
    expect(screen.getByText('Taken back in the ERP')).toBeInTheDocument()
    // Taken down, it stands nowhere any more: there is no way back to promise.
    await press(screen.getByRole('button', { name: 'Photo 1' }))
    await press(button('Take down'))
    expect([said(), tabs()]).toEqual(['Taken down', ['New8', 'In use1', 'Not used1']])
  })
  /** One delivery to begin with, the next one after it. */
  const inTwo = () => mocks.rpc.mockImplementation(async (_: string, a: { p_from: number }) => ({
    data: structuredClone(a.p_from || tabsNow() ? sampleBook('new', null, all.slice(1, 2)) : { ...sampleBook('new', null, all.slice(0, 1)), more: true }), error: null,
  }))
  /** The first delivery is pressed through. */
  const tabsNow = () => (all[0].photos as Row[]).every(p => p.stands)
  it('more than sixty: the rest as it is asked for', async () => {
    inTwo()
    await draw()
    expect(rows().length).toBe(1)
    await press(button('More'))
    expect([mocks.rpc.mock.calls.map(c => c[1].p_from), rows().length, screen.queryByRole('button', { name: 'More' })]).toEqual([[0, 4], 3, null])
  })
  it('…and by itself, once all that are here are pressed through', async () => {
    inTwo()
    await draw()
    for (let i = 0; i < 4; i++) await key('ArrowLeft')
    expect([mocks.rpc.mock.calls.length, rows().length, shown()]).toEqual([2, 2, 'Photo 1 of 2, XAMMAR'])
  })
  // All sixty put in use in a minute: each waits for its version to be made, and the database has them among the new ones still.
  it('…though none of them is answered yet', async () => {
    inTwo()
    await draw()
    for (let i = 0; i < 4; i++) await key('ArrowRight')
    expect([mocks.rpc.mock.calls.map(c => c[1].p_from), sent(), shown()]).toEqual([[0, 4], [], 'Photo 1 of 2, XAMMAR'])
  })
  it('the numbers say there are some, and none is here: read from the beginning, once', async () => {
    mocks.rpc.mockImplementationOnce(async () => ({ data: { ...structuredClone(sampleBook('new', null, all.slice(0, 1))), n: { new: 6, use: 0, no: 0 } }, error: null }))
    mocks.rpc.mockImplementation(async () => ({ data: { n: { new: 2, use: 0, no: 0 }, photos: [], more: false, deliveries: [], homes: {} }, error: null }))
    mocks.press.mockImplementation(async () => ({ ok: true, n: { new: 2, use: 0, no: 4 }, stands: 'no', home: null, was: null }))
    await draw()
    for (let i = 0; i < 4; i++) await key('ArrowLeft')
    const asked = mocks.rpc.mock.calls.length
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    expect([asked <= 3, mocks.rpc.mock.calls.length, screen.getByText('No new photos').textContent]).toEqual([true, asked, 'No new photos'])
  })
})
