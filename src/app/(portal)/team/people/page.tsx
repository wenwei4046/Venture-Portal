import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { requirePermission, requirePage } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { can } from '@/lib/permissions'
import { hasTab } from '@/lib/page-tabs'
import { readsStaffTable } from '@/lib/team-directory'
import { loadPermissionsData, type PermissionsData } from '../_lib/permission-templates'
import { personRow, readDirectoryRoster, readRoster, untypedRows, type RosterRow } from './_lib/roster-read'
import type { PersonRow, AccountRow } from './_components/PeopleDirectory'
import type { InviteCandidate, PendingInvite } from './_components/InviteDialog'
import PeopleManagement from './_components/PeopleManagement'
import { fullAccessHeld, fullAccessTemplate, pendingLogins } from '@/lib/invite'
import { officeToday } from '@/lib/office-time'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Nothing to draw a template from: the directory's readers never see the Permissions tab. */
const NO_PERMISSIONS: PermissionsData = { functions: [], cellKeys: [], templates: [], titles: [], logins: [] }

/**
 * People Management — the roster, and a tab over, the permission templates
 * (2026-10-08, the Claude Design handoff: Permissions merged in from its own
 * page; Invite user became a drawer here).
 *
 * The staff table is the master list of people (settled with the user on
 * 2026-09-01), so this page leads with it. Login accounts hang off a person by
 * `user_id`; today not one of the four accounts is attached to anybody, so any
 * account still standing on its own is listed underneath rather than hidden —
 * an unattached account is exactly the thing somebody needs to see and fix.
 */
