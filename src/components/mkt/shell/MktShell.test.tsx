import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { User } from '@/types'
import { DEFAULT_LOOK, lookFromCookie } from '@/lib/marketing/look'
import type { MktShellData } from '@/lib/marketing/shell'
import { useFinView } from '@/components/layout/fin-view'

// Marketing's shell (Marketing View v2, 2026-12-26): what stands around every page — the bar's + and bell, the account over
// the name with what the old bar had (Me, the memos), Settings with its two tabs — and where a page stands: Marketing's own
// on its card, the Pool on Finance's sheet in Finance's view (2026-10-28, the user: "我要exactly 给他们看这个part").

const nav = vi.hoisted(() => ({ path: '/marketing', q: '' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.q), useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
}))
// next/font, which only Next's compiler can run.
vi.mock('../fonts', () => ({
  nunito: { variable: '' }, plex: { variable: '' }, lookFamily: (f: string) => f,
}))
const shell = vi.hoisted(() => ({ data: null as unknown, notices: [] as unknown[], reload: vi.fn() }))
vi.mock('./useMktShell', () => ({
  useMktShell: () => shell.data, countAgain: () => shell.reload(), readMktNotices: async () => shell.notices, readQuoteStates: async () => ({ q1: { status: 'accepted', tasks: 3 } }),
}))
const push = vi.hoisted(() => ({ readNotices: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/push/actions', () => push)
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn(async () => ({ ok: true, talk: null })) }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: async () => ({ data: null, error: null }) }) }))
const memos = vi.hoisted(() => ({ open: vi.fn(), count: 1, fresh: [{ id: 'm1', title: 'House rules', sender: 'PEOPLE & CULTURE', publishedAt: '2026-12-24T02:00:00Z', requiresAck: true, acknowledgedAt: null }] }))
vi.mock('@/components/layout/MemoBell', () => ({
  useMemoBell: (p: { memos: boolean }) => (p.memos ? { ...memos, word: 'Memos', drawer: <div data-testid="memos" /> } : { count: 0, fresh: [], open: memos.open, word: 'Memos', drawer: null }),
}))
vi.mock('@/components/me/MeDesktop', async () => {
  const { useEffect } = await import('react')
  return {
    MePanel: function Me({ open, onToday }: { open: boolean; onToday: (n: unknown) => void }) {
      useEffect(() => onToday({ label: 'Late · Clock in', punch: true, late: true, name: 'SIA JOSIAH', photo: null }), [onToday])
      return open ? <div role="dialog" aria-label="Me" /> : null
    },
  }
})
// Me over the whole of a phone's screen (components/mkt-app): its own test's.
vi.mock('@/components/mkt-app/AppMe', () => ({ default: () => null }))
// The buddies' host draws outside React; what it does is its own test's.
const buddies = vi.hoisted(() => ({ settings: null as null | ((at: string) => void) }))
vi.mock('../buddy/BuddyHost', () => ({ default: (p: { onSettings: (at: string) => void; page: { indoors: boolean; space: boolean } }) => { buddies.settings = p.onSettings; return <i data-testid="buddies" data-page={JSON.stringify(p.page)} /> } }))
vi.mock('../buddy/store', () => ({ useBuddies: () => ({ set: { on: true, who: ['tiger', 'rabbit'] } }) }))
vi.mock('../buddy/BuddyPage', () => ({ default: ({ at }: { at: string }) => <p>choices at {at}</p> }))
vi.mock('@/components/layout/AccountMenu', () => ({
  ChangePasswordDialog: (p: { open: boolean }) => (p.open ? <div role="dialog" aria-label="Change password" /> : null),
  RequestEmailDialog: () => null, SignOutDialog: (p: { open: boolean }) => (p.open ? <div role="dialog" aria-label="Sign out?" /> : null),
}))
vi.mock('@/components/layout/view-as-actions', () => ({ setViewAs: vi.fn() }))
vi.mock('@/components/layout/ViewAsPersonPicker', () => ({ default: () => null }))
vi.mock('@/components/layout/ViewingAsBanner', () => ({ default: ({ name }: { name: string }) => <p>Viewing as {name}</p> }))
vi.mock('@/components/layout/RouteFreshener', () => ({ default: () => null }))

