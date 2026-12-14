'use client'

import { useEffect, useState, useTransition } from 'react'
import { leadTemplates, sendLeadTemplate } from '@/lib/leads/actions'
import type { LeadWaTemplate } from '@/lib/leads/whatsapp'
import { fillTemplate } from '@/lib/whatsapp/send'
import Modal from './ui/Modal'
import s from './settings.module.css'

/**
 * Past 24 hours WhatsApp takes only a template Meta approved (2026-12-14): pick one of the number's own, fill its blanks,
 * see it as the customer will, send. {{1}} starts as the customer's first name, the usual blank.
 */
export default function WhatsAppTemplates({ contactId, firstName, onClose, onSent }: {
  contactId: string
  firstName: string
  onClose: () => void
  onSent: (notSent: string | null) => void
}) {
  const [list, setList] = useState<LeadWaTemplate[] | null>(null)
  const [error, setError] = useState('')
  const [pick, setPick] = useState<LeadWaTemplate | null>(null)
  const [params, setParams] = useState<string[]>([])
  const [busy, start] = useTransition()
  useEffect(() => {
    let live = true
    void leadTemplates(contactId).then(r => { if (!live) return; if (r.ok) setList(r.data); else setError(r.reason) })
    return () => { live = false }
  }, [contactId])
  const choose = (t: LeadWaTemplate) => {
    setPick(t)
    setParams(Array.from({ length: t.params }, (_, i) => (i === 0 ? firstName : '')))
  }
  const ok = !!pick && params.every(p => p.trim())
  const send = () => {
    if (!ok || !pick || busy) return
    setError('')
    start(async () => {
      const r = await sendLeadTemplate(contactId, pick.name, pick.language, params)
      if (!r.ok) { setError(r.reason); return }
      onSent(r.data.notSent)
    })
  }
  return (
    <Modal open onClose={onClose} title="Send a template" width={480}
      foot={<><button type="button" className={s.cancel} onClick={onClose}>Cancel</button><button type="button" className={s.go} disabled={!ok || busy} onClick={send}>{busy ? 'Sending…' : 'Send'}</button></>}>
      <div className={s.sect}>
        <span className={s.cnLabel}>TEMPLATE *</span>
        {list === null ? (error ? null : <span className={s.hint}>Asking Meta for the approved templates…</span>) : !list.length ? (
          <span className={s.hint}>No approved template yet. Write one in WhatsApp Manager; it shows here once Meta approves it.</span>
        ) : (
          <div className={s.cnList} role="radiogroup" aria-label="Template">
            {list.map(t => {
              const on = pick?.name === t.name && pick.language === t.language
              return (
                <button key={`${t.name}|${t.language}`} type="button" role="radio" className={s.cnRow} aria-checked={on} onClick={() => choose(t)}>
                  <span className={s.radio} aria-hidden="true" />
                  <span className={s.cnName}>{t.name.replace(/_/g, ' ')}</span>
                  <span className={s.cnMeta}>{t.language}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
      {pick ? (
        <>
          {params.length ? (
            <div className={s.sect}>
              <span className={s.cnLabel}>BLANKS *</span>
              {params.map((v, i) => (
                <input key={i} className={s.cnInput} value={v} maxLength={200} placeholder={`{{${i + 1}}}`} aria-label={`Blank ${i + 1}`}
                  onChange={e => setParams(p => p.map((x, j) => (j === i ? e.target.value : x)))} />
              ))}
            </div>
          ) : null}
          <div className={s.sect}>
            <span className={s.cnLabel}>PREVIEW</span>
            <div className={s.waPreview}>
              {pick.header ? <strong>{pick.header}</strong> : null}
              <span>{fillTemplate(pick.text, params.map((p, i) => p || `{{${i + 1}}}`))}</span>
              {pick.footer ? <small>{pick.footer}</small> : null}
              {pick.buttons.map(b => <em key={b}>{b}</em>)}
            </div>
          </div>
        </>
      ) : null}
      {error ? <span className={s.error} role="alert">{error}</span> : null}
    </Modal>
  )
}
