'use client'

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { byPart, namedIn, PART_TOP, QUOTE_MAX, spotAt, talkAsked, type TalkDoc, type TalkSay, type TalkSpot, type TalkThread } from '@/lib/marketing/talk'
import { writeMktTalk, type TalkWrite } from '@/lib/marketing/talk-actions'
import type { DropItem, DropList, Pressed } from '../frame/Drop'
import { useSay } from '../frame/Say'
import Box from './Box'
import { keepDraft } from './drafts'
import { askCounts, countsOf, hostTalk, justRead, onlyLooking, readNow, readTalk } from './store'

// Comments on a page of Marketing's (Marketing View v2, 2026-12-27 — note 07; the prototype's `Talk`): on any part of it, by a
// right click or a finger held; the mark stays where it was written, on a photo on the very spot; the conversation opens beside
// it. A page wraps itself in <Talk page="…its ID">, names its parts (`data-part`, `data-name`, `data-to`, `data-shot`), puts
// <Marks part="…"> where the marks of each stand and <TalkAll> in its head, and hands its right click to `useTalk().menu`. A
// list wraps itself in <Talk> without a page: a comment on a row is about the whole of what the row is.
//
// All of it is read in the browser (store.ts); what is said stands there at once and is sent after.

/** Where a new one was asked for: a point of a part, which may scroll. */
export interface Anchor { el: HTMLElement; dx: number; dy: number }
export interface Fresh extends TalkSpot {
  page: string
  /** What it is called while its part has no name: the row it is about. */
  title: string
  /** Whose the part is. */
  to: string
  anchor: Anchor
  /** Asked for on the photo opened large. */
  large: boolean
}
/** What stands open: a conversation, one about to begin, or all of the page's. `came`: an address asked for it, nobody pressed it yet. */
export type TalkOpen = { id: string; from?: Anchor; came?: boolean } | { fresh: Fresh } | { list: true }

type Found = { el: HTMLElement; list: DropList } | null
export interface TalkHands {
  /** What a right click opens: *Comment* first, then the page's own lines — words that were selected are kept, or copied. */
  menu: (el: HTMLElement, at: Pressed, own: Found) => Found
  /** *Comment* on what a row of a list is, to go before the row's own lines; none while viewing as somebody. */
  row: (el: HTMLElement, at: Pressed, of: { code: string; name: string }) => DropItem[]
  show: (open: TalkOpen | null) => void
  /** Says that a part is on the page: its marks stand there. */
  stands: (part: string) => () => void
  uid: string
}
interface TalkState { doc: TalkDoc | null; by: ReadonlyMap<string, readonly TalkThread[]>; open: TalkOpen | null }

const NONE: TalkState = { doc: null, by: new Map(), open: null }
const HandsContext = createContext<TalkHands>({ menu: (_el, _at, own) => own, row: () => [], show: () => undefined, stands: () => () => undefined, uid: '' })
const StateContext = createContext<TalkState>(NONE)
export const useTalk = () => useContext(HandsContext)
export const useTalkState = () => useContext(StateContext)
/** In a list: the page a comment stands open on, by its ID — its row is marked meanwhile. */
export function useTalkOn(): string | null {
  const { doc, open } = useContext(StateContext)
  return open ? ('fresh' in open ? open.fresh.page : doc?.code ?? null) : null
}

const WHOLE: TalkSpot = { part: PART_TOP, name: '', x: null, y: null, quote: null }
const UNSENT = 'It could not be sent. Please try again.'
/** How often it is read again: with a conversation open, and else. */
const NEAR = 20_000
const FAR = 60_000

/** On its way: it stands in its conversation meanwhile. */
interface Sending { page: string; thread: string; spot: TalkSpot | null; say: TalkSay }

/** A page's conversations with what is still on its way. */
function withSending(read: TalkDoc | null, sending: readonly Sending[]): TalkDoc | null {
  if (!sending.length) return read
  const doc: TalkDoc = read ?? { kind: 'task', id: '', code: sending[0].page, name: '', user: '', me: null, people: [], threads: [] }
  let threads = doc.threads
  for (const s of sending) {
    const was = threads.find(t => t.id === s.thread)
    if (was?.says.some(m => m.id === s.say.id)) continue
    const now: TalkThread = was ? { ...was, doneAt: null, doneBy: null, says: [...was.says, s.say] }
      : { ...(s.spot ?? WHOLE), id: s.thread, gone: null, doneAt: null, doneBy: null, fresh: false, says: [s.say] }
    threads = [now, ...threads.filter(t => t !== was)]
  }
  return { ...doc, threads }
}

