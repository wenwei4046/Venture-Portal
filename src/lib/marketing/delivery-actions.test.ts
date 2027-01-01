import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2027-01-01 — a press on a driver's photo (Marketing › Product › From deliveries): one gate, only what is known is sent, the database's own words come back.

const mocks = vi.hoisted(() => ({ on: vi.fn(), rpc: vi.fn(), copies: vi.fn(async () => null), later: [] as (() => Promise<unknown>)[] }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/server', () => ({ after: (f: () => Promise<unknown>) => { mocks.later.push(f) } }))
vi.mock('./story-copies', () => ({ syncProductPhotos: mocks.copies }))

import { pressMktDelivery } from './delivery-actions'

const HOME = { id: 'h1', path: 'product/h1/home.jpg', preview: 'product/h1/small.jpg', mime: 'image/jpeg', from: 'photo-0001', area: 'Klang', lay: '3S', say: '', ok: true, facts: { town: 'Klang', layout: '3S' } }
const answer = (more = {}) => mocks.rpc.mockResolvedValue({ data: { n: { new: 4, use: 2, no: 1 }, stands: 'use', key: 'k', home: HOME, was: null, copy: false, ...more }, error: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.later.length = 0
  answer()
})

describe('pressMktDelivery', () => {
  it('asks Edit on Product’s page; sends the version customers see and what is known of the home, nothing else', async () => {
    const r = await pressMktDelivery('photo-0001', 'use', 'k', { id: 'h1', path: 'product/h1/home.jpg', facts: { town: 'Klang' }, ok: true, from: 'another' } as never, 'new')
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/product', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_delivery_press', { p_photo: 'photo-0001', p_do: 'use', p_key: 'k', p_home: { id: 'h1', path: 'product/h1/home.jpg', facts: { town: 'Klang' } }, p_seen: 'new' })
    expect(r).toMatchObject({ ok: true, n: { new: 4, use: 2, no: 1 }, stands: 'use', was: null, home: { id: 'h1', facts: { layout: '3S', town: 'Klang' }, ok: true } })
    expect(mocks.later).toEqual([])
  })
  it('taken down: what it was comes along, and the public copies follow once the answer has gone', async () => {
    answer({ stands: 'no', home: null, was: { ...HOME, at: '2026-12-31T08:00:00Z', place: 2 }, copy: true })
    expect(await pressMktDelivery('photo-0001', 'no', 'k', null, 'use')).toMatchObject({ ok: true, stands: 'no', home: null, was: { place: 2, home: { id: 'h1', at: '2026-12-31T08:00:00Z' } } })
    expect([mocks.rpc.mock.calls[0][1].p_home, mocks.rpc.mock.calls[0][1].p_seen, mocks.copies.mock.calls.length, mocks.later.length]).toEqual([null, 'use', 0, 1])
    await mocks.later[0]()
    expect(mocks.copies).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'k')
  })
  it('refused: in the database’s words; somebody was faster is told apart', async () => {
    const no = (code: string, message: string) => mocks.rpc.mockResolvedValue({ data: null, error: { code, message } })
    no('PT409', 'Somebody pressed on that photo meanwhile. Look at it again.')
    expect(await pressMktDelivery('photo-0001', 'use', 'k', {}, 'new')).toEqual({ ok: false, reason: 'Somebody pressed on that photo meanwhile. Look at it again.', stale: true })
    no('22023', 'At most 80 homes.')
    expect(await pressMktDelivery('photo-0001', 'use', 'k', {}, 'new')).toEqual({ ok: false, reason: 'At most 80 homes.' })
    no('', '')
    expect(await pressMktDelivery('photo-0001', 'no', 'k', null, 'new')).toEqual({ ok: false, reason: 'It could not be saved. Please try again.' })
  })
})
