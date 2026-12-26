'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { saveMktStageFiles, saveMktSubtask, saveMktWork, type MktWorkPatch } from '@/lib/marketing/actions'
import { LIB_MAX_BYTES, STAGE_MAX_FILES, type LibFile } from '@/lib/marketing/library'
import type { MktTaskPage } from '@/lib/marketing/task'
import type { TaskDoc } from '@/lib/marketing/task-doc'
import { EMPTY_WORK, filledRows, tableRows, type StageFile, type StageWork, type WorkLink } from '@/lib/marketing/tasks'
import { bring, takeBack } from '../library/send'

// What its person fills in on the stage in hand — or on a sub-task — kept as it is typed: only what changed, a moment after
// the typing stops or at once when something is picked. One change after another, each made on what the one before it left:
// files and links are sent as whole lists, so of two made at once the second would take the first back. What is kept comes
// from the page; what is typed lies over it until it is saved, so a page drawn again meanwhile never takes a word back — nor
// does the same page opened again within five minutes, which the router shows as it was read before the typing.

export type Answer = string | boolean | string[]
interface Typed { vals: Record<string, Answer | null>; notes?: string }
/** A link put on, or taken off. */
interface Linked { url: string; on: boolean }
type Listed = NonNullable<MktWorkPatch['files']>

export interface Work {
  /** As it stands here. */
  now: StageWork
  /** A field's answer, null for none; `atOnce`: picked, not typed. */
  answer: (label: string, v: Answer | null, atOnce?: boolean) => void
  note: (v: string) => void
  /** A link of a stage that asks for nothing by name: put on, or taken off. */
  link: (url: string, on: boolean) => void
  /** Everything changed here is kept: true. */
  flush: () => Promise<boolean>
  /** Files of this computer, for a File field or — null — the stage itself: filed in the Library as they are kept here. */
  send: (field: string | null, files: FileList | File[]) => void
  /** Files of the Library put on it, and those of it taken off again, by their ids. */
  pick: (field: string | null, add: readonly LibFile[], off: readonly string[]) => void
  drop: (field: string | null, path: string) => void
  /** Files on their way up, in words, by their field ('' for the stage's own). */
  sending: Readonly<Record<string, string>>
}

export const UNSAVED = 'It could not be saved. Please try again.'
const WAIT = 700
/** How long it rests before it asks again for an answer that was lost. */
const REST = 1200
const NONE: Typed = { vals: {} }
const empty = (t: Typed) => t.notes === undefined && !Object.keys(t.vals).length
/** The same file in the same place: one of the Library's may answer two fields. */
const same = (a: { path: string; field: string | null }, b: { path: string; field: string | null }) => a.path === b.path && a.field === b.field
/** What became of a change: kept, refused — or nobody can say, for its answer never came. */
type End = 'kept' | 'refused' | 'lost'
/** What this window saved, by its hand and version: each part with when it was, to lie over a page read before then. */
type Since<T> = readonly [T, string]
interface Kept { vals: Record<string, Since<Answer | null>>; notes?: Since<string>; links?: Since<WorkLink[]>; files?: Since<StageFile[]> }
const saved = new Map<string, Kept>()
const withVals = (w: StageWork, vals: Typed['vals']): StageWork['vals'] => {
  const next = { ...w.vals }
  for (const [label, v] of Object.entries(vals)) if (v === null) delete next[label]; else next[label] = v
  return next
}
const withLinks = (list: WorkLink[], changes: readonly Linked[]): WorkLink[] => changes.reduce(
  (l, c) => (!c.on ? l.filter(x => x.url !== c.url) : l.some(x => x.url === c.url) ? l : [...l, { url: c.url, label: '' }]), list,
)
const read = (w: StageWork, key: string, at: string): StageWork => {
  const mine = saved.get(key)
  if (!mine) return w
  const or = <T,>(part: Since<T> | undefined, was: T): T => (part && part[1] > at ? part[0] : was)
  const vals = Object.fromEntries(Object.entries(mine.vals).flatMap(([label, [v, when]]) => (when > at ? [[label, v]] : [])))
  return { vals: withVals(w, vals), notes: or(mine.notes, w.notes), links: or(mine.links, w.links), files: or(mine.files, w.files) }
}
const keep = (key: string, at: string, { vals, notes, links, files }: Partial<Typed & { links: WorkLink[]; files: StageFile[] }>) => {
  const was = saved.get(key) ?? { vals: {} }
  const more = Object.fromEntries(Object.entries(vals ?? {}).map(([label, v]) => [label, [v, at] as const]))
  saved.set(key, { ...was, vals: { ...was.vals, ...more }, ...(notes === undefined ? {} : { notes: [notes, at] }), ...(links ? { links: [links, at] } : {}), ...(files ? { files: [files, at] } : {}) })
}
/** Its files as they are sent back whole. */
const listOf = (w: StageWork): Listed => w.files.map(f => ({ path: f.path, name: f.name, field: f.field }))
/** What the stage in hand, or the sub-task, holds on a page read since. */
const workIn = (page: MktTaskPage, d: TaskDoc): StageWork | undefined => (d.part ? page.subtasks.find(x => x.id === d.part) : page.stages.find(x => x.idx === d.stages[d.at]?.idx))?.work

