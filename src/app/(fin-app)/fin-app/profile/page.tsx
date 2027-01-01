import { requireAuth } from '@/lib/auth'
import { isPrincipalView } from '@/lib/finance-view'
import { loginIsPersonal } from '@/lib/account/personal-login'
import { primedRegistryRows } from '@/lib/dept-registry'
import { readRooms } from '@/lib/rooms/read'
import { appHref } from '@/lib/fin-app/routes'
import { WATCH_IS_SET } from '@/lib/watch/config'
import { finAccountMenu, visibleAccountMenu } from '@/components/layout/fin-nav'
import ProfileScreen from '@/components/fin-app/ProfileScreen'

export const dynamic = 'force-dynamic'

/**
 * `/fin-app/profile` — the Finance app's Profile (2026-10-15, M17): the
 * desktop account menu's rows (`finAccountMenu` — Account for a login of one's
 * own, Admin for whoever opens each page), the rooms counted only for whoever
 * may read them. One's record (name, phone …) changes through Me › Profile,
 * which HR approves (2026-10-17).
 */
export default async function FinAppProfile() {
  const user = await requireAuth()
  const personal = (await loginIsPersonal()) === true
  const groups = visibleAccountMenu(finAccountMenu(), { ...user, personalLogin: personal })
  const admin = groups.find((g) => g.title === 'Admin')?.items ?? []
  const rooms = admin.some((a) => a.key === 'rooms') ? await readRooms() : null
  const departments = primedRegistryRows().length

  // A row's line is only what it counts — never what the page is (DESIGN.md › No descriptions on the page, v4.303).
  const sub: Record<string, string> = {
    depts: `${departments} ${departments === 1 ? 'department' : 'departments'}`,
    ...(rooms?.ok ? { rooms: `${rooms.data.length} ${rooms.data.length === 1 ? 'room' : 'rooms'}` } : {}),
  }

  return (
    <ProfileScreen
      view={isPrincipalView(user) ? 'principal' : 'finance'}
      name={user.name ?? (isPrincipalView(user) ? 'Principal' : 'Finance')}
      email={user.email ?? ''}
      personal={personal}
      admin={admin.map((a) => ({ key: a.key, label: a.label, icon: a.icon, sub: sub[a.key] ?? '', href: appHref(a.key) }))}
      // The views of the one app, for an account that may switch them (as the HR app's More) — never while viewing as a person.
      canSwitch={!!user.canSwitchView && !user.viewingAs}
      // This phone's notifications (2026-10-17 — the Principal's own view lands here now, not on the portal's phone face).
      push={!user.viewingAs}
      // The outage alerts (2027-01-01): offered to the Principal and Ultimate full access; whose phone really rings is accepted on the watch's own page.
      watch={WATCH_IS_SET && !!user.canSwitchView && !user.viewingAs}
      // Me (2026-10-17): one's own punch, leave and payslips — a login a People record can name, never while viewing as a person.
      me={personal && !user.viewingAs}
      itSupport={!user.viewingAs}
    />
  )
}
