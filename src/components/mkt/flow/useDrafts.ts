'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// What a tab of the Builder keeps — its workflows (note 08), its products (note 17): a draft until Save. Whatever changes is kept a
// moment later — only its parts that did, one save after another, on the count each was read at — so nothing is lost with the page;
// Save keeps it and publishes it in one step. A save whose answer never came is asked again as the same save, before anything else
// is sent: done once, and no word of it lost. One somebody else changed meanwhile is never written over: that is said, nothing more
// is sent, and it is read again only when asked. A new one is nobody's until something stands in it; a copy is made by the database,
// of everything the one it is made of holds.

/** One as it is read. */
export interface Thing { id: string; name: string; rev: number; version: number; edited: boolean }
/** …and as the page has it; its id is there from its first moment: a new one's is this page's to give. `K`: what of it the page changes. */
export type Draft<T extends Thing, K> = T & {
  /** The database has it. */
  made: boolean
  /** As the database has it; null: not yet. */
  kept: K | null
  /** The one it is a copy of, until the copy is made. */
  copyOf: string | null
  /** Somebody changed it since it was read here. */
  stale: boolean
}
export type Say = (text: string, undo?: () => void) => void

type Answer<R> = ({ ok: true } & R) | { ok: false; reason: string }
type Named = { name: string }
/** What is asked of whatever is kept so. */
export interface Kind<T extends Thing & K, K extends Named, P> {
  known: (x: K) => K
  /** What of it the database has not; null: nothing. */
  patch: (now: K, kept: K | null) => P | null
  /** Left as it was made. */
  blank: (x: K) => boolean
  named: (name: string) => boolean
  /** A new one: empty, or a copy. */
  fresh: (from: T | null) => Omit<T, 'id' | 'rev' | 'version' | 'edited'>
  /** Without what was left empty: so it is saved. */
  tidy?: (x: K) => Partial<K>
  /** What of it is no part of the draft: read, never kept. */
  seen?: (read: T) => Partial<T>
  save: (id: string, rev: number | null, patch: P, publish: boolean, key: string) => Promise<Answer<{ rev: number; version: number; name: string }>>
  copy: (id: string, to: string) => Promise<Answer<{ now: T | null }>>
  undo: (id: string, rev: number) => Promise<Answer<{ now: T | null }>>
  remove: (id: string, rev: number) => Promise<Answer<unknown>>
  /** All of them; null: they could not be read. */
  read: () => Promise<T[] | null>
}
/** One save, as it is asked: the same, however often. */
interface Ask<K, P> { rev: number | null; patch: P; publish: boolean; key: string; of: K }

const WAIT = 700
/** So long until a save that nobody answered is asked again. */
const AGAIN = 5000
const UNSAVED = 'It could not be saved. Please try again.'

/** One just added and left empty: shown to nobody, kept nowhere. */
export const isBare = <T extends Thing & K, K extends Named, P>(kind: Kind<T, K, P>, x: Draft<T, K>) => !x.made && kind.blank(x)
/** It is not what is offered elsewhere. */
export const isChanged = <T extends Thing & K, K extends Named, P>(kind: Kind<T, K, P>, x: Draft<T, K>) => x.edited || !!kind.patch(x, x.kept)

