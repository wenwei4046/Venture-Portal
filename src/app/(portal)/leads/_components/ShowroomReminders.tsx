'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { flash } from '@/components/hrv/toast'
import { readReminders, saveReminders, tryReminders } from '@/lib/bookings/actions'
import { whenWords, type Showroom } from '@/lib/bookings/model'
import { SAMPLES, TRY_AT_ONCE, readOf, type Tried } from '@/lib/bookings/nino-samples'
import { KIND_LABEL, REMINDER_KINDS, REMINDER_TIMES, reminderProblem, settingOf, type ReminderKind, type ReminderRow, type ReminderSetting, type ReminderStep } from '@/lib/bookings/remind'
import { timeLabel } from '@/lib/leads/follow-up'
import Modal from './ui/Modal'
import Segmented from './ui/Segmented'
import { Toggle } from './ui/bits'
import u from './ui/ui.module.css'
import s from './calendar.module.css'

const GO = SAMPLES.filter(x => x.goes).length

/**
 * A showroom's reminders, a brand at a time (2027-01-02 — the owner: "几天前、几点、最多几条、开或关，还是在 UI 设"): three, each with its own switch, all off until somebody turns one on.
 * What they say is the brand's agent's: *Try it* has it write to made-up customers, each beside the chat it read ("开之前，先用 Test chat 写 20 条提醒给我看，我 OK 才开").
 */
