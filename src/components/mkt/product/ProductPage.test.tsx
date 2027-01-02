import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { LibFile } from '@/lib/marketing/library'
import type { SeriesPatch, ProductPatch } from '@/lib/marketing/story-edit'
import { productFromRow, rowOf, shopFromRow, storyOf, type BrandId, type ProductDoc, type Series, type Shop as ShopData, type Shot, type Warranties } from '@/lib/marketing/stories'
import { sampleBook, SOFAS } from '@/test/mkt-sample-deliveries'
import { productKey, sampleProduct, sampleShop, SERIES_IDS, type Row } from '@/test/mkt-sample-products'

// 2026-12-27 — Marketing's Product page (Marketing View v2, note 15), drawn with the handoff's own products: whose, all of them,
// their series, one of them — written at the left, seen by customers at the right, letter by letter —, kept as it is typed. The
// words and the rules are lib/marketing/stories.test.ts and story-edit.test.ts; what the database does with it is
// tests/member-sql/validate-marketing-product-stories.mjs.

const acts = vi.hoisted(() => ({ saveMktProduct: vi.fn(), putMktProducts: vi.fn(), dropMktProduct: vi.fn(), saveMktSeries: vi.fn(), dropMktSeries: vi.fn(), nameMktItem: vi.fn(), saveMktFabrics: vi.fn(), saveMktWarranty: vi.fn() }))
vi.mock('@/lib/marketing/story-actions', () => acts)
const db = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc, storage: { from: () => ({ upload: db.upload }) } }) }))
vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
vi.mock('../campaign/photo', () => ({ smallPicture: async () => new Blob(['s'], { type: 'image/jpeg' }) }))
// The version of a photo customers see, and what a press on a driver's photo does: each has tests of its own (deliveries/make.test.ts, Deliveries.test.tsx).
const made = vi.hoisted(() => ({ makeHome: vi.fn(), makeFront: vi.fn(), takeBack: vi.fn(async () => undefined), press: vi.fn(), open: vi.fn(async () => 'a picture'), save: vi.fn(async () => true) }))
vi.mock('../deliveries/picture', () => ({ opened: made.open, download: made.save }))
vi.mock('../deliveries/make', () => ({ makeHome: made.makeHome, makeFront: made.makeFront, takeBack: made.takeBack, keepEdit: vi.fn() }))
vi.mock('@/lib/marketing/delivery-actions', () => ({ pressMktDelivery: made.press, editMktDelivery: vi.fn() }))
vi.mock('./fonts', () => ({ STORY_FACES: 'faces' }))
// The Library's window has a test of its own (library/Pick.test.tsx): here, what it gives back.
const library = vi.hoisted(() => ({ asked: null as null | { co: string | null; kinds?: readonly string[]; several?: boolean; taken?: readonly string[]; onDone: (add: LibFile[], off: string[], late: string[]) => void } }))
vi.mock('../library/Pick', () => ({ default: (p: NonNullable<typeof library.asked>) => { library.asked = p; return <div role="dialog" aria-label="Library" /> } }))
const nav = vi.hoisted(() => ({ ears: new Set<() => void>() }))
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react')
  const hear = (ear: () => void) => { nav.ears.add(ear); return () => { nav.ears.delete(ear) } }
  return { useSearchParams: () => { const q = useSyncExternalStore(hear, () => window.location.search, () => ''); return useMemo(() => new URLSearchParams(q), [q]) } }
})

import { FrameProvider, WORK_LIST, type Frame } from '../frame/Bar'
import { DropHost } from '../frame/Drop'
import ProductPage from './ProductPage'
import { forget, forgetSeries } from './store'

const HOME = '/marketing/product'
/** The browser's history, as Next hears it. */
const put = window.history.replaceState.bind(window.history)
let stack: string[] = [], on = 0
const move = (to: number) => { on = to; put(null, '', stack[on]); nav.ears.forEach(ear => ear()) }

// ── The database ──
let docs: Record<BrandId, Map<string, ProductDoc>>
let series: Series[]
/** What each kind is covered for; its count goes on from test to test, as this window remembers the last it kept. */
const covers: Record<BrandId, Warranties> = { 2990: { rev: 0, of: {}, by: '', at: '' }, carres: { rev: 0, of: {}, by: '', at: '' } }
const cover = (of: Record<string, string>, b: BrandId = '2990') => {
  covers[b] = { ...covers[b], rev: covers[b].rev + 1, of }
  for (const [k, d] of docs[b]) docs[b].set(k, { ...d, warranty: of[d.kind] ?? '' })
}
const clone = <T,>(v: T): T => structuredClone(v)
const docOf = (name: string, b: BrandId = '2990') => [...docs[b].values()].find(d => d.name === name) as ProductDoc
const change = (name: string, to: Partial<ProductDoc>, b: BrandId = '2990') => { const d = docOf(name, b); docs[b].set(d.key, { ...d, ...to }) }
const STORY = ['items', 'secs', 'photos', 'hero', 'homes', 'homesOn'] as const
const story = (d: ProductDoc): Partial<ProductDoc> => Object.fromEntries(STORY.map(k => [k, clone(d[k])]))
const none: Partial<ProductDoc> = { items: [], secs: null, photos: [], hero: null, homes: [], homesOn: true }
const refusal = (reason: string) => ({ ok: false as const, reason, bad: true })
/** The stories set aside, by their id. */
const aside = new Map<string, Partial<ProductDoc>>()
/** mkt_product_save: the parts sent over what it has, on the version it was read. The first word written here takes the POS's story
 * over; one that gives way to another is set aside; all of it taken out again where the POS has none, nothing is written. Published, it
 * is so in the series it was read in, or not at all; what is new is on its way to the tablets, once the POS reads from here. */
const placed = new Set<string>()
/** Whose photo a home is: kept for the hour it can be put back in. */
const froms = new Map<string, string>()
/** The photos its POS showed: each kept for the hour it can be put back in. */
const fronts = new Map<string, Shot>()
const save = async (b: BrandId, key: string, rev: number, patch: ProductPatch) => {
  const was = docs[b].get(key)
  if (!was) {
    const d = { ...productFromRow({ key, name: patch.name, kind: patch.kind, on: true, typed: true, rev: 1, telling: 't0' })! }
    docs[b].set(key, d)
    return { ok: true, doc: clone(d) }
  }
  if (rev !== was.rev) return { ok: false, reason: 'Somebody changed this product meanwhile. Look at it again.', fresh: clone(was) }
  const { photos, homes, telling, live, posPhoto, ...rest } = patch
  for (const h of was.homes) if (h.from) froms.set(h.id, h.from)
  if (was.posPhoto) fronts.set(was.posPhoto.id, was.posPhoto)
  const kept = (l: readonly { id: string }[], had: readonly Shot[]) => l.map(f => ({ mime: 'image/jpeg', by: 'Rachel', ...(froms.has(f.id) ? { from: froms.get(f.id) } : {}), ...had.find(x => x.id === f.id), ...f }))
  let to: Partial<ProductDoc> = {}
  if (telling !== undefined && telling !== was.telling) {
    if (!telling && !was.pos) return refusal('The POS has no story of it.')
    if (telling && !aside.has(telling)) return refusal('That story is not there any more.')
    if (was.telling) aside.set(was.telling, story(was))
    to = {
      ...(telling ? aside.get(telling) : story(productFromRow(sampleProduct(b, was.name))!)), telling,
      kept: [...(was.telling ? [{ id: was.telling, at: was.at, by: was.by }] : []), ...was.kept.filter(k => k.id !== telling)],
    }
  } else if (!was.telling && STORY.some(k => k in patch)) to = { telling: `t${was.rev + 1}` }
  const d = {
    ...was, ...to, ...rest, ...(photos ? { photos: kept(photos, was.photos) } : {}), ...(homes ? { homes: kept(homes, was.homes) } : {}),
    // The photo its POS shows: on its way there, until the ERP asked.
    ...(posPhoto === undefined ? {} : { posPhoto: posPhoto && { mime: 'image/jpeg', by: 'Rachel', ...fronts.get(posPhoto.id), ...posPhoto }, posPhotoIs: { in: false, asked: '2026-12-27T08:00:00+08:00', quiet: false } }),
    rev: was.rev + 1, by: 'Rachel', at: '2026-12-27T08:00:00+08:00', tablet: was.tablet && { ...was.tablet, is: 'way' as const },
  } as ProductDoc
  if (typeof live === 'string' && live !== (d.series ?? '')) return refusal('Its series changed meanwhile. Look at it again.')
  if (live !== undefined) Object.assign(d, { live: live !== false }, live === false || d.typed ? {} : { shown: { by: placed.has(key) || patch.series !== undefined ? 'here' : 'pos', series: d.series, story: storyOf(d) } })
  if (patch.series !== undefined) placed.add(key)
  if (!d.pos && !d.typed && !d.items.length && !d.photos.length && !d.homes.length && !d.secs) Object.assign(d, none, { telling: '' })
  docs[b].set(key, d)
  return { ok: true, doc: clone(d) }
}
const saveSeries = async (_: BrandId, id: string, rev: number, patch: SeriesPatch) => {
  const was = series.find(s => s.id === id)
  if (!was) series = [...series, { id, no: null, name: '', text: '', tone: '', feat: '', price: null, from: false, shade: 0, by: '', at: '', ...patch, rev: 1 }]
  else if (was.rev !== rev) return { ok: false, reason: 'Somebody changed this series meanwhile.', fresh: clone(was) }
  else series = series.map(s => (s.id === id ? { ...s, ...patch, rev: s.rev + 1, by: 'Rachel' } : s))
  return { ok: true, series: clone(series.find(s => s.id === id)) }
}
const saveWarranty = async (b: BrandId, rev: number, patch: Record<string, string>) => {
  if (rev !== covers[b].rev) return { ok: false, reason: 'Somebody changed the warranty meanwhile. Look at it again.', fresh: clone(covers[b]) }
  cover(Object.fromEntries(Object.entries({ ...covers[b].of, ...patch }).filter(x => x[1])), b)
  covers[b].by = 'Rachel'
  return { ok: true, warranty: clone(covers[b]) }
}
let fabricsNow: ShopData['fabrics'] | null = null
const shops = (): Record<BrandId, ShopData> => {
  const [ours, carres] = [shopFromRow(sampleShop('2990')), shopFromRow(sampleShop('carres'))]
  return {
    2990: { ...ours, ...(fabricsNow ? { fabrics: clone(fabricsNow) } : {}), series: clone(series), warranty: clone(covers['2990']), rows: [...docs['2990'].values()].map(rowOf) },
    carres: { ...carres, warranty: clone(covers.carres), rows: [...docs.carres.values()].map(rowOf) },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const all = (b: BrandId, names: string[]) => new Map(names.map(n => { const d = productFromRow(sampleProduct(b, n))!; return [d.key, d] as const }))
  docs = { 2990: all('2990', ['2392', 'Annsa', 'BADDAK', 'AKKA-FIRM', 'Makoto']), carres: all('carres', ['B1201F', 'Cody', 'Victoria']) }
  series = shopFromRow(sampleShop('2990')).series
  cover({}); cover({}, 'carres')
  aside.clear()
  placed.clear()
  for (const b of ['2990', 'carres'] as const) for (const key of docs[b].keys()) forget(b, key)
  series.forEach(s => forgetSeries(s.id))
  acts.saveMktProduct.mockImplementation(save)
  acts.saveMktSeries.mockImplementation(saveSeries)
  acts.saveMktWarranty.mockImplementation(saveWarranty)
  acts.putMktProducts.mockImplementation(async (b: BrandId, moves: { key: string; series: string | null }[]) => ({ ok: true, rows: moves.map(m => { const d = { ...docs[b].get(m.key)!, series: m.series }; docs[b].set(m.key, { ...d, rev: d.rev + 1 }); return rowOf(docs[b].get(m.key)!) }) }))
  acts.dropMktSeries.mockResolvedValue({ ok: true })
  acts.dropMktProduct.mockResolvedValue({ ok: true })
  db.rpc.mockImplementation(async (_: string, q: { p_brand: string; p_key: string }) => ({ data: raw(docs[q.p_brand === 'CAR' ? 'carres' : '2990'].get(q.p_key)), error: null }))
  db.upload.mockResolvedValue({ data: {}, error: null })
  made.makeHome.mockImplementation(async (_: Blob, name?: string) => { const n = made.makeHome.mock.calls.length; return { ok: true, home: { id: `m${n}`, path: `product/m${n}/home.jpg`, name } } })
  made.makeFront.mockImplementation(async (_: Blob, name?: string) => { const n = made.makeFront.mock.calls.length; return { ok: true, photo: { id: `f${n}`, path: `product/f${n}/front.jpg`, preview: `product/f${n}/small.jpg`, name, mime: 'image/jpeg' } } })
  // A photo that is in the bucket already.
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['x'], { type: 'image/jpeg' }))))
  stack = [HOME]
  move(0)
  vi.spyOn(window.history, 'pushState').mockImplementation((_, __, url) => { stack = [...stack.slice(0, on + 1), String(url)]; move(on + 1) })
  vi.spyOn(window.history, 'replaceState').mockImplementation((_, __, url) => { stack[on] = String(url); move(on) })
  vi.spyOn(window.history, 'go').mockImplementation(n => { move(on + (n ?? 0)); window.dispatchEvent(new PopStateEvent('popstate')) })
})
afterEach(async () => { cleanup(); await act(async () => { await vi.runAllTimersAsync() }); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
/** As mkt_product() writes it. */
const raw = (d: ProductDoc | undefined): Row | null => (d ? { ...clone(d) } as unknown as Row : null)

const page = (props: { can?: boolean; first?: ProductDoc | null } = {}) => <DropHost><ProductPage shops={shops()} first={props.first ?? null} can={props.can ?? true} /></DropHost>
const draw = async (at = '', props: { can?: boolean } = {}) => {
  if (at) { stack = [`${HOME}${at}`]; move(0) }
  const r = render(page(props))
  await act(async () => {})
  return r
}
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const press = async (el: Element, more = {}) => { await act(async () => { fireEvent.click(el, { detail: 1, ...more }) }) }
const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } })
const key = (el: Element, k: string) => act(async () => { fireEvent.keyDown(el, { key: k }) })
const button = (name: string | RegExp, within_: HTMLElement = document.body) => within(within_).getByRole('button', { name })
const group = (name: string) => screen.getAllByRole('group', { name })[0]
const choose = async (name: string | RegExp) => press(screen.getByRole('menuitem', { name }))
const toast = () => document.querySelector<HTMLElement>('[data-mv] > [role="status"]')
const said = () => toast()?.textContent ?? ''
const undo = async () => press(within(toast()!).getByRole('button', { name: 'Undo' }))
const cards = () => screen.getAllByRole('article').map(a => a.querySelector('[data-open]')!.textContent)
const seen = () => screen.getByRole('region', { name: 'What customers see' })
const written = () => screen.getByRole('region', { name: 'What is written' })
/** Only the parts that were sent, call by call. */
const sent = () => acts.saveMktProduct.mock.calls.map(c => c[3])
const field = (name: string) => within(written()).getByRole('textbox', { name }) as HTMLTextAreaElement
const tab = (name: string) => press(within(group('What to fill in')).getByRole('button', { name: new RegExp(`^${name}`) }))
const see = (name: string | RegExp) => press(within(group('What customers see')).getByRole('button', { name }))
/** What stands beside Publish of the tablets. */
const tablets = () => within(seen()).queryByRole('status')?.textContent ?? null

