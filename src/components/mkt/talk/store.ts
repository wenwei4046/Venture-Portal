'use client'

import { useEffect, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { talkCountsFromRow, talkFromRow, type TalkCount, type TalkCounts, type TalkDoc } from '@/lib/marketing/talk'
import { VIEW_AS_PERSON_MARK } from '@/lib/view-as'
import { createClient } from '@/lib/supabase/client'
import { onWord } from '../shell/pulse'

// What comments are read from (Marketing View v2, 2026-12-27 — note 07): the browser, on the person's own session, as the bell's
// list and the chat are — never a Server Action, nor a page's own read. One store for how many are open on each page: every
// row of every list looks into it.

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

const STALE = 60_000
let counts: TalkCounts = new Map()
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
  const was = counts.get(doc.id)
  const now = open.length ? { n: open.length, fresh: open.some(t => t.fresh), one: open.length === 1 ? open[0].id : null } : undefined
  if (was?.n === now?.n && was?.fresh === now?.fresh && was?.one === now?.one) return
  const next = new Map(counts)
  if (now) next.set(doc.id, now)
  else next.delete(doc.id)
  tell(next)
}

const back = () => { if (document.visibilityState === 'visible') void askCounts() }
let deaf: (() => void) | null = null
function listen(f: () => void) {
  if (!ears.size) {
    document.addEventListener('visibilitychange', back)
    deaf = onWord(['notice', 'read'], () => void askCounts(true))
  }
  ears.add(f)
  return () => {
    ears.delete(f)
    if (ears.size) return
    document.removeEventListener('visibilitychange', back)
    deaf?.()
  }
}
/** One page's: a row is drawn again only when it has some. */
export function useTalkCount(id: string): TalkCount | undefined {
  const now = useSyncExternalStore(listen, () => counts.get(id), () => undefined)
  useEffect(() => { void askCounts() }, [])
  return now
}
// ── Read, on the person's own move ──

const GRACE = 10_000
const readNowAt = new Map<string, { at: number; say: string }>()
/** Pressed to be read, as far as the last one that was shown (`say`): whatever a page reads in the next moments, written before the
 * database had the mark, does not make it new again. What was said after that is new. */
export function readNow(read: readonly { thread: string; say: string }[]) {
  const at = Date.now()
  read.forEach(r => readNowAt.set(r.thread, { at, say: r.say }))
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
  counts = new Map()
  readAt = 0
  readNowAt.clear()
}
