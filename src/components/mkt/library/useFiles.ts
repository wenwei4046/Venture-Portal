'use client'

import { createElement, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { askKey, LIB_PAGE, type LibAsk, type LibFile, type LibPage } from '@/lib/marketing/library'
import { readList } from './read'

// The files a place shows, two hundred at a time from the database. A place opened before shows what it showed at once and is
// read again behind it. What is changed here is drawn before the database has it, and lies over every answer that was on its
// way meanwhile — so nothing deleted comes back for a moment.

interface Held { ask: LibAsk; page: LibPage }
type Lists = Readonly<Record<string, Held>>
/** What becomes of a file on a list: changed, or — null — gone from it. */
export type Change = (f: LibFile, on: LibAsk) => LibFile | null

export interface Files {
  /** Null until it has been read once. */
  page: LibPage | null
  /** It could not be read. */
  failed: boolean
  /** The next two hundred, where there are more. */
  grow: () => void
  /** Read again as it is now. */
  again: () => void
  /** Drawn at once; `back` takes it off again — and reads the list as it is, unless what undoes it is still to be saved. */
  change: (how: Change) => { back: (read?: boolean) => void }
  /** Just filed in a folder: there at once. */
  add: (folder: string, files: readonly LibFile[]) => void
}

/** Asks for the next two hundred before the end of these is reached: what it answers stands at the end of them. */
export function useGrow({ page, grow }: Files, recent: boolean, scroller: RefObject<HTMLElement | null>): ReactNode {
  const foot = useRef<HTMLElement>(null)
  const n = page?.files.length ?? 0
  const more = !!page && !recent && n < page.total
  useEffect(() => {
    if (!more || !foot.current || typeof IntersectionObserver === 'undefined') return
    const eye = new IntersectionObserver(x => { if (x.some(y => y.isIntersecting)) grow() }, { root: scroller.current, rootMargin: '1200px' })
    eye.observe(foot.current)
    return () => eye.disconnect()
  }, [more, grow, n, scroller])
  return more ? createElement('i', { ref: foot, 'aria-hidden': true }) : null
}

/** How long a change lies over what is read, once the database has it: an answer asked for before then may still come. */
const LIES = 8000

export function useFiles(ask: LibAsk | null, sent?: Held): Files {
  const key = ask ? askKey(ask) : ''
  const [lists, setLists] = useState<Lists>(() => (sent ? { [askKey(sent.ask)]: sent } : {}))
  const [failed, setFailed] = useState('')
  const now = useRef({ lists, ask, key })
  now.current.ask = ask
  now.current.key = key
  const put = useCallback((next: Lists) => {
    now.current.lists = next
    setLists(next)
  }, [])

  const changes = useRef(new Set<Change>())
  const laid = useCallback((on: LibAsk, page: LibPage): LibPage => {
    if (!changes.current.size) return page
    const files = page.files.flatMap(f => {
      let x: LibFile | null = f
      for (const how of changes.current) x = x && how(x, on)
      return x ?? []
    })
    return { ...page, files, total: Math.max(files.length, page.total - (page.files.length - files.length)) }
  }, [])

  const busy = useRef(new Set<string>())
  const read = useCallback(async (on: LibAsk, from = 0) => {
    const k = askKey(on)
    if (from && busy.current.has(k)) return
    busy.current.add(k)
    const got = await readList({ ...on, from, take: on.take ?? LIB_PAGE })
    busy.current.delete(k)
    if (!got) {
      setFailed(k)
      return
    }
    setFailed(was => (was === k ? '' : was))
    const was = now.current.lists[k]?.page
    const seen = new Set(got.files.map(f => f.id))
    // Read on: after those that are there. Read again: those further down stay until they are read again themselves.
    const files = from ? [...(was?.files ?? []).filter(f => !seen.has(f.id)), ...got.files]
      : was && was.files.length > got.files.length && got.total > got.files.length ? [...got.files, ...was.files.slice(got.files.length).filter(f => !seen.has(f.id))] : got.files
    put({ ...now.current.lists, [k]: { ask: on, page: laid(on, { ...got, files }) } })
  }, [put, laid])

  // The place opened: what the server sent with the page is what it shows; any other is read.
  const given = useRef(sent ? askKey(sent.ask) : '')
  useEffect(() => {
    const on = now.current.ask
    if (!on) return
    if (given.current === key) {
      given.current = ''
      return
    }
    given.current = ''
    void read(on)
  }, [key, read])

  // The page drawn again by the server — after a save here, or by itself: what it brought, and nothing older kept.
  const [seen, setSeen] = useState(sent)
  if (sent && seen !== sent) setSeen(sent)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (!seen) return
    const k = askKey(seen.ask)
    const { lists: was, ask: on, key: here } = now.current
    const mine = was[k]?.page
    const ids = new Set(seen.page.files.map(f => f.id))
    const more = mine && mine.files.length > seen.page.files.length && seen.page.total > seen.page.files.length ? mine.files.slice(seen.page.files.length).filter(f => !ids.has(f.id)) : []
    put({ ...(here !== k && was[here] ? { [here]: was[here] } : {}), [k]: { ask: seen.ask, page: laid(seen.ask, { ...seen.page, files: [...seen.page.files, ...more] }) } })
    if (on && here !== k) void read(on)
  }, [seen, put, laid, read])

  const again = useCallback(() => {
    const { ask: on } = now.current
    if (on) void read(on)
  }, [read])
  const grow = useCallback(() => {
    const { ask: on, key: k, lists: all } = now.current
    const page = all[k]?.page
    if (on && page && on.in !== 'recent' && page.files.length < page.total) void read(on, page.files.length)
  }, [read])
  const change = useCallback((how: Change) => {
    changes.current.add(how)
    const was = now.current.lists
    const is: Lists = Object.fromEntries(Object.entries(was).map(([k, h]) => [k, { ask: h.ask, page: laid(h.ask, h.page) }]))
    put(is)
    window.setTimeout(() => changes.current.delete(how), LIES)
    return {
      back: (read = true) => {
        changes.current.delete(how)
        // As it was, where nothing newer has come since.
        put(Object.fromEntries(Object.entries(now.current.lists).map(([k, h]) => [k, h === is[k] ? was[k] : h])))
        if (read) again()
      },
    }
  }, [put, laid, again])
  const add = useCallback((folder: string, files: readonly LibFile[]) => {
    const ids = new Set(files.map(f => f.id))
    put(Object.fromEntries(Object.entries(now.current.lists).map(([k, h]) => {
      if (h.ask.in !== 'folder' || h.ask.folder !== folder) return [k, h]
      const rest = h.page.files.filter(f => !ids.has(f.id))
      return [k, { ask: h.ask, page: { ...h.page, files: [...files, ...rest], total: h.page.total + files.length - (h.page.files.length - rest.length) } }]
    })))
  }, [put])

  const page = lists[key]?.page ?? null
  const cut = !!key && failed === key
  return useMemo(() => ({ page, failed: cut, grow, again, change, add }), [page, cut, grow, again, change, add])
}