describe('whose products, and which', () => {
  it('the photos drivers took of 2990’s have an address of their own, from either place; Carres has none', async () => {
    // On a phone it stands under the search, else in the bar.
    const photos = () => screen.getAllByRole('link', { name: 'From deliveries' })[0]
    await draw()
    expect(photos()).toHaveAttribute('href', '/marketing/product?brand=2990&deliveries=1')
    await press(photos())
    expect([window.location.search, stack.length, screen.getByRole('group', { name: 'Photos from deliveries' })]).toEqual(['?brand=2990&deliveries=1', 2, expect.anything()])
    // ‹ leads to 2990's list, and from there again.
    await press(screen.getByRole('link', { name: 'All products' }))
    expect([window.location.search, cards().length]).toEqual(['?brand=2990', 5])
    await press(photos())
    expect(window.location.search).toBe('?brand=2990&deliveries=1')
    cleanup()
    await draw('?brand=carres')
    expect(screen.queryByRole('link', { name: 'From deliveries' })).toBeNull()
  })
  it('asks whose first, then lists them; one opened has an address of its own and the browser’s back steps back', async () => {
    await draw()
    expect(screen.getAllByRole('link').filter(a => a.getAttribute('href')?.includes('brand=')).map(a => a.getAttribute('aria-label'))).toEqual(['From deliveries', '2990 Home, 5 products', 'Carres, 3 products'])
    await press(screen.getByRole('link', { name: /^2990 Home/ }))
    expect([window.location.search, stack.length]).toEqual(['?brand=2990', 2])
    // The ones with the most to show first.
    expect(cards().slice(0, 2)).toEqual(['2392', 'Annsa'])
    await press(screen.getAllByRole('article')[0])
    expect([window.location.search, stack.length]).toEqual(['?brand=2990&model=2392', 3])
    expect(within(written()).getByRole('button', { name: '2392' })).toBeInTheDocument()
    // Another in this one's place: no step deeper.
    await press(within(written()).getByRole('button', { name: '2392' }))
    await press(screen.getByRole('option', { name: /^Annsa/ }))
    expect([window.location.search, stack.length]).toEqual(['?brand=2990&model=Annsa', 3])
    await press(screen.getByRole('link', { name: 'All products' }))
    expect([window.location.search, on]).toEqual(['?brand=2990', 1])
    await pass(700)
    await press(screen.getByRole('link', { name: 'All brands' }))
    expect([window.location.search, on]).toEqual(['', 0])
  })
  // 27 Dec 2026, the review of PR 15: the eye, Back, then Delete product stood on the two brands.
  it('what is closed by the phone’s Back is no step of the page; an address the app’s ‹ wrote is where one is', async () => {
    await draw()
    await press(screen.getByRole('link', { name: /^2990 Home/ }))
    await press(screen.getAllByRole('article')[0])
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')) })
    await press(screen.getByRole('link', { name: 'All products' }))
    expect([window.location.search, on]).toEqual(['?brand=2990', 1])
    await pass(700)
    // Opened by a link, its list written in its place by the app; a list over that closed by Back; then one of them, and back.
    cleanup()
    stack = ['/marketing', `${HOME}?brand=2990&model=2392`]
    move(1)
    render(page())
    await act(async () => { window.history.replaceState(null, '', `${HOME}?brand=2990`) })
    await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')) })
    await press(screen.getAllByRole('article')[0])
    expect(on).toBe(2)
    await press(screen.getByRole('link', { name: 'All products' }))
    expect([window.location.search, on]).toEqual(['?brand=2990', 1])
  })
  it('a link opens the product it names, by its name, its code or its id', async () => {
    for (const word of ['BADDAK', '2385', productKey('3f143d81')]) {
      const { unmount } = await draw(`?brand=2990&model=${word}`)
      expect(within(written()).getByRole('button', { name: 'BADDAK' })).toBeInTheDocument()
      unmount()
    }
  })
  it('an address that names none of them: the list, and a word', async () => {
    await draw('?brand=carres&model=Nobody')
    expect([said(), window.location.search]).toEqual(['“Nobody” is not on the list', '?brand=carres'])
  })
})

describe('the list', () => {
  it('narrows by its kinds, by how far they are, by its series and by what is searched, and comes back as it was left', async () => {
    await draw('?brand=2990')
    expect([...group('Category').querySelectorAll('button')].map(b => b.textContent)).toEqual(['All5', 'Sofa4', 'Mattress1'])
    expect([...group('Status').querySelectorAll('button')].map(b => b.textContent)).toEqual(['4No info', '0Draft', '1Published'])
    await press(button(/^Sofa/, group('Category')))
    expect(cards()).toEqual(['2392', 'Annsa', 'BADDAK', 'Makoto'])
    await press(button(/No info/, group('Status')))
    expect(cards()).toEqual(['Annsa', 'BADDAK', 'Makoto'])
    type(screen.getAllByRole('searchbox')[0], 'ann')
    expect(cards()).toEqual(['Annsa'])
    await press(screen.getByRole('article'))
    await press(screen.getByRole('link', { name: 'All products' }))
    expect([cards(), (screen.getAllByRole('searchbox')[0] as HTMLInputElement).value]).toEqual([['Annsa'], 'ann'])
    type(screen.getAllByRole('searchbox')[0], 'nothing like it')
    expect(screen.getByText('No results')).toBeInTheDocument()
  })
  it('as rows, sorted by a head, the other way round when it is pressed again; those off in the POS apart', async () => {
    change('BADDAK', { on: false })
    await draw('?brand=2990')
    expect(within(screen.getByRole('region', { name: 'Off in the POS' })).getByRole('heading').textContent).toBe('Off in POS2')
    await press(button('List'))
    const names = () => within(screen.getByRole('region', { name: 'On in the POS' })).getAllByRole('row').slice(1).map(r => within(r).getAllByRole('button')[0].textContent)
    await press(screen.getAllByRole('button', { name: 'Product' })[0])
    expect(names()).toEqual(['2392', 'AKKA-FIRM', 'Annsa'])
    await press(screen.getAllByRole('button', { name: 'Product' })[0])
    expect([names(), screen.getAllByRole('columnheader', { name: 'Product' })[0].getAttribute('aria-sort')]).toEqual([['Annsa', 'AKKA-FIRM', '2392'], 'descending'])
  })
  it('what is done to a product, on a right click', async () => {
    await draw('?brand=2990')
    fireEvent.contextMenu(screen.getAllByRole('article')[1])
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Open', 'Change photo', 'Series'])
    await choose('Series')
    await press(screen.getByRole('option', { name: /^Signature/ }))
    expect(acts.putMktProducts).toHaveBeenCalledWith('2990', [{ key: docOf('Annsa').key, series: SERIES_IDS.signature }])
  })
  it('whoever may only read changes nothing', async () => {
    await draw('?brand=2990', { can: false })
    expect([screen.queryAllByTitle('Series'), screen.queryByTitle('New series')]).toEqual([[], null])
    fireEvent.contextMenu(screen.getAllByRole('article')[1])
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Open'])
  })
})

describe('its series', () => {
  const tile = (name: string) => within(screen.getByRole('region', { name: 'Series' })).getAllByRole('button').find(b => b.hasAttribute('aria-pressed') && b.textContent?.startsWith(name)) as HTMLElement
  it('a product put in one is there at once; Undo puts it back where it was', async () => {
    await draw('?brand=2990')
    await press(within(screen.getAllByRole('article')[0]).getByTitle('Series'))
    await press(screen.getByRole('option', { name: /^Atelier/ }))
    expect([tile('Atelier').textContent, tile('Beyond').textContent, said()]).toEqual(['Atelier1From RM 4,990', 'Beyond0RM 3,990', '2392 is now in Atelier. Publish to change the tabletsUndo'])
    // The tablets have it in Beyond until then.
    expect(within(screen.getAllByRole('article')[0]).getByText('Waits for Publish')).toBeInTheDocument()
    await undo()
    expect(screen.queryByText('Waits for Publish')).toBeNull()
    expect(acts.putMktProducts).toHaveBeenLastCalledWith('2990', [{ key: docOf('2392').key, series: SERIES_IDS.beyond }])
    expect(tile('Beyond').textContent).toBe('Beyond1RM 3,990')
  })
  it('refused, it goes back by itself and says why', async () => {
    acts.putMktProducts.mockResolvedValue({ ok: false, reason: 'That series is not there any more.' })
    await draw('?brand=2990')
    await press(within(screen.getAllByRole('article')[1]).getByTitle('Series'))
    await press(screen.getByRole('option', { name: /^Signature/ }))
    expect([tile('Signature').textContent, said()]).toEqual(['Signature0RM 2,990', 'That series is not there any more.'])
  })
  it('a card let go over one is in it', async () => {
    await draw('?brand=2990')
    const card = screen.getAllByRole('article')[1]
    fireEvent.dragStart(card, { dataTransfer: { setData: vi.fn(), effectAllowed: '' } })
    fireEvent.dragOver(tile('Beyond'), { dataTransfer: { dropEffect: '' } })
    expect(tile('Beyond').dataset.in).toBe('true')
    await act(async () => { fireEvent.drop(tile('Beyond'), { dataTransfer: {} }) })
    fireEvent.dragEnd(card)
    expect([said(), tile('Beyond').textContent, window.location.search]).toEqual(['Annsa is now in BeyondUndo', 'Beyond2RM 3,990', '?brand=2990'])
  })
  // 27 Dec 2026 — the user: "它应该是可以跳进去，open 进去 edit … 但是我发现它跳不进去". Past four pixels a press is a drag to the browser.
  it('a card pressed by a hand that moves a little opens', async () => {
    await draw('?brand=2990')
    const card = screen.getAllByRole('article')[0]
    fireEvent.dragStart(card, { dataTransfer: { setData: vi.fn(), effectAllowed: '' } })
    fireEvent.dragOver(card, { dataTransfer: { dropEffect: '' } })
    expect(card.dataset.dragged).toBe('true')
    await act(async () => { fireEvent.dragEnd(card) })
    expect(window.location.search).toBe('?brand=2990&model=2392')
    expect(written()).toBeInTheDocument()
    expect(acts.putMktProducts).not.toHaveBeenCalled()
  })
  it('opened, it says what it is: kept as it is typed, only what changed', async () => {
    await draw('?brand=2990')
    await press(tile('Beyond'))
    const band = screen.getByRole('region', { name: 'Beyond' })
    expect(cards()).toEqual(['2392'])
    type(within(band).getByRole('textbox', { name: 'Tone' }), 'Calm, a little proud')
    expect(within(band).getByRole('button', { name: 'Save' })).toBeInTheDocument()
    await pass(900)
    expect(acts.saveMktSeries).toHaveBeenCalledWith('2990', SERIES_IDS.beyond, 1, { tone: 'Calm, a little proud' })
    expect(within(band).getByRole('button', { name: 'Saved' })).toBeDisabled()
    // The POS's three stay: no way to delete one.
    expect(within(band).queryByTitle('More')).toBeNull()
    await press(button('Close', band))
    expect(cards()).toHaveLength(5)
  })
  it('many products at once', async () => {
    await draw('?brand=2990')
    await press(tile('Signature'))
    await press(screen.getAllByRole('button', { name: 'Products' })[0])
    const win = screen.getByRole('dialog', { name: 'Products for Signature' })
    expect(within(win).getByRole('button', { name: 'Add' })).toBeDisabled()
    await press(within(win).getByRole('button', { name: 'Annsa' }))
    await press(within(win).getByRole('button', { name: 'Makoto' }))
    await press(within(win).getByRole('button', { name: 'Add 2' }))
    expect([said(), cards()]).toEqual(['2 products are now in SignatureUndo', ['Annsa', 'Makoto']])
  })
  it('a new one is nowhere until something is written of it; left untouched it is gone', async () => {
    await draw('?brand=carres')
    await press(button('Series'))
    const name = screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement
    expect([name.value, document.activeElement === name, tile('New series').getAttribute('aria-pressed')]).toEqual(['New series', true, 'true'])
    await press(within(screen.getByRole('region', { name: 'New series' })).getByRole('button', { name: 'Close' }))
    await pass(900)
    expect([acts.saveMktSeries.mock.calls.length, screen.queryByRole('region', { name: 'Series' })]).toEqual([0, null])
    await press(button('Series'))
    type(screen.getByRole('textbox', { name: 'Name' }), 'Sleep well')
    await pass(900)
    expect(acts.saveMktSeries.mock.calls[0].slice(2)).toEqual([0, { name: 'Sleep well' }])
    expect(tile('Sleep well')).toBeInTheDocument()
  })
  it('products put in one just begun make it one first', async () => {
    await draw('?brand=2990')
    await press(within(screen.getAllByRole('article')[1]).getByTitle('Series'))
    await press(screen.getByText('New series'))
    await pass(0)
    const [, id, rev, patch] = acts.saveMktSeries.mock.calls[0]
    expect([rev, patch]).toEqual([0, { name: 'New series' }])
    expect(acts.putMktProducts).toHaveBeenCalledWith('2990', [{ key: docOf('Annsa').key, series: id }])
    expect(tile('New series').textContent).toBe('New series1')
    // Its name is asked at once, and goes on the version it has now.
    type(screen.getByRole('textbox', { name: 'Name' }), 'Little homes')
    await pass(900)
    expect(acts.saveMktSeries).toHaveBeenLastCalledWith('2990', id, 1, { name: 'Little homes' })
  })
  // The user, 27 December 2026: "价钱、combo … 还是由 POS（Modular）决定，Marketing View 不要改这些。"
  it('its price is the POS’s: read, and typed nowhere; words that name another one are said under them, once', async () => {
    await draw('?brand=2990')
    await press(tile('Beyond'))
    const band = screen.getByRole('region', { name: 'Beyond' })
    const box = (name: string) => within(band).getByRole('textbox', { name })
    expect([within(band).getByText('RM 3,990'), within(band).getAllByRole('textbox').map(x => x.dataset.field), within(band).queryByRole('status')]).toEqual([expect.anything(), ['name', 'text', 'tone', 'feat'], null])
    type(box('Description'), 'One clear price: RM2,990.')
    type(box('Features'), 'From RM2,490')
    expect([within(band).getByRole('status').textContent, box('Description').closest('div')?.contains(within(band).getByRole('status'))]).toEqual(['In the POS: RM 3,990', true])
    type(box('Description'), 'One clear price: RM3,990.')
    expect(box('Features').closest('div')?.contains(within(band).getByRole('status'))).toBe(true)
    type(box('Features'), 'Its own idea')
    expect(within(band).queryByRole('status')).toBeNull()
  })
  it('one made here is deleted with a way back; its products are in none meanwhile', async () => {
    series = [...series, { ...series[0], id: 'own', no: null, name: 'Little homes', price: null, rev: 4 }]
    change('Annsa', { series: 'own' })
    await draw('?brand=2990')
    await press(tile('Little homes'))
    await press(screen.getAllByTitle('More').at(-1)!)
    await choose('Delete series')
    expect([acts.dropMktSeries.mock.calls[0], said(), screen.queryByRole('region', { name: 'Little homes' })]).toEqual([['own'], 'Little homes is deletedUndo', null])
    await undo()
    expect([acts.dropMktSeries.mock.calls[1], tile('Little homes').textContent]).toEqual([['own', true], 'Little homes1'])
  })
})

