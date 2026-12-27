'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { finishMktMinutes, signMktMinutes, writeMktMinutes, type MinKept } from '@/lib/marketing/minutes-actions'
import { arrived, asKept, calledMinutes, fieldsOf, firstPatch, hasSigned, minutesFromDoc, nothing, partsOf, patchOf, rebase, withoutRefused, type MinDoc, type MinFields, type MinPatch } from '@/lib/marketing/minutes-doc'
import { createClient } from '@/lib/supabase/client'
import { useTell, type Tell } from '../campaign/useTell'

// Minutes keep every change at once (note 09): words a moment after the typing stops, a pick as it is made — only what changed, one
// save after another. New ones are made by the first of them: left as they were, they are nowhere. Two people write in the same
// minutes and lose nothing: the database refuses only what changed under the hand — then they are read again, both are put together
// and sent once more —, and every few seconds what somebody else wrote comes in, under what is being typed here. A save whose answer
// never came is looked up before anything else is sent: what had arrived is not written twice, what had not goes again. One thing
// the database does not take is said and waits on the screen; it holds nothing else back. Done, they stay done and signed whatever is
// written in them after: the database writes down who changed what. What has to be filled in stays filled in then: taken out here, it
// is not sent.

export const UNSAVED = 'It could not be saved. Please try again.'
const GONE = 'These minutes are not there any more.'
const WAIT = 800
const EVERY = 15_000
const TRIES = 3
const meanwhile = (again: string) => `Somebody else wrote in them meanwhile. Look again, then ${again}.`
/** So long until a save that nobody answered is looked up. */
const AGAIN = 5000

/** The newest this window knows of each: the router shows a page opened again within five minutes as it was read then. */
const newest = new Map<string, MinDoc>()
/** What could not be kept when its page was left: it stands there again, to be kept, when the page is opened next. `was`: what it was
 * typed over; null: they were made without a word of it. `sent`: what of it went, and nobody answered. */
const unkept = new Map<string, { was: MinFields | null; now: MinFields; sent: MinFields | null }>()
interface State { doc: MinDoc; now: MinFields }
const open = (read: MinDoc): State => {
  const mine = newest.get(read.id)
  const doc = mine && mine.rev > read.rev ? mine : read
  const left = unkept.get(doc.id)
  const was = left && (left.was && left.sent ? arrived(doc.parts, left.was, left.sent, fieldsOf(doc)) : left.was ?? fieldsOf(doc))
  // Never made: nobody else can have written in them, and the template's lines stand in what was typed.
  return { doc, now: !left || !was ? fieldsOf(doc) : doc.rev ? rebase(doc.parts, left.now, was, fieldsOf(doc)) : left.now }
}
/** What of what stands on the screen the database has not. */
const unsaved = ({ doc, now }: State) => patchOf(doc.parts, fieldsOf(doc), asKept(doc, now))
/** Left while nobody had answered, and opened again: whether it had arrived is still to be looked up, before anything else is sent. */
function unanswered(state: State): { sent: MinFields } | null {
  const { doc } = state
  const left = unkept.get(doc.id)
  if (!left?.sent || nothing(unsaved(state))) return null
  return { sent: doc.rev && left.was ? rebase(doc.parts, left.sent, left.was, fieldsOf(doc)) : left.sent }
}
/** What of them is nobody's typing. */
const aside = (d: MinDoc) => JSON.stringify([d.status, d.signed, d.edited, d.links, d.camps, d.code])
/** The same minutes, word for word: at one count they may still differ — somebody else's words were not read yet, or somebody who left was
 * left out as they were made. */
const alike = (a: MinDoc, b: MinDoc) => aside(a) === aside(b) && nothing(patchOf(a.parts, fieldsOf(a), fieldsOf(b)))

/** As the database has them now; null: gone. */
export async function readMinutes(id: string): Promise<MinDoc | null> {
  const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_minutes_whole', { p_key: id })
  if (error) throw new Error(error.message)
  const d = minutesFromDoc(data)
  return d && !('intake' in d) ? d : null
}

