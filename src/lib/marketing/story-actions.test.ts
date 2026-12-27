import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sampleProduct, sampleSeries, SERIES_IDS } from '@/test/mkt-sample-products'

// What is written of Marketing's products (Marketing View v2, 2026-12-27 — note 15): one gate, only what the database can read is
// sent, and a refusal said as what it is — the product gone, somebody faster, or one part of it that is not taken.

const mocks = vi.hoisted(() => ({ on: vi.fn(), rpc: vi.fn(), again: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.again }))

import { saveMktProduct, saveMktSeries } from './story-actions'

const DOC = sampleProduct('2990', '2392')
const KEY = DOC.key as string
const PHOTO = '33333333-3333-4333-8333-333333333333'
const save = (patch: Parameters<typeof saveMktProduct>[3], seen: string | null = null) => saveMktProduct('2990', KEY, 4, patch, seen)
const refuse = (code: string, message: string, details: string | null = null) => mocks.rpc.mockResolvedValue({ data: null, error: { code, message, details } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rpc.mockResolvedValue({ data: DOC, error: null })
})

describe('saveMktProduct', () => {
  it('asks Edit on its own page, sends the parts that changed and which story of the POS was in front of the writer', async () => {
    expect(await save({ telling: 't1', items: [], live: true, by: 'x' } as never, 'seen-1')).toMatchObject({ ok: true, doc: { key: KEY } })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/product', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_product_save', { p_brand: '2990', p_key: KEY, p_rev: 4, p_patch: { telling: 't1', items: [], pub: true, pos: 'seen-1' } })
    expect(mocks.again).not.toHaveBeenCalled()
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
  it('sends its words and its price; the series gone is no part of it', async () => {
    const [row] = sampleSeries()
    mocks.rpc.mockResolvedValue({ data: row, error: null })
    expect(await saveMktSeries('2990', SERIES_IDS.signature, 2, { tone: 'Calm', price: '' })).toMatchObject({ ok: true, series: { no: 1 } })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_product_series_save', { p_brand: '2990', p_id: SERIES_IDS.signature, p_rev: 2, p_patch: { tone: 'Calm', price: '' } })
    refuse('P0002', 'That series is not there any more.')
    expect(await saveMktSeries('2990', SERIES_IDS.signature, 2, { tone: 'x' })).toEqual({ ok: false, reason: 'That series is not there any more.' })
    refuse('22023', 'A price in RM, up to 999,999.')
    expect(await saveMktSeries('2990', SERIES_IDS.signature, 2, { price: '0' })).toMatchObject({ bad: true })
  })
})
