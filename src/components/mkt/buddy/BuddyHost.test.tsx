import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Host } from '@/lib/marketing/buddy/engine'

// 2026-12-23 — InHub's Working Buddies on Marketing's pages: read before they start, told of the person's own work only,
// their menu, message and settings, a snack kept once. The drawing (lib/marketing/buddy/engine.ts) is stood in for.

const actions = vi.hoisted(() => ({ saveMktBuddy: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
const db = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => db }))
const flash = vi.hoisted(() => vi.fn())
vi.mock('@/components/hrv/toast', () => ({ flash }))
const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const talk = vi.hoisted(() => ({ writeMktTalk: vi.fn() }))
vi.mock('@/lib/marketing/talk-actions', () => talk)
const push = vi.hoisted(() => ({ readNotices: vi.fn() }))
vi.mock('@/lib/push/actions', () => push)
const eng = vi.hoisted(() => ({ host: null as unknown, api: { start: vi.fn(async () => undefined), standing: vi.fn(() => null), hush: vi.fn(), look: vi.fn(), saw: vi.fn(), serve: vi.fn(), news: vi.fn(), toggle: vi.fn(), call: vi.fn(), destroy: vi.fn(), failed: vi.fn(() => false) } }))
vi.mock('@/lib/marketing/buddy/engine', () => ({ createBuddy: (h: unknown) => { eng.host = h; return eng.api } }))

const idle = vi.hoisted(() => ({ then: null as null | (() => void), off: vi.fn() }))
vi.mock('@/lib/idle', () => ({ whenIdle: (then: () => void) => { idle.then = then; return idle.off } }))

import BuddyHostAs, { mine, type BuddyHostProps } from './BuddyHost'
import BuddyPage from './BuddyPage'
import { buddyFromRow } from '@/lib/marketing/buddy/data'
import { said } from '@/test/mkt-pulse'
import { hostChat } from '../home/open-chat'
import { onWord } from '../shell/pulse'
import { forgetTalks, hostTalk } from '../talk/store'
import { resetBuddies } from './store'

const stage = (p: string, o: Record<string, unknown> = {}) => ({ p, i: 0, title: p, stage: 'Editing', due: '2026-12-23', days: 1, doneAt: null, mine: true, ...o })
const row = (o: Record<string, unknown> = {}) => ({ set: { on: true, who: ['tiger'], names: {} }, fed: [], first: 'MEI', tasks: [stage('a')], ...o })
const host = () => eng.host as Host
const onSettings = vi.fn()
const onBell = vi.fn()
/** On a page of the view, unless said otherwise. */
const BuddyHost = ({ page = { indoors: false, space: true }, ...p }: Omit<BuddyHostProps, 'onSettings' | 'onBell' | 'page'> & Partial<Pick<BuddyHostProps, 'page'>>) => <BuddyHostAs {...p} page={page} onSettings={onSettings} onBell={onBell} />
const started = () => waitFor(() => expect(eng.api.start).toHaveBeenCalledWith('v1'))

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(eng, { host: null })
  idle.then = null
  resetBuddies()
  forgetTalks()
  db.rpc.mockResolvedValue({ data: row(), error: null })
  actions.saveMktBuddy.mockImplementation(async (p: { set?: unknown }) => ({ ok: true, buddy: { set: p.set, fed: [] } }))
  talk.writeMktTalk.mockResolvedValue({ ok: true, talk: null })
  push.readNotices.mockResolvedValue({ ok: true })
})
afterEach(() => { vi.restoreAllMocks() })
/** Looked at this long after. */
const later = (ms: number) => vi.spyOn(Date, 'now').mockReturnValue(Date.now() + ms)