describe('one product, as it is written', () => {
  it('kept as it is typed, only what changed, and what customers see follows every letter', async () => {
    await draw('?brand=2990&model=2392')
    expect(within(written()).getByRole('button', { name: 'Saved' })).toBeDisabled()
    type(field('Heading'), 'Two shores, one line')
    // The photo view says it before anything is saved.
    expect([within(written()).getByRole('button', { name: 'Save' }).textContent, acts.saveMktProduct.mock.calls.length]).toEqual(['Save', 0])
    await see('Full story')
    expect(within(seen()).getByRole('heading', { name: 'Two shores, one line' })).toBeInTheDocument()
    await pass(900)
    const [brand, id, rev, patch, posSeen, leaving] = acts.saveMktProduct.mock.calls[0]
    expect([brand, id, rev, Object.keys(patch), patch.items[0].h, posSeen, leaving]).toEqual(['2990', docOf('2392').key, 0, ['items'], 'Two shores, one line', 'seen-1', false])
    expect(within(written()).getByRole('button', { name: 'Saved' }).title).toMatch(/^Last saved by Rachel/)
    // Written here from now on; which story of the POS its writer had in front of him goes with every save.
    type(field('Heading'), 'One line')
    await pass(900)
    expect(acts.saveMktProduct.mock.calls[1].slice(2)).toEqual([1, { items: expect.anything() }, 'seen-1', false])
  })
  it('somebody else wrote on it meanwhile: both stand, and nothing typed is lost', async () => {
    await draw('?brand=2990&model=2392')
    change('2392', { rev: 3, telling: 't3', rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }], series: SERIES_IDS.atelier })
    type(field('Heading'), 'Mine')
    await pass(900)
    expect(sent().map(p => Object.keys(p))).toEqual([['items'], ['items']])
    expect([field('Heading').value, docOf('2392').items[0].h, docOf('2392').rows[0].v]).toEqual(['Mine', 'Mine', 'Wipe it'])
    await tab('Spec')
    expect(field('Care').value).toBe('Wipe it')
  })
  it('the same words by both: ours stand, said, with the way to theirs', async () => {
    await draw('?brand=2990&model=2392')
    change('2392', { rev: 1, telling: 't1', items: docOf('2392').items.map((x, i) => (i ? x : { ...x, h: 'Theirs' })) })
    type(field('Heading'), 'Mine')
    await pass(900)
    expect([said(), docOf('2392').items[0].h]).toEqual(['Somebody else wrote “Theirs” as the heading of AboutUndo', 'Mine'])
    await undo()
    await pass(10)
    expect([field('Heading').value, docOf('2392').items[0].h]).toEqual(['Theirs', 'Theirs'])
  })
  it('one part the database does not take waits on the screen; the rest is kept', async () => {
    acts.saveMktProduct.mockImplementation(async (b, k, rev, patch) => ('items' in patch ? { ok: false, reason: 'At most 60 items.', bad: true } : save(b, k, rev, patch)))
    await draw('?brand=2990&model=2392')
    type(field('Heading'), 'Not taken')
    await press(within(written()).getByTitle('Series'))
    await press(screen.getByRole('option', { name: /^Atelier/ }))
    await pass(900)
    expect([docOf('2392').series, said(), field('Heading').value, within(written()).getByRole('button', { name: 'Save' }).textContent]).toEqual([SERIES_IDS.atelier, 'At most 60 items.', 'Not taken', 'Save'])
    // Asked for by hand it is tried again.
    const before = acts.saveMktProduct.mock.calls.length
    await press(within(written()).getByRole('button', { name: 'Save' }))
    expect(acts.saveMktProduct.mock.calls.length).toBe(before + 1)
  })
  it('left with a word still waiting: it is kept on the way out, and the list says how far it is already', async () => {
    await draw('?brand=2990&model=Annsa')
    await press(button('About'))
    type(field('Short text'), 'A quiet sofa')
    await press(screen.getByRole('link', { name: 'All products' }))
    expect(within(screen.getAllByRole('article').find(a => a.textContent?.includes('Annsa'))!).getByRole('img', { name: 'Draft' })).toBeInTheDocument()
    await pass(0)
    expect([acts.saveMktProduct.mock.calls.at(-1)![5], docOf('Annsa').items[0].t]).toEqual([true, 'A quiet sofa'])
  })
  it('left while nothing can be sent: it stands there again when it is opened next, and is kept then', async () => {
    await draw('?brand=2990&model=Annsa')
    await press(button('About'))
    acts.saveMktProduct.mockRejectedValue(new Error('offline'))
    type(field('Short text'), 'A quiet sofa')
    await pass(900)
    expect([said(), docOf('Annsa').items.length]).toEqual(['It could not be saved. Please try again.', 0])
    await press(screen.getByRole('link', { name: 'All products' }))
    await pass(0)
    acts.saveMktProduct.mockImplementation(save)
    await press(button('Annsa'))
    await pass(10)
    expect(field('Short text').value).toBe('A quiet sofa')
    await pass(900)
    expect([docOf('Annsa').items.map(x => x.t), within(written()).getByRole('button', { name: 'Saved' })]).toEqual([['A quiet sofa'], expect.anything()])
  })
  it('published by one press; until something is written there is nothing to publish', async () => {
    await draw('?brand=2990&model=Annsa')
    expect([button('Publish', seen()), within(seen()).getByText('No info')].map(x => x.textContent)).toEqual(['Publish', 'No info'])
    expect(button('Publish', seen())).toBeDisabled()
    await tab('Spec')
    await press(button(/^More details/))
    type(field('Care'), 'Wipe it')
    expect(within(seen()).getByText('Draft')).toBeInTheDocument()
    await press(button('Publish', seen()))
    await pass(0)
    expect([docOf('Annsa').live, said(), button('Published', seen()).textContent]).toEqual([true, 'Annsa is published', 'Published'])
    await press(within(written()).getByTitle('More'))
    await choose('Back to draft')
    await pass(0)
    expect([docOf('Annsa').live, said()]).toEqual([false, 'Annsa is a draft againUndo'])
    await undo()
    await pass(0)
    expect([docOf('Annsa').live, sent().slice(1)]).toEqual([true, [{ live: false }, { live: '' }]])
  })
  // The review of 27 December (7, 2): of a product in no series "is published" was never said; a draft again and Undo, all that waited went.
  it('in no series it is published as any other, and sent once', async () => {
    change('Annsa', { items: about })
    await draw('?brand=2990&model=Annsa')
    await press(button('Publish', seen()))
    await pass(0)
    const word = said()
    await pass(5_000)
    expect([word, docOf('Annsa').shown, sent()]).toEqual(['Annsa is published', { by: 'pos', series: null, story: true }, [{ live: '' }]])
  })
  it('a spec that was a draft at the switch waits for Publish; back to draft meanwhile has no Undo that would publish it', async () => {
    change('Annsa', { live: true, items: about, rows: [{ id: 'care', name: 'Care', v: 'Not decided' }], shown: { by: 'pos', series: null, story: true, held: true } })
    await draw('?brand=2990&model=Annsa')
    expect([tablets(), button('Publish', seen())]).toEqual(['Its spec waits for Publish', expect.objectContaining({ disabled: false })])
    await press(within(written()).getByTitle('More'))
    await choose('Back to draft')
    await pass(0)
    expect([docOf('Annsa').live, said()]).toEqual([false, 'Annsa is a draft again'])
    await press(button('Publish', seen()))
    await pass(0)
    expect([said(), docOf('Annsa').shown?.held, tablets()]).toEqual(['Annsa is published', undefined, null])
  })
  it('refused, it stands as it did, and may be pressed again', async () => {
    change('Annsa', { items: [{ id: 'a', name: 'About', h: '', t: 'x', f: '', two: false, b1: '', b2: '', m: null, p1: null }] })
    acts.saveMktProduct.mockResolvedValue({ ok: false, reason: 'Nothing is written of it yet.', bad: true })
    await draw('?brand=2990&model=Annsa')
    await press(button('Publish', seen()))
    await pass(0)
    expect([said(), button('Publish', seen())]).toEqual(['Nothing is written of it yet.', expect.objectContaining({ disabled: false })])
    await press(button('Publish', seen()))
    expect(acts.saveMktProduct).toHaveBeenCalledTimes(2)
  })
  const about = [{ id: 'a', name: 'About', h: '', t: 'x', f: '', two: false, b1: '', b2: '', m: null, p1: null }]
  it('beside Publish stands what the tablets will show; in another series it waits, until it is published in that one', async () => {
    await draw('?brand=2990&model=2392')
    // As the POS has it: nothing waits, and it does not read from here yet.
    expect([button('Published', seen()), tablets()]).toEqual([expect.objectContaining({ disabled: true }), null])
    await press(within(written()).getByTitle('Series'))
    await press(screen.getByRole('option', { name: /^Signature/ }))
    await pass(0)
    expect([tablets(), docOf('2392').live, button('Publish', seen())]).toEqual(['The tablets will show RM 2,990, now RM 3,990', true, expect.objectContaining({ disabled: false })])
    await press(button('Publish', seen()))
    await pass(0)
    expect([sent().at(-1), docOf('2392').shown, tablets(), said()]).toEqual([{ live: SERIES_IDS.signature }, { by: 'here', series: SERIES_IDS.signature, story: true }, null, '2392 is published'])
    expect(button('Published', seen())).toBeDisabled()
  })
  it('its first story waits for Publish, where its spec alone was published before', async () => {
    change('Annsa', { live: true, series: SERIES_IDS.beyond, rows: [{ id: 'care', name: 'Care', v: 'Wipe it' }], shown: { by: 'pos', series: SERIES_IDS.beyond, story: false } })
    await draw('?brand=2990&model=Annsa')
    expect([button('Published', seen()), tablets()]).toEqual([expect.objectContaining({ disabled: true }), null])
    await press(button('Recliner'))
    type(field('Short text'), 'It leans back')
    expect(tablets()).toBe('The tablets will show RM 3,990, now its spec')
    await press(button('Publish', seen()))
    await pass(0)
    expect([sent().at(-1), docOf('Annsa').shown, tablets()]).toEqual([{ items: expect.anything(), live: SERIES_IDS.beyond }, { by: 'pos', series: SERIES_IDS.beyond, story: true }, null])
  })
  it('published in the series that was read there, and in no other', async () => {
    change('Annsa', { items: about, series: SERIES_IDS.beyond })
    await draw('?brand=2990&model=Annsa')
    expect(tablets()).toBe('The tablets will show RM 3,990')
    // Somebody moves it before it is pressed.
    change('Annsa', { series: SERIES_IDS.signature, rev: 7 })
    await press(button('Publish', seen()))
    await pass(0)
    expect([said(), docOf('Annsa').live, tablets(), button('Publish', seen())]).toEqual(['Its series changed meanwhile. Look at it again.', false, 'The tablets will show RM 2,990', expect.objectContaining({ disabled: false })])
    await press(button('Publish', seen()))
    await pass(0)
    expect([docOf('Annsa').live, sent().at(-1)]).toEqual([true, { live: SERIES_IDS.signature }])
  })
  it('says it is on the tablets only while they have what stands here, and asks again until they do', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    const at = new Date().toISOString()
    change('2392', { telling: 't1', rev: 1, pos: null, tablet: { is: 'on', at, quiet: false } })
    await draw('?brand=2990&model=2392')
    expect(tablets()).toMatch(/^On the tablets \d\d:\d\d$/)
    // From the first letter on, they have what stood there before.
    type(field('Heading'), 'New words')
    expect(tablets()).toBe('On its way to the tablets')
    await pass(900)
    expect(tablets()).toBe('On its way to the tablets')
    change('2392', { tablet: { is: 'on', at, quiet: false } })
    await pass(20_000)
    expect(tablets()).toMatch(/^On the tablets/)
    // Taken back: until they are rid of it, that is what is said.
    await press(within(written()).getByTitle('More'))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Undo changes', 'Back to draft'])
    change('2392', { tablet: { is: 'leaving', at, quiet: true } })
    await choose('Back to draft')
    acts.saveMktProduct.mockImplementationOnce(async (b, k, rev, patch) => ({ ...(await save(b, k, rev, patch)), doc: { ...docOf('2392'), live: false, tablet: { is: 'leaving', at, quiet: true } } }))
    await pass(0)
    expect(tablets()).toMatch(/^Still on the tablets The POS last asked \d\d:\d\d$/)
  })
  it('Undo changes puts back how it was opened — the POS’s own story again, where it was that', async () => {
    await draw('?brand=2990&model=2392')
    await press(within(written()).getByTitle('More'))
    expect(screen.getByRole('menuitem', { name: 'Undo changes' })).toBeDisabled()
    await key(screen.getByRole('menu'), 'Escape')
    type(field('Heading'), 'Mine')
    await pass(900)
    await press(within(written()).getByTitle('More'))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Undo changes', 'Back to draft', 'Use the POS’s story22 Dec'])
    await choose('Undo changes')
    await pass(0)
    expect([sent().at(-1), docOf('2392').telling]).toEqual([{ telling: '' }, ''])
  })
  // ── What the review found, 2026-12-27 ──
  it('Undo changes where the POS has no story — 92 of the 93 —: what was typed is out of it, nothing is refused, nothing waits', async () => {
    change('AKKA-FIRM', { photos: [], hero: null, face: null })
    await draw('?brand=2990&model=AKKA-FIRM')
    await press(button('About'))
    type(field('Short text'), 'Firm all night')
    await pass(900)
    expect(docOf('AKKA-FIRM').items.map(x => x.t)).toEqual(['Firm all night'])
    await press(within(written()).getByTitle('More'))
    // The POS has none to go back to.
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Undo changes', 'Back to draft'])
    await choose('Undo changes')
    await pass(0)
    expect([sent().at(-1), said(), docOf('AKKA-FIRM').items, docOf('AKKA-FIRM').telling]).toEqual([{ items: [] }, 'Back to how it wasUndo', [], ''])
    expect(within(written()).getByRole('button', { name: 'Saved' })).toBeDisabled()
    await press(within(written()).getByTitle('More'))
    expect(screen.getByRole('menuitem', { name: 'Undo changes' })).toBeDisabled()
    // Nothing is asked as the tab is closed.
    const leave = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leave)
    expect(leave.defaultPrevented).toBe(false)
  })
  it('the POS’s story in the place of ours: ours is set aside, back with Undo and with Earlier stories — a letter on the POS’s writes over nothing', async () => {
    await draw('?brand=2990&model=2392')
    type(field('Heading'), 'Ours')
    await pass(900)
    const more = async () => press(within(written()).getByTitle('More'))
    const heading = () => docOf('2392').items[0].h
    await more()
    await choose(/^Use the POS’s story/)
    await pass(0)
    expect([sent().at(-1), heading(), said()]).toEqual([{ telling: '' }, '', 'The POS’s story is backUndo'])
    await undo()
    await pass(0)
    expect(heading()).toBe('Ours')
    await more()
    await choose(/^Use the POS’s story/)
    await pass(0)
    await press(button('About', written()))
    type(field('Heading'), 'A first letter on theirs')
    await pass(900)
    expect([heading(), docOf('2392').kept.length]).toEqual(['A first letter on theirs', 1])
    await more()
    await choose('Earlier stories')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['27 Dec, 08:00Rachel'])
    await press(screen.getByRole('option'))
    await pass(0)
    expect([heading(), said(), docOf('2392').kept.length]).toEqual(['Ours', 'The story of 27 Dec, 08:00 is backUndo', 1])
    await undo()
    await pass(0)
    expect(heading()).toBe('A first letter on theirs')
  })
  it('a series deleted meanwhile: the pick goes back, said, and what is typed after it is kept', async () => {
    acts.saveMktProduct.mockImplementation(async (b, k, rev, patch) => (!('series' in patch) ? save(b, k, rev, patch) : refusal('That series is not there any more.')))
    await draw('?brand=2990&model=2392')
    await press(within(written()).getByTitle('Series'))
    await press(screen.getByRole('option', { name: /^Atelier/ }))
    await pass(0)
    expect([said(), within(written()).getByTitle('Series').textContent, within(written()).getByRole('button', { name: 'Saved' })]).toEqual(['That series is not there any more.', 'Beyond', expect.anything()])
    type(field('Heading'), 'Typed after')
    await pass(900)
    expect([docOf('2392').items[0].h, docOf('2392').series]).toEqual(['Typed after', SERIES_IDS.beyond])
  })
  it('picked again before the first pick was refused: the newer one stands', async () => {
    let refuse = () => undefined as void
    acts.saveMktProduct.mockImplementation((b, k, rev, patch) => (patch.series === SERIES_IDS.atelier ? new Promise(done => { refuse = () => done(refusal('That series is not there any more.')) }) : save(b, k, rev, patch)))
    await draw('?brand=2990&model=2392')
    const pick = async (name: RegExp) => { await press(within(written()).getByTitle('Series')); await press(screen.getByRole('option', { name })); await pass(0) }
    await pick(/^Atelier/)
    await pick(/^Signature/)
    refuse()
    await pass(0)
    expect([within(written()).getByTitle('Series').textContent, docOf('2392').series, within(written()).getByRole('button', { name: 'Saved' })]).toEqual(['Signature', SERIES_IDS.signature, expect.anything()])
  })
  it('a photo that is gone for good goes off the page, said; the others and every word are kept', async () => {
    const p = (id: string) => ({ id, path: `product/${id}/a.jpg`, mime: 'image/jpeg' })
    change('2392', { telling: 't1', photos: [p('p1'), p('p2')], items: docOf('2392').items.map((x, i) => (i ? { ...x, m: 'p2' } : x)) })
    acts.saveMktProduct.mockImplementation(async (b, k, rev, patch: ProductPatch) => {
      const had = docs[b as BrandId].get(k)!.photos.map(x => x.id)
      return patch.photos?.some(x => x.id === 'p2') && !had.includes('p2') ? { ...refusal('That photo is not there. Upload it again.'), lost: 'p2' } : save(b, k, rev, patch)
    })
    await draw('?brand=2990&model=2392')
    await tab('Photos')
    await press(button('Photo 2', written()))
    await choose('Delete')
    await pass(0)
    await tab('Story')
    type(field('Heading'), 'An hour later')
    await pass(900)
    await press(within(written()).getByTitle('More'))
    await choose('Undo changes')
    await pass(0)
    expect(said()).toBe('That photo is not there. Upload it again.')
    expect([docOf('2392').photos.map(x => x.id), docOf('2392').items.map(x => [x.h, x.m]), within(written()).getByRole('button', { name: 'Saved' })]).toEqual([['p1'], [['', 'p1'], ['', null]], expect.anything()])
  })
  it('an Atelier’s own price is the POS’s to say, as every price: there is no field for one', async () => {
    change('2392', { series: SERIES_IDS.atelier, asks: 5490 })
    await draw('?brand=2990&model=2392')
    expect([within(written()).getByText('RM 5,490'), within(seen()).getByText('RM 5,490'), within(written()).queryByRole('textbox', { name: /price/i })]).toEqual([expect.anything(), expect.anything(), null])
    await see('AI')
    // The tablets have it in Beyond until it is published: that is what a customer is told.
    expect([within(seen()).getByText('Beyond'), within(seen()).getByText('RM 3,990'), tablets()]).toEqual([expect.anything(), expect.anything(), 'The tablets will show RM 5,490, now RM 3,990'])
  })
  it('whoever may only read sees all of it and writes nothing', async () => {
    await draw('?brand=2990&model=2392', { can: false })
    expect(field('Heading').readOnly).toBe(true)
    expect([within(written()).queryByTitle('More'), within(written()).queryByRole('button', { name: 'Saved' }), within(seen()).queryByRole('button', { name: /^Publish/ }), within(written()).queryByRole('button', { name: 'Item' })]).toEqual([null, null, null, null])
    expect(within(seen()).getByText('Published')).toBeInTheDocument()
    await see('AI')
    await press(button(/^See \d+ missing$/, seen()))
    expect(within(seen()).getByRole('button', { name: 'Add tone' })).toBeDisabled()
  })
})

