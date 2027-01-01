'use client'

import { useEffect, useRef, useState } from 'react'
import { cancelVoice, recTime, startVoice, stopVoice } from '@/components/member/crm/shared/voice'
import { Icon } from '@/components/mkt/frame/icons'
import VoicePlay from '@/components/mkt/showroom/VoicePlay'
import { voiceTime, type VisitStatus } from '@/lib/leads/visits'
import { logVoiceAsk, logVoiceKept } from '@/lib/showroom-log/actions'
import type { LogVisit } from '@/lib/showroom-log/model'
import { VOICE_SECONDS } from '@/lib/showroom-log/voice'
import s from './log.module.css'

// Why, said aloud (2027-01-01, mig 20270101210000): recorded as the CRM records (shared/voice.ts), heard here until it is saved, and sent after its visit.

/** Said and not sent yet: it is in this page alone. */
export interface Take { file: File; seconds: number; url: string }

/** One recording, its visit saved already: where it goes, the file itself, then that it is there. Tried again, it begins anew. */
export async function sendVoice(code: string, visit: string, status: VisitStatus, { file, seconds }: Take): Promise<{ ok: true; visit: LogVisit } | { ok: false; reason: string }> {
  const asked = await logVoiceAsk(code, visit, status, { type: file.type, size: file.size, seconds })
  if (!asked.ok || 'visit' in asked) return asked
  // A connection that hangs is one that is lost: a minute, and it may be tried again.
  const cut = new AbortController(), t = window.setTimeout(() => cut.abort(), 60_000)
  const put = await fetch(asked.put.url, { method: 'PUT', body: file, headers: asked.put.headers, signal: cut.signal }).finally(() => window.clearTimeout(t))
  return put.ok ? logVoiceKept(code, asked.put.path) : { ok: false, reason: '' }
}

export type Mic = ReturnType<typeof useMic>
/** The mic of one form: one recording at a time, each of the status it was made for. */
export function useMic(status: VisitStatus | '', onMoved: () => void) {
  const [takes, setTakes] = useState<Partial<Record<VisitStatus, Take>>>({})
  const [rec, setRec] = useState<{ status: VisitStatus; since: number } | null>(null)
  const [no, setNo] = useState('')
  const running = useRef(rec), asking = useRef(false), now = useRef<VisitStatus | '' | null>(status)
  useEffect(() => { now.current = status }, [status])
  // The form is left: nothing goes on listening.
  useEffect(() => () => { now.current = null; running.current = null; cancelVoice() }, [])
  const start = async () => {
    if (!status || asking.current || running.current) return
    asking.current = true
    setNo('')
    const why = await startVoice()
    asking.current = false
    // The phone asked first, and the form went on meanwhile.
    if (now.current !== status) return cancelVoice()
    if (why) return setNo(why)
    running.current = { status, since: Date.now() }
    setRec(running.current)
    onMoved()
  }
  const stop = async (): Promise<Take | undefined> => {
    const r = running.current
    if (!r) return
    running.current = null
    setRec(null)
    const seconds = Math.min(VOICE_SECONDS, Math.max(1, Math.round((Date.now() - r.since) / 1000)))
    // A call came in and took the mic away: there is nothing to stop.
    const file = await stopVoice().catch(() => null)
    if (!file) { cancelVoice(); setNo('The recording was cut off. Please record it again.'); return }
    const take = { file, seconds, url: URL.createObjectURL(file) }
    setTakes(t => ({ ...t, [r.status]: take }))
    return take
  }
  const drop = (of: VisitStatus) => {
    if (takes[of]) URL.revokeObjectURL(takes[of].url)
    setTakes(t => ({ ...t, [of]: undefined }))
  }
  /** What goes with the visit that is saved now; null: it was being said, and was cut off. */
  const finish = async (of: VisitStatus): Promise<Take | null | undefined> => (running.current?.status === of ? (await stop()) ?? null : takes[of])
  return { takes, rec, no, start, stop, drop, finish }
}

const Wave = ({ n, turn, done = 0 }: { n: number; turn: number; done?: number }) => (
  <span className={s.wave} aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} data-done={i < done * n ? '' : undefined} style={{ height: `${(5 + Math.abs(Math.sin(i * turn) * 19 + Math.cos(i * 1.7) * 5)).toFixed(1)}px`, animationDelay: `${-(i * 137) % 900}ms` }} />)}</span>
)

/** While it listens: the time, and Stop. It stops by itself after a minute, and when the page is left for another. */
function Recording({ since, onStop }: { since: number; onStop: () => void }) {
  const [, tick] = useState(0)
  const stop = useRef(onStop)
  useEffect(() => { stop.current = onStop })
  useEffect(() => {
    const t = window.setInterval(() => { if (Date.now() - since >= VOICE_SECONDS * 1000) stop.current(); else tick(n => n + 1) }, 200)
    const away = () => { if (document.hidden) stop.current() }
    document.addEventListener('visibilitychange', away)
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', away) }
  }, [since])
  return (
    <div className={s.rec} role="group" aria-label="Recording">
      <i aria-hidden="true" /><span>{recTime(since)}<small> / {voiceTime(VOICE_SECONDS)}</small></span><Wave n={18} turn={1.1} />
      <button type="button" autoFocus onClick={onStop}>Stop</button>
    </div>
  )
}

/** Under the choices: a line of their own words and the mic in it; while it listens, that; then what was said, to be heard before it is saved. */
export function Say({ name, status, said, onSaid, mic, kept, going }: { name: string; status: VisitStatus; said: string; onSaid: (v: string) => void; /** None: this showroom does not take any. */ mic: Mic | null; /** One is with the visit, so many seconds, or still to reach it: there is no second. */ kept?: number; going?: number }) {
  if (mic?.rec?.status === status) return <Recording since={mic.rec.since} onStop={() => void mic.stop()} />
  const take = mic?.takes[status], sold = status === 'close_sales', may = mic && !kept && !going && !take
  return (
    <>
      {kept || going ? <p className={s.has}><Icon name="mic" />{kept ? '有录音' : '录音还没存到'} {voiceTime(kept || going || 0)}</p> : take ? (
        <div className={s.take}>
          <VoicePlay src={take.url} seconds={take.seconds}>{done => <Wave n={24} turn={.9} done={done} />}</VoicePlay>
          <button type="button" aria-label="Delete the recording" onClick={() => mic.drop(status)}><Icon name="trash" /></button>
        </div>
      ) : null}
      <div className={s.say}>
        <textarea className={s.input} rows={1} maxLength={500} aria-label={`${name}, in words`} placeholder={may ? (sold ? '讲 20 秒就好，或写一句' : '想补充就写，或按咪讲') : sold ? '写一句就好' : '想补充就写'} value={said} onChange={e => onSaid(e.target.value)} />
        {may ? <button type="button" aria-label={`Record: ${name}`} onClick={() => void mic.start()}><Icon name="mic" /></button> : null}
      </div>
      {mic?.no ? <em role="alert">{mic.no}</em> : null}
    </>
  )
}
