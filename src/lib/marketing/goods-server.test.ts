import { beforeEach, describe, expect, it, vi } from 'vitest'

// Products' reads (2026-12-27): 2990's orders that did not come are told apart — not this person's to see, or not read.

vi.mock('server-only', () => ({}))
// Nobody the rows are kept for (performance-kept.test.ts): each time they are asked for.
vi.mock('@/lib/auth', () => ({ getUser: async () => null }))
const erp = vi.hoisted(() => ({ data: { orders: [], missing: 0, lastAt: null } as unknown, error: null as { code: string } | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ rpc: async (name: string, args: { p_brand?: string }) => (name === 'report_erp_read' ? erp : name === 'mkt_product_list' ? shop(args.p_brand!) : { data: { rooms: [{ id: 'CKJ', name: 'Carress Hill Park', place: 'Hill Park' }], sold, stories: [] }, error: null }) }),
}))
/** What Kelana Jaya's log says, and the products Marketing › Product has. */
const [sold, lists] = vi.hoisted(() => [[] as unknown[], { 2990: [], CAR: [] } as Record<string, unknown[] | null>])
const shop = (code: string) => (lists[code] ? { data: { rows: lists[code] }, error: null } : { data: null, error: { message: 'no such function' } })
beforeEach(() => { vi.resetModules(); erp.error = null; sold.length = 0; lists.CAR = [] })
const read = async () => (await import('./goods-server')).readGoods('2025-12-01')

describe('readGoods', () => {
  it('has both brands, and nothing to say', async () => {
    const got = await read()
    expect(got).toMatchObject({ ok: true, own: { own: true }, carres: { own: false }, noOrders: null })
    // …and when that was read, for the page to say.
    expect(got.ok && Date.now() - got.readAt).toBeLessThan(5000)
  })
  it('knows which products have a page of their own, and stands without that list', async () => {
    const day = (products: string) => ({ room: 'CKJ', day: '2026-12-01', brand: 'Carress', source: null, by: null, products, rm: 900 })
    sold.push(day('[Mattress] FORTE, Bedframe'), day('[Sofa] AM 9055'), day('[Sofa] Kalay'))
    lists.CAR = [{ key: 'a', name: 'Forte', kind: 'MATTRESS' }, { key: 'b', name: 'AM9055', kind: 'SOFA' }, { key: 'c', name: 'Kalay', kind: 'BEDFRAME' }]
    const pages = async () => { const g = await read(); return g.ok ? g.carres?.products.map(p => [p.name, p.page]) : null }
    expect(await pages()).toEqual([['Forte', 'Forte'], ['Bed frame', undefined], ['AM 9055', 'AM9055'], ['Kalay', undefined]])
    vi.resetModules()
    lists.CAR = null
    expect(await pages()).toEqual([['Forte', undefined], ['Bed frame', undefined], ['AM 9055', undefined], ['Kalay', undefined]])
  })
  it('says a refusal as one, and a failure as one; Carres stands either way', async () => {
    erp.error = { code: '42501' }
    expect(await read()).toMatchObject({ ok: true, own: null, noOrders: '2990’s orders are not open to your account.', carres: { own: false } })
    vi.resetModules()
    erp.error = { code: '57014' }
    expect(await read()).toMatchObject({ ok: true, own: null, noOrders: '2990’s orders could not be read. Try again in a moment.', carres: { own: false } })
  })
})
