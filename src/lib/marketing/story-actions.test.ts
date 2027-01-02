import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sampleProduct, sampleSeries, sampleShop, SERIES_IDS } from '@/test/mkt-sample-products'

// What is written of Marketing's products (Marketing View v2, 2026-12-27 — note 15): one gate, only what the database can read is
// sent, and a refusal said as what it is — the product gone, somebody faster, or one part of it that is not taken.

const mocks = vi.hoisted(() => ({ on: vi.fn(), rpc: vi.fn(), again: vi.fn(), push: vi.fn(), copies: vi.fn(async () => null), later: [] as (() => Promise<unknown>)[] }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.again }))
vi.mock('next/server', () => ({ after: (f: () => Promise<unknown>) => { mocks.later.push(f) } }))
vi.mock('@/lib/push/outbox', () => ({ pushSoon: mocks.push }))
vi.mock('./story-copies', () => ({ syncProductPhotos: mocks.copies }))

import { saveMktProduct, saveMktSeries, saveMktWarranty } from './story-actions'

const DOC = sampleProduct('2990', '2392')
const KEY = DOC.key as string
const PHOTO = '33333333-3333-4333-8333-333333333333'
const save = (patch: Parameters<typeof saveMktProduct>[3], seen: string | null = null) => saveMktProduct('2990', KEY, 4, patch, seen)
const refuse = (code: string, message: string, details: string | null = null) => mocks.rpc.mockResolvedValue({ data: null, error: { code, message, details } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.later.length = 0
  mocks.rpc.mockResolvedValue({ data: DOC, error: null })
})

describe('saveMktProduct', () => {
  it('asks Edit on its own page, sends the parts that changed and which story of the POS was in front of the writer', async () => {
    expect(await save({ telling: 't1', items: [], live: true, by: 'x' } as never, 'seen-1')).toMatchObject({ ok: true, doc: { key: KEY } })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/product', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_product_save', { p_brand: '2990', p_key: KEY, p_rev: 4, p_patch: { telling: 't1', items: [], pub: true, pos: 'seen-1' } })
    expect(mocks.again).not.toHaveBeenCalled()
  })
  it('published in the series that was read, none as well, and the managers’ phones are told; back to a draft tells nobody', async () => {
    const sent = async (live: unknown) => { mocks.rpc.mockClear(); mocks.push.mockClear(); await save({ live } as never); return [mocks.rpc.mock.calls[0][1].p_patch, mocks.push.mock.calls.length] }
    expect([await sent(SERIES_IDS.beyond), await sent(''), await sent(false)]).toEqual([[{ pub: true, out: SERIES_IDS.beyond }, 1], [{ pub: true, out: '' }, 1], [{ pub: false }, 0]])
    // Anything else is no word of ours.
    expect(await sent('drop table')).toEqual([{}, 0])
  })
  it('the photo its POS shows, and that it has none', async () => {
    const photo = { id: PHOTO, path: `product/${PHOTO}/front.jpg` }
    await save({ posPhoto: photo })
    await save({ posPhoto: null })
    expect(mocks.rpc.mock.calls.map(c => c[1].p_patch)).toEqual([{ posPhoto: photo }, { posPhoto: null }])
  })
  it('a price goes nowhere: it is the POS’s to say', async () => {
    await save({ price: '1', items: [] } as never)
    expect(mocks.rpc.mock.calls[0][1].p_patch).toEqual({ items: [] })
  })
  it('its public photos are seen to once the answer has gone back, where they are not those it shows', async () => {
    await save({ items: [] })
    expect(mocks.later).toEqual([])
    mocks.rpc.mockResolvedValue({ data: { ...DOC, copy: true }, error: null })
    expect(await save({ items: [] })).toMatchObject({ ok: true })
    expect([mocks.later.length, mocks.copies.mock.calls.length]).toEqual([1, 0])
    await mocks.later[0]()
    expect(mocks.copies).toHaveBeenCalledExactlyOnceWith(expect.anything(), KEY)
  })
  // The review, 2026-12-27: a series deleted elsewhere was picked on an older page, and nothing typed afterwards was saved.
  it('a part that is not there any more is one part not taken; the product gone is all of it', async () => {
    refuse('P0002', 'That series is not there any more.')
    expect(await save({ series: SERIES_IDS.beyond, items: [] })).toEqual({ ok: false, reason: 'That series is not there any more.', bad: true })
    refuse('P0002', 'That photo is not there. Upload it again.', PHOTO)
    expect(await save({ photos: [{ id: PHOTO }] })).toEqual({ ok: false, reason: 'That photo is not there. Upload it again.', bad: true, lost: PHOTO })
    refuse('22023', 'At most 60 items in a story.')
    expect(await save({ items: [] })).toEqual({ ok: false, reason: 'At most 60 items in a story.', bad: true })
    refuse('P0002', 'That product is not there any more.')
    expect(await save({ items: [] })).toEqual({ ok: false, reason: 'That product is not there any more.' })
    refuse('08006', '')
    expect(await save({ items: [] })).toEqual({ ok: false, reason: 'It could not be saved. Please try again.' })
  })
  it('somebody was faster: how it stands now comes with it', async () => {
    mocks.rpc.mockImplementation(async (name: string) => (name === 'mkt_product' ? { data: DOC, error: null } : { data: null, error: { code: 'PT409', message: 'Somebody changed this product meanwhile.' } }))
    expect(await save({ items: [] })).toMatchObject({ ok: false, fresh: { key: KEY } })
  })
})

