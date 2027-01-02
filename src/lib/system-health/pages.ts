import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { officeTime } from '@/lib/office-time'
import { PAGE_TABS, routeOf } from '@/lib/page-tabs'
import { TAB_BY_ID } from '@/lib/permission-tabs'
import { hand } from './check-in'
import { CRASHES, ENOUGH, EVERY_PAGE, LATEST, PAGES, SLOW_FIRST_MS, SLOW_MS } from './page-list'

/**
 * Once an hour, beside the hourly job (`/api/member-queue`): how long the pages took to open, by what people's own browsers wrote down in the
 * last day (lib/page-time.ts), and which broke off in them (lib/use-page-crash.ts). The watch is told a page's pattern and its numbers: no
 * address, which has names and ids in it, and nobody's name.
 */
const DAY = 24 * 3_600_000
/** As much as the database answers at once; and ten times that is more than a day brings. */
const AT_ONCE = 1000
const MOST = 10_000
/** The slowest so many are shown, and of what is wrong so many: more is no list, and the watch takes no more in one report. */
const SHOWN = 12
const WRONG = 20

interface Row {
  resource_id: string | null
  action: string | null
  metadata: { ms?: unknown; first?: unknown; error?: unknown } | null
  created_at: string
}
interface Opening {
  ms: number
  slow: boolean
}
interface Page {
  route: string
  opens: number
  /** The latest first. */
  times: Opening[]
  /** When it broke off, the latest first, and what that was called. */
  crashes: string[]
  error: string
}

/** The pattern of an address, never the address. The Revenue app is one page, whatever is open in it. */
const patternOf = (path: string): string | null => (/^\/member(?=$|[/?])/.test(path) ? '/member' : routeOf(path))
/** As the watch takes a key. */
export const pageKey = (route: string): string => route.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
/** What its tab is called, and its pattern. */
export const pageName = (route: string): string => {
  const [tab] = Object.hasOwn(PAGE_TABS, route) ? PAGE_TABS[route as keyof typeof PAGE_TABS] : []
  const label = route === '/member' ? 'Revenue app' : TAB_BY_ID.get(tab ?? '')?.label
  return label ? `${label} · ${route}` : route
}

const sorted = (times: readonly Opening[]) => times.map(t => t.ms).sort((a, b) => a - b)
const at = (ms: readonly number[], part: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * part))] ?? 0
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const mostly = (times: readonly Opening[]) => times.filter(t => t.slow).length * 2 > times.length
/** half within 1.2 s · nine in ten within 4.5 s · 92 opened in 24 hours */
function measured(times: readonly Opening[], opens: number): string {
  const ms = sorted(times)
  return `${ms.length ? `half within ${seconds(at(ms, 0.5))} · nine in ten within ${seconds(at(ms, 0.9))} · ` : ''}${opens.toLocaleString('en-US')} opened in 24 hours`
}

async function openedSince(db: SupabaseClient, since: string): Promise<Row[]> {
  const rows: Row[] = []
  while (rows.length < MOST) {
    const { data, error } = await db.from('access_log').select('resource_id, action, metadata, created_at').eq('resource_type', 'page').gt('created_at', since)
      .order('created_at', { ascending: false }).range(rows.length, rows.length + AT_ONCE - 1)
    if (error) throw new Error(error.code)
    rows.push(...(data as Row[]))
    if (data.length < AT_ONCE) break
  }
  return rows
}

/** Asks, and says it to the watch. Never throws. */
export async function lookAtPages(db: SupabaseClient): Promise<void> {
  const began = Date.now()
  try {
    const pages = new Map<string, Page>()
    const every: Opening[] = []
    let opens = 0
    for (const { resource_id, action, metadata, created_at } of await openedSince(db, new Date(began - DAY).toISOString())) {
      const route = patternOf(resource_id ?? '')
      if (!route) continue
      const page = pages.get(route) ?? { route, opens: 0, times: [], crashes: [], error: '' }
      pages.set(route, page)
      if (action === 'crash') {
        page.crashes.push(created_at)
        if (!page.error && typeof metadata?.error === 'string' && /^\w{1,40}$/.test(metadata.error)) page.error = metadata.error
        continue
      }
      page.opens++
      opens++
      const ms = metadata?.ms
      if (typeof ms !== 'number' || ms < 0) continue
      const opening = { ms, slow: ms > (metadata?.first ? SLOW_FIRST_MS : SLOW_MS) }
      every.push(opening)
      if (page.times.length < LATEST) page.times.push(opening)
    }
    // All of them slow at once is one thing and not twenty: no page's own.
    const all = every.slice(0, 5 * LATEST)
    const everywhere = all.length >= 5 * ENOUGH && mostly(all)
    const judged = [...pages.values()].flatMap(p => {
      const slow = mostly(p.times)
      const how = p.crashes.length >= CRASHES ? 'crashed' : !slow ? 'ok' : everywhere || p.times.length < ENOUGH ? 'skipped' : 'slow'
      if (how === 'ok' && p.times.length < ENOUGH) return []
      const note = how === 'crashed'
        ? `${p.crashes.length} times in 24 hours · last ${officeTime(p.crashes[0]).format('D MMM HH:mm')}${p.error ? ` · ${p.error}` : ''}`
        : measured(p.times, p.opens)
      return [{ key: pageKey(p.route), name: pageName(p.route), how, note, half: at(sorted(p.times), 0.5) }]
    }).sort((a, b) => Number(b.how === 'crashed') - Number(a.how === 'crashed') || b.half - a.half)
    const shown = [
      // There is always one: a look that said nothing would be one that did not come.
      { key: EVERY_PAGE, name: 'Every page', how: everywhere ? 'slow' : 'ok', note: measured(every, opens) },
      ...judged.filter((p, i) => i < SHOWN || p.how !== 'ok').slice(0, WRONG),
    ]
    const of = (value: (p: (typeof shown)[number]) => string) => Object.fromEntries(shown.map(p => [p.key, value(p)]))
    await hand({ job: PAGES, began, ms: Date.now() - began, steps: of(p => p.how), once: shown.filter(p => p.how === 'crashed').map(p => p.key), names: of(p => p.name), notes: of(p => p.note) })
  } catch (e) {
    console.error('[pages] not looked at', e instanceof Error ? e.message : 'unknown')
  }
}