export default function ShowroomReminders({ shop, today, onClose }: { shop: Showroom; today: string; onClose: () => void }) {
  const [rows, setRows] = useState<ReminderRow[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, ReminderSetting>>({})
  const [brandId, setBrand] = useState('')
  const [view, setView] = useState<'set' | 'try'>('set')
  const [tried, setTried] = useState<Record<string, Tried[]>>({})
  const [trying, setTrying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    void readReminders().catch(() => ({ ok: false as const, reason: 'The reminders could not be read. Please try again.' })).then(r => {
      if (!here.current) return
      if (!r.ok) return setError(r.reason)
      const mine = r.data.filter(x => x.shop === shop.id)
      setRows(mine); setBrand(mine[0]?.brandId ?? '')
    })
    return () => { here.current = false }
  }, [shop.id])

  const row = rows?.find(r => r.brandId === brandId), d = drafts[brandId] ?? (row ? settingOf(row) : null)
  const set = (o: Partial<ReminderSetting>) => { if (!d) return; setError(null); setDrafts(x => ({ ...x, [brandId]: { ...d, ...o } })) }
  const step = (k: ReminderKind, o: Partial<ReminderStep>) => { if (d) set({ steps: { ...d.steps, [k]: { ...d.steps[k], ...o } } }) }
  const save = () => start(async () => {
    for (const x of Object.values(drafts)) {
      const no = reminderProblem(x), r = no ? { ok: false as const, reason: no } : await saveReminders(x)
      if (!r.ok) { setBrand(x.brandId); setView('set'); setError(r.reason); return }
    }
    flash(`${shop.name}’s reminders saved`)
    onClose()
  })
  // A few at a time, each shown as it comes; the window closed, no more are asked for.
  const tryIt = async () => {
    const of = brandId
    setError(null); setTrying(true); setTried(x => ({ ...x, [of]: [] }))
    for (let from = 0; from < SAMPLES.length && here.current; from += TRY_AT_ONCE) {
      const r = await tryReminders(shop.id, of, from).catch(() => ({ ok: false as const, reason: 'It stopped there. Please try again.' }))
      if (!here.current) return
      if (!r.ok) { setError(r.reason); break }
      setTried(x => ({ ...x, [of]: [...(x[of] ?? []), ...r.data] }))
    }
    setTrying(false)
  }
  const got = tried[brandId] ?? [], agent = row?.agent ?? ''

  return (
    <Modal open onClose={() => (busy ? undefined : onClose())} title={`Reminders · ${shop.name}`} width={view === 'try' ? 980 : 680}
      foot={<div className={s.formFoot}>
        {error ? <span className={s.err} role="alert">{error}</span> : null}<span className={s.gap} />
        <button type="button" className={u.ghost} onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className={u.primary} onClick={save} disabled={busy || !Object.keys(drafts).length}>{busy ? 'Saving…' : 'Save'}</button>
      </div>}>
      {!d ? <p className={s.quiet}>{error ? '' : rows ? 'No brand is at this showroom.' : 'Reading…'}</p> : (
        <div className={s.rem}>
          <div className={s.remTop}>
            <Segmented value={view} label="Show" onChange={setView} options={[{ value: 'set', label: 'When' }, { value: 'try', label: 'Try it' }]} />
            {rows!.length > 1 ? <Segmented value={brandId} label="Brand" onChange={v => (trying ? undefined : setBrand(v))} options={rows!.map(r => ({ value: r.brandId, label: r.brand }))} /> : null}
            {view === 'set' ? <label className={s.remMost}>At most<select className={u.input} value={d.most} disabled={busy} onChange={e => set({ most: Number(e.target.value) })}>{[1, 2, 3].map(n => <option key={n} value={n}>{n}</option>)}</select>{d.most === 1 ? 'message' : 'messages'} a visit</label> : null}
          </div>
          {view === 'set' ? (
            <>
              {REMINDER_KINDS.map(k => {
                const x = d.steps[k], name = KIND_LABEL[k]
                return (
                  <section key={k} className={s.remStep} aria-label={name}>
                    <Toggle on={x.on} onChange={on => step(k, { on })} label={name} disabled={busy} />
                    <b>{name}</b>
                    {k === 'before' ? <select className={u.input} aria-label="How many days before" value={x.days} disabled={busy} onChange={e => step(k, { days: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'} before</option>)}</select> : null}
                    <span>{k === 'missed' ? 'The day after, at' : 'at'}</span>
                    <select className={u.input} aria-label={`${name}, at`} value={x.time} disabled={busy} onChange={e => step(k, { time: e.target.value })}>{REMINDER_TIMES.map(t => <option key={t} value={t}>{timeLabel(t)}</option>)}</select>
                    {k === 'day' ? <small>Whoever has not answered</small> : null}
                  </section>
                )
              })}
              <p className={s.quiet}>{agent} reads the chat and writes each one. Not sure, or the chat says another time: left to Customer Service.</p>
            </>
          ) : (
            <>
              <div className={s.tryHead}>
                <p className={s.quiet}>{SAMPLES.length} made-up customers: {GO} to write to, {SAMPLES.length - GO} to leave alone. Nothing is sent.</p>
                <button type="button" className={u.primary} onClick={() => void tryIt()} disabled={trying}>{trying ? `${got.length} of ${SAMPLES.length}…` : got.length ? 'Try again' : 'Start · about US$1'}</button>
              </div>
              {got.length ? <div className={s.triedList}>{got.map(t => <TriedCard key={t.n} t={t} agent={agent} shop={shop} today={today} brand={row!.brand} />)}</div> : null}
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

/** One made-up customer: the chat it read, and what it wrote, or why it did not. */
function TriedCard({ t, agent, shop, today, brand }: { t: Tried; agent: string; shop: Showroom; today: string; brand: string }) {
  const x = SAMPLES[t.n], { read } = readOf(x, today, shop, { id: '', name: brand }), went = t.send === 'yes'
  return (
    <section className={s.tried} aria-label={x.name}>
      <div className={s.triedHead}>
        <b>{t.n + 1} · {x.name}</b><small>{KIND_LABEL[x.kind]} · {whenWords(read.start)}</small><span className={s.gap} />
        <span className={s.state} data-s={went === x.goes ? (went ? 'came' : 'booked') : 'unsaid'}>{went ? (x.goes ? 'Goes' : 'Should not have gone') : x.goes ? 'Should have gone' : t.send === 'not_needed' ? 'Not needed' : 'Left to Customer Service'}</span>
      </div>
      <div className={s.triedBody}>
        <div className={s.triedChat}>{read.chat.map((m, i) => <p key={i} className={s.bubble} data-mine={m.direction === 'in' ? '' : undefined}>{m.body}</p>)}</div>
        <div className={s.triedSaid}>
          {went ? <><p className={s.bubble}>{t.text}</p><div className={s.remButtons}>{t.buttons.map(b => <span key={b}>{b}</span>)}</div></> : <p className={s.quiet}>{t.send === 'none' ? `${agent} wrote nothing that could go: ${t.why}` : t.why}</p>}
          {t.stopped.length ? <small>Written twice. First: {t.stopped.join(' ')}</small> : null}
        </div>
      </div>
    </section>
  )
}
