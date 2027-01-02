// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { forget, listen } from './scribe'

vi.mock('server-only', () => ({}))
const file = new Blob(['x'], { type: 'video/mp4' })
const heard = (over: object = {}) => ({ language_probability: 0.9, transcription_id: 'tr_1', audio_duration_secs: 4.2, text: 'hi', words: [{ text: 'hi', type: 'word', logprob: 0 }, { text: ' ', type: 'spacing', logprob: 0 }, { text: '(laughs)', type: 'audio_event' }, { text: 'there', type: 'word', logprob: Math.log(0.3) }], ...over })
/** ElevenLabs played: each call kept, answered in turn. */
function server(...answers: Array<Response | Error>) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const fetchImpl = (async (url: string, init: RequestInit) => { calls.push({ url, init }); const a = answers.shift(); if (!a) throw new Error('not expected'); if (a instanceof Error) throw a; return a }) as unknown as typeof fetch
  return { calls, fetchImpl }
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers })
const late = () => Object.assign(new Error('timed out'), { name: 'TimeoutError' })
afterEach(() => vi.restoreAllMocks())

describe('one recording through ElevenLabs', () => {
  it('sends the file, the words to listen for and the key; hands back what was heard and how sure it was; deletes it at once', async () => {
    const s = server(json(heard(), 200, { 'fiat-cost-before-overages': '0.0012' }), json({}))
    const got = await listen(file, 'voice.mp4', ['PJ', 'half leather'], 'k', undefined, s.fetchImpl)
    expect(got).toMatchObject({ ok: true, sure: 0.9, seconds: 4.2, usd: 0.0012, remoteId: null })
    expect(got.ok && got.words.map(w => [w.text, Number(w.sure.toFixed(2))])).toEqual([['hi', 1], [' ', 1], ['there', 0.3]])
    const form = s.calls[0].init.body as FormData
    expect([form.get('model_id'), form.getAll('keyterms'), form.get('numbers_format'), form.get('language_code')]).toEqual(['scribe_v3', ['PJ', 'half leather'], 'digits', null])
    expect((form.get('file') as File).name).toBe('voice.mp4')
    expect(s.calls[0].init.headers).toEqual({ 'xi-api-key': 'k' })
    expect([s.calls[1].url, s.calls[1].init.method]).toEqual(['https://api.elevenlabs.io/v1/speech-to-text/transcripts/tr_1', 'DELETE'])
    expect(s.calls.length).toBe(2)
  })
  it('told the language, it says the others too: ElevenLabs refuses them alone', async () => {
    const s = server(json(heard()), json({}))
    await listen(file, 'v', [], 'k', 'zho', s.fetchImpl)
    const form = s.calls[0].init.body as FormData
    expect([form.get('language_code'), form.getAll('secondary_language_codes')]).toEqual(['zho', ['eng', 'msa', 'yue']])
  })
  it('one it could not delete is handed back, to be deleted later', async () => {
    const s = server(json(heard()), json({}, 500), new Error('gone away'))
    expect(await listen(file, 'v', [], 'k', undefined, s.fetchImpl)).toMatchObject({ ok: true, remoteId: 'tr_1', usd: null })
  })
  it.each([
    [json({ detail: { status: 'invalid_audio' } }, 400), 'voice'], [json({}, 422), 'voice'], [json({ detail: { status: 'invalid_api_key' } }, 401), 'key'], [json({ detail: { status: 'quota_exceeded' } }, 401), 'credits'],
    [json({}, 402), 'credits'], [json({}, 429), 'down'], [json({}, 503), 'down'],
  ] as const)('a refusal is known for what it is', async (answer, why) => expect(await listen(file, 'v', [], 'k', undefined, server(answer).fetchImpl)).toEqual({ ok: false, why }))
  it('no answer, and nobody there, are two things; neither says in the log what was sent', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    expect(await listen(file, 'secret-name.mp4', ['secret'], 'k', undefined, server(late()).fetchImpl)).toEqual({ ok: false, why: 'late' })
    expect(await listen(file, 'secret-name.mp4', ['secret'], 'k', undefined, server(new Error('ECONNRESET')).fetchImpl)).toEqual({ ok: false, why: 'down' })
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret/)
    expect(log).toHaveBeenCalledTimes(2)
  })
})
describe('deleting there', () => {
  it('gone is gone, whoever did it; asked twice, then later', async () => {
    expect(await forget('a', 'k', server(json({}, 404)).fetchImpl)).toBe(true)
    expect(await forget('a', 'k', server(json({}, 500), json({})).fetchImpl)).toBe(true)
    expect(await forget('a', 'k', server(json({}, 500), json({}, 500)).fetchImpl)).toBe(false)
  })
})
