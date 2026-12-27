'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import type { Book } from '@/lib/marketing/bill-book'
import { readAt, type BillAt } from '../billing/useBillAt'

// Where one is on Builder › Product › Sold is in its address: ?tab=sold, the month and the company as Billing has them (m, co), and the product
// (of). Opened from the products it is a step of the browser's, whose back leads to them; what it is narrowed to takes the other's place.

const PAGE = '/marketing/products'
export interface SoldAt extends BillAt {
  /** Sold is shown, not the products. */
  on: boolean
  /** The product it is narrowed to; '': every one. */
  of: string
  /** Opened, on one product or on all. */
  open: (of?: string) => void
  close: () => void
  narrow: (to: { m?: string; co?: string; of?: string }) => void
}

export function useSoldAt(book: Pick<Book, 'now' | 'from' | 'to' | 'cos' | 'lines'>): SoldAt {
  const params = useSearchParams()
  const at = useMemo(() => {
    const q = new URLSearchParams(params?.toString() ?? '')
    return { on: q.get('tab') === 'sold', of: q.get('of') ?? '', ...readAt(q, book) }
  }, [params, book])
  /** The products lie under it, as they were. */
  const over = useRef(false)
  useEffect(() => { if (!at.on) over.current = false }, [at.on])
  const open = useCallback((of = '') => {
    over.current = !window.location.search
    window.history.pushState(null, '', `${PAGE}?tab=sold${of ? `&of=${of}` : ''}`)
  }, [])
  const close = useCallback(() => {
    if (over.current) window.history.back()
    else window.history.replaceState(null, '', PAGE)
  }, [])
  const narrow = useCallback((to: { m?: string; co?: string; of?: string }) => {
    const q = new URLSearchParams(window.location.search)
    for (const [key, v] of Object.entries(to)) if (v) q.set(key, v); else q.delete(key)
    window.history.replaceState(null, '', `${PAGE}?${q}`)
  }, [])
  return { ...at, open, close, narrow }
}
