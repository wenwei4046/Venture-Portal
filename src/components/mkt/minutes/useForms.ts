'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { copyMktForm, deleteMktForm, saveMktForm, undoMktForm } from '@/lib/marketing/minutes-actions'
import { blankForm, copyForm, formPatch, formsFromRow, isBlankForm, NO_REST, savedForm, type Form, type FormDoc } from '@/lib/marketing/minutes-form'
import { createClient } from '@/lib/supabase/client'

// Builder › Minutes, what it keeps (note 09; as flow/useFlows.ts does the workflows): a draft until Save. Whatever changes is kept a
// moment later — only what did, one save after another, on the count each was read at —, Save keeps it and offers it in one step. A
// save whose answer never came is asked again as the same save, before anything else is sent: done once, and no word of it lost. One
// somebody else changed meanwhile is never written over: that is said, and it is read again only when asked. A new one is nobody's
// until something is changed on it; a copy is made by the database, of everything the one it is made of holds.

export interface OpenForm extends Omit<Form, 'id'> {
  /** Its id, from its first moment: a new one's is this page's to give. */
  key: string
  id: string | null
  /** As the database has it; null: not yet. */
  kept: FormDoc | null
  /** The one it is a copy of, until the copy is made. */
  copyOf: string | null
  /** Somebody changed it since it was read here. */
  stale: boolean
}
type Patch = Record<string, unknown>
/** One save, as it is asked: the same, however often. */
interface Ask { rev: number | null; patch: Patch; publish: boolean; key: string; of: FormDoc }

const WAIT = 700
/** So long until a save that nobody answered is asked again. */
const AGAIN = 5000
const UNSAVED = 'It could not be saved. Please try again.'
const opened = (f: Form): OpenForm => ({ ...f, key: f.id, kept: f.doc, copyOf: null, stale: false })
/** What of it the database has not; null: nothing. */
const patchOf = (f: OpenForm): Patch | null => formPatch(f.kept, f.doc, f.rest)
/** One just added and left as it was: shown to nobody, kept nowhere. */
export const isEmpty = (f: OpenForm) => !f.id && !f.copyOf && isBlankForm(f.doc)
/** Not what New Minutes offers. */
export const isEdited = (f: OpenForm) => f.edited || !!patchOf(f)

export function useForms(sent: readonly Form[], say: (text: string, undo?: () => void) => void) {
  const [forms, setForms] = useState<OpenForm[]>(() => sent.map(opened))
  const live = useRef(forms)
  const gone = useRef(new Set<string>())
  const line = useRef(new Map<string, Promise<boolean>>())
  const timers = useRef(new Map<string, number>())
  /** By template: the save that nobody answered yet. */
  const lost = useRef(new Map<string, Ask>())
  const told = useRef(false)
  const here = useRef(true)
  const put = useCallback((next: OpenForm[]) => { live.current = next; setForms(next) }, [])
  const set = useCallback((key: string, change: (f: OpenForm) => OpenForm) => put(live.current.map(f => (f.key === key ? change(f) : f))), [put])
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
    const go = () => saveMktForm(key, a.rev, a.patch, a.publish, a.key).catch(() => null)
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
      // Another has the name already: it is called what the database made of it, unless it was named again meanwhile.
      ...x, id: r.id, rev: r.rev, version: r.version, edited: !a.publish, kept: { ...a.of, name: r.name }, doc: x.doc.name === a.of.name ? { ...x.doc, name: r.name } : x.doc,
    }))
    return true
  }, [say, set, unheard])

  /** The copy itself is made of what the database holds: what was typed in the one it is a copy of is kept first. */
  const copied = useCallback(async (key: string, of: string): Promise<boolean> => {
    await keepRef.current(of)
    const src = find(of)
    if (src?.id && lost.current.has(of)) return unheard(key)
    const go = () => copyMktForm(of, key).catch(() => null)
    const r = src?.id ? (await go()) ?? (await go()) : null
    if (src?.id && !r) return unheard(key)
    if (r && !r.ok) say(r.reason)
    const made = r?.ok ? r.form : null
    // Nothing to copy it from — a new one, never kept —: it is made of what stands here.
    set(key, x => (made ? { ...opened(made), doc: { ...made.doc, name: x.doc.name === copyForm(src?.doc ?? x.doc).name ? made.doc.name : x.doc.name } } : { ...x, copyOf: null }))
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
    return ask(key, { rev: f.kept ? f.rev : null, patch: patch ?? {}, publish, key: crypto.randomUUID(), of: f.doc })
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

  /** What it is now, reckoned from what it is by then. */
  const change = useCallback((key: string, with_: (doc: FormDoc) => FormDoc) => {
    set(key, f => ({ ...f, doc: with_(f.doc) }))
    window.clearTimeout(timers.current.get(key))
    timers.current.set(key, window.setTimeout(() => void keep(key), WAIT))
  }, [keep, set])

  /** A new one: what every meeting needs, or a copy. */
  const add = useCallback((from?: OpenForm): string => {
    const key = crypto.randomUUID()
    put([...live.current, { key, id: null, kept: null, copyOf: from?.key ?? null, stale: false, rev: 1, version: 0, edited: true, inUse: false, names: from?.names ?? {}, rest: from ? from.rest : NO_REST, doc: from ? copyForm(from.doc) : blankForm() }])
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
    // Pressed: whether it was saved is said again.
    told.current = false
    set(key, x => ({ ...x, doc: savedForm(x.doc, x.rest) }))
    return keep(key, true)
  }, [find, keep, set])

  /** As the database has it now; null: it is not there; undefined: it could not be read. */
  const read = useCallback(async (key: string): Promise<Form | null | undefined> => {
    try {
      const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_minutes_templates')
      return error ? undefined : formsFromRow(data).find(f => f.id === key) ?? null
    } catch {
      return undefined
    }
  }, [])

  /** What was changed since it was last saved, taken back — and given back for as long as it is said. */
  const undo = useCallback(async (key: string) => {
    if (!(await keep(key))) return
    const f = find(key)
    if (!f?.id || f.stale || patchOf(f)) return
    const r = await undoMktForm(f.id, f.rev).catch(() => null)
    if (r && !r.ok) return say(r.reason)
    // No answer: what stands there now says whether it was done. Everything typed here is kept already.
    const next = r?.form ?? (await read(key))
    if (!next || next.rev === f.rev) return say('It could not be taken back. Please try again.')
    set(key, () => opened(next))
    say('Changes taken back', () => change(key, () => f.doc))
  }, [change, find, keep, read, say, set])

  const remove = useCallback(async (key: string): Promise<boolean> => {
    await (lost.current.has(key) ? keep(key) : line.current.get(key))
    window.clearTimeout(timers.current.get(key))
    const f = find(key)
    if (!f) return false
    if (f.id) {
      const r = await deleteMktForm(f.id, f.rev).catch(() => null)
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
  const waits = forms.some(f => !isEmpty(f) && !f.stale && !!patchOf(f))
  useEffect(() => {
    if (!waits) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [waits])

  return useMemo(() => ({ forms, change, add, leave, save, undo, remove, reread }), [forms, change, add, leave, save, undo, remove, reread])
}
