'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { saveMktCampaign, type CampFilesPatch } from '@/lib/marketing/campaign-actions'
import { clashes, fieldsOf, nothing, partsOf, patchOf, rebase, tidy, withoutRefused, type CampFields, type CampPatch, type Clash } from '@/lib/marketing/campaign-edit'
import type { CampDoc } from '@/lib/marketing/campaigns'
import type { Put } from './Offers'
import { useTell, type Tell } from './useTell'

// A campaign's page keeps every change at once (note 10; as task/useWork.ts does a stage's): words a moment after the typing
// stops, a pick as it is made — only what changed, one save after another, each on the version the one before it left.
// Somebody else was faster: what they changed is drawn, what is typed here stays over it and is sent again; the same thing
// changed by both is said, with the way back to theirs. Words being typed draw no other page again: that comes once the
// field is left. One thing the database does not take is said and waits on the screen; it holds nothing else back.

export const UNSAVED = 'It could not be saved. Please try again.'
const WAIT = 800
const TRIES = 3
/** The newest this window knows of each: the router shows a page opened again within five minutes as it was read then. */
const newest = new Map<string, CampDoc>()
const known = (read: CampDoc) => {
  const mine = newest.get(read.id)
  return mine && mine.updatedAt > read.updatedAt ? mine : read
}

interface State { doc: CampDoc; now: CampFields }
/** What could not be kept when its page was left: it stands there again, to be kept, when the page is opened next. */
const unkept = new Map<string, { was: CampFields; now: CampFields }>()
const open = (read: CampDoc): State => {
  const doc = known(read)
  const left = unkept.get(doc.id)
  return { doc, now: left ? rebase(left.now, left.was, fieldsOf(doc)) : fieldsOf(doc) }
}

export interface CampEdit {
  /** As it was last read or saved. */
  doc: CampDoc
  /** As it stands on the screen. */
  now: CampFields
  put: Put
  /** A field that is typed in is left: its words are tidied and kept, and every other page says them too. */
  settle: () => void
  /** Its files changed: once what was typed before is through. `more`: others are on their way — the rest of the view hears of them
   * together, once `flush` is asked. */
  files: (patch: CampFilesPatch, more?: boolean) => Promise<boolean>
  /** Everything changed here is kept: true. */
  flush: () => Promise<boolean>
  /** Something else of it changed on this page (a link). */
  show: (change: (doc: CampDoc) => CampDoc) => void
  /** Says something about it, wherever one is by then. */
  tell: Tell
}

