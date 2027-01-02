// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('server-only', () => ({}))
const scribe = vi.hoisted(() => ({ listen: vi.fn(), forget: vi.fn() }))
vi.mock('./scribe', () => ({ ...scribe, MODEL: 'scribe_v3' }))
const catalogue = vi.hoisted(() => ({ catalogueFor: vi.fn() }))
vi.mock('../lookups/read', () => catalogue)
const keep = vi.hoisted(() => ({ keepMedia: vi.fn(async () => 1) }))
vi.mock('../media-keep', () => keep)
import { hearVoices, keepAndHear } from './hear'

const row = (id: number, brandId = 'b1') => ({ id, path: `chat/c/meta-${id}-file.mp4`, mime: 'video/mp4', brandId })
const said = (text: string, over: object = {}) => ({ ok: true, words: [...text].map(c => ({ text: c, sure: 1 })), sure: 0.99, seconds: 3.6, usd: 0.0005, remoteId: null, ...over })
/** The database and the bucket, played. */
function db(asked: Array<{ rows?: unknown[]; left?: string[]; own?: string; places?: string[] } | { error: { code: string } }>, more: { missing?: boolean; doneFails?: number } = {}) {
  const done: Array<Record<string, unknown>> = [], order: string[] = []
  let fails = more.doneFails ?? 0
  const client = {
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      order.push(fn)
      if (fn === 'lead_voice_next') { const a = asked.shift() ?? { rows: [] }; return 'error' in a ? { data: null, error: a.error } : { data: { rows: [], left: [], own: '', places: [], ...a }, error: null } }
      if (fails-- > 0) return { data: null, error: { code: '57014' } }
      done.push(args); return { data: 1, error: null }
    }),
    storage: { from: () => ({ download: async () => (more.missing ? { data: null, error: { message: 'x' } } : { data: new Blob(['x'.repeat(5400)], { type: 'video/mp4' }), error: null }) }) },
  }
  return { client: client as unknown as SupabaseClient, done, order, rpc: client.rpc }
}
beforeEach(() => { vi.stubEnv('ELEVENLABS_API_KEY', 'k'); catalogue.catalogueFor.mockResolvedValue({ ok: true, cat: { products: [{ name: 'TAMMAN', kind: 'SOFA', code: null, on: true }, { name: 'ARIA', kind: 'BEDFRAME', code: null, on: true }] } }); scribe.forget.mockResolvedValue(true); scribe.listen.mockResolvedValue(said('Taman sofa')) })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); scribe.listen.mockReset(); scribe.forget.mockReset(); catalogue.catalogueFor.mockReset() })

