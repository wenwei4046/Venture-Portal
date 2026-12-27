'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useEscape } from '@/components/hrv/overlay'
import { whenIdle } from '@/lib/idle'
import { officeToday } from '@/lib/office-time'
import { birthdayOn, type BuddyData } from '@/lib/marketing/buddy/data'
import type { BuddyEngine, Host, MenuItem } from '@/lib/marketing/buddy/engine'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import { usePulse } from '../shell/pulse'
import { apart } from './apart'
import { keepCorner, type Corner } from './corner'
import { useNews } from './news'
import { ateSnack, buddies, buddiesStand, buddyFailed, readBuddies, useBuddies } from './store'
import './buddy.css'

// Working Buddy on the page (InHub's js/buddy.js, 2026-12-23): it reads the work and the person's choice, starts the little
// ones (lib/marketing/buddy/engine.ts, fetched only here), and tells them when something changed — a read by the browser on
// the person's own session after a write that came back, and with another page or the window looked at again once it is a minute
// old (shell/pulse.ts). They react
// only to what the person has just done: a teammate's work that arrives while nobody presses anything fills the plate,
// and nobody says a word about it. Whoever wrote to the person sends their own buddy over to say so (news.ts).

const JUST_NOW = 15_000
interface Menu { items: MenuItem[]; x: number; y: number; pick: (v: string) => void }
interface Toast { text: string; act?: { label: string; run: () => void } }

export interface BuddyHostProps {
  /** Whose they are. */
  viewer: string
  /** The page's address: with another one they read again, once they are a minute old. */
  at: string
  /** Changes when the page did, another or this one drawn again: they look for their place on it. */
  place?: unknown
  /** Opens their settings, where the view keeps its own. */
  onSettings: (at: 'who' | BuddyKind) => void
  /** Opens the bell: what somebody wrote stands in several places. */
  onBell: () => void
  /** Where one is (27 Dec 2026): in their house while it is open, not in the corner; on a phone out on My Space alone. */
  page: { indoors: boolean; space: boolean }
}

