import { beforeEach, describe, expect, it, vi } from 'vitest'

// Products' reads (2026-12-27): 2990's orders that did not come are told apart — not this person's to see, or not read.

vi.mock('server-only', () => ({}))
const erp = vi.hoisted(() => ({ data: { orders: [], missing: 0, lastAt: null } as unknown, error: null as { code: string } | null }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ rpc: async (name: string) => (name === 'report_erp_read' ? erp : { data: { rooms: [{ id: 'CKJ', name: 'Carress Hill Park', place: 'Hill Park' }], sold: [], stories: [] }, error: null }) }),
}))
beforeEach(() => { vi.resetModules(); erp.error = null })
const read = async () => (await import('./goods-server')).readGoods('2025-12-01')

describe('readGoods', () => {
  it('has both brands, and nothing to say', async () => {
    expect(await read()).toMatchObject({ ok: true, own: { own: true }, carres: { own: false }, noOrders: null })
  })
  it('says a refusal as one, and a failure as one; Carres stands either way', async () => {
    erp.error = { code: '42501' }
    expect(await read()).toMatchObject({ ok: true, own: null, noOrders: '2990’s orders are not open to your account.', carres: { own: false } })
    vi.resetModules()
    erp.error = { code: '57014' }
    expect(await read()).toMatchObject({ ok: true, own: null, noOrders: '2990’s orders could not be read. Try again in a moment.', carres: { own: false } })
  })
})