describe('its story', () => {
  const rows = () => within(written()).getAllByRole('listitem').map(li => within(li).getAllByRole('button')[0].textContent)
  it('begins with the names its kind is offered; Recliner comes with its two positions', async () => {
    await draw('?brand=2990&model=Annsa')
    await press(button('Recliner'))
    expect([document.activeElement, field('Button 1').value, field('Button 2').value]).toEqual([field('Short text'), 'Upright', 'Reclined'])
    expect(button('Recliner', written().querySelector<HTMLElement>('h3')!.closest('div')!.parentElement!)).toBeDisabled()
    type(field('Your own'), 'Cup holder')
    await key(field('Your own'), 'Enter')
    expect(rows()).toEqual(['Recliner', 'Cup holder'])
    await pass(0)
    expect(docOf('Annsa').items.map(x => [x.name, x.two])).toEqual([['Recliner', true], ['Cup holder', false]])
  })
  it('the names themselves are changed for every sofa', async () => {
    acts.nameMktItem.mockImplementation(async (_b, _k, name, isOn) => ({ ok: true, names: [{ name: 'Introduction', items: isOn ? ['About', name] : ['Featured'] }] }))
    await draw('?brand=2990&model=Annsa')
    await press(button('Edit this list'))
    await press(button('Take About off the list'))
    expect(acts.nameMktItem).toHaveBeenLastCalledWith('2990', 'SOFA', 'About', false)
    type(field('New name for every sofa'), 'Storage')
    await key(field('New name for every sofa'), 'Enter')
    expect(acts.nameMktItem).toHaveBeenLastCalledWith('2990', 'SOFA', 'Storage', true)
    // 2026-12-27 — the user's own test, point 14: Enter is said, a press on it does the same, and Done takes what still stands there.
    type(field('New name for every sofa'), 'Washable')
    await press(button('Enter'))
    expect([acts.nameMktItem.mock.calls.at(-1)![2], field('New name for every sofa').value]).toEqual(['Washable', ''])
    expect(screen.queryByRole('button', { name: 'Enter' })).toBeNull()
    type(field('New name for every sofa'), 'Storage')
    await press(button('Done'))
    expect(acts.nameMktItem.mock.calls.map(c => c[2])).toEqual(['About', 'Storage', 'Washable', 'Storage'])
    expect(button('Storage')).toBeEnabled()
    expect(acts.saveMktProduct).not.toHaveBeenCalled()
  })
  // 2026-12-27, the review of #1383: the pencil no longer emptied the field, and Done made it a name for every sofa.
  it('a word begun for this product alone never becomes a name for every one of its kind', async () => {
    await draw('?brand=2990&model=Annsa')
    type(field('Your own'), 'Only here')
    await press(button('Edit this list'))
    expect(field('New name for every sofa').value).toBe('')
    await press(button('Done'))
    expect(acts.nameMktItem).not.toHaveBeenCalled()
  })
  it('moved, and taken off with a way back that keeps what was written meanwhile', async () => {
    await draw('?brand=2990&model=2392')
    await press(button('Move or remove Featured'))
    await choose('Move up')
    expect(rows()).toEqual(['Featured', 'About'])
    await press(button('Move or remove About'))
    await choose('Remove')
    expect([rows(), said()]).toEqual([['Featured'], 'About is removedUndo'])
    await press(button('Featured', written()))
    type(field('Heading'), 'Meanwhile')
    await undo()
    expect([rows(), field('Heading').value]).toEqual([['Featured', 'About'], 'Meanwhile'])
  })
  it('a right click on an item offers the same', async () => {
    await draw('?brand=2990&model=2392')
    fireEvent.contextMenu(button('Featured', written()))
    expect(screen.getAllByRole('menuitem').map(m => m.textContent)).toEqual(['Move up', 'Move down', 'Remove'])
  })
})

