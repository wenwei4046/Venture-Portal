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
const eng = vi.hoisted(() => ({ host: null as unknown, api: { start: vi.fn(async () => undefined), standing: vi.fn(() => null), hush: vi.fn(), look: vi.fn(), saw: vi.fn(), serve: vi.fn(), mail: vi.fn(), toggle: vi.fn(), call: vi.fn(), destroy: vi.fn(), failed: vi.fn(() => false) } }))
vi.mock('@/lib/marketing/buddy/engine', () => ({ createBuddy: (h: unknown) => { eng.host = h; return eng.api } }))

const idle = vi.hoisted(() => ({ then: null as null | (() => void), off: vi.fn() }))
vi.mock('@/lib/idle', () => ({ whenIdle: (then: () => void) => { idle.then = then; return idle.off } }))

import BuddyHostAs, { mine, type BuddyHostProps } from './BuddyHost'
import BuddyPage from './BuddyPage'
import { buddyFromRow } from '@/lib/marketing/buddy/data'
import { forgetTalks, hostTalk } from '../talk/store'
import { resetBuddies } from './store'

const stage = (p: string, o: Record<string, unknown> = {}) => ({ p, i: 0, title: p, stage: 'Editing', due: '2026-12-23', days: 1, doneAt: null, mine: true, ...o })
const row = (o: Record<string, unknown> = {}) => ({ set: { on: true, who: ['tiger'], names: {} }, fed: [], first: 'MEI', tasks: [stage('a')], ...o })
const host = () => eng.host as Host
const onSettings = vi.fn()
/** On a page of the view, unless said otherwise. */
const BuddyHost = ({ page = { indoors: false, space: true }, ...p }: Omit<BuddyHostProps, 'onSettings' | 'page'> & Partial<Pick<BuddyHostProps, 'page'>>) => <BuddyHostAs {...p} page={page} onSettings={onSettings} />
const started = () => waitFor(() => expect(eng.api.start).toHaveBeenCalledWith('v1'))

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(eng, { host: null })
  idle.then = null
  resetBuddies()
  forgetTalks()
  db.rpc.mockResolvedValue({ data: row(), error: null })
  actions.saveMktBuddy.mockImplementation(async (p: { set?: unknown }) => ({ ok: true, buddy: { set: p.set, fed: [] } }))
})
afterEach(() => { vi.useRealTimers() })

describe('on the page', () => {
  it('read, then started; asked twice at once, the first still gets its answer; gone with the page', async () => {
    const slow: Array<(v: unknown) => void> = []
    db.rpc.mockImplementation((name: string) => (name === 'mkt_buddy' ? new Promise(r => { slow.push(r) }) : Promise.resolve({ data: null, error: null })))
    const { rerender, unmount } = render(<BuddyHost viewer="v1" beat={1} />)
    rerender(<BuddyHost viewer="v1" beat={2} />)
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
      const { unmount } = render(<BuddyHost viewer="v1" beat={1} />)
      await waitFor(() => expect(idle.then).not.toBeNull())
      expect([eng.host, eng.api.start.mock.calls.length]).toEqual([null, 0])
      await act(async () => { idle.then?.() })
      await started()
      unmount()
      idle.then = null
      eng.api.start.mockClear()
      const again = render(<BuddyHost viewer="v1" beat={1} />)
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
    const { rerender } = render(<BuddyHost viewer="v1" beat={1} />)
    await started()
    const done = row({ tasks: [stage('a', { doneAt: '2026-12-23T02:00:00Z' })] })
    db.rpc.mockResolvedValue({ data: done, error: null })
    rerender(<BuddyHost viewer="v1" beat={2} />)
    await waitFor(() => expect(eng.api.serve).toHaveBeenCalled())
    expect(eng.api.saw).not.toHaveBeenCalled()
    fireEvent.pointerUp(document.body)
    db.rpc.mockResolvedValue({ data: row(), error: null })
    rerender(<BuddyHost viewer="v1" beat={3} />)
    await waitFor(() => expect(eng.api.saw).toHaveBeenCalledTimes(1))
    const [was, now] = eng.api.saw.mock.calls[0] as unknown as [{ done: boolean }[], { done: boolean }[]]
    expect([was[0].done, now[0].done]).toEqual([true, false])
  })

  it('told of one’s own work only; a finished one whose week is over was not deleted', () => {
    const was = buddyFromRow(row({ tasks: [stage('a'), stage('b', { mine: false }), stage('c', { doneAt: '2026-12-16T02:00:00Z' })] }))
    const now = buddyFromRow(row({ tasks: [stage('b', { mine: false })] }))
    expect(mine(was, now).map(l => l.map(t => t.id))).toEqual([['a:0'], []])
  })

  it('a snack eaten: off the plate at once, kept by its key', async () => {
    db.rpc.mockResolvedValue({ data: row({ tasks: [stage('a', { doneAt: new Date().toISOString() })] }), error: null })
    render(<BuddyHost viewer="v1" beat={1} />)
    await started()
    act(() => host().eaten('a:0'))
    expect(host().look().fed).toEqual(['a:0'])
    expect(actions.saveMktBuddy).toHaveBeenCalledWith({ eat: 'a:0' })
  })

  it('its menu: chosen, closed; Escape closes it; a message with a button', async () => {
    render(<BuddyHost viewer="v1" beat={1} />)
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
    const { rerender } = render(<BuddyHost viewer="v1" beat={1} page={page(true)} />)
    await waitFor(() => expect(db.rpc).toHaveBeenCalled())
    expect(eng.api.start).not.toHaveBeenCalled()
    rerender(<BuddyHost viewer="v1" beat={2} page={page(false)} />)
    await started()
    expect(host().look().buddy.on).toBe(true)
    eng.api.look.mockClear()
    rerender(<BuddyHost viewer="v1" beat={3} page={page(true)} />)
    expect([host().look().buddy.on, eng.api.look.mock.calls.length]).toEqual([false, 1])
    expect(actions.saveMktBuddy).not.toHaveBeenCalled()
  })
})

