'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { Clash, MktWorkPatch } from '@/lib/marketing/actions'
import { LIB_MAX_BYTES, STAGE_MAX_FILES, type LibFile } from '@/lib/marketing/library'
import type { MktTaskPage } from '@/lib/marketing/task'
import type { TaskDoc } from '@/lib/marketing/task-doc'
import { EMPTY_WORK, NOTE, filledRows, tableRows, workFromRow, type FormField, type StageFile, type StageWork, type WorkLink } from '@/lib/marketing/tasks'
import { bring, takeBack } from '../library/send'
import { askTwice } from '../library/twice'
import type { TaskHands } from './hands'

// What its person fills in on the stage in hand — or on a sub-task — kept as it is typed: only what changed, a moment after
// the typing stops or at once when something is picked. One change after another, each made on what the one before it left:
// files and links are sent as whole lists, so of two made at once the second would take the first back. What is kept comes
// from the page; what is typed lies over it until it is saved, so a page drawn again meanwhile never takes a word back — nor
// does the same page opened again within five minutes, which the router shows as it was read before the typing.
//
// Two people may be in one form — its person, and a manager who works for them (2026-12-27), or one person in two windows. A save
// says what this window knows to have stood in each field it changes; written in by somebody else since, that field is refused, and
// it alone: what was typed stays, theirs is shown beside it, and one of the two is chosen before anything is handed in — here, or once
// the page is opened again in this window. Typed in and put back to what it said before, it changes nothing: theirs stand, and are shown.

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
  /** What somebody else wrote meanwhile in a field typed in here ('' for the note), null where they emptied it. */
  clash: Readonly<Record<string, Answer | null>>
  /** Theirs is taken, or what was typed here put in its place. */
  settle: (label: string, theirs: boolean) => void
}

export const UNSAVED = 'It could not be saved. Please try again.'
const WAIT = 700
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
/** What this window sent of a field, by its hand and version: it may stand there, whether or not its answer came. */
const sentOf = new Map<string, unknown[]>()
const SENT = 20
const sentKey = (key: string, label: string) => `${key}\n${label}`
/** What was typed in a field somebody else wrote in meanwhile, neither chosen yet: by its hand and version, and in whose hands. */
interface Unsettled { typed: Typed; clash: Clash; began: Record<string, unknown> }
const unsettled = new Map<string, Unsettled>()
const unsettledKey = (key: string, { who }: TaskHands) => `${key}\n${who ?? ''}`
/** An answer as it is saved: a table's rows, a line without the spaces round it; null — none. */
function asSaved(form: readonly FormField[], label: string, v: Answer | null | undefined): NonNullable<MktWorkPatch['vals']>[string] {
  const table = form.find(f => f.type === 'Table' && f.label === label)
  if (!table) return typeof v === 'string' ? v.trim() || null : Array.isArray(v) && !v.length ? null : v ?? null
  const rows = filledRows(tableRows(v), table.rows?.length)
  return rows.length ? { rows } : null
}
/** A field as the database has it, as the page holds it. */
const asHeld = (label: string, v: unknown): Answer | null => (label === NOTE ? (typeof v === 'string' ? v : '') : (workFromRow({ vals: { [label]: v } }).vals[label] ?? null))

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

/** A change's answer: `draw` — what it leaves on the page, kept or not. */
type Sent = { ok: true; draw?: () => void } | { ok: false; reason: string; draw?: () => void }