export function useDrafts<T extends Thing & K, K extends Named, P>(kind: Kind<T, K, P>, sent: readonly T[], say: Say) {
  type One = Draft<T, K>
  const opened = useCallback((x: T): One => ({ ...x, made: true, kept: kind.known(x), copyOf: null, stale: false }), [kind])
  const [all, setAll] = useState<One[]>(() => sent.map(opened))
  const live = useRef(all)
  const gone = useRef(new Set<string>())
  const line = useRef(new Map<string, Promise<boolean>>())
  const timers = useRef(new Map<string, number>())
  /** The save of each that nobody answered yet. */
  const lost = useRef(new Map<string, Ask<K, P>>())
  const told = useRef(false)
  const here = useRef(true)
  const put = useCallback((next: One[]) => { live.current = next; setAll(next) }, [])
  const set = useCallback((id: string, change: (x: One) => One) => put(live.current.map(x => (x.id === id ? change(x) : x))), [put])
  const find = useCallback((id: string) => live.current.find(x => x.id === id), [])
  const waiting = useCallback((x: One) => kind.patch(x, x.kept), [kind])
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  // Read again — after a write, or on coming back: what is typed here and not kept yet stands.
  useEffect(() => {
    const mine = live.current
    const known = new Map(mine.map(x => [x.id, x]))
    put([
      ...sent.filter(x => !gone.current.has(x.id)).map(x => {
        const own = known.get(x.id)
        if (!own) return opened(x)
        if (own.stale || x.rev < own.rev || waiting(own)) return { ...own, ...kind.seen?.(x) }
        return x.rev === own.rev ? { ...own, version: x.version, edited: x.edited, ...kind.seen?.(x) } : opened(x)
      }),
      ...mine.filter(x => !sent.some(y => y.id === x.id) && (!x.made || !!waiting(x))),
    ])
  }, [sent, put, kind, opened, waiting])

  const keepRef = useRef<(id: string) => Promise<boolean>>(async () => true)
  /** Nobody answered: said once, and asked again in a while. */
  const unheard = useCallback((id: string) => {
    if (!told.current) say(UNSAVED)
    told.current = true
    if (!here.current) return false
    window.clearTimeout(timers.current.get(id))
    timers.current.set(id, window.setTimeout(() => void keepRef.current(id), AGAIN))
    return false
  }, [say])

  /** One save, until it is answered. */
  const ask = useCallback(async (id: string, a: Ask<K, P>): Promise<boolean> => {
    const go = () => kind.save(id, a.rev, a.patch, a.publish, a.key).catch(() => null)
    const r = (await go()) ?? (await go())
    if (!r) {
      lost.current.set(id, a)
      return unheard(id)
    }
    lost.current.delete(id)
    told.current = false
    if (!r.ok) {
      if (/since you opened it/.test(r.reason)) set(id, x => ({ ...x, stale: true }))
      say(r.reason)
      return false
    }
    set(id, x => ({
      ...x, made: true, rev: r.rev, version: r.version, edited: !a.publish, kept: { ...a.of, name: r.name },
      // Another has the name already: it is called what the database made of it, unless it was named again meanwhile.
      name: x.name === a.of.name ? r.name : x.name,
    }))
    return true
  }, [kind, say, set, unheard])

  /** The copy itself is made of what the database holds: what was typed in the one it is a copy of is kept first. */
  const copied = useCallback(async (id: string, of: string): Promise<boolean> => {
    await keepRef.current(of)
    const src = find(of)
    if (src?.made && lost.current.has(of)) return unheard(id)
    const go = () => kind.copy(of, id).catch(() => null)
    const r = src?.made ? (await go()) ?? (await go()) : null
    if (src?.made && !r) return unheard(id)
    if (r && !r.ok) say(r.reason)
    const made = r?.ok ? r.now : null
    // Nothing to copy it from — a new one, never kept —: it is made of what stands here.
    set(id, x => (made && src
      ? { ...x, ...kind.seen?.(made), made: true, rev: made.rev, version: made.version, copyOf: null, kept: kind.known(made), name: x.name === kind.fresh(src).name ? made.name : x.name }
      : { ...x, copyOf: null }))
    return true
  }, [find, kind, say, set, unheard])

  const send = useCallback(async (id: string, publish: boolean): Promise<boolean> => {
    const was = lost.current.get(id)
    if (was && !(await ask(id, was))) return false
    const of = find(id)?.copyOf
    if (of && !(await copied(id, of))) return false
    const x = find(id)
    if (!x || x.stale || isBare(kind, x)) return false
    const patch = waiting(x)
    if (!patch && !(publish && x.edited)) return true
    return ask(id, { rev: x.kept ? x.rev : null, patch: patch ?? ({} as P), publish, key: crypto.randomUUID(), of: kind.known(x) })
  }, [ask, copied, find, kind, waiting])

  /** Keeps what stands now, once what was sent before is answered. */
  const keep = useCallback((id: string, publish = false): Promise<boolean> => {
    window.clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    const next = (line.current.get(id) ?? Promise.resolve(true)).then(() => send(id, publish))
    line.current.set(id, next)
    return next
  }, [send])
  keepRef.current = keep

  /** What it is now — or what of it, reckoned from what it is by then. */
  const change = useCallback((id: string, p: Partial<K> | ((x: One) => Partial<K>)) => {
    set(id, x => ({ ...x, ...(typeof p === 'function' ? p(x) : p) }))
    window.clearTimeout(timers.current.get(id))
    timers.current.set(id, window.setTimeout(() => void keep(id), WAIT))
  }, [keep, set])

  /** A new one: empty, or a copy. */
  const add = useCallback((from?: One): string => {
    const id = crypto.randomUUID()
    put([...live.current, { ...kind.fresh(from ?? null), id, rev: 1, version: 0, edited: true, made: false, kept: null, copyOf: from?.id ?? null, stale: false } as unknown as One])
    if (from) void keep(id)
    return id
  }, [keep, kind, put])
  /** Left behind empty, it goes; else what is typed is kept now. */
  const leave = useCallback((id: string) => {
    const x = find(id)
    if (!x) return
    if (isBare(kind, x)) put(live.current.filter(y => y.id !== id))
    else if (waiting(x) && !x.stale) void keep(id)
  }, [find, keep, kind, put, waiting])

  /** Saved: offered elsewhere from then on. */
  const save = useCallback(async (id: string): Promise<boolean> => {
    const x = find(id)
    if (!x || !kind.named(x.name)) return false
    // Pressed: whether it was saved is said again.
    told.current = false
    set(id, y => ({ ...y, ...kind.tidy?.(y) }))
    return keep(id, true)
  }, [find, keep, kind, set])

  /** As the database has it now; null: it is not there; undefined: it could not be read. */
  const read = useCallback(async (id: string): Promise<T | null | undefined> => {
    const now = await kind.read().catch(() => null)
    return now ? now.find(x => x.id === id) ?? null : undefined
  }, [kind])

  /** What was changed since it was last saved, taken back — and given back for as long as it is said. */
  const undo = useCallback(async (id: string) => {
    if (!(await keep(id))) return
    const x = find(id)
    if (!x?.made || x.stale || waiting(x)) return
    const r = await kind.undo(id, x.rev).catch(() => null)
    if (r && !r.ok) return say(r.reason)
    // No answer: what stands there now says whether it was done. Everything typed here is kept already.
    const next = r?.now ?? (await read(id))
    if (!next || next.rev === x.rev) return say('It could not be taken back. Please try again.')
    set(id, () => opened(next))
    say('Changes taken back', () => change(id, kind.known(x)))
  }, [change, find, keep, kind, opened, read, say, set, waiting])

  const remove = useCallback(async (id: string): Promise<boolean> => {
    await (lost.current.has(id) ? keep(id) : line.current.get(id))
    window.clearTimeout(timers.current.get(id))
    const x = find(id)
    if (!x) return false
    if (x.made) {
      const r = await kind.remove(id, x.rev).catch(() => null)
      // No answer: it went if it is not there any more.
      if (r ? !r.ok : (await read(id)) !== null) {
        say(r && !r.ok ? r.reason : 'It could not be deleted. Please try again.')
        return false
      }
      gone.current.add(id)
    }
    lost.current.delete(id)
    put(live.current.filter(y => y.id !== id))
    return true
  }, [find, keep, kind, put, read, say])

  /** Read again as somebody else left it: what stood here goes. */
  const reread = useCallback(async (id: string) => {
    if (!find(id)?.made) return
    const next = await read(id)
    if (next === undefined) return say('It could not be read. Please try again.')
    lost.current.delete(id)
    if (next) return set(id, () => opened(next))
    say('It was deleted')
    put(live.current.filter(x => x.id !== id))
  }, [find, opened, put, read, say, set])

  // Leaving with something not kept yet is asked about.
  const waits = all.some(x => !isBare(kind, x) && !x.stale && !!waiting(x))
  useEffect(() => {
    if (!waits) return
    const stay = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', stay)
    return () => window.removeEventListener('beforeunload', stay)
  }, [waits])

  return useMemo(() => ({ all, change, add, leave, save, undo, remove, reread }), [all, change, add, leave, save, undo, remove, reread])
}