describe('on the page', () => {
  it('read, then started; asked twice at once, the first still gets its answer; gone with the page', async () => {
    const slow: Array<(v: unknown) => void> = []
    db.rpc.mockImplementation((name: string) => (name === 'mkt_buddy' ? new Promise(r => { slow.push(r) }) : Promise.resolve({ data: null, error: null })))
    const { unmount } = render(<BuddyHost viewer="v1" at="/marketing/1" />)
    expect(slow).toHaveLength(1)
    await said('wrote')
    expect(slow).toHaveLength(2)
    await act(async () => { slow[0]({ data: row({ first: 'OLD' }), error: null }) })
    expect(eng.api.start).not.toHaveBeenCalled()
    await act(async () => { slow[1]({ data: row(), error: null }) })
    await started()
    expect([host().called(), host().tasks().length]).toEqual(['Mei', 1])
    unmount()
    expect(eng.api.destroy).toHaveBeenCalledTimes(1)
  })

  // 27 Dec 2026, the review of PR 15: Tasks, where one begins, fetched the engine and a megabyte of figures with the page.
  it('in the Marketing app they wait until the phone is idle, and never come once the page is gone', async () => {
    const app = document.createElement('div')
    app.dataset.mktApp = ''
    document.body.append(app)
    try {
      const { unmount } = render(<BuddyHost viewer="v1" at="/marketing/1" />)
      await waitFor(() => expect(idle.then).not.toBeNull())
      expect([eng.host, eng.api.start.mock.calls.length]).toEqual([null, 0])
      await act(async () => { idle.then?.() })
      await started()
      unmount()
      idle.then = null
      eng.api.start.mockClear()
      const again = render(<BuddyHost viewer="v1" at="/marketing/1" />)
      await waitFor(() => expect(idle.then).not.toBeNull())
      again.unmount()
      expect(idle.off).toHaveBeenCalled()
      await act(async () => { (idle.then as unknown as () => void)() })
      expect(eng.api.start).not.toHaveBeenCalled()
    } finally {
      app.remove()
    }
  })

  it('what the person has just done is told; what comes in while nobody presses anything only fills the plate', async () => {
    render(<BuddyHost viewer="v1" at="/marketing/1" />)
    await started()
    const done = row({ tasks: [stage('a', { doneAt: '2026-12-23T02:00:00Z' })] })
    db.rpc.mockResolvedValue({ data: done, error: null })
    await said('wrote')
    expect([eng.api.serve.mock.calls.length, eng.api.saw.mock.calls.length]).toEqual([1, 0])
    fireEvent.pointerUp(document.body)
    db.rpc.mockResolvedValue({ data: row(), error: null })
    await said('wrote')
    expect(eng.api.saw).toHaveBeenCalledTimes(1)
    const [was, now] = eng.api.saw.mock.calls[0] as unknown as [{ done: boolean }[], { done: boolean }[]]
    expect([was[0].done, now[0].done]).toEqual([true, false])
  })

  it('with another page they read again once they are a minute old, never with each of them', async () => {
    const { rerender } = render(<BuddyHost viewer="v1" at="/marketing/1" />)
    await started()
    const asked = () => db.rpc.mock.calls.filter(c => c[0] === 'mkt_buddy').length
    rerender(<BuddyHost viewer="v1" at="/marketing/2" />)
    expect(asked()).toBe(1)
    later(61_000)
    await act(async () => { rerender(<BuddyHost viewer="v1" at="/marketing/3" />) })
    expect(asked()).toBe(2)
  })

  it('told of one’s own work only; a finished one whose week is over was not deleted', () => {
    const was = buddyFromRow(row({ tasks: [stage('a'), stage('b', { mine: false }), stage('c', { doneAt: '2026-12-16T02:00:00Z' })] }))
    const now = buddyFromRow(row({ tasks: [stage('b', { mine: false })] }))
    expect(mine(was, now).map(l => l.map(t => t.id))).toEqual([['a:0'], []])
  })

  it('a snack eaten: off the plate at once, kept by its key', async () => {
    db.rpc.mockResolvedValue({ data: row({ tasks: [stage('a', { doneAt: new Date().toISOString() })] }), error: null })
    render(<BuddyHost viewer="v1" at="/marketing/1" />)
    await started()
    act(() => host().eaten('a:0'))
    expect(host().look().fed).toEqual(['a:0'])
    expect(actions.saveMktBuddy).toHaveBeenCalledWith({ eat: 'a:0' })
  })

  it('its menu: chosen, closed; Escape closes it; a message with a button', async () => {
    render(<BuddyHost viewer="v1" at="/marketing/1" />)
    await started()
    const pick = vi.fn(), back = vi.fn()
    act(() => host().menu([{ v: 'name', l: 'Rename' }, { v: 'home', l: 'Send home', hint: 'B', sep: true }], { x: 10, y: 10 }, pick))
    expect(host().menuOpen()).toBe(true)
    fireEvent.click(screen.getByRole('menuitem', { name: /Send home/ }))
    expect(pick).toHaveBeenCalledWith('home')
    expect(screen.queryByRole('menu')).toBeNull()
    act(() => host().menu([{ v: 'name', l: 'Rename' }], { x: 10, y: 10 }, pick))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    act(() => host().settings('tiger'))
    expect(onSettings).toHaveBeenCalledExactlyOnceWith('tiger')
    act(() => host().toast('Bao went home', 4000, { label: 'Call back', run: back }))
    fireEvent.click(screen.getByRole('button', { name: 'Call back' }))
    expect(back).toHaveBeenCalled()
  })
})

