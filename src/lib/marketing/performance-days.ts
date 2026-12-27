import 'server-only'
import { cookies } from 'next/headers'
import { MKT_DAYS_COOKIE } from '@/lib/marketing-view'
import { officeToday } from '@/lib/office-time'
import type { PageRoute } from '@/lib/page-tabs'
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

const [OVERVIEW, ADS, PRODUCTS, SOCIAL] = ['/marketing/performance', '/marketing/performance/ads', '/marketing/performance/products', '/marketing/performance/social'] as const satisfies readonly PageRoute[]
/**
 * Where Performance's own address leads, when not to the Overview it is of; null: the Overview, or none of the four is open. One of
 * before — Performance was one page, a month at a time, its posts and (`show=ads`) its ads — leads to the page that has it now; and
 * where that page is closed to them, any leads to the first that is open, with its days.
 */
export function leadsTo(q: { days?: string; m?: string; show?: string }, today: string, opens: (page: PageRoute) => boolean): string | null {
  const old = !!q.m || q.show === 'ads'
  const meant = q.show === 'ads' ? ADS : q.m ? SOCIAL : OVERVIEW
  const to = [meant, OVERVIEW, ADS, PRODUCTS, SOCIAL].find(opens)
  if (!to || (to === OVERVIEW && !old)) return null
  const days = q.m ? daysWord(monthRange(q.m, today)) : q.days
  return days ? `${to}?days=${encodeURIComponent(days)}` : to
}
