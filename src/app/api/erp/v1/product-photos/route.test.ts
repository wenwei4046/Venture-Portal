import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Houzs ERP asks which photo each of 2990's products has in its POS, and fetches those it does not have (contract §17, 2027-01-02): its key or nothing, and no file of Marketing's
// but those. Which they are is the database's (validate-marketing-pos-photo.mjs). Every photo is a few made-up bytes.

const db = vi.hoisted(() => ({ rpc: vi.fn(), download: vi.fn(), from: vi.fn() }))
const pasted = vi.hoisted(() => vi.fn(async (): Promise<string | null> => null))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({ rpc: db.rpc, from: db.from, storage: { from: (b: string) => ({ download: (p: string) => db.download(b, p) }) } }) }))
vi.mock('@/lib/erp-sync/feed-secret', () => ({ storedFeedSecret: pasted }))

import { GET as list } from './route'
import { GET as photo } from './[photoId]/route'
import * as all from './route'
import * as one from './[photoId]/route'

const KEY = 'k'.repeat(40), V = 'b'.repeat(32)
const ID = '22222222-2222-4222-8222-222222222222', MODEL = '11111111-1111-4111-8111-111111111111'
const at = 'https://erp.example/api/erp/v1/product-photos'
const ask = (q = '', headers: Record<string, string> = { 'x-sync-secret': KEY }) => list(new Request(`${at}${q}`, { headers }))
const fetchOne = (id = ID, headers: Record<string, string> = { 'x-sync-secret': KEY }) => photo(new Request(`${at}/${id}`, { headers }), { params: Promise.resolve({ photoId: id }) })
const says = (data: unknown, error: { message: string } | null = null) => db.rpc.mockResolvedValue({ data, error })

beforeEach(() => {
  process.env.ERP_SYNC_SECRET = KEY
  pasted.mockResolvedValue(null)
  db.rpc.mockReset()
  db.download.mockReset().mockResolvedValue({ data: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2])], { type: 'image/jpeg' }), error: null })
  db.from.mockReset()
  vi.spyOn(console, 'error').mockReset().mockImplementation(() => undefined)
})

describe('whose key', () => {
  it('none, another, a short one or one in the address opens neither; without one set both are shut; the one pasted on the portal opens them', async () => {
    for (const h of [{}, { 'x-sync-secret': 'x'.repeat(40) }, { 'x-sync-secret': 'short' }, { cookie: `x-sync-secret=${KEY}` }] as Record<string, string>[]) {
      expect([(await ask(`?key=${KEY}`, h)).status, (await fetchOne(ID, h)).status]).toEqual([401, 401])
    }
    process.env.ERP_SYNC_SECRET = ''
    expect([(await ask()).status, (await fetchOne()).status, db.rpc.mock.calls.length]).toEqual([503, 503, 0])
    pasted.mockResolvedValue(KEY)
    says({ version: V, same: true })
    expect((await ask()).status).toBe(200)
  })
})

describe('GET: which photos there are', () => {
  it('the whole list, kept by nobody on the way; which one the ERP has, and what it could not put in, goes to the database', async () => {
    says({ version: V, photos: [{ modelId: MODEL, photoId: ID, mime: 'image/jpeg', bytes: 5 }] })
    const r = await ask(`?have=${'c'.repeat(32)}&not=m-9`)
    expect([r.status, r.headers.get('cache-control'), await r.json()]).toEqual([200, 'no-store', { version: V, photos: [{ modelId: MODEL, photoId: ID, mime: 'image/jpeg', bytes: 5 }] }])
    expect(db.rpc.mock.calls).toEqual([['erp_pos_photos_asked', { p_have: 'c'.repeat(32), p_not: ['m-9'] }]])
  })
  it('nothing newer, and held off: the ERP keeps what it has', async () => {
    says({ version: V, same: true })
    expect(await (await ask(`?have=${V}`)).json()).toEqual({ version: V, same: true })
    says({ off: true })
    expect((await ask()).status).toBe(503)
  })
  it('a fault is told to the log, never to whoever asks', async () => {
    says(null, { message: 'relation "secret" does not exist' })
    const r = await ask()
    expect([r.status, await r.json()]).toEqual([500, { error: 'the product photos could not be read' }])
  })
})

describe('GET …/<photoId>: one of them', () => {
  it('its bytes, as what it is', async () => {
    says({ path: `product/${ID}/front.jpg`, mime: 'image/jpeg' })
    const r = await fetchOne()
    expect([r.status, r.headers.get('content-type'), r.headers.get('content-length'), r.headers.get('cache-control')]).toEqual([200, 'image/jpeg', '5', 'no-store'])
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 1, 2])
    expect([db.rpc.mock.calls, db.download.mock.calls]).toEqual([[['erp_pos_photo_file', { p_photo: ID }]], [['marketing', `product/${ID}/front.jpg`]]])
  })
  it('one no product has, or that is no id, is not there: no file is looked for', async () => {
    says(null)
    expect([(await fetchOne()).status, (await fetchOne('../library/x.jpg')).status, db.rpc.mock.calls.length, db.download.mock.calls.length]).toEqual([404, 404, 1, 0])
  })
  it('one that could not be read is asked for again: never an empty photo', async () => {
    says({ path: 'product/x/front.jpg', mime: 'image/jpeg' })
    db.download.mockResolvedValue({ data: null, error: { message: 'R2 down' } })
    const r = await fetchOne()
    expect([r.status, await r.json()]).toEqual([500, { error: 'the photo could not be read' }])
    says(null, { message: 'down' })
    expect((await fetchOne()).status).toBe(500)
  })
})

it('both read, and take nothing in', () => {
  for (const route of [all, one]) expect(['POST', 'PUT', 'PATCH', 'DELETE'].filter(m => m in route)).toEqual([])
  expect(db.from).not.toHaveBeenCalled()
})
