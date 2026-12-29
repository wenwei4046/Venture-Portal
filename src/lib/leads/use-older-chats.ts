'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { OlderFilter } from './inbox-totals'
import type { LeadContact } from './types'

/** lead_inbox hands this many chats; a shorter list is all of them. */
export const LIST_MAX = 500
/** lead_inbox_more hands at least this many while there are more. */
const PAGE = 200
const SEARCH_MS = 300

type ReadMore = (query: string, before: string | null, filter?: OlderFilter) => Promise<{ ok: true; data: LeadContact[] } | { ok: false; reason: string }>

/** From just after a chat's time, so none that shares it is passed over. */
const after = (iso: string) => new Date(Date.parse(iso) + 1).toISOString()

/**
 * The chats older than the list (`listed`, the newest 500, read again every 15 seconds), brought as they are asked for —
 * `more()` as the list is scrolled to its end — and what a search finds. Shared by the computer's Inbox and the phone's.
 */
export function useOlderChats({ listed, waiting, query, filter, read }: {
  listed: LeadContact[]
  /** Every chat that waits, from the totals; null while they are not known. */
  waiting: LeadContact[] | null
  query: string
  filter: OlderFilter
  read: ReadMore
}) {
  const [kept, setKept] = useState<Map<string, LeadContact>>(() => new Map())
  const [cursors, setCursors] = useState<Record<string, { from: string; done: boolean }>>({})
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const asking = useRef<string | null>(null)
  const words = query.trim().length >= 2 ? query.trim() : ''
  const filterKey = JSON.stringify(filter)
  const key = words + '|' + filterKey
  const cursor = cursors[key]
  const tail = listed.length >= LIST_MAX ? listed.at(-1)!.lastAt : null

  const keep = useCallback((rows: LeadContact[]) => setKept(m => {
    const n = new Map(m)
    for (const c of rows) n.set(c.id, c)
    return n
  }), [])
  // A chat newer ones pushed off the list stays on the screen.
  const before = useRef(listed)
  useEffect(() => {
    const now = new Set(listed.map(c => c.id))
    const gone = listed.length >= LIST_MAX ? before.current.filter(c => !now.has(c.id)) : []
    before.current = listed
    if (gone.length) keep(gone)
  }, [listed, keep])

  const more = useCallback(async () => {
    if (asking.current === key || cursor?.done) return
    const from = cursor?.from ?? (words ? null : tail && after(tail))
    if (!words && !from) return
    asking.current = key
    setBusy(true)
    setFailed(null)
    const asked = JSON.parse(filterKey) as OlderFilter
    const r = await read(words, from, asked).catch(() => ({ ok: false as const, reason: 'The older conversations could not be read.' }))
    if (r.ok) {
      keep(r.data)
      setCursors(c => ({ ...c, [key]: { from: r.data.length ? after(r.data.at(-1)!.lastAt) : from ?? '', done: r.data.length < PAGE } }))
    } else if (asking.current === key) setFailed(r.reason)
    if (asking.current === key) { asking.current = null; setBusy(false) }
  }, [key, cursor, words, tail, filterKey, read, keep])

  // What is typed is asked for by itself, a moment after the last key.
  const latest = useRef(more)
  useEffect(() => { latest.current = more })
  const searched = !!cursor
  useEffect(() => {
    if (!words || searched) return
    const t = setTimeout(() => { void latest.current() }, SEARCH_MS)
    return () => clearTimeout(t)
  }, [words, filterKey, searched])

  const rows = useMemo(() => {
    const have = new Set(listed.map(c => c.id))
    const waits = new Set(waiting?.map(c => c.id))
    return [
      ...(waiting ?? []).filter(c => !have.has(c.id)),
      // Not among those that wait: read or answered since it was brought here.
      ...[...kept.values()].filter(c => !have.has(c.id) && !waits.has(c.id)).map(c => (waiting && c.unread ? { ...c, unread: 0 } : c)),
    ].sort((a, b) => b.lastAt.localeCompare(a.lastAt))
  }, [listed, waiting, kept])

  return { rows, more, busy, failed, left: !cursor?.done && (words ? searched : !!tail) }
}
