import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2990's POS reads its products (GET /api/pos/v1/products, 2026-12-27): the feed's own key or nothing, one function of the database's,
// and an answer that says no more than that function did.

const db = vi.hoisted(() => ({ rpc: vi.fn() }))
const photos = vi.hoisted(() => vi.fn(async () => ({ made: 1, gone: 0 })))
const later = vi.hoisted(() => [] as (() => Promise<unknown>)[])
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => db }))
vi.mock('@/lib/marketing/story-copies', () => ({ syncProductPhotos: photos }))
vi.mock('next/server', async original => ({ ...(await original<typeof import('next/server')>()), after: (job: () => Promise<unknown>) => { later.push(job) } }))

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
  photos.mockClear()
  later.length = 0
  hash = { data: createHash('sha256').update(KEY).digest('hex'), error: null }
  read = { data: ANSWER, error: null }
  db.rpc.mockReset().mockImplementation(async (name: string) => (name === 'pos_feed_key_hash' ? hash : read))
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})
const asked = () => db.rpc.mock.calls.filter(c => c[0] === 'pos_products_asked').map(c => c[1])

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
    const r = await ask(undefined, `?have=${'c'.repeat(32)}&not=m-9`)
    expect([r.status, r.headers.get('etag'), r.headers.get('cache-control')]).toEqual([200, `"${V}"`, 'no-store'])
    expect(await r.json()).toEqual({ ...ANSWER, mediaBase: 'https://cdn.houzsventure.com/product-stories' })
    expect(asked()).toEqual([{ p_have: 'c'.repeat(32), p_not: ['m-9'], p_homes: false }])
  })
  it('which answer the POS has is said in the address: a tag does not get past Vercel’s door', async () => {
    await ask({ 'x-sync-secret': KEY, 'if-none-match': `"${V}"` })
    expect(asked()).toEqual([{ p_have: null, p_not: [], p_homes: false }])
  })
  it('a POS that can show a product by its homes alone says so', async () => {
    await ask(undefined, '?not=m-9&homes=1')
    expect(asked()).toEqual([{ p_have: null, p_not: ['m-9'], p_homes: true }])
  })
  it('nothing newer: 304 and not a word; held off here: 503, the POS keeps what it has', async () => {
    read = { data: { version: V, same: true }, error: null }
    const same = await ask(undefined, `?have=${V}`)
    expect([same.status, same.headers.get('etag'), await same.text()]).toEqual([304, `"${V}"`, ''])
    read = { data: { off: true }, error: null }
    expect((await ask()).status).toBe(503)
  })
  it('a fault of the database’s is told to the log, never to whoever asks', async () => {
    read = { data: null, error: { message: 'relation "secret_table" does not exist' } }
    const r = await ask()
    expect([r.status, await r.json()]).toEqual([500, { error: 'the products could not be read' }])
  })
  it('photos that want a public copy are copied once the answer has gone, and the POS hears nothing of it', async () => {
    read = { data: { ...ANSWER, copy: true }, error: null }
    const r = await ask()
    expect([Object.keys(await r.json()).sort(), photos.mock.calls.length]).toEqual([['gone', 'mediaBase', 'products', 'series', 'version'], 0])
    read = { data: { version: V, same: true, copy: true }, error: null }
    expect((await ask(undefined, `?have=${V}`)).status).toBe(304)
    for (const job of later) await job()
    expect(photos.mock.calls).toEqual([[db, null], [db, null]])
    read = { data: ANSWER, error: null }
    await ask()
    expect(later).toHaveLength(2)
  })
  it('reads, and takes nothing in', () => {
    expect(['POST', 'PUT', 'PATCH', 'DELETE'].filter(m => m in route)).toEqual([])
  })
})
