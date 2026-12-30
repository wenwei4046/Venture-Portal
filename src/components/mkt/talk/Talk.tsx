'use client'

import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { byPart, lastSay, namedIn, PART_TOP, QUOTE_MAX, SAY_MAX, sayLength, spotAt, talkAsked, type TalkDoc, type TalkSay, type TalkSpot, type TalkThread } from '@/lib/marketing/talk'
import { writeMktTalk, type TalkAnswer, type TalkWrite } from '@/lib/marketing/talk-actions'
import type { DropItem, Pressed } from '../frame/Drop'
import { openFile, originalAt, saveFile } from '../frame/saved'
import { useSay } from '../frame/Say'
import { pickedIn, toSend } from '../frame/things'
import Box from './Box'
import { idsOf, keepDraft } from './drafts'
import { HandsContext, StateContext, WHOLE, type Anchor, type Fresh, type TalkHands, type TalkOpen, type TalkState } from './hands'
import { MINUTE, tell, usePulse } from '../shell/pulse'
import { countsOf, hostTalk, justRead, onlyLooking, readNow, readTalk } from './store'

// Comments on a page of Marketing's (Marketing View v2, 2026-12-27 — note 07; the prototype's `Talk`): on any part of it, by a
// right click or a finger held; the mark stays where it was written, on a photo on the very spot; the conversation opens beside
// it. A page wraps itself in <Talk page="…its ID">, names its parts (`data-part`, `data-name`, `data-to`, `data-shot`), puts
// <Marks part="…"> where the marks of each stand and <TalkAll> in its head, and hands its right click to `useTalk().menu`. A
// list wraps itself in <Talk> without a page: a comment on a row is about the whole of what the row is.
//
// All of it is read in the browser (store.ts); what is said stands there at once and is sent after.

const UNSENT = 'It could not be sent. Please try again.'
/** How often it is read again: with a conversation open, and else. */
const NEAR = 20_000
const FAR = 60_000

/** On its way: it stands in its conversation meanwhile, or — a new one, or one that was taken back since — where that stands. */
interface Sending { page: string; thread: string; spot: TalkSpot; say: TalkSay }