describe('saveMktSeries', () => {
  it('sends its words, never a price; the series gone is no part of it', async () => {
    const [row] = sampleSeries()
    mocks.rpc.mockResolvedValue({ data: row, error: null })
    expect(await saveMktSeries('2990', SERIES_IDS.signature, 2, { tone: 'Calm', price: '1' } as never)).toMatchObject({ ok: true, series: { no: 1 } })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_product_series_save', { p_brand: '2990', p_id: SERIES_IDS.signature, p_rev: 2, p_patch: { tone: 'Calm' } })
    refuse('P0002', 'That series is not there any more.')
    expect(await saveMktSeries('2990', SERIES_IDS.signature, 2, { tone: 'x' })).toEqual({ ok: false, reason: 'That series is not there any more.' })
    refuse('22023', 'A name of up to 80 letters.')
    expect(await saveMktSeries('2990', SERIES_IDS.signature, 2, { name: 'x' })).toMatchObject({ bad: true })
  })
})

describe('saveMktWarranty', () => {
  const NOW = { rev: 4, of: { SOFA: '10 years' }, by: 'MEI', at: '2026-12-31T09:00:00+08:00' }
  it('asks Edit on the page of its products and sends the kinds that changed, on the count they were read at', async () => {
    mocks.rpc.mockResolvedValue({ data: NOW, error: null })
    expect(await saveMktWarranty('carres', 3, { SOFA: '10 years', MATTRESS: '', DINING: 5 } as never)).toEqual({ ok: true, warranty: { ...NOW, by: 'Mei' } })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/product', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_product_warranty', { p_brand: 'CAR', p_rev: 3, p_set: { SOFA: '10 years', MATTRESS: '' } })
  })
  it('somebody was faster: how they stand now comes with it — or only that, where that cannot be read either', async () => {
    const faster = { data: null, error: { code: 'PT409', message: 'Somebody changed the warranty meanwhile. Look at it again.' } }
    mocks.rpc.mockImplementation(async (name: string) => (name === 'mkt_product_list' ? { data: { ...sampleShop('2990'), warranty: NOW }, error: null } : faster))
    expect(await saveMktWarranty('2990', 3, { SOFA: 'x' })).toEqual({ ok: false, reason: faster.error.message, fresh: { ...NOW, by: 'Mei' } })
    mocks.rpc.mockResolvedValue(faster)
    expect(await saveMktWarranty('2990', 3, { SOFA: 'x' })).toEqual({ ok: false, reason: faster.error.message })
  })
  it('one that is not taken is one of them; anything else is all; of no brand, nothing is asked', async () => {
    refuse('22023', 'A warranty of at most 5,000 characters.')
    expect(await saveMktWarranty('2990', 3, { SOFA: 'x' })).toEqual({ ok: false, reason: 'A warranty of at most 5,000 characters.', bad: true })
    refuse('08006', '')
    expect(await saveMktWarranty('2990', 3, { SOFA: 'x' })).toEqual({ ok: false, reason: 'It could not be saved. Please try again.' })
    mocks.rpc.mockClear()
    expect([(await saveMktWarranty('HC', 3, { SOFA: 'x' })).ok, (await saveMktWarranty('2990', 1.5, { SOFA: 'x' })).ok, mocks.rpc.mock.calls.length]).toEqual([false, false, 0])
  })
})