/** Where on the photo a point is: of the photo as it was shot, whatever the tile cuts off. */
function spotOn(shot: HTMLElement | null, at: Pressed): { x: number; y: number } | null {
  const media = shot?.querySelector<HTMLImageElement | HTMLVideoElement>('img, video')
  // A line that only names its photo: the middle, until its spot is picked on it.
  if (!media) return shot?.dataset.src ? { x: 0.5, y: 0.5 } : null
  const box = media.getBoundingClientRect()
  if (!box.width || !box.height) return null
  const ratio = media instanceof HTMLVideoElement ? media.videoWidth / media.videoHeight : media.naturalWidth / media.naturalHeight
  return spotAt({ x: at.x - box.left, y: at.y - box.top }, { w: box.width, h: box.height }, ratio, shot?.dataset.shot === 'contain' ? 'contain' : 'cover')
}

const anchorOn = (el: HTMLElement, at: { x: number; y: number }): Anchor => {
  const box = el.getBoundingClientRect()
  return { el, dx: at.x - box.left, dy: at.y - box.top }
}
const copy = (words: string) => navigator.clipboard.writeText(words)
/** The address without what it asked to open; the rest of it, and what the browser keeps with it, stay. */
const forgetHash = () => window.history.replaceState({ ...(window.history.state ?? {}), __NA: undefined }, '', window.location.pathname + window.location.search)

