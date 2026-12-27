'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Clash } from '@/lib/marketing/story-edit'
import { useTell, type Tell } from '../campaign/useTell'

// What is written on this page is kept as it is written (note 15; as campaign/useCampaign.ts keeps a campaign): words a moment
// after the typing stops, a pick as it is made — only the parts that changed, one save after another, each on the version the
// one before it left. Somebody else was faster: what they changed is drawn, what is typed here stays over it and is sent
// again; the same words changed by both are said, with the way back to theirs. One part the database does not take is said and
// holds nothing else back: words wait on the screen, a pick goes back to what it was, a photo that is not there goes off it.

export const UNSAVED = 'It could not be saved. Please try again.'
const WAIT = 800
const TRIES = 3

export type Kept<D> = { ok: true; doc: D } | { ok: false; reason: string; fresh?: D; bad?: boolean; lost?: string }
/** How a kind of thing is read, compared and sent: a product, a series (books.ts). A patch names its parts as the fields do. */
export interface Book<D, F extends object, P extends object> {
  /** Its own among everything this window writes. */
  id: (d: D) => string
  rev: (d: D) => number
  name: (d: D, now: F) => string
  fields: (d: D) => F
  /** Only what changed. */
  patch: (d: D, now: F) => P
  rebase: (mine: F, was: F, theirs: F) => F
  clashes: (mine: F, was: F, theirs: F) => Clash<F>[]
  /** What a part that is not taken goes back to; null: it waits on the screen. `lost`: the one thing in it that is not there. */
  back?: (part: string, d: D, now: F, lost?: string) => Partial<F> | null
  /** `leaving`: its page is left. */
  save: (d: D, patch: P, leaving: boolean) => Promise<Kept<D>>
  /** The newest of it, for whoever opens it next. */
  keep: (d: D) => void
}
/** What could not be kept when its page was left: it stands there again, to be kept, when the page is opened next. */
const unkept = new Map<string, { was: object; now: object }>()

const nothing = (p: object) => !Object.keys(p).length
const without = <P extends object>(patch: P, refused: Record<string, string>): P =>
  Object.fromEntries(Object.entries(patch).filter(([k, v]) => JSON.stringify(v) !== refused[k])) as P

export interface KeptEdit<D, F> {
  /** As it was last read or saved, and as it stands on the screen. */
  doc: D
  now: F
  /** As it was when it was opened here, with what others changed since: where *Undo changes* goes back to. */
  before: F
  /** Something on the screen is not kept yet. */
  dirty: boolean
  /** Changes it; `typed`: a word among others, kept once the typing stops. */
  put: (change: (now: F, doc: D) => Partial<F>, typed?: boolean) => void
  /** Asked for by hand: everything is sent, what was not taken before too. Everything changed here is kept: true. */
  flush: () => Promise<boolean>
  tell: Tell
}

