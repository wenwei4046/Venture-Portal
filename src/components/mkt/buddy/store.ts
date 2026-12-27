'use client'

import { useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { flash } from '@/components/hrv/toast'
import { saveMktBuddy } from '@/lib/marketing/actions'
import { buddyFromRow, choiceFromRow, type BuddyData } from '@/lib/marketing/buddy/data'
import { cleanFed, type BuddyKind, type BuddySet } from '@/lib/marketing/buddy/rules'

// One's own buddies in this tab: what they are, what was eaten, the work — read on the person's own session (`mkt_buddy()`),
// shared by the little ones at the bottom right, their settings and My Space. A change draws at once and is kept once it
// settles; a refusal is said and put back.

let data: BuddyData | null = null
let kept: Pick<BuddyData, 'set' | 'bday'> | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let saving = 0
let asked = 0
const listeners = new Set<() => void>()
const put = (next: BuddyData | null) => {
  data = next
  for (const l of listeners) l()
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export const buddies = () => data
/** Null until they were read once in this tab. */
export const useBuddies = () => useSyncExternalStore(subscribe, () => data, () => null)

let latest: Promise<BuddyData | null> = Promise.resolve(null)
/** Asked, and not answered yet. */
let going: Promise<BuddyData | null> | null = null
let readAt = 0
/** Reads them again; `soon`: what is on its way, or came within the last minute, will do. What is being changed here stays as it is drawn. */
export function readBuddies(soon = false): Promise<BuddyData | null> {
  if (soon && going) return going
  if (soon && data && Date.now() - readAt < 60_000) return Promise.resolve(data)
  const mine = ask(++asked)
  going = latest = mine
  void mine.finally(() => { if (going === mine) going = null })
  return mine
}
async function ask(mine: number): Promise<BuddyData | null> {
  try {
    const db = createClient() as unknown as SupabaseClient
    const { data: row, error } = await db.rpc('mkt_buddy')
    // Asked again meanwhile: whoever waits for this one gets the newer answer.
    if (mine !== asked) return latest
    if (error) return data
    readAt = Date.now()
    const next = buddyFromRow(row)
    const changing = timer != null || saving > 0
    if (!changing) kept = { set: next.set, bday: next.bday }
    // A snack eaten here may still be on its way to the database.
    put({ ...next, ...(changing && data ? { set: data.set, bday: data.bday } : {}), fed: cleanFed([...next.fed, ...(data?.fed ?? [])]) })
  } catch {
    // They keep what they knew.
  }
  return data
}

async function keep() {
  timer = null
  if (!data) return
  saving++
  try {
    const r = await saveMktBuddy({ set: data.set, bday: data.bday })
    if (r.ok) kept = choiceFromRow(r.buddy)
    else {
      flash(r.reason)
      if (!timer && data && kept) put({ ...data, ...kept })
    }
  } catch {
    flash('Your buddies could not be saved. Please try again.')
    if (!timer && data && kept) put({ ...data, ...kept })
  } finally {
    saving--
  }
}

export function chooseBuddies(patch: Partial<BuddySet>, bday?: string) {
  if (!data) return
  put({ ...data, set: { ...data.set, ...patch }, bday: bday ?? data.bday })
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void keep(), 600)
}

/** One snack eaten: off the plate at once, and for good. */
export function ateSnack(key: string) {
  if (!data) return
  put({ ...data, fed: cleanFed([...data.fed, key]) })
  void saveMktBuddy({ eat: key }).then(r => { if (!r.ok) flash(r.reason) }, () => undefined)
}

// The little ones on the page, while they stand there: whether they could be drawn, and a call over to one just chosen.
export type BuddyFailed = 'no' | 'draw' | 'load'
let failed: BuddyFailed = 'no'
let over: ((k: BuddyKind) => void) | null = null
export const useBuddyFailed = () => useSyncExternalStore(subscribe, () => failed, () => 'no' as const)
export function buddyFailed(how: BuddyFailed) {
  failed = how
  for (const l of listeners) l()
}
export function buddiesStand(call: ((k: BuddyKind) => void) | null) {
  over = call
  buddyFailed('no')
}
/** Called over, even one sent home. */
export const callBuddy = (k: BuddyKind) => over?.(k)

/** Test-only: nothing read yet. */
export function resetBuddies(next: BuddyData | null = null) {
  if (timer) clearTimeout(timer)
  timer = null
  kept = next && { set: next.set, bday: next.bday }
  readAt = 0
  going = null
  put(next)
}