export default function Talk({ page = null, first = null, start = null, children }: {
  /** The page's own ID; none in a list, where a row says whose. */
  page?: string | null
  /** What stands there before it is read. */
  first?: TalkDoc | null
  /** The conversation it opens with: the one a tapped notice is about. */
  start?: string | null
  children: ReactNode
}) {
  const uid = useId()
  const nested = !!useContext(HandsContext).uid
  const { say, said } = useSay()
  const [read, setRead] = useState(first)
  const [sending, setSending] = useState<readonly Sending[]>([])
  const [open, setOpen] = useState<TalkOpen | null>(null)
  const [asked, setAsked] = useState<{ id: string } | { list: true } | null>(start ? { id: start } : null)
  /** What was typed and could not be sent is back in its place. */
  const [again, setAgain] = useState(0)
  const doc = useMemo(() => {
    const of = page ?? read?.code ?? sending.at(-1)?.page
    return withSending(read, sending.filter(s => s.page === of))
  }, [page, read, sending])
  const now = useRef({ doc, open, page })
  now.current = { doc, open, page }

  // ── Read ──
  /** The page whose conversations are held: this one, or the row's that was commented on last. */
  const held = useRef(page)
  const turn = useRef(0)
  const settled = useRef(0)
  /** As the database has it: nothing that was asked for before may take its place. */
  const take = useCallback((got: TalkDoc | null, asked_ = ++turn.current) => {
    if (asked_ < settled.current) return
    settled.current = asked_
    const seen = got && { ...got, threads: got.threads.map(t => (t.fresh && justRead(t.id) ? { ...t, fresh: false } : t)) }
    setRead(seen)
    if (seen) countsOf(seen)
  }, [])
  const load = useCallback(async (key: string) => {
    held.current = key
    const from = ++turn.current
    const got = await readTalk(key)
    if (got !== undefined && held.current === key) take(got, from)
  }, [take])
  useEffect(() => {
    if (page) void load(page)
  }, [page, load])
  const near = !!open
  useEffect(() => {
    const look = () => {
      const key = page ?? (near ? held.current : null)
      if (key && document.visibilityState === 'visible') void load(key)
    }
    const beat = window.setInterval(look, near ? NEAR : FAR)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearInterval(beat)
      document.removeEventListener('visibilitychange', look)
    }
  }, [page, near, load])

  // ── Written ──
  const write = useCallback(async (what: TalkWrite) => {
    const r = await writeMktTalk(what).catch(() => ({ ok: false as const, reason: UNSENT }))
    if (r.ok && r.talk && (!now.current.page || r.talk.id === now.current.doc?.id || !now.current.doc?.id)) {
      held.current = now.current.page ?? r.talk.code
      take(r.talk)
    } else if (r.ok && r.talk) countsOf(r.talk)
    if (!r.ok) say(r.reason)
    return r
  }, [say, take])
  /** Read by whoever pressed it: here, on its row, in the bell. */
  const marking = useRef(new Set<string>())
  const markRead = useCallback((id: string) => {
    if (!now.current.doc?.threads.find(t => t.id === id)?.fresh || marking.current.has(id) || onlyLooking()) return
    // Pressed in the bell a moment ago: said there already.
    const told = justRead(id)
    readNow([id])
    setRead(d => {
      const next = d && { ...d, threads: d.threads.map(t => (t.id === id ? { ...t, fresh: false } : t)) }
      if (next) countsOf(next)
      return next
    })
    if (told) return
    marking.current.add(id)
    void writeMktTalk({ do: 'read', threads: [id] }).catch(() => ({ ok: false as const })).then(r => {
      marking.current.delete(id)
      if (!r.ok) return
      window.dispatchEvent(new Event('mkt:shell-reload'))
      void askCounts(true)
    })
  }, [])
  const show = useCallback((next: TalkOpen | null) => {
    const was = now.current.open
    // Opened by its address, and looked at: closed, or left for another, it was read.
    if (was && 'id' in was && was.came) markRead(was.id)
    setOpen(next)
    if (next && 'id' in next) markRead(next.id)
  }, [markRead])
  /** Somebody else took back the last of it. */
  const lost = !!open && 'id' in open && !!doc && !doc.threads.some(t => t.id === open.id)
  useEffect(() => { if (lost) setOpen(null) }, [lost])
  const send = (words: string, draft: string) => {
    if (!open) return
    const fresh = 'fresh' in open ? open.fresh : null
    const key = fresh?.page ?? doc?.code ?? page
    if (!key) return
    const thread = 'id' in open ? open.id : crypto.randomUUID()
    const people = doc?.people ?? []
    const spot = 'id' in open ? null : fresh ? { part: fresh.part, name: fresh.name, x: fresh.x, y: fresh.y, quote: fresh.quote } : WHOLE
    const mine: TalkSay = { id: crypto.randomUUID(), by: doc?.me ?? null, who: people.find(p => p.id === doc?.me)?.name ?? 'Me', mine: true, body: words, names: namedIn(words, people), at: new Date().toISOString() }
    const item: Sending = { page: key, thread, spot, say: mine }
    const was = open
    setSending(l => [...l, item])
    if (!('id' in open)) setOpen({ id: thread, from: fresh?.anchor })
    void write({ do: 'say', page: key, thread, say: mine.id, body: words, names: mine.names, ...(spot ? { at: spot } : {}) }).then(r => {
      setSending(l => l.filter(x => x !== item))
      if (r.ok) return void askCounts(true)
      // Not sent: the words stand where they were typed.
      keepDraft(doc?.user ?? '', draft, words)
      setAgain(n => n + 1)
      const at = now.current.open
      if (at && 'id' in at && at.id === thread && spot) setOpen(was)
    })
  }
  const done = (t: TalkThread, on: boolean) => {
    const put = (is: boolean) => setRead(d => d && { ...d, threads: d.threads.map(x => (x.id === t.id ? { ...x, doneAt: is ? new Date().toISOString() : null, doneBy: null, fresh: is ? false : x.fresh } : x)) })
    const go = async (is: boolean) => {
      put(is)
      if (!(await write({ do: 'done', thread: t.id, on: is })).ok) put(!is)
    }
    if (on) {
      markRead(t.id)
      setOpen(null)
      say('Resolved', () => void go(false))
    }
    void go(on)
  }
  const cut = (t: TalkThread, m: TalkSay) => {
    const last = t.says.length === 1
    setRead(d => d && { ...d, threads: d.threads.flatMap(x => (x.id !== t.id ? [x] : last ? [] : [{ ...x, says: x.says.filter(y => y.id !== m.id) }])) })
    if (last) setOpen(null)
    const gone = write({ do: 'cut', say: m.id, on: true })
    void gone.then(r => { if (!r.ok && held.current) void load(held.current) })
    say('Deleted', () => void gone.then(r => (r.ok ? write({ do: 'cut', say: m.id, on: false }) : undefined)))
  }

  // ── The parts that are on the page ──
  const parts = useRef(new Map<string, number>())
  const [drawn, setDrawn] = useState(0)
  const stands = useCallback((part: string) => {
    const all = parts.current
    all.set(part, (all.get(part) ?? 0) + 1)
    setDrawn(n => n + 1)
    return () => {
      const left = (all.get(part) ?? 1) - 1
      if (left) all.set(part, left)
      else all.delete(part)
      setDrawn(n => n + 1)
    }
  }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `drawn` says that the parts changed
  const by = useMemo(() => byPart(doc?.threads ?? [], new Set(parts.current.keys())), [doc, drawn])

  // ── Asked for by the address, by the bell, by a row's bubble ──
  useEffect(() => {
    if (!page || nested) return
    const look = () => {
      const to = talkAsked(window.location.hash)
      if (!to) return
      forgetHash()
      setAsked(to)
    }
    look()
    window.addEventListener('hashchange', look)
    return () => window.removeEventListener('hashchange', look)
  }, [page, nested])
  useEffect(() => {
    if (!asked || !read || (page && read.code !== page && read.id !== page)) return
    setAsked(null)
    if ('list' in asked) setOpen({ list: true })
    else if (read.threads.some(t => t.id === asked.id)) setOpen({ id: asked.id, came: true })
    else say('That comment is not there any more')
  }, [asked, read, page, say])
  useEffect(() => (page ? hostTalk((code, thread) => {
    const { doc: d } = now.current
    if (code !== page && code !== d?.code) return false
    if (!thread) show({ list: true })
    else if (d?.threads.some(t => t.id === thread)) show({ id: thread })
    // Said since it was read.
    else void load(page).then(() => setAsked({ id: thread }))
    return true
  }) : undefined), [page, show, load])

  // ── A right click ──
  const hands = useMemo<TalkHands>(() => {
    const words = (el: HTMLElement, at: Pressed) => {
      const sel = at.words ? getSelection() : null
      return sel && [sel.anchorNode, sel.focusNode].some(n => n && el.contains(n)) ? at.words.replace(/\s+/g, ' ').slice(0, QUOTE_MAX) : null
    }
    const comment = (fresh: Fresh): DropItem => ({ name: 'Comment', icon: 'talk', do: () => {
      // In a list: whose people may be named, and what was said there already.
      if (now.current.page !== fresh.page && now.current.doc?.code !== fresh.page) {
        setRead(null)
        void load(fresh.page)
      }
      show({ fresh })
    } })
    const items = (el: HTMLElement, at: Pressed): DropItem[] => {
      const part = el.closest<HTMLElement>('[data-part]')
      const shot = el.closest<HTMLElement>('[data-shot]')
      const spot = spotOn(shot, at)
      const key = now.current.page ?? now.current.doc?.code
      const on = shot ?? part ?? el
      const link = !shot && el.closest<HTMLAnchorElement>('a[target]')
      return [
        ...(key && !onlyLooking() ? [comment({
          page: key, part: part?.dataset.part || PART_TOP, name: part?.dataset.name ?? '', title: '', to: part?.closest<HTMLElement>('[data-to]')?.dataset.to ?? '', quote: words(part ?? el, at),
          x: spot?.x ?? null, y: spot?.y ?? null, anchor: anchorOn(on, at), large: !!el.closest('[data-see]'),
        })] : []),
        ...(at.words ? [{ name: 'Copy', icon: 'copy' as const, do: () => void copy(at.words).then(() => say('Copied'), () => undefined) }] : []),
        ...(link ? [{ name: 'Copy link', icon: 'link' as const, do: () => void copy(link.href).then(() => say('Copied'), () => say(link.href)) }] : []),
      ]
    }
    return {
      uid, show, stands,
      menu: (el, at, own) => {
        if (at.typing) return null
        const mine = items(el, at)
        if (!mine.length) return own
        const on = el.closest<HTMLElement>('[data-shot], [data-part]') ?? el
        if (at.words || !own) return { el: own?.el ?? on, list: { label: mine[0].name, items: mine } }
        return { el: own.el, list: { ...own.list, items: [...mine, ...(own.list.items ?? []).map((o, i) => (i ? o : { ...o, gap: true }))] } }
      },
      row: (el, at, of) => (onlyLooking() ? [] : [comment({ ...WHOLE, page: of.code, title: of.name, to: '', anchor: anchorOn(el, at), large: false })]),
    }
  }, [uid, show, stands, load, say])
  const state = useMemo<TalkState>(() => ({ doc, by, open }), [doc, by, open])

  return (
    <HandsContext.Provider value={hands}>
      <StateContext.Provider value={state}>
        {children}
        {open ? (
          <Box uid={uid} open={open} doc={doc} listed={!page} again={again} show={show} send={send} done={done} cut={cut} touched={() => { if ('id' in open) markRead(open.id) }} />
        ) : null}
        {said}
      </StateContext.Provider>
    </HandsContext.Provider>
  )
}
