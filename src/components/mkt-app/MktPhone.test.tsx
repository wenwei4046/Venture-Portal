import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { User } from '@/types'
import { DEFAULT_LOOK, type Look } from '@/lib/marketing/look'
import type { MktShellData } from '@/lib/marketing/shell'
import type { AppToday } from './app'

// 2026-12-27 — Marketing View v2, note 18: Marketing's shell on a phone is the Marketing app. Its pages at their own addresses, the
// five tabs in the menu's place, Me and the punch, and a way back that goes along what was opened. How the way itself goes is
// lib/mkt-app/way.test.ts's.

const nav = vi.hoisted(() => ({ path: '/marketing', q: '', prefetch: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.q), useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: nav.prefetch, refresh: vi.fn() }),
}))
vi.mock('@/components/mkt/fonts', () => ({ nunito: { variable: '' }, plex: { variable: '' }, lookFamily: (f: string) => f }))
const shell = vi.hoisted(() => ({ data: null as unknown }))
vi.mock('@/components/mkt/shell/useMktShell', () => ({ useMktShell: () => shell.data, countAgain: vi.fn(), readMktNotices: async () => [], readQuoteStates: async () => ({}) }))
vi.mock('@/lib/push/actions', () => ({ readNotices: vi.fn(async () => ({ ok: true })), reportPushTrouble: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => ({ writeMktTalk: vi.fn(async () => ({ ok: true, talk: null })) }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: async () => ({ data: null, error: null }) }) }))
vi.mock('@/components/layout/MemoBell', () => ({ useMemoBell: () => ({ count: 2, fresh: [], open: vi.fn(), word: 'Memos', drawer: null }) }))
vi.mock('@/components/me/MeDesktop', () => ({ MePanel: () => null }))
vi.mock('@/components/mkt/buddy/BuddyHost', () => ({ default: (p: { page?: { indoors: boolean } }) => <i data-testid="buddies" data-in={String(!!p.page?.indoors)} /> }))
vi.mock('@/components/mkt/buddy/store', () => ({ useBuddies: () => ({ set: { on: true, who: ['tiger'] } }) }))
vi.mock('@/components/layout/AccountMenu', () => ({
  ChangePasswordDialog: (p: { open: boolean }) => (p.open ? <div role="dialog" aria-label="Change password" /> : null),
  RequestEmailDialog: () => null, SignOutDialog: (p: { open: boolean }) => (p.open ? <div role="dialog" aria-label="Sign out?" /> : null),
}))
vi.mock('@/components/layout/view-as-actions', () => ({ setViewAs: vi.fn() }))
vi.mock('@/components/layout/ViewAsPersonPicker', () => ({ default: () => null }))
vi.mock('@/components/layout/ViewingAsBanner', () => ({ default: ({ name }: { name: string }) => <p>Viewing as {name}</p> }))
vi.mock('@/components/layout/RouteFreshener', () => ({ default: () => null }))
vi.mock('@/components/mkt/campaign/NewCampaign', () => ({ default: () => null }))
vi.mock('@/components/mkt/newtask/NewTaskHost', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</>, useNewTask: () => vi.fn() }))
vi.mock('@/components/pwa/PortalPushAsk', () => ({ default: () => <i data-testid="ask" /> }))
vi.mock('@/components/pwa/push-client', () => ({ pushState: async () => 'off', turnPushOn: vi.fn(async () => ({ state: 'on' })), turnPushOff: vi.fn(async () => ({ state: 'off' })), popUpNeedsTurningOn: () => false }))
vi.mock('@/components/pwa/portal-push', () => ({ PORTAL_PUSH_APP: 'portal', savePushFromBrowser: vi.fn(), removePushFromBrowser: vi.fn() }))
const chats = vi.hoisted(() => ({ list: null as unknown }))
vi.mock('@/lib/marketing/chat-read', () => ({ readChatListNow: async () => chats.list }))
const me = vi.hoisted(() => ({ today: null as unknown, opened: null as null | { open: boolean; punch: string | null; backLabel: string } }))
vi.mock('./AppMe', async () => {
  const { useEffect } = await import('react')
  return {
    default: function AppMe(p: { open: boolean; punch: string | null; backLabel: string; onToday: (n: unknown) => void }) {
      me.opened = { open: p.open, punch: p.punch, backLabel: p.backLabel }
      useEffect(() => p.onToday(me.today), [p.onToday]) // eslint-disable-line react-hooks/exhaustive-deps -- once
      return p.open ? <div role="dialog" aria-label="Me" /> : null
    },
  }
})
const way = vi.hoisted(() => ({ under: vi.fn((): string | null => null), back: vi.fn(() => true), backTo: vi.fn((_: (href: string) => boolean) => false), swap: vi.fn() }))
vi.mock('./useWay', () => ({ useWay: () => way }))

