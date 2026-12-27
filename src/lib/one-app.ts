import { isHrView } from '@/lib/hr-view'
import { isFinanceShell, type ShellViewer } from '@/lib/finance-view'
import { isMarketingView } from '@/lib/marketing-view'
import { can, type PermissionHolder } from '@/lib/permissions'
import type { ActionHolder } from '@/lib/permission-actions'
import { overviewFor } from '@/lib/surfaces'
import { lensOverview, type MaskableUser } from '@/lib/view-as'
import type { OpenTarget } from '@/lib/push/notices'
import { talkHref, talkPage } from '@/lib/marketing/talk'

/**
 * ONE app for everybody (2026-10-11 — the user: "他们都是一个 app … 我要的就是
 * portal app"): the portal, the Revenue app and the HR app are faces of the same
 * install (public/manifest.webmanifest, start_url `/`). Which face opens:
 * - a Revenue member: the Revenue app (`/member`), on every screen;
 * - HR's view on a PHONE: the HR app (`/hr-app`). The portal's other HR pages
 *   (Payroll, People, Director Salary, the Revenue Department …) are for the
 *   computer — the user: "这些页面只在电脑用";
 * - Finance's view on a PHONE (2026-10-16): the Finance app (`/fin-app`) —
 *   every Finance page is an app screen, the user: "我不要再用那种 portal 的
 *   手机版了，把它全部转成 native app";
 * - the Principal's own view on a PHONE (2026-10-17): the Finance app too, with
 *   an Approvals tab of its own — the user: "the mobile use the same view with
 *   finance app … just add on then tab for approval tab";
 * - Marketing's view on a PHONE (2026-11-28): the Marketing app — since
 *   2026-12-27 Marketing's own pages, at their own addresses, in the app's
 *   frame (components/mkt/shell/MktShell.tsx; `/mkt-app` until then);
 * - Lead View on a PHONE (2026-11-28, the Claude Design handoff
 *   `docs/design_handoff_lead_view_phone`): Lead View's phone face
 *   (`/lead-app`) — for whoever Lead View is home to (no Overview, Lead View
 *   held: the dashboard's own rule), and for anybody opening a Lead View page;
 * - everybody else: the portal.
 * A view switcher moves the Principal between them all (setViewAs).
 */

/** A phone — not a tablet, not a computer — by its browser's own words. */
export function isPhone(userAgent: string | null | undefined): boolean {
  if (!userAgent || /iPad|Tablet/i.test(userAgent)) return false
  return /iPhone|iPod|Windows Phone/i.test(userAgent) || (/Android/i.test(userAgent) && /Mobile/i.test(userAgent))
}

/** Somebody the HR app opens for: a holder of one of HR's own areas (Hiring, Documentation, member requests). */
export function opensHrApp(user: PermissionHolder | null | undefined): boolean {
  return can(user, 'hiring', 'documentation', 'member_requests_manage')
}

/**
 * Does the app open as the HR app for them on a phone: HR's view (or an account
 * wholly on its title's template) with a part of the HR app open to them. Without
 * one, the portal stays — the HR app would have nothing to show and send them back.
 */
export function opensHrAppOnPhone(user: (PermissionHolder & { role: string }) | null | undefined): boolean {
  return !!user && (isHrView(user.role) || user.role === 'staff') && opensHrApp(user)
}

/**
 * Somebody the Finance app (`/fin-app`, 2026-10-15 — the Finance revamp v2's
 * phone) opens for: whoever wears Finance's shell — the finance kind, the
 * Principal's Finance lens, and the Principal's own view (2026-10-17,
 * `isFinanceShell`). Its screens each ask the page they stand for, as the
 * portal's would.
 */
export function opensFinApp(user: ShellViewer): boolean {
  return isFinanceShell(user)
}

type LeadViewer = PermissionHolder & ActionHolder & { role: string; actualRole?: string; viewingAs?: { id: string; name: string } }

/**
 * Is Lead View their home, so that a phone opens on Lead View's phone face (`/lead-app`, 2026-11-28): no Overview to
 * open (the account's lens's, else its own cells') and Lead View held — the dashboard's own rule, which sends the same
 * account to `/leads` on a computer.
 */
export function opensLeadAppOnPhone(user: LeadViewer | null | undefined): boolean {
  if (!user || !can(user, 'leads')) return false
  return (lensOverview(user as MaskableUser) ?? overviewFor(user)) === 'none'
}

