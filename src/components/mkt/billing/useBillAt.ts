'use client'

import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import type { Book, BookCo } from '@/lib/marketing/bill-book'

// Where one is on Billing is in its address: the month and the company — ?m=2026-12&co=CAR. A link opens the same bill again; the
// browser's back goes from a company to the one before it, or to all of them; a month turned takes the other's place. `line`: a line of
// it to open, asked by whatever led here — a task's page, Sold — and gone from the address once it is.

export interface BillAt { month: string; co: BookCo | null; line: string }
export function readAt(q: URLSearchParams, book: Pick<Book, 'now' | 'from' | 'to' | 'cos' | 'lines'>): BillAt {
  const m = q.get('m') ?? ''
  const code = q.get('co')
  const co = book.cos.find(c => c.code === code) ?? null
  const line = q.get('line') ?? ''
  return {
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m >= book.from && m <= book.to ? m : book.now, co,
    line: co && book.lines.some(l => l.id === line && l.co === co.id) ? line : '',
  }
}

export function useBillAt(book: Book): BillAt & { go: (co: string, month?: string, line?: string) => void; turn: (month: string) => void; opened: () => void } {
  const params = useSearchParams()
  const at = useMemo(() => readAt(new URLSearchParams(params.toString()), book), [params, book])
  const put = useCallback((to: { m?: string; co?: string; line?: string }, deeper: boolean) => {
    const q = new URLSearchParams(window.location.search)
    for (const [key, v] of Object.entries(to)) if (v) q.set(key, v); else q.delete(key)
    const next = q.size ? `?${q}` : ''
    if (next !== window.location.search) window.history[deeper ? 'pushState' : 'replaceState'](null, '', next || window.location.pathname)
  }, [])
  const word = (month: string) => (month === book.now ? '' : month)
  return {
    ...at,
    go: (co, month, line = '') => put({ co, line, ...(month ? { m: word(month) } : {}) }, true),
    turn: month => { if (month >= book.from && month <= book.to) put({ m: word(month), line: '' }, false) },
    opened: useCallback(() => put({ line: '' }, false), [put]),
  }
}
