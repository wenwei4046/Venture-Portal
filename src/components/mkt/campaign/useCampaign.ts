'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { saveMktCampaign, type CampFilesPatch } from '@/lib/marketing/campaign-actions'
import { clashes, fieldsOf, nothing, offersKept, patchOf, rebase, tidy, type CampFields, type Clash } from '@/lib/marketing/campaign-edit'
import type { CampDoc } from '@/lib/marketing/campaigns'
import type { Put } from './Offers'

// A campaign's page keeps every change at once (note 10; as task/useWork.ts does a stage's): words a moment after the typing
// stops, a pick as it is made — only what changed, one save after another, each on the version the one before it left.
// Somebody else was faster: what they changed is drawn, what is typed here stays over it and is sent again; the same thing
// changed by both is said, with the way back to theirs. Words being typed draw no other page again: that comes once the
// field is left.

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

export interface CampEdit {
  /** As it was last read or saved. */
  doc: CampDoc
  /** As it stands on the screen. */
  now: CampFields
  put: Put
  /** A field that is typed in is left: its words are tidied and kept, and every other page says them too. */
  settle: () => void
  /** Its files changed: once what was typed before is through. */
  files: (patch: CampFilesPatch) => Promise<boolean>
  /** Everything changed here is kept: true. */
  flush: () => Promise<boolean>
  /** Something else of it changed on this page (a link). */
  show: (change: (doc: CampDoc) => CampDoc) => void
}

export function useCampaign(initial: CampDoc, say: (words: string, undo?: () => void) => void): CampEdit {
  const [state, setState] = useState<State>(() => { const doc = known(initial); return { doc, now: fieldsOf(doc) } })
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
  const tell = useRef(say)
  tell.current = say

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
    if (initial.id !== doc.id) return set({ doc: known(initial), now: fieldsOf(known(initial)) })
    if (initial.updatedAt < doc.updatedAt) return
    took(initial, fieldsOf(doc))
  }, [initial, set, took])

  const send = useCallback(async (files: CampFilesPatch | null, quiet: boolean, tries = 0): Promise<boolean> => {
    const { doc, now } = live.current
    const patch = patchOf(fieldsOf(doc), now)
    if (nothing(patch) && !files && !(quietly.current && !quiet)) return true
    const r = await saveMktCampaign(doc.id, doc.rev, { ...patch, ...(files ? { files } : {}) }, quiet).catch(() => ({ ok: false as const, reason: UNSAVED, fresh: undefined }))
    if (r.ok) {
      took(r.doc, { ...now, offers: offersKept(now.offers) })
      quietly.current = quiet
      return true
    }
    if (!r.fresh || tries >= TRIES) {
      tell.current(r.reason)
      return false
    }
    const both: Clash[] = clashes(live.current.now, fieldsOf(doc), fieldsOf(r.fresh))
    took(r.fresh, fieldsOf(doc))
    const done = await send(files, quiet, tries + 1)
    if (done && both.length) {
      const [c] = both
      tell.current(both.length > 1 ? `Somebody else changed the ${both.map(x => x.field).join(' and the ')} too` : `Somebody else wrote “${c.words || '–'}” as the ${c.field}`, () => {
        for (const x of both) set({ ...live.current, now: { ...live.current.now, ...x.take(live.current.now) } })
        void keep.current(null, false)
      })
    } else if (done) tell.current('Somebody else changed this campaign too')
    return done
  }, [set, took])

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
    return keep.current(null, false)
  }, [])
  const waiting = useCallback(() => !nothing(patchOf(fieldsOf(live.current.doc), live.current.now)), [])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (waiting() || going.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (timer.current) void flush()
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
      doc, now, put, flush,
      settle: () => {
        const { doc: d, now: n } = live.current
        const name = tidy(n.name) || d.name
        const theme = tidy(n.theme)
        if (name !== n.name || theme !== n.theme) set({ ...live.current, now: { ...n, name, theme } })
        if (waiting() || quietly.current || timer.current) void flush()
      },
      files: async patch => {
        window.clearTimeout(timer.current)
        timer.current = 0
        return keep.current(patch, false)
      },
      show: change => {
        const next = change(live.current.doc)
        newest.set(next.id, next)
        set({ ...live.current, doc: next })
      },
    }
  }, [doc, now, set, flush, waiting])
}