describe('its photos', () => {
  const file = (name: string, mime = 'image/jpeg') => new File(['x'], name, { type: mime })
  const add = async (label: string, files: File[]) => { await act(async () => { fireEvent.change(screen.getByLabelText(label), { target: { files } }) }); await pass(0) }
  it('go to the bucket first, under product/, then on the item and the position that is on', async () => {
    change('Annsa', { photos: [], hero: null, face: null })
    await draw('?brand=2990&model=Annsa')
    await press(button('Recliner'))
    fireEvent.focus(field('Button 1'))
    await add('Upload a photo or video', [file('Up right.jpg')])
    const [path, small] = db.upload.mock.calls.map(c => c[0])
    expect([path, small]).toEqual([expect.stringMatching(/^product\/[0-9a-f-]{36}\/Up[- ]right\.jpg$/), expect.stringMatching(/^product\/[0-9a-f-]{36}\/small\.jpg$/)])
    const d = docOf('Annsa')
    expect([d.items[0].p1, d.items[0].m, d.hero, d.photos.map(p => p.path)]).toEqual([d.photos[0].id, null, d.photos[0].id, [path]])
  })
  const lib = (id: string, more: Partial<LibFile> = {}) => ({ id, name: `${id}.jpg`, path: `library/${id}/${id}.jpg`, preview: `library/${id}/small.jpg`, mime: 'image/jpeg', size: 9, ...more }) as LibFile
  /** The tile that takes photos → Library, and what is picked there. */
  const fromLibrary = async (tile: string, list: LibFile[], off: string[] = [], late: string[] = []) => {
    await press(button(tile, written()))
    await choose('Library')
    // The window is read as it is asked for.
    for (let i = 0; i < 5 && !screen.queryByRole('dialog', { name: 'Library' }); i++) await pass(0)
    const { co, kinds, several, taken } = library.asked!
    await act(async () => { library.asked!.onDone(list, off, late) })
    await pass(0)
    return { co, kinds, several, taken }
  }
  it('or out of the Library, on its own company: named, never copied, and never twice', async () => {
    change('Annsa', { photos: [], hero: null, face: null })
    await draw('?brand=2990&model=Annsa')
    await press(button('Recliner'))
    expect(await fromLibrary('Add a photo or video', [lib('chair')])).toEqual({ co: 'co-2990', kinds: ['photo', 'video'], several: false, taken: undefined })
    let d = docOf('Annsa')
    expect([db.upload.mock.calls.length, d.photos.map(p => p.lib), d.items[0].m === d.photos[0].id, d.hero === d.photos[0].id]).toEqual([0, ['chair'], true, true])
    expect(sent().at(-1)!.photos).toEqual([{ id: d.photos[0].id, lib: 'chair' }])
    // The same one for its other position: it is on the product already.
    fireEvent.focus(field('Button 1'))
    await fromLibrary('Add a photo or video', [lib('chair')])
    d = docOf('Annsa')
    expect([d.photos.length, d.items[0].p1 === d.photos[0].id]).toEqual([1, true])
    // Many at once on its photos: those it has are ticked, one is taken off, one had not arrived, one cannot be drawn.
    await tab('Photos')
    expect(await fromLibrary('Add photos or videos', [lib('side'), lib('old', { name: 'IMG_2.HEIC', mime: 'image/heic' })], ['chair'], ['late.jpg'])).toEqual({ co: 'co-2990', kinds: ['photo', 'video'], several: true, taken: ['chair'] })
    d = docOf('Annsa')
    expect([d.photos.map(p => p.lib), d.items[0].m, d.items[0].p1, d.hero === d.photos[0].id]).toEqual([['side'], null, null, true])
    expect(said()).toBe('The tablets cannot show IMG_2.HEIC: JPG, PNG, WebP, MP4, MOV or WebM')
  })
  it('a home out of the Library, or from this computer: the version customers see is made of it, and it waits for Use', async () => {
    await draw('?brand=2990&model=Annsa')
    await tab('Homes')
    expect(await fromLibrary('Add photos from customers’ homes', [lib('kajang')])).toMatchObject({ kinds: ['photo'], taken: undefined })
    await add('Upload photos from customers’ homes', [file('ipoh.jpg', 'image/jpeg')])
    expect(made.makeHome.mock.calls.map(c => c[1])).toEqual(['kajang.jpg', 'ipoh.jpg'])
    expect(docOf('Annsa').homes.map(h => [h.lib, h.path, h.ok, h.area])).toEqual([1, 2].map(n => [undefined, `product/m${n}/home.jpg`, false, '']))
    // One that cannot be opened is not there at all.
    made.makeHome.mockResolvedValueOnce({ ok: false, why: 'this browser cannot open it' })
    await add('Upload photos from customers’ homes', [file('klang.jpg', 'image/jpeg')])
    expect([said(), docOf('Annsa').homes.length]).toEqual(['klang.jpg is not added: this browser cannot open it', 2])
  })
  it('a file no tablet shows is said, and nothing goes; Carres has no tablets: only what no browser draws', async () => {
    await draw('?brand=2990&model=2392')
    await tab('Photos')
    expect((screen.getByLabelText('Upload photos or videos') as HTMLInputElement).accept).toBe('image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm')
    await add('Upload photos or videos', [file('turn.gif', 'image/gif')])
    expect([said(), db.upload.mock.calls.length, acts.saveMktProduct.mock.calls.length]).toEqual(['The tablets cannot show turn.gif: JPG, PNG, WebP, MP4, MOV or WebM', 0, 0])
    cleanup()
    await draw('?brand=carres&model=Cody')
    await tab('Photos')
    await add('Upload photos or videos', [file('IMG_1.HEIC', 'image/heic')])
    expect([said(), db.upload.mock.calls.length, acts.saveMktProduct.mock.calls.length]).toEqual(['IMG_1.HEIC is not a photo or a video a browser can draw', 0, 0])
  })
  it('one is made the main one; deleted it is nowhere, and Undo puts it back everywhere', async () => {
    const photos = [...docOf('2392').photos, { id: 'p2', path: 'product/p2/b.jpg', mime: 'image/jpeg' }]
    change('2392', { photos, telling: 't1', items: docOf('2392').items.map((x, i) => (i ? { ...x, m: 'p2' } : x)) })
    await draw('?brand=2990&model=2392')
    await tab('Photos')
    await press(button('Photo 2', written()))
    await choose('Make it the main photo')
    await pass(0)
    expect([docOf('2392').hero, button('Main photo', written()).textContent]).toEqual(['p2', 'Main'])
    await press(button('Main photo', written()))
    await choose('Delete')
    await pass(0)
    expect([docOf('2392').photos.map(p => p.id), docOf('2392').hero, docOf('2392').items[1].m]).toEqual([['p1'], null, null])
    await undo()
    await pass(0)
    expect([docOf('2392').photos.map(p => p.id), docOf('2392').hero, docOf('2392').items[1].m]).toEqual([['p1', 'p2'], 'p2', 'p2'])
  })
})

// 2027-01-02 — Loo: "POS system 是从 Marketing View 这边来 upload 那个 product 的照片 … 以后换照片只能从 Marketing 这边换" (mig 20270110100000).
describe('the photo its POS shows', () => {
  const file = (name: string, mime = 'image/jpeg') => new File(['x'], name, { type: mime })
  const upload = async (f: File) => { await choose('Upload'); await act(async () => { fireEvent.change(screen.getByLabelText('Upload the photo'), { target: { files: [f] } }) }); await pass(0) }
  const pic = () => within(written()).getByRole('button', { name: 'Photo in the POS' })
  const drawn = (el: Element) => el.querySelector('img')?.getAttribute('src') ?? null
  const items = () => screen.getAllByRole('menuitem').map(m => m.textContent)
  const state = () => within(written()).queryByRole('status')
  const card = (name: string) => screen.getAllByRole('article').find(a => a.querySelector('[data-open]')!.textContent === name)!

  it('pressed on top of its page: another one is put up, alone, and says that it is on its way until the POS has it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    await draw('?brand=2990&model=2392')
    const main = docOf('2392').photos
    expect([drawn(pic()), state()]).toEqual(['https://pictures.test/pictures/product-2990-2392.webp', null])
    await press(pic())
    expect(items()).toEqual(['Upload', 'Library', 'Its photos', 'Open', 'Delete'])
    await upload(file('new sofa.png', 'image/png'))
    expect(made.makeFront.mock.calls.map(c => c[1])).toEqual(['new sofa.png'])
    expect(sent()).toEqual([{ posPhoto: { id: 'f1', path: 'product/f1/front.jpg', preview: 'product/f1/small.jpg', name: 'new sofa.png' } }])
    // Nothing of its story moves with it: its photos, and what the tablets show, are as they were.
    expect([drawn(pic()), said(), state()?.textContent, docOf('2392').photos]).toEqual(['/files/marketing/product/f1/small.jpg', 'The photo is changedUndo', 'Photo on its way', main])
    // Read again every 20 seconds until it is there.
    const reads = () => db.rpc.mock.calls.length
    const was = reads()
    await pass(20_000)
    expect([reads() - was, state()?.textContent]).toEqual([1, 'Photo on its way'])
    change('2392', { posPhotoIs: { in: true, asked: '', quiet: false } })
    await pass(20_000)
    expect([reads() - was, state()]).toEqual([2, null])
    await pass(60_000)
    expect(reads() - was).toBe(2)
    // And the list shows it.
    await press(screen.getByRole('link', { name: 'All products' }))
    expect(drawn(card('2392'))).toBe('/files/marketing/product/f1/small.jpg')
  })
  it('Undo puts back the one before; deleted, it has none — with the way back', async () => {
    await draw('?brand=2990&model=2392')
    await press(pic())
    await upload(file('a.jpg'))
    await undo()
    await pass(0)
    expect([sent().at(-1), drawn(pic())]).toEqual([{ posPhoto: { id: 'front' } }, 'https://pictures.test/pictures/product-2990-2392.webp'])
    await press(pic())
    await choose('Delete')
    await pass(0)
    expect([sent().at(-1), drawn(pic()), said()]).toEqual([{ posPhoto: null }, null, 'The photo is deletedUndo'])
    await press(pic())
    expect(items()).toEqual(['Upload', 'Library', 'Its photos'])
    await key(document.activeElement!, 'Escape')
    await undo()
    await pass(0)
    expect(docOf('2392').posPhoto?.id).toBe('front')
  })
  it('out of its own photos, or of the Library: a file of its own is made of it, and the photo itself stays where it is', async () => {
    await draw('?brand=2990&model=2392')
    await press(pic())
    await choose('Its photos')
    await press(screen.getByRole('option', { name: 'Photo 1' }))
    await pass(0)
    expect([vi.mocked(fetch).mock.calls.at(-1)![0], made.makeFront.mock.calls.at(-1)![1], docOf('2392').posPhoto?.path]).toEqual(['https://pictures.test/pictures/product-2990-2392.webp', '2392.jpg', 'product/f1/front.jpg'])
    await press(pic())
    await choose('Library')
    for (let i = 0; i < 5 && !screen.queryByRole('dialog', { name: 'Library' }); i++) await pass(0)
    expect([library.asked!.co, library.asked!.kinds, library.asked!.several ?? false]).toEqual(['co-2990', ['photo'], false])
    await act(async () => { library.asked!.onDone([{ id: 'l1', name: 'studio.jpg', path: 'library/l1/studio.jpg', mime: 'image/jpeg' } as LibFile], [], []) })
    await pass(0)
    expect([vi.mocked(fetch).mock.calls.at(-1)![0], sent().at(-1)]).toEqual(['/files/marketing/library/l1/studio.jpg', { posPhoto: { id: 'f2', path: 'product/f2/front.jpg', preview: 'product/f2/small.jpg', name: 'studio.jpg' } }])
    expect(docOf('2392').photos.map(p => p.id)).toEqual(['p1'])
  })
  it('one that cannot be opened is said; one the database does not take goes back to what stood there', async () => {
    await draw('?brand=2990&model=2392')
    made.makeFront.mockResolvedValueOnce({ ok: false, why: 'this browser cannot open it' })
    await press(pic())
    await upload(file('IMG_2.HEIC', 'image/heic'))
    expect([said(), sent()]).toEqual(['IMG_2.HEIC is not added: this browser cannot open it', []])
    acts.saveMktProduct.mockResolvedValueOnce({ ok: false, reason: 'That photo is not there. Upload it again.', bad: true, lost: 'f9' })
    await press(pic())
    await upload(file('b.jpg'))
    expect([said(), drawn(pic())]).toEqual(['That photo is not there. Upload it again.', 'https://pictures.test/pictures/product-2990-2392.webp'])
  })
  it('while the ERP is silent it says since when it is not there', async () => {
    change('2392', { posPhotoIs: { in: false, asked: '2026-12-26T14:02:00+08:00', quiet: true } })
    await draw('?brand=2990&model=2392')
    expect([state()?.textContent, state()?.title]).toEqual(['Photo not in the POS yet', 'Last asked 26 Dec, 14:02'])
  })
  it('in the list: one without is pressed for it, and its page does not open; any other by a right click; each with the way back', async () => {
    await draw('?brand=2990')
    expect([drawn(card('BADDAK')), within(card('2392')).queryByRole('button', { name: /^Add a photo/ })]).toEqual([null, null])
    await press(button('Add a photo of BADDAK'))
    expect([items(), window.location.search]).toEqual([['Upload', 'Library'], '?brand=2990'])
    await upload(file('baddak.jpg'))
    expect([drawn(card('BADDAK')), said(), sent()]).toEqual(['/files/marketing/product/f1/small.jpg', 'BADDAK has its photoUndo', [{ posPhoto: { id: 'f1', path: 'product/f1/front.jpg', preview: 'product/f1/small.jpg', name: 'baddak.jpg' } }]])
    await undo()
    await pass(0)
    expect([docOf('BADDAK').posPhoto, drawn(card('BADDAK'))]).toEqual([null, null])
    fireEvent.contextMenu(card('BADDAK'))
    expect(items()).toEqual(['Open', 'Add photo', 'Series'])
    await key(document.activeElement!, 'Escape')
    fireEvent.contextMenu(card('2392'))
    await choose('Change photo')
    expect(items()).toEqual(['Upload', 'Library', 'Open', 'Delete'])
    await choose('Delete')
    await pass(0)
    expect([docOf('2392').posPhoto, drawn(card('2392')), said()]).toEqual([null, null, 'The photo of 2392 is deletedUndo'])
    await undo()
    await pass(0)
    expect(docOf('2392').posPhoto?.id).toBe('front')
  })
  it('Undo changes puts it back with the rest', async () => {
    await draw('?brand=2990&model=2392')
    await press(pic())
    await upload(file('a.jpg'))
    await press(button('More', written()))
    await choose('Undo changes')
    await pass(0)
    expect(docOf('2392').posPhoto?.id).toBe('front')
  })
  it('one typed here is in no POS: its picture is its main photo, and leads to its photos; whoever may only read presses nothing', async () => {
    await draw('?brand=carres&model=Cody')
    await press(within(written()).getByRole('button', { name: 'Photos' }))
    expect([within(group('What to fill in')).getByRole('button', { name: /^Photos/ }).getAttribute('aria-pressed'), screen.queryByRole('menuitem')]).toEqual(['true', null])
    cleanup()
    await draw('?brand=carres')
    expect(screen.queryByRole('button', { name: /^Add a photo/ })).toBeNull()
    fireEvent.contextMenu(card('Cody'))
    expect(items().some(x => /photo/.test(x!))).toBe(false)
    cleanup()
    await draw('?brand=2990&model=2392', { can: false })
    expect(within(written()).queryByRole('button', { name: 'Photo in the POS' })).toBeNull()
    cleanup()
    await draw('?brand=2990', { can: false })
    expect(screen.queryByRole('button', { name: /^Add a photo/ })).toBeNull()
  })
})

