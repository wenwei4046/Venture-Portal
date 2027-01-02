import 'server-only'
import type { Spoken } from './words'

/**
 * ElevenLabs Scribe v3 (2027-01-02, the user: "公司已经选好"): one recording in, its words back, and both deleted there at once ("转完马上在 ElevenLabs
 * 删掉录音和文字"). The key is `ELEVENLABS_API_KEY`, on the server alone. Nothing of what was said, and no id, is ever logged.
 *
 * Deleted means gone from their product at once; their backups keep it for up to 30 days, and only an enterprise contract keeps nothing (told to the
 * user). There is no list of what is there: a voice whose answer never came cannot be looked for, so it is waited for long and said in the log.
 */
const BASE = 'https://api.elevenlabs.io/v1/speech-to-text'
export const MODEL = 'scribe_v3'
const WAIT_MS = 30_000

/** `voice`: this recording cannot be read. `late`: no answer came. The others are not its fault: the key, the credits, ElevenLabs itself. */
export type Refused = 'voice' | 'late' | 'key' | 'credits' | 'down'
export type Listened =
  | { ok: true; words: Spoken[]; /** How sure it was of the language, 0 to 1. */ sure: number; seconds: number; usd: number | null; /** Still there: to be deleted. */ remoteId: string | null }
  | { ok: false; why: Refused }

interface Answer { language_probability?: number; transcription_id?: string; audio_duration_secs?: number; words?: Array<{ text?: string; type?: string; logprob?: number }>; text?: string }

/** Why it was refused, by ElevenLabs' own answer: credits used up come as a 401 too. */
async function whyNot(res: Response): Promise<Refused> {
  const said = await res.text().catch(() => '')
  if (/quota|credit|payment|billing/i.test(said) || res.status === 402) return 'credits'
  if (res.status === 401 || res.status === 403) return 'key'
  return res.status === 429 || res.status >= 500 ? 'down' : 'voice'
}

/** One recording. `main`: the language to take it for, where it was taken for one nobody speaks here. */
export async function listen(file: Blob, name: string, words: readonly string[], key: string, main?: string, fetchImpl: typeof fetch = fetch): Promise<Listened> {
  const form = new FormData()
  form.set('model_id', MODEL)
  form.set('file', file, name)
  form.set('numbers_format', 'digits')
  form.set('tag_audio_events', 'false')
  for (const w of words) form.append('keyterms', w)
  if (main) {
    form.set('language_code', main)
    for (const l of ['eng', 'msa', 'yue']) form.append('secondary_language_codes', l)
  }
  let answer: Answer, usd: number | null
  try {
    const res = await fetchImpl(BASE, { method: 'POST', headers: { 'xi-api-key': key }, body: form, signal: AbortSignal.timeout(WAIT_MS) })
    if (!res.ok) return { ok: false, why: await whyNot(res) }
    const cost = Number(res.headers.get('fiat-cost-before-overages') ?? NaN)
    usd = Number.isFinite(cost) ? cost : null
    answer = await res.json() as Answer
  } catch (e) {
    const late = e instanceof Error && e.name === 'TimeoutError'
    console.error(late ? '[lead-voice] ElevenLabs gave no answer in time: what it made of that voice cannot be found there, nor deleted' : '[lead-voice] ElevenLabs could not be reached')
    return { ok: false, why: late ? 'late' : 'down' }
  }
  const id = answer.transcription_id ?? null
  const gone = id ? await forget(id, key, fetchImpl) : true
  return {
    ok: true, usd, seconds: answer.audio_duration_secs ?? 0, sure: answer.language_probability ?? 1, remoteId: gone ? null : id,
    words: (answer.words ?? []).filter(w => w.type !== 'audio_event').map(w => ({ text: w.text ?? '', sure: w.logprob === undefined ? 1 : Math.exp(w.logprob) })),
  }
}

/** Deletes a recording and its words there; asked twice. True: it is gone. */
export async function forget(id: string, key: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  for (let n = 0; n < 2; n++) {
    try {
      const res = await fetchImpl(`${BASE}/transcripts/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(10_000) })
      // 404: it is not there any more.
      if (res.ok || res.status === 404) return true
    } catch { /* asked again, then by the next round */ }
  }
  return false
}
