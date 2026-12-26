'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { saveMktStageFiles, saveMktSubtask, saveMktWork, type MktWorkPatch } from '@/lib/marketing/actions'
import { LIB_MAX_BYTES, STAGE_MAX_FILES, stagePath, subtaskPath } from '@/lib/marketing/library'
import type { MktTaskPage } from '@/lib/marketing/task'
import type { TaskDoc } from '@/lib/marketing/task-doc'
import { EMPTY_WORK, tableRows, type StageWork, type WorkLink } from '@/lib/marketing/tasks'
import { createClient } from '@/lib/supabase/client'

// What its person fills in on the stage in hand — or on a sub-task — kept as it is typed: only what changed, one save after
// another, a moment after the typing stops or at once when something is picked. What is kept comes from the page; what is
// typed lies over it until it is saved, so a page drawn again meanwhile never takes a word back — nor does the same page
// opened again within five minutes, which the router shows as it was read before the typing.

export type Answer = string | boolean | string[]
interface Typed { vals: Record<string, Answer | null>; notes?: string }

export interface Work {
  /** As it stands here. */
  now: StageWork
  /** A field's answer, null for none; `atOnce`: picked, not typed. */
  answer: (label: string, v: Answer | null, atOnce?: boolean) => void
  note: (v: string) => void
  setLinks: (list: WorkLink[]) => void
  /** Everything typed is kept: true. */
  flush: () => Promise<boolean>
  /** Files of this computer, for a File field or — null — the stage itself. */
  send: (field: string | null, files: FileList | File[]) => void
  drop: (path: string) => void
  sending: { field: string | null; says: string } | null
}

const WAIT = 700
const NONE: Typed = { vals: {} }
const empty = (t: Typed) => t.notes === undefined && !Object.keys(t.vals).length
/** What this window saved, by its hand and version, and when: it lies over a page read before then. */
const saved = new Map<string, Typed & { at: string; links?: WorkLink[] }>()
const withVals = (w: StageWork, vals: Typed['vals']): StageWork['vals'] => {
  const next = { ...w.vals }
  for (const [label, v] of Object.entries(vals)) if (v === null) delete next[label]; else next[label] = v
  return next
}
const read = (w: StageWork, key: string, at: string): StageWork => {
  const mine = saved.get(key)
  return !mine || mine.at <= at ? w : { ...w, vals: withVals(w, mine.vals), notes: mine.notes ?? w.notes, links: mine.links ?? w.links }
}
const keep = (key: string, at: string, more: Partial<Typed & { links: WorkLink[] }>) => {
  const was = saved.get(key)
  saved.set(key, { ...was, ...more, at, vals: { ...was?.vals, ...more.vals } })
}
/** Its files as they are sent back whole. */
const listOf = (w: StageWork) => w.files.map(f => ({ path: f.path, name: f.name, field: f.field }))

