'use client'

import { useEffect, useRef, useState } from 'react'
import { corrected, heardAt, listenable, tidy } from '@/lib/leads/voice/correct'
import type { Fix } from './VoiceWords'
import s from './voice-words.module.css'

/**
 * A word of a voice note, put right (2027-01-02, mig 20270110110000): what was heard, to be typed over, and whether ElevenLabs is to listen for it from
 * now on. In the computer's small window and the phone's sheet. Saved as it is, a doubtful word is confirmed.
 */
export default function VoiceFix({ fix, phone = false, onSave, onClose }: {
  fix: Fix
  phone?: boolean
  /** The whole text as it is now, and the word to listen for, if any. Why not, or null once it is kept. */
  onSave: (now: string, listen: string) => Promise<string | null>
  onClose: () => void
}) {
  const [typed, setTyped] = useState(() => heardAt(fix.words, fix.span))
  const [listen, setListen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const box = useRef<HTMLInputElement>(null)
  // A frame later: the window is hidden until it knows where it stands, and what is hidden takes no cursor.
  useEffect(() => {
    const soon = requestAnimationFrame(() => { box.current?.focus({ preventScroll: true }); box.current?.select() })
    return () => cancelAnimationFrame(soon)
  }, [])
  const word = tidy(typed), now = corrected(fix.words, fix.span, typed), may = listenable(typed), heed = listen && may
  const idle = busy || !word || (now === fix.words && !heed)
  const save = async () => {
    setBusy(true)
    setError('')
    const why = await onSave(now, heed ? word : '')
    if (why) { setBusy(false); setError(why) }
  }
  return (
    <form className={s.fix} data-phone={phone || undefined} onSubmit={e => { e.preventDefault(); if (!idle) void save() }}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <input ref={box} className={s.fixBox} aria-label="What is said" value={typed} maxLength={200} autoComplete="off" onChange={e => setTyped(e.target.value)} />
      <label className={s.fixTick} data-off={!may || undefined}>
        <input type="checkbox" checked={heed} disabled={!may} onChange={e => setListen(e.target.checked)} />
        <span>Listen for it from now on</span>
      </label>
      {error ? <span className={s.fixError} role="alert">{error}</span> : null}
      <div className={s.fixFoot}>
        <button type="button" className={s.fixNo} onClick={onClose}>Cancel</button>
        <button type="submit" className={s.fixYes} disabled={idle}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  )
}
