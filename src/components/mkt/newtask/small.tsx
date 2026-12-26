'use client'

import { useEffect, useRef, useState } from 'react'
import { waOk, type TaskForm } from '@/lib/marketing/new-task'
import type { DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { composing } from '../flow/lists'
import t from '../task/page.module.css'
import s from './newtask.module.css'

// New Task's two small windows: its brief, and — where its company names none — the PIC who says yes on their link.

/** Kept as it is typed: a press elsewhere closes it, and nothing is lost. */
export const briefList = (text: string, put: (v: string) => void): DropList => ({ label: 'Brief', body: ({ close }) => <Brief text={text} put={put} done={() => close(true)} /> })

function Brief({ text, put, done }: { text: string; put: (v: string) => void; done: () => void }) {
  const [v, setV] = useState(text)
  // The list keeps the focus for itself as it opens: here one goes on writing at once.
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = box.current
    el?.focus({ preventScroll: true })
    el?.setSelectionRange(el.value.length, el.value.length)
  }, [])
  return (
    <>
      <div className={t.giveHead}><b>Brief</b></div>
      <textarea ref={box} className={s.words} aria-label="Brief" maxLength={4000} value={v} onChange={e => { setV(e.target.value); put(e.target.value) }} />
      <div className={s.wordsFoot}><button type="button" className={`${f.btn} ${f.dark}`} onClick={done}>Done</button></div>
    </>
  )
}

type Pic = NonNullable<TaskForm['pic']>
export const picList = (now: Pic | null, go: (pic: Pic) => void): DropList => ({ label: 'PIC', end: true, body: ({ close }) => <PicIn now={now} go={pic => { close(true); go(pic) }} /> })

function PicIn({ now, go }: { now: Pic | null; go: (pic: Pic) => void }) {
  const [name, setName] = useState(now?.name ?? '')
  const [whatsapp, setWhatsapp] = useState(now?.whatsapp ?? '')
  const ready = !!name.trim() && waOk(whatsapp)
  const press = () => { if (ready) go({ name: name.trim(), whatsapp: whatsapp.trim() }) }
  return (
    <div className={s.picIn} onKeyDown={e => { if (e.key === 'Enter' && !composing(e)) { e.preventDefault(); press() } }}>
      <input type="text" placeholder="PIC name" aria-label="PIC name" maxLength={80} value={name} onChange={e => setName(e.target.value)} />
      <input type="tel" placeholder="WhatsApp" aria-label="WhatsApp" maxLength={30} value={whatsapp} onChange={e => setWhatsapp(e.target.value)} />
      <div className={s.wordsFoot}><button type="button" className={`${f.btn} ${f.dark}`} disabled={!ready} onClick={press}>Create</button></div>
    </div>
  )
}
