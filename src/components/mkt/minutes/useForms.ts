'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteMktForm, saveMktForm, undoMktForm } from '@/lib/marketing/minutes-actions'
import { blankForm, copyForm, formPatch, formsFromRow, isBlankForm, NO_REST, savedForm, type Form, type FormDoc } from '@/lib/marketing/minutes-form'
import { createClient } from '@/lib/supabase/client'

// Builder › Minutes, what it keeps (note 09; as flow/useFlows.ts does the workflows): a draft until Save. Whatever changes is kept a
// moment later — only what did, one save after another, on the count it was read at —, Save keeps it and offers it in one step. One
// somebody else changed meanwhile is never written over: that is said, and it is read again only when asked. A new one is nobody's
// until something is changed on it.

export interface OpenForm extends Omit<Form, 'id'> {
  /** The same from its first moment, before the database has an id for it. */
  key: string
  id: string | null
  /** As the database has it; null: not yet. */
  kept: FormDoc | null
  /** Somebody changed it since it was read here. */
  stale: boolean
}

const WAIT = 700
const UNSAVED = 'It could not be saved. Please try again.'
const opened = (f: Form): OpenForm => ({ ...f, key: f.id, kept: f.doc, stale: false })
const patchOf = (f: OpenForm) => formPatch(f.kept, f.doc, f.rest)
/** One just added and left as it was: shown to nobody, kept nowhere. */
export const isEmpty = (f: OpenForm) => !f.id && isBlankForm(f.doc)
/** Not what New Minutes offers. */
export const isEdited = (f: OpenForm) => f.edited || !!patchOf(f)

export function useForms(sent: readonly Form[], say: (text: string, undo?: () => void) => void) {
  const [forms, setForms] = useState<OpenForm[]>(() => sent.map(opened))
  const live = useRef(forms)
  const gone = useRef(new Set<string>())
  const line = useRef(new Map<string, Promise<boolean>>())
  const timers = useRef(new Map<string, number>())
  const made = useRef(0)
  const put = useCallback((next: OpenForm[]) => { live.current = next; setForms(next) }, [])
  const set = useCallback((key: string, change: (f: OpenForm) => OpenForm) => put(live.current.map(f => (f.key === key ? change(f) : f))), [put])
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
    const r = await saveMktForm(f.id, f.id ? f.rev : null, patch ?? {}, publish).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) {
      if (/since you opened it/.test(r.reason)) set(key, x => ({ ...x, stale: true }))
      say(r.reason)
      return false
    }
    set(key, x => ({
      // Another has the name already: it is called what the database made of it, unless it was named again meanwhile.
      ...x, id: r.id, rev: r.rev, version: r.version, edited: !publish, kept: { ...f.doc, name: r.name }, doc: x.doc.name === f.doc.name ? { ...x.doc, name: r.name } : x.doc,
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

  const change = useCallback((key: string, with_: (doc: FormDoc) => FormDoc) => {
    set(key, f => ({ ...f, doc: with_(f.doc) }))
    window.clearTimeout(timers.current.get(key))
    timers.current.set(key, window.setTimeout(() => void keep(key), WAIT))
  }, [keep, set])

  /** A new one: what every meeting needs, or a copy. */
  const add = useCallback((from?: OpenForm): string => {
    const key = `new${++made.current}`
    put([...live.current, { key, id: null, kept: null, stale: false, rev: 1, version: 0, edited: true, inUse: false, rest: from ? { ...NO_REST, rules: from.rest.rules } : NO_REST, doc: from ? copyForm(from.doc) : blankForm() }])
    if (from) void keep(key)
    return key
  }, [keep, put])
  /** Left behind as it was, it goes; else what is typed is kept now. */
  const leave = useCallback((key: string) => {
    const f = find(key)
    if (!f) return
    if (isEmpty(f)) put(live.current.filter(x => x.key !== key))
    else if (patchOf(f) && !f.stale) void keep(key)
  }, [find, keep, put])

  /** Saved: what New Minutes offers from then on. */
  const save = useCallback(async (key: string): Promise<boolean> => {
    const f = find(key)
    if (!f || !f.doc.name.trim()) return false
    set(key, x => ({ ...x, doc: savedForm(x.doc, x.rest) }))
    return keep(key, true)
  }, [find, keep, set])

  /** What was changed since it was last saved, taken back — and given back for as long as it is said. */
  const undo = useCallback(async (key: string) => {
    await keep(key)
    const f = find(key)
    if (!f?.id || f.stale || patchOf(f)) return
    const r = await undoMktForm(f.id, f.rev).catch(() => ({ ok: false as const, reason: UNSAVED }))
    if (!r.ok) return say(r.reason)
    if (!r.form) return
    const was = f.doc
    const next = r.form
    set(key, x => ({ ...opened(next), key: x.key }))
    say('Changes taken back', () => change(key, () => was))
  }, [change, find, keep, say, set])

  const remove = useCallback(async (key: string): Promise<boolean> => {
    await line.current.get(key)
    window.clearTimeout(timers.current.get(key))
    const f = find(key)
    if (!f) return false
    if (f.id) {
      const r = await deleteMktForm(f.id, f.rev).catch(() => ({ ok: false as const, reason: 'It could not be deleted. Please try again.' }))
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
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_minutes_templates')
    if (error) return say('It could not be read. Please try again.')
    const next = formsFromRow(data).find(f => f.id === id)
    if (next) return set(key, x => ({ ...opened(next), key: x.key }))
    say('It was deleted')
    put(live.current.filter(x => x.key !== key))
  }, [find, put, say, set])

  // Leaving with something not kept yet is asked about.
  const waits = forms.some(f => !isEmpty(f) && !f.stale && !!patchOf(f))
  useEffect(() => {
    if (!waits) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [waits])

  return useMemo(() => ({ forms, change, add, leave, save, undo, remove, reread }), [forms, change, add, leave, save, undo, remove, reread])
}
