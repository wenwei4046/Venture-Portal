import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { officeTime } from '@/lib/office-time'
import { PAGE_TABS, pageOf } from '@/lib/page-tabs'
import type { PageTime } from '@/lib/page-time'
import { TAB_BY_ID } from '@/lib/permission-tabs'
import { hand } from './check-in'
import { CRASHES, ENOUGH, EVERY_PAGE, LATEST, LATEST_OF_ALL, PAGES, SLOW_FIRST_MS, SLOW_MS } from './page-list'

/**
 * Once an hour, beside the hourly job (`/api/member-queue`): how long the pages took to open, by what people's own browsers wrote down in the
 * last day (lib/page-time.ts), and which broke in them (lib/use-page-crash.ts). The watch is told a page's pattern and its numbers: no
 * address, which has names and ids in it, and nobody's name.
 */
const DAY = 24 * 3_600_000
/** As much as the database answers at once; and ten times that is more than a day brings. */
const AT_ONCE = 1000
const MOST = 10_000
/** The slowest so many are shown, and of what is wrong so many: more is no list. */
const SHOWN = 12
const WRONG = 20
/** More broken ones than this, and it is not the pages: what stands around them all is. */
const MANY = 5

/** One address each, whatever is open in it. Only the first writes its visits. */
const APPS: Readonly<Record<string, string>> = { '/member': 'Revenue app', '/fin-app': 'Finance app', '/hr-app': 'HR app', '/lead-app': 'Lead View app', '/mkt-app': 'Marketing app' }

interface Row {
  user_id: string | null
  resource_id: string | null
  action: string | null
  metadata: { before?: Partial<PageTime>; error?: unknown } | null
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
  /** When it broke, the latest first, for how many people, and what that was called. */
  crashes: string[]
  whose: Set<string | null>
  error: string
}

/** The pattern of an address, never the address. */
const patternOf = (path: string): string | null => Object.keys(APPS).find(app => path === app || path.startsWith(`${app}/`) || path.startsWith(`${app}?`)) ?? pageOf(path)
/** As the watch takes a key. */
export const pageKey = (route: string): string => route.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
/** What its tab is called, and its pattern. */
export const pageName = (route: string): string => {
  const [tab] = Object.hasOwn(PAGE_TABS, route) ? PAGE_TABS[route as keyof typeof PAGE_TABS] : []
  const label = route === '/dashboard' ? 'Overview' : Object.hasOwn(APPS, route) ? APPS[route] : TAB_BY_ID.get(tab ?? '')?.label
  return label ? `${label} · ${route}` : route
}

const sorted = (times: readonly Opening[]) => times.map(t => t.ms).sort((a, b) => a - b)
const at = (ms: readonly number[], part: number) => ms[Math.min(ms.length - 1, Math.floor(ms.length * part))] ?? 0
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const mostly = (times: readonly Opening[]) => times.filter(t => t.slow).length * 2 > times.length
/** usually 1.2 s · 1 in 10 over 4.5 s · opened 92 times in 24 hours */
function measured(times: readonly Opening[], opens: number): string {
  const ms = sorted(times)
  return `${ms.length ? `usually ${seconds(at(ms, 0.5))} · 1 in 10 over ${seconds(at(ms, 0.9))} · ` : ''}opened ${opens.toLocaleString('en-US')} times in 24 hours`
}

async function openedSince(db: SupabaseClient, since: string): Promise<Row[]> {
  const rows: Row[] = []
  while (rows.length < MOST) {
    const { data, error } = await db.from('access_log').select('user_id, resource_id, action, metadata, created_at').eq('resource_type', 'page').gt('created_at', since)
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
    const of = (path: unknown): Page | null => {
      const route = typeof path === 'string' ? patternOf(path) : null
      if (!route) return null
      const page = pages.get(route) ?? { route, opens: 0, times: [], crashes: [], whose: new Set(), error: '' }
      pages.set(route, page)
      return page
    }
    for (const { user_id, resource_id, action, metadata, created_at } of await openedSince(db, new Date(began - DAY).toISOString())) {
      const page = of(resource_id)
      if (page && action === 'crash') {
        page.crashes.push(created_at)
        page.whose.add(user_id)
        if (!page.error && typeof metadata?.error === 'string' && /^\w{1,40}$/.test(metadata.error)) page.error = metadata.error
        continue
      }
      if (page) {
        page.opens++
        opens++
      }
      // How long the page before this one took.
      const { path, ms, first } = metadata?.before ?? {}
      const before = of(path)
      if (!before || typeof ms !== 'number' || ms < 0) continue
      const opening = { ms, slow: ms > (first ? SLOW_FIRST_MS : SLOW_MS) }
      every.push(opening)
      if (before.times.length < LATEST) before.times.push(opening)
    }
    const all = every.slice(0, LATEST_OF_ALL)
    const known = all.length * 2 >= LATEST_OF_ALL
    // All of them slow at once is one thing and not twenty: no page's own.
    const everywhere = known && mostly(all)
    const broken = new Set([...pages.values()].filter(p => p.crashes.length >= CRASHES && (p.whose.size > 1 || p.crashes.length * 2 >= p.opens)))
    const crashed = (ps: Iterable<Page>) => {
      const times = [...ps].flatMap(p => p.crashes).sort().reverse()
      const error = [...ps].find(p => p.error)?.error
      return `${times.length} times in 24 hours · last ${officeTime(times[0]).format('D MMM HH:mm')}${error ? ` · ${error}` : ''}`
    }
    const judged = [...pages.values()].flatMap(p => {
      const slow = mostly(p.times)
      const how = broken.has(p) ? (broken.size > MANY ? null : 'crashed') : p.times.length < ENOUGH || (slow && everywhere) ? null : slow ? 'slow' : 'ok'
      // Opened too seldom to say, or it is all of them: it is left out, and is as it was.
      if (!how) return []
      return [{ key: pageKey(p.route), name: pageName(p.route), how, note: how === 'crashed' ? crashed([p]) : measured(p.times, p.opens), half: at(sorted(p.times), 0.5) }]
    }).sort((a, b) => Number(b.how === 'crashed') - Number(a.how === 'crashed') || b.half - a.half)
    const shown = [
      // There is always one: a look that said nothing would be one that did not come.
      broken.size > MANY
        ? { key: EVERY_PAGE, name: 'Every page', how: 'crashed', note: `${broken.size} pages · ${crashed(broken)}` }
        : { key: EVERY_PAGE, name: 'Every page', how: everywhere ? 'slow' : known ? 'ok' : 'skipped', note: measured(every, opens) },
      ...judged.filter((p, i) => i < SHOWN || p.how !== 'ok').slice(0, WRONG),
    ]
    const only = (value: (p: (typeof shown)[number]) => string) => Object.fromEntries(shown.map(p => [p.key, value(p)]))
    await hand({
      job: PAGES, began, ms: Date.now() - began, same: true,
      // Every one that is well says so, shown or not: that ends what was wrong with it.
      steps: { ...only(p => p.how), ...Object.fromEntries(judged.filter(p => p.how === 'ok').map(p => [p.key, p.how])) },
      once: shown.filter(p => p.how === 'crashed').map(p => p.key), names: only(p => p.name), notes: only(p => p.note),
    })
  } catch (e) {
    console.error('[pages] not looked at', e instanceof Error ? e.message : 'unknown')
  }
}
