import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
import { PHOTOS_MAX, WAIT_MS, keepNotes, photosOf } from './chat-photos'

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 9]), HEIC = Uint8Array.from([0, 0, 0, 0x18, ...[...'ftypheic'].map(c => c.charCodeAt(0))])
const row = (id: number, more: object = {}) => ({ id, body: '[Photo]', path: `chat/a/${id}.jpg`, mime: 'image/jpeg', due: true, note: null, ...more })
const rpc = vi.fn(), download = vi.fn()
const db = { rpc, storage: { from: (b: string) => ({ download: (p: string) => download(b, p) }) } } as unknown as SupabaseClient
/** The clock as the test wants it: waiting only moves it. */
const clock = () => { let t = 0; const wait = vi.fn(async (ms: number) => { t += ms }); return { now: () => t, wait } }
const reads = (...l: unknown[][]) => l.forEach(data => rpc.mockResolvedValueOnce({ data, error: null }))
beforeEach(() => { rpc.mockReset(); download.mockReset().mockResolvedValue({ data: new Blob([JPEG]), error: null }); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('a real chat’s photos', () => {
  it('are the newest three; older ones are read from their notes', async () => {
    reads([row(1, { due: false, note: { shows: 'room', name: '', words: 'Beige.' } }), row(2, { due: false }), row(3), row(4), row(5), row(6), { ...row(7), body: '[Voice message]', mime: 'video/mp4' }, { ...row(8), body: '[File] plan.pdf', mime: 'application/pdf' }])
    const r = await photosOf(db, 'c1', clock())
    expect(r).toMatchObject({ ok: true, ids: [4, 5, 6], pictures: Array.from({ length: PHOTOS_MAX }, () => ({ mime: 'image/jpeg' })) })
    expect(r.ok && [...r.notes]).toEqual([[1, { shows: 'room', name: '', words: 'Beige.' }]])
    expect([rpc.mock.calls, download.mock.calls.map(c => c.join('/'))]).toEqual([[['lead_photos', { p_contact: 'c1' }]], ['lead-media/chat/a/4.jpg', 'lead-media/chat/a/5.jpg', 'lead-media/chat/a/6.jpg']])
  })
  it('one that our own greeting came after is looked at all the same, and an old one that was never stored is let go', async () => {
    reads([row(1, { due: false, path: null }), row(2, { due: false })])
    const c = clock()
    expect([await photosOf(db, 'c1', c), c.now()]).toMatchObject([{ ok: true, ids: [2] }, 0])
  })
  it('one with its note is not looked at again', async () => { reads([row(1, { note: { shows: 'ours', name: 'SELLAT', words: '' } })]); expect(await photosOf(db, 'c1', clock())).toMatchObject({ ok: true, ids: [], pictures: [] }); expect(download).not.toHaveBeenCalled() })
  it('not stored yet are waited for, and then a person takes over', async () => {
    const c = clock()
    reads([row(1, { path: null })], [row(1, { path: null })], [row(1)])
    expect([await photosOf(db, 'c1', c), c.now()]).toMatchObject([{ ok: true, ids: [1] }, 4000])
    rpc.mockReset().mockResolvedValue({ data: [row(1, { path: null })], error: null })
    const d = clock()
    expect([await photosOf(db, 'c1', d), d.now() <= WAIT_MS]).toEqual([{ ok: false, why: 'late' }, true])
  })
  it('of a kind Claude cannot open count as unclear, without asking it', async () => {
    reads([row(1), row(2)]); download.mockResolvedValueOnce({ data: new Blob([HEIC]), error: null })
    const r = await photosOf(db, 'c1', clock())
    expect([r.ok && r.ids, r.ok && r.notes.get(1)]).toEqual([[2], { shows: 'unclear', name: '', words: '' }])
  })
  it('a video, a file that is gone or a read that fails goes to a person', async () => {
    reads([row(1), { ...row(2), body: '[Video]', mime: 'video/mp4' }]); expect(await photosOf(db, 'c1', clock())).toEqual({ ok: false, why: 'video' })
    reads([row(1)]); download.mockResolvedValueOnce({ data: null, error: { message: 'gone' } }); expect(await photosOf(db, 'c1', clock())).toEqual({ ok: false, why: 'late' })
    rpc.mockResolvedValueOnce({ data: null, error: { code: '42501' } }); expect(await photosOf(db, 'c1', clock())).toEqual({ ok: false, why: 'late' })
  })
  it('what was seen is kept by its message, once; nothing seen, nothing written', async () => {
    rpc.mockResolvedValue({ data: 1, error: null })
    await keepNotes(db, 'c1', [4, 5], [{ shows: 'room', name: '', words: 'Beige.' }, { shows: 'payment', name: '', words: '' }], 'claude-opus-5-5')
    await keepNotes(db, 'c1', [], [], 'claude-opus-5-5')
    expect(rpc.mock.calls).toEqual([['lead_photos_seen', { p_contact: 'c1', p_rows: [{ id: 4, shows: 'room', name: '', words: 'Beige.' }, { id: 5, shows: 'payment', name: '', words: '' }], p_by: 'claude-opus-5-5' }]])
    rpc.mockResolvedValue({ data: null, error: { code: '08006' } }); await expect(keepNotes(db, 'c1', [4], [{ shows: 'room', name: '', words: '' }], 'm')).resolves.toBeUndefined()
  })
})
