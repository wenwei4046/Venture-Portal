'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useSearchParams } from 'next/navigation'
import { attachMktTaskFiles } from '@/lib/marketing/actions'
import {
  askOf, brandPath, coAt, colourName, files as howMany, freshName, libAt, libHref, linkHost, linkOf, notArrived, readSource, shareAddress, shareOf, SHARE_FOR, usualFor, ZIP_MAX_BYTES,
  type LibAsk, type LibAt, type LibCo, type LibDir, type LibFile, type LibIx, type LibKind, type LibPage, type LibSort, type LibTask, type LibTree, type ReadKey, type ShareExpiry,
} from '@/lib/marketing/library'
import {
  deleteMktLib, dropMktCompany, editMktLib, fileMktLib, moveMktLib, newMktCompany, newMktFolder, offerMktCompany, readMktFile, renameMktCompany, restoreMktLib, saveMktCompany, shareMktLib,
  newMktFolders, stopMktLibShare, usualMktFolders, wipeMktLib, type CoPatch, type Done, type LibMove, type NewDir,
} from '@/lib/marketing/library-actions'
import { useSay } from '../frame/Say'
import { sameName, wayKey, type Disk } from './disk'
import { dressOf } from './looks'
import { readList, readTree } from './read'
import { bringDress } from './send'
import { letGo, onFiled, sendTo, stillOut } from './sending'
import { askOnce, askTwice } from './twice'
import { keepWords, leaveWords, wordsKey } from './unsaved'
import { useFiles, type Files } from './useFiles'
import { moved, useTree, withCo, withDir, without, type How } from './useTree'
import { saveFile, saveZip, type ZipFile } from './zip'

// Where the Library is, what is there, and all that can be done to it (note 14). The address says the place, so ‹, the
// browser's own way back and a link lead where they say; what was searched there is found again on the way back. Whatever is
// changed is drawn at once, saved behind it, and — where it can be — taken back: Undo stands beside what was just said.

export interface Can { edit: boolean; manage: boolean }
export interface Sent {
  tree: LibTree
  /** The files of the place it opens on, where they came with it. */
  first?: { ask: LibAsk; page: LibPage }
}
/** Where the Library is, and how it goes somewhere else. */
export interface Place { of: (ix: LibIx) => LibAt; to: (ix: LibIx, at: LibAt) => void }
/** The page's place is its address: ‹, the browser's own way back and a link lead where they say. It is heard from the
 * browser itself: after a save the server draws the page again, and until it has, Next holds every move back. */
export function useAddress(): Place {
  const next = useSearchParams()?.toString()
  const [says, setSays] = useState(next ?? '')
  // Another page's address, on its way in, is not this one's.
  const hear = useCallback(() => { if (window.location.pathname === '/marketing/library') setSays(window.location.search.slice(1)) }, [])
  // Whenever it is drawn: a link back to the address Next still held changes nothing that Next would tell of.
  useLayoutEffect(hear)
  useEffect(() => {
    window.addEventListener('popstate', hear)
    return () => window.removeEventListener('popstate', hear)
  }, [hear])
  return useMemo(() => {
    const p = new URLSearchParams(says)
    return {
      of: ix => libAt(ix, { folder: p.get('folder'), co: p.get('co'), bin: p.get('bin') }),
      to: (ix, at) => {
        window.history.pushState(null, '', libHref(ix, at))
        hear()
      },
    }
  }, [says, hear])
}
/** A window's is its own. */
export function useOwnPlace(first: LibAt): Place {
  const [at, to] = useState(first)
  return useMemo(() => ({ of: ix => ((at.t === 'dir' && !ix.dir(at.id)) || (at.t === 'co' && !ix.co(at.id)) ? { t: 'home' } : at), to: (_, next) => to(next) }), [at])
}
/** Whose name is being written: a file's, a folder's, a company's — or that of one being made. `typed`: what was, and was not
 * saved: it stands in the box again. */
export type Naming = { name: string; typed?: string } & (
  | { what: 'file' | 'dir'; id: string }
  | { what: 'new'; id: 'new'; sub: string; parent: string | null }
  /** `list`: in the list of the companies, not where the company stands on the page. */
  | { what: 'co'; id: string; list?: boolean }
  | { what: 'newco'; id: 'newco'; list?: boolean })
/** Where files, or folders, go: a folder — or a company, for a folder at its top. */
export interface Spot { folder: string | null; sub: string }
const TRY = 'It could not be saved. Please try again.'
/** Asked of something that was never made: why not has been said. */
const NOT_MADE = { ok: false as const, reason: '' }
/** A folder or a company on its way to being made: drawn under a passing name. */
export const isNew = (id: string) => id.startsWith('new-')
const passing = () => `new-${crypto.randomUUID()}`
/** When the files just put in are looked at again for what an AI read in them: seconds after. */
const LOOKS = [6, 12, 20, 35, 60]

/** Puts words on the clipboard that are still to come: asked now, while the press still counts. */
async function copySoon(words: Promise<string | null>): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': words.then(w => { if (!w) throw new Error('nothing'); return new Blob([w], { type: 'text/plain' }) }) })])
      return true
    }
  } catch { /* once more, the plain way */ }
  const w = await words
  if (!w) return false
  return navigator.clipboard?.writeText(w).then(() => true, () => false) ?? false
}

/** What gives a company back the background it has. */
const coverWas = (of: LibCo): { patch: CoPatch; look: Partial<LibCo> } => ({
  patch: { cover: of.cover ? { ...(of.cover.file ? { file: of.cover.file } : { path: of.cover.path }), at: of.cover.at } : null }, look: { cover: of.cover },
})
const placeOf = (at: LibAt) => `${at.t} ${at.t === 'bin' ? at.co ?? '' : at.t === 'home' ? '' : at.id}`

