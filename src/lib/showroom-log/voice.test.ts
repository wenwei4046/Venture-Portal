import { beforeEach, describe, expect, it, vi } from 'vitest'

// Why, said aloud: what is sound, and what the link's two calls let through (2027-01-01, mig 20270102180000 — the owner: "没有登入的人拿不到任何录音"; "限制 file 的
// 大小和种类"). Whose visit it is, how many an hour and who listens are the database's: tests/member-sql/validate-showroom-visit-link.mjs.
const db = vi.hoisted(() => ({ rpc: vi.fn(), prepareUpload: vi.fn(), r2Get: vi.fn() }))
vi.mock('./session', () => ({ logToken: async () => 'tok' }))
vi.mock('@/lib/guest/client', () => ({ guestClient: () => ({ rpc: db.rpc }) }))
vi.mock('@/lib/storage/server', () => ({ prepareUpload: db.prepareUpload }))
vi.mock('@/lib/storage/r2', () => ({ r2Get: db.r2Get, r2Location: (b: string, n: string) => `${b}/${n}` }))
import { logVoiceAsk, logVoiceKept } from './actions'
import { isSound, VOICE_BYTES } from './voice'

const bytes = (...b: (number | string)[]) => new Uint8Array(b.flatMap(x => (typeof x === 'string' ? [...x].map(c => c.charCodeAt(0)) : [x])))
const MP4 = bytes(0, 0, 0, 28, 'ftypisom'), ID = '0b5f6a1e-4c1d-4f3a-9a77-2f1d0c3b4e5a', PATH = `${ID}.m4a`
const visit = { id: ID, whys: [{ status: 'follow_up', picks: [], said: '', voice: 18 }] }
const take = { type: 'audio/mp4', size: 300_000, seconds: 18.4 }

describe('sound, by how it begins', () => {
  it('knows the four a phone makes', () => {
    expect([MP4, bytes(0x1a, 0x45, 0xdf, 0xa3, 1), bytes('OggS', 0), bytes(0xff, 0xf1, 0x50), bytes(0xff, 0xf9, 0x50)].map(isSound)).toEqual([true, true, true, true, true])
  })
  it('takes nothing else for it', () => {
    expect([bytes('%PDF-1.7 ....'), bytes('<!doctype html>'), bytes(0x89, 'PNG', 13, 10, 26, 10), bytes(0xff, 0xd8, 0xff, 0xe0), bytes('PK', 3, 4), bytes('MZ'), new Uint8Array()].map(isSound)).toEqual(Array(7).fill(false))
  })
})

describe('the link’s two calls', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    db.prepareUpload.mockResolvedValue({ ok: true, backend: 'r2', id: 'f', url: 'https://r2/put', headers: { 'content-type': 'audio/mp4' }, publicUrl: null })
    db.r2Get.mockResolvedValue(new Response(MP4))
  })
  it('hands the page one place for that one file', async () => {
    db.rpc.mockResolvedValue({ data: { path: PATH }, error: null })
    expect(await logVoiceAsk('2990pj', ID, 'follow_up', take)).toEqual({ ok: true, put: { path: PATH, url: 'https://r2/put', headers: { 'content-type': 'audio/mp4' } } })
    expect(db.rpc).toHaveBeenCalledWith('showroom_log_voice_ask', { p_code: '2990pj', p_token: 'tok', p_visit: ID, p_status: 'follow_up', p_kind: 'm4a', p_seconds: 18 })
    expect(db.prepareUpload).toHaveBeenCalledWith(expect.anything(), 'showroom-voice', { path: PATH, size: 300_000, contentType: 'audio/mp4' })
  })
  it('asks the database for nothing that is no recording', async () => {
    for (const no of [{ ...take, type: 'text/html' }, { ...take, type: 'video/mp4' }, { ...take, size: 0 }, { ...take, size: VOICE_BYTES + 1 }, { ...take, size: NaN }]) expect(await logVoiceAsk('2990pj', ID, 'follow_up', no)).toEqual({ ok: false, reason: '' })
    expect(await logVoiceAsk('../x', ID, 'follow_up', take)).toEqual({ ok: false, reason: 'This link is closed.' })
    expect(db.rpc).not.toHaveBeenCalled()
  })
  it('says what the database says, and no more', async () => {
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'Too many recordings just now. Try again later.' } })
    expect(await logVoiceAsk('2990pj', ID, 'follow_up', take)).toEqual({ ok: false, reason: 'Too many recordings just now. Try again later.' })
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "x"' } })
    expect(await logVoiceAsk('2990pj', ID, 'follow_up', take)).toEqual({ ok: false, reason: '' })
  })
  it('finds one that is there already, and sends it no second time', async () => {
    db.rpc.mockResolvedValue({ data: { visit }, error: null })
    expect(await logVoiceAsk('2990pj', ID, 'follow_up', take)).toMatchObject({ ok: true, visit: { id: ID, whys: [{ voice: 18 }] } })
    expect(db.prepareUpload).not.toHaveBeenCalled()
  })
  it('keeps it once it has arrived and is sound', async () => {
    db.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: visit, error: null })
    expect(await logVoiceKept('2990pj', PATH)).toMatchObject({ ok: true, visit: { id: ID } })
    expect(db.r2Get).toHaveBeenCalledWith(`showroom-voice/${PATH}`, 'bytes=0-15')
    expect(db.rpc.mock.calls.map(c => c[0])).toEqual(['showroom_voice_awaited', 'showroom_log_voice_kept'])
  })
  it('keeps nothing that is no sound, or never came', async () => {
    for (const no of [() => Promise.resolve(new Response('<!doctype html>')), () => Promise.resolve(new Response('', { status: 404 })), () => Promise.reject(new Error('down'))]) {
      db.rpc.mockReset().mockResolvedValue({ data: true, error: null })
      db.r2Get.mockImplementationOnce(no)
      expect(await logVoiceKept('2990pj', PATH)).toEqual({ ok: false, reason: '' })
      expect(db.rpc).toHaveBeenCalledTimes(1)
    }
  })
  it('asks the file store for nothing the database has not given', async () => {
    db.rpc.mockResolvedValue({ data: false, error: null })
    expect(await logVoiceKept('2990pj', PATH)).toEqual({ ok: false, reason: '' })
    expect((await logVoiceKept('2990pj', '../hr-documents/x.pdf')).ok).toBe(false)
    expect([db.r2Get.mock.calls.length, db.rpc.mock.calls.length]).toEqual([0, 1])
  })
})
