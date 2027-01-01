'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { editMktDelivery, pressMktDelivery, type HomePress, type PressDone } from '@/lib/marketing/delivery-actions'
import {
  bookFromRow, homeWith, moved, NO_DESK, pressed, rowsOn, tabOf, withBook, withPhoto, type Counts, type Delivery, type DeliveryPhoto, type DeliveryRow, type DeliveryTab, type Desk, type Press,
} from '@/lib/marketing/deliveries'
import type { HomeFacts } from '@/lib/marketing/stories'
import { fileRoute } from '@/lib/storage/browser'
import { createClient } from '@/lib/supabase/client'
import { useTell, type Tell } from '../campaign/useTell'
import { forget } from '../product/store'
import { keepEdit, makeHome, takeBack, type Made } from './make'

// The photos drivers took, as Marketing presses through them (Product › From deliveries, and a product's own Homes): read a tab at a time, sixty photos at once, in the browser
// on the person's own session; a press is on the screen at once and done behind it. *Use* takes longest — the version customers see is made first (make.ts) — and nobody waits
// for it: what is on its way is kept beside the page, goes on where the page is left, and keeps the tab from being closed. What is refused goes back to where it was, in words.

/** A photo pressed on and not answered yet. `as`: what it is meanwhile, over whatever is read. */
interface Going { no: number; photo: string; as: DeliveryPhoto; from: DeliveryTab | null; to: DeliveryTab | null }
interface Answer { going: Going; done: Extract<PressDone, { ok: true }> }
let going: readonly Going[] = []
let count = 0
const ears = new Set<() => void>()
const answers = new Set<(a: Answer) => void>()
const setGoing = (to: readonly Going[]) => { going = to; ears.forEach(ear => ear()) }
const watch = (ear: () => void) => { ears.add(ear); return () => { ears.delete(ear) } }

const warn = (e: BeforeUnloadEvent) => e.preventDefault()
let left = 0
/** One after another under each of these names, the rest beside each other: presses on one photo in the order they were made, and the homes of one product in the order *Use*
 * was pressed, for that is how they stand. */
const lines = new Map<string, Promise<unknown>>()
function inLine<T>(names: readonly string[], run: () => Promise<T>): Promise<T> {
  if (!left++) window.addEventListener('beforeunload', warn)
  const now = Promise.all(names.map(n => lines.get(n))).then(run)
  const over = now.then(() => undefined, () => undefined)
  names.forEach(n => lines.set(n, over))
  return now.finally(() => {
    names.forEach(n => { if (lines.get(n) === over) lines.delete(n) })
    if (!--left) window.removeEventListener('beforeunload', warn)
  })
}
const UNREAD = 'it could not be read. Please try again'
/** So many versions are made at once. */
const AT_ONCE = 3
let making = 0
const waiting: (() => void)[] = []
async function make(photo: DeliveryPhoto): Promise<Made> {
  if (making >= AT_ONCE) await new Promise<void>(go => waiting.push(go))
  making++
  try {
    const r = await fetch(fileRoute('marketing', standsAs(photo) ?? ''), { cache: 'no-store' })
    return r.ok ? await makeHome(await r.blob()) : { ok: false, why: UNREAD }
  } catch {
    return { ok: false, why: UNREAD }
  } finally {
    making--
    waiting.shift()?.()
  }
}
const lost = (): PressDone => ({ ok: false, reason: 'It could not be saved. Please try again.' })

export interface Deliveries {
  desk: Desk
  n: Counts
  /** Tabs being read, and those that could not be. */
  reading: readonly DeliveryTab[]
  failed: readonly DeliveryTab[]
  /** Photos whose *Use* is on its way: the version customers see is being made. */
  busy: ReadonlySet<string>
  load: (tab: DeliveryTab, more?: boolean) => void
  /** Put in use for this product, with what is known of the home. */
  putInUse: (row: DeliveryRow, photo: DeliveryPhoto, product: { key: string; name: string }, facts: HomeFacts) => void
  /** Not for the product its row is of; or, of one in use, taken down: it is new again. */
  notInUse: (row: DeliveryRow, photo: DeliveryPhoto) => void
  /** Deleted, of one that is not in use. */
  remove: (row: DeliveryRow, photo: DeliveryPhoto) => void
  /** One in use: it stands first wherever homes are shown, and an AI sends it first — or not any more. */
  pin: (photo: DeliveryPhoto, on: boolean) => void
  /** What is known of these homes in use, put right. */
  fix: (photos: readonly string[], facts: HomeFacts) => void
  /** One that is not in use, as somebody changed it by hand — null: the driver's own again. Answers why it could not be kept. */
  edit: (photo: DeliveryPhoto, pic: HTMLCanvasElement | null) => Promise<string | null>
}