describe('the voices that wait', () => {
  it('without a key nothing is asked, not even the database', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', ' ')
    const d = db([{ rows: [row(1)] }])
    expect(await hearVoices(d.client, Date.now() + 1000)).toBe(0)
    expect(d.rpc).not.toHaveBeenCalled()
  })
  it('each is listened to with its brand’s words and kept with what it cost, our names put right, until none waits', async () => {
    const d = db([{ rows: [row(1), row(2)], own: 'PJ', places: ['Kelana Jaya'] }, { rows: [row(3)] }])
    expect(await hearVoices(d.client, Date.now() + 5000)).toBe(3)
    expect(scribe.listen).toHaveBeenCalledTimes(3)
    const [, name, words, key] = scribe.listen.mock.calls[0]
    expect([name, key]).toEqual(['voice.mp4', 'k'])
    expect(words).toEqual(expect.arrayContaining(['PJ', 'Kelana Jaya', 'ARIA']))
    expect(words).not.toContain('TAMMAN')
    expect(d.done[0]).toEqual({ p_rows: [1, 2].map(id => ({ id, label: 'ok', words: 'TAMMAN sofa', seconds: 3.6, usd: 0.0005, by: 'scribe_v3', remoteId: null })), p_gone: [], p_trouble: '' })
    expect(catalogue.catalogueFor).toHaveBeenCalledTimes(1)
  })
  it('stops at its time', async () => {
    const d = db([{ rows: [row(1)] }, { rows: [row(2)] }])
    expect(await hearVoices(d.client, Date.now() - 1)).toBe(1)
  })
  it('what ElevenLabs could not delete the last time is deleted now; what it still cannot, later', async () => {
    scribe.forget.mockImplementation(async (id: string) => id === 'a')
    const d = db([{ left: ['a', 'b'] }])
    await hearVoices(d.client, Date.now() + 1000)
    expect(d.done).toEqual([{ p_rows: [], p_gone: ['a'], p_trouble: null }])
    expect(scribe.listen).not.toHaveBeenCalled()
  })
  it('with nothing to do, nothing is written', async () => {
    const d = db([{}])
    expect(await hearVoices(d.client, Date.now() + 1000)).toBe(0)
    expect(d.order).toEqual(['lead_voice_next'])
  })
  it('one taken for Korean is listened to once more, told it is Chinese; both are paid for', async () => {
    scribe.listen.mockResolvedValueOnce(said('소파')).mockResolvedValueOnce(said('蓝色的沙发', { usd: 0.0006 }))
    const d = db([{ rows: [row(1)] }])
    await hearVoices(d.client, Date.now() - 1)
    expect(scribe.listen.mock.calls[1][4]).toBe('zho')
    expect(d.done[0].p_rows).toMatchObject([{ label: 'ok', words: '蓝色的沙发', usd: 0.0011 }])
  })
  it('…but not while ElevenLabs still has the first: no id is ever lost', async () => {
    scribe.listen.mockResolvedValueOnce(said('소파', { remoteId: 'tr_1' }))
    const d = db([{ rows: [row(1)] }])
    await hearVoices(d.client, Date.now() - 1)
    expect(scribe.listen).toHaveBeenCalledTimes(1)
    expect(d.done[0].p_rows).toMatchObject([{ label: 'unclear', remoteId: 'tr_1' }])
  })
  it('silence is no words; a cost it did not say is worked out from the seconds', async () => {
    scribe.listen.mockResolvedValue(said('…', { seconds: 36, usd: null }))
    const d = db([{ rows: [row(1)] }])
    await hearVoices(d.client, Date.now() - 1)
    expect(d.done[0].p_rows).toMatchObject([{ label: 'empty', words: '', usd: 0.0025 }])
  })
  it.each([['key', 'later', 'key'], ['credits', 'later', 'credits'], ['down', 'later', 'down'], ['late', 'failed', 'down'], ['voice', 'failed', '']] as const)('refused for “%s”: %s, and Settings says “%s”', async (why, label, trouble) => {
    scribe.listen.mockResolvedValue({ ok: false, why })
    const d = db([{ rows: [row(1)] }, {}])
    await hearVoices(d.client, Date.now() + 5000)
    expect(d.done[0]).toMatchObject({ p_rows: [{ id: 1, label }], p_trouble: trouble })
    // 5,400 bytes are 3.6 seconds at most.
    expect((d.done[0].p_rows as Array<{ usd: number }>)[0].usd).toBe(why === 'late' ? 0.00025 : 0)
    // Nothing more is sent to somebody who takes none.
    expect(d.order.filter(x => x === 'lead_voice_next').length).toBe(trouble ? 1 : 2)
  })
  it('a file that is not there fails alone', async () => {
    const d = db([{ rows: [row(1)] }], { missing: true })
    await hearVoices(d.client, Date.now() - 1)
    expect(d.done[0].p_rows).toEqual([{ id: 1, label: 'failed' }])
    expect(scribe.listen).not.toHaveBeenCalled()
  })
  it('what was heard is handed to the database twice before it is given up', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const d = db([{ rows: [row(1)] }], { doneFails: 1 })
    await hearVoices(d.client, Date.now() - 1)
    expect(d.done.length).toBe(1)
  })
  it('a brand with no product list has the trade’s words all the same', async () => {
    catalogue.catalogueFor.mockResolvedValue({ ok: false, code: '' })
    const d = db([{ rows: [row(1)] }])
    await hearVoices(d.client, Date.now() - 1)
    expect(scribe.listen.mock.calls[0][2]).toContain('half leather')
  })
  it('a failure of the database is said without a word of the chat', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await hearVoices(db([{ error: { code: '57014' } }]).client, Date.now() + 1000)).toBe(0)
    expect(log).toHaveBeenCalledWith('lead_voice_next failed:', '57014')
  })
  it('System Health is told what stops them all; one voice nobody can read, or one thing to delete of two, is no such thing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const heard = async (d: ReturnType<typeof db>) => { const codes: unknown[] = []; await hearVoices(d.client, Date.now() - 1, fetch, e => codes.push(e)); return codes }
    expect(await heard(db([{ rows: [row(1)] }]))).toEqual([])
    for (const [why, code] of [['key', 'key-refused'], ['credits', 'no-credit'], ['down', 'down'], ['late', 'down']]) {
      scribe.listen.mockResolvedValueOnce({ ok: false, why })
      expect(await heard(db([{ rows: [row(1)] }]))).toEqual([code])
    }
    scribe.listen.mockResolvedValueOnce({ ok: false, why: 'voice' })
    expect(await heard(db([{ rows: [row(1)] }]))).toEqual([])
    scribe.forget.mockResolvedValueOnce(true).mockResolvedValue(false)
    expect(await heard(db([{ left: ['a', 'b'] }]))).toEqual([])
    expect(await heard(db([{ left: ['b'] }]))).toEqual(['not-deleted'])
    expect(await heard(db([{ error: { code: '42501' } }]))).toEqual([{ code: '42501' }])
    expect(await heard(db([{ rows: [row(1)] }], { doneFails: 1 }))).toEqual([])
    expect(await heard(db([{ rows: [row(1)] }], { doneFails: 2 }))).toEqual([{ code: '57014' }])
    vi.stubEnv('ELEVENLABS_API_KEY', '')
    expect(await heard(db([]))).toEqual(['not-set'])
  })
  it('after a delivery: its files first, then its voices', async () => {
    const d = db([{ rows: [row(1)] }])
    await keepAndHear(d.client)
    expect(keep.keepMedia).toHaveBeenCalledWith(d.client)
    expect(d.done.length).toBe(1)
  })
})
