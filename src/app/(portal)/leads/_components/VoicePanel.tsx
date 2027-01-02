'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { LeadIcon } from '@/components/layout/lead-icons'
import { VoiceNote } from '@/components/member/crm/shared/voice-note'
import VoiceFix from '@/components/leads/VoiceFix'
import VoiceWords, { type Fix } from '@/components/leads/VoiceWords'
import { correctHeardVoice, leadMediaLinks, readVoices, saveVoices } from '@/lib/leads/actions'
import { whenShort } from '@/lib/leads/time'
import { officeToday } from '@/lib/office-time'
import { amountOf, standsStill, type VoiceChange, type VoiceSettings } from '@/lib/leads/voice/settings'
import { refusedWords } from '@/lib/leads/voice/words'
import { Toggle } from './ui/bits'
import ContextMenu from './ui/ContextMenu'
import Segmented from './ui/Segmented'
import { VOICE_OURS, VOICE_THEIRS } from './voice-palette'
import s from './settings.module.css'

/**
 * Settings › Voice notes (2027-01-02, mig 20270109100000; the user: "花费上限一天 RM10、一个月 RM50，我可以自己改", "上线后先转最近 20 段给我看，没问题才转旧的"):
 * the latest voices to listen to beside their words, the limits and what was spent, our own words, and the older ones once they are asked for.
 */