describe('in their house', () => {
  const page = (indoors: boolean) => ({ indoors, space: true })
  it('opened there, nothing of the corner is fetched; out of it they come, and go in again', async () => {
    const { rerender } = render(<BuddyHost viewer="v1" at="/marketing/1" page={page(true)} />)
    await waitFor(() => expect(db.rpc).toHaveBeenCalled())
    expect(eng.api.start).not.toHaveBeenCalled()
    rerender(<BuddyHost viewer="v1" at="/marketing/2" page={page(false)} />)
    await started()
    expect(host().look().buddy.on).toBe(true)
    eng.api.look.mockClear()
    rerender(<BuddyHost viewer="v1" at="/marketing/3" page={page(true)} />)
    expect([host().look().buddy.on, eng.api.look.mock.calls.length]).toEqual([false, 1])
    expect(actions.saveMktBuddy).not.toHaveBeenCalled()
  })
})

// 2026-12-27 — whoever writes to somebody sends their own buddy over (the user's 14): what the host hands the engine.
describe('who wrote, and was not read yet', () => {
  const page = { indoors: false, space: false }
  const THREAD = '00000000-0000-4000-8000-0000000000a1'
  const line = (id: string, o: Record<string, unknown> = {}) => ({
    id, ids: [id], title: 'MEI commented on Draft video', body: 'The logo comes in late.', ref: 'TSK-CAR-2612-014', refKind: 'mkt_project', at: '2026-12-24T07:40:00Z', read: false, first: 'MEI',
    buddy: { on: true, who: ['snake'], names: {} }, ...o, data: { type: 'comment', thread: THREAD, say: `say-${id}`, name: 'CNY reels', by: 'mei', who: 'MEI', ...(o.data as object) },
  })
  const CHAT = line('c', { title: 'MEI named you in the team chat', body: 'Lunch?', ref: 'chat', data: { type: 'chat', thread: undefined, say: 7 } })
  const wrote = (...rows: unknown[]) => db.rpc.mockImplementation(async (name: string) => ({ data: name === 'mkt_buddy_calls' ? rows : row(), error: null }))
  const asked = () => db.rpc.mock.calls.filter(c => c[0] === 'mkt_buddy_calls').length
  const calls = (told: string[] = []) => (host().calls?.(new Set(told)) ?? []).map(c => [c.kind, c.from, c.words])
  const stand = async () => {
    const drawn = render(<BuddyHost viewer="v1" at="/marketing/1" page={page} />)
    await started()
    return drawn
  }
  /** The bell and the menu are told that something was read. */
  const count = vi.fn()
  let off = () => {}
  beforeEach(() => { off = onWord(['read'], count) })
  afterEach(() => off())

  it('is theirs to say: who, on what, the first words — but for what this device was told', async () => {
    wrote(line('n1'))
    await stand()
    await waitFor(() => expect(calls()).toEqual([['snake', 'Mei · Draft video', 'The logo comes in late.']]))
    expect(calls(['n1'])).toEqual([])
    // What stood there as the page came is in the bell's count already.
    expect(count).not.toHaveBeenCalled()
  })
  it('opened, it is read — here, in the bell, everywhere — and leads to its conversation; its page on the screen, it opens there', async () => {
    wrote(line('n1'))
    await stand()
    await waitFor(() => expect(calls()).toHaveLength(1))
    const [call] = host().calls?.(new Set()) ?? []
    act(() => host().openCall?.(call))
    expect([talk.writeMktTalk.mock.calls, router.push.mock.calls]).toEqual([[[{ do: 'read', says: ['say-n1'] }]], [[`/marketing/projects/TSK-CAR-2612-014#talk-${THREAD}`]]])
    // Gone at once, before anybody was asked again; then the bell counts, and is told of it once.
    expect(calls()).toEqual([])
    await waitFor(() => expect(count).toHaveBeenCalledTimes(1))
    const here = vi.fn(() => true)
    const off = hostTalk(here)
    act(() => host().openCall?.(call))
    expect([here.mock.calls, router.push.mock.calls.length]).toEqual([[['TSK-CAR-2612-014', THREAD]], 1])
    off()
  })
  it('one’s name in the team’s chat leads there: the Home on the screen opens it, else its address', async () => {
    wrote(CHAT)
    await stand()
    await waitFor(() => expect(calls()).toEqual([['snake', 'Mei · Team chat', 'Lunch?']]))
    const [call] = host().calls?.(new Set()) ?? []
    act(() => host().openCall?.(call))
    expect([push.readNotices.mock.calls, router.push.mock.calls]).toEqual([[[['c']]], [['/marketing?chat=team']]])
    const here = vi.fn()
    const off = hostChat(here)
    act(() => host().openCall?.(call))
    expect([here.mock.calls, router.push.mock.calls.length]).toEqual([[['lobby']], 1])
    off()
  })
  it('in several places: the bell has them, and nothing is read by opening it', async () => {
    wrote(CHAT, line('n1'))
    await stand()
    await waitFor(() => expect(calls()).toEqual([['snake', 'Mei · 2 条', 'Lunch?']]))
    const [call] = host().calls?.(new Set()) ?? []
    act(() => host().openCall?.(call))
    expect([onBell.mock.calls.length, router.push.mock.calls.length, talk.writeMktTalk.mock.calls.length, push.readNotices.mock.calls.length]).toEqual([1, 0, 0, 0])
  })
  it('asked as the bell has something new, the engine told of it once; with another page only once it is a minute old', async () => {
    wrote(line('n1'))
    const { rerender } = await stand()
    await waitFor(() => expect(calls()).toHaveLength(1))
    rerender(<BuddyHost viewer="v1" at="/marketing/2" page={page} />)
    expect(asked()).toBe(1)
    eng.api.news.mockClear()
    wrote(line('n2', { data: { say: 'later', by: 'ali' }, first: 'ALI', title: 'ALI replied on Draft video' }), line('n1'))
    await said('notice')
    expect([asked(), calls().map(c => c[1]), eng.api.news.mock.calls.length]).toEqual([2, ['Ali · Draft video', 'Mei · Draft video'], 1])
    // The same again tells nobody.
    await said('notice')
    expect([asked(), eng.api.news.mock.calls.length]).toEqual([3, 1])
    later(61_000)
    await act(async () => { rerender(<BuddyHost viewer="v1" at="/marketing/3" page={page} />) })
    expect(asked()).toBe(4)
  })
  it('their buddies switched off, nobody is asked for: the bell has it', async () => {
    db.rpc.mockImplementation(async (name: string) => ({ data: name === 'mkt_buddy_calls' ? [line('n1')] : row({ set: { on: false, who: ['tiger'], names: {} } }), error: null }))
    await stand()
    const before = asked()
    await said('notice')
    expect(asked()).toBe(before)
  })
  it('read elsewhere — the bell, another computer —, the engine hears that it is gone', async () => {
    wrote(line('n1'))
    await stand()
    await waitFor(() => expect(calls()).toHaveLength(1))
    eng.api.news.mockClear()
    wrote()
    await said('notice')
    expect([calls(), eng.api.news.mock.calls.length]).toEqual([[], 1])
  })
  it('a slow answer never takes the place of a later one; one that fails leaves what was known', async () => {
    const slow: Array<(v: unknown) => void> = []
    db.rpc.mockImplementation((name: string) => (name === 'mkt_buddy_calls' ? new Promise(r => { slow.push(r) }) : Promise.resolve({ data: row(), error: null })))
    await stand()
    await said('notice')
    expect(slow).toHaveLength(2)
    await act(async () => { slow[1]({ data: [line('n2')], error: null }) })
    await act(async () => { slow[0]({ data: [line('n1')], error: null }) })
    expect(host().calls?.(new Set()).map(c => c.ids)).toEqual([['n2']])
    await said('notice')
    await act(async () => { slow[2]({ data: null, error: { message: 'no' } }) })
    expect(calls()).toHaveLength(1)
  })
})

