import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import type { User } from '@/types'

// 2026-12-27 — the database stood still for 80 seconds, and half of what it was asked in the minutes before were open pages of Marketing's
// asking the same again (`mkt_buddy` 168 times in 3 min 40 s, `mkt_shell` 116, `mkt_talk_counts` 65). The whole shell is drawn here with
// what it really asks, the database stood in for, and counted: what one open page asks by itself (pulse.ts). A number that grows is asked
// by every open page of everybody's.

const nav = vi.hoisted(() => ({ path: '', q: '', refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.q), useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: nav.refresh, replace: vi.fn() }) }))
vi.mock('../fonts', () => ({ nunito: { variable: '' }, plex: { variable: '' }, lookFamily: (f: string) => f }))
/** `heard`: the login's channel can be joined, null: nobody knows yet; `say`: how it stands since. */
const db = vi.hoisted(() => ({ rpc: vi.fn(), tells: {} as Record<string, (m: object) => void>, heard: true as boolean | null, say: (_: string) => {} }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const channel = { on: (_: string, f: { event: string }, fn: () => void) => { db.tells[f.event] = fn; return channel }, subscribe: (say: (s: string) => void) => { db.say = say; if (db.heard !== null) say(db.heard ? 'SUBSCRIBED' : 'CHANNEL_ERROR'); return channel } }
    return { rpc: db.rpc, realtime: { setAuth: async () => undefined }, getChannels: () => [], channel: () => channel, removeChannel: async () => 'ok' }
  },
}))
vi.mock('@/lib/push/actions', () => ({ readNotices: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/lib/marketing/talk-actions', () => ({ writeMktTalk: vi.fn(async () => ({ ok: true, talk: null })) }))
vi.mock('@/lib/marketing/actions', () => ({ saveMktBuddy: vi.fn(), sendMktChat: vi.fn(), readMktChat: vi.fn(async () => ({ ok: true })) }))
vi.mock('@/components/me/MeDesktop', () => ({ MePanel: () => null }))
vi.mock('@/components/mkt-app/AppMe', () => ({ default: () => null }))
vi.mock('../buddy/corner', () => ({ keepCorner: () => ({ mayTalk: () => true, hidden: () => false, look: () => undefined, stop: () => undefined }) }))
vi.mock('@/lib/marketing/buddy/engine', () => ({ createBuddy: () => ({ start: async () => undefined, failed: () => false, standing: () => null, hush: () => undefined, look: () => undefined, saw: () => undefined, serve: () => undefined, news: () => undefined, call: () => undefined, destroy: () => undefined }) }))
vi.mock('../buddy/BuddyPage', () => ({ default: () => null }))
vi.mock('@/components/layout/AccountMenu', () => ({ ChangePasswordDialog: () => null, RequestEmailDialog: () => null, SignOutDialog: () => null }))
vi.mock('@/components/layout/view-as-actions', () => ({ setViewAs: vi.fn() }))
vi.mock('@/components/layout/ViewAsPersonPicker', () => ({ default: () => null }))
vi.mock('@/components/layout/ViewingAsBanner', () => ({ default: () => null }))
// What it keeps of the page on the screen: read as the server drew it.
vi.mock('@/components/layout/RouteFreshener', async () => {
  const { useEffect } = await import('react')
  const { forgetReads } = await import('@/lib/route-freshen')
  return { default: function Read({ drawn }: { drawn: unknown }) { useEffect(() => forgetReads(window.location.pathname, performance.now()), [drawn]); return null } }
})
vi.mock('../campaign/NewCampaign', () => ({ default: () => null }))

import { chatListFromRow, chatThreadFromRow } from '@/lib/marketing/chat'
import { DEFAULT_LOOK } from '@/lib/marketing/look'
import { sampleChats, sampleTalk } from '@/test/mkt-sample-home'
import { resetBuddies } from '../buddy/store'
import { DropHost } from '../frame/Drop'
import { useAgain } from '../frame/useAgain'
import { useTalk } from '../home/useTalk'
import { TalkCount } from '../talk'
import { forgetTalks } from '../talk/store'
import Talk from '../talk/Talk'
import MktShell from './MktShell'

const ALL = { 'marketing.view': 'all', 'marketing.create': 'all', 'marketing.edit': 'all', 'marketing.manage': 'all' }
const josiah = () => ({ id: 'sj', role: 'staff', name: 'SIA JOSIAH', permissions: ['marketing'], closed: [], personalLogin: true, actions: ALL, tabs: ['mkt.overview.view', 'mkt.calendar.view', 'mkt.projects.view', 'mkt.my_claims.view'] }) as unknown as User
const List = () => { useAgain(() => false); return <><TalkCount id="a" code="TSK-1" /><TalkCount id="b" code="TSK-2" /></> }
const Task = () => { useAgain(() => false); return <Talk page="TSK-CAR-2612-014"><p>task</p></Talk> }
const Home = () => { useTalk({ list: chatListFromRow(sampleChats()), talk: chatThreadFromRow(sampleTalk()), canSpeak: true, openWith: null }); return null }
const ROWS: Record<string, unknown> = {
  mkt_buddy: { set: { on: true, who: ['tiger'], names: {} }, fed: [], first: 'SIA', tasks: [] },
  mkt_talk: { doc: { kind: 'task', id: 'd1', code: 'TSK-CAR-2612-014', name: 'CNY' }, user: 'sj', me: 's1', people: [], threads: [] },
  mkt_chat_thread: sampleTalk(), mkt_chat_list: sampleChats(), mkt_buddy_calls: [], mkt_talk_counts: { rows: [] },
}

let user = josiah(), page = <List />, sight: 'visible' | 'hidden' = 'visible', wrote = false, view: ReturnType<typeof render>
const ui = () => <DropHost><MktShell user={user} navUser={user} initialCollapsed={false} initialLook={DEFAULT_LOOK} wrote={wrote}>{page}</MktShell></DropHost>
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const draw = async (ms = 1500) => { view.rerender(ui()); await wait(ms) }
/** What the server hands over with a write, and with the page asked for again: the layout too, with a new account. */
const served = async (by: 'write' | 'page' = 'page') => { user = josiah(); wrote = by === 'write'; await draw() }
const go = async (path: string, q = '') => { Object.assign(nav, { path, q }); await draw() }
const see = async (now: 'visible' | 'hidden') => {
  sight = now
  const before = nav.refresh.mock.calls.length
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  await wait(500)
  if (nav.refresh.mock.calls.length > before) await served()
}
/** Asked since it was asked for last; `redrawn`: the whole page, by the server. */
const asked = () => {
  const out: Record<string, number> = {}
  for (const [name] of db.rpc.mock.calls) out[name as string] = (out[name as string] ?? 0) + 1
  if (nav.refresh.mock.calls.length) out.redrawn = nav.refresh.mock.calls.length
  db.rpc.mockClear()
  nav.refresh.mockClear()
  return out
}
const open = async (what: React.JSX.Element, path = '/marketing/projects') => {
  page = what
  nav.path = path
  view = render(ui())
  await wait(3000)
  return asked()
}
const EACH = { mkt_shell: 1, mkt_buddy: 1, mkt_buddy_calls: 1, mkt_talk_counts: 1 }

/** Each test on a day of its own: a page's clock never goes back. */
let day = 0
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-27T02:00:00Z') + day++ * 86_400_000 })
  Object.assign(nav, { path: '/marketing/projects', q: '' })
  Object.assign(db, { heard: true, tells: {} })
  resetBuddies()
  forgetTalks()
  user = josiah()
  wrote = false
  sight = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sight)
  // Each page goes by the clock at a pace of its own: here the very one that is said.
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  db.rpc.mockReset().mockImplementation(async (name: string) => ({ data: ROWS[name] ?? null, error: null }))
  nav.refresh.mockReset()
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('what an open page asks by itself', () => {
  it('opened, each thing once; left open, only the bell is looked into, once in seven minutes', async () => {
    expect(await open(<List />)).toEqual({ ...EACH, my_memos: 1 })
    await wait(6 * 60_000)
    expect(asked()).toEqual({})
    await wait(8 * 60_000)
    expect(asked()).toEqual({ mkt_shell: 2, mkt_buddy_calls: 2 })
  })
  it('a task’s comments and the Home’s chat, now and then: once in five minutes', async () => {
    await open(<Task />, '/marketing/projects/TSK-CAR-2612-014')
    await wait(6 * 60_000)
    expect(asked()).toEqual({ mkt_talk: 1 })
    cleanup()
    await open(<Home />, '/marketing')
    await wait(6 * 60_000)
    expect(asked()).toEqual({ mkt_chat_thread: 1, mkt_chat_list: 1 })
  })
  // The review of 27 Dec 2026: whatever was drawn within twenty seconds of coming back was taken for the page reading itself again.
  it('something written just after one came back is a write, whichever of the two is drawn first', async () => {
    await open(<List />)
    await see('hidden')
    await wait(2 * 60_000)
    // Back: the page is asked for, and before it comes a stage is accepted.
    sight = 'visible'
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
    await wait(2000)
    expect(asked()).toEqual({ ...EACH, my_memos: 1, redrawn: 1 })
    await served('write')
    expect(asked()).toEqual({ mkt_shell: 1, mkt_buddy: 1, mkt_buddy_calls: 1 })
    // …then the page itself, read again: nobody wrote.
    await served('page')
    expect(asked()).toEqual({})
  })
  // The review of 27 Dec 2026: "one ask, still one after three hours".
  it('a line of the bell that could not be read is asked for again, though the database is heard — by whoever missed it alone', async () => {
    await open(<List />)
    let down = true
    db.rpc.mockImplementation(async (name: string) => (down && name === 'mkt_buddy_calls' ? { data: null, error: { message: 'upstream' } } : { data: ROWS[name] ?? null, error: null }))
    act(() => db.tells.notice({}))
    await wait(1000)
    expect(asked()).toEqual({ mkt_shell: 1, mkt_buddy_calls: 1, mkt_talk_counts: 1 })
    down = false
    await wait(60_000)
    expect(asked()).toEqual({ mkt_buddy_calls: 1 })
    await wait(5 * 60_000)
    expect(asked()).toEqual({})
  })
  it('its channel joined late: whatever goes by the bell asks once more, for what was said before', async () => {
    db.heard = null
    await open(<List />)
    act(() => db.say('SUBSCRIBED'))
    await wait(1000)
    expect(asked()).toEqual({ mkt_shell: 1, mkt_buddy_calls: 1, mkt_talk_counts: 1 })
  })
  it('what is typed in the address asks nothing; six pages in forty seconds, once', async () => {
    await open(<List />)
    for (const q of ['r', 'ra', 'ray', 'raya']) await go('/marketing/projects', `q=${q}`)
    expect(asked()).toEqual({})
    await wait(2 * 60_000)
    for (const p of ['calendar', 'library', 'projects', 'claims', 'product', 'projects']) { await go(`/marketing/${p}`); await wait(5000) }
    expect(asked()).toEqual(EACH)
  })
  it('out of sight nothing; looked at again each thing once — six times in a minute no more than that', async () => {
    await open(<List />)
    await see('hidden')
    act(() => db.tells.notice({}))
    await wait(10 * 60_000)
    expect(asked()).toEqual({})
    await see('visible')
    await wait(2000)
    expect(asked()).toEqual({ ...EACH, my_memos: 1, redrawn: 1 })
    for (let i = 0; i < 6; i++) { await see('hidden'); await wait(3000); await see('visible'); await wait(3000) }
    expect(asked()).toEqual({})
  })
  it('a write, and a line of the bell: whoever counts it, once each', async () => {
    await open(<List />)
    await act(async () => { window.dispatchEvent(new Event('mkt:shell-reload')) })
    await served('write')
    expect(asked()).toEqual({ mkt_shell: 1, mkt_buddy: 1, mkt_buddy_calls: 1 })
    act(() => { db.tells.notice({}); db.tells.notice({}) })
    await wait(2000)
    expect(asked()).toEqual({ mkt_shell: 1, mkt_buddy_calls: 1, mkt_talk_counts: 1 })
  })
  it('where the database cannot be heard the clock has to do: a list once in two minutes, the Home’s chat three times a minute', async () => {
    db.heard = false
    await open(<List />)
    await wait(10 * 60_000)
    expect(asked()).toEqual({ mkt_shell: 5, mkt_buddy_calls: 5 })
    cleanup()
    await open(<Home />, '/marketing')
    await wait(60_000)
    expect(asked()).toEqual({ mkt_chat_thread: 3, mkt_chat_list: 3 })
  })
  // 27 Dec 2026, 17:33: it did not answer for a long while, and what one cannot hear one asks by the clock.
  it('a database that stands still is asked once more, and left in peace', async () => {
    await open(<Home />, '/marketing')
    db.rpc.mockImplementation(() => new Promise(() => {}))
    act(() => db.say('CHANNEL_ERROR'))
    await wait(10 * 60_000)
    expect(asked()).toEqual({ mkt_chat_thread: 1, mkt_chat_list: 1, mkt_shell: 1, mkt_buddy_calls: 1 })
  })
})
