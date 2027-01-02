'use client'

import { useEffect, useState, useTransition } from 'react'
import { flash } from '@/components/hrv/toast'
import { readReminders, saveReminders } from '@/lib/bookings/actions'
import { addDays, startAt, type Showroom } from '@/lib/bookings/model'
import { BUTTONS, REMINDER_KINDS, REMINDER_TIMES, blankSetting, fillWords, reminderProblem, type Answer, type Lang, type ReminderKind, type ReminderRow, type ReminderSetting, type ReminderStep } from '@/lib/bookings/remind'
import { timeLabel } from '@/lib/leads/follow-up'
import Modal from './ui/Modal'
import Segmented from './ui/Segmented'
import { Toggle } from './ui/bits'
import u from './ui/ui.module.css'
import s from './calendar.module.css'

const SAID: [Answer, string][] = [['coming', 'After “will come”'], ['change', 'After “another time”'], ['no', 'After “no, thanks”']]
const settingOf = (r: ReminderRow): ReminderSetting => (r.steps ? { shop: r.shop, brandId: r.brandId, most: r.most, steps: r.steps, answers: r.answers } : blankSetting(r.shop, r.brandId))

/**
 * A showroom's reminders, a brand at a time (2027-01-02 — the owner: "每个 brand、每间店可以在 UI 设：开或关、几天前、几点、最多几条、讲什么"): three, each with its
 * own switch, all off until somebody turns one on. Beside them, the message as the customer gets it.
 */
export default function ShowroomReminders({ shop, today, onClose }: { shop: Showroom; today: string; onClose: () => void }) {
  const [rows, setRows] = useState<ReminderRow[] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, ReminderSetting>>({})
  const [brandId, setBrand] = useState('')
  const [lang, setLang] = useState<Lang>('en')
  const [seen, setSeen] = useState<ReminderKind>('before')
  const [error, setError] = useState<string | null>(null)
  const [busy, start] = useTransition()
  useEffect(() => {
    let here = true
    void readReminders().catch(() => ({ ok: false as const, reason: 'The reminders could not be read. Please try again.' })).then(r => {
      if (!here) return
      if (!r.ok) return setError(r.reason)
      const mine = r.data.filter(x => x.shop === shop.id)
      setRows(mine); setBrand(mine[0]?.brandId ?? '')
    })
    return () => { here = false }
  }, [shop.id])

  const row = rows?.find(r => r.brandId === brandId), d = drafts[brandId] ?? (row ? settingOf(row) : null)
  const set = (o: Partial<ReminderSetting>) => { if (!d) return; setError(null); setDrafts(x => ({ ...x, [brandId]: { ...d, ...o } })) }
  const step = (k: ReminderKind, o: Partial<ReminderStep>) => { if (d) { setSeen(k); set({ steps: { ...d.steps, [k]: { ...d.steps[k], ...o } } }) } }
  const save = () => start(async () => {
    for (const x of Object.values(drafts)) {
      const no = reminderProblem(x), r = no ? { ok: false as const, reason: no } : await saveReminders(x)
      if (!r.ok) { setBrand(x.brandId); setError(r.reason); return }
    }
    flash(`${shop.name}’s reminders saved`)
    onClose()
  })
  const sample = { name: 'Mdm Lee', start: startAt(addDays(today, 1), '14:00') }

  return (
    <Modal open onClose={() => (busy ? undefined : onClose())} title={`Reminders · ${shop.name}`} width={940}
      foot={<div className={s.formFoot}>
        {error ? <span className={s.err} role="alert">{error}</span> : null}<span className={s.gap} />
        <button type="button" className={u.ghost} onClick={onClose} disabled={busy}>Close</button>
        <button type="button" className={u.primary} onClick={save} disabled={busy || !Object.keys(drafts).length}>{busy ? 'Saving…' : 'Save'}</button>
      </div>}>
      {!d ? <p className={s.quiet}>{error ? '' : rows ? 'No brand is at this showroom.' : 'Reading…'}</p> : (
        <div className={s.rem}>
          <div className={s.remSteps}>
            <div className={s.remTop}>
              {rows!.length > 1 ? <Segmented value={brandId} label="Brand" onChange={setBrand} options={rows!.map(r => ({ value: r.brandId, label: r.brand }))} /> : null}
              <Segmented value={lang} label="Language" onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'zh', label: '中文' }]} />
              <label className={s.remMost}>At most<select className={u.input} value={d.most} disabled={busy} onChange={e => set({ most: Number(e.target.value) })}>{[1, 2, 3].map(n => <option key={n} value={n}>{n}</option>)}</select>{d.most === 1 ? 'message' : 'messages'} a visit</label>
            </div>
            {REMINDER_KINDS.map(k => {
              const x = d.steps[k], name = k === 'before' ? 'Before the day' : k === 'day' ? 'On the day' : 'Did not come'
              return (
                <section key={k} className={s.remStep} data-seen={seen === k || undefined} aria-label={name} onFocusCapture={() => setSeen(k)}>
                  <div className={s.remHead}>
                    <Toggle on={x.on} onChange={on => step(k, { on })} label={name} disabled={busy} />
                    <b>{name}</b>
                    {k === 'before' ? <select className={u.input} aria-label="How many days before" value={x.days} disabled={busy} onChange={e => step(k, { days: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'} before</option>)}</select> : null}
                    <span>{k === 'missed' ? 'The day after, at' : 'at'}</span>
                    <select className={u.input} aria-label={`${name}, at`} value={x.time} disabled={busy} onChange={e => step(k, { time: e.target.value })}>{REMINDER_TIMES.map(t => <option key={t} value={t}>{timeLabel(t)}</option>)}</select>
                    {k === 'day' ? <small>Whoever has not answered</small> : null}
                  </div>
                  <textarea className={u.input} rows={k === 'missed' ? 2 : 5} maxLength={600} aria-label={`${name}, the words`} value={x[lang]} disabled={busy} onChange={e => step(k, { [lang]: e.target.value })} />
                </section>
              )
            })}
            <p className={s.quiet}>{'{name}'}, {'{when}'} and {'{where}'} fill themselves in.</p>
            <section className={s.remSaid} aria-label="What we answer">
              {SAID.map(([k, label]) => <label key={k} className={s.label}>{label}<input className={u.input} maxLength={300} value={d.answers[k][lang]} disabled={busy} onChange={e => set({ answers: { ...d.answers, [k]: { ...d.answers[k], [lang]: e.target.value } } })} /></label>)}
            </section>
          </div>
          <div className={s.remPhone} aria-label="As the customer gets it">
            <p className={s.bubble}>{fillWords(d.steps[seen][lang], lang, sample, shop) || '…'}</p>
            <div className={s.remButtons}>{BUTTONS[seen][lang].map(b => <span key={b}>{b}</span>)}</div>
            {BUTTONS[seen][lang].map((b, i) => {
              const said = fillWords(d.answers[seen === 'missed' ? (i ? 'no' : 'change') : i ? 'change' : 'coming'][lang], lang, sample, shop)
              return <div key={b} className={s.remPair}><p className={s.bubble} data-mine="">{b}</p>{said ? <p className={s.bubble}>{said}</p> : null}</div>
            })}
          </div>
        </div>
      )}
    </Modal>
  )
}