vi.mock('../campaign/NewCampaign', async () => {
  const { useNewCampaign } = await import('../campaign/open-new')
  return { default: function NewCampaign() { return useNewCampaign() ? <div role="dialog" aria-label="New Campaign" /> : null } }
})

import { closeNewCampaign } from '../campaign/open-new'
import { useFrame } from '../frame/Bar'
import { hostChat } from '../home/open-chat'
import { hostTalk } from '../talk/store'
import MktShell from './MktShell'
import { flash, resetToast } from '@/components/hrv/toast'
import { pressFor } from '@/test/on-its-way'

const TABS = ['mkt.overview.view', 'mkt.calendar.view', 'mkt.projects.view', 'mkt.my_claims.view', 'mkt.pool.view', 'mkt.tracking.view']
const josiah = (over: Partial<User> = {}) =>
  ({
    id: 'sj', role: 'staff', name: 'SIA JOSIAH', permissions: ['marketing'], closed: [], tabs: TABS, personalLogin: true,
    actions: { 'marketing.view': 'all', 'marketing.create': 'all', 'marketing.edit': 'all', 'marketing.manage': 'all' }, ...over,
  }) as unknown as User
const DATA: MktShellData = {
  today: '2026-12-26',
  me: { id: 's1', full: 'SIA JOSIAH', first: 'JOSIAH', title: 'MARKETING MANAGER', team: 'manager', role: null, color: null },
  subs: [{ id: 'c1', code: 'CAR', name: 'Carres', dot: 'x', emoji: '', client: false, count: 0 }],
  counts: { myspace: 2, calendar: 0, projects: 0, tracking: 0, claims: 0 }, notices: 1,
}
const NOTICES = [
  { id: 'n1', title: 'MEI submitted Edit v1 for your approval', body: 'TSK-CAR-2612-014 · CNY reels', ref: 'p1', at: '2026-12-26T01:00:00Z', read: false, type: 'review', refKind: 'mkt_project' },
  { id: 'n2', title: 'Carres accepted QT-2612-001', body: 'RM 4,500', ref: 'q1', at: '2026-12-20T01:00:00Z', read: true, type: 'accepted', refKind: 'mkt_quote' },
]

function Page() {
  const { came } = useFrame()
  return <><p>{useFinView() ? 'in Finance’s view' : 'in Marketing’s'}</p><p data-testid="came">{came.label} {came.href}</p></>
}
const draw = (user: User = josiah()) =>
  render(<MktShell user={user} navUser={user} initialCollapsed={false} initialLook={DEFAULT_LOOK}><Page /></MktShell>)
const account = () => {
  fireEvent.click(screen.getByRole('complementary', { name: 'Menu' }).querySelector('button[aria-haspopup="menu"]:last-of-type')!)
  return within(screen.getByRole('menu', { name: 'Account' }))
}

beforeEach(() => {
  nav.path = '/marketing'
  nav.q = ''
  shell.data = DATA
  shell.notices = NOTICES
  document.cookie = 'vp-mkt-look=; Max-Age=0; Path=/'
})
afterEach(() => { cleanup(); resetToast(); vi.clearAllMocks() })