/** Which part of them a change of one part is. */
const partKey = (p: MinPatch) => (p.vals ? `v:${Object.keys(p.vals)[0]}` : Object.keys(p)[0])
/** The doc with what of the screen was just kept. */
function took(doc: MinDoc, now: MinFields, patch: MinPatch): MinDoc {
  const vals = Object.fromEntries(doc.parts.flatMap(p => (patch.vals && p.name in patch.vals && now.vals[p.k] !== undefined ? [[p.k, now.vals[p.k]]] : [])))
  return {
    ...doc, ...('title' in patch ? { title: now.title } : {}), ...('on' in patch ? { on: now.on } : {}), ...('writer' in patch ? { writer: now.writer } : {}),
    ...('people' in patch ? { people: now.people } : {}), vals: { ...doc.vals, ...vals },
  }
}

export interface MinEdit {
  /** As they were last read or kept. */
  doc: MinDoc
  /** As they stand on the screen. */
  now: MinFields
  /** They are in the database. */
  made: boolean
  /** Somebody deleted them meanwhile. */
  gone: boolean
  put: (change: (now: MinFields) => Partial<MinFields>, typed?: boolean) => void
  /** The page's fields were left: every other page says what was typed too. */
  settle: () => void
  /** What was changed here is kept, new ones are made: true. `enough`: what may still wait. Else why not is said, each time it is asked. */
  ready: (enough?: (left: MinPatch) => boolean) => Promise<boolean>
  /** Done: `now` — they are, signed by whoever pressed it —, or they were `before`; null: they are not, and why is said. */
  finish: () => Promise<'now' | 'before' | null>
  /** Signed by whoever is signed in, on the minutes as they stand here: what was changed here is kept first. */
  sign: () => Promise<boolean>
  /** Something else of them changed on this page (a link). */
  show: (change: (doc: MinDoc) => MinDoc) => void
  /** Read again now. */
  look: () => Promise<void>
  /** Something of them sent beside the words (a link): what was asked for before it is answered is older than it. */
  beside: <T>(sending: () => Promise<T>) => Promise<T>
  tell: Tell
}

