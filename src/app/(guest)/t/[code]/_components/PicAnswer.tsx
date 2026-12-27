'use client'

import { useState, useTransition } from 'react'
import { nameOk } from '@/lib/marketing/pic'
import s from './pic.module.css'

// The PIC's answer on the simpler views (Workflow Builder 2a › PIC link view; minutes that stand on their own): Request
// changes · Approve; Approve asks their full name, Request changes what should change — sent with what they read (the
// database checks the code itself, as before).

export default function PicAnswer({ what, eg, most, send }: {
  /** What they are approving. */
  what: string
  /** A change somebody might ask for. */
  eg: string
  /** So many characters say what should change, at most; five at least. */
  most: number
  /** Null: it went, and the page is what it is now; else why not. */
  send: (decision: 'approve' | 'changes', name: string, reason: string) => Promise<string | null>
}) {
  const [step, setStep] = useState<'choose' | 'approve' | 'changes'>('choose')
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const said = reason.trim().length >= 5 && reason.trim().length <= most
  const go = (to: typeof step) => {
    setError(null)
    setStep(to)
  }
  const answer = (decision: 'approve' | 'changes') =>
    start(async () => {
      setError(null)
      const no = await send(decision, name, reason).catch(() => 'Your answer could not be sent. Please try again.')
      if (no) return setError(no)
      setStep('choose')
      setReason('')
    })
  if (step === 'choose') {
    return (
      <div className={s.choose}>
        <button type="button" className={`${s.btn} ${s.ghost}`} onClick={() => go('changes')}>Request changes</button>
        <button type="button" className={`${s.btn} ${s.approve}`} onClick={() => go('approve')}>Approve</button>
      </div>
    )
  }
  return step === 'approve' ? (
    <div className={s.step} style={{ flexBasis: '100%' }}>
      <div className={s.stepTitle}>You’re approving {what}</div>
      <input className={s.nameInput} value={name} maxLength={80} placeholder="Full name" aria-label="Full name" autoComplete="name" onChange={e => setName(e.target.value)} />
      {error ? <div className={s.error} role="alert">{error}</div> : null}
      <div className={s.stepBtns}>
        <button type="button" className={`${s.btn} ${s.ghost} ${s.back}`} disabled={pending} onClick={() => go('choose')}>Back</button>
        <button type="button" className={`${s.btn} ${s.approve}`} disabled={pending || !nameOk(name)} onClick={() => answer('approve')}>{pending ? 'Sending…' : 'Confirm approval'}</button>
      </div>
    </div>
  ) : (
    <div className={s.step} style={{ flexBasis: '100%' }}>
      <div className={s.stepTitle}>What should change?</div>
      <textarea className={`${s.reasonInput}${reason && !said ? ` ${s.reasonBad}` : ''}`} value={reason} maxLength={most} placeholder={eg} aria-label="What should change" onChange={e => setReason(e.target.value)} />
      {error ? <div className={s.error} role="alert">{error}</div> : null}
      <div className={s.stepBtns}>
        <button type="button" className={`${s.btn} ${s.ghost} ${s.back}`} disabled={pending} onClick={() => go('choose')}>Back</button>
        <button type="button" className={`${s.btn} ${s.dark}`} disabled={pending || !said} onClick={() => answer('changes')}>{pending ? 'Sending…' : 'Send to the team'}</button>
      </div>
    </div>
  )
}
