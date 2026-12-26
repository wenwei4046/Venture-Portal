import 'server-only'
import { cookies } from 'next/headers'
import { MKT_DAYS_COOKIE } from '@/lib/marketing-view'
import { officeToday } from '@/lib/office-time'
import type { PageDays, ReadMark } from '@/components/mkt/perf/useDays'
import { addMonths } from './board'
import { daysKept, daysToOpen, daysTooOld, daysWord, sayDays, spanOf } from './range'
import { monthRange } from './performance'

/** The months a page of Performance goes back: the outlets' and the products' year (the report reads 400 days), and as much
 * of the ads and the posts as is worth asking Meta for. */
export const PERF_MONTHS = { sales: 12, meta: 5 } as const

/**
 * The days a page of Performance opens with (`?days=`, else those chosen on the page before, else this month) and what it reads
 * for them (`spanOf`): the months they need and no other — each one more is some fifty questions to Meta.
 */
export async function pageDays(asked: string | undefined, months: number): Promise<Omit<PageDays, 'read'>> {
  const today = officeToday()
  const first = addMonths(today, -months)
  const kept = daysKept((await cookies()).get(MKT_DAYS_COOKIE)?.value)
  const days = daysToOpen({ asked, kept, today, first })
  const [on, word] = kept.split('|')
  const old = daysTooOld(asked ?? (on === today ? word : null), today, first)
  return { days, today, first, span: spanOf(days, today, first), gone: old && sayDays(old, today) }
}

/** When what a page shows was read — the oldest of its parts, for the page says one time — and whether Meta left any of it out.
 * Nothing of Meta's in it: now, as the database was. */
export function markOf(...parts: readonly { readAt: number | null; refused?: readonly string[] }[]): ReadMark {
  const at = parts.flatMap(p => p.readAt ?? [])
  return { at: at.length ? Math.min(...at) : Date.now(), missing: parts.some(p => !!p.refused?.length) }
}

/** Where an address of before leads: Performance was one page, a month at a time, its posts and (`show=ads`) its ads. */
export function oldAddress(q: { m?: string; show?: string }, today: string): string | null {
  if (!q.m && q.show !== 'ads') return null
  return `/marketing/performance/${q.show === 'ads' ? 'ads' : 'social'}${q.m ? `?days=${daysWord(monthRange(q.m, today))}` : ''}`
}
