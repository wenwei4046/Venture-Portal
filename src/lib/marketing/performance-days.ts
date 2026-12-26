import 'server-only'
import { cookies } from 'next/headers'
import { MKT_DAYS_COOKIE } from '@/lib/marketing-view'
import { officeTime, officeToday } from '@/lib/office-time'
import type { PageDays } from '@/components/mkt/perf/useDays'
import { addMonths } from './board'
import { daysToOpen, daysWord, reachOf } from './range'
import { monthRange } from './performance'

/** The months a page of Performance goes back: the outlets' and the products' year (the report reads 400 days), and as much
 * of the ads and the posts as is worth asking Meta for. */
export const PERF_MONTHS = { sales: 12, meta: 5 } as const

/**
 * The days a page of Performance opens with (`?days=`, else those chosen on the page before, else this month) and how far back
 * it reads: those days, the ones they are held against and the ones drawn beside them — and always the last two months, so
 * that the runs asked for most are counted in the browser, at once.
 */
export async function pageDays(asked: string | undefined, months: number): Promise<PageDays> {
  const today = officeToday()
  const first = addMonths(today, -months)
  const kept = (await cookies()).get(MKT_DAYS_COOKIE)?.value
  const days = daysToOpen({ asked, kept: kept && decodeURIComponent(kept), today, first })
  const [reach, usual] = [reachOf(days, today, first), addMonths(today, -2)]
  return { days, today, first, from: reach < usual ? reach : usual, read: officeTime().format('h:mm a') }
}

/** Where an address of before leads: Performance was one page, a month at a time, its posts and (`show=ads`) its ads. */
export function oldAddress(q: { m?: string; show?: string }, today: string): string | null {
  if (!q.m && q.show !== 'ads') return null
  return `/marketing/performance/${q.show === 'ads' ? 'ads' : 'social'}${q.m ? `?days=${daysWord(monthRange(q.m, today))}` : ''}`
}
