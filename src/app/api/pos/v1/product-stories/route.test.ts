import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// What the 2990 POS tells (POST /api/pos/v1/product-stories): its stories until it reads from the portal, its prices always; each
// delivery is one line of the log. What is read of a delivery: src/lib/pos-sync/stories.test.ts.

const db = vi.hoisted(() => ({ rpc: vi.fn(), log: [] as Record<string, unknown>[] }))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({ rpc: db.rpc, from: () => ({ insert: async (row: Record<string, unknown>) => { db.log.push(row); return { error: null } } }) }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/marketing/performance-kept', () => ({ letGoOfRows: vi.fn() }))

import { POST } from './route'

const KEY = 'f'.repeat(64)
let heard: { data: unknown; error: { message: string } | null }
const tell = (body: unknown, key = KEY) => POST(new Request('https://erp.example/api/pos/v1/product-stories', { method: 'POST', headers: { 'x-sync-secret': key }, body: typeof body === 'string' ? body : JSON.stringify(body) }))
const PRICES = { series: { 1: 2990, 2: 3990, 3: 4990 }, products: { 'm-1': 6990 } }
const at = '2026-12-27T09:00:00Z'

beforeEach(() => {
  db.log.length = 0
  heard = { data: { outcome: 'applied', prices: 'changed' }, error: null }
  db.rpc.mockReset().mockImplementation(async (name: string) => (name === 'pos_feed_key_hash' ? { data: createHash('sha256').update(KEY).digest('hex'), error: null } : heard))
})
const said = () => db.log.map(x => [x.status, x.message])

describe('POST /api/pos/v1/product-stories', () => {
  it('its prices alone are a delivery, handed on as they were told', async () => {
    const r = await tell({ snapshotAt: at, mediaBase: 'https://pos.example/media', prices: PRICES })
    expect([r.status, await r.json()]).toEqual([200, { ok: true, unreadable: 0, outcome: 'applied', prices: 'changed' }])
    expect(db.rpc).toHaveBeenLastCalledWith('pos_feed_heard', { p_batch: { snapshotAt: at, mediaBase: 'https://pos.example/media', prices: PRICES } })
    expect(said()).toEqual([['applied', 'prices changed']])
  })
  it('says what was taken in, story by story and price by price', async () => {
    heard = { data: { outcome: 'applied', stories: 1, retired: 2, prices: 'same' }, error: null }
    await tell({ snapshotAt: at, stories: ['junk'], prices: PRICES })
    heard = { data: { outcome: 'stale' }, error: null }
    await tell({ snapshotAt: at, stories: [], prices: PRICES })
    // The POS of before 27 December tells no price.
    heard = { data: { outcome: 'applied', stories: 1, retired: 0 }, error: null }
    await tell({ snapshotAt: at, stories: [] })
    expect(said()).toEqual([['applied', '1 product stories, 2 gone, prices as they were — 1 unreadable and skipped'], ['stale', 'older than what is held — nothing changed'], ['applied', '1 product stories']])
  })
  it('takes nothing without the key, nor what is no delivery', async () => {
    expect((await tell({ snapshotAt: at, prices: PRICES }, 'x'.repeat(64))).status).toBe(401)
    expect((await tell('{')).status).toBe(400)
    expect((await tell({ snapshotAt: at })).status).toBe(422)
    expect(db.rpc.mock.calls.some(c => c[0] === 'pos_feed_heard')).toBe(false)
    expect(said()).toEqual([['rejected', 'a delivery holds stories or prices']])
  })
})