describe('where a page stands', () => {
  it('the Pool on Finance’s sheet in Finance’s view, as Dept Pool is drawn', () => {
    nav.path = '/marketing/pool'
    draw()
    const main = screen.getByRole('main')
    expect(main).toHaveClass('sheet-theme', 'sheet', 'hrv-sheet', 'fin-sheet')
    expect(main.parentElement).toHaveClass('fin-view')
    expect(screen.getByText('in Finance’s view')).toBeInTheDocument()
  })

  it('Marketing’s own pages on its card, out of Finance’s view; the buddies there, never on a portal page', () => {
    draw()
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('data-mkt-own')
    expect(main.parentElement).toHaveAttribute('data-hrv-overlay')
    expect(screen.getByText('in Marketing’s')).toBeInTheDocument()
    expect(screen.getByTestId('buddies')).toBeInTheDocument()
    cleanup()
    nav.path = '/it-support'
    draw()
    expect(screen.getByRole('main')).toHaveClass('sheet')
    expect(screen.queryByTestId('buddies')).toBeNull()
  })

  // 2026-12-27 — note 12: the portal's page, with Marketing's own face in this view alone.
  it('Claim, the portal’s own address, brings its frame here: no sheet under it, the buddies on it', () => {
    nav.path = '/claims'
    draw()
    expect(screen.getByRole('main')).not.toHaveClass('sheet')
    expect(screen.getByTestId('buddies')).toBeInTheDocument()
  })

  // 2026-12-27: a task just made was headed *New Task*, and its ‹ led back to the empty form.
  it('a task’s ‹ leads to the list it was opened from; one just made, to where New Task was', () => {
    nav.path = '/marketing/calendar'
    const { rerender } = draw()
    const go = (path: string) => {
      nav.path = path
      rerender(<MktShell user={josiah()} navUser={josiah()} initialCollapsed={false} initialLook={DEFAULT_LOOK}><Page /></MktShell>)
      return screen.getByTestId('came').textContent
    }
    expect(go('/marketing/projects/TSK-CAR-2612-001')).toBe('Calendar /marketing/calendar')
    go('/marketing/new')
    expect(go('/marketing/projects/TSK-CAR-2612-002')).toBe('Calendar /marketing/calendar')
    go('/marketing')
    expect(go('/marketing/projects/TSK-CAR-2612-003')).toBe('My Space /marketing')
  })

  // 2026-12-27 — note 10: a campaign's page leads to its tasks, and a task to its campaign.
  it('through a campaign and its task ‹ leads back one by one, then to the list', () => {
    nav.path = '/marketing/calendar'
    const { rerender } = draw()
    const go = (path: string) => {
      nav.path = path
      rerender(<MktShell user={josiah()} navUser={josiah()} initialCollapsed={false} initialLook={DEFAULT_LOOK}><Page /></MktShell>)
      return screen.getByTestId('came').textContent
    }
    const [camp, task] = ['/marketing/campaigns/CMP-CAR-2612-001', '/marketing/projects/TSK-CAR-2612-014']
    expect(go(camp)).toBe('Calendar /marketing/calendar')
    expect(go(task)).toBe(`Calendar ${camp}`)
    expect(go(camp)).toBe('Calendar /marketing/calendar')
    go('/marketing')
    expect(go(task)).toBe('My Space /marketing')
  })

  // 2026-12-27 — a manager works for a colleague: the address says for whom, and the way back goes along with it.
  it('worked on for somebody, a task leads back to their space in the same hands — or out of them, once that was stopped', () => {
    const { rerender } = draw()
    const go = (path: string, q = '') => {
      nav.path = path
      nav.q = q
      rerender(<MktShell user={josiah()} navUser={josiah()} initialCollapsed={false} initialLook={DEFAULT_LOOK}><Page /></MktShell>)
      return screen.getByTestId('came').textContent
    }
    const [task, part] = ['/marketing/projects/TSK-CAR-2612-014', '/marketing/projects/TSK-CAR-2612-014-S1']
    go('/marketing', 'who=aina&for=aina')
    expect(go(task, 'for=aina')).toBe('My Space /marketing?who=aina&for=aina')
    // A part of it, and back to the task.
    expect(go(part, 'for=aina')).toBe(`My Space ${task}?for=aina`)
    expect(go(part)).toBe(`My Space ${task}`)
    expect(go(task)).toBe('My Space /marketing?who=aina')
    // It is Siti's by now: Aina's space is only looked at.
    expect(go(task, 'for=siti')).toBe('My Space /marketing?who=aina')
    go('/marketing/calendar')
    expect(go(task, 'for=aina')).toBe('Calendar /marketing/calendar')
  })

  // 2026-12-27 — the user: "Principal 看 Marketing view 时 menu 没有 Claim".
  it('the Principal’s menu has Claim, which a tab of their own view opens; an account no tab of which does has none', () => {
    const lens = TABS.filter(x => x !== 'mkt.my_claims.view')
    const menu = (all: string[]) => {
      const { unmount } = render(<MktShell user={josiah({ tabs: all })} navUser={josiah({ tabs: lens })} initialCollapsed={false} initialLook={DEFAULT_LOOK}><Page /></MktShell>)
      const has = screen.queryByRole('link', { name: /^Claim/ })?.getAttribute('href') ?? null
      unmount()
      return has
    }
    expect([menu([...lens, 'pri.claims.view']), menu(lens)]).toEqual(['/claims', null])
  })

  it('a company’s own page is called by its name', () => {
    nav.path = '/marketing/subsidiaries/car'
    draw()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Carres')
  })
})

