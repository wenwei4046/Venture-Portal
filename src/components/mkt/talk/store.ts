'use client'

import { useEffect, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { NO_TALKS, talkCountsFromRow, talkFromRow, type TalkCount, type TalkCounts, type TalkDoc, type TalkNews } from '@/lib/marketing/talk'
import { FRESH_MS } from '@/lib/fresh'
import { VIEW_AS_PERSON_MARK } from '@/lib/view-as'
import { createClient } from '@/lib/supabase/client'

// What comments are read from (Marketing View v2, 2026-12-27 — note 07): the browser, on the person's own session, as the bell's
// list and the chat are — never a Server Action, nor a page's own read. One store for how many are open on each page: every
// row of every list, and the working buddies, look into it.

const db = () => createClient() as unknown as SupabaseClient

/** A page's conversations; null for no such page; undefined when it could not be read — what stands there stays. */
export async function readTalk(page: string): Promise<TalkDoc | null | undefined> {
  try {
    const { data, error } = await db().rpc('mkt_talk', { p_key: page })
    return error ? undefined : talkFromRow(data)
  } catch {
    return undefined
  }
}

/** Is this browser viewing the portal as somebody? Then all of it is only read. */
export const onlyLooking = () => typeof document !== 'undefined' && document.cookie.split('; ').some(c => c.startsWith(`${VIEW_AS_PERSON_MARK}=`) && c.length > VIEW_AS_PERSON_MARK.length + 1)

// ── How many are open on each page ──

/** As old as whatever else is read by itself may be (lib/fresh.ts). */
const STALE = FRESH_MS
let counts: TalkCounts = NO_TALKS
let readAt = 0
let going: Promise<void> | null = null
const ears = new Set<() => void>()
const tell = (next: TalkCounts) => { counts = next; ears.forEach(f => f()) }

/** Read again; within a minute of the last time only when something changed (`now`). */
export function askCounts(now = false): Promise<void> {
  if (going) return going
  if (!now && Date.now() - readAt < STALE) return Promise.resolve()
  going = (async () => {
    try {
      const { data, error } = await db().rpc('mkt_talk_counts')
      if (error) return
      readAt = Date.now()
      tell(talkCountsFromRow(data))
    } catch { /* what stands stays */ } finally {
      going = null
    }
  })()
  return going
}
/** A page's conversations as they were just read or changed: its row says so at once. */
export function countsOf(doc: TalkDoc) {
  const open = doc.threads.filter(t => !t.doneAt)
  const was = counts.of.get(doc.id)
  const now = open.length ? { n: open.length, fresh: open.some(t => t.fresh), one: open.length === 1 ? open[0].id : null } : undefined
  if (was?.n === now?.n && was?.fresh === now?.fresh && was?.one === now?.one) return
  const of = new Map(counts.of)
  if (now) of.set(doc.id, now)
  else of.delete(doc.id)
  tell({ ...counts, of })
}

const back = () => { if (document.visibilityState === 'visible') void askCounts() }
function listen(f: () => void) {
  if (!ears.size) document.addEventListener('visibilitychange', back)
  ears.add(f)
  return () => {
    ears.delete(f)
    if (!ears.size) document.removeEventListener('visibilitychange', back)
  }
}
export function useTalkCounts(): TalkCounts {
  const now = useSyncExternalStore(listen, () => counts, () => NO_TALKS)
  useEffect(() => { void askCounts() }, [])
  return now
}
/** One page's: a row is drawn again only when it has some. */
export function useTalkCount(id: string): TalkCount | undefined {
  const now = useSyncExternalStore(listen, () => counts.of.get(id), () => undefined)
  useEffect(() => { void askCounts() }, [])
  return now
}
/** The newest comment nobody has read for this login yet: what the working buddies come with. `openTalk`, or its address
 * (`talkHref(code, thread)`), opens it, and opened it is read: a `readNow` with the press would keep that from the database. */
export const useTalkNews = (): TalkNews | null => useTalkCounts().news

// ── Read, on the person's own move ──

const GRACE = 10_000
const readNowAt = new Map<string, { at: number; say: string }>()
/** Pressed to be read, as far as the last one that was shown (`say`): whatever a page reads in the next moments, written before the
 * database had the mark, does not make it new again. What was said after that is new. */
export function readNow(read: readonly { thread: string; say: string }[]) {
  const at = Date.now()
  read.forEach(r => readNowAt.set(r.thread, { at, say: r.say }))
  if (counts.news && read.some(r => r.thread === counts.news?.thread)) tell({ ...counts, news: null, unread: Math.max(0, counts.unread - 1) })
}
export const justRead = (thread: string, say: string) => {
  const r = readNowAt.get(thread)
  return !!r && r.say === say && Date.now() - r.at < GRACE
}

// ── A conversation asked for from elsewhere: the bell, a row's bubble ──

type Host = (code: string, thread: string | null) => boolean
const hosts = new Set<Host>()
export function hostTalk(f: Host) {
  hosts.add(f)
  return () => { hosts.delete(f) }
}
/** Opened where one is, if its page is on the screen; else false, and its address leads there. */
export const openTalk = (code: string, thread: string | null) => [...hosts].some(f => f(code, thread))

/** For tests: as a browser that just came. */
export function forgetTalks() {
  counts = NO_TALKS
  readAt = 0
  readNowAt.clear()
}
