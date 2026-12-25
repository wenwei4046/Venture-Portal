import { requirePermission, requirePage } from '@/lib/auth'
import { canManagePermissions } from '@/lib/roles'
import { canDo } from '@/lib/permission-actions'
import { createClient } from '@/lib/supabase/server'
import { revenuePath } from '@/lib/revenue'
import HierarchyView from './_components/HierarchyView'
import { readCompanyChart } from './_lib/chart-read'

/**
 * The roster is authoritative for company titles, reporting lines, Table and
 * Levels. The chart also includes each person's open memberships in additional
 * Revenue sub-departments, with the title and upline held in that scheme.
 * These independent roles are edited on their own Revenue hierarchy; their
 * synthetic card IDs must never be sent to the company reporting writer.
 *
 * Department heads stay real staff cards. Each role's derived director lines
 * come from its particular sub-department and carry no commission override.
 * Pay rates stay on Revenue, where the relevant period is in scope.
 */
export default async function TeamHierarchyPage() {
  await requirePage('/team/hierarchy')
  // The roster's own key — or Team · View without the Salary tick, which draws
  // the whole company's chart from team_org_chart(): names and titles, read
  // only (2026-10-10, PR4b; the user's 2b).
  const user = await requirePermission('team', 'team_directory')
  const supabase = await createClient()
  const { direct, people, chartPeople, rungs, breaks, roleTitles, rolePeople, subDepts, departments } = await readCompanyChart(supabase, user)

  // Where the legend's one link goes. There are several sub-departments, so
  // the first alphabetically is an arbitrary choice among them — the same
  // arbitrary choice `/revenue` itself makes when it redirects, which is why
  // it is the least surprising one available.
  const commissionHref = subDepts[0] ? revenuePath(subDepts[0].slug, 'hierarchy') : null

  return (
    <HierarchyView
      people={people}
      chartPeople={chartPeople}
      commissionHref={commissionHref}
      rungs={rungs}
      breaks={breaks}
      roleTitles={roleTitles}
      rolePeople={rolePeople}
      departments={departments}
      canDeleteTitles={canManagePermissions(user)}
      canEdit={canDo(user, 'team', 'edit')}
      canManage={canDo(user, 'team', 'manage')}
      chartOnly={!direct}
    />
  )
}
