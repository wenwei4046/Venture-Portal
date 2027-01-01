import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Houzs ERP sends the photos of a delivery (contract §16, 2027-01-01): its key or nothing, the text first, then each photo that is wanted — its bytes, whatever they are
// called. What stands in the database is validate-marketing-delivery-photos.mjs's; here it answers what it is told to. Every photo is a few made-up bytes.

const db = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn(async () => ({ error: null })), upload: vi.fn(), remove: vi.fn(async () => ({ data: [], error: null })) }))
const pasted = vi.hoisted(() => vi.fn(async (): Promise<string | null> => null))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({ rpc: db.rpc, from: () => ({ insert: db.insert }), storage: { from: (b: string) => ({ upload: (...a: unknown[]) => db.upload(b, ...a), remove: db.remove }) } }) }))
vi.mock('@/lib/erp-sync/feed-secret', () => ({ storedFeedSecret: pasted }))

import { GET, POST } from './route'
import { PUT } from './[photoId]/route'
import * as text from './route'
import * as photo from './[photoId]/route'

const KEY = 'k'.repeat(40)
const ID = 'photo-0001'
const DELIVERY = { deliveryId: 'do-1', doNo: '2990-DO-TEST-1', state: 'delivered', deliveredAt: '2026-12-12', town: 'Subang Jaya', homeType: 'Condo', photos: [{ photoId: ID, n: 1, mime: 'image/webp', bytes: 9 }], sofas: [] }
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const at = 'https://erp.example/api/erp/v1/delivery-photos'
const tell = (body: unknown, headers: Record<string, string> = { 'x-sync-secret': KEY }) => POST(new Request(at, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }))
const batch = (over = {}) => ({ companyId: 2, snapshotAt: '2026-12-12T08:00:00Z', deliveries: [{ ...DELIVERY, ...over }] })
const put = (bytes: Uint8Array = JPG, id = ID, headers: Record<string, string> = { 'x-sync-secret': KEY }) =>
  PUT(new Request(`${at}/${id}`, { method: 'PUT', headers, body: bytes as unknown as BodyInit }), { params: Promise.resolve({ photoId: id }) })
/** What the database says each time it is asked, in order. */
let says: unknown[]
const log = () => db.insert.mock.calls.map(c => { const r = (c as unknown as [{ doc_no: string; status: string; message: string }])[0]; return `${r.doc_no} ${r.status}: ${r.message}` })

beforeEach(() => {
  process.env.ERP_SYNC_SECRET = KEY
  pasted.mockResolvedValue(null)
  says = []
  db.rpc.mockReset().mockImplementation(async () => { const v = says.shift(); return v instanceof Error ? { data: null, error: { message: v.message } } : { data: v, error: null } })
  db.insert.mockClear()
  db.remove.mockClear()
  db.upload.mockReset().mockResolvedValue({ data: {}, error: null })
})

describe('whose key', () => {
  it('none, another, a short one or one in the address opens neither; without one set both are shut', async () => {
    for (const h of [{}, { 'x-sync-secret': 'x'.repeat(40) }, { 'x-sync-secret': 'short' }] as Record<string, string>[]) {
      expect([(await tell(batch(), h)).status, (await put(JPG, ID, h)).status]).toEqual([401, 401])
    }
    process.env.ERP_SYNC_SECRET = ''
    expect([(await tell(batch())).status, (await put()).status]).toEqual([503, 503])
    expect([db.rpc.mock.calls.length, db.insert.mock.calls.length, db.upload.mock.calls.length]).toEqual([0, 0, 0])
  })
  it('the one pasted on the portal opens them too', async () => {
    process.env.ERP_SYNC_SECRET = ''
    pasted.mockResolvedValue(KEY)
    says = [{ want: [], stale: 0 }]
    expect((await tell(batch())).status).toBe(200)
  })
})

