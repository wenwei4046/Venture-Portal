'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { officeToday } from '@/lib/office-time'
import { birthdayOn, type BuddyData } from '@/lib/marketing/buddy/data'
import type { BuddyEngine, Host, MenuItem } from '@/lib/marketing/buddy/engine'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import BuddyNews, { type Letter } from './BuddyNews'
import BuddySettings from './BuddySettings'
import { keepCorner, type Corner } from './corner'
import { ateSnack, buddies, buddiesStand, buddyFailed, onBuddySettings, readBuddies, useBuddies } from './store'
import './buddy.css'

// Working Buddy on the page (InHub's js/buddy.js, 2026-12-23): it reads the work and the person's choice, starts the little
// ones (lib/marketing/buddy/engine.ts, fetched only here), and tells them when something changed — a read by the browser on
// the person's own session after each page, each write that came back, and when the window is looked at again. They react
// only to what the person has just done: a teammate's work that arrives while nobody presses anything fills the plate,
// and nobody says a word about it. On the view's pages one of them brings the newest comment nobody has read (BuddyNews.tsx).

const JUST_NOW = 15_000
interface Menu { items: MenuItem[]; x: number; y: number; pick: (v: string) => void }
interface Toast { text: string; act?: { label: string; run: () => void } }

export interface BuddyHostProps {
  /** Whose they are. */
  viewer: string
  /** Changes when the page did: another page, or the same one drawn again after a write. */
  beat: unknown
  /** Opens their settings where the view keeps its own (Marketing's Settings); none: a window here. */
  onSettings?: (at: 'who' | BuddyKind) => void
  /** On the view's pages (27 Dec 2026): they make way for what is there (corner.ts), and are in their house — not in the
   * corner — while it is open. None: they stand as they always did, the phone app's Space. */
  page?: { indoors: boolean; space: boolean }
}

export default function BuddyHost({ viewer, beat, onSettings, page }: BuddyHostProps) {
  const data = useBuddies()
  const engine = useRef<BuddyEngine | null>(null)
  const pressed = useRef(0)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [settings, setSettings] = useState<'who' | BuddyKind | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const open = useRef({ menu: false, settings: false })
  open.current = { menu: !!menu, settings: !!settings }
  const ask = useRef<(at: 'who' | BuddyKind) => void>(setSettings)
  ask.current = onSettings ?? setSettings
  const corner = useRef<Corner | null>(null)
  const letter = useRef<Letter | null>(null)
  const where = useRef(page)
  where.current = page
  const indoors = !!page?.indoors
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

  // The engine: once, with the first read — taken down with the page's shell.
  useEffect(() => {
    let gone = false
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
        return { buddy: where.current?.indoors ? { ...d.set, on: false } : d.set, fed: d.fed }
      },
      eaten: ateSnack,
      toast: (text, ms, act) => later({ text, act }, ms),
      untoast: () => later(null),
      menu: (items, at, pick) => setMenu({ items, ...at, pick }),
      menuOpen: () => open.current.menu,
      closeMenu: () => setMenu(null),
      settings: at => ask.current(at),
      busy: () => open.current.settings || !!document.querySelector('[role="dialog"][aria-modal="true"]:not([aria-hidden="true"])'),
      here: some => document.body.classList.toggle('has-bd', some),
      room: e => corner.current?.mayTalk(e) ?? true,
      unseen: () => corner.current?.hidden() ?? false,
      mail: () => letter.current?.id ?? '',
      openMail: () => letter.current?.open(),
    }
    buddiesStand(k => void engine.current?.call(k))
    void (async () => {
      if (!(await readBuddies()) || gone || !out) return
      try {
        const { createBuddy } = await import('@/lib/marketing/buddy/engine')
        if (gone) return
        const made = createBuddy(host)
        engine.current = made
        if (where.current) corner.current = keepCorner({ standing: made.standing, hush: made.hush, phone: () => !!where.current?.space })
        await made.start(viewer)
        if (!gone && engine.current?.failed()) buddyFailed('draw')
      } catch {
        if (!gone) buddyFailed('load')
      }
    })()
    return () => {
      gone = true
      later(null)
      corner.current?.stop()
      corner.current = null
      engine.current?.destroy()
      engine.current = null
      buddiesStand(null)
      document.body.classList.remove('has-bd')
    }
  }, [viewer, out])

  // Their choice changed, or they went into their house or came out: whoever should be here comes, the others leave.
  const set = data?.set
  useEffect(() => { if (set) engine.current?.look() }, [set, indoors])
  useEffect(() => corner.current?.look(), [beat])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    void read()
  }, [beat, read])
  useEffect(() => {
    const press = () => { pressed.current = Date.now() }
    const back = () => { if (document.visibilityState === 'visible') void read() }
    const again = () => void read()
    window.addEventListener('pointerup', press, true)
    window.addEventListener('keydown', press, true)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('mkt:shell-reload', again)
    return () => {
      window.removeEventListener('pointerup', press, true)
      window.removeEventListener('keydown', press, true)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('mkt:shell-reload', again)
    }
  }, [read])
  useEffect(() => onBuddySettings(at => ask.current(at ?? 'who')), [])

  const close = useCallback(() => setSettings(null), [])
  const onNews = useCallback((n: Letter | null) => { letter.current = n; engine.current?.mail() }, [])
  return (
    <>
      {page ? <BuddyNews beat={beat} onNews={onNews} /> : null}
      {settings && data ? <BuddySettings at={settings} onClose={close} /> : null}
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
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose()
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