describe('its spec and its homes', () => {
  it('shows every row of its kind, those filled in last folded away; written in, one it had not got is put in its place', async () => {
    change('2392', { rows: [{ id: 'care', name: 'Care', v: '' }, { id: 'mine', name: 'Cushions', v: 'Two' }] })
    await draw('?brand=2990&model=2392')
    await tab('Spec')
    const names = () => [...written().querySelectorAll('[data-row]')].map(r => r.getAttribute('data-row'))
    expect(names()).toEqual(['size', 'seat-feel', 'material', 'storage', 'made-in', 'mine'])
    await press(button(/^More details/))
    expect(names()).toEqual(['size', 'seat-feel', 'material', 'storage', 'made-in', 'mine', 'seat-height-and-depth', 'frame', 'foam', 'legs', 'care'])
    type(field('Made in'), 'Malaysia')
    await pass(900)
    expect(docOf('2392').rows.map(r => [r.name, r.v])).toEqual([['Made in', 'Malaysia'], ['Care', ''], ['Cushions', 'Two']])
  })
  it('a fact of SKU Master may be kept from customers; what Marketing fills in stands under it', async () => {
    await draw('?brand=2990&model=2392')
    await tab('Spec')
    expect(within(seen()).getAllByRole('row').map(r => r.textContent)).toEqual(['Seat size24″, 30″', 'Modules20', 'Fabric103 colours'])
    await press(button('Hide from customers: Modules'))
    expect([screen.queryByDisplayValue('Material'), screen.queryByRole('button', { name: 'Add Material' })]).toEqual([null, null])
    type(field('Material'), 'Full-grain leather')
    expect(within(seen()).getAllByRole('row').map(r => r.textContent)).toEqual(['Seat size24″, 30″', 'Fabric103 colours', 'MaterialFull-grain leather'])
    await pass(900)
    expect(docOf('2392').off).toEqual(['modules'])
  })
  const HOME = { id: 'h1', path: 'product/h1/home.jpg', mime: 'image/jpeg', area: 'Kajang', lay: '3S', say: 'We love it', ok: false, facts: { layout: '3S', colour: 'Sand', homeType: 'Condo', town: 'Kajang' } }
  /** The homes in their order, and which of them are in use. */
  const homes = () => [...document.querySelectorAll('[data-home]')].map(x => [x.querySelector('button')!.textContent, x.querySelector('[role=img]')!.getAttribute('aria-label')])
  it('a home is shown to customers once it is in use', async () => {
    change('2392', { telling: 't1', homes: [HOME] })
    await draw('?brand=2990&model=2392')
    await tab('Homes')
    expect([homes(), within(seen()).queryByText('In real homes')]).toEqual([[['3S · SandCondo, Kajang', 'Not in use']], null])
    await press(button('3S · Sand Condo, Kajang'))
    await press(button('Use'))
    expect([homes()[0][1], within(seen()).getByRole('button', { name: 'In real homes' })]).toEqual(['In use', expect.anything()])
    await press(screen.getByRole('switch', { name: 'Show to customers' }))
    expect(within(seen()).queryByText('In real homes')).toBeNull()
    await pass(0)
    expect([docOf('2392').homes[0].ok, docOf('2392').homesOn]).toEqual([true, false])
  })
  it('the iPad says where a home is; a link anybody may open says condo or landed alone', async () => {
    change('2392', { telling: 't1', homes: [{ ...HOME, ok: true }] })
    await draw('?brand=2990&model=2392')
    await tab('Homes')
    expect(within(seen()).getByText('Condo, Kajang').closest('figure')!.textContent).toBe('3S · SandCondo, Kajang')
    for (const view of ['Full story', 'Phone']) {
      await see(view)
      expect(within(seen()).getByText('Condo').closest('figure')!.textContent, view).toBe('3S · SandCondoWe love it')
    }
  })
  it('the first is what customers see first: moved up, moved down, pinned', async () => {
    change('2392', { telling: 't1', homes: ['Sand', 'Oat', 'Stone'].map((colour, i) => ({ ...HOME, id: `h${i}`, ok: true, facts: { ...HOME.facts, colour } })) })
    await draw('?brand=2990&model=2392')
    await tab('Homes')
    const does = async (home: string, what: string) => { await press(button(`More, 3S · ${home}`)); await press(screen.getByRole('menuitem', { name: what })); return homes().map(x => x[0]!.slice(5, 8)) }
    expect([await does('Stone', 'Move up'), await does('Sand', 'Move down')]).toEqual([['San', 'Sto', 'Oat'], ['Sto', 'San', 'Oat']])
    // Loo, 2 January: "add one pin action, for those we think that is more beauty … will send this prefer photo first".
    expect([await does('Oat', 'Pin'), said(), homes()[0][1]]).toEqual([['Oat', 'Sto', 'San'], 'Pinned: shown and sent firstUndo', 'In use, pinned'])
    expect(await does('Sand', 'Pin')).toEqual(['Oat', 'San', 'Sto'])
    // A pinned one never goes under one that is not.
    await press(button('More, 3S · Sand'))
    expect(['Move up', 'Move down', 'Unpin'].map(name => screen.getByRole('menuitem', { name }).hasAttribute('disabled'))).toEqual([false, true, false])
    await press(screen.getByRole('menuitem', { name: 'Move up' }))
    await pass(0)
    expect([docOf('2392').homes.map(h => [h.facts?.colour, !!h.pin]), homes().map(x => x[1])]).toEqual([[['Sand', true], ['Oat', true], ['Stone', false]], ['In use, pinned', 'In use, pinned', 'In use']])
    expect(await does('Sand', 'Unpin')).toEqual(['Oat', 'San', 'Sto'])
  })
  it('what is known of it is put right where it stands; taken down, a driver’s photo leaves it, Marketing’s own stays out of sight', async () => {
    change('2392', { telling: 't1', homes: [{ ...HOME, ok: true, from: 'photo-0001' }, { ...HOME, id: 'h2', ok: true, facts: { colour: 'Oat' } }] })
    await draw('?brand=2990&model=2392')
    await tab('Homes')
    await press(button('3S · Sand Condo, Kajang'))
    type(screen.getByRole('textbox', { name: 'Colour' }), 'Linen')
    await pass(900)
    expect([docOf('2392').homes[0].facts?.colour, acts.saveMktProduct.mock.lastCall?.[3].homes?.[0]]).toEqual(['Linen', expect.not.objectContaining({ from: expect.anything() })])
    await press(button('Take down'))
    expect([homes().length, said()]).toEqual([1, 'Taken down: it is new againUndo'])
    await press(button('Undo'))
    expect(homes().map(x => x[1])).toEqual(['In use', 'In use'])
    await press(button('More, Oat'))
    await press(screen.getByRole('menuitem', { name: 'Take down' }))
    expect(homes().map(x => x[1])).toEqual(['In use', 'Not in use'])
  })
  it('the photos drivers took of it stand on top, and go on it with Use', async () => {
    const row = sampleBook('new', SOFAS.kabbin)
    const reads = db.rpc.getMockImplementation()!
    change('Annsa', { kind: 'SOFA' })
    const { key } = docOf('Annsa')
    db.rpc.mockImplementation(async (name: string, a: object) => (name === 'mkt_delivery_book' ? { data: JSON.parse(JSON.stringify(row).replaceAll(SOFAS.kabbin, key)), error: null } : reads(name, a)))
    made.press.mockResolvedValue({ ok: true, n: { new: 3, use: 1, no: 0 }, stands: 'use', home: { ...HOME, from: 'photo-0001' }, was: null })
    await draw('?brand=2990&model=Annsa')
    await tab('Homes')
    const box = () => within(screen.getByRole('region', { name: 'New from deliveries' }))
    expect([db.rpc.mock.calls.filter(c => c[0] === 'mkt_delivery_book').map(c => c[1]), box().getAllByRole('figure').length, box().getByRole('button', { name: 'All 5' })]).toEqual([[{ p_tab: 'new', p_key: key, p_from: 0 }], 4, expect.anything()])
    // Each can be changed by hand before it is used.
    expect(box().getAllByRole('button', { name: /^Edit photo \d$/ }).length).toBe(4)
    await press(box().getAllByRole('button', { name: 'Use' })[0])
    expect([made.press.mock.lastCall?.slice(0, 3), said()]).toEqual([['photo-0001', 'use', key], '1 photo in useUndo'])
    // What stands on it changed: it is read again.
    expect(db.rpc.mock.calls.filter(c => c[0] === 'mkt_product').length).toBeGreaterThan(1)
  })
  const book = (id: string, more: boolean) => ({
    n: { new: 2, use: 0, no: 0 }, photos: [id], more, homes: {},
    deliveries: [{ id: `d-${id}`, no: '2990-DO-TEST-9', on: '2026-12-31', town: 'Klang', home: 'Condo', sofas: [{ modelId: docOf('Annsa').key, layout: '3S', parts: ['3S'] }], photos: [{ id, n: 1, path: `delivery/${id}/photo.webp`, stands: null, key: null, by: null, at: null, off: false, passed: [] }] }],
  })
  // Loo, 2 January: "when press take down, i want it back to the original place, so that can reselect again".
  it('…taken down here, it stands among the new ones again; put back, it does not', async () => {
    change('Annsa', { kind: 'SOFA', telling: 't1', homes: [{ ...HOME, ok: true, from: 'photo-0001' }] })
    const reads = db.rpc.getMockImplementation()!
    db.rpc.mockImplementation(async (name: string, a: object) => (name !== 'mkt_delivery_book' ? reads(name, a) : { data: docOf('Annsa').homes.length ? { n: { new: 0, use: 1, no: 0 }, photos: [], more: false, deliveries: [], homes: {} } : book('photo-0001', false), error: null }))
    await draw('?brand=2990&model=Annsa')
    await tab('Homes')
    const box = () => screen.queryByRole('region', { name: 'New from deliveries' })
    expect(box()).toBeNull()
    await press(button('More, 3S · Sand'))
    await press(screen.getByRole('menuitem', { name: 'Take down' }))
    await pass(900)
    expect([homes().length, within(box()!).getAllByRole('figure').length]).toEqual([0, 1])
    await press(button('Undo'))
    await pass(900)
    expect([homes().length, box()]).toEqual([1, null])
  })
  it('…a right click on one of them: saved on this computer, or deleted; a home saved from its list', async () => {
    change('Annsa', { kind: 'SOFA', telling: 't1', homes: [{ ...HOME, ok: true }] })
    const reads = db.rpc.getMockImplementation()!
    db.rpc.mockImplementation(async (name: string, a: object) => (name === 'mkt_delivery_book' ? { data: book('photo-0001', false), error: null } : reads(name, a)))
    made.press.mockResolvedValue({ ok: true, n: { new: 0, use: 1, no: 0 }, stands: null, home: null, was: null })
    await draw('?brand=2990&model=Annsa')
    await tab('Homes')
    const list = async () => { await act(async () => { fireEvent.contextMenu(within(screen.getByRole('region', { name: 'New from deliveries' })).getByRole('figure'), { button: 2, clientX: 5, clientY: 5 }) }); return screen.getAllByRole('menuitem').map(x => x.textContent) }
    expect(await list()).toEqual(['Edit', 'Download', 'Delete'])
    await press(screen.getByRole('menuitem', { name: 'Download' }))
    expect([made.open.mock.lastCall, made.save.mock.lastCall]).toEqual([[expect.stringContaining('delivery/photo-0001/photo.webp')], ['a picture', 'Annsa, photo 1']])
    await press(button('More, 3S · Sand'))
    await press(screen.getByRole('menuitem', { name: 'Download' }))
    expect(made.save.mock.lastCall).toEqual(['a picture', 'Annsa, 3S · Sand'])
    await list()
    await press(screen.getByRole('menuitem', { name: 'Delete' }))
    expect([made.press.mock.lastCall?.slice(0, 2), said(), screen.queryByRole('region', { name: 'New from deliveries' })]).toEqual([['photo-0001', 'gone'], 'DeletedUndo', null])
  })
  it('…and once the last of those that are here is pressed on, the next ones come by themselves', async () => {
    change('Annsa', { kind: 'SOFA' })
    const reads = db.rpc.getMockImplementation()!
    const books = [book('photo-0001', true), book('photo-0002', false)]
    db.rpc.mockImplementation(async (name: string, a: object) => (name === 'mkt_delivery_book' ? { data: books.shift(), error: null } : reads(name, a)))
    made.press.mockResolvedValue({ ok: true, n: { new: 1, use: 0, no: 1 }, stands: 'no', home: null, was: null })
    await draw('?brand=2990&model=Annsa')
    await tab('Homes')
    const box = () => within(screen.getByRole('region', { name: 'New from deliveries' }))
    expect(box().getByRole('heading').textContent).toBe('New from deliveries1+')
    await press(box().getByRole('button', { name: 'Don’t use' }))
    await pass(0)
    expect([box().getByRole('img').getAttribute('src'), box().getByRole('heading').textContent, books.length]).toEqual([expect.stringContaining('photo-0002'), 'New from deliveries1', 0])
  })
  // The review, 2026-12-27: a yes its owner took back in the POS stayed here.
  it('a home of the POS’s that the POS has no more is shown to nobody, and nothing here brings it back', async () => {
    change('2392', { telling: 't1', homes: [{ id: 'h1', pos: 'product-stories/h1.jpg', url: 'https://pos.test/h1.jpg', mime: 'image/jpeg', area: 'Kajang', lay: '', say: 'We love it', ok: false, lost: true }] })
    await draw('?brand=2990&model=2392')
    await tab('Homes')
    await press(button('Kajang'))
    expect([screen.getByText('Taken back in the POS').tagName, screen.queryByRole('button', { name: 'Use' }), homes()[0][1], within(seen()).queryByText('In real homes')]).toEqual(['P', null, 'Not in use', null])
    await press(button('More, Kajang'))
    expect(screen.queryByRole('menuitem', { name: 'Use' })).toBeNull()
  })
})