/** `only`: one product's. `onProduct`: what stands on a product changed. */
export function useDeliveries(say: Tell, { only, onProduct }: { only?: string; onProduct?: (key: string) => void } = {}): Deliveries {
  const tell = useTell(say, 'From deliveries')
  const [desk, setDesk] = useState<Desk>(NO_DESK)
  const [reading, setReading] = useState<readonly DeliveryTab[]>([])
  const [failed, setFailed] = useState<readonly DeliveryTab[]>([])
  const now = useSyncExternalStore(watch, () => going, () => going)
  // ── What is known of a home in use: kept a moment after the typing stops ──
  const [fixing, setFixing] = useState<Readonly<Record<string, HomeFacts>>>({})
  /** Pinned, or not any more, and not answered yet. */
  const [pins, setPins] = useState<Readonly<Record<string, boolean>>>({})
  // What is on its way stands over what was read.
  const shown = useMemo<Desk>(() => {
    const over = now.reduce((d, g) => withPhoto(d, g.photo, () => g.as), desk)
    const homes = Object.fromEntries(Object.entries(over.homes).map(([id, h]) => {
      const as = fixing[id] ? homeWith(h, fixing[id]) : h
      return [id, id in pins ? { ...as, pin: pins[id] || undefined } : as]
    }))
    return { ...over, homes }
  }, [desk, now, fixing, pins])
  const live = useRef({ desk, shown, onProduct })
  live.current = { desk, shown, onProduct }

  const asked = useRef(new Set<DeliveryTab>())
  const load = useCallback(async (tab: DeliveryTab, more = false) => {
    if (asked.current.has(tab)) return
    asked.current.add(tab)
    setReading([...asked.current])
    // After those of this tab that are here already — one pressed on and not answered yet is in it still.
    const from = more ? new Set(rowsOn(live.current.desk, tab, only).flatMap(r => r.photos.map(p => p.id))).size : 0
    const read = await Promise.resolve((createClient() as unknown as SupabaseClient).rpc('mkt_delivery_book', { p_tab: tab, p_key: only ?? null, p_from: from })).catch(() => ({ data: null, error: true }))
    asked.current.delete(tab)
    setReading([...asked.current])
    const book = read.error ? null : bookFromRow(read.data)
    setFailed(was => [...was.filter(t => t !== tab), ...(book ? [] : [tab])])
    if (book) setDesk(was => withBook(was, tab, book, more))
  }, [only])

  useEffect(() => {
    // Answered, whoever pressed: on this page, or on the one that was here before.
    const hear = ({ going: g, done }: Answer) => setDesk(was => {
      const homes = { ...was.homes }
      if (done.home) homes[g.photo] = done.home
      else delete homes[g.photo]
      return { ...withPhoto(was, g.photo, () => ({ ...g.as, stands: done.stands })), n: done.n, homes }
    })
    answers.add(hear)
    return () => { answers.delete(hear) }
  }, [])

  /** `run` is told how the photo stood where it was pressed on: pressed by somebody else meanwhile, that is refused. */
  const send = useCallback((row: DeliveryRow, photo: DeliveryPhoto, what: Press, key: string, run: (seen: DeliveryTab) => Promise<PressDone | null>, names: readonly string[] = []) => {
    const as = pressed(photo, row.d, what, row.key, { key, name: '', at: new Date().toISOString() })
    const mine: Going = { no: ++count, photo: photo.id, as, from: tabOf(photo), to: tabOf(as) }
    setGoing([...going, mine])
    return inLine([photo.id, ...names], () => run(photo.stands ?? 'new')).catch(lost).then(r => {
      setGoing(going.filter(g => g.no !== mine.no))
      if (!r) return null
      if (!r.ok) {
        tell(r.reason)
        if (r.stale) (['new', 'use', 'no'] as const).forEach(t => { if (live.current.shown.read[t]) void load(t) })
        return null
      }
      answers.forEach(a => a({ going: mine, done: r }))
      // The menu's own number, without asking for it.
      window.dispatchEvent(new CustomEvent('mkt:new-photos', { detail: r.n.new }))
      const product = r.home || r.was ? key : ''
      if (product) { forget('2990', product); live.current.onProduct?.(product) }
      return { r, as: { ...as, stands: r.stands } }
    })
  }, [load, tell])

  const putInUse = useCallback((row: DeliveryRow, photo: DeliveryPhoto, { key, name }: { key: string; name: string }, facts: HomeFacts, again?: HomePress) => {
    const stop = { now: false }
    const made = again ? null : make(photo)
    const done = send(row, photo, 'use', key, async seen => {
      if (!made) return pressMktDelivery(photo.id, 'use', key, { ...again, edit: photo.edit }, seen)
      const m = await made
      if (stop.now) { if (m.ok) void takeBack(m.home); return null }
      // By then one has gone on to others: which of them it was.
      if (!m.ok) return { ok: false, reason: `${name}, photo ${photosOf(row.d).findIndex(p => p.id === photo.id) + 1}, is not in use: ${m.why}` }
      const r = await pressMktDelivery(photo.id, 'use', key, { ...m.home, facts, edit: photo.edit }, seen).catch(lost)
      if (!r.ok) void takeBack(m.home)
      return r
    }, [`product:${key}`])
    if (again) return
    tell('1 photo in use', () => {
      // Not in use yet: it never is, and nothing was done to it.
      stop.now = true
      const mine = going.find(g => g.photo === photo.id)
      if (mine) setGoing(going.filter(g => g !== mine))
      // New again; found back among those not used, it lies there again — not for any product it was not for.
      const not = photo.stands === 'no' ? [...photo.passed.filter(k => k !== row.key), row.key] : []
      void done.then(x => {
        if (x) [['new', row.key] as const, ...not.map(k => ['no', k] as const)].reduce((p, [what, k]) => {
          void send({ ...row, key: k }, p, what, key, seen => pressMktDelivery(photo.id, what, k, null, seen))
          return pressed(p, row.d, what, k, { name: '', at: '' })
        }, x.as)
      })
    })
  }, [send, tell])

  const notInUse = useCallback((row: DeliveryRow, photo: DeliveryPhoto) => {
    const down = photo.stands === 'use'
    const key = photo.key ?? row.key
    const done = send(row, photo, 'no', key, seen => pressMktDelivery(photo.id, 'no', row.key, null, seen))
    // One the ERP took back stands nowhere then, and is not put in use again.
    if (down && photo.off) return tell('Taken down')
    tell(down ? 'Taken down: it is new again' : 'Not used', () => void done.then(x => {
      if (!x) return
      const { was } = x.r
      // The very version that was there, in the place it had.
      if (was) { const { id, path, preview, name, say: words, facts = {} } = was.home; putInUse(row, x.as, { key, name: '' }, facts, { id, path, preview, name, say: words, facts, place: was.place }) }
      else void send(row, x.as, 'new', key, seen => pressMktDelivery(photo.id, 'new', row.key, null, seen))
    }))
  }, [send, tell, putInUse])

  const remove = useCallback((row: DeliveryRow, photo: DeliveryPhoto) => {
    const key = photo.key ?? row.key
    const done = send(row, photo, 'gone', key, seen => pressMktDelivery(photo.id, 'gone', row.key, null, seen))
    tell('Deleted', () => void done.then(x => { if (x) void send(row, x.as, 'back', key, seen => pressMktDelivery(photo.id, 'back', row.key, null, seen)) }))
  }, [send, tell])

  const pin = useCallback((photo: DeliveryPhoto, on: boolean) => {
    setPins(was => ({ ...was, [photo.id]: on }))
    void inLine([photo.id], () => pressMktDelivery(photo.id, 'pin', '', { pin: on }, 'use')).catch(lost).then(r => {
      if (r.ok && r.home) { const { home } = r; setDesk(was => ({ ...was, homes: { ...was.homes, [photo.id]: home } })) }
      setPins(was => (was[photo.id] === on ? Object.fromEntries(Object.entries(was).filter(([id]) => id !== photo.id)) : was))
      if (!r.ok) { if (r.stale) void load('use'); return tell(r.reason) }
      if (photo.key) { forget('2990', photo.key); live.current.onProduct?.(photo.key) }
    })
    tell(on ? 'Pinned: shown and sent first' : 'Not pinned any more', () => pin(photo, !on))
  }, [load, tell])

  const unsaved = useRef<Record<string, HomeFacts>>({})
  const timer = useRef(0)
  const flush = useCallback(() => {
    window.clearTimeout(timer.current)
    const all = Object.entries(unsaved.current)
    unsaved.current = {}
    for (const [photo, facts] of all) {
      void inLine([photo], () => pressMktDelivery(photo, 'facts', '', { facts }, 'use')).catch(lost).then(r => {
        if (!r.ok) return tell(r.reason)
        if (r.home) { const { home } = r; setDesk(was => ({ ...was, homes: { ...was.homes, [photo]: home } })) }
        // Written on again meanwhile: that stands.
        if (!unsaved.current[photo]) setFixing(was => (was[photo] === facts ? Object.fromEntries(Object.entries(was).filter(([id]) => id !== photo)) : was))
        const key = live.current.shown.deliveries.flatMap(d => d.photos).find(p => p.id === photo)?.key
        if (key) { forget('2990', key); live.current.onProduct?.(key) }
      })
    }
  }, [tell])
  const fix = useCallback((photos: readonly string[], facts: HomeFacts) => {
    const these = Object.fromEntries(photos.map(p => [p, facts]))
    unsaved.current = { ...unsaved.current, ...these }
    setFixing(was => ({ ...was, ...these }))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 800)
  }, [flush])
  useEffect(() => () => flush(), [flush])
  const typed = Object.keys(fixing).length > 0
  useEffect(() => {
    if (!typed) return
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [typed])

  /** `to` stands for the photo from now on; `was` did until then. */
  const setEdit = useCallback(async (photo: string, to: string | null, was: string | null): Promise<string | null> => {
    const r = await inLine([photo], () => editMktDelivery(photo, to, was)).catch(() => ({ ok: false as const, reason: 'It could not be saved. Please try again.' }))
    if (r.ok) { setDesk(d => withPhoto(d, photo, p => ({ ...p, edit: to }))); return null }
    if ('stale' in r) (['new', 'no'] as const).forEach(t => { if (live.current.shown.read[t]) void load(t) })
    return r.reason
  }, [load])
  const edit = useCallback(async (photo: DeliveryPhoto, pic: HTMLCanvasElement | null) => {
    const kept = pic ? await keepEdit(pic) : { ok: true as const, path: null }
    if (!kept.ok) return `The photo is not changed: ${kept.why}`
    const no = await setEdit(photo.id, kept.path, photo.edit)
    if (!no) tell(kept.path ? 'The photo is changed' : 'As the driver took it', () => void setEdit(photo.id, photo.edit, kept.path).then(why => { if (why) tell(why) }))
    return no
  }, [setEdit, tell])

  const n = useMemo(() => now.reduce((c, g) => moved(c, g.from, g.to), desk.n), [desk.n, now])
  const busy = useMemo(() => new Set(now.flatMap(g => (g.to === 'use' ? [g.photo] : []))), [now])
  return { desk: shown, n, reading, failed, busy, load: useCallback((t: DeliveryTab, more?: boolean) => void load(t, more), [load]), putInUse, notInUse, remove, pin, fix, edit }
}
/** The file that stands for a photo: as somebody changed it by hand, else as the driver took it. */
export const standsAs = (p: DeliveryPhoto) => p.edit ?? p.path
/** Every photo of a delivery that stands somewhere, in the order they were taken. */
export const photosOf = (d: Delivery) => d.photos.filter(p => tabOf(p))