// A page of the new look brings its own bar (frame/Page.tsx); the shell's stands over every other one.
// 27 Dec 2026, the user's own test: 492 requests in twenty minutes, nearly all of them the menu's rows fetched ahead. None is any more:
// what is pressed for stands there at once all the same.
describe('the page that was pressed for', () => {
  const coming = () => document.querySelector<HTMLElement>('[data-mv-coming]')
  it('is there with the press, under its own bar, its row lit; the one that is left stays as it is, out of reach', async () => {
    nav.path = '/marketing/projects'
    draw()
    expect(coming()).toBeNull()
    const come = pressFor('/marketing/calendar')
    expect(within(coming()!).getByRole('heading', { level: 1 })).toHaveTextContent('Calendar')
    expect(within(coming()!).getByRole('status')).toHaveTextContent('Loading…')
    expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page')
    const left = screen.getByTestId('came').closest('[data-mv-stage]')!
    expect(left).toHaveAttribute('inert')
    await come()
    expect([coming(), left.hasAttribute('inert')]).toEqual([null, false])
  })

  it('a task’s has the way back to the list it is opened from; a page in its former dress stands on its card, the Pool on Finance’s sheet', async () => {
    nav.path = '/marketing/calendar'
    draw()
    const task = pressFor('/marketing/projects/TSK-CAR-2612-014')
    expect(within(coming()!).getByRole('link', { name: 'Back to Calendar' })).toHaveAttribute('href', '/marketing/calendar')
    await task()
    const card = pressFor('/marketing/content')
    expect(within(coming()!).getByRole('heading', { level: 1 })).toHaveTextContent('Content Tracker')
    expect(within(coming()!).getByRole('main')).toHaveAttribute('data-mkt-own')
    await card()
    const pool = pressFor('/marketing/pool')
    expect(within(coming()!).getByRole('main')).toHaveClass('sheet', 'fin-sheet')
    await pool()
  })

  it('My Space’s Home is another page than its work, whichever way; what a page changes in its own address is not', async () => {
    draw()
    const home = pressFor('/marketing?home=1')
    expect(coming()).not.toBeNull()
    await home()
    const who = pressFor('/marketing?who=s2')
    expect(coming()).toBeNull()
    await who()
  })
})