export default function BuddyHost({ viewer, at, place = at, onSettings, onBell, page }: BuddyHostProps) {
  const data = useBuddies()
  const engine = useRef<BuddyEngine | null>(null)
  const pressed = useRef(0)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const open = useRef(false)
  open.current = !!menu
  const ask = useRef(onSettings)
  ask.current = onSettings
  const corner = useRef<Corner | null>(null)
  const news = useNews({ page: at, off: data?.set.on === false, onBell, changed: () => engine.current?.news() })
  const where = useRef(page)
  where.current = page
  const { indoors } = page
  // The engine — and its 3D — is fetched once somebody is out of the house.
  const [out, setOut] = useState(!indoors)
  if (!indoors && !out) setOut(true)

  const read = useCallback(async () => {
    const was = buddies()
    const now = await readBuddies()
    const e = engine.current
    if (!e || !now) return
    if (was && was !== now && Date.now() - pressed.current < JUST_NOW) e.saw(...mine(was, now))
    else e.serve()
  }, [])
  const { now, due, touch } = usePulse(() => void read(), { on: ['wrote'] })

  // The engine: once, with the first read — taken down with the page's shell.
  useEffect(() => {
    let gone = false
    let off = () => {}
    const later = (t: Toast | null, ms = 0) => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
      toastTimer.current = t ? setTimeout(() => setToast(null), ms) : null
      setToast(t)
    }
    const host: Host = {
      called: () => buddies()?.first ?? '',
      birthday: () => birthdayOn(buddies()?.bday ?? '', officeToday()),
      tasks: () => buddies()?.tasks ?? [],
      today: () => officeToday(),
      look: () => {
        const d = buddies() as BuddyData
        return { buddy: where.current.indoors ? { ...d.set, on: false } : d.set, fed: d.fed }
      },
      eaten: ateSnack,
      toast: (text, ms, act) => later({ text, act }, ms),
      untoast: () => later(null),
      menu: (items, at, pick) => setMenu({ items, ...at, pick }),
      menuOpen: () => open.current,
      closeMenu: () => setMenu(null),
      settings: at => ask.current(at),
      busy: () => !!document.querySelector('[role="dialog"][aria-modal="true"]:not([aria-hidden="true"])'),
      here: some => document.body.classList.toggle('has-bd', some),
      room: (e, more) => corner.current?.mayTalk(e, more) ?? true,
      unseen: () => corner.current?.hidden() ?? false,
      rise: () => corner.current?.rise(),
      calls: news.calls,
      openCall: news.open,
      apart: (call, kind, open, end) => (corner.current ? apart(corner.current, call, kind, open, end) : null),
    }
    buddiesStand(k => void engine.current?.call(k))
    touch()
    void (async () => {
      if (!(await readBuddies(true)) || gone || !out) return
      // In the Marketing app the page comes first: the engine and their bodies are a megabyte and more, and Tasks is where one begins.
      if (document.querySelector('[data-mkt-app]')) await new Promise<void>(go => { off = whenIdle(go) })
      if (gone) return
      try {
        const { createBuddy } = await import('@/lib/marketing/buddy/engine')
        if (gone) return
        const made = createBuddy(host)
        engine.current = made
        corner.current = keepCorner({ standing: made.standing, hush: made.hush, phone: () => where.current.space })
        await made.start(viewer)
        if (!gone && engine.current?.failed()) buddyFailed('draw')
      } catch {
        if (!gone) buddyFailed('load')
      }
    })()
    return () => {
      gone = true
      off()
      later(null)
      corner.current?.stop()
      corner.current = null
      engine.current?.destroy()
      engine.current = null
      buddiesStand(null)
      document.body.classList.remove('has-bd')
    }
  }, [viewer, out, news, touch])

  // Their choice changed, or they went into their house or came out: whoever should be here comes, the others leave.
  const set = data?.set
  useEffect(() => { if (set) engine.current?.look() }, [set, indoors])
  useEffect(() => corner.current?.look(), [place])
  useEffect(() => { if (due()) now() }, [at, due, now])
  useEffect(() => {
    const press = () => { pressed.current = Date.now() }
    window.addEventListener('pointerup', press, true)
    window.addEventListener('keydown', press, true)
    return () => {
      window.removeEventListener('pointerup', press, true)
      window.removeEventListener('keydown', press, true)
    }
  }, [])

  return (
    <>
      {menu ? <BuddyMenu {...menu} onClose={() => setMenu(null)} /> : null}
      {toast ? createPortal(
        <div className="bd-skin bd-toast" role="status">
          <span>{toast.text}</span>
          {toast.act ? <button type="button" onClick={toast.act.run}>{toast.act.label}</button> : null}
        </div>, document.body) : null}
    </>
  )
}

/** One's own stages before and after — a finished one that left only because its week is over was not deleted. */
export function mine(was: BuddyData, now: BuddyData): [BuddyData['tasks'], BuddyData['tasks']] {
  const here = new Set(now.tasks.map(t => t.id))
  return [was.tasks.filter(t => t.mine && (!t.done || here.has(t.id))), now.tasks.filter(t => t.mine)]
}

function BuddyMenu({ items, x, y, pick, onClose }: Menu & { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const { offsetWidth: w, offsetHeight: h } = el
    setAt({ left: Math.max(12, Math.min(x, window.innerWidth - w - 12)), top: Math.max(12, y + h > window.innerHeight - 12 ? y - h : y) })
    el.querySelector('button')?.focus()
  }, [x, y])
  useEscape(true, onClose)
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      e.preventDefault()
      const l = [...(box.current?.querySelectorAll('button') ?? [])]
      const i = l.indexOf(document.activeElement as HTMLButtonElement)
      l[(i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', key)
    }
  }, [onClose])
  return createPortal(
    <div ref={box} className={`bd-skin bd-menu${at ? ' show' : ''}`} role="menu" aria-label="Working Buddy" style={at ?? { left: 0, top: 0 }}>
      {items.map(i => (
        <button key={i.v} type="button" role="menuitem" className={i.sep ? 'sep' : ''} onClick={() => { onClose(); pick(i.v) }}>
          <span>{i.l}</span>
          {i.hint ? <small>{i.hint}</small> : null}
        </button>
      ))}
    </div>,
    document.body,
  )
}
