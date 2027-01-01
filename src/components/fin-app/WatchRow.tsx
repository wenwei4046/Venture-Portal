'use client'

import { useEffect, useState } from 'react'
import { HrIcon } from '@/components/hrv/icons'
import { PUSH_WORDS } from '@/components/pwa/push-client'
import { turnWatchOff, turnWatchOn, watchPhone, type WatchPhone, type WatchState } from '@/components/pwa/watch-phone'
import { WATCH_URL } from '@/lib/watch/config'
import s from './fin-app.module.css'

const WORDS: Readonly<Record<WatchState, string>> = { ...PUSH_WORDS, on: 'On', waiting: 'Waiting to be accepted' }

/**
 * Profile › *This phone* › *Outage alerts* (2027-01-01): this phone rings when Venture or its database stops. They come from the
 * watch outside Venture (watch/), so the switch signs the phone up with the watch itself (components/pwa/watch-phone.ts). Turned
 * on, the phone waits: the second row opens the watch's page, behind Cloudflare Access, and carries the phone there to be taken in
 * — the same four digits stand on both.
 */
export default function WatchRow() {
  const [phone, setPhone] = useState<WatchPhone | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let here = true
    const look = () => void watchPhone().then((p) => { if (here) setPhone(p) }).catch(() => undefined)
    look()
    // Back from the watch's page, where it may have been accepted.
    const back = () => { if (document.visibilityState === 'visible') look() }
    document.addEventListener('visibilitychange', back)
    return () => {
      here = false
      document.removeEventListener('visibilitychange', back)
    }
  }, [])
  if (phone === null || phone.state === 'unsupported') return null
  const { state, code, join, reason } = phone
  const on = state === 'on' || state === 'waiting'
  const press = () => {
    setBusy(true)
    // The phone's question is asked inside the press itself: turnWatchOn asks before it awaits anything.
    void (on ? turnWatchOff() : turnWatchOn()).then(setPhone).finally(() => setBusy(false))
  }
  return (
    <>
      <button type="button" className={s.menuRow} onClick={press} disabled={busy || state === 'install' || state === 'denied'} aria-pressed={on}>
        <span className={`${s.menuIcon} ${s.walnut}`}>
          <HrIcon name="buoy" size={16} />
        </span>
        <span className={s.menuText}>
          <span className={s.menuLabel}>Outage alerts</span>
          <span className={s.menuSub}>{WORDS[state]}</span>
        </span>
        <span className={s.pushSwitch} data-on={on ? 'true' : undefined} data-busy={busy ? 'true' : undefined} aria-hidden="true" />
      </button>
      {reason ? (
        <p role="alert" className={s.pushReason}>
          {reason}
        </p>
      ) : null}
      {on ? (
        <a className={s.menuRow} href={`${WATCH_URL}/status${state === 'waiting' && join ? `?join=${join}` : ''}`} target="_blank" rel="noopener noreferrer">
          <span className={`${s.menuIcon} ${s.walnut}`}>
            <HrIcon name="eye" size={16} />
          </span>
          <span className={s.menuText}>
            <span className={s.menuLabel}>{state === 'waiting' ? `Accept this phone · ${code ?? ''}` : 'Open the watch'}</span>
          </span>
          <span className={s.menuChev} aria-hidden="true">
            ›
          </span>
        </a>
      ) : null}
    </>
  )
}