export function useKept<D, F extends object, P extends object>(book: Book<D, F, P>, initial: D, say: Tell, saved?: (d: D) => void): KeptEdit<D, F> {
  const [state, setState] = useState(() => {
    const read = book.fields(initial)
    const left = unkept.get(book.id(initial)) as { was: F; now: F } | undefined
    return { doc: initial, now: left ? book.rebase(left.now, left.was, read) : read, before: read }
  })
  const live = useRef(state)
  const set = useCallback((next: Partial<{ doc: D; now: F; before: F }>) => { live.current = { ...live.current, ...next }; setState(live.current) }, [])
  const timer = useRef(0)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const going = useRef(0)
  const gone = useRef(false)
  /** What was not taken, as it was then. */
  const refused = useRef<Record<string, string>>({})
  const tell = useTell(say, book.name(state.doc, state.now))
  const told = useRef(saved)
  told.current = saved

  const waiting = useCallback(() => !nothing(book.patch(live.current.doc, live.current.now)), [book])
  /** As it stands now; `sent`: what was on the screen when this page saved it — else somebody else did. */
  const took = useCallback((doc: D, sent?: F) => {
    const { doc: old, now, before } = live.current
    const [was, reads] = [book.fields(old), book.fields(doc)]
    book.keep(doc)
    set({ doc, now: book.rebase(now, sent ?? was, reads), before: sent ? before : book.rebase(before, was, reads) })
    told.current?.(doc)
  }, [book, set])

  // Read again: what it brought, under what is typed.
  const seen = useRef(initial)
  useEffect(() => {
    if (seen.current === initial) return
    seen.current = initial
    const { doc } = live.current
    if (book.rev(initial) < book.rev(doc) || JSON.stringify(initial) === JSON.stringify(doc)) return
    took(initial)
  }, [initial, book, took])

  /** `only`: the parts that go by themselves. */
  const send = useCallback(async (leaving: boolean, tries = 0, only: readonly string[] | null = null): Promise<boolean> => {
    const { doc, now } = live.current
    const all = without(book.patch(doc, now), refused.current)
    const patch = (only ? Object.fromEntries(Object.entries(all).filter(([k]) => only.includes(k))) : all) as P
    if (nothing(patch)) return true
    const r = await book.save(doc, patch, leaving).catch((): Kept<D> => ({ ok: false, reason: UNSAVED }))
    if (r.ok) {
      refused.current = Object.fromEntries(Object.entries(refused.current).filter(([k]) => !(k in patch)))
      // What was sent is what stands there now; what still waits, or was not taken, is typed over it.
      took(r.doc, { ...book.fields(doc), ...Object.fromEntries(Object.keys(patch).map(k => [k, now[k as keyof F]])) })
      if (!waiting()) unkept.delete(book.id(r.doc))
      return true
    }
    if (r.bad) {
      const parts = Object.keys(patch)
      // One of them is not taken: each goes by itself.
      if (parts.length > 1) {
        const kept: boolean[] = []
        for (const p of parts) kept.push(await send(leaving, 0, [p]))
        return kept.every(Boolean)
      }
      const part = parts[0] as keyof P & string
      const sent = JSON.stringify(patch[part])
      // Picked again while it was on its way: the newer pick stands, and goes next.
      const stands = JSON.stringify(book.patch(doc, live.current.now)[part]) === sent
      const back = stands || r.lost ? book.back?.(part, doc, live.current.now, r.lost) : null
      if (back) {
        set({ now: { ...live.current.now, ...back } })
        tell(r.reason)
        // Without it, the rest of that part goes.
        if (r.lost) await send(leaving, 0, parts)
        return false
      }
      refused.current = { ...refused.current, [part]: sent }
    }
    if (!r.fresh || tries >= TRIES) {
      tell(r.reason)
      return false
    }
    const both = book.clashes(live.current.now, book.fields(doc), book.fields(r.fresh))
    took(r.fresh)
    const done = await send(leaving, tries + 1, only)
    if (done && both.length) {
      tell(both.length > 1 ? `Somebody else changed the ${both.map(x => x.field).join(' and the ')} too` : `Somebody else wrote “${both[0].words}” as the ${both[0].field}`, () => {
        for (const x of both) set({ now: { ...live.current.now, ...x.take(live.current.now) } })
        void keep.current(false)
      })
    }
    return done
  }, [book, set, took, tell, waiting])

  /** One after another: the next once those before it are through. */
  const keep = useRef<(leaving: boolean) => Promise<boolean>>(async () => true)
  keep.current = leaving => {
    going.current += 1
    const run = chain.current.then(() => send(leaving)).finally(() => { going.current -= 1 })
    chain.current = run.catch(() => false)
    return run
  }
  const flush = useCallback(async (leaving = false): Promise<boolean> => {
    window.clearTimeout(timer.current)
    timer.current = 0
    if (!leaving) refused.current = {}
    return (await keep.current(leaving)) && !waiting()
  }, [waiting])
  /** Left with something on the screen: kept on the way out; what is not taken waits for the next time it is opened. */
  const leave = useCallback(() => {
    if (!waiting()) return
    const id = book.id(live.current.doc)
    const left = () => { if (waiting()) unkept.set(id, { was: book.fields(live.current.doc), now: live.current.now }) }
    left()
    void flush(true).then(left)
  }, [book, flush, waiting])

  useEffect(() => {
    gone.current = false
    const warn = (e: BeforeUnloadEvent) => { if (waiting() || going.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    // Left unkept the last time: tried again, as if it had just been typed.
    if (unkept.has(book.id(live.current.doc)) && waiting()) timer.current = window.setTimeout(() => void flush(), WAIT)
    return () => {
      gone.current = true
      window.removeEventListener('beforeunload', warn)
      leave()
    }
  }, [book, flush, leave, waiting])

  const { doc, now, before } = state
  return useMemo(() => ({
    doc, now, before, tell, flush: () => flush(), dirty: !nothing(book.patch(doc, now)),
    put: (change, typed = false) => {
      set({ now: { ...live.current.now, ...change(live.current.now, live.current.doc) } })
      // A photo that arrives once its page was left is kept all the same.
      if (gone.current) return leave()
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        timer.current = 0
        void keep.current(false)
      }, typed ? WAIT : 0)
    },
  }), [book, doc, now, before, set, flush, leave, tell])
}
