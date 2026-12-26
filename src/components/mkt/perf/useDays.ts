'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MKT_DAYS_COOKIE } from '@/lib/marketing-view'
import { writeCookie } from '@/lib/hr-view'
import { daysFromWord, daysKept, daysToKeep, daysWord, reachOf, type Days } from '@/lib/marketing/range'

/** The days a page of Performance opens with, and how far back what it was handed reaches. */
export interface PageDays {
  days: Days
  /** The office's today. */
  today: string
  /** The first day there is anything of. */
  first: string
  /** What the page read begins here. */
  from: string
  /** When it was read: "7:10 pm". */
  read: string
}

const kept = () => daysKept(new RegExp(`(?:^|; )${MKT_DAYS_COOKIE}=([^;]*)`).exec(document.cookie)?.[1])

/** The days chosen here go along to the next page of Performance; the address says them, with whatever else it says. */
export function carryDays(d: Days, today: string): string {
  writeCookie(MKT_DAYS_COOKIE, daysToKeep(d, today))
  const q = new URLSearchParams(window.location.search)
  q.set('days', daysWord(d))
  return `${window.location.pathname}?${q.toString().replace(/%7E/gi, '~')}`
}
/** Those the page before kept today, if any. */
export const keptDays = (today: string, first: string): Days | null => {
  const [day, word] = kept().split('|')
  return day === today ? daysFromWord(word, today, first) : null
}

/**
 * The days chosen on a page of Performance (note 13). Those the page has read of are counted at once, in the browser; for
 * days further back the page is read again, and the figures there stay until the others are in. They stand in the address and
 * go along to the next page — also to one the router still had from before.
 */
export function useDays({ days, today, first, from }: PageDays) {
  const router = useRouter()
  const [at, setAt] = useState({ asked: days, was: days })
  // Another address of this same page — Back, or a link to other days: those.
  const [sent, setSent] = useState(daysWord(days))
  if (sent !== daysWord(days)) {
    setSent(daysWord(days))
    setAt({ asked: days, was: days })
  }
  const [busy, start] = useTransition()
  const has = (d: Days) => reachOf(d, today, first) >= from
  const pick = (d: Days) => {
    const url = carryDays(d, today)
    setAt(s => ({ asked: d, was: has(s.asked) ? s.asked : s.was }))
    if (has(d)) window.history.replaceState(null, '', url)
    else start(() => router.replace(url, { scroll: false }))
  }
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('days')) return
    const last = keptDays(today, first)
    if (last && daysWord(last) !== daysWord(days)) pick(last)
    // Once, as the page opens: the days chosen on the page before.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const again = () => start(() => router.refresh())
  return { asked: at.asked, shown: has(at.asked) ? at.asked : at.was, busy, pick, again }
}
