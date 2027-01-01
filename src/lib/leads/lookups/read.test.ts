import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIST_2990, LIST_CARRES } from '@/test/lead-catalogue'

vi.mock('server-only', () => ({}))
const rpc = vi.fn()
const db = { rpc } as unknown as SupabaseClient
// What it keeps is the running app's: each test starts with a new one.
let read: typeof import('./read')
beforeEach(async () => { vi.resetModules(); rpc.mockReset(); read = await import('./read') })
const answers = (...l: Array<{ data?: unknown; error?: { code?: string } }>) => l.forEach(a => rpc.mockResolvedValueOnce({ data: a.data ?? null, error: a.error ?? null }))

describe('what the tools look things up in', () => {
  it('is read whole once; after that only whether it still stands is asked', async () => {
    answers({ data: LIST_2990 }, { data: { v: 'v1', same: true } })
    const a = await read.catalogueFor(db, 'b1'), b = await read.catalogueFor(db, 'b1')
    expect(rpc.mock.calls).toEqual([['lead_ai_catalogue', { p_brand: 'b1', p_known: null }], ['lead_ai_catalogue', { p_brand: 'b1', p_known: 'v1' }]])
    expect([a.ok && a.cat.products.length, a.ok && b.ok && a.cat === b.cat]).toEqual([10, true])
  })
  it('a change is read whole again', async () => {
    answers({ data: LIST_2990 }, { data: { ...LIST_2990, v: 'v2', pos: { ...LIST_2990.pos, models: [] } } }, { data: { v: 'v2', same: true } })
    await read.catalogueFor(db, 'b1')
    const b = await read.catalogueFor(db, 'b1')
    await read.catalogueFor(db, 'b1')
    expect([b.ok && b.cat.products.length, rpc.mock.calls[2][1].p_known]).toEqual([0, 'v2'])
  })
  it('each brand’s is its own', async () => {
    answers({ data: LIST_2990 }, { data: LIST_CARRES })
    await read.catalogueFor(db, 'b1')
    const c = await read.catalogueFor(db, 'b2')
    expect([rpc.mock.calls[1][1], c.ok && c.cat.products.map(p => p.name)]).toEqual([{ p_brand: 'b2', p_known: null }, ['NILAM', 'DELIMA']])
  })
  it('whoever may not read it is refused, whatever this app still holds of it', async () => {
    answers({ data: LIST_2990 }, { error: { code: '42501' } })
    await read.catalogueFor(db, 'b1')
    expect(await read.catalogueFor(db, 'b1')).toEqual({ ok: false, code: '42501' })
  })
  it('an answer that cannot be read is no list, and is not kept', async () => {
    answers({ data: { odd: 1 } }, { data: LIST_2990 })
    expect([(await read.catalogueFor(db, 'b1')).ok, (await read.catalogueFor(db, 'b1')).ok, rpc.mock.calls[1][1].p_known]).toEqual([false, true, null])
  })
  it('an answer of another door to it is taken in the same way', () => {
    const a = read.takeIn('b1', LIST_2990)
    expect([a?.products.length, read.knownOf('b1'), read.takeIn('b1', { v: 'v1', same: true }) === a, read.takeIn('b2', { v: 'v1', same: true }), read.knownOf('b2')]).toEqual([10, 'v1', true, null, null])
  })
  it('for the page: where each tool reads', () => {
    const r = read.sourcesOf(read.takeIn('b1', LIST_2990)!)
    expect([Object.keys(r), r.get_promotions[0].has]).toEqual([['search_products', 'get_product', 'get_product_media', 'get_promotions', 'get_campaigns', 'get_store_info'], '4 promotions on'])
  })
})