export interface Lib {
  ix: LibIx
  can: Can
  today: string
  at: LibAt
  co: LibCo | undefined
  dir: LibDir | undefined
  /** `still`: what is searched here is searched there too. What is still being made opens once it is there. */
  go: (to: LibAt, still?: boolean) => void
  /** The one pressed that is still being made. */
  waits: string | null
  /** What a thing drawn under a passing name is called by now; and what it was drawn as first. */
  idOf: (id: string) => string
  keyOf: (id: string) => string
  files: Files
  /** A file wherever it is drawn: on the list, a company's brand book, one read alone. */
  fileOf: (id: string) => LibFile | undefined
  /** One read whole, with what an AI reads in it. */
  whole: Readonly<Record<string, LibFile>>
  readWhole: (id: string) => Promise<LibFile | null>
  q: string
  search: (q: string) => void
  /** What the list is asked for: the search once the typing rests. */
  found: string
  /** The newest of a place that has no files of its own. */
  recent: boolean
  sort: LibSort
  down: boolean
  sortBy: (by: LibSort) => void
  naming: Naming | null
  name: (n: Naming | null) => void
  keepName: (name: string) => void
  newFolder: (sub: string, parent: string | null) => void
  makeFolder: (sub: string, parent: string | null, name: string) => Promise<string | null>
  usual: (co: LibCo) => void
  /** `filed` hears those of them that have arrived, as they do; `came`: every one has, or has not. */
  send: (files: readonly File[], folder: string, filed?: (came: LibFile[]) => void) => { ids: string[]; came: Promise<LibFile[]> }
  /** Folders from the disk, as they stand there. */
  sendDisk: (disk: Disk, to: Spot) => void
  /** `lost`: its folder was still being made, and was not. */
  addLink: (typed: string, folder: string, lost?: () => void) => Promise<LibFile | null>
  move: (ids: readonly string[], to: Spot) => void
  cut: (ids: readonly string[]) => void
  putBack: (ids: readonly string[]) => void
  wipe: (kind: 'file' | 'folder', id: string) => void
  /** What was just deleted for good or put back, off its list. */
  hidden: ReadonlySet<string>
  share: (kind: 'file' | 'folder', id: string, expiry: ShareExpiry, download?: boolean) => void
  stop: (kind: 'file' | 'folder', id: string) => void
  attach: (ids: readonly string[], task: LibTask) => void
  saveOut: (ids: readonly string[]) => void
  /** What is being put into one ZIP, in words. */
  zipping: string | null
  /** A company's colour, background from the Library, vision, mission, brand book. */
  colour: (co: LibCo, v: string) => void
  cover: (co: LibCo, file: LibFile) => void
  book: (co: LibCo, file: LibFile | null) => void
  /** `was`: what it was written over. Not saved, its words stand in their box again (unsaved.ts). */
  say: (co: LibCo, what: 'vision' | 'mission', text: string, was: string) => Promise<void>
  /** A picture from the disk for a company, or its brand book. */
  dress: (co: LibCo, what: 'logo' | 'cover' | 'book', file: File) => Promise<void>
  /** Which company's, while it is on its way. */
  dressing: { co: string; what: string } | null
  /** Whether something new may be for it. */
  offer: (co: LibCo, on: boolean) => void
  dropCo: (co: LibCo) => void
  correct: (file: LibFile, key: ReadKey, text: string, was: string) => Promise<void>
  /** Asks an AI to read one again. */
  readAgain: (file: LibFile) => Promise<void>
  tell: (words: string, undo?: () => void, word?: string) => void
  fresh: ReadonlySet<string>
}

const LibContext = createContext<Lib | null>(null)
export const LibProvider = LibContext.Provider
export function useLib(): Lib {
  const lib = useContext(LibContext)
  if (!lib) throw new Error('useLib stands in the Library')
  return lib
}

