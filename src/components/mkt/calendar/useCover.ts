'use client'

import { useCallback, useSyncExternalStore } from 'react'

// Which later weeks lie under dust (InHub's look: "Cover later weeks", off until somebody turns it on): one's own, in this
// browser. A week already here is never covered.

interface Cover { on: boolean; shown: string[] }
const KEY = 'mkt-cal-cover'
const NONE: Cover = { on: false, shown: [] }
const subs = new Set<() => void>()
let raw: string | null | undefined
let kept = NONE

function read(): Cover {
  let now: string | null = null
  try {
    now = window.localStorage.getItem(KEY)
  } catch {
    return kept
  }
  if (now === raw) return kept
  raw = now
  try {
    const v = JSON.parse(now ?? '{}') as Partial<Cover> | null
    kept = { on: v?.on === true, shown: Array.isArray(v?.shown) ? v.shown.filter(d => typeof d === 'string') : [] }
  } catch {
    kept = NONE
  }
  return kept
}

function write(v: Cover) {
  kept = v
  raw = JSON.stringify(v)
  try {
    window.localStorage.setItem(KEY, raw)
  } catch {
    // A browser that keeps nothing: it holds until the page goes.
  }
  for (const f of subs) f()
}

const subscribe = (f: () => void) => {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

export function useCover(today: string) {
  const v = useSyncExternalStore(subscribe, read, () => NONE)
  const covered = useCallback((monday: string) => v.on && monday > today && !v.shown.includes(monday), [v, today])
  const turn = useCallback((on: boolean) => write({ on, shown: [] }), [])
  const show = useCallback((mondays: string[]) => write({ ...read(), shown: [...new Set([...read().shown, ...mondays])].filter(d => d > today) }), [today])
  const hide = useCallback((mondays: string[]) => write({ ...read(), shown: read().shown.filter(d => !mondays.includes(d)) }), [])
  return { on: v.on, shown: v.shown, covered, turn, show, hide }
}