import MktShell from '@/components/mkt/shell/MktShell'
import MvPage from '@/components/mkt/frame/Page'
import { pressFor } from '@/test/on-its-way'
import More from './More'

const TABS = ['mkt.overview.view', 'mkt.calendar.view', 'mkt.projects.view', 'mkt.my_claims.view']
const rachel = (over: Partial<User> = {}) =>
  ({
    id: 'sr', role: 'staff', name: 'RACHEL TAN', permissions: ['marketing'], closed: [], tabs: TABS, personalLogin: true,
    actions: { 'marketing.view': 'all', 'marketing.create': 'all', 'marketing.edit': 'all' }, ...over,
  }) as unknown as User
const boss = () => rachel({ tabs: [...TABS, 'mkt.tracking.view', 'mkt.claims_approve.view'], actions: { 'marketing.view': 'all', 'marketing.create': 'all', 'marketing.edit': 'all', 'marketing.manage': 'all' } } as Partial<User>)
const DATA: MktShellData = {
  today: '2026-12-27', me: { id: 's1', full: 'RACHEL TAN', first: 'RACHEL', title: 'MARKETING EXECUTIVE', team: 'content', role: null, color: null }, subs: [],
  counts: { myspace: 3, calendar: 1, projects: 0, tracking: 0, claims: 2, product: 0 }, notices: 0,
}
const LATE: AppToday = { word: 'Clock in', line: 'Not in yet · started 09:00', punch: 'in', late: true, photo: null }
const draw = async (href = '/marketing', { user = rachel(), look = DEFAULT_LOOK, page = <MvPage title="Page"><p>its page</p></MvPage> }: { user?: User; look?: Look; page?: React.ReactNode } = {}) => {
  [nav.path, nav.q = ''] = href.split('?')
  const out = render(<MktShell user={user} navUser={user} initialCollapsed={false} initialLook={look} phone>{page}</MktShell>)
  await act(async () => {})
  return out
}
const tabs = () => document.querySelector<HTMLElement>('[data-mkt-tabs]')!
const tab = (name: RegExp) => within(tabs()).getByRole('link', { name })
const lit = () => tabs().querySelector('[data-on]')?.textContent?.replace(/\d+$/, '') ?? null