export function useLibrary({ sent, can, place, list = false, first = '', kinds, alone, scroller }: {
  sent: Sent
  can: Can
  place: Place
  /** Seen as a list: a place shows its folders alone where it has no files of its own. */
  list?: boolean
  /** What is searched as it opens. */
  first?: string
  /** Files of these kinds alone. */
  kinds?: readonly LibKind[]
  /** No server draws it again: what is changed here stays as it is drawn (useTree). */
  alone?: boolean
  scroller: RefObject<HTMLDivElement | null>
}) {
  const { say: tell, said } = useSay()
  const { ix, lay, named, idOf, keyOf } = useTree(sent.tree, alone)
  const today = ix.tree.today
  /** What was made here: its own id — or, on its way still, the answer that brings it: null, it was not made. */
  const made = useRef(new Map<string, string | Promise<string | null>>())
  /** The server's own tree the page is drawn with, and who waits for one that shows what was just made. */
  const trees = useRef({ now: sent.tree, ears: new Set<(t: LibTree | null) => unknown>() })
  useEffect(() => {
    trees.current.now = sent.tree
    trees.current.ears.forEach(look => look(sent.tree))
  }, [sent.tree])

  // ── Where it is ─────────────────────────────────────────────────────────────────
  const at = useMemo(() => place.of(ix), [ix, place])
  const co = coAt(ix, at)
  const dir = at.t === 'dir' ? ix.dir(at.id) : undefined
  const here = placeOf(at)

  const [q, setQ] = useState(first)
  const [found, setFound] = useState(first)
  const [sort, setSort] = useState<{ by: LibSort; down: boolean }>({ by: 'day', down: true })
  const [naming, setNaming] = useState<Naming | null>(null)
  // Gone meanwhile, or never made: there is nothing left to name.
  if (naming && (naming.what === 'dir' ? !ix.dir(naming.id) : naming.what === 'co' && !ix.co(naming.id))) setNaming(null)
  /** A list opened while it was made still says its passing name. */
  const itself = useCallback(<T extends Naming>(n: T): T => {
    const its = made.current.get(n.id)
    return typeof its === 'string' ? { ...n, id: its } : n
  }, [])
  const name = useCallback((n: Naming | null) => setNaming(n && itself(n)), [itself])
  const [waits, setWaits] = useState<string | null>(null)
  const resting = useRef(0)
  const search = useCallback((v: string) => {
    setWaits(null)
    setQ(v)
    window.clearTimeout(resting.current)
    resting.current = window.setTimeout(() => setFound(v), v.trim() ? 220 : 0)
  }, [])
  useEffect(() => () => window.clearTimeout(resting.current), [])

  /** How each place was left: what was searched there, how far down. */
  const left = useRef(new Map<string, { q: string; top: number }>())
  const by = useRef('')
  /** The name to write once a place is there. */
  const next = useRef<{ here: string; naming: Naming } | null>(null)
  const live = useRef({ ix, idOf, q, here, at, place })
  live.current = { ix, idOf, q, here, at, place }
  const [was, setWas] = useState(here)
  if (was !== here) {
    // Another place: nothing of the last one is left open — but what was searched there, on the way back to it.
    setWas(here)
    setWaits(null)
    setNaming(next.current?.here === here ? next.current.naming : null)
    next.current = null
    const kept = by.current === here ? '' : left.current.get(here)?.q ?? ''
    setQ(kept)
    setFound(kept)
  }
  useEffect(() => {
    const box = scroller.current
    if (box) box.scrollTop = by.current === here ? 0 : left.current.get(here)?.top ?? 0
    by.current = ''
  }, [here, scroller])
  const go = useCallback((goal: LibAt, still = false) => {
    const id = 'id' in goal ? made.current.get(goal.id) ?? goal.id : ''
    if ('id' in goal && (typeof id !== 'string' || isNew(id))) return setWaits(goal.id)
    setWaits(null)
    const to = 'id' in goal ? { ...goal, id } as LibAt : goal
    const now = live.current
    left.current.set(now.here, { q: now.q, top: scroller.current?.scrollTop ?? 0 })
    const there = placeOf(to)
    if (still) left.current.set(there, { q: now.q, top: 0 })
    by.current = still ? '' : there
    if (there === now.here) {
      // The place it is at already, asked for from a search: the search goes.
      search('')
      by.current = ''
      if (scroller.current) scroller.current.scrollTop = 0
      return
    }
    now.place.to(now.ix, to)
  }, [scroller, search])
  // Pressed before it was made: it opens once it is — unless something else was pressed since.
  useEffect(() => {
    if (!waits) return
    const its = made.current.get(waits)
    if (typeof its === 'string') {
      // A folder asked for in it meanwhile: its name is to be written there.
      const n = next.current
      if (n?.here === `dir ${waits}` && n.naming.what === 'new') next.current = { here: `dir ${its}`, naming: { ...n.naming, parent: its } }
      return go({ t: ix.dir(its) ? 'dir' : 'co', id: its })
    }
    const off = () => setWaits(null)
    if (!ix.dir(waits) && !ix.co(waits)) return off()
    window.addEventListener('click', off, true)
    // The browser's Back too, to another page as well: nobody is pulled back from there.
    window.addEventListener('popstate', off)
    return () => {
      window.removeEventListener('click', off, true)
      window.removeEventListener('popstate', off)
    }
  }, [waits, ix, go])

  // ── What is there ───────────────────────────────────────────────────────────────
  const looking = !!found.trim()
  const recent = !looking && at.t !== 'bin' && !(dir && (dir.n > 0 || !ix.inside(dir.id).length))
  const ask = useMemo(() => (recent && list ? null : askOf(ix, at, { q: found, sort: sort.by, down: sort.down, kinds })), [ix, at, found, sort, recent, list, kinds])
  const files = useFiles(ask, sent.first)
  const page = files.page
  const [whole, setWhole] = useState<Readonly<Record<string, LibFile>>>({})
  const hold = useCallback((f: LibFile) => setWhole(w => ({ ...w, [f.id]: f })), [])
  const readWhole = useCallback(async (id: string) => {
    const f = (await readList({ in: 'ids', ids: [id] }))?.files[0] ?? null
    if (f) hold(f)
    return f
  }, [hold])
  const fileOf = useCallback((id: string): LibFile | undefined => {
    const row = page?.files.find(f => f.id === id)
    const full = whole[id]
    // What the list says of it is newer; what an AI reads only the whole one has.
    return row ? { ...row, reads: row.reads ?? full?.reads } : full ?? ix.tree.subs.find(s => s.book?.id === id)?.book ?? undefined
  }, [page, whole, ix])

  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set())
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const freshen = useCallback((ids: readonly string[]) => {
    setFresh(new Set(ids))
    window.setTimeout(() => setFresh(s => (ids.length && s.has(ids[0]) ? new Set() : s)), 2000)
  }, [])
  /** What an AI reads in the files just put in, once it has. */
  const watch = useCallback((list: readonly LibFile[]) => {
    let ids = list.filter(readSource).map(f => f.id)
    for (const s of LOOKS) {
      window.setTimeout(() => {
        if (!ids.length || document.visibilityState === 'hidden') return
        void readList({ in: 'ids', ids }).then(p => {
          const read = p?.files.filter(f => f.asked) ?? []
          if (!read.length) return
          const got = new Map(read.map(f => [f.id, f]))
          ids = ids.filter(id => !got.has(id))
          setWhole(w => ({ ...w, ...Object.fromEntries(got) }))
          files.change(f => (got.has(f.id) ? { ...f, known: got.get(f.id)!.known, asked: true } : f))
        })
      }, s * 1000)
    }
  }, [files])
  const heard = useRef({ add: files.add, watch, freshen })
  heard.current = { add: files.add, watch, freshen }
  useEffect(() => onFiled((to, came) => {
    // On the folder's own card too, until the server says so itself.
    lay(t => ({ ...t, folders: t.folders.map(d => (d.id === to ? { ...d, n: d.n + came.length, faces: [...came, ...d.faces].slice(0, 3) } : d)) })).done()
    heard.current.add(to, came)
    heard.current.watch(came)
    heard.current.freshen(came.map(f => f.id))
  }), [lay])

  // ── Changing it ─────────────────────────────────────────────────────────────────
  /** Saves, or says why not and leaves it as it was. */
  const save = useCallback(async <T extends object>(run: () => Promise<Done<T>>, back: () => void): Promise<T | null> => {
    const r = await run().catch(() => ({ ok: false as const, reason: TRY }))
    if (r.ok) return r
    back()
    if (r.reason) tell(r.reason)
    return null
  }, [tell])
  /** The server hears of things by their own ids alone: of one still being made, once it is there. */
  const own = useCallback(<T extends object>(ids: readonly string[], ask: (own: string[]) => Promise<Done<T>>): Promise<Done<T>> => {
    const its = ids.map(id => made.current.get(id) ?? id)
    if (its.every(x => typeof x === 'string')) return ask(its as string[])
    return Promise.all(its).then(l => (l.includes(null) ? NOT_MADE : ask(l as string[])))
  }, [])
  /** Drawn, and being made: what is asked of it from now on waits for `its` own id. */
  const born = useCallback((id: string, its: Promise<string | null>) => {
    made.current.set(id, its)
    void its.then(is => {
      if (!is) return void made.current.delete(id)
      made.current.set(id, is)
      named(id, is)
      setNaming(n => n && itself(n))
    })
  }, [named, itself])
  /** The first tree of the server's that shows it: the page's as it is, or the next it is drawn with — or one read for it:
   * read after it was made, that one is the truth, whatever is in it. */
  const shown = useCallback((has: (t: LibTree) => boolean) => new Promise<LibTree>(found => {
    const { now, ears } = trees.current
    if (has(now)) return found(now)
    const look = (t: LibTree | null) => {
      if (!t || !has(t)) return
      ears.delete(look)
      found(t)
    }
    ears.add(look)
    void readTree().then(t => {
      if (!t) return
      ears.delete(look)
      found(t)
    })
  }), [])
  const called = useCallback((ids: readonly string[]) => (ids.length === 1 ? ix.dir(ids[0])?.name ?? fileOf(ids[0])?.name ?? 'It' : howMany(ids.length)), [ix, fileOf])

  /** `once`: tried before, and no answer came — or a refusal. It may be there all the same: it is looked for first. `lost`:
   * not made; what it was called by then, and its passing name. */
  const makeFolder = useCallback(async (sub: string, parent: string | null, as: string, once = false, lost?: (called: string, id: string) => void) => {
    const id = passing()
    const said = as.trim().replace(/\s+/g, ' ')
    const drawn = (x: Pick<LibDir, 'name' | 'color'>): How => (t, idOf) => (t.folders.some(d => d.id === idOf(id)) ? t
      : { ...t, folders: [...t.folders, { id: idOf(id), sub, parent, name: x.name, color: x.color, tasks: false, n: 0, last: '', faces: [] }] })
    const l = lay(drawn({ name: said, color: 'oklch(0.62 0.13 250)' }))
    const had = new Set(live.current.ix.tree.folders.map(d => d.id))
    const find = async () => {
      const folder = (await readTree())?.folders.find(d => d.sub === sub && d.parent === parent && d.name === said && !had.has(d.id))
      return folder ? { ok: true as const, folder } : null
    }
    const ask = () => askOnce(() => newMktFolder(sub, parent, said), find)
    let called = said
    const going = save(async () => (once ? await find() : null) ?? ask(), () => {
      called = live.current.ix.dir(id)?.name ?? said
      l.back()
    })
    born(id, going.then(r => r?.folder.id ?? null))
    const r = await going
    if (r) l.done(drawn(r.folder))
    else lost?.(called, id)
    return r?.folder.id ?? null
  }, [lay, save, born])
  const newFolder = useCallback((sub: string, as: string | null) => {
    // Asked from a list that was opened while it was being made.
    const its = as && made.current.get(as)
    const parent = typeof its === 'string' ? its : as
    const to: LibAt = parent ? { t: 'dir', id: parent } : { t: 'co', id: sub }
    const now = live.current
    const naming: Naming = { what: 'new', id: 'new', name: freshName(now.ix, parent ?? sub), sub, parent }
    if (now.here !== placeOf(to)) next.current = { here: placeOf(to), naming }
    else name(naming)
    if (now.here !== placeOf(to) || now.q) go(to)
  }, [go, name])
  const keepName = useCallback((as: string) => {
    const n = naming
    name(null)
    if (!n) return
    /** Not saved: what was typed stands there again, to be sent once more. `gone`: a box over that one goes with it. */
    const again = (typed: string, gone?: string) => { if (live.current.here === here) setNaming(now => (now && now.id !== gone ? now : itself({ ...n, typed }))) }
    if (n.what === 'new') return void makeFolder(n.sub, n.parent, as || n.name, n.typed !== undefined, again)
    if (n.what === 'newco') {
      if (!as) return
      const id = passing()
      const drawn = (code: string, empty: boolean): How => (t, idOf) => (t.subs.some(c => c.id === idOf(id)) ? t
        : { ...t, subs: [...t.subs, { id: idOf(id), code, name: as, dot: 'rgb(96 100 110)', client: true, logo: null, wide: null, vision: '', mission: '', cover: null, book: null, empty }] })
      const l = lay(drawn(id, false))
      const find = async () => {
        const c = (await readTree())?.subs.find(x => x.client && x.name === as)
        return c ? { ok: true as const, id: c.id, code: c.code, name: c.name } : null
      }
      const going = save(() => askOnce(() => newMktCompany(as), find), l.back)
      born(id, going.then(r => r?.id ?? null))
      return void going.then(r => {
        if (!r) return again(as)
        l.done(drawn(r.code, true))
        tell('Added, in New Task too')
      })
    }
    // Written once more, it goes over what the thing is called by now: that was said, and looked at.
    const was = n.typed === undefined ? n.name : (n.what === 'file' ? fileOf(n.id) : n.what === 'dir' ? ix.dir(n.id) : ix.co(n.id))?.name ?? n.name
    if (!as || as === was) return
    if (n.what === 'file') {
      const c = files.change(f => (f.id === n.id ? { ...f, name: as } : f))
      const called = (name: string) => setWhole(w => (w[n.id] ? { ...w, [n.id]: { ...w[n.id], name } } : w))
      called(as)
      return void save(() => editMktLib(n.id, { name: as }, { name: was }), () => { c.back(); called(was); void readWhole(n.id) }).then(r => { if (!r) again(as) })
    }
    const l = lay(n.what === 'co' ? withCo(n.id, { name: as }) : withDir(n.id, { name: as }))
    void save(() => own<object>([n.id], ([id]) => (n.what === 'co' ? renameMktCompany(id, as) : editMktLib(id, { name: as }, { name: was }))), l.back).then(r => { if (r) l.done(); else again(as) })
  }, [naming, name, itself, here, ix, fileOf, makeFolder, lay, save, own, born, tell, files, readWhole])
  const usual = useCallback((of: LibCo) => {
    const more = usualFor(ix, of.id).map((u): LibDir => ({ id: passing(), sub: of.id, parent: null, name: u.name, color: u.color, tasks: false, n: 0, last: '', faces: [] }))
    const its = (t: LibTree, u: LibDir) => t.folders.find(d => d.sub === of.id && !d.parent && d.name.toLowerCase() === u.name.toLowerCase())
    // The answer does not say which of them is which: a tree does. Until one has, each stands there by its passing name alone,
    // whatever the page is drawn with meanwhile.
    const l = lay((t, idOf) => {
      const twins = more.filter(u => idOf(u.id) === u.id).map(u => its(t, u))
      const rest = t.folders.filter(d => !twins.includes(d))
      return { ...t, folders: [...rest, ...more.map(u => ({ ...u, id: idOf(u.id) })).filter(u => !rest.some(d => d.id === u.id))] }
    })
    const going = save(() => usualMktFolders(of.id), l.back)
    // All of them: a colleague's own Brand, there already, says nothing of the others.
    const tree = going.then(r => r && shown(t => (r.ids.length ? r.ids.every(id => t.folders.some(d => d.id === id)) : more.every(u => its(t, u)))))
    for (const u of more) born(u.id, tree.then(t => (t && its(t, u)?.id) ?? null))
    void tree.then(t => { if (t) l.done() })
    void going.then(r => {
      if (!r) return
      tell(`${more.length} folders are added`, () => { l.back(); void save(() => usualMktFolders(of.id, r.ids), () => undefined) })
    })
  }, [ix, lay, save, born, shown, tell])

  /** Files into a folder, one still being made too: on their way from now on, so that leaving asks first. */
  const into = useCallback((to: string, list: readonly File[], filed?: (came: LibFile[]) => void) => {
    const its = made.current.get(to) ?? to
    const d = live.current.ix.dir(to)
    return sendTo(typeof its === 'string' ? its : to, list, tell, filed, typeof its === 'string' ? undefined : { its, near: d?.parent ?? d?.sub ?? '' })
  }, [tell])
  const send = useCallback((list: readonly File[], to: string, filed?: (came: LibFile[]) => void) => {
    const going = into(to, list, filed)
    void going.came.then(came => {
      const lost = stillOut(going.ids)
      if (lost.length) tell(notArrived(lost.map(g => g.name)))
      else if (came.length) tell(came.length === 1 ? `${came[0].name} is saved` : `${howMany(came.length)} saved`)
    })
    return going
  }, [into, tell])
  /** Drawn at once and made in one go, each one's files after it; one that is there by that name already is the one. Not made,
   * nothing of them is sent: they may be tried once more, whole. */
  const once = useRef<(disk: Disk, to: Spot) => void>(() => undefined)
  const sendDisk = useCallback((disk: Disk, to: Spot) => {
    const ids = new Map<string, string>()
    const more: { i: number; dir: LibDir }[] = []
    disk.dirs.forEach(({ way }, i) => {
      const parent = way.length > 1 ? ids.get(wayKey(way.slice(0, -1)))! : to.folder
      const name = way.at(-1)!
      const there = live.current.ix.inside(parent ?? to.sub).find(d => sameName(d.name, name))
      const id = there?.id ?? passing()
      ids.set(wayKey(way), id)
      if (!there) more.push({ i, dir: { id, sub: to.sub, parent, name, color: 'oklch(0.62 0.13 250)', tasks: false, n: 0, last: '', faces: [] } })
    })
    const drawn = (as?: readonly NewDir[]): How => (t, idOf) => {
      const has = new Set(t.folders.map(d => d.id))
      const own = more.filter(x => !has.has(idOf(x.dir.id))).map(({ i, dir }): LibDir => ({ ...dir, id: idOf(dir.id), parent: dir.parent && idOf(dir.parent), ...(as ? { name: as[i].name, color: as[i].color } : {}) }))
      return { ...t, folders: [...t.folders, ...own] }
    }
    const loose = to.folder ? disk.files : []
    const n = disk.dirs.reduce((sum, d) => sum + d.files.length, loose.length)
    if (n) tell(`Sending ${howMany(n)}`)
    const l = more.length ? lay(drawn()) : null
    const making = l && askTwice(() => own([to.sub, ...(to.folder ? [to.folder] : [])], ([sub, folder]) => newMktFolders(sub, folder ?? null, disk.dirs.map(d => d.way)))).catch(() => ({ ok: false as const, reason: TRY }))
    const itsId = (i: number) => making!.then(r => (r.ok ? r.folders[i].id : null))
    for (const { i, dir } of more) born(dir.id, itsId(i))
    const near = to.folder ?? to.sub
    const up = (id: string, list: readonly File[], i?: number) => {
      const its = making && i !== undefined ? itsId(i) : made.current.get(id) ?? id
      return typeof its === 'string' ? sendTo(its, list, tell) : sendTo(id, list, tell, undefined, { its, near })
    }
    const inIt = loose.length ? [up(to.folder!, loose)] : []
    const inThem = disk.dirs.flatMap((d, i) => (d.files.length ? [up(ids.get(wayKey(d.way))!, d.files, i)] : []))
    const tops = disk.dirs.filter(d => d.way.length === 1)
    const called = tops.length === 1 ? tops[0].way[0] : `${tops.length} folders`
    void (async () => {
      const r = await making
      if (r && !r.ok) {
        l!.back()
        inThem.forEach(x => x.ids.forEach(letGo))
        if (r.reason) tell(r.reason, () => once.current({ files: [], dirs: disk.dirs }, to), 'Try again')
        return
      }
      if (r) l!.done(drawn(r.folders))
      const sent = [...inIt, ...inThem]
      const came = (await Promise.all(sent.map(x => x.came))).flat()
      const lost = stillOut(sent.flatMap(x => x.ids))
      if (lost.length) tell(notArrived(lost.map(g => g.name)), () => go({ t: 'dir', id: lost[0].folder }), 'Show')
      else if (came.length) tell(`${howMany(came.length)} saved${loose.length ? '' : ` in ${called}`}`)
      else if (!n) tell(`${called} ${tops.length === 1 ? 'is' : 'are'} added`)
    })()
  }, [lay, own, born, tell, go])
  once.current = sendDisk
  const addLink = useCallback(async (typed: string, to: string, lost?: () => void) => {
    const url = linkOf(typed)
    if (!url) {
      tell('That is not a link')
      return null
    }
    const r = await save(() => own([to], ([folder]) => fileMktLib(folder, [{ name: linkHost(url), url }])), () => undefined)
    if (!r) {
      if (isNew(to) && !made.current.has(to)) lost?.()
      return null
    }
    if (r.files[0]) files.add(r.files[0].folder, r.files)
    freshen(r.files.map(f => f.id))
    if (r.files[0]) hold({ ...r.files[0], reads: {} })
    return r.files[0] ?? null
  }, [save, own, tell, files, freshen, hold])

  const spotName = useCallback((to: Spot) => {
    const d = ix.dir(to.folder)
    const of = ix.co(d?.sub ?? to.sub)?.name ?? ''
    // Where the page is another company's, or none's, it says whose.
    return !d ? of : d.sub === coAt(ix, live.current.at)?.id ? d.name : `${of}, ${d.name}`
  }, [ix])
  const move = useCallback((ids: readonly string[], to: Spot) => {
    const dirs = ids.filter(id => ix.dir(id))
    const words = `${called(ids)} ${ids.length === 1 ? 'is' : 'are'} in ${spotName(to)} now`
    const l = lay(moved(dirs, to))
    const c = files.change((f, on) => {
      const folder = to.folder && live.current.idOf(to.folder)
      return !ids.includes(f.id) ? f : on.in === 'folder' && on.folder !== folder ? null : { ...f, folder: folder ?? f.folder }
    })
    setWhole(w => Object.fromEntries(Object.entries(w).map(([k, f]) => [k, ids.includes(k) && to.folder ? { ...f, folder: to.folder } : f])))
    const going = save(() => own([to.sub, ...(to.folder ? [to.folder] : []), ...ids], ([sub, ...its]) => {
      const folder = to.folder && its.shift()!
      return moveMktLib(its.map((id, i): LibMove => ({ id, folder, ...(dirs.includes(ids[i]) ? { sub } : {}) })))
    }), () => { l.back(); c.back() })
    void going.then(r => { if (r) l.done() })
    tell(words, () => {
      l.back()
      c.back(false)
      void going.then(r => r && save(() => moveMktLib(r.was), () => undefined)).then(files.again)
    })
  }, [ix, called, spotName, lay, files, save, own, tell])
  const putBack = useCallback((ids: readonly string[]) => {
    const words = `${called(ids)} ${ids.length === 1 ? 'is' : 'are'} back`
    setHidden(h => new Set([...h, ...ids]))
    const c = files.change((f, on) => (on.in === 'bin' && ids.includes(f.id) ? null : f))
    void save(() => restoreMktLib([...ids]), () => {
      setHidden(h => new Set([...h].filter(id => !ids.includes(id))))
      c.back()
    }).then(r => { if (r) tell(words) })
  }, [called, files, save, tell])
  const cut = useCallback((ids: readonly string[]) => {
    const alone = ids.length === 1 ? fileOf(ids[0]) : undefined
    const needs = alone?.uses.find(u => u.open)
    if (needs) return tell(`Still used in ${needs.title}`)
    const dirs = ids.filter(id => ix.dir(id)).map(live.current.idOf)
    const words = `${called(ids)} ${ids.length === 1 ? 'is' : 'are'} deleted`
    // Out of a folder before it goes.
    const now = live.current.at
    if (now.t === 'dir') {
      const gone = ix.way(now.id).find(d => dirs.includes(d.id))
      if (gone) go(gone.parent ? { t: 'dir', id: gone.parent } : { t: 'co', id: gone.sub })
    }
    const l = lay(without(dirs))
    const c = files.change((f, on) => (on.in !== 'bin' && (ids.includes(f.id) || ix.way(f.folder).some(d => dirs.includes(d.id))) ? null : f))
    setHidden(h => new Set([...h].filter(id => !ids.includes(id))))
    const going = save(() => own(ids, deleteMktLib), () => { l.back(); c.back() })
    void going.then(r => { if (r) l.done() })
    tell(words, () => {
      l.back()
      c.back(false)
      void going.then(r => r && save(() => own(ids, restoreMktLib), () => undefined)).then(files.again)
    })
  }, [ix, fileOf, called, lay, files, save, own, tell, go])
  const wipe = useCallback((kind: 'file' | 'folder', id: string) => {
    setHidden(h => new Set([...h, id]))
    const c = files.change((f, on) => (on.in === 'bin' && f.id === id ? null : f))
    void save(() => wipeMktLib(kind, id), () => {
      setHidden(h => new Set([...h].filter(x => x !== id)))
      c.back()
    }).then(r => { if (r) tell('Gone for good') })
  }, [files, save, tell])

  const share = useCallback((kind: 'file' | 'folder', id: string, expiry: ShareExpiry, download?: boolean) => {
    const has = shareOf(live.current.ix.tree, kind, id)
    const asked = save(() => own([id], ([its]) => shareMktLib(kind, its, expiry, download ?? has?.download ?? true)), () => undefined)
    void copySoon(asked.then(r => (r ? shareAddress(window.location.origin, r.share.code) : null))).then(async copied => {
      const r = await asked
      if (!r) return
      lay(t => ({ ...t, shares: [...t.shares.filter(s => s.kind !== kind || s.id !== r.share.id), r.share] })).done()
      const span = SHARE_FOR.find(e => e.key === expiry)!.label
      tell(!copied ? 'The link is made. Press Share once more to copy it.' : expiry === 'never' ? 'Link copied' : `Link copied, it works for ${span}`)
    })
  }, [save, own, lay, tell])
  const stop = useCallback((kind: 'file' | 'folder', id: string) => {
    const l = lay((t, idOf) => ({ ...t, shares: t.shares.filter(s => s.kind !== kind || s.id !== idOf(id)) }))
    void save(() => own([id], ([its]) => stopMktLibShare(kind, its)), l.back).then(r => { if (r) { l.done(); tell('The link is stopped') } })
  }, [lay, save, own, tell])
  const attach = useCallback((ids: readonly string[], task: LibTask) => {
    const words = `${called(ids)} → ${task.title}`
    void save(() => attachMktTaskFiles(task.id, [...ids]), () => undefined).then(r => {
      if (!r) return
      const use = { id: task.id, track: task.track, title: task.title, open: true }
      const put = (f: LibFile) => (ids.includes(f.id) && !f.uses.some(u => u.id === task.id) ? { ...f, uses: [use, ...f.uses] } : f)
      files.change(put)
      setWhole(w => Object.fromEntries(Object.entries(w).map(([k, f]) => [k, put(f)])))
      tell(words)
    })
  }, [called, save, files, tell])

  const [zipping, setZipping] = useState<string | null>(null)
  const saveOut = useCallback(async (ids: readonly string[]) => {
    const alone = ids.length === 1 && !ix.dir(ids[0]) ? fileOf(ids[0]) : undefined
    if (alone) {
      if (alone.url) window.open(alone.url, '_blank', 'noopener')
      else {
        saveFile(alone)
        tell(`Downloading ${alone.name}`)
      }
      return
    }
    setZipping('Preparing')
    try {
      const list: ZipFile[] = ids.flatMap(id => (ix.dir(id) ? [] : fileOf(id) ?? []))
      const down = async (d: LibDir, trail: readonly string[]) => {
        for (let from = 0; from < Math.max(1, d.n); from += 200) {
          const p = d.n ? await readList({ in: 'folder', folder: d.id, from }) : null
          if (d.n && !p) throw new Error('not read')
          list.push(...(p?.files ?? []).map(f => ({ ...f, in: trail })))
        }
        for (const x of ix.inside(d.id)) await down(x, [...trail, x.name])
      }
      const dirs = ids.flatMap(id => ix.dir(id) ?? [])
      for (const d of dirs) await down(d, ids.length > 1 ? [d.name] : [])
      const all = list.filter(f => f.path)
      if (!all.length) return tell('Nothing to download')
      if (all.reduce((n, f) => n + f.size, 0) > ZIP_MAX_BYTES) return tell('Over 1 GB. Download less at a time.')
      const of = dirs.length === 1 ? dirs[0].name : dir?.name ?? co?.name ?? 'Library'
      setZipping(`Preparing 0 of ${all.length}`)
      await saveZip(all, of, (done, n) => setZipping(`Preparing ${done} of ${n}`))
      tell(`Downloading ${howMany(all.length)}, in one ZIP`)
    } catch {
      tell('It could not be made. Download its files one at a time.')
    } finally {
      setZipping(null)
    }
  }, [ix, fileOf, tell, dir, co])

  // ── A company's page ────────────────────────────────────────────────────────────
  const [dressing, setDressing] = useState<{ co: string; what: string } | null>(null)
  /** One thing of it changed: drawn at once, `back` what gives it back. */
  const keepCo = useCallback(async (of: LibCo, patch: CoPatch, look: Partial<LibCo>, words?: string, back?: { patch: CoPatch; look: Partial<LibCo> }): Promise<boolean> => {
    const l = lay(withCo(of.id, look))
    const r = await save(() => saveMktCompany(of.id, patch), l.back)
    if (!r) return false
    l.done()
    if (words) tell(words, back ? () => void keepCo(of, back.patch, back.look) : undefined)
    return true
  }, [lay, save, tell])
  const colour = useCallback((of: LibCo, v: string) => {
    if (v === of.dot) return
    void keepCo(of, { dot: v }, { dot: v }, `${of.name} is ${colourName(v).toLowerCase()} now, in the Calendar too`, { patch: { dot: of.dot }, look: { dot: of.dot } })
  }, [keepCo])
  const cover = useCallback((of: LibCo, f: LibFile) => {
    void keepCo(of, { cover: { file: f.id, at: 55 } }, { cover: { file: f.id, path: f.look ?? f.preview ?? f.path ?? '', at: 55 } }, `${of.name} has a new background`, coverWas(of))
  }, [keepCo])
  const book = useCallback((of: LibCo, f: LibFile | null) => {
    if ((f?.id ?? null) === (of.book?.id ?? null)) return
    void keepCo(of, { book: f?.id ?? null }, { book: f }, f ? `${of.name} has a brand book` : `${of.name} has no brand book now`, { patch: { book: of.book?.id ?? null }, look: { book: of.book } })
  }, [keepCo])
  const say = useCallback(async (of: LibCo, what: 'vision' | 'mission', text: string, was: string) => {
    const key = wordsKey(of.id, what)
    leaveWords(key)
    const l = lay(withCo(of.id, { [what]: text }))
    if (await save(() => saveMktCompany(of.id, { [what]: text }, { [what]: was }), l.back)) l.done()
    else keepWords(key, { text, was })
  }, [lay, save])
  const dress = useCallback(async (of: LibCo, what: 'logo' | 'cover' | 'book', file: File) => {
    setDressing({ co: of.id, what })
    try {
      if (what === 'book') {
        const brand = ix.inside(of.id).find(d => d.name.trim().toLowerCase() === 'brand')?.id ?? await makeFolder(of.id, null, 'Brand')
        if (!brand) return
        const going = into(brand, [file])
        const [came] = await going.came
        if (came) book(of, came)
        else if (going.ids.length) tell(notArrived([file.name]))
        return
      }
      const made = await dressOf(file, what)
      if (!made) return tell('This picture cannot be opened')
      const path = await bringDress(made.blob, brandPath(`${what}.webp`, crypto.randomUUID()))
      if (!path) return tell('It could not be sent. Please try again.')
      const wide = Math.min(3.8, Math.max(1, made.wide))
      if (what === 'logo') {
        await keepCo(of, { logo: { path, wide } }, { logo: path, wide }, `${of.name} has a new logo`, { patch: { logo: of.logo ? { path: of.logo, wide: of.wide } : null }, look: { logo: of.logo, wide: of.wide } })
      } else await keepCo(of, { cover: { path, at: 50 } }, { cover: { file: null, path, at: 50 } }, `${of.name} has a new background`, coverWas(of))
    } finally {
      setDressing(null)
    }
  }, [ix, makeFolder, into, tell, book, keepCo])
  const offer = useCallback(async (of: LibCo, on: boolean) => {
    const l = lay(withCo(of.id, { closed: on ? undefined : true }))
    if (!await save(() => offerMktCompany(of.id, on), l.back)) return
    l.done()
    tell(`${of.name} is ${on ? '' : 'not '}offered for new work`, () => void offer(of, !on))
  }, [lay, save, tell])
  const dropCo = useCallback((of: LibCo) => {
    if (live.current.ix.co(coAt(live.current.ix, live.current.at)?.id)?.id === of.id) go({ t: 'home' })
    const l = lay(t => ({ ...t, subs: t.subs.filter(s => s.id !== of.id), folders: t.folders.filter(d => d.sub !== of.id) }))
    const going = save(() => dropMktCompany(of.id), l.back)
    void going.then(r => { if (r) l.done() })
    tell(`${of.name} is deleted`, () => {
      l.back()
      void going.then(r => r && save(() => dropMktCompany(of.id, true), () => undefined))
    })
  }, [lay, save, tell, go])

  // ── What an AI reads in a file ──────────────────────────────────────────────────
  const correct = useCallback(async (f: LibFile, key: ReadKey, text: string, was: string) => {
    const at = wordsKey(f.id, key)
    leaveWords(at)
    const drawn = (v: string) => setWhole(w => ({ ...w, [f.id]: { ...(w[f.id] ?? f), reads: { ...(w[f.id] ?? f).reads, [key]: v } } }))
    drawn(text)
    const r = await save(() => editMktLib(f.id, { [key]: text }, { [key]: was }), () => drawn(f.reads?.[key] ?? ''))
    if (!r) {
      // The words in their box again, beside whatever stands there now — which is they, where only the answer was lost.
      keepWords(at, { text, was })
      const now = await readWhole(f.id)
      if (now && (now.reads?.[key] ?? '') === text) {
        leaveWords(at)
        tell('It is saved')
      }
      return
    }
    if (!r.file) return
    const next = r.file
    hold(next)
    files.change(x => (x.id === next.id ? { ...x, known: next.known } : x))
  }, [hold, save, readWhole, files, tell])
  const readAgain = useCallback(async (f: LibFile) => {
    const r = await save(() => readMktFile(f.id), () => undefined)
    if (!r) return
    hold(r.file)
    files.change(x => (x.id === r.file.id ? { ...x, known: r.file.known, asked: true } : x))
  }, [save, hold, files])

  const sortBy = useCallback((b: LibSort) => setSort(s => ({ by: b, down: s.by === b ? !s.down : b === 'day' })), [])
  const lib = useMemo<Lib>(() => ({
    ix, can, today, at, co, dir, go, waits, idOf, keyOf, files, fileOf, whole, readWhole, q, search, found, recent, sort: sort.by, down: sort.down, sortBy, naming, name, keepName, newFolder, makeFolder,
    usual, send, sendDisk, addLink, move, cut, putBack, wipe, hidden, share, stop, attach, saveOut: ids => void saveOut(ids), zipping, colour, cover, book, say, dress, dressing, offer: (co, on) => void offer(co, on), dropCo, correct, readAgain,
    tell, fresh,
  }), [
    ix, can, today, at, co, dir, go, waits, idOf, keyOf, files, fileOf, whole, readWhole, q, search, found, recent, sort, sortBy, naming, name, keepName, newFolder, makeFolder, usual, send, sendDisk, addLink, move, cut, putBack,
    wipe, hidden, share, stop, attach, saveOut, zipping, colour, cover, book, say, dress, dressing, offer, dropCo, correct, readAgain, tell, fresh,
  ])
  return { lib, said, here }
}
