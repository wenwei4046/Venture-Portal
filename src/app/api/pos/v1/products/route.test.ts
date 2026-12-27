import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2990's POS reads its products (GET /api/pos/v1/products, 2026-12-27): the feed's own key or nothing, one function of the database's,
// and an answer that says no more than that function did.

const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => db }))

import { GET } from './route'
import * as route from './route'

const KEY = 'f'.repeat(64)
const V = 'b'.repeat(32)
const ANSWER = { version: V, series: [], products: [{ modelId: 'm-1', spec: [{ name: 'Cover', text: 'From RM2,990' }], story: null }], gone: ['m-2'] }
let hash: { data: string | null; error: { message: string } | null }
let read: { data: unknown; error: { message: string } | null }
const ask = (headers: Record<string, string> = { 'x-sync-secret': KEY }, query = '') => GET(new Request(`https://erp.example/api/pos/v1/products${query}`, { headers }))

beforeEach(() => {
  vi.restoreAllMocks()
  hash = { data: createHash('sha256').update(KEY).digest('hex'), error: null }
  read = { data: ANSWER, error: null }
  db.rpc.mockReset().mockImplementation(async (name: string) => (name === 'pos_feed_key_hash' ? hash : read))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
const asked = () => db.rpc.mock.calls.filter(c => c[0] === 'pos_products_read').map(c => c[1])

describe('GET /api/pos/v1/products', () => {
  it('nobody without the feed’s key — none, another, a short one, one in the address — reads anything', async () => {
    for (const r of [ask({}), ask({ 'x-sync-secret': 'x'.repeat(64) }), ask({ 'x-sync-secret': 'short' }), ask({}, `?key=${KEY}`), ask({ cookie: `x-sync-secret=${KEY}` })]) expect((await r).status).toBe(401)
    expect(asked()).toEqual([])
  })
  it('while no key is set, or it cannot be read, nothing opens it', async () => {
    hash = { data: null, error: null }
    expect((await ask()).status).toBe(503)
    hash = { data: null, error: { message: 'down' } }
    expect((await ask()).status).toBe(503)
    expect(asked()).toEqual([])
  })
  it('the products, under their version, kept by nobody on the way', async () => {
    const r = await ask({ 'x-sync-secret': KEY, 'if-none-match': `"${'c'.repeat(32)}"` }, '?not=m-9')
    expect([r.status, r.headers.get('etag'), r.headers.get('cache-control')]).toEqual([200, `"${V}"`, 'no-store'])
    expect(await r.json()).toEqual({ ...ANSWER, mediaBase: 'https://cdn.houzsventure.com/product-stories' })
    expect(asked()).toEqual([{ p_have: 'c'.repeat(32), p_not: ['m-9'] }])
  })
  it('nothing newer: 304 and not a word; held off here: 503, the POS keeps what it has', async () => {
    read = { data: { version: V, same: true }, error: null }
    const same = await ask({ 'x-sync-secret': KEY, 'if-none-match': `"${V}"` })
    expect([same.status, same.headers.get('etag'), await same.text()]).toEqual([304, `"${V}"`, ''])
    read = { data: { off: true }, error: null }
    expect((await ask()).status).toBe(503)
  })
  it('a fault of the database’s is told to the log, never to whoever asks', async () => {
    read = { data: null, error: { message: 'relation "secret_table" does not exist' } }
    const r = await ask()
    expect([r.status, await r.json()]).toEqual([500, { error: 'the products could not be read' }])
  })
  it('reads, and takes nothing in', () => {
    expect(['POST', 'PUT', 'PATCH', 'DELETE'].filter(m => m in route)).toEqual([])
  })
})
