'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { copyMktFlow, deleteMktFlow, saveMktFlow, undoMktFlow } from '@/lib/marketing/actions'
import { blankDoc, docPatch, docPayload, isBlank, tidyDoc, type FlowDoc } from '@/lib/marketing/flow-doc'
import { flowsFromRow, flowSign, unnamed, type Flow } from '@/lib/marketing/flows'
import { createClient } from '@/lib/supabase/client'

// Builder › Workflow, what it keeps (note 08): a draft until Save. Whatever changes is kept a moment later — only its parts
// that did, one save after another, on the count each was read at — so nothing is lost with the page; Save keeps it and
// publishes it in one step. A save whose answer never came is asked again as the same save, before anything else is sent: done
// once, and no word of it lost. One somebody else changed meanwhile is never written over: that is said, nothing more is sent,
// and it is read again only when asked. A new one is nobody's until something stands in it; a copy is made by the database, of
// everything the one it is made of holds.

interface Known { name: string; icon: string | null; doc: FlowDoc }
export interface OpenFlow extends Omit<Flow, 'id'> {
  /** Its id, from its first moment: a new one's is this page's to give. */
  key: string
  id: string | null
  /** As the database has it; null: not yet. */
  kept: Known | null
  /** The one it is a copy of, until the copy is made. */
  copyOf: string | null
  /** Somebody changed it since it was read here. */
  stale: boolean
}
export type FlowChange = Partial<Known>
type Patch = Parameters<typeof saveMktFlow>[2]
/** One save, as it is asked: the same, however often. */
interface Ask { rev: number | null; patch: Patch; publish: boolean; key: string; of: Known }

const WAIT = 700
/** So long until a save that nobody answered is asked again. */
const AGAIN = 5000
const UNSAVED = 'It could not be saved. Please try again.'
const opened = (f: Flow): OpenFlow => ({ ...f, key: f.id, kept: { name: f.name, icon: f.icon, doc: f.doc }, copyOf: null, stale: false })
const knownOf = (f: Known): Known => ({ name: f.name, icon: f.icon, doc: f.doc })

/** What of it the database has not; null: nothing. */
function patchOf(f: OpenFlow): Patch | null {
  const name = f.name.trim()
  if (!f.kept) return { ...(name ? { name } : {}), ...(f.icon ? { icon: f.icon } : {}), ...docPayload(f.doc) }
  const patch = { ...(name && name !== f.kept.name ? { name } : {}), ...(f.icon && f.icon !== f.kept.icon ? { icon: f.icon } : {}), ...(docPatch(f.kept.doc, f.doc) ?? {}) }
  return Object.keys(patch).length ? patch : null
}
/** One just added and left empty: shown to nobody, kept nowhere. */
export const isEmpty = (f: OpenFlow) => !f.id && !f.name.trim() && !f.icon && isBlank(f.doc)
/** Not what New Task offers. */
export const isEdited = (f: OpenFlow) => f.edited || !!patchOf(f)