describe('the newest comment nobody has read (notes 04 and 07)', () => {
  const page = { indoors: false, space: false }
  const THREAD = '00000000-0000-4000-8000-0000000000a1'
  const comments = (news: unknown) => db.rpc.mockImplementation(async (name: string) => ({ data: name === 'mkt_talk_counts' ? { rows: [], unread: news ? 1 : 0, news } : row(), error: null }))
  const NEWS = { thread: THREAD, say: 'say-1', kind: 'task', code: 'TSK-CAR-2612-014', page: 'CNY reels', name: 'Draft video', who: 'Mei', words: 'The logo comes in late.', at: '2026-12-24T07:40:00Z' }
  const asked = () => db.rpc.mock.calls.filter(c => c[0] === 'mkt_talk_counts').length
  it('is theirs to bring, and leads to its conversation: its page, or right here when that is open', async () => {
    comments(NEWS)
    render(<BuddyHost viewer="v1" beat={1} page={page} />)
    await started()
    await waitFor(() => expect(host().mail?.()).toBe('say-1'))
    host().openMail?.()
    expect(router.push).toHaveBeenCalledExactlyOnceWith(`/marketing/projects/TSK-CAR-2612-014#talk-${THREAD}`)
    // Opened is read, there: bringing it marks nothing, or the database would never hear that it was.
    expect(host().mail?.()).toBe('say-1')
    const opened = vi.fn(() => true)
    const away = hostTalk(opened)
    host().openMail?.()
    expect([opened.mock.calls, router.push.mock.calls.length]).toEqual([[['TSK-CAR-2612-014', THREAD]], 1])
    away()
  })
  it('told when another one comes and when the last one was read; asked with a page, not with every one of them', async () => {
    comments(NEWS)
    const { rerender } = render(<BuddyHost viewer="v1" beat={1} page={page} />)
    await started()
    await waitFor(() => expect(host().mail?.()).toBe('say-1'))
    rerender(<BuddyHost viewer="v1" beat={2} page={page} />)
    expect(asked()).toBe(1)
    eng.api.mail.mockClear()
    comments(null)
    forgetTalks()
    rerender(<BuddyHost viewer="v1" beat={3} page={page} />)
    await waitFor(() => expect(asked()).toBe(2))
    await waitFor(() => expect(host().mail?.()).toBe(''))
    expect(eng.api.mail).toHaveBeenCalled()
  })
})

describe('their page in Settings', () => {
  const open = async () => {
    render(<><BuddyHost viewer="v1" beat={1} /><section aria-label="Working Buddy"><BuddyPage at="who" /></section></>)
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