describe('POST: which photos there are', () => {
  it('answers which are wanted, and no more than that', async () => {
    says = [{ want: [ID], stale: 0 }]
    const r = await tell(batch({ customerName: 'SECRET' }))
    expect([r.status, await r.json()]).toEqual([200, { want: [ID] }])
    expect(db.rpc.mock.calls[0][0]).toBe('ingest_erp_delivery_photos')
    expect(JSON.stringify(db.rpc.mock.calls[0][1])).not.toContain('SECRET')
    expect(log()).toEqual(['delivery-photos applied: 1 delivery, 1 photos wanted'])
    // The log is read on another tab: by its id alone.
    expect(JSON.stringify(db.insert.mock.calls)).not.toMatch(/Subang|2990-DO/)
  })
  it('one read earlier than what is held is a 200 like any other, or it would be sent for ever', async () => {
    says = [{ want: [], stale: 1 }]
    expect((await tell(batch())).status).toBe(200)
    expect(log()).toEqual(['delivery-photos stale: 1 delivery, 0 photos wanted — 1 read before the one held, left as they were'])
  })
  it('what cannot be read is refused with its reason and reaches nothing; a fault of the database’s is a 500', async () => {
    expect((await tell('{')).status).toBe(400)
    const r = await tell(batch({ photos: undefined }))
    expect([r.status, await r.json(), db.rpc.mock.calls.length]).toEqual([422, { error: '2990-DO-TEST-1: photos and sofas must be lists' }, 0])
    says = [new Error('down')]
    expect((await tell(batch())).status).toBe(500)
    expect(log()).toEqual(['delivery-photos rejected: 2990-DO-TEST-1: photos and sofas must be lists', 'delivery-photos error: down'])
  })
  it('is no address to look at', async () => {
    expect((await GET()).status).toBe(405)
    expect(['PUT', 'PATCH', 'DELETE'].filter(x => x in text)).toEqual([])
    expect(['GET', 'POST', 'PATCH', 'DELETE'].filter(x => x in photo)).toEqual([])
  })
})

describe('PUT: one photo', () => {
  const PATH = `delivery/${ID}/photo.jpg`
  it('is kept in the private bucket, under what its bytes are', async () => {
    says = ['want', 'kept']
    const r = await put(JPG, ID, { 'x-sync-secret': KEY, 'content-type': 'image/webp' })
    expect([r.status, await r.json()]).toEqual([200, { ok: true }])
    expect(db.upload.mock.calls.map(c => [c[0], c[1], (c[2] as Uint8Array).byteLength, c[3]])).toEqual([['marketing', PATH, 7, { contentType: 'image/jpeg' }]])
    expect(db.rpc.mock.calls.map(c => c[1])).toEqual([{ p_photo: ID }, { p_photo: ID, p_path: PATH }])
  })
  it('here already 200, not known 404, taken off 410: nothing is put anywhere', async () => {
    for (const [is, http] of [['here', 200], ['unknown', 404], ['off', 410]] as const) {
      says = [is]
      expect((await put()).status).toBe(http)
    }
    expect((await put(JPG, '../x')).status).toBe(404)
    expect([db.upload.mock.calls.length, db.rpc.mock.calls.length]).toEqual([0, 3])
  })
  it('over 4 MB is 413 and no photo is 415, whatever it is called', async () => {
    const big = new Uint8Array(4 * 1024 * 1024 + 1)
    big.set(JPG)
    says = ['want', 'want', 'want']
    expect((await put(big)).status).toBe(413)
    expect((await put(new TextEncoder().encode('<svg onload=alert(1)>'), ID, { 'x-sync-secret': KEY, 'content-type': 'image/png' })).status).toBe(415)
    expect((await put(new Uint8Array())).status).toBe(415)
    expect(db.upload).not.toHaveBeenCalled()
    says = ['want', 'kept']
    expect((await put(big.slice(0, 4 * 1024 * 1024))).status).toBe(200)
  })
  it('left by a try that stopped half way, it is put in its place again; put there this very moment by another, it stays', async () => {
    const there = { data: null, error: { name: 'StorageError', message: 'The resource already exists', status: 409 } }
    db.upload.mockResolvedValueOnce(there)
    says = ['want', 'want', 'kept']
    expect([(await put()).status, db.remove.mock.calls, db.upload.mock.calls.length]).toEqual([200, [[[PATH]]], 2])
    db.remove.mockClear()
    db.upload.mockResolvedValueOnce(there)
    says = ['want', 'here']
    expect([(await put()).status, db.remove.mock.calls]).toEqual([200, []])
  })
  it('taken off while it was on its way: 410, and its file goes again', async () => {
    says = ['want', 'off']
    expect([(await put()).status, db.remove.mock.calls]).toEqual([410, [[[PATH]]]])
  })
  it('a file store that does not answer is 503, a database that does not 500: it is sent again', async () => {
    db.upload.mockResolvedValue({ data: null, error: { name: 'StorageError', message: 'The file could not be stored. Please try again.', status: 502 } })
    says = ['want']
    expect((await put()).status).toBe(503)
    db.upload.mockResolvedValue({ data: {}, error: null })
    for (const s of [[new Error('down')], ['want', new Error('down')]]) { says = s; expect((await put()).status).toBe(500) }
  })
})