export function useWork({ doc, hands, at, onPage, say }: {
  doc: TaskDoc
  /** Who presses: its person, or a manager for them. */
  hands: TaskHands
  /** When the page was read. */
  at: string
  /** The task read again with a change of its files, and when. */
  onPage: (next: MktTaskPage, at: string) => void
  say: (words: string) => void
}): Work {
  const stage = doc.act === 'do' ? doc.stages[doc.at] : undefined
  const from = stage?.work ?? EMPTY_WORK
  const [base, held, putBase] = useNewest(() => read(from, doc.key, at))
  const [left] = useState(() => unsettled.get(unsettledKey(doc.key, hands)))
  const [typed, typing, putTyped] = useNewest<Typed>(() => left?.typed ?? NONE)
  const [linked, linking, putLinked] = useNewest<readonly Linked[]>(() => [])
  const [clash, clashing, putClash] = useNewest<Clash>(() => left?.clash ?? {})
  /** What stood in a field when the typing in it began, and in whose hands it is typed. */
  const began = useRef<Record<string, unknown>>(left?.began ?? {})
  const by = useRef(hands)
  const [seen, setSeen] = useState(from)
  const [key, setKey] = useState(doc.key)
  // Another hand or version: nothing typed is left. The page drawn again: what it brought.
  if (key !== doc.key) {
    setKey(doc.key)
    putTyped(NONE)
    putLinked([])
    putClash({})
  }
  if (seen !== from) {
    setSeen(from)
    putBase(read(from, doc.key, at))
  }

  useEffect(() => {
    const of = unsettledKey(doc.key, by.current)
    const labels = Object.keys(clash)
    if (!labels.length) return void unsettled.delete(of)
    unsettled.set(of, {
      clash, began: Object.fromEntries(labels.map(label => [label, began.current[label]])),
      typed: { vals: Object.fromEntries(Object.entries(typed.vals).filter(([label]) => label in clash)), ...(typed.notes !== undefined && NOTE in clash ? { notes: typed.notes } : {}) },
    })
  }, [doc.key, clash, typed])

  const live = useRef({ doc, hands, onPage, say })
  live.current = { doc, hands, onPage, say }
  const timer = useRef(0)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  /** Changes on their way, and how many were refused. */
  const out = useRef({ going: 0, refused: 0 })
  const [sending, setSending] = useState<Work['sending']>({})

  /** The next change, once those before it are through: its answer is drawn, a refusal said — unless the stage is over by then. */
  const turn = useCallback((send: (d: TaskDoc) => Promise<Sent>): Promise<End> => {
    const { doc: d } = live.current
    const here = () => live.current.doc.key === d.key
    out.current.going += 1
    const run = chain.current.then(async (): Promise<End> => {
      const r = here() ? await send(d).catch(() => null) : { ok: false as const, reason: '' }
      out.current.going -= 1
      if (!r?.ok) out.current.refused += 1
      const end: End = !r ? 'lost' : r.ok ? 'kept' : 'refused'
      if (!here()) return end
      r?.draw?.()
      if (!r?.ok) live.current.say(r?.reason ?? UNSAVED)
      return end
    })
    chain.current = run
    return run
  }, [])

  /** What is typed and may be saved: all of it but where somebody else's words wait to be looked at. */
  const free = useCallback((past: Clash = {}): Typed => {
    const { vals, notes } = typing.current
    const waits = { ...clashing.current, ...past }
    return { vals: Object.fromEntries(Object.entries(vals).filter(([label]) => !(label in waits))), ...(notes !== undefined && !(NOTE in waits) ? { notes } : {}) }
  }, [typing, clashing])

  /** What is typed by then. A field somebody else wrote in is left out, and the rest saved without it. */
  const words = useCallback(async (d: TaskDoc): Promise<Sent> => {
    const form = d.stages[d.at]?.form ?? []
    let met: Clash = {}
    let reason = ''
    const meet = () => { if (reason) putClash({ ...clashing.current, ...met }) }
    for (;;) {
      const now = free(met)
      if (empty(now)) return reason ? { ok: false, reason, draw: meet } : { ok: true }
      const vals = Object.fromEntries(Object.entries(now.vals).map(([label, v]) => [label, asSaved(form, label, v)]))
      const all: [string, unknown][] = [...Object.entries(vals), ...(now.notes === undefined ? [] : [[NOTE, now.notes] as [string, unknown]])]
      const stood = (label: string) => [began.current[label] ?? null, ...(sentOf.get(sentKey(d.key, label)) ?? [])]
      const was = { vals: Object.fromEntries(Object.keys(vals).map(label => [label, stood(label)])), ...(now.notes === undefined ? {} : { notes: stood(NOTE).map(x => String(x ?? '')) }) }
      // From here on it may stand there, unless it is refused.
      const before = all.map(([label]) => [label, sentOf.get(sentKey(d.key, label)) ?? []] as const)
      for (const [label, v] of all) sentOf.set(sentKey(d.key, label), [...(sentOf.get(sentKey(d.key, label)) ?? []), v].slice(-SENT))
      const r = await by.current.save(d, d.stages[d.at].idx, { vals, ...(now.notes === undefined ? {} : { notes: now.notes }), was })
      if (!r.ok) {
        for (const [label, had] of before) sentOf.set(sentKey(d.key, label), had)
        const more = Object.entries(r.clash ?? {}).filter(([label]) => all.some(([x]) => x === label))
        if (!more.length) return { ok: false, reason: r.reason, draw: meet }
        met = { ...met, ...Object.fromEntries(more) }
        reason ||= r.reason
        continue
      }
      // Put back to what they said before, these are as somebody else wrote them: said, and looked at before anything is handed in.
      const theirs = r.theirs ?? {}
      if (Object.keys(theirs).length) reason ||= `${Object.keys(theirs).map(label => (label === NOTE ? 'Notes' : label)).join(', ')}: changed meanwhile.`
      const draw = () => {
        meet()
        const kept: Typed = {
          vals: { ...now.vals, ...Object.fromEntries(Object.entries(theirs).flatMap(([label, v]) => (label === NOTE ? [] : [[label, asHeld(label, v)]]))) },
          ...(now.notes === undefined ? {} : { notes: NOTE in theirs ? String(theirs[NOTE] ?? '') : now.notes }),
        }
        keep(d.key, r.at, kept)
        putBase({ ...held.current, vals: withVals(held.current, kept.vals), notes: kept.notes ?? held.current.notes })
        // What was typed on meanwhile stays, to be saved next — begun from what stands there now.
        const { vals: more, notes } = typing.current
        for (const [label, v] of all) began.current[label] = label in theirs ? theirs[label] : v
        putTyped({ vals: Object.fromEntries(Object.entries(more).filter(([label, v]) => !(label in now.vals) || v !== now.vals[label])), ...(notes !== undefined && notes !== now.notes ? { notes } : {}) })
      }
      return reason ? { ok: false, reason, draw } : { ok: true, draw }
    }
  }, [free, held, putBase, typing, putTyped, clashing, putClash])

  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current)
    timer.current = 0
    const { refused } = out.current
    do {
      if (!empty(free())) void turn(words)
      await chain.current
    } while (out.current.refused === refused && !empty(free()))
    return out.current.refused === refused && empty(typing.current)
  }, [turn, words, typing, free])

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

  /** The whole list of files, changed from what it is by then; answered with the task, its files' sizes and who sent them. `mine`: in whose
   * hands it was changed — a file's, when it was sent up, whoever's page it is by the time it has arrived. */
  const keepFiles = useCallback((change: (was: Listed) => Listed, mine: TaskHands = live.current.hands) => {
    return turn(async (d): Promise<Sent> => {
      const was = listOf(held.current)
      const files = change(was)
      if (files.length === was.length && files.every((f, i) => same(f, was[i]))) return { ok: true }
      // The whole list: sent once more where an answer was lost, it is kept as it was, or kept now — and put together with what
      // somebody else sent up or took off since this one was made.
      const r = await askTwice(() => mine.files(d, d.stages[d.at].idx, files, was.map(({ path, field }) => ({ path, field }))))
      if (!r.ok) return { ok: false, reason: r.reason }
      const draw = () => {
        const now = (r.page && workIn(r.page, d)?.files)
          ?? files.map(f => held.current.files.find(x => same(x, f)) ?? { path: f.path, name: f.name, field: f.field, size: 0, mime: '', by: '', at: null })
        keep(d.key, r.at, { files: now })
        putBase({ ...held.current, files: now })
        if (r.page) live.current.onPage(r.page, r.at)
      }
      return { ok: true, draw }
    })
  }, [turn, held, putBase])

  const send = useCallback(async (field: string | null, list: FileList | File[]) => {
    const { doc: d, say: tell, hands: mine } = live.current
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
    if (sent.length && (live.current.doc.key !== d.key || await keepFiles(was => [...was, ...sent], mine) === 'refused')) await takeBack(sent)
    out.current.going -= 1
    setSending(s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== at)))
  }, [keepFiles, held])

  return useMemo<Work>(() => {
    const put = (label: string, next: Typed, atOnce = false) => {
      const { vals, notes } = typing.current
      if (label === NOTE ? notes === undefined : !(label in vals)) {
        began.current[label] = label === NOTE ? held.current.notes : asSaved(live.current.doc.stages[live.current.doc.at]?.form ?? [], label, held.current.vals[label])
      }
      by.current = live.current.hands
      putTyped(next)
      later(atOnce)
    }
    return {
      now: { ...base, vals: withVals(base, typed.vals), notes: typed.notes ?? base.notes, links: withLinks(base.links, linked) },
      answer: (label, v, atOnce) => put(label, { ...typing.current, vals: { ...typing.current.vals, [label]: v } }, atOnce),
      note: v => put(NOTE, { ...typing.current, notes: v }),
      link: (url, on) => {
        const change = { url, on }
        const mine = live.current.hands
        putLinked([...linking.current, change])
        void turn(async (d): Promise<Sent> => {
          const was = held.current.links
          const links = withLinks(was, [change])
          const r = await mine.save(d, d.stages[d.at].idx, { links, was: { links: was } })
          return r.ok ? { ok: true, draw: () => { keep(d.key, r.at, { links }); putBase({ ...held.current, links }) } } : { ok: false, reason: r.reason }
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
      clash: Object.fromEntries(Object.entries(clash).map(([label, v]) => [label, asHeld(label, v)])),
      settle: (label, theirs) => {
        if (!(label in clashing.current)) return
        const { [label]: there, ...others } = clashing.current
        putClash(others)
        began.current[label] = there
        if (!theirs) return later(true)
        const v = asHeld(label, there)
        const { vals, notes } = typing.current
        if (label === NOTE) {
          putBase({ ...held.current, notes: String(v ?? '') })
          return putTyped({ vals })
        }
        putBase({ ...held.current, vals: withVals(held.current, { [label]: v }) })
        putTyped({ vals: Object.fromEntries(Object.entries(vals).filter(([x]) => x !== label)), ...(notes === undefined ? {} : { notes }) })
      },
    }
  }, [base, typed, linked, clash, sending, flush, send, keepFiles, later, turn, held, typing, linking, clashing, putBase, putTyped, putLinked, putClash])
}