// 2 Jan 2027 — Loo: "加一个这个布料的特性，可以让 AI 更容易读，比方说 pet friendly 防水的".
// 2 Jan 2027 — the user: "做一个按钮，是bulk edit … 像一个 Excel 一样直接去对应填写".
describe('many products at once', () => {
  const box = () => screen.getByRole('dialog', { name: 'Bulk edit' })
  const open = async (at = '?brand=2990') => {
    db.rpc.mockImplementation(async (name: string, q: { p_brand: string; p_key: string; p_whole?: boolean }) => {
      const all = docs[q.p_brand === 'CAR' ? 'carres' : '2990']
      return { data: name === 'mkt_product_list' ? { rows: [...all.values()].map(raw) } : raw(all.get(q.p_key)), error: null }
    })
    await draw(at)
    await press(button('Bulk edit'))
    await press(within(box()).getByRole('button', { name: 'More columns' }))
  }
  const cell = (name: string) => within(box()).getByRole('gridcell', { name })
  const at = async (name: string, more = {}) => { await act(async () => { fireEvent.pointerDown(cell(name), { button: 0, ...more }) }); return within(box()).getByRole('textbox', { name: /, / }) as HTMLTextAreaElement }
  const rowsSent = () => acts.saveMktProduct.mock.calls.map(c => [[...docs['2990'].values()].find(d => d.key === c[1])!.name, (c[3] as ProductPatch).rows!.filter(r => r.v).map(r => `${r.name}: ${r.v}`)])
  const clip = (text: string) => ({ clipboardData: { getData: () => text, setData: vi.fn() } })

  it('whoever may only read has no button', async () => { await draw('?brand=2990', { can: false }); expect(screen.queryByRole('button', { name: 'Bulk edit' })).toBeNull() })
  it('a line a product, a category at a time; a cell typed is kept as the product’s own', async () => {
    await open()
    expect(within(box()).getAllByRole('rowheader').map(x => x.textContent)).toEqual(['2392', 'Annsa', 'BADDAK', 'Makoto'])
    type(await at('BADDAK, Care'), 'Wipe dry')
    expect(within(box()).getByRole('status').textContent).toBe('Saving…')
    await pass(900)
    expect(rowsSent().map(x => x[0])).toEqual(['BADDAK'])
    expect(rowsSent()[0][1]).toContain('Care: Wipe dry')
    expect(within(box()).getByRole('status').textContent).toBe('Saved')
  })
  it('pasted from Excel: each cell in its place, each product kept once; Undo has all of it back', async () => {
    change('Annsa', { rows: [] }); change('BADDAK', { rows: [] })
    await open()
    const on = await at('Annsa, Made in')
    await act(async () => { fireEvent.paste(on, clip('malaysia\tWipe\r\nChina\tVacuum\r\n')) })
    await pass(900)
    expect(rowsSent()).toEqual([['Annsa', ['Made in: Malaysia', 'Care: Wipe']], ['BADDAK', ['Made in: China', 'Care: Vacuum']]])
    expect(said()).toContain('4 cells pasted')
    await undo()
    await pass(900)
    expect(rowsSent().slice(2)).toEqual([['Annsa', []], ['BADDAK', []]])
  })
  it('a column of their own: named, written in, there again when it is opened next; a name there is already leads to its column', async () => {
    change('Annsa', { rows: [] }); change('BADDAK', { rows: [{ id: 'x', name: 'Cushions', v: 'Two' }] })
    await open()
    const heads = () => within(box()).getAllByRole('columnheader').map(x => x.textContent)
    expect(heads().at(-1)).toBe('Cushions')
    const name = async (v: string) => {
      await press(within(box()).getByRole('button', { name: 'New column' }))
      const at = within(box()).getByRole('textbox', { name: 'Column name' }) as HTMLInputElement
      type(at, v)
      await act(async () => { fireEvent.keyDown(at, { key: 'Enter' }) })
    }
    await name('Assembly')
    expect(heads().slice(-2)).toEqual(['Cushions', 'Assembly'])
    type(await at('Annsa, Assembly'), 'Done by our team')
    await pass(900)
    expect(rowsSent()).toEqual([['Annsa', ['Assembly: Done by our team']]])
    await name('cushions')
    expect([heads().length, (document.activeElement as HTMLElement).getAttribute('aria-label')]).toEqual([13, '2392, Cushions'])
  })
  it('one answer picked goes into every cell that is marked', async () => {
    for (const n of ['2392', 'Annsa', 'BADDAK', 'Makoto']) change(n, { rows: [] })
    await open()
    await at('2392, Seat feel')
    await at('BADDAK, Seat feel', { shiftKey: true })
    await press(within(box()).getByRole('button', { name: 'Choose Seat feel' }))
    await press(screen.getByRole('option', { name: 'Medium firm' }))
    await pass(900)
    expect(rowsSent()).toEqual(['2392', 'Annsa', 'BADDAK'].map(n => [n, ['Seat feel: Medium firm']]))
  })
  it('Enter goes down, Esc takes back what was typed and closes nothing, Delete empties', async () => {
    change('Annsa', { rows: [{ id: 'care', name: 'Care', v: 'Wipe' }] })
    await open()
    const on = await at('Annsa, Care')
    type(on, 'Wash')
    await key(on, 'Escape')
    expect([cell('Annsa, Care').querySelector('textarea')!.value, !!box()]).toEqual(['Wipe', true])
    await key(cell('Annsa, Care').querySelector('textarea')!, 'Delete')
    await key(cell('Annsa, Care').querySelector('textarea')!, 'Enter')
    expect(cell('BADDAK, Care').querySelector('textarea')).toBeTruthy()
    await key(cell('BADDAK, Care').querySelector('textarea')!, 'Tab')
    await key(cell('BADDAK, Warranty').querySelector('textarea')!, 'Enter')
    expect(cell('Makoto, Care').querySelector('textarea')).toBeTruthy()
    await pass(900)
    expect(rowsSent()).toEqual([['Annsa', []]])
  })
})

describe('what each fabric can do', () => {
  it('stands beside the series a sofa comes in, as the POS has them on; one nobody wrote of leads to where it is written', async () => {
    const d = docOf('2392'), was = clone(d)
    fabricsNow = { rev: 0, of: { weave: { can: { repel: 'yes', proof: 'no' }, note: '' } }, by: '', at: '', series: [{ name: 'WEAVE', colours: 8 }, { name: 'BELONG', colours: 13 }, { name: 'AKEMI', colours: 2 }] }
    change('2392', { options: { ...d.options, cloths: [{ name: 'BELONG', colours: 13 }, { name: 'WEAVE', colours: 8 }] } })
    await draw(`?brand=2990&model=${encodeURIComponent('2392')}`)
    await tab('Spec')
    const list = screen.getByRole('list', { name: 'Fabric series' })
    expect(within(list).getAllByRole('listitem').map(l => l.textContent)).toEqual(['BELONG', 'WEAVEWaterproofWater repellent'])
    await press(within(written()).getByRole('button', { name: 'Fabric features' }))
    expect(screen.getByRole('dialog', { name: 'Fabrics' })).toBeTruthy()
    fabricsNow = null
    change('2392', was)
  })
  const sold = { rev: 0, of: {}, by: '', at: '', series: [{ name: 'WEAVE', colours: 8 }, { name: 'Velvet Interlace', colours: 2 }] }
  it('has no button where the POS sells no fabric', async () => { await draw('?brand=2990'); expect(screen.queryByRole('button', { name: 'Fabrics' })).toBeNull() })
  it('is pressed once a series and kept; only the series that changed is sent', async () => {
    fabricsNow = sold
    acts.saveMktFabrics.mockImplementation(async (_b: string, rev: number, patch: object) => ({ ok: true, fabrics: { ...sold, rev: rev + 1, of: { ...patch }, by: 'Rachel' } }))
    await draw('?brand=2990')
    await press(button('Fabrics'))
    const box = screen.getByRole('dialog', { name: 'Fabrics' }), weave = within(within(box).getByRole('region', { name: 'WEAVE' }))
    // One drop-down that stays open: several are ticked in it, and a tick is taken off again.
    await press(weave.getByRole('button', { name: 'Features of WEAVE' }))
    for (const name of ['Water repellent', 'Pet friendly', 'Waterproof', 'Waterproof']) await press(screen.getByRole('option', { name }))
    expect(screen.getAllByRole('option').filter(x => x.getAttribute('aria-selected') === 'true').map(x => x.textContent)).toEqual(['Water repellent', 'Pet friendly'])
    type(weave.getByRole('textbox') as HTMLInputElement, 'Wipe dry')
    await pass(900)
    expect(acts.saveMktFabrics.mock.calls.at(-1)).toEqual(['2990', expect.any(Number), { weave: { can: { repel: 'yes', pet: 'yes' }, note: 'Wipe dry' } }])
    expect(within(box).getByRole('button', { name: 'Saved' })).toBeDisabled()
    fabricsNow = null
  })
})

// 31 Dec 2026 — the user: "need a place for default set warranty info. cause all warranty are same depends on catogory … no need save one by one".
describe('what a kind is covered for, written once', () => {
  const box = () => screen.getByRole('dialog', { name: 'Default warranty' })
  const at = (kind: string) => within(box()).getByRole('textbox', { name: kind }) as HTMLTextAreaElement
  const open = () => press(button('Warranty'))
  const specs = () => within(seen()).queryAllByRole('row').map(r => r.textContent)
  it('stands beside how far the products are, a field a kind; kept as it is typed, only the kinds that changed', async () => {
    await draw('?brand=2990')
    expect(button('Warranty').nextElementSibling).toBe(group('Status'))
    await open()
    expect([...box().querySelectorAll('label')].map(l => l.firstElementChild!.textContent)).toEqual(['Sofa4', 'Mattress1', 'Bedframe0', 'Dining0', 'Accessory0', 'Sofa accessory0'])
    expect(within(box()).getByRole('button', { name: 'Saved' })).toBeDisabled()
    type(at('Sofa'), 'Frame 10 years')
    type(at('Mattress'), 'Springs 10 years')
    expect(within(box()).getByRole('button', { name: 'Save' })).toBeEnabled()
    await pass(900)
    expect(acts.saveMktWarranty.mock.calls.map(c => [c[0], c[2]])).toEqual([['2990', { SOFA: 'Frame 10 years', MATTRESS: 'Springs 10 years' }]])
    expect(within(box()).getByRole('button', { name: 'Saved' }).title).toBe('Last saved by Rachel')
    // Nothing was written on a product by it, and none is told of now.
    expect([acts.saveMktProduct.mock.calls.length, [...group('Status').querySelectorAll('button')].map(b => b.textContent)]).toEqual([0, ['4No info', '0Draft', '1Published']])
  })
  const card = (name: string) => screen.getAllByRole('article').find(a => a.textContent?.startsWith(name)) as HTMLElement
  it('every product of the kind says it, there and then; its own words take its place, and emptied it is back', async () => {
    await draw('?brand=2990')
    await open()
    type(at('Sofa'), 'Frame 10 years')
    // Closed at once: kept all the same.
    await press(button('Close', box()))
    expect(acts.saveMktWarranty.mock.calls.map(c => c[2])).toEqual([{ SOFA: 'Frame 10 years' }])
    await press(card('Annsa'))
    await tab('Spec')
    expect([field('Warranty').value, field('Warranty').placeholder, specs().at(-1)]).toEqual(['', 'Frame 10 years', 'WarrantyFrame 10 years'])
    // From here to where it is written, at this kind; what is written there stands here at once, and nothing is read for it.
    const reads = db.rpc.mock.calls.length
    await press(button('Default'))
    expect(document.activeElement).toBe(at('Sofa'))
    type(at('Sofa'), 'Frame 12 years')
    await pass(900)
    await press(button('Close', box()))
    expect([field('Warranty').placeholder, specs().at(-1), db.rpc.mock.calls.length - reads]).toEqual(['Frame 12 years', 'WarrantyFrame 12 years', 0])
    // Its own.
    type(field('Warranty'), '2 years, ex-display')
    expect([specs().at(-1), within(written()).queryByRole('button', { name: 'Default' })]).toEqual(['Warranty2 years, ex-display', null])
    await pass(900)
    expect(docOf('Annsa').rows.filter(r => r.v)).toEqual([{ id: 'warranty', name: 'Warranty', v: '2 years, ex-display' }])
    type(field('Warranty'), '')
    expect(specs().at(-1)).toBe('WarrantyFrame 12 years')
    await pass(900)
    // Never the kind's words among the product's own.
    expect([docOf('Annsa').rows.some(r => r.v), docOf('Annsa').live]).toEqual([false, false])
    // Its row taken off: this one says nothing of it.
    await press(button('Remove Warranty'))
    expect(specs().some(r => r!.startsWith('Warranty'))).toBe(false)
  })
  it('an AI knows it; pressed, it leads to its row', async () => {
    cover({ SOFA: 'Frame 10 years' })
    await draw('?brand=2990&model=2392')
    await see('AI')
    expect(within(seen()).getByRole('heading').textContent).toMatch(/^14 of 27 filled in/)
    await press(button('Warranty: Frame 10 years', seen()))
    expect(document.activeElement).toBe(field('Warranty'))
  })
  it('of a mattress says nothing of a sofa, nor 2990’s of Carres’s', async () => {
    cover({ SOFA: 'Frame 10 years' })
    await draw('?brand=2990&model=AKKA-FIRM')
    await tab('Spec')
    expect([field('Warranty').placeholder, within(written()).queryByRole('button', { name: 'Default' })]).toEqual(['', null])
    cleanup()
    await draw('?brand=carres')
    await open()
    expect([...box().querySelectorAll('textarea')].map(t => t.value)).toEqual(['', '', '', '', ''])
  })
  it('somebody else wrote meanwhile: theirs of another kind is there, ours of the same stands, said, with the way to theirs', async () => {
    cover({ SOFA: '10 years', MATTRESS: '5 years' })
    await draw('?brand=2990')
    await open()
    cover({ SOFA: '15 years', MATTRESS: '7 years' })
    type(at('Sofa'), '12 years')
    await pass(900)
    expect([at('Sofa').value, at('Mattress').value, covers['2990'].of, said()]).toEqual(['12 years', '7 years', { SOFA: '12 years', MATTRESS: '7 years' }, 'Somebody else wrote “15 years” as the sofa warrantyUndo'])
    await undo()
    await pass(0)
    expect([at('Sofa').value, covers['2990'].of.SOFA]).toEqual(['15 years', '15 years'])
  })
  it('a page the router kept from before it does not take it back', async () => {
    const old = shops()
    const r = render(<DropHost><ProductPage shops={old} first={null} can /></DropHost>)
    stack = [`${HOME}?brand=2990`]
    await act(async () => { move(0) })
    await open()
    type(at('Sofa'), 'Frame 10 years')
    await pass(900)
    await press(button('Close', box()))
    r.rerender(<DropHost><ProductPage shops={{ ...old }} first={null} can /></DropHost>)
    await open()
    expect(at('Sofa').value).toBe('Frame 10 years')
  })
  it('whoever may only read reads it, where there is one', async () => {
    await draw('?brand=2990', { can: false })
    expect(screen.queryByRole('button', { name: 'Warranty' })).toBeNull()
    cleanup()
    cover({ SOFA: 'Frame 10 years' })
    await draw('?brand=2990', { can: false })
    await open()
    expect([at('Sofa').readOnly, at('Sofa').value, at('Mattress').placeholder, within(box()).queryByRole('button', { name: 'Saved' })]).toEqual([true, 'Frame 10 years', '–', null])
    await press(button('Close', box()))
    await press(card('Annsa'))
    await tab('Spec')
    expect([field('Warranty').readOnly, field('Warranty').value]).toEqual([true, 'Frame 10 years'])
  })
})

