'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { LeadIcon } from '@/components/layout/lead-icons'
import { saveFollowUp } from '@/lib/leads/actions'
import { DEFAULT_TIME, FOLLOW_UP_DAYS, FOLLOW_UP_MAX, FOLLOW_UP_TIMES, followUpProblem, nextDay, sameFollowUp, timeLabel, type FollowUpSetting, type FollowUpStep } from '@/lib/leads/follow-up'
import { filesOf, type ReplyTemplate } from '@/lib/leads/template'
import { Toggle } from './ui/bits'
import s from './rules.module.css'

/**
 * Reply rules › Follow-up (2026-12-23 — the user: "D3/D7 是个例子，我可以手动调整天数；并且可以发图片及影片", "还有文件"; mig
 * 20261223040000; "连发送时间都可以设定"): a brand's days and times, each sending one Reply template to a customer who has
 * not replied. A brand's changes save together, with its own Save.
 */
export default function FollowUpCard({ settings, brands, templates, canEdit }: {
  settings: FollowUpSetting[]
  brands: Array<{ id: string; name: string }>
  templates: ReplyTemplate[]
  canEdit: boolean
}) {
  const [open, setOpen] = useState(true)
  return (
    <section className={s.card} aria-label="Follow-up">
      <div className={s.fuHead}>
        <button type="button" className={s.fold} onClick={() => setOpen(o => !o)} aria-expanded={open}>
          <span className={s.foldIcon}><LeadIcon name={open ? 'chevron-down' : 'chevron-right'} size={16} /></span>
          <span className={s.title}>Follow-up</span>
        </button>
        <span className={s.fuNote}>
          Sent by itself to customers who have not replied. Day 1 is the day they came in. Customers who left a phone number are not sent to. Messenger allows 7 days when the customer came from an ad, 24 hours otherwise.
        </span>
      </div>
      {open ? settings.map(f => (
        <BrandRow key={f.brandId} saved={f} name={brands.find(b => b.id === f.brandId)?.name ?? '—'} templates={templates} canEdit={canEdit} />
      )) : null}
    </section>
  )
}

function BrandRow({ saved, name, templates, canEdit }: { saved: FollowUpSetting; name: string; templates: ReplyTemplate[]; canEdit: boolean }) {
  const router = useRouter()
  const [base, setBase] = useState<{ on: boolean; steps: FollowUpStep[] }>({ on: saved.on, steps: saved.steps })
  const [d, setD] = useState(base)
  const [error, setError] = useState('')
  const [busy, start] = useTransition()
  const dirty = !sameFollowUp(d, base)
  const setStep = (i: number, p: Partial<FollowUpStep>) => setD(x => ({ ...x, steps: x.steps.map((st, n) => (n === i ? { ...st, ...p } : st)) }))
  const add = () => setD(x => { const day = nextDay(x.steps); return day === null ? x : { ...x, steps: [...x.steps, { day, time: x.steps.at(-1)?.time ?? DEFAULT_TIME, flowId: '' }] } })
  const save = () => {
    const why = followUpProblem(d.on, d.steps, templates)
    setError(why ?? '')
    if (why) return
    start(async () => {
      const r = await saveFollowUp(saved.brandId, d.on, d.steps)
      if (!r.ok) { setError(r.reason); return }
      setBase(d)
      router.refresh()
    })
  }
  const files = (id: string) => (templates.find(t => t.id === id)?.steps ?? []).reduce((n, st) => n + filesOf(st).length, 0)
  return (
    <div className={s.fuBrand} role="group" aria-label={name}>
      <div className={s.fuName}>
        <Toggle on={d.on} label={`${name} follow-up`} disabled={!canEdit || busy} onChange={on => { setError(''); setD(x => ({ ...x, on })) }} />
        <span className={s.fuBrandName}>{name}</span>
      </div>
      <div className={s.fuSteps}>
        {d.steps.map((st, i) => (
          <div key={i} className={s.fuStep}>
            <span>Day</span>
            <select className={s.stSelect} aria-label={`${name} step ${i + 1} day`} value={st.day} disabled={!canEdit || busy} onChange={e => setStep(i, { day: Number(e.target.value) })}>
              {FOLLOW_UP_DAYS.map(n => <option key={n} value={n} disabled={n !== st.day && d.steps.some(x => x.day === n)}>{n}</option>)}
            </select>
            <span>at</span>
            <select className={s.stSelect} aria-label={`${name} step ${i + 1} time`} value={st.time} disabled={!canEdit || busy} onChange={e => setStep(i, { time: e.target.value })}>
              {(FOLLOW_UP_TIMES.includes(st.time) ? FOLLOW_UP_TIMES : [st.time, ...FOLLOW_UP_TIMES]).map(t => <option key={t} value={t}>{timeLabel(t)}</option>)}
            </select>
            <select className={`${s.stSelect} ${s.fuTpl}`} aria-label={`${name} step ${i + 1} template`} value={templates.some(t => t.id === st.flowId) ? st.flowId : ''} disabled={!canEdit || busy} onChange={e => setStep(i, { flowId: e.target.value })}>
              <option value="">Choose template</option>
              {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {files(st.flowId) ? <span className={s.fuFiles}>{files(st.flowId)} {files(st.flowId) === 1 ? 'file' : 'files'}</span> : null}
            {canEdit ? (
              <button type="button" className={s.trash} title="Remove step" aria-label={`Remove ${name} step ${i + 1}`} disabled={busy} onClick={() => setD(x => ({ ...x, steps: x.steps.filter((_, n) => n !== i) }))}>
                <LeadIcon name="trash-2" size={15} />
              </button>
            ) : null}
          </div>
        ))}
        {!d.steps.length && !canEdit ? <span className={s.fuFiles}>No steps</span> : null}
        {canEdit && d.steps.length < FOLLOW_UP_MAX ? (
          <button type="button" className={s.fuAdd} disabled={busy} onClick={add}><LeadIcon name="plus" size={14} />Add day</button>
        ) : null}
        {error ? <span className={s.fuError} role="alert">{error}</span> : null}
      </div>
      <div className={s.fuSide}>
        {saved.sent || saved.failed ? (
          <span className={s.fuFiles} title={saved.lastError ?? undefined}>30 days: {saved.sent} sent · {saved.replied} replied{saved.failed ? ` · ${saved.failed} not sent` : ''}</span>
        ) : null}
        {dirty ? <button type="button" className={s.addRule} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button> : null}
      </div>
    </div>
  )
}
