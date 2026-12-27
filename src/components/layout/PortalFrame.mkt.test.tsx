import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import { render, screen } from '@testing-library/react'
import type { User } from '@/types'

// 2026-10-23 — Marketing's own view (the Claude Design handoff "HOUZS Marketing Module Setup"): PortalFrame draws
// Marketing's shell for the Principal's Marketing lens and for an account whose template opens Marketing's view — on a
// computer, and since 2026-12-27 on a phone, where it is the Marketing app; HR, Finance and a plain member of staff keep theirs.

const nav = vi.hoisted(() => ({ path: '/marketing', tops: 0 }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('./Sidebar', () => ({ default: () => <aside>sidebar</aside> }))
vi.mock('./TopBar', () => ({ default: () => <div data-testid="topbar" /> }))
vi.mock('./BottomTabBar', () => ({ default: () => <nav data-testid="tabbar" /> }))
vi.mock('./MoreSheet', () => ({ default: () => null }))
vi.mock('@/components/BackToTop', () => ({
  default: function Top() {
    useEffect(() => { nav.tops++ }, [])
    return null
  },
}))
vi.mock('./useViewAsSync', () => ({ useViewAsSync: () => undefined }))
vi.mock('@/lib/page-view', () => ({ logPageView: () => undefined }))
vi.mock('@/lib/selection-store', () => ({ dropSelectionsForPath: () => undefined }))
vi.mock('./FinSwipeBack', () => ({ default: () => null }))
// Lead View's shell loads its faces through next/font, which only Next's compiler can run.
vi.mock('./LeadShell', () => ({ default: () => null }))
vi.mock('./FinScrollMemory', () => ({ default: () => null }))
vi.mock('./RouteFreshener', () => ({ default: () => null }))
vi.mock('./HrSidebar', () => ({ default: () => <aside>hr sidebar</aside> }))
vi.mock('./FinSidebar', () => ({ default: () => <aside>fin sidebar</aside> }))
vi.mock('./HrTopBar', () => ({ default: (p: { viewLabel?: string }) => <div data-testid="hr-topbar">{p.viewLabel}</div> }))
vi.mock('@/components/finv/Toast', () => ({ FinToastHost: () => null }))
vi.mock('@/components/pwa/PortalPushAsk', () => ({ default: () => null }))
// next/font, which only Next's compiler can run.
vi.mock('@/components/mkt/fonts', () => ({
  nunito: { variable: '' }, plex: { variable: '' },
  lookFamily: (f: string) => f,
}))
vi.mock('@/components/mkt/shell/MktShell', () => ({
  default: (p: { initialCollapsed: boolean; initialLook: { size: string }; navUser: User; phone?: boolean; children: React.ReactNode }) => (
    <div data-testid="mkt-shell" data-phone={String(!!p.phone)} data-folded={String(p.initialCollapsed)} data-size={p.initialLook.size} data-tabs={(p.navUser.tabs ?? []).join(' ')}>
      {p.children}
    </div>
  ),
}))

import { useFrame } from '@/components/mkt/frame/Bar'
import PortalFrame from './PortalFrame'

const navData = { revenueSubDepts: [] } as unknown as Parameters<typeof PortalFrame>[0]['navData']
const person = (role: string, tabs?: string[], extra: Partial<User> = {}) =>
  ({ id: 'u', role, name: 'Someone', email: 'x@y', tabs, ...extra }) as unknown as User

beforeEach(() => {
  nav.path = '/marketing'
  nav.tops = 0
})

describe('PortalFrame and Marketing’s view', () => {
  it('draws Marketing’s shell for a template that opens Marketing’s view, with its fold and Appearance', () => {
    render(
      <PortalFrame user={person('staff', ['mkt.overview.view', 'mkt.calendar.view'])} navData={navData} mktNavCollapsed mktLook={{ size: 'L', font: 'Nunito', density: 'compact' }}>
        <span>page</span>
      </PortalFrame>,
    )
    const shell = screen.getByTestId('mkt-shell')
    expect(shell).toHaveAttribute('data-folded', 'true')
    expect(shell).toHaveAttribute('data-size', 'L')
    expect(screen.getByText('page')).toBeInTheDocument()
    expect(screen.queryByText('sidebar')).toBeNull()
    expect(screen.queryByTestId('hr-topbar')).toBeNull()
  })

  it('draws it for the Principal’s Marketing lens, the rows its tabs open', () => {
    const lens = person('marketing', ['mkt.overview.view', 'hr.overview.view'], { lens: 'marketing', actualRole: 'principal' } as Partial<User>)
    render(<PortalFrame user={lens} navData={navData}><span>page</span></PortalFrame>)
    expect(screen.getByTestId('mkt-shell')).toHaveAttribute('data-tabs', 'mkt.overview.view')
  })

  it('is the Marketing app on a phone; without the key nothing of it would open, so the portal’s phone shell stays', () => {
    const may = person('staff', ['mkt.overview.view'], { permissions: ['marketing'] } as Partial<User>)
    const { unmount } = render(<PortalFrame user={may} navData={navData} phone><span>page</span></PortalFrame>)
    expect(screen.getByTestId('mkt-shell')).toHaveAttribute('data-phone', 'true')
    expect(screen.queryByTestId('tabbar')).toBeNull()
    unmount()
    render(<PortalFrame user={person('staff', ['mkt.overview.view'], { permissions: [] } as Partial<User>)} navData={navData} phone><span>page</span></PortalFrame>)
    expect(screen.queryByTestId('mkt-shell')).toBeNull()
    expect(screen.getByTestId('tabbar')).toBeInTheDocument()
  })

  it('never for a plain member of staff, HR or Finance', () => {
    for (const u of [person('staff', ['dept.overview.view']), person('hr', ['mkt.overview.view']), person('finance')]) {
      const { unmount } = render(<PortalFrame user={u} navData={navData}><span>page</span></PortalFrame>)
      expect(screen.queryByTestId('mkt-shell')).toBeNull()
      unmount()
    }
  })
})

// 2026-12-24 — the user, of Performance opened in the Principal's view: "should not be like this in principal view".
// Marketing's tokens live on its shell: on another view's sheet every `--mk-*` is empty, and the page came out bare. It
// was put right page by page before (the Product and Workflow Builders); now the frame does it for all of them.
describe('Marketing’s own page in another view', () => {
  const principal = person('principal', undefined, { permissions: ['view_switch'] } as Partial<User>)
  const views: [string, User, string][] = [
    ['the Principal’s', principal, 'fin sidebar'],
    ['Finance’s', person('finance'), 'fin sidebar'],
    ['HR’s', person('hr'), 'hr sidebar'],
    ['the portal’s own', person('staff', ['dept.overview.view']), 'sidebar'],
  ]
  it.each(views)('%s view keeps its sidebar and draws the page on Marketing’s card, its Appearance as chosen', (_, user, sidebar) => {
    nav.path = '/marketing/performance'
    render(<PortalFrame user={user} navData={navData} mktLook={{ size: 'L', font: 'Nunito', density: 'compact' }}><span>page</span></PortalFrame>)
    expect(screen.getByText(sidebar)).toBeInTheDocument()
    const card = screen.getByRole('main')
    expect(card).toContainElement(screen.getByText('page'))
    expect(card).toHaveAttribute('data-mkt-own')
    expect(card).not.toHaveClass('sheet')
    const ground = card.closest<HTMLElement>('.mkt-shell')
    expect(ground).toHaveAttribute('data-mkt-shell')
    expect(ground?.style.getPropertyValue('--mk-base')).toBe('14.5px')
    expect(ground?.style.fontFamily).toContain('Nunito')
  })

  // 2026-12-27 — the user: "Principal 看 Marketing view 时 … Work List 没有「+」": outside Marketing's own shell no page heard what + makes.
  it('+ makes there what it makes in Marketing’s view, for whoever may open New Task — and for nobody else', () => {
    const Makes = () => <p>{useFrame().make.map(m => m.name).join(', ') || 'nothing'}</p>
    const may = { closed: [], permissions: ['marketing'], actions: { 'marketing.create': 'all' } } as unknown as Partial<User>
    nav.path = '/marketing/projects'
    for (const [user, makes] of [
      [person('principal', ['mkt.projects.view', 'pri.overview.view'], may), 'New Task, New Minutes, New Campaign'],
      [person('hr', ['mkt.projects.view', 'hr.overview.view'], { ...may, lens: 'hr', actualRole: 'principal' } as Partial<User>), 'New Task, New Minutes, New Campaign'],
      [person('staff', ['mkt.projects.view'], { ...may, actions: { 'marketing.view': 'all' } } as unknown as Partial<User>), 'nothing'],
      [person('principal', ['mkt.projects.view'], { ...may, viewingAs: { id: 'x', name: 'Aina' } } as unknown as Partial<User>), 'nothing'],
    ] as const) {
      const { unmount } = render(<PortalFrame user={user} navData={navData}><Makes /></PortalFrame>)
      expect(screen.getByText(makes)).toBeInTheDocument()
      unmount()
    }
  })

  it('leaves every other page on its view’s sheet', () => {
    nav.path = '/claims'
    render(<PortalFrame user={principal} navData={navData}><span>page</span></PortalFrame>)
    expect(screen.getByRole('main')).toHaveClass('sheet')
    expect(document.querySelector('.mkt-shell')).toBeNull()
  })

  it('draws the Pool, Finance’s own page there, on Finance’s sheet in Finance’s view', () => {
    nav.path = '/marketing/pool'
    render(<PortalFrame user={principal} navData={navData}><span>page</span></PortalFrame>)
    const main = screen.getByRole('main')
    expect(main).toHaveClass('sheet', 'fin-sheet')
    expect(main.parentElement).toHaveClass('fin-view')
    expect(main).not.toHaveAttribute('data-mkt-own')
  })

  it('Back to top listens to the page’s scroller again when the card takes the sheet’s place', () => {
    const user = person('staff', ['dept.overview.view'])
    nav.path = '/claims'
    const { rerender } = render(<PortalFrame user={user} navData={navData}><span>page</span></PortalFrame>)
    nav.path = '/marketing/projects'
    rerender(<PortalFrame user={user} navData={navData}><span>page</span></PortalFrame>)
    expect(nav.tops).toBe(2)
  })
})
