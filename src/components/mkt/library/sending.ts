import { useSyncExternalStore } from 'react'
import { kindOfUpload, LIB_MAX_BYTES, listedName, type LibFile, type LibKind } from '@/lib/marketing/library'
import { fileMktLib, type LibNew } from '@/lib/marketing/library-actions'
import { bring, LARGE } from './send'
import { askTwice } from './twice'

// What is on its way into the Library's folders. It stands beside the pages, not in one: somebody who opens another page
// while a film goes up comes back to it, filed or still going. Leaving the portal meanwhile asks first.

export interface Going {
  id: string
  folder: string
  name: string
  kind: LibKind
  /** Its own small picture, before the Library has one. */
  picture: string | null
  /** 0 to 1. */
  part: number
  /** Why it did not arrive: it waits to be sent again. */
  failed: string | null
  /** Where its folder was to stand, which was not made: it stands there itself, until it is sent somewhere else. */
  near?: string
  file: File
}

const NONE: readonly Going[] = []
let list: readonly Going[] = NONE
const ears = new Set<() => void>()
const heard = new Set<(folder: string, files: LibFile[]) => void>()

const guard = (e: BeforeUnloadEvent) => e.preventDefault()
function put(next: readonly Going[]) {
  const was = list.some(g => !g.failed)
  list = next
  const is = next.some(g => !g.failed)
  if (is && !was) window.addEventListener('beforeunload', guard)
  if (was && !is) window.removeEventListener('beforeunload', guard)
  ears.forEach(f => f())
}
const change = (ids: ReadonlySet<string>, how: (g: Going) => Going | null) => put(list.flatMap(g => (ids.has(g.id) ? how(g) ?? [] : [g])))
const listen = (f: () => void) => {
  ears.add(f)
  return () => { ears.delete(f) }
}

/** What is going, or waits to be sent again. */
export const useGoing = () => useSyncExternalStore(listen, () => list, () => NONE)
/** Those of these that are not in the Library yet: going still, or — `failed` — not arrived. */
export const stillOut = (ids: readonly string[]): Going[] => {
  const of = new Set(ids)
  return list.filter(g => of.has(g.id))
}

/** Hears every file filed, wherever it was sent from. */
export function onFiled(fn: (folder: string, files: LibFile[]) => void): () => void {
  heard.add(fn)
  return () => { heard.delete(fn) }
}

/** Hears the files of one sending, batch by batch as they are filed. */
type Filed = (files: LibFile[]) => void
const TOGETHER = 20
/** Two lines of them, each one batch after another: the films, and the rest beside them. */
const lanes: [Promise<unknown>, Promise<unknown>] = [Promise.resolve(), Promise.resolve()]

async function carry(folder: string, batch: readonly Going[], filed?: Filed): Promise<LibFile[]> {
  const ids = batch.map(g => g.id)
  const said = await bring(batch.map(g => g.file), {
    part: (i, n) => change(new Set([ids[i]]), g => ({ ...g, part: n })),
    drawn: (i, picture) => change(new Set([ids[i]]), g => ({ ...g, picture: URL.createObjectURL(picture) })),
  }).catch(() => batch.map(() => ({ ok: false as const, reason: 'It could not be sent. Please try again.' })))
  const fail = (which: readonly string[], reason: string) => change(new Set(which), g => ({ ...g, failed: reason }))
  said.forEach((r, i) => { if (!r.ok) fail([ids[i]], r.reason) })
  const came = said.flatMap((r, i) => (r.ok ? [{ id: ids[i], file: { ...r.file, name: listedName(r.file.name) } satisfies LibNew }] : []))
  if (!came.length) return []
  const put = await askTwice(() => fileMktLib(folder, came.map(x => x.file))).catch(() => ({ ok: false as const, reason: 'It could not be added. Please try again.' }))
  if (!put.ok) {
    fail(came.map(x => x.id), put.reason)
    return []
  }
  // Its own card takes the place of the one that was going, in the same breath.
  heard.forEach(f => f(folder, put.files))
  change(new Set(came.map(x => x.id)), g => {
    if (g.picture) URL.revokeObjectURL(g.picture)
    return null
  })
  filed?.(put.files)
  return put.files
}

function start(folder: string, going: readonly Going[], filed?: Filed): Promise<LibFile[]> {
  const small = going.filter(g => g.file.size < LARGE)
  const batches: [0 | 1, Going[]][] = going.filter(g => g.file.size >= LARGE).map(g => [1, [g]])
  for (let i = 0; i < small.length; i += TOGETHER) batches.push([0, small.slice(i, i + TOGETHER)])
  return Promise.all(batches.map(([lane, batch]) => {
    const run = lanes[lane].then(() => carry(folder, batch, filed))
    lanes[lane] = run.catch(() => undefined)
    return run
  })).then(all => all.flat())
}

/** Files from the disk into a folder, however many: `came`, once each has arrived or has not — those that arrived, filed. The
 * rest stay on the list, to be sent again. `making`: the folder is still being made — they are on the list from now on, by
 * its passing name, and go once it has its own; `near`: where it is to stand. */
export function sendTo(
  folder: string, files: readonly File[], refuse: (reason: string) => void, filed?: Filed, making?: { its: Promise<string | null>; near: string },
): { ids: string[]; came: Promise<LibFile[]> } {
  const fit = files.filter(f => {
    if (f.size > LIB_MAX_BYTES) refuse(`${f.name} is over 2 GB. Add it as a link.`)
    return f.size <= LIB_MAX_BYTES
  })
  const going = fit.map((file): Going => ({ id: crypto.randomUUID(), folder, name: listedName(file.name), kind: kindOfUpload(file), picture: null, part: 0, failed: null, file }))
  put([...going, ...list])
  const ids = going.map(g => g.id)
  if (!making) return { ids, came: start(folder, going, filed) }
  return {
    ids,
    came: making.its.then(id => {
      change(new Set(ids), g => (id ? { ...g, folder: id } : { ...g, near: making.near, failed: 'Its folder was not made.' }))
      return id ? start(id, going, filed) : []
    }),
  }
}

/** One that did not arrive, sent once more. */
export function sendAgain(id: string, filed?: Filed): Promise<LibFile[]> {
  const g = list.find(x => x.id === id)
  if (!g?.failed) return Promise.resolve([])
  const again: Going = { ...g, part: 0, failed: null }
  change(new Set([id]), () => again)
  return start(g.folder, [again], filed)
}
/** …or let go. */
export const letGo = (id: string) => change(new Set([id]), g => {
  if (g.picture) URL.revokeObjectURL(g.picture)
  return null
})