/**
 * Somebody the Marketing app (2026-11-28) opens for on a phone: whoever wears Marketing's view — the Principal's
 * Marketing lens, or an account on a template whose tabs open it (`isMarketingView`) — and holds Marketing, which its
 * every part asks. Their computer wears Marketing's own shell, so their phone is Marketing's app: asked before the HR
 * app's, which an account on a template could pass as well.
 */
export function opensMktApp(user: (PermissionHolder & { role: string; tabs?: readonly string[] }) | null | undefined): boolean {
  return !!user && isMarketingView(user) && can(user, 'marketing')
}

/** Marketing's shell stands round their pages: its view on a computer, the Marketing app on a phone. */
export function wearsMktShell(user: (PermissionHolder & { role: string; tabs?: readonly string[] }) | null | undefined, phone: boolean): boolean {
  return isMarketingView(user) && (!phone || opensMktApp(user))
}

/**
 * Where the one app's start (`/`, app/page.tsx) sends somebody: the Revenue app, the Marketing app, the HR app, the
 * Finance app or Lead View's phone face on a phone, else the portal. A tapped notice about one's own request (2026-10-17,
 * `open=me:<id>`) goes on to Me in that face — the Marketing app's and the HR app's Me, the Finance app's Profile (Me's
 * card) or the portal's top bar (its panel); the Revenue app has no Me.
 */
export function startPlace(user: (LeadViewer & { tabs?: readonly string[] }) | null | undefined, phone: boolean, meRequest: string | null = null): string {
  if (user?.role === 'revenue_member') return '/member'
  const me = meRequest ? `?open=me:${encodeURIComponent(meRequest)}` : ''
  if (phone && opensMktApp(user)) return `/marketing${me}`
  if (phone && opensHrAppOnPhone(user)) return `/hr-app${me}`
  if (phone && opensFinApp(user)) return me ? `/fin-app/profile${me}` : '/fin-app'
  // Lead View's phone face has no Me yet (it comes with its Profile's punch card): a notice about one's own request
  // keeps the portal's, which opens it.
  if (phone && !me && opensLeadAppOnPhone(user)) return '/lead-app'
  return `/dashboard${me}`
}

/**
 * A tapped Marketing push (2026-11-28 — `pushUrl`, lib/push/notices.ts): a task (`open=mkt:<id or Track ID>`) or a
 * payment request (`open=claim:<id>`) opens on its page — on a phone in Marketing's view in the Marketing app, which is
 * those pages; the HR app and the Finance app send their own on. A comment (2026-12-27): the page it stands on — a campaign
 * and minutes have their own — with its conversation (`talk`) open.
 */
export function mktOpenPlace(target: { k: 'mkt' | 'claim'; id: string; talk?: string | null }): string {
  if (target.k === 'claim') return `/claims?open=${encodeURIComponent(target.id)}`
  return target.talk ? talkHref(target.id, target.talk) : talkPage(target.id)
}

/** Where `/mkt-app` leads, the Marketing app's one address until 2026-12-27: the page what it was opened with has now. */
export function mktAppPlace(user: (PermissionHolder & { role: string; tabs?: readonly string[] }) | null | undefined, target: OpenTarget | null, talk: string | null = null): string {
  if (!opensMktApp(user)) return '/dashboard'
  if (target?.k === 'task' || target?.k === 'mkt') return mktOpenPlace({ k: 'mkt', id: target.id, talk })
  if (target?.k === 'claim') return mktOpenPlace({ k: 'claim', id: target.id })
  return target?.k === 'me' ? `/marketing?open=me:${encodeURIComponent(target.id)}` : '/marketing'
}

/** The desktop view in which a request was written; context only, never permission. */
export function itSupportApp(user: ShellViewer): 'hr' | 'finance' | 'portal' {
  return user?.role === 'hr' ? 'hr' : user?.role === 'finance' ? 'finance' : 'portal'
}

/** A support notice opens its request in the current face of the one app, including Finance's 'hr' push subscription. */
export function itSupportPlace(user: (PermissionHolder & { role: string }) | null | undefined, phone: boolean, request: string): string {
  const id = encodeURIComponent(request)
  if (user?.role === 'revenue_member') return `/member?page=account&view=it&it=${id}`
  if (phone && opensHrAppOnPhone(user)) return `/hr-app?open=it:${id}`
  if (phone && opensFinApp(user)) return `/fin-app/it-support?it=${id}`
  return `/it-support?it=${id}`
}
