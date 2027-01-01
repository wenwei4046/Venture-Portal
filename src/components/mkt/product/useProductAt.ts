'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { brandOf, productHref, type BrandId } from '@/lib/marketing/stories'

// Where one is on the Product page is in its address: whose products, and which one is open — `?brand=2990&model=2392`, the
// address Performance › Products links to —, or the photos drivers took of 2990's, `?brand=2990&deliveries=1`. A link opens the same product again; the browser's back takes one step back, and so
// does ‹: a step deeper is a step of the history, another product in this one's place takes its place.

export interface ProductAt { brand: BrandId | null; model: string; deliveries?: true }
const read = (q: URLSearchParams): ProductAt => {
  const brand = brandOf(q.get('brand'))?.id ?? null
  const model = brand ? q.get('model')?.trim() ?? '' : ''
  return { brand, model, ...(brand === '2990' && !model && q.has('deliveries') ? { deliveries: true } : {}) }
}
const write = (to: ProductAt) => productHref(to.brand, to.model ? { model: to.model } : { deliveries: to.deliveries })

export function useProductAt() {
  const params = useSearchParams()
  const at = useMemo(() => read(new URLSearchParams(params?.toString() ?? '')), [params])
  /** The addresses one came by on this page, the last on top. */
  const trail = useRef<string[]>([])
  const here = useRef('')
  const leaving = useRef(false)
  useEffect(() => {
    here.current = window.location.pathname + window.location.search
    const popped = () => {
      const to = window.location.pathname + window.location.search
      // A list over the page, or what customers see, closed by the phone's Back: a step of the app's, none of this page's.
      if (to === here.current) return
      leaving.current = false
      const i = trail.current.lastIndexOf(to)
      if (i >= 0) trail.current.length = i
      else trail.current.push(here.current)
      here.current = to
    }
    window.addEventListener('popstate', popped)
    return () => window.removeEventListener('popstate', popped)
  }, [])
  // …and one another wrote — the app's ‹ — is where one is, too.
  useEffect(() => { here.current = window.location.pathname + window.location.search }, [params])
  const put = useCallback((to: ProductAt, deeper: boolean) => {
    const now = window.location.pathname + window.location.search
    const next = write(to)
    if (next === now) return
    if (deeper) trail.current.push(now)
    window.history[deeper ? 'pushState' : 'replaceState'](null, '', next)
    here.current = next
  }, [])
  return {
    at,
    /** One step deeper: the back button takes it back. */
    go: useCallback((to: ProductAt) => put(to, true), [put]),
    /** Sideways: another in this one's place. */
    turn: useCallback((to: ProductAt) => put(to, false), [put]),
    /** Back up to a place: along the history where it is there, once however often it is pressed. */
    back: useCallback((to: ProductAt) => {
      if (leaving.current) return
      const i = trail.current.lastIndexOf(write(to))
      if (i < 0) return put(to, false)
      leaving.current = true
      window.setTimeout(() => { leaving.current = false }, 600)
      window.history.go(i - trail.current.length)
    }, [put]),
  }
}