export function useCampaign(initial: CampDoc, say: Tell): CampEdit {
  const [state, setState] = useState<State>(() => open(initial))
  const live = useRef(state)
  const set = useCallback((next: State) => {
    live.current = next
    setState(next)
  }, [])
  const timer = useRef(0)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const going = useRef(0)
  /** Kept while it was typed, and no other page knows yet. */
  const quietly = useRef(false)
  /** What was not taken, as it was then. */
  const refused = useRef<CampPatch>({})
  const tell = useTell(say, state.doc.name)

  /** The campaign as somebody — this page, or another — left it; `sent`: what was on the screen then. */
  const took = useCallback((doc: CampDoc, sent: CampFields) => {
    newest.set(doc.id, doc)
    set({ doc, now: rebase(live.current.now, sent, fieldsOf(doc)) })
  }, [set])

  // The page drawn again: what it brought, under what is typed.
  const seen = useRef(initial)
  useEffect(() => {
    if (seen.current === initial) return
    seen.current = initial
    const { doc } = live.current
    if (initial.id !== doc.id) return set(open(initial))
    if (initial.updatedAt < doc.updatedAt) return
    took(initial, fieldsOf(doc))
  }, [initial, set, took])

  /** Something on the screen is not kept yet. */
  const waiting = useCallback(() => !nothing(patchOf(fieldsOf(live.current.doc), live.current.now)), [])
  /** `only`: one change of those there are, or its files alone. */
  const send = useCallback(async (files: CampFilesPatch | null, quiet: boolean, tries = 0, only: CampPatch | 'files' | null = null): Promise<boolean> => {
    const { doc, now } = live.current
    const all = withoutRefused(patchOf(fieldsOf(doc), now), refused.current)
    const patch: CampPatch = !only ? all : only === 'files' ? {} : Object.assign({}, ...partsOf(all).filter(p => Object.keys(p)[0] in only))
    const put = only && only !== 'files' ? null : files
    if (nothing(patch) && !put && !(quietly.current && !quiet)) return true
    const r = await saveMktCampaign(doc.id, doc.rev, { ...patch, ...(put ? { files: put } : {}) }, quiet).catch(() => ({ ok: false as const, reason: UNSAVED, fresh: undefined, bad: false }))
    if (r.ok) {
      took(r.doc, { ...fieldsOf(doc), ...patch })
      quietly.current = quiet
      refused.current = Object.fromEntries(Object.entries(refused.current).filter(([k]) => !(k in patch)))
      if (!waiting()) unkept.delete(doc.id)
      return true
    }
    if (r.bad) {
      const parts = [...partsOf(patch), ...(put ? ['files' as const] : [])]
      // One of them is not taken: each goes by itself.
      if (parts.length > 1) {
        const kept: boolean[] = []
        for (const p of parts) kept.push(await send(files, quiet, 0, p))
        return put ? kept[kept.length - 1] : kept.every(Boolean)
      }
      refused.current = { ...refused.current, ...patch }
    }
    if (!r.fresh || tries >= TRIES) {
      tell(r.reason)
      return false
    }
    const both: Clash[] = clashes(live.current.now, fieldsOf(doc), fieldsOf(r.fresh))
    took(r.fresh, fieldsOf(doc))
    const done = await send(files, quiet, tries + 1, only)
    if (done && both.length) {
      const [c] = both
      tell(both.length > 1 ? `Somebody else changed the ${both.map(x => x.field).join(' and the ')} too` : `Somebody else wrote “${c.words || '–'}” as the ${c.field}`, () => {
        for (const x of both) set({ ...live.current, now: { ...live.current.now, ...x.take(live.current.now) } })
        void keep.current(null, false)
      })
    } else if (done) tell('Somebody else changed this campaign too')
    return done
  }, [set, took, tell, waiting])

  /** One after another: the next once those before it are through. */
  const keep = useRef<(files: CampFilesPatch | null, quiet: boolean) => Promise<boolean>>(async () => true)
  keep.current = (files, quiet) => {
    going.current += 1
    const run = chain.current.then(() => send(files, quiet)).finally(() => { going.current -= 1 })
    chain.current = run.catch(() => false)
    return run
  }
  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current)
    timer.current = 0
    return (await keep.current(null, false)) && !waiting()
  }, [waiting])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (waiting() || going.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    // Left unkept the last time: tried again, as if it had just been typed.
    if (unkept.has(live.current.doc.id) && waiting()) timer.current = window.setTimeout(() => void flush(), WAIT)
    return () => {
      window.removeEventListener('beforeunload', warn)
      const leave = () => { if (waiting()) unkept.set(live.current.doc.id, { was: fieldsOf(live.current.doc), now: live.current.now }) }
      if (!waiting() && !quietly.current) return
      leave()
      // What was not taken waits for the page to be opened next.
      void flush().then(leave)
    }
  }, [flush, waiting])

  const { doc, now } = state
  return useMemo<CampEdit>(() => {
    const put: Put = (change, typed = false) => {
      const next = { ...live.current.now, ...change(live.current.now) }
      set({ ...live.current, now: next })
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        timer.current = 0
        void keep.current(null, typed)
      }, typed ? WAIT : 0)
      return next
    }
    return {
      doc, now, put, flush, tell,
      settle: () => {
        const { doc: d, now: n } = live.current
        const name = tidy(n.name) || d.name
        const theme = tidy(n.theme)
        if (name !== n.name || theme !== n.theme) set({ ...live.current, now: { ...n, name, theme } })
        if (waiting() || quietly.current || timer.current) void flush()
      },
      files: async (patch, more = false) => {
        window.clearTimeout(timer.current)
        timer.current = 0
        return keep.current(patch, more)
      },
      show: change => {
        const next = change(live.current.doc)
        newest.set(next.id, next)
        set({ ...live.current, doc: next })
      },
    }
  }, [doc, now, set, flush, waiting, tell])
}