export default function VoicePanel() {
  const [v, setV] = useState<VoiceSettings | null>(null)
  const [links, setLinks] = useState<Record<string, string>>({})
  const [typed, setTyped] = useState<{ day: string; month: string; rate: string; words: string } | null>(null)
  const [ours, setOurs] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fix, setFix] = useState<(Fix & { id: number }) | null>(null)

  const take = (r: Awaited<ReturnType<typeof readVoices>>, fields = true) => {
    setBusy(false)
    if (!r.ok) { setError(r.reason); return }
    setError('')
    setV(r.data)
    if (fields) setTyped({ day: String(r.data.dayRm), month: String(r.data.monthRm), rate: String(r.data.rmPerUsd), words: r.data.ownWords })
    // Their links are an hour's: asked for each time the list is read.
    const paths = r.data.latest.map(l => l.path)
    if (paths.length) void leadMediaLinks(paths).then(x => { if (x.ok) setLinks(x.data) })
  }
  // What was typed and not saved yet stays as it is.
  const again = () => { setBusy(true); void readVoices().then(r => take(r, false)) }
  const save = (change: VoiceChange, fields = false) => { setBusy(true); void saveVoices(change).then(r => take(r, fields)) }
  useEffect(() => { let gone = false; void readVoices().then(r => { if (!gone) take(r) }); return () => { gone = true } }, [])
  /** A word put right: that voice's words alone change here, and what is playing plays on. */
  const put = async (f: Fix & { id: number }, now: string, listen: string) => {
    const r = await correctHeardVoice(f.id, f.words, now, listen)
    if (!r.ok) return r.reason
    setFix(null)
    const { label, words, ownWords } = r.data
    setV(x => x && { ...x, ownWords: ownWords ?? x.ownWords, latest: x.latest.map(l => (l.id === f.id ? { ...l, label, words } : l)) })
    // Where somebody is typing our words, the new one joins what they typed.
    if (ownWords !== undefined) setTyped(x => x && { ...x, words: x.words.trim() === v?.ownWords ? ownWords : `${x.words.trimEnd()}\n${listen}` })
    return null
  }

  if (!v || !typed) return <><div className={s.mid}><div className={s.empty}>{error || 'Loading…'}</div></div><div className={s.side} /></>
  const day = amountOf(typed.day), month = amountOf(typed.month), rate = amountOf(typed.rate), refused = refusedWords(typed.words)
  const change: VoiceChange = {
    ...(day !== null && day !== v.dayRm ? { dayRm: day } : {}), ...(month !== null && month !== v.monthRm ? { monthRm: month } : {}),
    ...(rate !== null && rate !== v.rmPerUsd ? { rmPerUsd: rate } : {}), ...(typed.words.trim() !== v.ownWords ? { ownWords: typed.words } : {}),
  }
  const list = v.latest.filter(l => l.out === ours), still = standsStill(v)
  return (
    <>
      <div className={s.mid}>
        <div className={s.midHead}>
          <Segmented label="Whose voice notes" value={ours ? 'ours' : 'theirs'} onChange={x => setOurs(x === 'ours')}
            options={[{ value: 'theirs', label: `Customers ${v.latest.filter(l => !l.out).length}` }, { value: 'ours', label: `Ours ${v.latest.filter(l => l.out).length}` }]} />
          <span style={{ flex: 1 }} />
          <button type="button" className={s.fetchBtn} disabled={busy} onClick={again}>{busy ? 'Loading…' : 'Refresh'}</button>
        </div>
        <div className={s.list}>
          {list.map(l => (
            <div key={l.id} className={s.voRow}>
              <div className={s.voHead}>
                <Link href={`/leads?c=${l.contactId}`} prefetch={false} className={s.voName}>{l.name || 'No name'}</Link>
                <span className={s.rowSub}>{l.brand} · {whenShort(l.at, officeToday())}</span>
              </div>
              <div className={s.voBubble} data-ours={l.out || undefined}>
                {links[l.path] ? <VoiceNote src={links[l.path]} palette={l.out ? VOICE_OURS : VOICE_THEIRS} /> : <span className={s.rowSub}>Loading…</span>}
                <VoiceWords voice={l} onFix={f => setFix({ ...f, id: l.id })} />
              </div>
            </div>
          ))}
          {list.length ? null : <div className={s.empty}>Nothing here yet</div>}
        </div>
        {fix ? (
          <ContextMenu at={fix.at} onClose={() => setFix(null)} width={260} form="Put it right">
            <VoiceFix fix={fix} onClose={() => setFix(null)} onSave={(now, listen) => put(fix, now, listen)} />
          </ContextMenu>
        ) : null}
      </div>
      <div className={s.side}>
        <div className={s.detail}>
          <div className={s.dHead}>
            <div className={s.dTitles}><span className={s.dName}>Voice notes in words</span><span className={s.dSub}>{v.on ? (v.waiting ? `${v.waiting} waiting` : 'On') : 'Off'}</span></div>
            <Toggle on={v.on} disabled={busy} label="Voice notes in words" onChange={on => save({ on })} />
          </div>
          {still ? <div className={s.expired} role="status"><LeadIcon name="triangle-alert" size={15} /><span>{still}</span></div> : null}
          <div className={s.sect}>
            <div className={s.sectHead}><span className={s.sectKicker}>LIMITS</span></div>
            <Limit label="A day" value={typed.day} bad={day === null} spent={v.spentDay} of={v.dayRm} onChange={x => setTyped({ ...typed, day: x })} />
            <Limit label="A month" value={typed.month} bad={month === null} spent={v.spentMonth} of={v.monthRm} onChange={x => setTyped({ ...typed, month: x })} />
            <Field label="US$ 1 is"><Money value={typed.rate} bad={rate === null} label="Ringgit for a US dollar" onChange={x => setTyped({ ...typed, rate: x })} /></Field>
          </div>
          <div className={s.sect}>
            <div className={s.sectHead}><span className={s.sectKicker}>OUR WORDS</span></div>
            <label className={s.field}><textarea aria-label="Our words, one a line" placeholder={'half leather\n2A+L'} value={typed.words} maxLength={2000} onChange={e => setTyped({ ...typed, words: e.target.value })} /></label>
            {refused.length ? <span className={s.error}>Too long: {refused.join(', ')}</span> : null}
          </div>
          {error ? <div className={s.error} role="alert">{error}</div> : null}
          {Object.keys(change).length ? <button type="button" className={s.adOk} disabled={busy || [day, month, rate].includes(null)} onClick={() => save(change, true)}>Save changes</button> : null}
          <div className={s.sect}>
            <div className={s.sectHead}><span className={s.sectKicker}>OLDER ONES</span></div>
            <div className={s.kv}>
              <Row label="Not in words">{v.older}</Row>
              <Row label="Still at ElevenLabs">{v.undeleted}</Row>
            </div>
            {v.older ? <button type="button" className={s.fetchBtn} disabled={busy || !v.on} onClick={() => save({ older: true })}>Write down the older {v.older}</button> : null}
          </div>
        </div>
      </div>
    </>
  )
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => <div className={s.kvRow}><span>{label}</span><span>{children}</span></div>
const Field = ({ label, children }: { label: string; children: ReactNode }) => <div className={s.voField}><span>{label}</span>{children}</div>
const Money = ({ value, bad, label, onChange }: { value: string; bad: boolean; label: string; onChange: (v: string) => void }) => (
  <span className={s.voMoney} data-bad={bad || undefined}>RM<input inputMode="decimal" aria-label={label} aria-invalid={bad} value={value} onChange={e => onChange(e.target.value)} /></span>
)
/** One limit: what it is, and how much of it is gone. */
function Limit({ label, value, bad, spent, of, onChange }: { label: string; value: string; bad: boolean; spent: number; of: number; onChange: (v: string) => void }) {
  return (
    <div>
      <Field label={label}><Money value={value} bad={bad} label={`Limit ${label.toLowerCase()}`} onChange={onChange} /></Field>
      <div className={s.voSpent}><span className={s.voBar}><span style={{ width: `${of > 0 ? Math.min(100, spent / of * 100) : 100}%` }} /></span>RM {spent.toFixed(2)} spent</div>
    </div>
  )
}
