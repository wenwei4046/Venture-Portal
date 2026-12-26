'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CARE_LABEL, given } from '@/lib/marketing/buddy/words'
import { daysIn } from '@/lib/marketing/buddy/data'
import { LINES } from '@/lib/marketing/buddy/lines'
import { CARES, KINDS, MAX, NAME, nameOf, type BuddyKind, type BuddySet } from '@/lib/marketing/buddy/rules'
import { flash } from '@/components/hrv/toast'
import { buddies, callBuddy, chooseBuddies, readBuddies, useBuddies, useBuddyFailed } from './store'
import './buddy.css'

// Working Buddy's settings, InHub's My view › Working Buddy: shown or not, the twelve (up to three), a name each, when they
// talk, when they look after the person and of what — and the person's birthday, which InHub keeps in Profile. Every
// change is kept as it is made. In Marketing's view they are a tab of Settings (shell/MktSettings.tsx, 2026-12-26); the
// phone app opens them in this window of their own.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number) => String(n).padStart(2, '0')

export default function BuddySettings({ at, onClose }: { at: 'who' | BuddyKind; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [was] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus()
    return () => was?.focus?.()
  }, [was])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  return createPortal(
    <div className="bd-skin bd-window" data-buddy-settings="">
      <div className="bd-veil" onClick={onClose} aria-hidden="true" />
      <div ref={box} className="bd-sheet" role="dialog" aria-modal="true" aria-label="Working Buddy" tabIndex={-1}>
        <div className="bd-head">
          <h2>Working Buddy</h2>
          <button type="button" className="bd-x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="bd-scroll">
          <BuddyChoices at={at} />
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** The choices themselves, for the window they stand in; opened at one's name, that name is ready to be typed over. */
export function BuddyChoices({ at }: { at: 'who' | BuddyKind }) {
  const data = useBuddies()
  const failed = useBuddyFailed()
  const box = useRef<HTMLDivElement>(null)
  const [touch, setTouch] = useState(false)
  const here = !!data
  useEffect(() => {
    setTouch(!!window.matchMedia?.('(pointer: coarse)').matches)
    // A page they do not stand on has not read them yet.
    if (!buddies()) void readBuddies()
  }, [])
  useEffect(() => {
    const name = at === 'who' || !here ? null : box.current?.querySelector<HTMLInputElement>(`#bdn-${at}`)
    name?.focus()
    name?.select()
  }, [at, here])
  if (!data) return null
  const { set, bday } = data
  const choose = (k: BuddyKind) => {
    if (set.who.includes(k)) return chooseBuddies({ who: set.who.filter(x => x !== k) })
    if (set.who.length >= MAX) return flash('Three at a time. Tap one of them to send it home first.', 3200)
    chooseBuddies({ who: [...set.who, k], on: true })
    callBuddy(k)
  }
  const rename = (k: BuddyKind, typed: string) => {
    const name = nameOf(typed)
    const names = { ...set.names }
    // Its own name typed again is no name of yours.
    if (!name || [LINES[k].name, LINES[k].en, given(k)].includes(name)) delete names[k]
    else names[k] = name
    chooseBuddies({ names })
  }
  const [month, day] = bday ? bday.split('-').map(Number) : [0, 0]
  const born = (m: number, d: number) => chooseBuddies({}, m && d ? `${two(m)}-${two(Math.min(d, daysIn(m)))}` : '')
  return (
    <div ref={box}>
      <div className="bd-grp">
        <label className="bd-gr">
          <span>Show at the bottom right</span>
          <input type="checkbox" role="switch" className="bd-sw" checked={set.on} onChange={e => chooseBuddies({ on: e.target.checked })} />
        </label>
        <div className="bd-who" role="group" aria-label="Who">
          {KINDS.map(k => {
            const own = set.names[k]
            return (
              <button key={k} type="button" className={`bd-c${set.who.includes(k) ? ' on' : ''}`} aria-pressed={set.who.includes(k)} onClick={() => choose(k)}>
                <img src={`/buddies/${k}.webp`} alt="" width={132} height={132} loading="lazy" />
                <i>{LINES[k].sex}</i>
                <b>{own || LINES[k].name}</b>
                {own ? null : <em>{LINES[k].en}</em>}
                <small>{LINES[k].about}</small>
              </button>
            )
          })}
        </div>
        {set.who.map(k => (
          <div key={k} className="bd-gr">
            <label htmlFor={`bdn-${k}`}><img className="bd-f" src={`/buddies/${k}.webp`} alt="" />Name</label>
            <NameField key={set.names[k] ?? ''} kind={k} name={set.names[k] ?? ''} onName={rename} />
          </div>
        ))}
        <div className="bd-gr">
          <label htmlFor="bdTalk">Talks</label>
          <select id="bdTalk" value={set.talk} onChange={e => chooseBuddies({ talk: e.target.value as BuddySet['talk'] })}>
            <option value="all">After everything you do</option>
            <option value="big">Only at big moments</option>
          </select>
        </div>
        <div className="bd-gr">
          <label htmlFor="bdCare">Looks after you</label>
          <select id="bdCare" value={set.care} onChange={e => chooseBuddies({ care: e.target.value as BuddySet['care'] })}>
            <option value="hour">About every hour</option>
            <option value="half">About every half hour</option>
            <option value="off">Not at all</option>
          </select>
        </div>
        {set.care === 'off' ? null : (
          <div className="bd-k" role="group" aria-label="What they remind you of">
            {CARES.map(c => {
              const on = !set.skip.includes(c)
              return (
                <button key={c} type="button" className={on ? 'on' : ''} aria-pressed={on}
                  onClick={() => chooseBuddies({ skip: on ? [...set.skip, c] : set.skip.filter(x => x !== c) })}>
                  {CARE_LABEL[c]}
                </button>
              )
            })}
          </div>
        )}
      </div>
      <p className="bd-foot">
        {failed === 'draw' ? 'This browser cannot show them. ' : failed === 'load' ? 'Could not load them. Check the internet, then reload the page. ' : ''}
        Choose up to three. Leave a name empty to use its own. Finished work brings a snack: {touch ? 'tap' : 'click'} the plate to share it, or drag it to one of them.{' '}
        {touch
          ? 'Tap one to stroke it, drag it to carry it. Hold it down and let go: it takes off.'
          : 'Click one to stroke it, drag it to carry it, right-click it for more. Hold it down and let go: it takes off. Press B to send them home or call them back.'}
      </p>
      <div className="bd-grp">
        <div className="bd-gr">
          <span>Birthday</span>
          <span className="bd-born">
            <select aria-label="Birthday, day" value={day || ''} onChange={e => born(month || 1, Number(e.target.value))}>
              <option value="">Day</option>
              {Array.from({ length: daysIn(month) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
            <select aria-label="Birthday, month" value={month || ''} onChange={e => born(Number(e.target.value), day || 1)}>
              <option value="">Month</option>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </span>
        </div>
      </div>
      <p className="bd-foot">Your buddies call you by your name, and they never forget a birthday. Only you see it.</p>
    </div>
  )
}

function NameField({ kind, name, onName }: { kind: BuddyKind; name: string; onName: (k: BuddyKind, typed: string) => void }) {
  const [typed, setTyped] = useState(name)
  const done = () => { if (nameOf(typed) !== name) onName(kind, typed) }
  return (
    <input id={`bdn-${kind}`} className="bd-n" maxLength={NAME} autoComplete="off" placeholder={given(kind)} value={typed}
      onChange={e => setTyped(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
  )
}
