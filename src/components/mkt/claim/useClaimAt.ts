import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'

// Where one is on the Claim page is in its address: the month, the request that is open (`open` — the notices' own word) and
// the one being written (`write`: claim, payment, or the id of a draft or of one that was sent back). Opening one is a step of
// the browser's history, closing it the step back; another month, another one in its place takes the place of the one before.
// An address this page did not write — a notice pressed on it, Back, Forward — is followed. What is searched is never there:
// it may be an account number.

export interface ClaimAt { month: string; open: string; write: string }

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function readAt(search: string): ClaimAt {
  const q = new URLSearchParams(search)
  const [month, open, write] = [q.get('month') ?? '', q.get('open') ?? '', q.get('write') ?? '']
  return {
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : '',
    open: ID.test(open) ? open : '',
    write: write === 'claim' || write === 'payment' || ID.test(write) ? write : '',
  }
}
/** The address of a place; whatever else stands in it stays. */
export function writeAt(was: string, to: Partial<ClaimAt>): string {
  const q = new URLSearchParams(was)
  for (const [key, v] of Object.entries(to)) {
    if (v) q.set(key, v)
    else q.delete(key)
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}
const plain = (search: string) => new URLSearchParams(search).toString()

/** `moved`: told where an address leads that this page did not write itself. */
export function useClaimAt(moved: (at: ClaimAt) => void) {
  const params = useSearchParams()
  /** The address as this page wrote it, or was told of it last. */
  const known = useRef(params.toString())
  /** How many steps of ours lie under this one: only those are taken back. */
  const deep = useRef(0)
  /** On the way back, and what was asked for meanwhile: the browser takes its time. */
  const leaving = useRef(false)
  const after = useRef<(() => void) | null>(null)
  /** The page was left: the address is another one's, and so is the way back. */
  const left = useRef(false)
  const path = useRef('')
  const tell = useRef(moved)
  useLayoutEffect(() => { tell.current = moved })

  const landed = useCallback(() => {
    if (!leaving.current) return
    leaving.current = false
    known.current = plain(window.location.search)
    const next = after.current
    after.current = null
    next?.()
  }, [])
  const follow = useCallback((deeper: number) => {
    // Another page's address, on the way there.
    if (window.location.pathname !== path.current) return
    known.current = plain(window.location.search)
    deep.current = Math.max(0, deeper)
    tell.current(readAt(window.location.search))
  }, [])
  useEffect(() => {
    left.current = false
    path.current = window.location.pathname
    const popped = () => {
      // A list over the window, closed by the phone's Back: a step of the app's, none of this page's.
      if (window.location.pathname === path.current && plain(window.location.search) === known.current) return
      return leaving.current ? landed() : follow(deep.current - 1)
    }
    window.addEventListener('popstate', popped)
    return () => {
      window.removeEventListener('popstate', popped)
      left.current = true
      leaving.current = false
      after.current = null
      deep.current = 0
    }
  }, [landed, follow])
  // A link to another place on this page — a notice in its bell — changes the address and nothing else: no step of ours.
  useEffect(() => {
    if (!leaving.current && plain(window.location.search) !== known.current) follow(0)
  }, [params, follow])

  const put = useCallback((to: Partial<ClaimAt>, deeper: boolean) => {
    const go = () => {
      const now = window.location.search
      const next = writeAt(now, to)
      known.current = plain(next)
      if (next === now) return
      if (deeper) deep.current += 1
      window.history[deeper ? 'pushState' : 'replaceState'](null, '', next || window.location.pathname)
    }
    if (left.current) return
    if (leaving.current) after.current = go
    else go()
  }, [])
  /** Whatever is open is not any more: the way it was opened by, or in place where it was not opened here. */
  const back = useCallback(() => {
    if (left.current || leaving.current) return
    if (!deep.current) return put({ open: '', write: '' }, false)
    deep.current -= 1
    leaving.current = true
    window.setTimeout(landed, 600)
    window.history.back()
  }, [put, landed])
  return { put, back }
}