describe('the bar', () => {
  beforeEach(() => { nav.path = '/it-support' })

  it('+ makes a task, minutes or a campaign, for Marketing · Create — never while viewing as somebody', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'New' }))
    expect(within(screen.getByRole('menu', { name: 'New' })).getAllByRole('menuitem').map(a => [a.textContent, a.getAttribute('href')])).toEqual([['New Task', '/marketing/new'], ['New Minutes', null], ['New Campaign', null]])
    // A campaign's window opens over the page one is on.
    fireEvent.click(screen.getByRole('menuitem', { name: 'New Campaign' }), { detail: 1 })
    expect(screen.getByRole('dialog', { name: 'New Campaign' })).toBeInTheDocument()
    act(() => closeNewCampaign())
    cleanup()
    draw(josiah({ actions: { 'marketing.view': 'all' } } as Partial<User>))
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
    cleanup()
    draw(josiah({ viewingAs: { id: 'x', name: 'Mei' } } as Partial<User>))
    expect(screen.getByText('Viewing as Mei')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New' })).toBeNull()
  })

  it('one bell for the notices and the memos: a memo waits on top, a press reads a notice and opens what it is about', async () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 2 new' }))
    const bell = within(screen.getByRole('dialog', { name: 'Notifications' }))
    const row = await bell.findByRole('link', { name: /Mei submitted Edit v1/ })
    expect(row.getAttribute('href')).toBe('/marketing/projects/p1#now')
    expect(row).toHaveTextContent('CNY reels')
    expect(row).not.toHaveTextContent('TSK-')
    await waitFor(() => expect(bell.getByRole('link', { name: /Carres accepted/ })).toHaveTextContent('RM 4,500 · 3 tasks assigned'))
    fireEvent.click(row)
    expect(push.readNotices).toHaveBeenCalledWith(['n1'])
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 2 new' }))
    fireEvent.click(screen.getByRole('button', { name: /House rules.*to acknowledge/ }))
    expect(memos.open).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }))
  })

  // 2026-12-27 — a sub-task's own bell on Tracking, in the bell's new list: who, on which one, and its own page.
  it('a sub-task: nudged, given or sent, it says who and leads to it', async () => {
    const sub = (id: string, title: string, type: string) => ({ id, title, body: 'TSK-HC-2612-021-S2 · Fair photos', ref: 'TSK-HC-2612-021-S2', at: '2026-12-26T01:00:00Z', read: false, type, refKind: 'mkt_project' })
    shell.notices = [sub('n1', 'RACHEL nudged you: Pick 5 photos', 'nudge'), sub('n2', 'RACHEL gave you a sub-task: Pick 5 photos', 'subtask'), sub('n3', 'ALI sent Pick 5 photos for your review', 'subtask')] as typeof shell.notices
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 2 new' }))
    const bell = within(screen.getByRole('dialog', { name: 'Notifications' }))
    await bell.findByRole('link', { name: /nudged you/ })
    expect(bell.getAllByRole('link').map(a => [a.querySelector('strong')?.textContent, a.querySelector('span > b')?.textContent, a.querySelector('small')?.textContent, a.getAttribute('href')])).toEqual([
      ['Rachel', 'Rachel nudged you: Pick 5 photos', 'Fair photos', '/marketing/projects/TSK-HC-2612-021-S2#now'],
      ['Rachel', 'Rachel gave you a sub-task: Pick 5 photos', 'Fair photos', '/marketing/projects/TSK-HC-2612-021-S2#now'],
      ['Ali', 'Ali sent Pick 5 photos for your review', 'Fair photos', '/marketing/projects/TSK-HC-2612-021-S2#now'],
    ])
  })

  // 2026-12-27 — note 07.
  describe('a comment', () => {
    const ONE = '0b5f1c3e-0000-4000-8000-000000000001'
    const comment = (id: string, title: string, body: string, at: string, more = {}) =>
      ({ id, title, body, ref: 'TSK-2990-2612-009', at, read: false, type: 'comment', refKind: 'mkt_project', talk: { thread: ONE, say: `said-${id}`, code: 'TSK-2990-2612-009', page: 'Outlet banner', by: null }, ...more })
    const open = async () => {
      draw()
      fireEvent.click(screen.getByRole('button', { name: 'Notifications, 2 new' }))
      const bell = within(screen.getByRole('dialog', { name: 'Notifications' }))
      await bell.findByRole('link', { name: /Mei submitted/ })
      return bell
    }
    beforeEach(() => {
      shell.notices = [NOTICES[0], comment('c2', 'SITI replied on Artwork', 'And the price?', '2026-12-25T09:00:00Z'), comment('c1', 'SITI commented on Artwork', 'Sofa moved left. OK?', '2026-12-25T08:00:00Z'), NOTICES[1]]
    })

    it('not read yet stands before what is newer; a conversation is one line, its latest words', async () => {
      const bell = await open()
      expect(bell.getAllByRole('link').map(a => a.querySelector('b b, span > b')?.textContent)).toEqual(['Siti replied on Artwork', 'Mei submitted Edit v1 for your approval', 'Carres accepted QT-2612-001'])
      const line = bell.getByRole('link', { name: /Siti replied/ })
      expect([line.getAttribute('href'), line.title]).toEqual([`/marketing/projects/TSK-2990-2612-009#talk-${ONE}`, 'Outlet banner'])
      expect(line).toHaveTextContent('And the price?')
      fireEvent.click(line)
      expect([talk.writeMktTalk.mock.calls, push.readNotices.mock.calls]).toEqual([[[{ do: 'read', says: ['said-c2'] }]], []])
    })

    it('its page on the screen: it opens there, and nobody leaves', async () => {
      const here = vi.fn(() => true)
      const off = hostTalk(here)
      const bell = await open()
      expect(fireEvent.click(bell.getByRole('link', { name: /Siti replied/ }))).toBe(false)
      expect(here).toHaveBeenCalledExactlyOnceWith('TSK-2990-2612-009', ONE)
      off()
    })

    // 2026-12-27, the review: what was said since the list was read is not read by it.
    it('Mark all read reads each conversation as far as its line shows, and the rest by themselves', async () => {
      shell.notices.push(comment('c0', 'ALI commented on Copy', 'Too long', '2026-12-24T08:00:00Z', { talk: { thread: ONE.replace(/1$/, '2'), say: 'said-c0', code: 'TSK-2990-2612-010', page: 'Menu', by: null } }))
      const bell = await open()
      fireEvent.click(bell.getByRole('button', { name: 'Mark all read' }))
      expect([talk.writeMktTalk.mock.calls, push.readNotices.mock.calls]).toEqual([[[{ do: 'read', says: ['said-c2', 'said-c0'] }]], [[['n1']]]])
      await waitFor(() => expect(bell.queryByRole('button', { name: 'Mark all read' })).toBeNull())
    })
  })

  // 2026-12-27 — one's name in the team's chat (the user's 14): it stands with the comments, and leads to the chat.
  it('one’s name in the team’s chat: who and their words, one line however often; on the Home it opens there', async () => {
    const named = (id: string, body: string) => ({ id, title: 'SITI named you in the team chat', body, ref: 'chat', at: '2026-12-25T09:00:00Z', read: false, type: 'chat', refKind: 'mkt_project' })
    shell.notices = [NOTICES[0], named('h2', '@Josiah lunch?'), named('h1', '@Josiah 看一下')]
    draw()
    const open = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Notifications, 2 new' }))
      const bell = within(screen.getByRole('dialog', { name: 'Notifications' }))
      await bell.findByRole('link', { name: /Mei submitted/ })
      return bell
    }
    let bell = await open()
    expect(bell.getAllByRole('link').map(a => a.querySelector('span > b')?.textContent)).toEqual(['Siti named you in the team chat', 'Mei submitted Edit v1 for your approval'])
    let line = bell.getByRole('link', { name: /Siti named you/ })
    expect([line.getAttribute('href'), line.querySelector('small')?.textContent]).toEqual(['/marketing?chat=team', '@Josiah lunch?'])
    expect(fireEvent.click(line)).toBe(true)
    expect(push.readNotices.mock.calls).toEqual([[['h2', 'h1']]])
    const here = vi.fn()
    const off = hostChat(here)
    bell = await open()
    line = bell.getByRole('link', { name: /Siti named you/ })
    expect([fireEvent.click(line), here.mock.calls]).toEqual([false, [['lobby']]])
    off()
  })

  it('Mark all read reads the ones shown and counts again', async () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Notifications, 2 new' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all read' }))
    expect(push.readNotices).toHaveBeenCalledWith(['n1'])
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull())
    expect(shell.reload).toHaveBeenCalled()
  })

  it('what a page says it did stands over everything', () => {
    draw()
    act(() => flash('Saved'))
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
  })
})