export default async function PeopleManagementPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string; invite?: string }>
}) {
  await requirePage('/team/people')
  // The roster's own key — or Team · View without the Salary tick, which reads
  // it through the directory instead of the table (2026-10-10, PR4b).
  const user = await requirePermission('team', 'team_directory')
  const supabase = await createClient()
  const params = await searchParams
  if (!readsStaffTable(user)) return <DirectoryPeople supabase={supabase} user={user} />
  const canInvite = canDo(user, 'accounts', 'create') && hasTab(user.tabs, 'hr.permissions', 'create')

  const [{ staff, rungs, rankByStaff, privateFields }, { data: accounts }, permissions, invites] = await Promise.all([
    readRoster(supabase, user),
    supabase.from('users').select('id, name, email, role, is_active').order('name'),
    // The Permissions tab and the invite drawer read the same templates.
    loadPermissionsData(supabase as unknown as SupabaseClient),
    // Whose invite link is not used yet (2026-10-16) — Supabase Auth's to say,
    // so a function of its own, and only for whoever may invite them again.
    // Not fatal either: without it every login reads as before.
    canInvite
      ? (supabase as unknown as SupabaseClient).rpc('account_invite_states').then(
          r => r.data,
          () => null,
        )
      : Promise.resolve(null),
  ])
  const pending = pendingLogins(invites)

  void supabase.rpc('log_data_access', {
    p_resource_type: 'hr_staff_costs',
    p_action: 'view',
    p_metadata: { staff_count: staff?.length ?? 0 },
  })

  // A full-access title (a Principal-kind template, or one that manages permissions) is given a login only by
  // whoever manages permissions (2026-10-20): for anybody else such a person is not offered, and says why.
  const managesPermissions = canDo(user, 'accounts', 'manage')
  const fullAccess = new Map(
    permissions.templates.filter(t => fullAccessTemplate(t.baseRole, !!t.grants.accounts?.manage)).map(t => [t.id, t.name]),
  )
  const heldFrom = (title: { name: string; template_id: string | null } | null): string | null => {
    const template = !managesPermissions && title?.template_id ? fullAccess.get(title.template_id) : undefined
    return template ? fullAccessHeld(title?.name, template) : null
  }
  const inviteHeld: Record<string, string> = {}
  const today = officeToday()

  const rows: PersonRow[] = untypedRows<RosterRow>(staff).map(r => {
    const held = canInvite ? heldFrom(r.titles) : null
    if (held) inviteHeld[r.id] = held
    return {
      ...personRow(r, rungs, rankByStaff.get(r.id) ?? null, privateFields.get(r.id), today),
      invitePending: !!r.user_id && pending.has(r.user_id),
      ...(held ? { inviteHeld: held } : {}),
    }
  })

  const attached = new Set(rows.map(r => r.accountEmail).filter(Boolean))
  const unattached: AccountRow[] = (accounts ?? [])
    .filter(a => !attached.has(a.email))
    .map(a => ({
      id: a.id,
      name: a.name,
      email: a.email,
      role: a.role,
      isActive: a.is_active,
    }))

  // Who the invite drawer may pick: active, on the roster, no login yet — with
  // the facts it shows read-only (their title, its rung and template, and who
  // they report to), all from the rows above.
  const staffRows = (staff ?? []) as unknown as Array<{
    id: string; employee_name: string; employee_code: string | null; user_id: string | null; status: string | null
    reports_to: string | null; titles: { name: string; level_id: string | null; template_id: string | null } | null
    departments: { name: string } | null; users: { email: string } | null
  }>
  const byId = new Map(staffRows.map(s => [s.id, s]))
  const candidates: InviteCandidate[] = staffRows
    .filter(s => s.status !== 'inactive' && !s.user_id && !inviteHeld[s.id])
    .map(s => {
      const manager = s.reports_to ? byId.get(s.reports_to) : undefined
      const rung = s.titles?.level_id ? rungs.get(s.titles.level_id) : undefined
      return {
        staffId: s.id,
        name: s.employee_name,
        code: s.employee_code,
        department: s.departments?.name ?? null,
        title: s.titles?.name ?? null,
        levelRank: rung?.rank ?? null,
        templateId: s.titles?.template_id ?? null,
        reportsTo: manager ? [manager.employee_name, manager.titles?.name].filter(Boolean).join(' · ') : null,
      }
    })

  // …and who may be invited again: a link sent and never used (2026-10-16).
  const pendingInvites: PendingInvite[] = staffRows
    .filter(s => s.status !== 'inactive' && s.user_id && pending.has(s.user_id) && s.users?.email && !inviteHeld[s.id])
    .map(s => ({ staffId: s.id, name: s.employee_name, email: s.users!.email, templateId: s.titles?.template_id ?? null }))

  const invite = params.invite
    ? { staffId: params.invite && UUID.test(params.invite) ? params.invite : null }
    : null

  return (
    <PeopleManagement
      people={rows}
      unattachedAccounts={unattached}
      canSeeActivity={can(user, 'audit_log')}
      permissions={permissions}
      // Changing them and inviting are HR view › Permissions' Edit and Create too (8b), on top of the actions;
      // reading the templates stays with the roster's readers, as before.
      showPermissions
      canManagePermissions={canDo(user, 'accounts', 'manage') && hasTab(user.tabs, 'hr.permissions', 'edit')}
      canSeeHistory={can(user, 'permissions_manage', 'audit_log')}
      canInvite={canInvite}
      canAddPeople={canDo(user, 'team', 'create')}
      candidates={candidates}
      pendingInvites={pendingInvites}
      inviteHeld={inviteHeld}
      initialTemplateId={params.template && UUID.test(params.template) ? params.template : null}
      initialInvite={invite}
    />
  )
}

/**
 * The roster for a Team · View holder who does not read the staff table — the
 * Executive office (everybody), a Department head (their department): the
 * directory's rows (lib/team-directory.ts), no unattached logins, no Rank
 * column (the commission positions answer to Revenue), no Permissions tab.
 * Nothing here writes: Team · Create / Edit still need the `team` key.
 */
async function DirectoryPeople({
  supabase,
  user,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>
  user: Awaited<ReturnType<typeof requirePermission>>
}) {
  const { directory, rungs } = await readDirectoryRoster(supabase, user)
  const today = officeToday()
  void supabase.rpc('log_data_access', {
    p_resource_type: 'hr_staff_costs',
    p_action: 'view',
    p_metadata: { staff_count: directory.length, via: 'team_directory' },
  })
  return (
    <PeopleManagement
      people={directory.map(r => personRow(r, rungs, null, r, today))}
      unattachedAccounts={[]}
      canSeeActivity={can(user, 'audit_log')}
      permissions={NO_PERMISSIONS}
      showPermissions={false}
      canManagePermissions={false}
      canSeeHistory={false}
      canInvite={false}
      canAddPeople={false}
      candidates={[]}
      pendingInvites={[]}
      inviteHeld={{}}
      initialTemplateId={null}
      initialInvite={null}
    />
  )
}