export function useWork({ doc, at, onPage, say }: {
  doc: TaskDoc
  /** When the page was read. */
  at: string
  onPage: (next: MktTaskPage) => void
  say: (words: string) => void
}): Work {
  const stage = doc.act === 'do' ? doc.stages[doc.at] : undefined
  const from = stage?.work ?? EMPTY_WORK
  const [base, setBase] = useState(() => read(from, doc.key, at))
  const [seen, setSeen] = useState(from)
  const [typed, setTyped] = useState<Typed>(NONE)
  const [key, setKey] = useState(doc.key)
  // Another hand or version: nothing typed is left. The page drawn again: what it brought.
  if (key !== doc.key) {
    setKey(doc.key)
    setTyped(NONE)
  }
  if (seen !== from) {
    setSeen(from)
    setBase(read(from, doc.key, at))
  }

  const live = useRef({ doc, onPage, say, typed, base })
  live.current = { doc, onPage, say, typed, base }
  const timer = useRef(0)
  const chain = useRef<Promise<boolean>>(Promise.resolve(true))
  const [sending, setSending] = useState<Work['sending']>(null)

  const save = useCallback((d: TaskDoc, patch: Omit<MktWorkPatch, 'files'>) => (d.part ? saveMktSubtask(d.project, d.part, patch) : saveMktWork(d.project, patch)), [])

  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    timer.current = 0
    const { typed: now, doc: d } = live.current
    if (empty(now)) return chain.current.then(() => empty(live.current.typed))
    const form = d.stages[d.at]?.form ?? []
    const run = chain.current.then(async () => {
      const table = (label: string) => form.find(f => f.type === 'Table' && f.label === label)
      const vals = Object.fromEntries(Object.entries(now.vals).map(([label, v]) => {
        const f = table(label)
        if (!f) return [label, typeof v === 'string' ? v.trim() || null : Array.isArray(v) && !v.length ? null : v]
        // Rows left empty at its foot are nothing yet.
        const rows = tableRows(v)
        while (rows.length > (f.rows?.length ?? 0) && !rows.at(-1)?.some(c => c.trim())) rows.pop()
        return [label, rows.length ? { rows } : null]
      }))
      const r = await save(d, { vals, ...(now.notes === undefined ? {} : { notes: now.notes }) }).catch(() => ({ ok: false as const, reason: 'It could not be saved. Please try again.' }))
      if (r.ok) keep(d.key, r.at, now)
      if (live.current.doc.key !== d.key) return r.ok
      if (!r.ok) {
        live.current.say(r.reason)
        return false
      }
      setBase(b => ({ ...b, vals: withVals(b, now.vals), notes: now.notes ?? b.notes }))
      // What was typed on meanwhile stays, to be saved next.
      setTyped(t => ({
        vals: Object.fromEntries(Object.entries(t.vals).filter(([label, v]) => v !== now.vals[label])),
        ...(t.notes !== undefined && t.notes !== now.notes ? { notes: t.notes } : {}),
      }))
      return true
    })
    chain.current = run
    return run
  }, [save])

  const later = useCallback((atOnce: boolean) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), atOnce ? 0 : WAIT)
  }, [flush])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (!empty(live.current.typed)) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (timer.current) void flush()
    }
  }, [flush])

  /** The whole list of files as it now is; answered with the task, its files' sizes and who sent them. */
  const keepFiles = useCallback(async (d: TaskDoc, files: { path: string; name: string; field: string | null }[]) => {
    const r = await (d.part ? saveMktSubtask(d.project, d.part, { files }) : saveMktStageFiles(d.project, files))
      .catch(() => ({ ok: false as const, reason: 'The files could not be saved. Please try again.' }))
    if (!r.ok) live.current.say(r.reason)
    else if (r.page) live.current.onPage(r.page)
    return r.ok
  }, [])

  const send = useCallback(async (field: string | null, list: FileList | File[]) => {
    const { doc: d, say: tell } = live.current
    const db = createClient() as unknown as SupabaseClient
    const fit = [...list].filter(f => {
      if (f.size > LIB_MAX_BYTES) tell(`${f.name} is over 2 GB. Add it as a link.`)
      return f.size <= LIB_MAX_BYTES
    })
    const room = STAGE_MAX_FILES - live.current.base.files.length
    if (fit.length > room) tell(`At most ${STAGE_MAX_FILES} files`)
    const picked = fit.slice(0, Math.max(0, room))
    const sent: { path: string; name: string; field: string | null }[] = []
    for (const [k, f] of picked.entries()) {
      setSending({ field, says: picked.length > 1 ? `Uploading ${k + 1} of ${picked.length}` : 'Uploading' })
      const path = (d.part ? subtaskPath : stagePath)(f.name, crypto.randomUUID())
      const put = await db.storage.from('marketing').upload(path, f, { contentType: f.type || undefined })
      if (put.error) tell(put.error.message || `${f.name} could not be uploaded.`)
      else sent.push({ path, name: f.name, field })
    }
    // Refused, what was just sent is taken back.
    if (sent.length && !(await keepFiles(d, [...listOf(live.current.base), ...sent]))) await db.storage.from('marketing').remove(sent.map(x => x.path))
    setSending(null)
  }, [keepFiles])

  return useMemo<Work>(() => {
    const put = (next: Typed, atOnce = false) => {
      setTyped(next)
      live.current.typed = next
      later(atOnce)
    }
    return {
      now: { ...base, vals: withVals(base, typed.vals), notes: typed.notes ?? base.notes },
      answer: (label, v, atOnce) => put({ ...live.current.typed, vals: { ...live.current.typed.vals, [label]: v } }, atOnce),
      note: v => put({ ...live.current.typed, notes: v }),
      setLinks: links => {
        const { doc: d, base: was } = live.current
        setBase(b => ({ ...b, links }))
        chain.current = chain.current.then(async () => {
          const r = await save(d, { links }).catch(() => ({ ok: false as const, reason: 'It could not be saved. Please try again.' }))
          if (r.ok) {
            keep(d.key, r.at, { links })
            return true
          }
          live.current.say(r.reason)
          setBase(b => ({ ...b, links: was.links }))
          return false
        })
      },
      flush,
      send: (field, files) => void send(field, files),
      drop: path => void keepFiles(live.current.doc, listOf(live.current.base).filter(f => f.path !== path)),
      sending,
    }
  }, [base, typed, sending, flush, send, keepFiles, later, save])
}