beforeEach(() => {
  shell.data = DATA
  me.today = LATE
  chats.list = { me: 's1', reviewer: false, lobby: { last: null, unread: true }, dms: [{ staff: 'a', first: 'Aina', title: null, avatarPath: null, last: null, unread: true }] }
  way.under.mockReturnValue(null)
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('the five tabs', () => {
  it('stand in the menu’s place, + in their middle, each with what waits there', async () => {
    await draw()
    expect(screen.queryByRole('complementary', { name: 'Menu' })).toBeNull()
    expect([...tabs().children].map(x => x.getAttribute('aria-label') ?? x.querySelector('span')?.textContent)).toEqual(['Tasks', 'Projects', 'New', 'Space', 'More'])
    expect(tab(/^Tasks/)).toHaveAttribute('href', '/marketing')
    expect(within(tabs()).getByLabelText('3 to accept')).toHaveTextContent('3')
    // One chat and the lobby have something new.
    expect(within(tabs()).getByLabelText('2 unread')).toHaveTextContent('2')
    fireEvent.click(within(tabs()).getByRole('button', { name: 'New' }))
    expect(within(screen.getByRole('menu', { name: 'New' })).getAllByRole('menuitem').map(x => x.textContent)).toEqual(expect.arrayContaining(['New Task', 'New Campaign']))
  })

  it('the address says which is on; under a page opened over them they are away', async () => {
    const at: [string, string | null][] = [['/marketing', 'Tasks'], ['/marketing?home=1', 'Space'], ['/marketing/projects', 'Projects'], ['/marketing/more', 'More'], ['/marketing/projects/TSK-CAR-2612-014', null], ['/claims', null], ['/it-support', null]]
    for (const [href, on] of at) {
      const { unmount } = await draw(href)
      expect([href, lit()]).toEqual([href, on])
      expect(tabs().dataset.mktTabs).toBe(on ? 'on' : 'off')
      expect(tabs().hasAttribute('inert')).toBe(!on)
      unmount()
    }
  })

  it('+ is for whoever may make something; while they stand it is theirs alone, over them the bar’s', async () => {
    await draw('/marketing')
    expect(screen.getAllByRole('button', { name: 'New' })).toHaveLength(1)
    cleanup()
    await draw('/marketing/projects/TSK-CAR-2612-014')
    const bar = screen.getByRole('banner')
    expect(within(bar).getByRole('button', { name: 'New' })).toBeInTheDocument()
    cleanup()
    await draw('/marketing', { user: rachel({ actions: { 'marketing.view': 'all' } } as Partial<User>) })
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
  })

  it('from Tasks to another is a step; from one to another it takes its place; back to Tasks goes back where Tasks lies under', async () => {
    const stay = vi.fn((e: Event) => e.preventDefault())
    // The router's own part is not here: what is not taken over is a link's own step.
    document.addEventListener('click', stay)
    await draw('/marketing')
    fireEvent.click(tab(/^Projects/))
    expect([way.swap.mock.calls, way.back.mock.calls]).toEqual([[], []])
    expect(lit()).toBe('Projects')
    cleanup()
    await draw('/marketing/projects')
    fireEvent.click(tab(/^Space/))
    expect(way.swap).toHaveBeenLastCalledWith('/marketing?home=1')
    // The nearest Tasks on the way one came, however far down: Space, then somebody's home, lay over it.
    way.backTo.mockReturnValueOnce(true)
    fireEvent.click(tab(/^Tasks/))
    const [is] = way.backTo.mock.calls[0]
    expect(['/marketing', '/marketing?open=me:r1', '/marketing?home=1', '/marketing?visit=aina', '/marketing/projects', ''].map(is)).toEqual([true, true, false, false, false, false])
    expect(way.swap).toHaveBeenCalledOnce()
    fireEvent.click(tab(/^Tasks/))
    expect(way.swap).toHaveBeenLastCalledWith('/marketing')
    document.removeEventListener('click', stay)
  })
})

// 27 Dec 2026 — the other tabs' pages were fetched ahead as the app opened and again after every write, whole, the account read for each.
// What is pressed for stands there at once without it.
describe('the page that was pressed for', () => {
  const coming = () => document.querySelector<HTMLElement>('[data-mv-coming]')
  it('a tab’s stands with the press, the tabs over it; no page is fetched ahead for it, as the app opens or later', async () => {
    vi.useFakeTimers()
    await draw('/marketing')
    await act(async () => { vi.advanceTimersByTime(30_000) })
    vi.useRealTimers()
    expect(nav.prefetch).not.toHaveBeenCalled()
    const come = pressFor('/marketing/projects', 'replace')
    expect(within(coming()!).getByRole('heading', { level: 1 })).toHaveTextContent('Work List')
    expect([tabs().dataset.mktTabs, tabs().querySelector('[aria-current]')?.textContent]).toEqual(['on', 'Projects'])
    await come()
    expect(coming()).toBeNull()
    const space = pressFor('/marketing?home=1', 'replace')
    expect(coming()).not.toBeNull()
    await space()
  })

  // The review of #1389: nothing is in the history yet while it is on its way, and ‹ led a page too far back.
  it('called off before it is here — its ‹, or the tab one is on — one is where one was', async () => {
    way.under.mockReturnValue('/marketing')
    await draw('/marketing/projects?who=me')
    const task = pressFor('/marketing/projects/TSK-CAR-2612-014')
    fireEvent.click(within(coming()!).getByRole('link', { name: /^Back/ }))
    expect([way.back.mock.calls, way.swap.mock.calls]).toEqual([[], [['/marketing/projects?who=me']]])
    await task()
    const space = pressFor('/marketing?home=1', 'replace')
    fireEvent.click(tab(/^Space/))
    fireEvent.click(tab(/^Projects/))
    expect(way.swap.mock.lastCall).toEqual(['/marketing/projects?who=me'])
    await space()
    expect(lit()).toBe('Projects')
  })

  it('a page opened from More has its ‹ at once and the tabs step aside; More itself is all there', async () => {
    await draw('/marketing/more', { page: <More /> })
    const come = pressFor('/marketing/calendar')
    expect(within(coming()!).getByRole('link', { name: 'Back to More' })).toBeInTheDocument()
    expect(tabs()).toHaveAttribute('inert')
    await come()
    cleanup()
    await draw('/marketing')
    const more = pressFor('/marketing/more', 'replace')
    expect(within(coming()!).getByRole('navigation', { name: 'Pages' })).toBeInTheDocument()
    await more()
  })

  it('this phone remembers which app stands on it, for the next page’s first byte', async () => {
    const { unmount } = await draw('/marketing')
    expect(document.cookie).toContain('vp-mkt-app=1')
    unmount()
    expect(document.cookie).not.toContain('vp-mkt-app=1')
  })
})

describe('the way back', () => {
  const task = <MvPage title="Task" back={{ href: '/marketing/projects', label: 'Work List' }}><p>a task</p></MvPage>
  it('‹ goes to the page it was opened from, else to the one it names', async () => {
    await draw('/marketing/projects/TSK-CAR-2612-014', { page: task })
    fireEvent.click(screen.getByRole('link', { name: 'Back to Work List' }))
    expect(way.swap).toHaveBeenCalledWith('/marketing/projects')
    way.under.mockReturnValue('/marketing/calendar')
    fireEvent.click(screen.getByRole('link', { name: 'Back to Work List' }))
    expect(way.back).toHaveBeenCalledOnce()
  })
  it('a page with no way back of its own leads to More', async () => {
    await draw('/marketing/tracking')
    fireEvent.click(screen.getByRole('link', { name: 'Back to More' }))
    expect(way.swap).toHaveBeenCalledWith('/marketing/more')
  })
  // 27 Dec 2026, the review of PR 15: the page's own step put its parent on top, and ‹ went round for ever.
  it('up to a place of the same page: that takes this one’s place, unless it is what lies under it', async () => {
    const go = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    const page = <MvPage title="Reels video" back={{ href: '/marketing/workflows', label: 'Workflows', go }}><p>one</p></MvPage>
    const put = vi.spyOn(window.history, 'replaceState').mockImplementation(() => undefined)
    const deeper = vi.spyOn(window.history, 'pushState').mockImplementation(() => undefined)
    for (const under of ['/marketing/projects', null]) {
      way.under.mockReturnValue(under)
      await draw('/marketing/workflows?w=1', { page })
      fireEvent.click(screen.getByRole('link', { name: 'Back to Workflows' }))
      expect(put.mock.calls).toEqual([[null, '', '/marketing/workflows']])
      expect([go, way.back, way.swap, deeper].map(f => f.mock.calls.length)).toEqual([0, 0, 0, 0])
      put.mockClear()
      cleanup()
    }
    way.under.mockReturnValue('/marketing/workflows')
    await draw('/marketing/workflows?w=1', { page })
    fireEvent.click(screen.getByRole('link', { name: 'Back to Workflows' }))
    expect([put.mock.calls.length, way.back.mock.calls.length]).toEqual([0, 1])
    vi.restoreAllMocks()
  })
})

describe('Me and the punch', () => {
  it('today’s punch stands on Tasks alone and opens Me on its camera', async () => {
    await draw('/marketing')
    const chip = within(screen.getByRole('banner')).getByRole('button', { name: 'Clock in' })
    expect(chip).toHaveAttribute('data-late', 'true')
    fireEvent.click(chip)
    expect(screen.getByRole('dialog', { name: 'Me' })).toBeInTheDocument()
    expect(me.opened).toMatchObject({ open: true, punch: 'in', backLabel: 'Tasks' })
    cleanup()
    await draw('/marketing/projects')
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull()
  })
  it('a login that is nobody’s own has neither', async () => {
    await draw('/marketing', { user: rachel({ personalLogin: false } as Partial<User>) })
    expect(screen.queryByRole('button', { name: 'Clock in' })).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Me' })).toBeNull()
  })
})

describe('More', () => {
  const more = (user = rachel()) => draw('/marketing/more', { user, page: <More /> })
  const names = (label: string) => within(screen.getByRole('navigation', { name: label })).getAllByRole('link').map(x => x.querySelector('span')?.textContent)

  it('has the menu’s pages a tab is not, and the managers’ tools for a manager', async () => {
    await more()
    expect(names('Pages')).toEqual(expect.arrayContaining(['Calendar', 'Claim', 'Library']))
    expect(names('Pages')).not.toContain('Work List')
    const claim = () => within(screen.getByRole('navigation', { name: 'Pages' })).getByRole('link', { name: /Claim/ }).textContent
    expect(claim()).toBe('Claim')
    expect(screen.queryByRole('navigation', { name: 'Managers' })).toBeNull()
    cleanup()
    await more(boss())
    expect(names('Managers')).toEqual(expect.arrayContaining(['Tracking Dashboard', 'Builder']))
    // What waits for their yes.
    expect(claim()).toBe('Claim2')
  })

  it('begins with the person and today’s punch', async () => {
    await more()
    const own = within(screen.getByRole('region', { name: 'Me' }))
    expect(own.getByText('Not in yet · started 09:00')).toHaveAttribute('data-late', 'true')
    fireEvent.click(own.getByRole('button', { name: 'Clock in' }))
    expect(me.opened).toMatchObject({ open: true, punch: 'in', backLabel: 'More' })
  })

  it('ends with the account: what a computer has at the menu’s foot and over the name', async () => {
    await more()
    const account = within(screen.getByRole('region', { name: 'Account' }))
    expect(account.getAllByRole('button').concat(account.getAllByRole('link')).map(x => x.textContent)).toEqual(expect.arrayContaining(
      ['Settings', 'Working Buddy', 'Memos2', 'Change password', 'Change email', 'My documents', 'IT support', 'Sign out']))
    expect(await account.findByRole('switch', { name: 'Phone notifications' })).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(account.getByRole('button', { name: 'Change password' }))
    expect(screen.getByRole('dialog', { name: 'Change password' })).toBeInTheDocument()
  })

  it('the shared login keeps what is nobody’s own', async () => {
    await more(rachel({ personalLogin: false } as Partial<User>))
    const account = within(screen.getByRole('region', { name: 'Account' }))
    expect(account.queryByRole('button', { name: /Change password|Change email|Memos/ })).toBeNull()
    expect(account.queryByRole('link', { name: 'My documents' })).toBeNull()
    expect(account.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
  })
})

describe('seen as somebody', () => {
  const seen = () => rachel({ viewingAs: { id: 'x', name: 'Aina' } } as Partial<User>)
  it('is theirs to look at: the banner, no +, no Me, no buddies, nothing of this phone', async () => {
    await draw('/marketing', { user: seen() })
    expect(screen.getByText('Viewing as Aina')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /New|Clock in/ })).toBeNull()
    expect(screen.queryByTestId('buddies')).toBeNull()
    expect(screen.queryByTestId('ask')).toBeNull()
    cleanup()
    await draw('/marketing/more', { user: seen(), page: <More /> })
    expect(screen.queryByRole('switch', { name: 'Phone notifications' })).toBeNull()
  })
})

describe('what a phone draws otherwise', () => {
  it('the buddies come out on My Space alone — in the house where that is what one sees', async () => {
    await draw('/marketing')
    expect(screen.getByTestId('buddies')).toHaveAttribute('data-in', 'false')
    cleanup()
    await draw('/marketing?home=1')
    expect(screen.getByTestId('buddies')).toHaveAttribute('data-in', 'true')
    for (const href of ['/marketing/projects', '/marketing/tracking', '/marketing/more']) {
      cleanup()
      await draw(href)
      expect(screen.queryByTestId('buddies')).toBeNull()
    }
  })
  it('nothing is smaller than usual, whatever this browser was set to; Settings offers no smaller text', async () => {
    await draw('/marketing/more', { look: { ...DEFAULT_LOOK, size: 'S' }, page: <More /> })
    expect(screen.getByRole('main').style.getPropertyValue('--mv-zoom')).toBe('1')
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    const sizes = within(screen.getByRole('group', { name: 'Text size' })).getAllByRole('button')
    expect(sizes.map(x => [x.textContent, x.getAttribute('aria-pressed')])).toEqual([['M', 'true'], ['L', 'false'], ['XL', 'false']])
  })
})
