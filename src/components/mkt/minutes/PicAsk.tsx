'use client'

import { useState, type FormEvent } from 'react'
import { whatsappOk } from '@/lib/marketing/project'
import f from '../frame/frame.module.css'
import s from './minutes.module.css'

/** Who approves the minutes, asked once as they are finished: a name and a WhatsApp, where their link goes. */
export default function PicAsk({ was, go, onGo }: { was: { name: string; wa: string }; /** What its button does. */ go: string; onGo: (pic: { name: string; wa: string }) => void }) {
  const [name, setName] = useState(was.name)
  const [wa, setWa] = useState(was.wa)
  const ok = !!name.trim() && whatsappOk(wa)
  const send = (e: FormEvent) => {
    e.preventDefault()
    if (ok) onGo({ name: name.trim(), wa: wa.trim() })
  }
  return (
    <form className={s.pic} onSubmit={send}>
      <input className={s.ans} data-first="" placeholder="PIC’s name" aria-label="PIC’s name" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
      <input className={s.ans} placeholder="WhatsApp" aria-label="PIC’s WhatsApp" type="tel" maxLength={40} value={wa} onChange={e => setWa(e.target.value)} />
      <button type="submit" className={`${f.btn} ${f.dark}`} disabled={!ok}>{go}</button>
    </form>
  )
}
