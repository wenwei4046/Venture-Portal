import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PAGE_TABS } from '@/lib/page-tabs'
import { PERMISSION_TABS } from '@/lib/permission-tabs'
import { TABLE_READS } from '@/lib/permission-table-reads'
import { READS_WHILE_VIEWING_AS } from '@/lib/supabase/read-only'
import { pageReads } from './page-reads-scan'

/** The Overview is in no tab's list (every refused gate lands there): each view's own. */
const OVERVIEWS: Readonly<Record<string, readonly string[]>> = {
  '/dashboard': ['hr.overview', 'fin.overview', 'pri.overview', 'dept.overview'],
}
/** The queue opens for whoever decides one kind of request in it; what it reads is Approvals', not theirs. Performance leads
 * whoever is no manager on to the posts: what is spent and sold is read by its managers' tab alone. */
const ONLY: Readonly<Record<string, readonly string[]>> = { '/approvals': ['fin.approvals', 'pri.approvals'], '/marketing/performance': ['mkt.tracking'] }
/** What a page only offers to pick from is another page's: an AI asks for it there, so that a page taken off is not read back
 * through this one. Claim, in Marketing's view, attaches a request to a task or a campaign (2026-12-27). */
const PICKED_FROM: Readonly<Record<string, readonly string[]>> = { '/claims': ['mkt_board', 'mkt_campaign_list'] }
/** About the reader or about permissions themselves: no page's data. */
const NOT_DATA = /^(current_|my_sub_department_reach|view_as_|person_|log_data_access|user_permission|user_sub_department|title_permissions|users$)/

/** Each tab, and the tables and reports its pages read, as the source stands now. */
export function scanTabReads(): Record<string, string[]> {
  const known = new Set([...Object.keys(TABLE_READS), 'titles', 'title_levels'])
  const routes: Array<[string, readonly string[]]> = [...Object.entries({ ...PAGE_TABS, ...ONLY }), ...Object.entries(OVERVIEWS)]
  const file = (route: string) => `src/app/(portal)${route}/page.tsx`
  const reads = pageReads(routes.map(([r]) => file(r)).filter(f => existsSync(join(process.cwd(), f))), READS_WHILE_VIEWING_AS)
  const out: Record<string, Set<string>> = {}
  for (const [route, tabs] of routes) {
    const found = reads.get(file(route))
    if (!found) continue
    // The Overview adds other pages' rows up: an AI gets its summaries, and the rows from the page they belong to — so a
    // page taken off is not read back through the Overview.
    const tables = route === '/dashboard' ? [] : [...found.tables].filter(t => known.has(t))
    const names = [...tables, ...found.rpcs].filter(n => !NOT_DATA.test(n) && !PICKED_FROM[route]?.includes(n))
    for (const tab of tabs) for (const n of names) (out[tab] ??= new Set()).add(n)
  }
  return Object.fromEntries(PERMISSION_TABS.filter(t => out[t.id]).map(t => [t.id, [...out[t.id]].sort()]))
}
