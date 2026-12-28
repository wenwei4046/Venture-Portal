import type { Viewport } from 'next'
import { cookies, headers } from 'next/headers'
import { getUser } from '@/lib/auth'
import PortalFrame from '@/components/layout/PortalFrame'
import ToLogin from '@/components/layout/ToLogin'
import { emptyNavData, readsDeptStatements, revenueNavData, type NavData } from '@/components/layout/nav-config'
import { canAccessRevenue } from '@/lib/roles'
import { primedRegistryRows } from '@/lib/dept-registry'
import { statementDepts } from '@/lib/dept-statements'
import { HR_NAV_COOKIE, REVENUE_SUB_COOKIE, isHrView } from '@/lib/hr-view'
import { isFinanceShell } from '@/lib/finance-view'
import { listSubDepartments } from './revenue/_lib/sub-departments'
import { redirect } from 'next/navigation'
import { isPhone, opensFinApp, opensHrAppOnPhone, opensMktApp, wearsMktShell } from '@/lib/one-app'
import { loginIsPersonal } from '@/lib/account/personal-login'
import { startRead } from '@/lib/start-read'
import { MKT_APP_COOKIE, MKT_LOOK_COOKIE, MKT_NAV_COOKIE, isMarketingView } from '@/lib/marketing-view'
import { lookFromCookie } from '@/lib/marketing/look'
import { readOwnName } from '@/lib/marketing/own-name'

/** The ground of Marketing's look as a phone's own bar takes it: `--mv-ground` (globals.css; layout.test.tsx holds the two together). */
const MKT_GROUND = '#efe8de'
/** Over the Marketing app the phone's bar is its page's from the first byte (2026-12-27): until the script ran it stood in the root's
 * sand, near black on a phone in the dark. Each screen then paints its own (components/pwa/status-bar.ts). Told by a cookie the app
 * leaves on the phone, never by the account: Next asks for this with every page it fetches ahead, up to its skeleton too, and the
 * account's seven reads came with each. */
export async function generateViewport(): Promise<Viewport> {
  return isPhone((await headers()).get('user-agent')) && (await cookies()).get(MKT_APP_COOKIE)?.value === '1' ? { themeColor: MKT_GROUND } : {}
}

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const user = await getUser()
  // Nothing of the portal is drawn; each page and each action asks for itself as before (requireAuth).
  if (!user) return <ToLogin />
  if (user.role === 'revenue_member') redirect('/member')
  const phone = isPhone((await headers()).get('user-agent'))
  // Marketing's view on a phone is the Marketing app: these very pages in the app's frame (2026-12-27, PortalFrame › MktShell),
  // so every address opens there as it does on a computer. Asked first: Marketing's shell wins on a computer.
  const mktApp = phone && opensMktApp(user)
  // One app (2026-10-11, lib/one-app.ts): on a phone, HR's view IS the HR app — its other pages are the computer's.
  if (opensHrAppOnPhone(user) && phone && !mktApp) redirect('/hr-app')
  // …and Finance's view IS the Finance app (2026-10-16): every page of it is an app screen now (the user: 我不要再用那种
  // portal 的手机版了). A statement's print stands outside the portal — (paper) — and the files are route handlers.
  // The Principal's own view opens it too (2026-10-17), with its Approvals tab.
  if (opensFinApp(user) && phone && !mktApp) redirect('/fin-app')
  const jar = await cookies()
  // Admin › Change password is a personal login's own (2026-10-12): asked beside the nav's rows.
  const personal = startRead(loginIsPersonal())
  // Marketing's menu calls them what they want to be called (2026-12-28), from the first byte.
  const own = wearsMktShell(user, phone) ? startRead(readOwnName()) : null

  // Almost all of the nav is a constant, but the Revenue group lists the
  // Revenue Department's sub-departments — Fair today, more when they are
  // created — so those rows have to be read per request. Only for the two
  // roles that can see the group; nobody else pays for the query.
  let navData: NavData = emptyNavData
  if (canAccessRevenue(user)) {
    const subs = await listSubDepartments()
    // Comm Cal / Sales Groups / Rules open the sub-department last picked on a
    // Revenue page's switcher (2026-10-10) — else the home one, the oldest —
    // of those the viewer reaches on that page (2026-10-16).
    navData = { ...navData, ...revenueNavData(subs, user.reach, jar.get(REVENUE_SUB_COOKIE)?.value) }
  }
  // Dept Pool lists each department for whoever reads them all (2026-10-09);
  // the ones added since — IT, Revenue Department — come from the registry
  // this request has already primed (signing in builds the server client),
  // so no read is made for them here.
  if (readsDeptStatements(user)) {
    navData = { ...navData, deptPoolDepts: statementDepts(primedRegistryRows()) }
  }
  const personalLogin = await personal
  const called = (await own)?.preferred
  // Marketing's shell (2026-10-23) keeps its own fold and Appearance — the Appearance on its pages in any view.
  const mkt = isMarketingView(user)

  return (
    <PortalFrame
      user={personalLogin || called ? { ...user, ...(personalLogin ? { personalLogin } : {}), ...(called ? { called } : {}) } : user}
      navData={navData}
      // HR's sidebar and Finance's (2026-10-14; the Principal's own view's since 2026-10-17) fold alike, on the one cookie.
      hrNavCollapsed={(isHrView(user.role) || isFinanceShell(user)) && jar.get(HR_NAV_COOKIE)?.value === 'collapsed'}
      mktNavCollapsed={mkt && jar.get(MKT_NAV_COOKIE)?.value === 'collapsed'}
      mktLook={lookFromCookie(jar.get(MKT_LOOK_COOKIE)?.value)}
      phone={phone}
      wrote={!!(await headers()).get('next-action')}
    >
      {children}
    </PortalFrame>
  )
}