/** A state whose newest value can be read before it is drawn. */
function useNewest<T>(first: () => T): readonly [T, RefObject<T>, (next: T) => void] {
  const [value, set] = useState(first)
  const newest = useRef(value)
  useLayoutEffect(() => { newest.current = value }, [value])
  const put = useCallback((next: T) => {
    newest.current = next
    set(() => next)
  }, [])
  return [value, newest, put]
}

export function useWork({ doc, at, onPage, say }: {
  doc: TaskDoc
  /** When the page was read. */
  at: string
  /** The task read again with a change of its files, and when. */
  onPage: (next: MktTaskPage, at: string) => void
  say: (words: string) => void
}): Work {
  const stage = doc.act === 'do' ? doc.stages[doc.at] : undefined
  const from = stage?.work ?? EMPTY_WORK
  const [base, held, putBase] = useNewest(() => read(from, doc.key, at))
  const [typed, typing, putTyped] = useNewest<Typed>(() => NONE)
  const [linked, linking, putLinked] = useNewest<readonly Linked[]>(() => [])
  const [seen, setSeen] = useState(from)
  const [key, setKey] = useState(doc.key)
  // Another hand or version: nothing typed is left. The page drawn again: what it brought.
  if (key !== doc.key) {
    setKey(doc.key)
    putTyped(NONE)
    putLinked([])
  }
  if (seen !== from) {
    setSeen(from)
    putBase(read(from, doc.key, at))
  }

  const live = useRef({ doc, onPage, say })
  live.current = { doc, onPage, say }
  const timer = useRef(0)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  /** Changes on their way, and how many were refused. */
  const out = useRef({ going: 0, refused: 0 })
  const [sending, setSending] = useState<Work['sending']>({})

  /** The next change, once those before it are through: its answer is drawn, a refusal said — unless the stage is over by then. */
  const turn = useCallback((send: (d: TaskDoc) => Promise<{ ok: true; draw?: () => void } | { ok: false; reason: string }>): Promise<End> => {
    const { doc: d } = live.current
    const here = () => live.current.doc.key === d.key
    out.current.going += 1
    const run = chain.current.then(async (): Promise<End> => {
      const r = here() ? await send(d).catch(() => null) : { ok: false as const, reason: '' }
      out.current.going -= 1
      if (!r?.ok) out.current.refused += 1
      const end: End = !r ? 'lost' : r.ok ? 'kept' : 'refused'
      if (!here()) return end
      if (r?.ok) r.draw?.()
      else live.current.say(r?.reason ?? UNSAVED)
      return end
    })
    chain.current = run
    return run
  }, [])
  const save = useCallback((d: TaskDoc, patch: Omit<MktWorkPatch, 'files'>) => (d.part ? saveMktSubtask(d.project, d.part, patch) : saveMktWork(d.project, d.stages[d.at].idx, patch)), [])

  /** What is typed by then. */
  const words = useCallback(async (d: TaskDoc) => {
    const now = typing.current
    if (empty(now)) return { ok: true as const }
    const form = d.stages[d.at]?.form ?? []
    const vals = Object.fromEntries(Object.entries(now.vals).map(([label, v]) => {
      const table = form.find(f => f.type === 'Table' && f.label === label)
      if (!table) return [label, typeof v === 'string' ? v.trim() || null : Array.isArray(v) && !v.length ? null : v]
      const rows = filledRows(tableRows(v), table.rows?.length)
      return [label, rows.length ? { rows } : null]
    }))
    const r = await save(d, { vals, ...(now.notes === undefined ? {} : { notes: now.notes }) })
    if (!r.ok) return r
    return {
      ok: true as const,
      draw: () => {
        keep(d.key, r.at, now)
        putBase({ ...held.current, vals: withVals(held.current, now.vals), notes: now.notes ?? held.current.notes })
        // What was typed on meanwhile stays, to be saved next.
        const { vals: more, notes } = typing.current
        putTyped({ vals: Object.fromEntries(Object.entries(more).filter(([label, v]) => v !== now.vals[label])), ...(notes !== undefined && notes !== now.notes ? { notes } : {}) })
      },
    }
  }, [save, held, putBase, typing, putTyped])

  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current)
    timer.current = 0
    const { refused } = out.current
    do {
      if (!empty(typing.current)) void turn(words)
      await chain.current
    } while (out.current.refused === refused && !empty(typing.current))
    return out.current.refused === refused
  }, [turn, words, typing])

  const later = useCallback((atOnce: boolean) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), atOnce ? 0 : WAIT)
  }, [flush])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (!empty(typing.current) || out.current.going) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      if (timer.current) void flush()
    }
  }, [flush, typing])

  /** The whole list of files, changed from what it is by then; answered with the task, its files' sizes and who sent them. */
  const keepFiles = useCallback((change: (was: Listed) => Listed) => turn(async d => {
    const was = listOf(held.current)
    const files = change(was)
    if (files.length === was.length && files.every((f, i) => same(f, was[i]))) return { ok: true }
    const send = () => (d.part ? saveMktSubtask(d.project, d.part, { files }) : saveMktStageFiles(d.project, d.stages[d.at].idx, files))
    // The whole list: sent once more where an answer was lost, it is kept as it was, or kept now.
    const r = await send().catch(() => new Promise(done => window.setTimeout(done, REST)).then(send))
    if (!r.ok) return r
    return {
      ok: true,
      draw: () => {
        const now = (r.page && workIn(r.page, d)?.files)
          ?? files.map(f => held.current.files.find(x => same(x, f)) ?? { path: f.path, name: f.name, field: f.field, size: 0, mime: '', by: '', at: null })
        keep(d.key, r.at, { files: now })
        putBase({ ...held.current, files: now })
        if (r.page) live.current.onPage(r.page, r.at)
      },
    }
  }), [turn, held, putBase])

  const send = useCallback(async (field: string | null, list: FileList | File[]) => {
    const { doc: d, say: tell } = live.current
    const at = field ?? ''
    const fit = [...list].filter(f => {
      if (f.size > LIB_MAX_BYTES) tell(`${f.name} is over 2 GB. Add it as a link.`)
      return f.size <= LIB_MAX_BYTES
    })
    const room = STAGE_MAX_FILES - held.current.files.length
    if (fit.length > room) tell(`At most ${STAGE_MAX_FILES} files`)
    const picked = fit.slice(0, Math.max(0, room))
    if (!picked.length) return
    out.current.going += 1
    // All at once, each with its small pictures beside it.
    const parts = picked.map(() => 0)
    const count = () => {
      const says = picked.length > 1 ? `Uploading ${Math.min(picked.length, parts.filter(n => n >= 1).length + 1)} of ${picked.length}` : 'Uploading'
      setSending(s => (s[at] === says ? s : { ...s, [at]: says }))
    }
    count()
    const said = await bring(picked, { part: (i, n) => { parts[i] = n; count() } }).catch(() => picked.map(() => ({ ok: false as const, reason: UNSAVED })))
    const sent = said.flatMap((r, i) => {
      if (!r.ok) tell(`${picked[i].name}: ${r.reason}`)
      return r.ok ? [{ ...r.file, name: picked[i].name, field }] : []
    })
    // Refused, or the stage over by now: what was just sent is taken back. Where no answer came it may be kept: it stays.
    if (sent.length && (live.current.doc.key !== d.key || await keepFiles(was => [...was, ...sent]) === 'refused')) await takeBack(sent)
    out.current.going -= 1
    setSending(s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== at)))
  }, [keepFiles, held])

  return useMemo<Work>(() => {
    const put = (next: Typed, atOnce = false) => {
      putTyped(next)
      later(atOnce)
    }
    return {
      now: { ...base, vals: withVals(base, typed.vals), notes: typed.notes ?? base.notes, links: withLinks(base.links, linked) },
      answer: (label, v, atOnce) => put({ ...typing.current, vals: { ...typing.current.vals, [label]: v } }, atOnce),
      note: v => put({ ...typing.current, notes: v }),
      link: (url, on) => {
        const change = { url, on }
        putLinked([...linking.current, change])
        void turn(async d => {
          const links = withLinks(held.current.links, [change])
          const r = await save(d, { links })
          return r.ok ? { ok: true, draw: () => { keep(d.key, r.at, { links }); putBase({ ...held.current, links }) } } : r
        }).then(() => putLinked(linking.current.filter(x => x !== change)))
      },
      flush,
      send: (field, files) => void send(field, files),
      pick: (field, add, off) => {
        const here = held.current.files
        const gone = here.filter(f => f.lib && off.includes(f.lib) && f.field === field)
        const more = add.flatMap(f => (f.path && !here.some(x => same(x, { path: f.path!, field })) ? { path: f.path, name: f.name, field } : []))
        const room = STAGE_MAX_FILES - here.length + gone.length
        if (more.length > room) live.current.say(`At most ${STAGE_MAX_FILES} files`)
        if (gone.length || more.length) void keepFiles(was => [...was.filter(f => !gone.some(x => same(x, f))), ...more.slice(0, Math.max(0, room))])
      },
      drop: (field, path) => void keepFiles(was => was.filter(f => !same(f, { path, field }))),
      sending,
    }
  }, [base, typed, linked, sending, flush, send, keepFiles, later, save, turn, held, typing, linking, putBase, putTyped, putLinked])
}
