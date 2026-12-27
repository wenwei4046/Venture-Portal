'use client'

import { useEffect, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MKT_DAYS_COOKIE } from '@/lib/marketing-view'
import { writeCookie } from '@/lib/hr-view'
import { addMonths } from '@/lib/marketing/board'
import { daysFromWord, daysKept, daysToKeep, daysWord, needOf, type Days } from '@/lib/marketing/range'

/** When what is on the page was read, and whether Meta left something of it out. */
export interface ReadMark {
  at: number
  missing: boolean
}

/** The days a page of Performance opens with, and what it was handed. */
export interface PageDays {
  days: Days
  /** The office's today. */
  today: string
  /** The first day there is anything of. */
  first: string
  /** The days that were read, from the first of a month. */
  span: Days
  read: Promise<ReadMark>
  /** The days its address asked for that are no longer read: "1 – 31 May". */
  gone: string | null
}

/** Longer than the longest wait behind it, or it would say that nothing came and then change by itself: twenty seconds for the
 * database (performance-kept.ts), then fifteen for a showroom's sheet (live-spend.ts) — Meta's twelve and fifteen are inside. */
const AGAIN_MS = 40_000
/**
 * *Read again*, outside any transition: React holds every link back while an action that is awaited inside one has not answered
 * (27 Dec 2026, the user: "Social Media 回 Overview 时各冻住一次" — the database stood still for a minute and a half). The page that comes
 * with the answer has a `read` of its own: until then this is `busy`. Refused, or over its time, it has `failed` and what was
 * there stands; a late answer still takes its place.
 */
export function useReadAgain(read: Promise<ReadMark>): { busy: boolean; failed: boolean; ask: (again: () => Promise<void>) => void } {
  const [asked, setAsked] = useState<{ of: Promise<ReadMark>; over: boolean } | null>(null)
  const over = asked?.of === read ? asked.over : null
  const busy = over === false
  useEffect(() => {
    if (!busy) return
    const end = window.setTimeout(() => setAsked({ of: read, over: true }), AGAIN_MS)
    return () => window.clearTimeout(end)
  }, [busy, read])
  const ask = (again: () => Promise<void>) => {
    setAsked({ of: read, over: false })
    again().catch(() => setAsked(now => (now?.of === read ? { of: read, over: true } : now)))
  }
  return { busy, failed: over === true, ask }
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
 * The days chosen on a page of Performance (note 13). Those the page has read are counted at once, in the browser; for others the
 * page is read again, and the figures there stay until these are in. They stand in the address and go along to the next page —
 * also to one the router still had from before. `near`: the first day of what else the page shows of the days alone, when that
 * could be read from further back. `onAgain` has Meta asked anew and answers with the page; `past`: for what is over too — the
 * days looked at are, or something of them was not given.
 */
export function useDays({ days, today, first, span, read, gone }: PageDays, { near, onAgain }: { near?: string | null; onAgain: (past: boolean) => Promise<void> }) {
  const router = useRouter()
  const [at, setAt] = useState({ asked: days, was: days, own: false })
  // Another address of this same page — Back, or a link to other days: those.
  const [sent, setSent] = useState(daysWord(days))
  if (sent !== daysWord(days)) {
    setSent(daysWord(days))
    setAt({ asked: days, was: days, own: false })
  }
  const [going, start] = useTransition()
  const reading = useReadAgain(read)
  const has = (d: Days) => {
    const need = needOf(d, today, first)
    return need.from >= span.from && need.to <= span.to && (!near || d.from >= near)
  }
  const pick = (d: Days) => {
    const url = carryDays(d, today)
    setAt(s => ({ asked: d, was: has(s.asked) ? s.asked : s.was, own: true }))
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
  const again = (missing: boolean) => reading.ask(() => onAgain(missing || at.asked.to < addMonths(today, 0)))
  return { asked: at.asked, shown: has(at.asked) ? at.asked : at.was, busy: going || reading.busy, failed: reading.failed, pick, again, gone: at.own ? null : gone }
}