describe('the account, over the name', () => {
  // Loo, 28 Dec 2026 (B10): "我的名字有三种写法 … 请统一". A director is on nobody's team: the menu had the login's name, his work his first name.
  it('what one wants to be called, when People says so; else the full name', () => {
    shell.data = { ...DATA, me: null }
    const { unmount } = draw(josiah({ name: 'LOO WEN WEI', called: 'Loo' }))
    expect(account().getByText('Loo')).toBeInTheDocument()
    expect(screen.queryByText(/Wen Wei/i)).toBeNull()
    unmount()
    draw(josiah({ name: 'LOO WEN WEI' }))
    expect(account().getByText('Loo Wen Wei')).toBeInTheDocument()
  })

  it('a login of one’s own: today’s punch, the memos, the password, the email, the documents', () => {
    draw()
    expect(screen.getByRole('img', { name: 'Not clocked in, late' })).toBeInTheDocument()
    const menu = account()
    expect(menu.getByText('Sia Josiah')).toBeInTheDocument()
    expect(menu.getByText('Marketing manager')).toBeInTheDocument()
    expect(menu.getAllByRole('menuitem').map(o => o.textContent)).toEqual([
      'Late · Clock in', 'Memos1 new', 'Change password', 'Change email', 'My documents', 'Working Buddy', 'IT support', 'Sign out',
    ])
    fireEvent.click(menu.getByRole('menuitem', { name: 'Late · Clock in' }))
    expect(screen.getByRole('dialog', { name: 'Me' })).toBeInTheDocument()
    fireEvent.click(account().getByRole('menuitem', { name: /Memos/ }))
    expect(memos.open).toHaveBeenCalledWith()
    fireEvent.click(account().getByRole('menuitem', { name: 'Change password' }))
    expect(screen.getByRole('dialog', { name: 'Change password' })).toBeInTheDocument()
  })

  it('a shared login has nothing of its own but its buddies; viewing as somebody, only the way out', () => {
    shell.data = { ...DATA, me: null }
    draw(josiah({ personalLogin: false, name: 'Principal' }))
    const menu = account()
    expect(menu.getByText('Marketing view')).toBeInTheDocument()
    expect(menu.getAllByRole('menuitem').map(o => o.textContent)).toEqual(['Working Buddy', 'IT support', 'Sign out'])
    expect(screen.queryByTestId('memos')).toBeNull()
    cleanup()
    draw(josiah({ viewingAs: { id: 'x', name: 'Mei' } } as Partial<User>))
    expect(account().getAllByRole('menuitem').map(o => o.textContent)).toEqual(['IT support', 'Sign out'])
  })

  it('Esc closes it and gives the focus back to the name', () => {
    draw()
    const name = screen.getByTitle('Josiah')
    name.focus()
    fireEvent.click(name)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu', { name: 'Account' })).toBeNull()
    expect(document.activeElement).toBe(name)
  })
})