export function useFlows(sent: readonly Flow[], say: (text: string, undo?: () => void) => void) {
  const [flows, setFlows] = useState<OpenFlow[]>(() => sent.map(opened))
  const live = useRef(flows)
  const gone = useRef(new Set<string>())
  const line = useRef(new Map<string, Promise<boolean>>())
  const timers = useRef(new Map<string, number>())
  /** By workflow: the save that nobody answered yet. */
  const lost = useRef(new Map<string, Ask>())
  const told = useRef(false)
  const here = useRef(true)
  const put = useCallback((next: OpenFlow[]) => { live.current = next; setFlows(next) }, [])
  const set = useCallback((key: string, change: (f: OpenFlow) => OpenFlow) => put(live.current.map(f => (f.key === key ? change(f) : f))), [put])
  const find = useCallback((key: string) => live.current.find(f => f.key === key), [])
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  // Read again — after a write, or on coming back: what is typed here and not kept yet stands.
  useEffect(() => {
    const mine = live.current
    const known = new Map(mine.map(f => [f.key, f]))
    put([
      ...sent.filter(f => !gone.current.has(f.id)).map(f => {
        const own = known.get(f.id)
        if (!own) return opened(f)
        if (own.stale || f.rev < own.rev || patchOf(own)) return { ...own, inUse: f.inUse }
        return f.rev === own.rev ? { ...own, version: f.version, edited: f.edited, inUse: f.inUse } : opened(f)
      }),
      ...mine.filter(f => !sent.some(x => x.id === f.key) && (!f.id || !!patchOf(f))),
    ])
  }, [sent, put])

  const keepRef = useRef<(key: string) => Promise<boolean>>(async () => true)
  /** Nobody answered: said once, and asked again in a while. */
  const unheard = useCallback((key: string) => {
    if (!told.current) say(UNSAVED)
    told.current = true
    if (!here.current) return false
    window.clearTimeout(timers.current.get(key))
    timers.current.set(key, window.setTimeout(() => void keepRef.current(key), AGAIN))
    return false
  }, [say])

  /** One save, until it is answered. */
  const ask = useCallback(async (key: string, a: Ask): Promise<boolean> => {
    const go = () => saveMktFlow(key, a.rev, a.patch, a.publish, a.key).catch(() => null)
    const r = (await go()) ?? (await go())
    if (!r) {
      lost.current.set(key, a)
      return unheard(key)
    }
    lost.current.delete(key)
    told.current = false
    if (!r.ok) {
      if (/since you opened it/.test(r.reason)) set(key, x => ({ ...x, stale: true }))
      say(r.reason)
      return false
    }
    set(key, x => ({
      ...x, id: r.id, rev: r.rev, version: r.version, edited: !a.publish, kept: { name: r.name, icon: a.of.icon, doc: a.of.doc },
      // Another has the name already: it is called what the database made of it, unless it was named again meanwhile.
      name: x.name === a.of.name ? r.name : x.name,
    }))
    return true
  }, [say, set, unheard])

  /** The copy itself is made of what the database holds: what was typed in the one it is a copy of is kept first. */
  const copied = useCallback(async (key: string, of: string): Promise<boolean> => {
    await keepRef.current(of)
    const src = find(of)
    if (src?.id && lost.current.has(of)) return unheard(key)
    const go = () => copyMktFlow(of, key).catch(() => null)
    const r = src?.id ? (await go()) ?? (await go()) : null
    if (src?.id && !r) return unheard(key)
    if (r && !r.ok) say(r.reason)
    const made = r?.ok ? r.flow : null
    // Nothing to copy it from — a new one, never kept —: it is made of what stands here.
    set(key, x => (made ? { ...x, id: key, rev: made.rev, version: made.version, copyOf: null, kept: knownOf(made), name: x.name === `${src?.name.trim()} copy`.slice(0, 60) ? made.name : x.name } : { ...x, copyOf: null }))
    return true
  }, [find, say, set, unheard])

  const send = useCallback(async (key: string, publish: boolean): Promise<boolean> => {
    const was = lost.current.get(key)
    if (was && !(await ask(key, was))) return false
    const of = find(key)?.copyOf
    if (of && !(await copied(key, of))) return false
    const f = find(key)
    if (!f || f.stale || isEmpty(f)) return false
    const patch = patchOf(f)
    if (!patch && !(publish && f.edited)) return true
    return ask(key, { rev: f.kept ? f.rev : null, patch: patch ?? {}, publish, key: crypto.randomUUID(), of: knownOf(f) })
  }, [ask, copied, find])

  /** Keeps what stands now, once what was sent before is answered. */
  const keep = useCallback((key: string, publish = false): Promise<boolean> => {
    window.clearTimeout(timers.current.get(key))
    timers.current.delete(key)
    const next = (line.current.get(key) ?? Promise.resolve(true)).then(() => send(key, publish))
    line.current.set(key, next)
    return next
  }, [send])
  keepRef.current = keep

  /** What it is now — or what of it, reckoned from what it is by then. */
  const change = useCallback((key: string, p: FlowChange | ((f: OpenFlow) => FlowChange)) => {
    set(key, f => ({ ...f, ...(typeof p === 'function' ? p(f) : p) }))
    window.clearTimeout(timers.current.get(key))
    timers.current.set(key, window.setTimeout(() => void keep(key), WAIT))
  }, [keep, set])

  /** A new one: empty, or a copy. */
  const add = useCallback((from?: OpenFlow): string => {
    const key = crypto.randomUUID()
    const f: OpenFlow = {
      key, id: null, kept: null, copyOf: from?.key ?? null, stale: false, rev: 1, version: 0, edited: true, inUse: false,
      name: from ? `${from.name.trim() || 'New workflow'} copy`.slice(0, 60) : '', icon: from ? flowSign(from) : null, doc: from ? structuredClone(from.doc) : blankDoc(),
    }
    put([...live.current, f])
    if (from) void keep(key)
    return key
  }, [keep, put])
  /** Left behind empty, it goes; else what is typed is kept now. */
  const leave = useCallback((key: string) => {
    const f = find(key)
    if (!f) return
    if (isEmpty(f)) put(live.current.filter(x => x.key !== key))
    else if (patchOf(f) && !f.stale) void keep(key)
  }, [find, keep, put])

  /** Saved: what New Task offers from then on. */
  const save = useCallback(async (key: string): Promise<boolean> => {
    const f = find(key)
    if (!f || unnamed(f.name)) return false
    // Pressed: whether it was saved is said again.
    told.current = false
    set(key, x => ({ ...x, doc: tidyDoc(x.doc) }))
    return keep(key, true)
  }, [find, keep, set])

  /** As the database has it now; null: it is not there; undefined: it could not be read. */
  const read = useCallback(async (key: string): Promise<Flow | null | undefined> => {
    try {
      const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_workflows')
      return error ? undefined : flowsFromRow(data).find(f => f.id === key) ?? null
    } catch {
      return undefined
    }
  }, [])

  /** What was changed since it was last saved, taken back — and given back for as long as it is said. */
  const undo = useCallback(async (key: string) => {
    if (!(await keep(key))) return
    const f = find(key)
    if (!f?.id || f.stale || patchOf(f)) return
    const r = await undoMktFlow(f.id, f.rev).catch(() => null)
    if (r && !r.ok) return say(r.reason)
    // No answer: what stands there now says whether it was done. Everything typed here is kept already.
    const next = r?.flow ?? (await read(key))
    if (!next || next.rev === f.rev) return say('It could not be taken back. Please try again.')
    set(key, () => opened(next))
    say('Changes taken back', () => change(key, knownOf(f)))
  }, [change, find, keep, read, say, set])

  const remove = useCallback(async (key: string): Promise<boolean> => {
    await (lost.current.has(key) ? keep(key) : line.current.get(key))
    window.clearTimeout(timers.current.get(key))
    const f = find(key)
    if (!f) return false
    if (f.id) {
      const r = await deleteMktFlow(f.id, f.rev).catch(() => null)
      // No answer: it went if it is not there any more.
      if (r ? !r.ok : (await read(key)) !== null) {
        say(r && !r.ok ? r.reason : 'It could not be deleted. Please try again.')
        return false
      }
      gone.current.add(f.id)
    }
    lost.current.delete(key)
    put(live.current.filter(x => x.key !== key))
    return true
  }, [find, keep, put, read, say])

  /** Read again as somebody else left it: what stood here goes. */
  const reread = useCallback(async (key: string) => {
    if (!find(key)?.id) return
    const next = await read(key)
    if (next === undefined) return say('It could not be read. Please try again.')
    lost.current.delete(key)
    if (next) return set(key, () => opened(next))
    say('It was deleted')
    put(live.current.filter(x => x.key !== key))
  }, [find, put, read, say, set])

  // Leaving with something not kept yet is asked about.
  const waits = flows.some(f => !isEmpty(f) && !f.stale && !!patchOf(f))
  useEffect(() => {
    if (!waits) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [waits])

  return useMemo(() => ({ flows, change, add, leave, save, undo, remove, reread, keep }), [flows, change, add, leave, save, undo, remove, reread, keep])
}
export type Flows = ReturnType<typeof useFlows>