describe('their page in Settings', () => {
  const open = async () => {
    render(<><BuddyHost viewer="v1" at="/marketing/1" /><section aria-label="Working Buddy"><BuddyPage at="who" /></section></>)
    await started()
    return within(screen.getByRole('region', { name: 'Working Buddy' }))
  }
  it('twelve to choose from, three at a time; chosen is called over and kept once it settles', async () => {
    const d = await open()
    const who = within(d.getByRole('group', { name: 'Choose up to three' }))
    expect(who.getAllByRole('button')).toHaveLength(12)
    fireEvent.click(who.getByRole('button', { name: /Cheddar/ }))
    fireEvent.click(who.getByRole('button', { name: /Boba/ }))
    expect(eng.api.call.mock.calls.map(c => (c as unknown[])[0])).toEqual(['rat', 'ox'])
    fireEvent.click(who.getByRole('button', { name: /Mochi/ }))
    expect(d.getByText('Three at a time. Click one of them to send it home first')).toBeInTheDocument()
    await waitFor(() => expect(actions.saveMktBuddy).toHaveBeenCalledTimes(1), { timeout: 2000 })
    expect(actions.saveMktBuddy.mock.calls[0][0]).toMatchObject({ set: { on: true, who: ['tiger', 'rat', 'ox'] }, bday: '' })
  })
  it('a name kept, its own name typed again is none; when it talks, what it reminds of, the birthday', async () => {
    const d = await open()
    const name = () => d.getByLabelText('Name of Big Cat') as HTMLInputElement
    expect(name().placeholder).toBe('大猫')
    fireEvent.change(name(), { target: { value: ' Simba ' } })
    fireEvent.blur(name())
    expect(host().look().buddy.names).toEqual({ tiger: 'Simba' })
    fireEvent.change(name(), { target: { value: 'Big Cat' } })
    fireEvent.blur(name())
    expect(host().look().buddy.names).toEqual({})
    fireEvent.click(d.getByRole('button', { name: 'English' }))
    expect([host().look().buddy.lang, name().placeholder]).toEqual(['en', 'Big Cat'])
    fireEvent.click(d.getByRole('button', { name: 'Big moments' }))
    fireEvent.click(d.getByRole('button', { name: /Reminders/ }))
    fireEvent.click(d.getByRole('button', { name: 'Water' }))
    expect(host().look().buddy).toMatchObject({ talk: 'big', skip: ['water'] })
    expect(d.getByRole('button', { name: /Reminders/ })).toHaveTextContent('8 of 9')
    fireEvent.click(d.getByRole('button', { name: 'Off' }))
    expect(d.queryByRole('button', { name: /Reminders/ })).toBeNull()
    fireEvent.click(d.getByRole('button', { name: /Birthday/ }))
    fireEvent.click(d.getByRole('button', { name: 'Feb' }))
    expect(within(d.getByRole('group', { name: 'Day' })).getAllByRole('button')).toHaveLength(29)
    fireEvent.click(d.getByRole('button', { name: '29' }))
    expect(d.getByRole('button', { name: /Birthday/ })).toHaveTextContent('29 Feb')
    await waitFor(() => expect(actions.saveMktBuddy.mock.lastCall?.[0]).toMatchObject({ bday: '02-29', set: { lang: 'en' } }), { timeout: 2000 })
  })
  it('a refused save is said and put back', async () => {
    actions.saveMktBuddy.mockResolvedValue({ ok: false, reason: 'Not open to your account.' })
    const d = await open()
    fireEvent.click(d.getByRole('switch', { name: 'Show my buddies' }))
    expect(host().look().buddy.on).toBe(false)
    await waitFor(() => expect(flash).toHaveBeenCalledWith('Not open to your account.'), { timeout: 2000 })
    expect(host().look().buddy.on).toBe(true)
  })
})