export function useMinutes(initial: MinDoc, say: Tell, onMade?: (doc: MinDoc) => void): MinEdit {
  const [state, setState] = useState<State>(() => open(initial))
  const [gone, setGone] = useState(false)
  const live = useRef(state)
  const caret = useRef<{ el: HTMLInputElement | HTMLTextAreaElement; at: number; was: string } | null>(null)
  const set = useCallback((next: Partial<State>) => {
    live.current = { ...live.current, ...next }
    setState(live.current)
  }, [])
  const timer = useRef(0)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const going = useRef(0)
  /** Counts what was sent: an answer asked for before it is older than it. */
  const moves = useRef(0)
  /** Kept while it was typed, and no other page knows yet. */
  const quietly = useRef(false)
  /** What was not taken, as it was then. */
  const refused = useRef<MinPatch[]>([])
  /** Sent, and nobody answered: the screen as it was then; `sent` null: they were only made, with nothing of it. */
  const [first] = useState(() => unanswered(state))
  const lost = useRef<{ sent: MinFields | null } | null>(first)
  const told = useRef(false)
  const born = useRef(onMade)
  born.current = onMade
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const keep = useRef<(quiet: boolean, make?: boolean) => Promise<boolean>>(async () => true)
  const tell = useTell(say, calledMinutes(state.now.title))

  /** The minutes as somebody — this page, or another — left them; `sent`: what was on the screen then. Whoever is in the middle of a
   * word stays there. */
  const came = useCallback((doc: MinDoc, sent: MinFields) => {
    newest.set(doc.id, doc)
    const el = document.activeElement
    caret.current = (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) && el.selectionStart !== null ? { el, at: el.selectionStart, was: el.value } : null
    set({ doc, now: rebase(doc.parts, live.current.now, sent, fieldsOf(doc)) })
  }, [set])
  useLayoutEffect(() => {
    const c = caret.current
    caret.current = null
    if (!c || c.el !== document.activeElement || c.el.value === c.was) return
    const after = c.was.slice(c.at)
    const to = c.el.value.startsWith(c.was.slice(0, c.at)) ? c.at : c.el.value.endsWith(after) ? c.el.value.length - after.length : Math.min(c.at, c.el.value.length)
    c.el.setSelectionRange(to, to)
  }, [state])

  // The page drawn again: what it brought, under what is typed.
  const seen = useRef(initial)
  useEffect(() => {
    if (seen.current === initial) return
    seen.current = initial
    const { doc } = live.current
    if (initial.id !== doc.id) return set(open(initial))
    // While nobody has answered, whether its words are ours is not known: they are read again as that is looked up.
    if (initial.rev < doc.rev || going.current || lost.current) return
    came(initial, fieldsOf(doc))
  }, [initial, set, came])

  /** What stands on the screen was typed over this, now that they are read again: what nobody had answered for had arrived, or had not. */
  const under = useCallback((there: MinDoc): MinFields => {
    const was = fieldsOf(live.current.doc)
    if (!lost.current) return was
    const { sent } = lost.current
    lost.current = null
    told.current = false
    return sent ? arrived(there.parts, was, sent, fieldsOf(there)) : fieldsOf(there)
  }, [])
  /** Something on the screen is not kept yet. */
  const waiting = useCallback(() => !nothing(unsaved(live.current)), [])
  /** Left with something not kept: it waits here for the page to be opened next. */
  const leave = useCallback(() => {
    const { doc, now } = live.current
    if (waiting()) unkept.set(doc.id, { was: lost.current && !lost.current.sent ? null : fieldsOf(doc), now, sent: lost.current?.sent ?? null })
  }, [waiting])
  const read = useCallback(async (): Promise<MinDoc | null> => {
    const fresh = await readMinutes(live.current.doc.id)
    if (!fresh && live.current.doc.rev) setGone(true)
    return fresh
  }, [])

  /** What somebody else wrote up to that count, read. */
  const catchUp = useCallback(async (count: number) => {
    const fresh = await read().catch(() => null)
    if (fresh && fresh.rev >= count) came(fresh, fieldsOf(live.current.doc))
  }, [came, read])

  /** There for the first time: said once. */
  const begins = useCallback((doc: MinDoc) => { if (!live.current.doc.rev && doc.rev) born.current?.(doc) }, [])
  /** Nobody answered: said once, and looked up in a while. */
  const unheard = useCallback((sent: MinFields | null, quiet: boolean) => {
    lost.current = { sent }
    if (!told.current) tell(UNSAVED)
    told.current = true
    window.clearTimeout(timer.current)
    if (here.current) timer.current = window.setTimeout(() => { timer.current = 0; void keep.current(quiet) }, AGAIN)
    return false
  }, [tell])

  /** `only`: one part of what changed. */
  const send = useCallback(async (quiet: boolean, make = false, tries = 0, only = ''): Promise<boolean> => {
    if (lost.current) {
      const { sent } = lost.current
      const there = await read().catch(() => undefined)
      if (there === undefined) return unheard(sent, quiet)
      if (there) {
        begins(there)
        came(there, under(there))
      } else {
        lost.current = null
        told.current = false
        if (live.current.doc.rev) return false
      }
    }
    const { doc, now } = live.current
    const all = withoutRefused(unsaved(live.current), refused.current)
    const patch = only ? partsOf(all).find(p => partKey(p) === only) ?? {} : all
    if (!doc.rev) {
      if (nothing(all) && !make) return true
      // The first change makes them, whole.
      const { template, version, tasks, campaign, ...first } = firstPatch(doc, now)
      const start = { template, version, tasks, campaign }
      let r = await writeMktMinutes(doc.id, null, { ...start, ...first }, quiet).catch(() => null)
      if (r && !r.ok && r.bad) {
        // Something on them is not taken: they are made without a word of theirs, and each thing goes by itself.
        r = await writeMktMinutes(doc.id, null, start, quiet).catch(() => null)
        const there = r?.ok ? await read().catch(() => null) : null
        if (!r || (r.ok && !there)) return unheard(null, quiet)
        if (there) {
          begins(there)
          came(there, fieldsOf(there))
          return send(quiet)
        }
      }
      if (!r) return unheard(now, quiet)
      if (!r.ok) {
        tell(r.reason)
        return false
      }
      const made: MinDoc = { ...took(live.current.doc, now, { ...first, vals: Object.fromEntries(doc.parts.map(p => [p.name, 0])) }), code: r.code, rev: 1, status: 'draft' }
      newest.set(made.id, made)
      begins(made)
      set({ doc: made })
      quietly.current = quiet
      if (!waiting()) unkept.delete(made.id)
      if (r.rev > 1) await catchUp(r.rev)
      return true
    }
    if (nothing(patch) && !(quietly.current && !quiet)) return true
    const r = await writeMktMinutes(doc.id, doc.rev, patch, quiet).catch(() => null)
    if (!r) return unheard(now, quiet)
    if (r.ok) {
      // The count moved on by more than what was sent here: somebody else wrote in another part since, or was done with them. Until that
      // was read it stays the one that was: at the new one their words would seem to be here, and be written over.
      const others = r.rev > doc.rev + (nothing(patch) ? 0 : 1)
      // What was linked while this was on its way stays.
      const next: MinDoc = { ...took(live.current.doc, now, patch), code: r.code, rev: others ? doc.rev : r.rev }
      newest.set(next.id, next)
      set({ doc: next })
      quietly.current = quiet
      const sent = new Set(partsOf(patch).map(partKey))
      refused.current = refused.current.filter(p => !sent.has(partKey(p)))
      if (!waiting()) unkept.delete(doc.id)
      if (others) await catchUp(r.rev)
      return true
    }
    if (r.gone) {
      setGone(true)
      tell(GONE)
      return false
    }
    if (r.bad) {
      const parts = partsOf(patch)
      if (parts.length > 1) {
        let kept = true
        for (const p of parts) kept = (await send(quiet, false, 0, partKey(p))) && kept
        return kept
      }
      refused.current = [...refused.current, patch]
    }
    if (!r.behind || tries >= TRIES) {
      tell(r.reason)
      return false
    }
    // The very part changed under the hand: both stand, and go once more.
    const fresh = await read().catch(() => undefined)
    if (!fresh) {
      tell(fresh === null ? GONE : UNSAVED)
      return false
    }
    came(fresh, fieldsOf(doc))
    return send(quiet, false, tries + 1, only)
  }, [begins, came, catchUp, read, set, tell, under, unheard, waiting])

  /** One after another: the next once those before it are through. */
  keep.current = (quiet, make = false) => {
    going.current += 1
    moves.current += 1
    const run = chain.current.then(() => send(quiet, make)).finally(() => { going.current -= 1; moves.current += 1 })
    chain.current = run.catch(() => false)
    return run
  }
  const flush = useCallback((make = false): Promise<boolean> => {
    window.clearTimeout(timer.current)
    timer.current = 0
    return keep.current(false, make)
  }, [])
  const ready = useCallback(async (enough: (left: MinPatch) => boolean = nothing): Promise<boolean> => {
    // Pressed: what was not taken is tried once more, and why not is said again.
    told.current = false
    refused.current = []
    // What is typed while it is being kept is kept too.
    for (let i = 0, went = true; went && i < TRIES; i++) {
      went = await flush(true)
      if (live.current.doc.rev && enough(unsaved(live.current))) return true
    }
    return false
  }, [flush])

  const beside = useCallback(async <T,>(sending: () => Promise<T>): Promise<T> => {
    going.current += 1
    moves.current += 1
    try {
      return await sending()
    } finally {
      going.current -= 1
      moves.current += 1
    }
  }, [])

  // ── What others write ──
  const look = useCallback(async () => {
    const { doc } = live.current
    if (!doc.rev || going.current || lost.current) return
    const at = moves.current
    const fresh = await read().catch(() => undefined)
    if (!fresh || at !== moves.current || fresh.rev < live.current.doc.rev) return
    if (fresh.rev > live.current.doc.rev || !alike(live.current.doc, fresh)) came(fresh, fieldsOf(live.current.doc))
    // What could not go while they could not be read goes now; what was not taken still waits.
    if (!timer.current && waiting()) void keep.current(true)
  }, [came, read, waiting])
  useEffect(() => {
    if (gone) return
    const again = () => { if (!document.hidden) void look() }
    const beat = window.setInterval(again, EVERY)
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.clearInterval(beat)
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [look, gone])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (waiting() || going.current) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    // Left unkept the last time: tried again, as if it had just been typed.
    if (unkept.has(live.current.doc.id) && waiting()) timer.current = window.setTimeout(() => void flush(), WAIT)
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (!waiting() && !quietly.current) return
      leave()
      // What was not taken waits for the page to be opened next.
      void flush().then(leave)
    }
  }, [flush, leave, waiting])

  const put = useCallback<MinEdit['put']>((change, typed = false) => {
    set({ now: { ...live.current.now, ...change(live.current.now) } })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = 0
      // A photo that arrives once the page was left is kept, or waits, all the same.
      void keep.current(typed).then(() => { if (!here.current) leave() })
    }, typed ? WAIT : 0)
  }, [set, leave])

  /** Asked of the database on the minutes as they stand here, then read again: `stands` says of what was read whether it is so — it may be,
   * though nobody answered. */
  const press = useCallback((ask: (id: string, rev: number) => Promise<MinKept>, stands: (d: MinDoc) => boolean, again: string) => beside(async () => {
    const { id, rev, status } = live.current.doc
    const r = await ask(id, rev).catch(() => null)
    const fresh = await read().catch(() => null)
    if (fresh) came(fresh, under(fresh))
    // Done or signed, and not read again: that much is known. Done counts one, a signature none; more than that is what somebody else
    // wrote, and until it is read the count stays the one that was.
    else if (r?.ok) set({ doc: { ...live.current.doc, rev: r.rev === rev + (status === 'draft' ? 1 : 0) ? r.rev : rev, status: 'completed', signed: r.signed ?? live.current.doc.signed } })
    const ok = r ? r.ok : !!fresh && stands(fresh)
    if (!ok) tell(!r || r.ok ? UNSAVED : r.behind ? meanwhile(again) : r.reason)
    return ok
  }), [beside, came, read, set, tell, under])

  /** What was changed here is kept, and what stands on the screen is still what whoever pressed read there: nobody signs another text. */
  const asRead = useCallback(async (again: 'Done' | 'sign'): Promise<boolean> => {
    const read_ = asKept(live.current.doc, live.current.now)
    if (!(await ready())) return false
    const { doc, now } = live.current
    // Done elsewhere meanwhile, there is nothing left to press Done for.
    if ((again === 'Done' && doc.status !== 'draft') || nothing(patchOf(doc.parts, read_, asKept(doc, now)))) return true
    tell(meanwhile(again))
    return false
  }, [ready, tell])

  const { doc, now } = state
  return useMemo<MinEdit>(() => ({
    doc, now, made: doc.rev > 0, gone, put, ready, tell, look, beside,
    settle: () => { if (waiting() || quietly.current || timer.current) void flush() },
    finish: async () => {
      if (!(await asRead('Done'))) return null
      if (live.current.doc.status !== 'draft') {
        // What was changed on finished ones is in them; who is said to have changed them is read.
        await look()
        return 'before'
      }
      if (!(await press(finishMktMinutes, d => d.status !== 'draft', 'Done'))) return null
      const { signed, me } = live.current.doc
      return (signed.by?.staff ?? null) === me ? 'now' : 'before'
    },
    sign: async () => (await asRead('sign')) && press(signMktMinutes, hasSigned, 'sign'),
    show: change => {
      const next = change(live.current.doc)
      newest.set(next.id, next)
      set({ doc: next })
    },
  }), [doc, now, gone, put, flush, ready, tell, look, beside, set, waiting, press, asRead])
}