describe('what customers see', () => {
  const three = () => change('2392', {
    telling: 't1', photos: [...docOf('2392').photos, { id: 'p2', path: 'product/p2/b.jpg', mime: 'image/jpeg' }, { id: 'p3', path: 'product/p3/c.jpg', mime: 'image/jpeg' }],
    items: docOf('2392').items.map((x, i) => (i ? { ...x, two: true, b1: 'Upright', b2: 'Reclined', m: 'p2', p1: 'p1' } : x)),
  })
  const shown = () => within(seen()).getByAltText('2392').getAttribute('src')
  it('the whole picture, the next one by its arrows or by a swipe, every other photo after the story’s own', async () => {
    three()
    await draw('?brand=2990&model=2392')
    expect(within(seen()).getByText('1 / 3')).toBeInTheDocument()
    await press(button('Next picture'))
    expect([within(seen()).getByText('2 / 3').textContent, shown()]).toEqual(['2 / 3', '/files/marketing/product/p2/b.jpg'])
    // Its two positions, tapped.
    await press(button('Upright', seen()))
    expect(shown()).toMatch(/product-2990-2392/)
    const media = seen().querySelector('[data-media]')!
    await act(async () => { fireEvent.pointerDown(media, { clientX: 300, pointerId: 1 }); fireEvent.pointerMove(media, { clientX: 200, pointerId: 1 }); fireEvent.pointerUp(media, { clientX: 200, pointerId: 1 }) })
    expect([within(seen()).getByText('3 / 3').textContent, shown()]).toEqual(['3 / 3', '/files/marketing/product/p3/c.jpg'])
    await act(async () => { fireEvent.pointerDown(media, { clientX: 300, pointerId: 1 }); fireEvent.pointerMove(media, { clientX: 280, pointerId: 1 }); fireEvent.pointerUp(media, { clientX: 280, pointerId: 1 }) })
    expect(within(seen()).getByText('3 / 3')).toBeInTheDocument()
  })
  it('Details opens its story beside the picture; Read more the rest of an item', async () => {
    await draw('?brand=2990&model=2392')
    await press(button('Details'))
    expect(within(seen()).getAllByRole('button', { expanded: false }).map(b => b.textContent)).toEqual(['Featured', 'Specifications'])
    await press(within(seen()).getByRole('button', { name: 'Featured' }))
    expect(button('Featured', written()).getAttribute('aria-expanded')).toBe('true')
    await press(button('Read more', seen()))
    expect(within(seen()).getByText(/no second attempt/)).toBeInTheDocument()
    await press(within(seen()).getAllByRole('button', { name: 'Back' }).at(-1)!)
    expect(within(seen()).queryByText(/no second attempt/)).toBeNull()
  })
  it('the long page: a section pressed shows its tools; laid out, tinted, moved, hidden and shown again', async () => {
    await draw('?brand=2990&model=2392')
    await see('Full story')
    const sec = (id: string) => seen().querySelector<HTMLElement>(`[data-sec="${id}"]`)!
    await press(sec('featured'))
    const tools = () => screen.getByRole('toolbar', { name: 'Featured' })
    await press(within(tools()).getByRole('button', { name: 'Picture right' }))
    await press(within(tools()).getByRole('button', { name: 'Tinted' }))
    await press(within(tools()).getByRole('button', { name: 'Move up' }))
    expect([...seen().querySelectorAll<HTMLElement>('[data-sec]')].map(e => [e.dataset.sec, e.dataset.lay])).toEqual([['featured', 'right'], ['about', 'text'], ['spec', undefined]])
    await press(within(tools()).getByRole('button', { name: 'Hide' }))
    expect([sec('featured'), screen.queryByRole('toolbar')]).toEqual([null, null])
    await press(button('Show Featured'))
    expect(sec('featured').dataset.tint).toBe('true')
    // Esc puts the tools away, and nothing else.
    await press(sec('about'))
    await key(document.body, 'Escape')
    expect([screen.queryByRole('toolbar'), window.location.search]).toEqual([null, '?brand=2990&model=2392'])
    await pass(900)
    expect(docOf('2392').secs?.map(e => [e.id, e.lay, e.hide])).toEqual([['featured', 'right', false], ['about', 'text', false]])
    await press(button('Arrange for me'))
    await pass(0)
    expect(docOf('2392').secs).toBeNull()
  })
  it('words of the page’s own stand between the sections, and go with a way back', async () => {
    await draw('?brand=2990&model=2392')
    await see('Full story')
    await press(button('Text', seen()))
    type(within(seen()).getByRole('textbox', { name: 'Heading' }), 'Made in Malaysia')
    expect(screen.getByRole('toolbar', { name: 'Made in Malaysia' })).toBeInTheDocument()
    await press(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Remove' }))
    expect([within(seen()).queryByText('Made in Malaysia'), said()]).toEqual([null, 'The section is removedUndo'])
    await undo()
    expect(within(seen()).getByRole('heading', { name: 'Made in Malaysia' })).toBeInTheDocument()
    await see('Phone')
    expect(within(seen()).queryByRole('button', { name: 'Text' })).toBeNull()
  })
  it('what an AI knows; a part that is missing leads to its place, and Copy gives the card', async () => {
    const copy = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } })
    await draw('?brand=2990&model=2392')
    await see('AI')
    expect(within(seen()).getByRole('heading').textContent).toMatch(/^13 of 27 filled in/)
    await press(button('Copy', seen()))
    const card = JSON.parse((copy.mock.calls as unknown as string[][])[0][0])
    expect([card.product, card.price, card.for_customers, said()]).toEqual(['2392', 'RM 3,990', true, 'Copied, paste it to any AI'])
    expect(within(seen()).queryByRole('button', { name: 'Add material' })).toBeNull()
    await press(button(/^See \d+ missing$/, seen()))
    await press(button('Add material', seen()))
    expect(document.activeElement).toBe(field('Material'))
    await press(button('Featured', seen()))
    expect([button('Featured', written()).getAttribute('aria-expanded'), document.activeElement === field('Short text')]).toEqual(['true', true])
    // What its series still lacks is written on the series.
    await press(button('Add tone', seen()))
    await pass(0)
    expect([window.location.search, document.activeElement?.getAttribute('data-field')]).toEqual(['?brand=2990', 'tone'])
  })
  it('the link of this page is copied', async () => {
    const copy = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } })
    await draw('?brand=2990&model=2392')
    await press(button('Copy link'))
    expect([copy.mock.calls, said()]).toEqual([[[`${window.location.origin}/marketing/product?brand=2990&model=2392`]], 'Link copied'])
  })
})

describe('a brand whose list is typed here', () => {
  it('a new product: its name and its kind, then its page', async () => {
    await draw('?brand=carres')
    await press(button('Product'))
    const win = screen.getByRole('dialog', { name: 'New product' })
    expect(within(win).getByRole('button', { name: 'Add' })).toBeDisabled()
    type(within(win).getByRole('textbox', { name: 'Name' }), 'Luna')
    await press(within(win).getByRole('radio', { name: 'Bedframe' }))
    await press(within(win).getByRole('button', { name: 'Add' }))
    expect(acts.saveMktProduct.mock.calls[0].slice(2)).toEqual([0, { name: 'Luna', kind: 'BEDFRAME' }, null])
    expect([window.location.search, screen.queryByRole('dialog')]).toEqual(['?brand=carres&model=Luna', null])
    // Nothing of it costs anything here.
    expect(within(written()).queryByText(/RM/)).toBeNull()
  })
  it('refused, the window stays as it was filled in', async () => {
    acts.saveMktProduct.mockResolvedValue({ ok: false, reason: 'Cody is on the list already.' })
    await draw('?brand=carres')
    await press(button('Product'))
    type(screen.getByRole('textbox', { name: 'Name' }), 'cody')
    await press(screen.getByRole('radio', { name: 'Bedframe' }))
    await press(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add' }))
    expect([said(), (screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value]).toEqual(['Cody is on the list already.', 'cody'])
  })
  it('off sale by a press, renamed, deleted with a way back', async () => {
    await draw('?brand=carres&model=Cody')
    await press(button('On sale', written()))
    await pass(0)
    expect([docOf('Cody', 'carres').on, button('Off sale', written()).textContent]).toEqual([false, 'Off sale'])
    await press(within(written()).getByTitle('More'))
    await choose('Name and kind')
    type(within(screen.getByRole('dialog')).getByRole('textbox', { name: 'Name' }), 'Cody HF')
    await press(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save' }))
    await pass(0)
    expect([...docs.carres.values()].map(d => d.name)).toContain('Cody HF')
    await press(within(written()).getByTitle('More'))
    await choose('Delete product')
    await pass(0)
    expect([window.location.search, said(), cards().includes('Cody HF')]).toEqual(['?brand=carres', 'Cody HF is deletedUndo', false])
    await undo()
    expect([acts.dropMktProduct.mock.calls.at(-1)![2], cards().includes('Cody HF')]).toEqual([true, true])
  })
})

// 27 Dec 2026 (PR 15): on a phone each is a layer, and the phone's Back takes one off at a time, as Esc does.
describe('one layer at a time', () => {
  const app: Frame = { menu: null, make: [], bell: null, came: WORK_LIST, app: { up: null, leave: () => {}, clock: null } }
  const band = () => document.querySelector('main [data-field="name"], [data-field="name"]')
  it('what customers see over what is written: the section picked on it goes first', async () => {
    await draw('?brand=2990&model=2392')
    const looking = () => !!document.querySelector('[data-looking]')
    await press(within(written()).getByRole('button', { name: 'What customers see' }))
    expect(looking()).toBe(true)
    await see('Full story')
    await press(seen().querySelector('[data-sec="about"]')!)
    expect(screen.getByRole('toolbar', { name: 'About' })).toBeInTheDocument()
    await key(document.body, 'Escape')
    expect([looking(), screen.queryByRole('toolbar')]).toEqual([true, null])
    await key(document.body, 'Escape')
    expect(looking()).toBe(false)
  })
  it('a series opened from its tile, in the app alone: a computer has its ×', async () => {
    const tile = () => within(screen.getByRole('region', { name: 'Series' })).getAllByRole('button').find(b => b.hasAttribute('aria-pressed') && b.textContent?.startsWith('Beyond')) as HTMLElement
    const { rerender } = await draw('?brand=2990')
    await press(tile())
    await key(document.body, 'Escape')
    expect(band()).not.toBeNull()
    rerender(<FrameProvider value={app}>{page()}</FrameProvider>)
    await act(async () => {})
    if (!band()) await press(tile())
    expect(band()).not.toBeNull()
    await key(document.body, 'Escape')
    expect(band()).toBeNull()
  })
})

it('read again by the server, it takes what is new and keeps what this window changed since', async () => {
  const { rerender } = await draw('?brand=2990')
  await press(within(screen.getAllByRole('article')[1]).getByTitle('Series'))
  await press(screen.getByRole('option', { name: /^Beyond/ }))
  change('Makoto', { live: true, told: true, items: [{ id: 'a', name: 'About', h: '', t: 'x', f: '', two: false, b1: '', b2: '', m: null, p1: null }] })
  rerender(page())
  expect(within(screen.getByRole('region', { name: 'Series' })).getByRole('button', { name: /^Beyond/ }).textContent).toBe('Beyond2RM 3,990')
  expect(button(/Published/, group('Status')).textContent).toBe('2Published')
})