/** A page's conversations with what is still on its way. */
function withSending(read: TalkDoc | null, sending: readonly Sending[]): TalkDoc | null {
  if (!sending.length) return read
  const doc: TalkDoc = read ?? { kind: 'task', id: '', code: sending[0].page, name: '', user: '', me: null, manage: false, cut: {}, people: [], threads: [] }
  let threads = doc.threads
  for (const s of sending) {
    const was = threads.find(t => t.id === s.thread)
    if (was?.says.some(m => m.id === s.say.id)) continue
    const now: TalkThread = was ? { ...was, doneAt: null, doneBy: null, says: [...was.says, s.say] }
      : { ...s.spot, id: s.thread, gone: null, doneAt: null, doneBy: null, fresh: false, says: [s.say] }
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
  const now = useRef({ doc, open, page, read })
  now.current = { doc, open, page, read }
  // Another page: what was read of the last one goes with it.
  const [of, setOf] = useState(page)
  if (of !== page) {
    setOf(page)
    setRead(first)
  }

  // ── Read ──
  /** The page whose conversations are held: this one, or the row's that was commented on last. */
  const held = useRef(page)
  const turn = useRef(0)
  const settled = useRef(0)
  /** As the database has it: nothing that was asked for before may take its place. */
  const take = useCallback((got: TalkDoc | null, asked_ = ++turn.current) => {
    if (asked_ < settled.current) return
    settled.current = asked_
    const seen = got && { ...got, threads: got.threads.map(t => (t.fresh && justRead(t.id, lastSay(t).id) ? { ...t, fresh: false } : t)) }
    setRead(seen)
    if (seen) countsOf(seen)
  }, [])
  const near = !!open
  // As the bell has something new, and now and then: what is said here by others and to nobody.
  const { touch, due } = usePulse(() => (page ?? held.current ? load(page ?? held.current ?? '') : undefined), {
    on: ['notice'], live: near ? MINUTE : 5 * MINUTE, deaf: near ? NEAR : FAR, off: !page && !near,
  })
  const load = useCallback(async (key: string) => {
    touch()
    held.current = key
    const from = ++turn.current
    const got = await readTalk(key)
    if (got !== undefined && held.current === key) take(got, from)
    return got !== undefined
  }, [take, touch])
  const come = useRef('')
  useEffect(() => {
    if (!page || (come.current === page && !due())) return
    come.current = page
    void load(page)
  }, [page, load, due])

  // ── Written ──
  /** In a list another row may be written about meanwhile: this one's answer is for its bubble alone then. */
  const answered = useCallback((talk: TalkDoc) => {
    const { page: own, doc: here } = now.current
    if (own ? !here?.id || here.id === talk.id : held.current === talk.code) take(talk)
    else countsOf(talk)
  }, [take])
  const write = useCallback(async (what: TalkWrite): Promise<TalkAnswer> => {
    const r = await writeMktTalk(what).catch((): TalkAnswer => ({ ok: false, reason: UNSENT }))
    if (r.ok && r.talk) answered(r.talk)
    return r
  }, [answered])
  /** Read by whoever pressed it, as far as it was shown: here, on its row, in the bell. */
  const marking = useRef(new Set<string>())
  const markRead = useCallback((id: string) => {
    const t = now.current.read?.threads.find(x => x.id === id)
    const last = t && lastSay(t).id
    if (!t?.fresh || !last || marking.current.has(last) || onlyLooking()) return
    // Pressed in the bell a moment ago: said there already.
    const told = justRead(id, last)
    readNow([{ thread: id, say: last }])
    setRead(d => {
      const next = d && { ...d, threads: d.threads.map(t => (t.id === id ? { ...t, fresh: false } : t)) }
      if (next) countsOf(next)
      return next
    })
    if (told) return
    marking.current.add(last)
    void writeMktTalk({ do: 'read', says: [last] }).catch(() => ({ ok: false as const })).then(r => {
      marking.current.delete(last)
      if (r.ok) tell('read')
    })
  }, [])
  const show = useCallback((next: TalkOpen | null) => {
    const was = now.current.open
    // Closed, or left for another: what stood in it was read — also what came while it was open.
    if (was && 'id' in was) markRead(was.id)
    setOpen(next)
    if (!next || !('id' in next)) return
    markRead(next.id)
    // What was said since the page was last read comes in under it, and is new until it was seen.
    const key = now.current.page ?? held.current
    if (key) void load(key)
  }, [markRead, load])
  /** Somebody else took back all that was said in it: the window stays, with what is being typed. */
  const stands = open && 'id' in open ? doc?.threads.find(t => t.id === open.id) : undefined
  const gone = !!open && 'id' in open && !!doc && !stands
  const stood = useRef(WHOLE)
  if (stands) stood.current = { part: stands.part, name: stands.name, x: stands.x, y: stands.y, quote: stands.quote }
  /** Off it goes; false: it stays where it was typed. */
  const send = (words: string, draft: string): boolean => {
    if (!open) return false
    /** …as it is sent: what stands behind a # as which one it is. In its place it stays as it was typed. */
    const body = toSend(words)
    const fresh = 'fresh' in open ? open.fresh : null
    const key = fresh?.page ?? doc?.code ?? page
    if (!key) return false
    const long = sayLength(body)
    if (long > SAY_MAX) {
      say(`${long} characters. At most ${SAY_MAX}.`)
      return false
    }
    const user = doc?.user ?? ''
    // Sent before, its answer lost: under the ids it had, it is there once, whatever became of the first try.
    const before = idsOf(user, draft)
    const thread = 'id' in open ? open.id : before?.thread ?? crypto.randomUUID()
    const people = doc?.people ?? []
    const spot = 'id' in open ? null : fresh ? { part: fresh.part, name: fresh.name, x: fresh.x, y: fresh.y, quote: fresh.quote } : WHOLE
    const mine: TalkSay = { id: before?.say ?? crypto.randomUUID(), by: doc?.me ?? null, who: people.find(p => p.id === doc?.me)?.name ?? 'Me', mine: true, body, things: pickedIn(body), names: namedIn(words, people), at: new Date().toISOString() }
    const item: Sending = { page: key, thread, spot: spot ?? stood.current, say: mine }
    const was = open
    setSending(l => [...l, item])
    if (!('id' in open)) setOpen({ id: thread, from: fresh?.anchor })
    void write({ do: 'say', page: key, thread, say: mine.id, body, names: mine.names, ...(spot ? { at: spot } : {}) }).then(async r => {
      // The answer may have been lost, not the comment: the page says whether it came.
      const came = !r.ok && r.reason === UNSENT ? await readTalk(key) : null
      const there = !!came?.threads.some(t => t.says.some(m => m.id === mine.id && m.body === body))
      if (came && there) answered(came)
      setSending(l => l.filter(x => x !== item))
      if ((r.ok && !r.first) || there) return
      setAgain(n => n + 1)
      if (r.ok) {
        // The first try had come, in other words: it stands there, and what was changed since waits under it.
        keepDraft(user, `id:${thread}`, words)
        say('It was sent before you changed it')
        return
      }
      // Not sent: the words stand where they were typed.
      say(r.reason)
      keepDraft(user, draft, words, { thread, say: mine.id })
      const at = now.current.open
      if (at && 'id' in at && at.id === thread && spot) setOpen(was)
    })
    return true
  }
  const done = (t: TalkThread, on: boolean) => {
    const put = (is: boolean) => setRead(d => d && { ...d, threads: d.threads.map(x => (x.id === t.id ? { ...x, doneAt: is ? new Date().toISOString() : null, doneBy: null, fresh: is ? false : x.fresh } : x)) })
    const go = async (is: boolean) => {
      put(is)
      const r = await write({ do: 'done', thread: t.id, on: is })
      if (r.ok) return
      put(!is)
      say(r.reason)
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
    const off = write({ do: 'cut', say: m.id, on: true })
    void off.then(r => {
      if (r.ok) return
      say(r.reason)
      if (held.current) void load(held.current)
    })
    say('Deleted', () => void off.then(async r => {
      const back = r.ok ? await write({ do: 'cut', say: m.id, on: false }) : r
      if (!back.ok) say(back.reason)
    }))
  }

  // ── The parts that are on the page ──
  const parts = useRef(new Map<string, number>())
  const [drawn, setDrawn] = useState(0)
  const standing = useCallback((part: string) => {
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
      if (to) forgetHash()
      return to
    }
    const here = look()
    if (here) setAsked(here)
    // On the page already (a push that was tapped): read again first, for it may have been said since.
    const again = () => {
      const to = look()
      if (to) void load(page).then(() => setAsked(to))
    }
    window.addEventListener('hashchange', again)
    return () => window.removeEventListener('hashchange', again)
  }, [page, nested, load])
  useEffect(() => {
    if (!asked || !read) return
    setAsked(null)
    if ('list' in asked) setOpen({ list: true })
    else if (read.threads.some(t => t.id === asked.id)) setOpen({ id: asked.id })
    else say(read.cut[asked.id] ? `Deleted by ${read.cut[asked.id]}` : 'That comment is not there any more')
  }, [asked, read, say])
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
      if (at.field) return at.words.trim().replace(/\s+/g, ' ').slice(0, QUOTE_MAX) || null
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
      // The browser's own list saved a picture: this one does.
      const file = originalAt(el)
      const lines: DropItem[] = [
        ...(key && !onlyLooking() ? [comment({
          page: key, part: part?.dataset.part || PART_TOP, name: part?.dataset.name ?? '', title: '', to: part?.closest<HTMLElement>('[data-to]')?.dataset.to ?? '', quote: words(part ?? el, at),
          x: spot?.x ?? null, y: spot?.y ?? null, anchor: anchorOn(on, at), large: !!el.closest('[data-see]'),
        })] : []),
        ...(at.words ? [{ name: 'Copy', icon: 'copy' as const, do: () => void copy(at.words).then(() => say('Copied'), () => undefined) }] : []),
        ...(file ? [{ name: 'Open original', icon: 'open' as const, gap: true, do: () => openFile(file.href) }, { name: 'Download', icon: 'dl' as const, do: () => saveFile(file.href, file.name) }] : []),
        ...(link ? [{ name: 'Copy link', icon: 'link' as const, do: () => void copy(link.href).then(() => say('Copied'), () => say(link.href)) }] : []),
      ]
      return lines.map((o, i) => (i ? o : { ...o, gap: false }))
    }
    return {
      uid, show, stands: standing,
      menu: (el, at, own) => {
        const mine = items(el, at)
        if (!mine.length) return own
        const on = el.closest<HTMLElement>('[data-shot], [data-part]') ?? el
        if ((at.words && !at.field) || !own) return { el: own?.el ?? on, list: { label: mine[0].name, items: mine } }
        return { el: own.el, list: { ...own.list, items: [...mine, ...(own.list.items ?? []).map((o, i) => (i ? o : { ...o, gap: true }))] } }
      },
      row: (el, at, of) => (onlyLooking() ? [] : [comment({ ...WHOLE, page: of.code, title: of.name, to: '', anchor: anchorOn(el, at), large: false })]),
    }
  }, [uid, show, standing, load, say])
  const state = useMemo<TalkState>(() => ({ doc, by, open }), [doc, by, open])

  return (
    <HandsContext.Provider value={hands}>
      <StateContext.Provider value={state}>
        {children}
        {open ? (
          <Box uid={uid} open={open} doc={doc} listed={!page} gone={gone} again={again} show={show} send={send} done={done} cut={cut} touched={() => { if ('id' in open) markRead(open.id) }} />
        ) : null}
        {said}
      </StateContext.Provider>
    </HandsContext.Provider>
  )
}
