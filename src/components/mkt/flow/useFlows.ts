'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteMktFlow, saveMktFlow, undoMktFlow } from '@/lib/marketing/actions'
import { blankDoc, docPatch, docPayload, isBlank, tidyDoc, type FlowDoc } from '@/lib/marketing/flow-doc'
import { flowsFromRow, flowSign, unnamed, type Flow } from '@/lib/marketing/flows'
import { createClient } from '@/lib/supabase/client'

// Builder › Workflow, what it keeps (note 08): a draft until Save. Whatever changes is kept a moment later — only its parts
// that did, one save after another, on the count each was read at — so nothing is lost with the page; Save keeps it and
// publishes it in one step. One somebody else changed meanwhile is never written over: that is said, nothing more is sent, and
// it is read again only when asked. A new one is nobody's until something stands in it.

interface Known { name: string; icon: string | null; doc: FlowDoc }
export interface OpenFlow extends Omit<Flow, 'id'> {
  /** The same from its first moment, before the database has an id for it. */
  key: string
  id: string | null
  /** As the database has it; null: not yet. */
  kept: Known | null
  /** Somebody changed it since it was read here. */
  stale: boolean
}
export type FlowChange = Partial<Known>

const WAIT = 700
const UNSAVED = 'It could not be saved. Please try again.'
const opened = (f: Flow): OpenFlow => ({ ...f, key: f.id, kept: { name: f.name, icon: f.icon, doc: f.doc }, stale: false })

/** What of it the database has not; null: nothing. */
function patchOf(f: OpenFlow): Parameters<typeof saveMktFlow>[2] | null {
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
  const made = useRef(0)
  const put = useCallback((next: OpenFlow[]) => { live.current = next; setFlows(next) }, [])
  const set = useCallback((key: string, change: (f: OpenFlow) => OpenFlow) => put(live.current.map(f => (f.key === key ? change(f) : f))), [put])
  const find = useCallback((key: string) => live.current.find(f => f.key === key), [])

  // Read again — after a write, or on coming back: what is typed here and not kept yet stands.
  useEffect(() => {
    const mine = live.current
    const known = new Map(mine.flatMap(f => (f.id ? [[f.id, f]] : [])))
    put([
      ...sent.filter(f => !gone.current.has(f.id)).map(f => {
        const own = known.get(f.id)
        if (!own) return opened(f)
        if (own.stale || f.rev < own.rev || patchOf(own)) return { ...own, inUse: f.inUse }
        return f.rev === own.rev ? { ...own, version: f.version, edited: f.edited, inUse: f.inUse } : { ...opened(f), key: own.key }
      }),
      ...mine.filter(f => !f.id || (!sent.some(x => x.id === f.id) && !!patchOf(f))),
    ])
  }, [sent, put])

  const send = useCallback(async (key: string, publish: boolean): Promise<boolean> => {
    const f = find(key)
    if (!f || f.stale || isEmpty(f)) return false
    const patch = patchOf(f)
    if (!patch && !(publish && f.edited)) return true
    const r = await saveMktFlow(f.id, f.id ? f.rev : null, patch ?? {}, publish).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) {
      if (/since you opened it/.test(r.reason)) set(key, x => ({ ...x, stale: true }))
      say(r.reason)
      return false
    }
    set(key, x => ({
      ...x, id: r.id, rev: r.rev, version: r.version, edited: !publish, kept: { name: r.name, icon: f.icon, doc: f.doc },
      // Another has the name already: it is called what the database made of it, unless it was named again meanwhile.
      name: x.name === f.name ? r.name : x.name,
    }))
    return true
  }, [find, say, set])

  /** Keeps what stands now, once what was sent before is answered. */
  const keep = useCallback((key: string, publish = false): Promise<boolean> => {
    window.clearTimeout(timers.current.get(key))
    timers.current.delete(key)
    const next = (line.current.get(key) ?? Promise.resolve(true)).then(() => send(key, publish))
    line.current.set(key, next)
    return next
  }, [send])

  const change = useCallback((key: string, p: FlowChange) => {
    set(key, f => ({ ...f, ...p }))
    window.clearTimeout(timers.current.get(key))
    timers.current.set(key, window.setTimeout(() => void keep(key), WAIT))
  }, [keep, set])

  /** A new one: empty, or a copy. */
  const add = useCallback((from?: OpenFlow): string => {
    const key = `new${++made.current}`
    const f: OpenFlow = {
      key, id: null, kept: null, stale: false, rev: 1, version: 0, edited: true, inUse: false,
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
    set(key, x => ({ ...x, doc: tidyDoc(x.doc) }))
    return keep(key, true)
  }, [find, keep, set])

  /** What was changed since it was last saved, taken back — and given back for as long as it is said. */
  const undo = useCallback(async (key: string) => {
    await keep(key)
    const f = find(key)
    if (!f?.id || f.stale || patchOf(f)) return
    const r = await undoMktFlow(f.id, f.rev).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) return say(r.reason)
    if (!r.flow) return
    const was: FlowChange = { name: f.name, icon: f.icon, doc: f.doc }
    const next = r.flow
    set(key, x => ({ ...opened(next), key: x.key }))
    say('Changes taken back', () => change(key, was))
  }, [change, find, keep, say, set])

  const remove = useCallback(async (key: string): Promise<boolean> => {
    await line.current.get(key)
    window.clearTimeout(timers.current.get(key))
    const f = find(key)
    if (!f) return false
    if (f.id) {
      const r = await deleteMktFlow(f.id, f.rev).catch(() => ({ ok: false as const, reason: 'It could not be deleted. Please try again.' }))
      if (!r.ok) { say(r.reason); return false }
      gone.current.add(f.id)
    }
    put(live.current.filter(x => x.key !== key))
    return true
  }, [find, put, say])

  /** Read again as somebody else left it: what stood here goes. */
  const reread = useCallback(async (key: string) => {
    const id = find(key)?.id
    if (!id) return
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_workflows')
    if (error) return say('It could not be read. Please try again.')
    const next = flowsFromRow(data).find(f => f.id === id)
    if (next) return set(key, x => ({ ...opened(next), key: x.key }))
    say('It was deleted')
    put(live.current.filter(x => x.key !== key))
  }, [find, put, say, set])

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
