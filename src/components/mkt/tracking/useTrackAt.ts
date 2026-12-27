'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import type { Mood, SidePage, TrackSort } from '@/lib/marketing/tracking'

// Where one is on the Tracking Dashboard is in its address: what the list shows, who stands beside it and how deep, how it
// is sorted. A link opens the same page again; the browser's back takes one step back, and so do ‹, × and Esc — a step
// deeper is a step of the history, one sideways (another person, another order) takes its place.

export interface TrackAt {
  see: 'now' | 'next'
  /** The jobs that stand so, in place of the people. */
  only: Mood | null
  /** The person beside the list; '' for the team. */
  who: string
  page: SidePage | null
  by: TrackSort
  down: boolean
  /** Where the side stands over the list (a narrow window): it is open. */
  side: boolean
}

const PAGES: Record<string, SidePage> = { time: 't', first: 'f', approve: 'yes', companies: 'co' }
const PAGE_WORD = Object.fromEntries(Object.entries(PAGES).map(([word, page]) => [page, word])) as Record<SidePage, string>
const MOODS: readonly Mood[] = ['late', 'risk', 'ok']

export function readAt(q: URLSearchParams): TrackAt {
  const only = MOODS.find(m => m === q.get('only')) ?? null
  const who = only ? '' : q.get('who') ?? ''
  const page = only ? null : PAGES[q.get('show') ?? ''] ?? null
  const by: TrackSort = q.get('by') === 'due' ? 'due' : 'mark'
  const side = q.get('side')
  return {
    see: !only && q.get('see') === 'next' ? 'next' : 'now', only, who, page, by,
    // The most first, the soonest first — or, turned, the other way round.
    down: (by === 'mark') !== (q.get('turn') === '1'),
    side: !only && (side ? side === '1' : !!who || !!page),
  }
}

/** The address of a place, the days and the company as they are. */
export function writeAt(was: URLSearchParams, at: TrackAt): string {
  const q = new URLSearchParams(was)
  const put = (key: string, v: string | null) => (v ? q.set(key, v) : q.delete(key))
  put('see', at.see === 'next' ? 'next' : null)
  put('only', at.only)
  put('who', at.who)
  put('show', at.page && PAGE_WORD[at.page])
  put('by', at.by === 'due' ? 'due' : null)
  put('turn', at.down === (at.by === 'mark') ? null : '1')
  put('side', at.side === (!!at.who || !!at.page) ? null : at.side ? '1' : '0')
  const s = q.toString()
  return s ? `?${s}` : ''
}

/** `moved`: told after every step of ours — Next drops whatever it was fetching for the address before it. */
export function useTrackAt(moved: () => void) {
  const params = useSearchParams()
  const at = useMemo(() => readAt(new URLSearchParams(params.toString())), [params])
  /** The addresses one came by, the last on top; and the one that is on. */
  const trail = useRef<string[]>([])
  const here = useRef('')
  const leaving = useRef(false)
  const tell = useRef(moved)
  useLayoutEffect(() => { tell.current = moved })

  useEffect(() => {
    here.current = window.location.search
    const popped = () => {
      const to = window.location.search
      // A list over the page, closed by the phone's Back: a step of the app's, none of this page's.
      if (to === here.current) return
      const ours = leaving.current
      leaving.current = false
      const i = trail.current.lastIndexOf(to)
      if (i >= 0) trail.current.length = i
      else trail.current.push(here.current)
      here.current = to
      if (ours) tell.current()
    }
    window.addEventListener('popstate', popped)
    return () => window.removeEventListener('popstate', popped)
  }, [])
  // …and one another wrote is where one is, too.
  useEffect(() => { here.current = window.location.search }, [params])
  const put = useCallback((to: string, deeper: boolean) => {
    const now = window.location.search
    if (to === now) return
    if (deeper) trail.current.push(now)
    window.history[deeper ? 'pushState' : 'replaceState'](null, '', to || window.location.pathname)
    here.current = window.location.search
    tell.current()
  }, [])
  const next = (to: Partial<TrackAt>) => {
    const q = new URLSearchParams(window.location.search)
    const now = readAt(q)
    // Whoever and whatever page there is, the side is open; it may be said otherwise.
    const at = { ...now, ...to }
    if (to.side === undefined && (to.who !== undefined || to.page !== undefined || to.only !== undefined)) at.side = !at.only && (!!at.who || !!at.page)
    return writeAt(q, at)
  }
  /** One step deeper: the back button takes it back. */
  const go = (to: Partial<TrackAt>) => put(next(to), true)
  /** Sideways: another in this one's place. */
  const turn = (to: Partial<TrackAt>) => put(next(to), false)
  /** Back up to a place: along the history where it is there, once however often it is pressed. */
  const back = (to: Partial<TrackAt>) => {
    if (leaving.current) return
    const place = next(to)
    const i = trail.current.lastIndexOf(place)
    if (i < 0) return put(place, false)
    leaving.current = true
    window.setTimeout(() => { leaving.current = false }, 600)
    window.history.go(i - trail.current.length)
  }
  return { at, go, turn, back }
}
