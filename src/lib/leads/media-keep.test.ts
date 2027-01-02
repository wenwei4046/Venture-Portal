import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
const { keepMedia, keptPath, metaCdnUrl } = await import('./media-keep')

const C = '11111111-2222-3333-4444-555555555555'

describe('every photo, video and file kept in lead-media (mig 20261028110000)', () => {
  it('names a kept file by its message, keeping a file’s own name', () => {
    expect(keptPath(C, 42, 'image/jpeg', '[Photo]')).toBe(`chat/${C}/meta-42-file.jpg`)
    expect(keptPath(C, 43, 'application/pdf', '[File] price/list.pdf')).toBe(`chat/${C}/meta-43-price_list.pdf`)
    expect(metaCdnUrl('https://scontent.xx.fbcdn.net/v/a.jpg')).toBeTruthy()
    expect(metaCdnUrl('https://example.com/a.jpg')).toBeNull()
  })

  it('copies what Meta still serves and tells the database; skips the rest', async () => {
    const upload = vi.fn(async () => ({ data: {}, error: null }))
    const rpc = vi.fn(async (fn: string) => fn === 'lead_media_to_keep'
      ? { data: [
        { id: 1, contactId: C, url: 'https://scontent.xx.fbcdn.net/v/a.jpg', body: '[Photo]' },
        { id: 2, contactId: C, url: 'https://scontent.xx.fbcdn.net/v/gone.jpg', body: '[Photo]' },
        { id: 3, contactId: C, url: 'https://evil.example.com/x.jpg', body: '[Photo]' },
      ], error: null }
      : { data: 1, error: null })
    const client = { rpc, storage: { from: () => ({ upload }) } } as unknown as SupabaseClient
    const fetchImpl = vi.fn(async (url: string) => url.includes('gone')
      ? new Response('', { status: 403 })
      : new Response(new Blob(['jpeg-bytes'], { type: 'image/jpeg' }), { headers: { 'content-type': 'image/jpeg' } })) as unknown as typeof fetch
    expect(await keepMedia(client, fetchImpl)).toBe(1)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(upload).toHaveBeenCalledWith(`chat/${C}/meta-1-file.jpg`, expect.any(Blob), { contentType: 'image/jpeg', upsert: false })
    expect(rpc).toHaveBeenLastCalledWith('lead_media_kept', { p_rows: [{ id: 1, path: `chat/${C}/meta-1-file.jpg`, mime: 'image/jpeg' }] })
  })

  // 2026-12-15: lead-media moved to R2 (2026-10-23), which refuses any upsert — every copy failed for seven weeks.
  it('copies into a bucket that never replaces a file, and takes a copy already there as kept', async () => {
    const upload = vi.fn(async (path: string, _b: Blob, o: { upsert?: boolean }) => o.upsert
      ? { data: null, error: { message: 'A file already there is never replaced — give the new one its own name.', status: 400 } }
      : path.includes('meta-2-') ? { data: null, error: { message: 'The resource already exists', status: 409 } } : { data: {}, error: null })
    const rpc = vi.fn(async (fn: string) => fn === 'lead_media_to_keep'
      ? { data: [1, 2].map(id => ({ id, contactId: C, url: `https://scontent.xx.fbcdn.net/v/${id}.jpg`, body: '[Photo]' })), error: null }
      : { data: 2, error: null })
    const client = { rpc, storage: { from: () => ({ upload }) } } as unknown as SupabaseClient
    const fetchImpl = vi.fn(async () => new Response(new Blob(['jpeg'], { type: 'image/jpeg' }), { headers: { 'content-type': 'image/jpeg' } })) as unknown as typeof fetch
    expect(await keepMedia(client, fetchImpl)).toBe(2)
    expect(rpc).toHaveBeenLastCalledWith('lead_media_kept', { p_rows: [1, 2].map(id => ({ id, path: `chat/${C}/meta-${id}-file.jpg`, mime: 'image/jpeg' })) })
  })

  // 2 January 2027: those seven weeks were in the log alone. An address Meta no longer serves is no fault of ours.
  it('tells whoever asks what would not list, copy or be noted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const no = { code: '42501', message: 'no' }
    const heard = async (o: { list?: unknown; up?: unknown; note?: unknown; status?: number; files?: number }) => {
      const wrong: unknown[] = []
      const client = {
        rpc: async (fn: string) => (fn === 'lead_media_to_keep' ? o.list ?? { data: Array.from({ length: o.files ?? 3 }, (_, id) => ({ id, contactId: C, url: `https://scontent.xx.fbcdn.net/v/${id}.jpg`, body: '[Photo]' })), error: null } : o.note ?? { data: 1, error: null }),
        storage: { from: () => ({ upload: async () => o.up ?? { data: {}, error: null } }) },
      } as unknown as SupabaseClient
      await keepMedia(client, (async () => new Response(new Blob(['jpeg'], { type: 'image/jpeg' }), { status: o.status ?? 200 })) as unknown as typeof fetch, e => wrong.push(e))
      return wrong
    }
    expect([await heard({}), await heard({ status: 403 })]).toEqual([[], []])
    expect(await heard({ list: { data: null, error: no } })).toEqual([no])
    const up = { data: null, error: { message: 'no', status: 400 } }
    expect(await heard({ up })).toEqual(['not-copied'])
    // One odd file, asked for again every five minutes, is not the copying.
    expect(await heard({ up, files: 2 })).toEqual([])
    expect(await heard({ note: { data: null, error: no } })).toEqual([no])
    vi.restoreAllMocks()
  })
})