describe('Settings', () => {
  const open = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    return within(screen.getByRole('dialog', { name: 'Settings' }))
  }

  it('Appearance: drawn as it is chosen, and kept in the cookie the server reads', () => {
    nav.path = '/it-support'
    draw()
    const win = open()
    fireEvent.click(win.getByRole('button', { name: 'Appearance' }))
    expect(win.getByText('Inter, medium')).toBeInTheDocument()
    fireEvent.click(within(win.getByRole('group', { name: 'Text size' })).getByRole('button', { name: 'XL' }))
    fireEvent.click(win.getByRole('button', { name: 'Plex' }))
    fireEvent.click(win.getByRole('button', { name: 'Compact' }))
    expect(win.getByText('IBM Plex Sans, extra large')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'IT support' }).closest<HTMLElement>('[data-mv]')?.style.getPropertyValue('--mv-zoom')).toBe('1.16')
    const kept = /vp-mkt-look=([^;]+)/.exec(document.cookie)?.[1]
    expect(lookFromCookie(kept)).toEqual({ size: 'XL', font: 'IBM Plex', density: 'compact' })
  })

  it('Working Buddy is its first tab, where the little ones and the account open it too', () => {
    draw()
    const win = open()
    expect(win.getByText('choices at who')).toBeInTheDocument()
    fireEvent.click(win.getByRole('button', { name: 'Close' }))
    act(() => buddies.settings?.('tiger'))
    expect(screen.getByText('choices at tiger')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(account().getByRole('menuitem', { name: /Working Buddy/ }))
    expect(screen.getByText('choices at who')).toBeInTheDocument()
  })

  it('is Appearance alone for somebody who may not save buddies', () => {
    draw(josiah({ actions: { 'marketing.view': 'all' } } as Partial<User>))
    expect(open().queryByRole('button', { name: 'Working Buddy' })).toBeNull()
  })
})
